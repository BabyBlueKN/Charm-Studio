/**
 * The owner's printers in the home network, for the Print page (W-85, docs/design/PRINTER_LINK.md): status, time left and what is in the AMS.
 * Reading only (mqttListen.ts, camera.ts). Off unless it is switched on (docs/DEPLOYMENT.md), and then only for the owner.
 *
 * Address, serial number and access code are in one file outside the repository. They never go into an answer, a log or a message of
 * an error. A page cannot name an address: it gets the printers of the file or nothing. While no page asks, nobody listens.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIPv4 } from 'node:net';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Reports, type PrinterNow } from '../apps/web/src/printers/status';
import { CAMERA, hasPictures, watchCamera } from './camera';
import { listen, type LostWhy } from './mqttListen';
import { dataOnly, ownerOnly, ownerSettings, Refused, type Owner, type OwnerOnly } from './ownerOnly';

export const PRINTERS_PATH = '/__charm_printers';
export const LIMITS = {
  requestsPerMinute: 240, printers: 8,
  /** Nobody asked for so long: it stops listening (ms). */
  quiet: 90_000,
  /** Before the next try, longer each time (ms). After a wrong code or certificate the longest. */
  again: [5_000, 15_000, 60_000], wrong: 300_000,
  /** Nobody looked at the camera for so long: it is let go. Before the next try, when it did not answer (ms). */
  look: 12_000, lookAgain: 20_000,
  /** So long another server may take to write (ms). */
  lock: 5_000,
};
type Limits = typeof LIMITS;

/** `id`: what the page calls it by. Made by chance and kept in the file; never its name, address, serial number or code. */
export interface PrinterEntry { id?: string | undefined; name: string; model: string; address: string; serial: string; code: string }
export type LinkState = 'connecting' | 'on' | LostWhy;
/** What the page gets. */
export interface PrinterSaid extends Partial<PrinterNow> { id: string; name: string; model: string; link: LinkState; /** Its camera sends pictures that can be shown. */ camera?: true }

/** The address of a device at home, so that a slip in the file cannot send the access code out of the house. */
export function homeAddress(a: string): boolean {
  // Not 192.168.001.020: no computer finds that one.
  const p = isIPv4(a) && a.split('.').map(Number);
  return !!p && (p[0] === 10 || (p[0] === 172 && p[1]! >= 16 && p[1]! < 32) || (p[0] === 192 && p[1] === 168));
}

/** Throws in words, without the values. */
export function printerEntries(raw: string, address = homeAddress): PrinterEntry[] {
  let x: unknown;
  try { x = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { throw new Error('the file of the printers cannot be read'); }
  const list = (x as { printers?: unknown } | null)?.printers;
  if (!Array.isArray(list) || !list.length || list.length > LIMITS.printers) throw new Error(`the file of the printers must name 1 to ${LIMITS.printers} printers`);
  const out = list.map((e: Partial<Record<keyof PrinterEntry, unknown>> | null, k): PrinterEntry => {
    const get = (key: Exclude<keyof PrinterEntry, 'id'>, ok: (s: string) => boolean): string => { const v = e?.[key], s = typeof v === 'string' ? v.trim() : ''; if (!ok(s)) throw new Error(`printer ${k + 1}: "${key}" is missing or not right`); return s; };
    return {
      id: typeof e?.id === 'string' && /^p[0-9a-f]{12}$/.test(e.id) ? e.id : undefined,
      name: get('name', (s) => s.length > 0 && s.length <= 40), model: get('model', (s) => /^[A-Za-z0-9 ]{2,20}$/.test(s)), address: get('address', address),
      serial: get('serial', (s) => /^[A-Za-z0-9]{8,32}$/.test(s)).toUpperCase(), code: get('code', (s) => /^[\x21-\x7e]{4,64}$/.test(s)),
    };
  });
  if (new Set(out.map((p) => p.serial)).size < out.length) throw new Error('two printers have the same serial number');
  if (new Set(out.map((p) => p.name.toLowerCase())).size < out.length) throw new Error('two printers have the same name');
  return out;
}

/** Where a path really is, through every link, also when its last parts are not made yet. Throws for a link that leads nowhere. */
function really(path: string): string {
  try { return realpathSync.native(path); } catch (e) {
    const up = dirname(path);
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT' || up === path || lstatSync(path, { throwIfNoEntry: false })) throw e;
    return join(really(up), basename(path));
  }
}
/** Its real place, outside the app and outside any other repository: it holds access codes. Looked at before anything is read or written there. */
export function outside(path: string, repository = resolve(fileURLToPath(import.meta.url), '../..')): string {
  let real: string, app: string;
  try { [real, app] = [really(path), really(repository)]; } catch { throw new Error('the folder for the file of the printers cannot be found'); }
  const from = relative(app, real);
  let within = !isAbsolute(from) && from !== '..' && !from.startsWith(`..${sep}`);
  for (let at = real, up = dirname(at); !within && up !== at; at = up, up = dirname(at)) within = existsSync(join(up, '.git'));
  if (within) throw new Error('the file of the printers may not be in the folder of the app or of another repository: it holds access codes');
  return real;
}

export interface PrintersSettings extends Owner { file: string }
export function printersSettings(env: Record<string, string | undefined>, repository?: string): PrintersSettings | null {
  const set = ownerSettings(env, 'CHARM_PRINTERS', 'CHARM_PRINTERS');
  if (!set) return null;
  if (!isAbsolute(set.main)) throw new Error('CHARM_PRINTERS must be the full path of the file of the printers');
  return { file: outside(set.main, repository), login: set.login, site: set.site };
}

/** The certificate that belongs to a printer. `saved` says true only when it is in the file. */
interface Certificate {
  /** The one of the first time. Only this one is given the access code, until the owner has it forgotten (`npm run printers:add`). */
  known(): string | null;
  /** The first time: kept before the access code is sent. Null: it is the one. Else why nothing may be sent. */
  keep(print: string): Promise<'changed' | 'unsaved' | null>;
}
const seenOf = (file: string): string => `${file}.seen.json`;
/** By serial number. Never taken for "nothing known yet" when it cannot be read: then anyone could take the place of a printer. */
async function readSeen(file: string): Promise<Map<string, string>> {
  const raw = await readFile(seenOf(file), 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw Object.assign(new Error('the certificates of the printers cannot be read'), { code: e.code }); });
  if (raw === null) return new Map();
  try {
    const x = JSON.parse(raw) as unknown, all = typeof x === 'object' && x !== null && !Array.isArray(x) ? Object.entries(x) : null;
    // An earlier version wrote "first:" before one that had not said anything yet. It was the first all the same.
    if (!all?.every(([, v]) => typeof v === 'string' && /^(first:)?([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(v))) throw new Error();
    return new Map((all as [string, string][]).map(([k, v]) => [k, v.replace('first:', '')]));
  } catch { throw new Error('the certificates of the printers cannot be read'); }
}
/** Whole or not at all, and never through a link that lies there. */
async function writeWhole(file: string, text: string): Promise<void> {
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    await writeFile(tmp, text, { mode: 0o600, flag: 'wx' });
    await rename(tmp, file);
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
}
const writeSeen = (file: string, seen: ReadonlyMap<string, string>): Promise<void> => writeWhole(seenOf(file), JSON.stringify(Object.fromEntries(seen), null, 1));
/** Whether a program with this number has surely ended. */
const ended = (pid: string): boolean => { if (!/^[1-9]\d{0,9}$/.test(pid)) return false; try { process.kill(Number(pid), 0); return false; } catch (e) { return (e as NodeJS.ErrnoException).code === 'ESRCH'; } };
/**
 * One at a time for the two files, also between two servers and `npm run printers:add`: whoever holds `<file>.lock` reads them anew before it
 * writes. It holds the number of the program. One that has ended without taking its lock away is not waited for; only one at a time clears up after it.
 */
async function locked<T>(file: string, wait: number, work: () => Promise<T>): Promise<T> {
  const lock = `${file}.lock`, until = Date.now() + wait, take = (path: string): Promise<boolean> => writeFile(path, String(process.pid), { flag: 'wx', mode: 0o600 }).then(() => true, (e: NodeJS.ErrnoException) => {
    // Windows says EPERM for a moment while another is just taking it away.
    if (e.code === 'EEXIST' || e.code === 'EPERM') return false;
    throw e;
  });
  const left = async (): Promise<boolean> => ended(await readFile(lock, 'utf8').catch(() => ''));
  while (!(await take(lock))) {
    if (await left() && await take(`${lock}.clear`)) {
      try { if (await left()) await rm(lock, { force: true }); } finally { await rm(`${lock}.clear`, { force: true }); }
      continue;
    }
    // No lock there, and still none can be made: the folder cannot be written to.
    if (Date.now() > until) throw Object.assign(new Error('the file of the printers is in use'), { code: existsSync(lock) ? 'LOCKED' : 'EPERM' });
    await new Promise((done) => { setTimeout(done, 20); });
  }
  try { return await work(); } finally { await rm(lock, { force: true }); }
}
export const certificateKept = async (file: string, serial: string): Promise<boolean> => (await readSeen(file)).has(serial);

const newId = (): string => `p${randomBytes(6).toString('hex')}`;
/** Each with a number of its own on the page, which stays: by chance, so that it tells nothing. `made`: some were missing, or there twice. */
function withIds(entries: readonly PrinterEntry[]): { all: Required<PrinterEntry>[]; made: boolean } {
  const used = new Set<string>();
  let made = false;
  const all = entries.map((e) => { const kept = e.id !== undefined && !used.has(e.id), id = kept ? e.id! : newId(); made ||= !kept; used.add(id); return { ...e, id }; });
  return { all, made };
}
const readPrinters = (file: string): Promise<string> => readFile(file, 'utf8').catch(() => { throw new Error('the file of the printers cannot be read'); });
const writePrinters = (file: string, printers: readonly PrinterEntry[]): Promise<void> => writeWhole(file, JSON.stringify({ printers: printers.map(({ id, name, model, address, serial, code }) => ({ id, name, model, address, serial, code })) }, null, 2));
/** For add-printer.mjs: one more, or in the place of the one with its serial number, whose number on the page it keeps. `forget`: for a new printer or mainboard, when the owner says so, the next certificate it shows is the first again. Gives how many there are. */
export async function savePrinter(file: string, entry: Omit<PrinterEntry, 'id'>, forget: boolean): Promise<number> {
  return locked(file, LIMITS.lock, async () => {
    const raw = await readFile(file, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; }), old = raw === null ? [] : printerEntries(raw);
    const { all } = withIds([...old.filter((p) => p.serial !== entry.serial), { ...entry, id: old.find((p) => p.serial === entry.serial)?.id }]);
    printerEntries(JSON.stringify({ printers: all }));
    await writePrinters(file, all);
    const seen = await readSeen(file);
    if (forget && seen.delete(entry.serial)) await writeSeen(file, seen);
    return all.length;
  });
}
/** One printer: listens while somebody asks. */
class Link {
  private stop: (() => void) | null = null;
  private timer: NodeJS.Timeout | undefined;
  private tries = 0;
  private reports = new Reports();
  private state: LinkState = 'connecting';
  constructor(readonly id: string, private readonly entry: PrinterEntry, private readonly ports: { reports: number; camera: number }, private readonly limits: Limits, private readonly certificate: Certificate) {}

  want(): void {
    if (this.stop || this.timer) return;
    const { address, serial, code } = this.entry;
    this.reports = new Reports();
    this.stop = listen({
      address, serial, code, port: this.ports.reports, known: this.certificate.known(), onLost: (why) => this.lost(why),
      onCertificate: (print) => this.certificate.keep(print),
      onReport: (m) => { if (this.reports.take(m)) { this.state = 'on'; this.tries = 0; } },
    });
  }
  private lost(why: LostWhy): void {
    this.stop = null;
    this.away();
    this.state = why;
    const wait = why === 'off' || why === 'unsaved' ? this.limits.again[Math.min(this.tries++, this.limits.again.length - 1)]! : this.limits.wrong;
    this.timer = setTimeout(() => { this.timer = undefined; }, wait);
    this.timer.unref();
  }
  private watching: (() => void) | null = null;
  private watchAgain = 0;
  private looked: NodeJS.Timeout | undefined;
  private last: Buffer | null = null;
  /** The newest picture, or null while there is none. Only while the printer is heard, so that its certificate is known. */
  picture(): Buffer | null {
    const { address, serial, code, model } = this.entry, known = this.certificate.known();
    if (this.state !== 'on' || known === null || !hasPictures(model)) return null;
    clearTimeout(this.looked);
    this.looked = setTimeout(() => this.away(), this.limits.look);
    this.looked.unref();
    if (!this.watching && Date.now() >= this.watchAgain) this.watching = watchCamera({ address, serial, code, known, port: this.ports.camera, onPicture: (p) => { this.last = p; }, onLost: () => { this.away(); this.watchAgain = Date.now() + this.limits.lookAgain; } });
    return this.last;
  }
  /** Nobody looks: no picture is kept. */
  private away(): void {
    clearTimeout(this.looked);
    this.watching?.();
    this.watching = this.last = null;
  }
  rest(): void {
    this.away();
    this.stop?.();
    this.stop = null;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.tries = 0;
    this.state = 'connecting';
  }
  said(): PrinterSaid {
    return { id: this.id, name: this.entry.name, model: this.entry.model, link: this.state, ...(this.state === 'on' && { ...this.reports.read(), ...(hasPictures(this.entry.model) && { camera: true as const }) }) };
  }
}

export interface PrintersParts { limits?: Limits; /** Only for tests: a pretended printer is on this computer. */ port?: number; camera?: number; address?: (a: string) => boolean; /** To the window of the server. */ say?: (text: string) => void }
export interface PrinterRequests { isOwner: OwnerOnly['isOwner']; answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void>; close(): void }

export async function printerRequests(settings: PrintersSettings, parts: PrintersParts = {}): Promise<PrinterRequests> {
  const limits = parts.limits ?? LIMITS, who = ownerOnly(settings, 'x-charm-printers', limits.requestsPerMinute);
  let { all: entries, made } = withIds(printerEntries(await readPrinters(settings.file), parts.address));
  // Where they cannot be kept they are new after the next start: then it is asked again which printer is meant.
  if (made) {
    await locked(settings.file, limits.lock, async () => {
      ({ all: entries, made } = withIds(printerEntries(await readPrinters(settings.file), parts.address)));
      if (made) await writePrinters(settings.file, entries);
    }).catch(() => undefined);
  }
  // The certificates of the first time are kept beside it, by serial number.
  const seen = await readSeen(settings.file), told = new Set<number>(), say = parts.say ?? ((text: string) => { console.error(text); });
  let writing: Promise<unknown> = Promise.resolve();
  const certificate = (k: number, serial: string): Certificate => ({
    known: () => seen.get(serial) ?? null,
    keep: (print) => {
      const kept = writing.then(async () => {
        try {
          const first = await locked(settings.file, limits.lock, async () => {
            // Another server may have kept one since this one started: that is the first.
            const now = await readSeen(settings.file), there = now.get(serial);
            if (there === undefined) await writeSeen(settings.file, now.set(serial, print));
            return there ?? print;
          });
          seen.set(serial, first);
          told.delete(k);
          return first === print ? null : 'changed';
        } catch (e) {
          // Once, until it works again. Without address, serial number and code.
          const why = (e as NodeJS.ErrnoException).code ?? 'unknown';
          if (!told.has(k)) say(`Printer ${k + 1} is NOT read: its certificate cannot be saved beside the file of the printers (${why}). It is tried again while somebody looks.${why === 'LOCKED' ? ' If no other Charm Studio is running, delete the file beside it whose name ends in ".lock".' : ''}`);
          told.add(k);
          return 'unsaved';
        }
      });
      writing = kept;
      return kept;
    },
  });
  const links = entries.map((e, k) => new Link(e.id, e, { reports: parts.port ?? 8883, camera: parts.camera ?? CAMERA.port }, limits, certificate(k, e.serial)));
  let quiet: NodeJS.Timeout | undefined;
  const rest = (): void => { clearTimeout(quiet); for (const l of links) l.rest(); };
  return {
    isOwner: who.isOwner,
    close: rest,
    async answer(req, res, path) {
      let code = 500, said: object = { error: 'failed' }, picture: Buffer | null = null;
      try {
        who.check(req);
        const of = path === PRINTERS_PATH ? null : links.find((l) => path === `${PRINTERS_PATH}/${l.id}/picture`);
        if (of === undefined) throw new Refused(404, 'not-here');
        if (req.method !== 'GET') throw new Refused(405, 'not-allowed');
        clearTimeout(quiet);
        quiet = setTimeout(rest, limits.quiet);
        quiet.unref();
        for (const l of links) l.want();
        if (of && !(picture = of.picture())) throw new Refused(503, 'no-picture');
        [code, said] = [200, { printers: links.map((l) => l.said()) }];
      } catch (e) {
        if (e instanceof Refused) [code, said] = [e.code, { error: e.word }];
      }
      if (res.destroyed) return;
      if (picture) {
        res.writeHead(200, { ...dataOnly('image/jpeg', 'picture.jpg', req), 'Content-Length': picture.length });
        return void res.end(picture);
      }
      res.writeHead(code, dataOnly('application/json; charset=utf-8', 'printers.json', req));
      res.end(JSON.stringify(said), () => { if (!req.complete) req.destroy(); });
    },
  };
}

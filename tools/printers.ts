/**
 * The owner's printers in the home network, for the Print page (W-85, docs/design/PRINTER_LINK.md): status, time left and what is in the AMS.
 * Reading only (mqttListen.ts, camera.ts). Off unless it is switched on (docs/DEPLOYMENT.md), and then only for the owner.
 *
 * The sign-in in a header is not enough: tools/host.mjs hands on only what came through Tailscale with the key (door.mjs).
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
};
type Limits = typeof LIMITS;

export interface PrinterEntry { name: string; model: string; address: string; serial: string; code: string }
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
    const get = (key: keyof PrinterEntry, ok: (s: string) => boolean): string => { const v = e?.[key], s = typeof v === 'string' ? v.trim() : ''; if (!ok(s)) throw new Error(`printer ${k + 1}: "${key}" is missing or not right`); return s; };
    return {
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
  /** The first time: kept before the access code is sent, so that nothing is sent when it cannot be kept. */
  keep(print: string): Promise<boolean>;
}
const seenOf = (file: string): string => `${file}.seen.json`;
/** By serial number. Never taken for "nothing known yet" when it cannot be read: then anyone could take the place of a printer. */
async function readSeen(file: string): Promise<Map<string, string>> {
  const raw = await readFile(seenOf(file), 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw new Error('the certificates of the printers cannot be read'); });
  if (raw === null) return new Map();
  try {
    const x = JSON.parse(raw) as unknown, all = typeof x === 'object' && x !== null && !Array.isArray(x) ? Object.entries(x) : null;
    if (!all?.every(([, v]) => typeof v === 'string' && /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(v))) throw new Error();
    return new Map(all as [string, string][]);
  } catch { throw new Error('the certificates of the printers cannot be read'); }
}
/** Whole or not at all, and never through a link that lies there. */
export async function writeWhole(file: string, text: string): Promise<void> {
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
export const certificateKept = async (file: string, serial: string): Promise<boolean> => (await readSeen(file)).has(serial);
/** For a new printer or mainboard, when the owner says so (add-printer.mjs): the next one it shows is the first again. */
export async function forgetCertificate(file: string, serial: string): Promise<void> {
  const seen = await readSeen(file);
  if (seen.delete(serial)) await writeSeen(file, seen);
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
  const raw = await readFile(settings.file, 'utf8').catch(() => { throw new Error('the file of the printers cannot be read'); });
  const entries = printerEntries(raw, parts.address);
  // The certificates of the first time are kept beside it, by serial number.
  const seen = await readSeen(settings.file), told = new Set<number>(), say = parts.say ?? ((text: string) => { console.error(text); });
  let writing: Promise<unknown> = Promise.resolve();
  const certificate = (k: number, serial: string): Certificate => ({
    known: () => seen.get(serial) ?? null,
    keep: (print) => {
      const kept = writing.then(async () => {
        const first = seen.get(serial);
        if (first !== undefined) return first === print;
        try {
          await writeSeen(settings.file, new Map(seen).set(serial, print));
        } catch (e) {
          // Once, until it works again. Without address, serial number and code.
          if (!told.has(k)) say(`Printer ${k + 1} is NOT read: its certificate cannot be saved beside the file of the printers (${(e as NodeJS.ErrnoException).code ?? 'unknown'}). It is tried again while somebody looks.`);
          told.add(k);
          return false;
        }
        seen.set(serial, print);
        told.delete(k);
        return true;
      });
      writing = kept;
      return kept;
    },
  });
  const links = entries.map((e, k) => new Link(`p${k + 1}`, e, { reports: parts.port ?? 8883, camera: parts.camera ?? CAMERA.port }, limits, certificate(k, e.serial)));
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

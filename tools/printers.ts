/**
 * The owner's printers in the home network, for the Print page (W-85, docs/design/PRINTER_LINK.md): status, time left and what is in the AMS.
 * Reading only (mqttListen.ts, camera.ts). Off unless it is switched on (docs/DEPLOYMENT.md), and then only for the owner.
 *
 * Address, serial number and access code are in one file outside the repository. They never go into an answer, a log or a message of
 * an error. A page cannot name an address: it gets the printers of the file or nothing. While no page asks, nobody listens.
 */
import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIPv4 } from 'node:net';
import { isAbsolute, relative, resolve } from 'node:path';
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
  return out;
}

export interface PrintersSettings extends Owner { file: string }
export function printersSettings(env: Record<string, string | undefined>, repository = resolve(fileURLToPath(import.meta.url), '../..')): PrintersSettings | null {
  const set = ownerSettings(env, 'CHARM_PRINTERS', 'CHARM_PRINTERS');
  if (!set) return null;
  if (!isAbsolute(set.main)) throw new Error('CHARM_PRINTERS must be the full path of the file of the printers');
  const inside = relative(repository, set.main);
  if (!inside.startsWith('..') && !isAbsolute(inside)) throw new Error('the file of the printers may not be in the folder of the app: it holds access codes');
  return { file: set.main, login: set.login, site: set.site };
}

/** The certificate that belongs to a printer. `saved` says true only when it is in the file. */
interface Certificate {
  /** Kept since the first report. */
  known(): string | null;
  /** Seen, before the access code is sent: so that nothing is sent when it cannot be kept. Another one may still take its place. */
  meet(print: string): Promise<boolean>;
  /** The printer has taken the code and has said how it is: from now on only this one. */
  keep(print: string): Promise<boolean>;
}
/** One printer: listens while somebody asks. */
class Link {
  private stop: (() => void) | null = null;
  private timer: NodeJS.Timeout | undefined;
  private tries = 0;
  private reports = new Reports();
  private state: LinkState = 'connecting';
  /** This time of listening: what comes later of an earlier one is not for it. */
  private turn: object | null = null;
  constructor(readonly id: string, private readonly entry: PrinterEntry, private readonly ports: { reports: number; camera: number }, private readonly limits: Limits, private readonly certificate: Certificate) {}

  want(): void {
    if (this.stop || this.timer) return;
    const { address, serial, code } = this.entry, turn = this.turn = {};
    let shown = '', keeping = false;
    this.reports = new Reports();
    this.stop = listen({
      address, serial, code, port: this.ports.reports, known: this.certificate.known(), onLost: (why) => this.lost(why),
      onCertificate: (print) => { shown = print; return this.certificate.meet(print); },
      onReport: (m) => {
        if (!this.reports.take(m) || keeping || this.state === 'on') return;
        if (this.certificate.known() !== null) return this.heard();
        keeping = true;
        // Shown only when its certificate is kept: else any other would be taken after the next start.
        void this.certificate.keep(shown).then((saved) => { if (this.turn !== turn) return; if (saved) this.heard(); else { this.stop?.(); this.lost('unsaved'); } });
      },
    });
  }
  private heard(): void { this.state = 'on'; this.tries = 0; }
  private lost(why: LostWhy): void {
    this.stop = this.turn = null;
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
    this.stop = this.turn = null;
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
  const seenFile = `${settings.file}.seen.json`, seen = new Map<string, string>();
  const old = await readFile(seenFile, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw new Error('the certificates of the printers cannot be read'); });
  if (old !== null) {
    // Never taken for "nothing known yet": then anyone could take the place of a printer.
    try { for (const [k, v] of Object.entries(JSON.parse(old) as Record<string, unknown>)) { if (typeof v !== 'string') throw new Error(); seen.set(k, v); } } catch { throw new Error('the certificates of the printers cannot be read'); }
  }
  // One that has not said anything yet is there with this before it.
  const FIRST = 'first:', told = new Set<number>(), say = parts.say ?? ((text: string) => { console.error(text); });
  let writing: Promise<unknown> = Promise.resolve();
  const save = (k: number, serial: string, value: string): Promise<boolean> => {
    const saved = writing.then(async () => {
      if (seen.get(serial) === value) return true;
      const tmp = `${seenFile}.${randomBytes(4).toString('hex')}.tmp`;
      try {
        await writeFile(tmp, JSON.stringify(Object.fromEntries(new Map(seen).set(serial, value)), null, 1), { mode: 0o600 });
        await rename(tmp, seenFile);
      } catch (e) {
        await rm(tmp, { force: true }).catch(() => undefined);
        // Once, until it works again. Without address, serial number and code.
        if (!told.has(k)) say(`Printer ${k + 1} is NOT read: its certificate cannot be saved beside the file of the printers (${(e as NodeJS.ErrnoException).code ?? 'unknown'}). It is tried again while somebody looks.`);
        told.add(k);
        return false;
      }
      seen.set(serial, value);
      told.delete(k);
      return true;
    });
    writing = saved;
    return saved;
  };
  const certificate = (k: number, serial: string): Certificate => ({
    known: () => { const s = seen.get(serial); return s === undefined || s.startsWith(FIRST) ? null : s; },
    meet: (print) => save(k, serial, FIRST + print), keep: (print) => save(k, serial, print),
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

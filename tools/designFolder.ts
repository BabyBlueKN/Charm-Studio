/**
 * The owner's designs in one folder on this PC, for their phone and their computer (W-27, docs/design/PHONE_AND_COMPUTER.md).
 * Off unless it is switched on (docs/DEPLOYMENT.md). `DesignFolder` is the only code that writes; `designRequests` decides who may ask.
 *
 * One design is one file, `<id>.wcad`: a normal design file with its card (name, version, picture) on the first line, so the list
 * never reads whole designs and the two can never disagree. A save names the version it replaces and is refused when the folder has
 * another one. Nothing here logs, and no answer holds a path or what went wrong inside.
 */
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, open, readdir, realpath, rename, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join, parse, resolve } from 'node:path';
import { parseProject, serializeProject } from '@charm-studio/document';

export const DESIGNS_PATH = '/__charm_designs';
const DAY = 86_400_000;
export const LIMITS = {
  /** One design, and everything in the folder with what was deleted (bytes); how many designs. */
  file: 32 * 2 ** 20, folder: 2 * 2 ** 30, designs: 2000,
  /** Deleted designs are kept this long (ms). */
  deleted: 30 * DAY,
  /** The first line of a file, with its picture (characters). */
  card: 400_000, picture: 300_000,
  requestsPerMinute: 300, uploadsAtOnce: 3,
};
export type Limits = typeof LIMITS;

const ID = /^n_[0-9a-z]{14}$/;
const LIVE = /^(n_[0-9a-z]{14})\.wcad$/;
const GONE = /^(n_[0-9a-z]{14})\.(n_[0-9a-z]{14})\.(\d{13})\.wcad$/;
const HALF = /^n_[0-9a-z]{14}\.[0-9a-f]{16}\.tmp$/;

export interface FolderCard { id: string; version: string; name: string; about: string; savedAt: string; picture: Record<string, unknown> | null }
type Word = 'not-allowed' | 'not-here' | 'changed' | 'too-big' | 'full' | 'not-a-design' | 'busy' | 'failed';
/** Said to the app: a number and one fixed word. */
export class Refused extends Error {
  constructor(readonly code: number, readonly word: Word) { super(word); }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

/** Only drawing data or a small PNG. Anything else is left out: a design without its picture is still a design. */
function pictureOf(p: unknown, max: number): FolderCard['picture'] {
  if (!isObj(p)) return null;
  if (p.kind === 'image' && isText(p.url, max) && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(p.url)) return { kind: 'image', url: p.url };
  const numbers = /^[-+0-9.eE,\s]*$/, path = /^[-+0-9.eE,\sMLHVCSQTAZmlhvcsqtaz]*$/;
  if (p.kind === 'cookie' && isText(p.box, 200) && numbers.test(p.box) && Number.isFinite(p.size) && isText(p.outline, max) && path.test(p.outline)
    && isText(p.detail, max) && path.test(p.detail) && p.outline.length + p.detail.length <= max) return { kind: 'cookie', box: p.box, size: p.size, outline: p.outline, detail: p.detail };
  return null;
}

function cardOf(c: unknown, limits: Limits): FolderCard | null {
  // eslint-disable-next-line no-control-regex
  if (!isObj(c) || !isId(c.id) || !isId(c.version) || !isText(c.name, 200) || !c.name.trim() || /[\u0000-\u001f]/.test(c.name) || !isText(c.about, 300)) return null;
  if (!isText(c.savedAt, 24) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(c.savedAt)) return null;
  return { id: c.id, version: c.version, name: c.name, about: c.about, savedAt: c.savedAt, picture: pictureOf(c.picture, limits.picture) };
}

export class DesignFolder {
  /** One thing at a time: what a save has checked is still so when it writes. */
  private queue: Promise<unknown> = Promise.resolve();
  private seen = new Map<string, { mark: string; card: FolderCard | null }>();
  private constructor(private readonly root: string, private readonly limits: Limits, private readonly now: () => number) {}

  /** The folder is made when it is not there, but not the folders above it. It may not be a link. */
  static async open(folder: string, limits: Limits = LIMITS, now: () => number = Date.now): Promise<DesignFolder> {
    const at = resolve(folder);
    if (!isAbsolute(folder) || parse(at).root === at) throw new Refused(500, 'not-allowed');
    await mkdir(at).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
    if (!(await lstat(at)).isDirectory()) throw new Refused(500, 'not-allowed');
    const made = new DesignFolder(await realpath(at), limits, now);
    await mkdir(join(made.root, 'deleted')).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
    await made.check();
    // What a crash left half written was never a design.
    for (const name of await readdir(made.root)) if (HALF.test(name)) await rm(join(made.root, name), { force: true });
    return made;
  }

  private alone<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(async () => { await this.check(); return work(); });
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Both folders are still themselves, not links to somewhere else (a junction counts as one). */
  private async check(): Promise<void> {
    for (const at of [this.root, join(this.root, 'deleted')]) {
      if (!(await lstat(at)).isDirectory() || (await realpath(at)) !== at) throw new Refused(503, 'failed');
    }
  }

  /** Reads a plain file, never through a link; null when there is none. */
  private async read(name: string, most: number, whole: boolean): Promise<string | null> {
    const at = join(this.root, name), before = await lstat(at, { bigint: true }).catch(() => null);
    if (!before?.isFile()) return null;
    const file = await open(at, 'r');
    try {
      const now = await file.stat({ bigint: true });
      if (!now.isFile() || now.ino !== before.ino || now.dev !== before.dev || (whole && now.size > BigInt(most))) return null;
      const bytes = Buffer.alloc(Math.min(Number(now.size), most));
      let got = 0;
      while (got < bytes.length) {
        const { bytesRead } = await file.read(bytes, got, bytes.length - got, got);
        if (!bytesRead) break;
        got += bytesRead;
      }
      return bytes.subarray(0, got).toString('utf8');
    } finally {
      await file.close();
    }
  }

  private async card(id: string): Promise<FolderCard | null> {
    const name = `${id}.wcad`, s = await lstat(join(this.root, name)).catch(() => null);
    if (!s?.isFile()) return null;
    const mark = `${s.mtimeMs}:${s.size}:${s.ino}`, known = this.seen.get(id);
    if (known?.mark === mark) return known.card;
    const head = await this.read(name, this.limits.card * 4, false), line = head?.slice(0, head.indexOf('\n'));
    let card: FolderCard | null = null;
    try { card = line?.startsWith('{"card":') && line.endsWith(',') ? cardOf(JSON.parse(line.slice(8, -1)), this.limits) : null; } catch { /* not one of ours */ }
    if (card?.id !== id) card = null;
    this.seen.set(id, { mark, card });
    return card;
  }

  private async purge(): Promise<{ id: string; version: string; at: number }[]> {
    const kept = [];
    for (const e of await readdir(join(this.root, 'deleted'), { withFileTypes: true })) {
      const m = GONE.exec(e.name);
      if (!m || !e.isFile()) continue;
      const at = Number(m[3]);
      if (at + this.limits.deleted < this.now()) await rm(join(this.root, 'deleted', e.name), { force: true });
      else kept.push({ id: m[1]!, version: m[2]!, at });
    }
    return kept;
  }

  /** The cards, and what was deleted in the last 30 days (never its name). */
  list(): Promise<{ designs: FolderCard[]; deleted: { id: string; version: string; at: number }[]; most: number }> {
    return this.alone(async () => {
      const designs = [];
      for (const name of await readdir(this.root)) {
        const id = LIVE.exec(name)?.[1], card = id && (await this.card(id));
        if (card) designs.push(card);
      }
      return { designs, deleted: await this.purge(), most: this.limits.file };
    });
  }

  get(id: string): Promise<{ card: FolderCard; design: string }> {
    return this.alone(async () => {
      const card = isId(id) ? await this.card(id) : null, design = card && (await this.read(`${id}.wcad`, this.limits.file + this.limits.card * 4, true));
      if (!card || !design) throw new Refused(404, 'not-here');
      return { card, design };
    });
  }

  /** `from`: the version it replaces, null for none. Sent again because the answer got lost, it is the same save. */
  save(given: unknown, from: unknown, design: unknown): Promise<{ version: string }> {
    const card = cardOf(given, this.limits);
    if (!card || (from !== null && !isId(from)) || typeof design !== 'string') throw new Refused(422, 'not-a-design');
    if (Buffer.byteLength(design) > this.limits.file) throw new Refused(413, 'too-big');
    let text: string;
    try { text = serializeProject(parseProject(design)); } catch { throw new Refused(422, 'not-a-design'); }
    const bytes = Buffer.from(`{"card":${JSON.stringify(card)},\n${text.slice(1)}`);
    if (Buffer.byteLength(text) > this.limits.file) throw new Refused(413, 'too-big');
    return this.alone(async () => {
      const name = `${card.id}.wcad`, there = await lstat(join(this.root, name)).catch(() => null), now = there && (await this.card(card.id));
      // Something with this name that is not one of our designs stays as it is.
      if (there && !now) throw new Refused(409, 'changed');
      if (now && now.version === card.version) return { version: card.version };
      if (now && now.version !== from) throw new Refused(409, 'changed');
      let size = bytes.length, count = 0;
      for (const folder of [this.root, join(this.root, 'deleted')]) for (const e of await readdir(folder, { withFileTypes: true })) {
        if (!e.isFile()) continue;
        count++;
        size += (await lstat(join(folder, e.name)).catch(() => null))?.size ?? 0;
      }
      if (size > this.limits.folder || (!now && count >= this.limits.designs)) throw new Refused(507, 'full');
      await this.write(card.id, name, bytes);
      return { version: card.version };
    });
  }

  /** Beside it first and then in its place, in one step: a half file never has the name of a design. */
  private async write(id: string, name: string, bytes: Buffer): Promise<void> {
    const half = join(this.root, `${id}.${randomBytes(8).toString('hex')}.tmp`);
    try {
      const file = await open(half, 'wx', 0o600);
      try {
        await file.writeFile(bytes);
        await file.sync();
      } finally {
        await file.close();
      }
      await this.check();
      await moved(half, join(this.root, name));
    } catch (e) {
      await rm(half, { force: true }).catch(() => undefined);
      throw e;
    }
  }

  /** Into the "deleted" folder, when it is still the version that was seen. */
  remove(id: unknown, version: unknown): Promise<object> {
    if (!isId(id) || !isId(version)) throw new Refused(422, 'not-a-design');
    return this.alone(async () => {
      const now = await this.card(id);
      if (!now) return {};
      if (now.version !== version) throw new Refused(409, 'changed');
      await moved(join(this.root, `${id}.wcad`), join(this.root, 'deleted', `${id}.${version}.${this.now()}.wcad`));
      await this.purge();
      return {};
    });
  }
}

/** A virus scanner or a backup may hold a file for a moment on Windows. */
async function moved(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      return await rename(from, to);
    } catch (e) {
      if (i >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      await new Promise((r) => setTimeout(r, 40 * 2 ** i));
    }
  }
}

export interface DesignSettings { folder: string; login: string; site: string }

/** Null when it is off. Throws (without the values) when it is only half set, or set in a way that would not be safe. */
export function designSettings(env: Record<string, string | undefined>): DesignSettings | null {
  const names = ['CHARM_DESIGNS_FOLDER', 'CHARM_DESIGNS_LOGIN', 'CHARM_DESIGNS_SITE'] as const, [folder, login, site] = names.map((n) => env[n]?.trim() ?? '') as [string, string, string];
  if (!folder && !login && !site) return null;
  const missing = names.filter((n) => !env[n]?.trim());
  if (missing.length) throw new Error(`${missing.join(' and ')} not set`);
  let url: URL | null = null;
  try { url = new URL(site); } catch { /* below */ }
  if (!url || url.origin !== site || !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1'))) throw new Error('CHARM_DESIGNS_SITE must be the https address of the app, with nothing after the name');
  if (!isAbsolute(folder)) throw new Error('CHARM_DESIGNS_FOLDER must be a full path');
  return { folder, login: login.toLowerCase(), site };
}

export interface DesignRequests {
  /** This is the owner, at the app's own address. */
  isOwner(req: IncomingMessage): boolean;
  answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void>;
}

export async function designRequests({ folder, login, site }: DesignSettings, limits: Limits = LIMITS): Promise<DesignRequests> {
  const store = await DesignFolder.open(folder, limits), host = new URL(site).host;
  let minute = 0, asked = 0, uploads = 0;

  const isOwner = (req: IncomingMessage) => req.headers['tailscale-funnel-request'] === undefined && String(req.headers['tailscale-user-login'] ?? '').toLowerCase() === login && req.headers.host?.toLowerCase() === host;

  /** Another website can make the owner's browser ask, but not with these marks: the browser sets the first two, and the third needs a permission that is never given. */
  const fromTheApp = ({ headers, method }: IncomingMessage) => headers['sec-fetch-site'] === 'same-origin' && headers['x-charm-designs'] === '1' && (headers.origin === site || (method === 'GET' && headers.origin === undefined));

  const body = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
    if (!/^application\/json(; ?charset=utf-8)?$/i.test(req.headers['content-type'] ?? '') || req.headers['content-encoding']) throw new Refused(415, 'not-allowed');
    // As text inside JSON a design is a little longer.
    const most = limits.file * 1.5 + limits.card * 4, parts: Buffer[] = [];
    if (Number(req.headers['content-length'] ?? 0) > most) throw new Refused(413, 'too-big');
    if (uploads >= limits.uploadsAtOnce) throw new Refused(429, 'busy');
    uploads++;
    try {
      let size = 0;
      for await (const part of req as AsyncIterable<Buffer>) {
        if ((size += part.length) > most) throw new Refused(413, 'too-big');
        parts.push(part);
      }
    } finally {
      uploads--;
    }
    try {
      const v: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)));
      if (isObj(v)) return v;
    } catch { /* below */ }
    throw new Refused(422, 'not-a-design');
  };

  const work = async (req: IncomingMessage, path: string): Promise<object> => {
    if (!isOwner(req) || !fromTheApp(req)) throw new Refused(403, 'not-allowed');
    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) [minute, asked] = [now, 0];
    if (++asked > limits.requestsPerMinute) throw new Refused(429, 'busy');
    if (req.method === 'GET') return path === DESIGNS_PATH ? store.list() : store.get(path.slice(DESIGNS_PATH.length + 1));
    if (req.method !== 'POST') throw new Refused(405, 'not-allowed');
    if (path === `${DESIGNS_PATH}/save`) { const b = await body(req); return store.save(b.card, b.from, b.design); }
    if (path === `${DESIGNS_PATH}/delete`) { const b = await body(req); return store.remove(b.id, b.version); }
    throw new Refused(404, 'not-here');
  };

  return {
    isOwner,
    async answer(req, res, path) {
      let code = 200, said: object;
      try {
        said = await work(req, path);
      } catch (e) {
        code = e instanceof Refused ? e.code : 500;
        said = { error: e instanceof Refused ? e.word : 'failed' };
      }
      if (res.destroyed) return;
      // Data only: never shown as a page, never kept, never for another site.
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="designs.json"', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store', ...(!req.complete && { Connection: 'close' }),
      });
      // A body that was refused is not read to its end.
      res.end(JSON.stringify(said), () => { if (!req.complete) req.destroy(); });
    },
  };
}

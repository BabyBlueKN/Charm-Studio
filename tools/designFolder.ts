/**
 * The owner's designs in one folder on this PC, for their phone and their computer (W-27, docs/design/PHONE_AND_COMPUTER.md).
 * Off unless it is switched on (docs/DEPLOYMENT.md). `DesignFolder` is the only code that writes; `designRequests` decides who may ask.
 *
 * One design is one file, `<id>.wcad`: a normal design file with its card (name, version, picture) on the first line, so the list
 * never reads whole designs and the two can never disagree. A save names the version it replaces and is refused when the folder has
 * another one. Nothing here logs, and no answer holds a path or what went wrong inside.
 *
 * With a switch of its own it also keeps My filaments, My shapes and the fit tests, in three files of fixed names. A device sends only what it changed,
 * and that is joined with the file here (apps/web/src/state/joinLists.ts), one after another, so no list ever replaces another one.
 */
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, open, readdir, realpath, rename, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join, parse, resolve } from 'node:path';
import { parseProject, serializeProject } from '@charm-studio/document';
import { FITS_MAX, fitsFile, isEmptyFit, isShapeId, joinFits, joinRolls, joinShapes, noShapes, readFits, readGone, readRolls, readShapes, readWholeShape, rollsFile, shapesFile, type Fits, type GoneShape, type Rolls, type Shape, type Shapes } from '../apps/web/src/state/joinLists';
import { OWNED_MAX } from '../apps/web/src/printing/ownedLimits';
import { SHAPES_MAX } from '@charm-studio/persistence';
import { dataOnly, ownerOnly, ownerSettings, Refused as RefusedWith, type OwnerOnly } from './ownerOnly';

export const DESIGNS_PATH = '/__charm_designs';
const DAY = 86_400_000;
export const LIMITS = {
  /** One design, and everything in the folder with what was deleted (bytes); how many designs. */
  file: 32 * 2 ** 20, folder: 2 * 2 ** 30, designs: 2000,
  /** Deleted designs are kept this long (ms). */
  deleted: 30 * DAY,
  /** The first line of a file, with its picture (characters). */
  card: 400_000, picture: 300_000,
  /** My filaments, My shapes and the fit tests, and how much of My shapes goes in one answer (bytes). */
  filaments: 2 * 2 ** 20, shapes: 32 * 2 ** 20, fits: 2 ** 20, answer: 8 * 2 ** 20,
  requestsPerMinute: 300, uploadsAtOnce: 3,
};
export type Limits = typeof LIMITS;

const ID = /^n_[0-9a-z]{14}$/;
const LIVE = /^(n_[0-9a-z]{14})\.wcad$/;
const GONE = /^(n_[0-9a-z]{14})\.(n_[0-9a-z]{14})\.(\d{13})\.wcad$/;
const HALF = /^(n_[0-9a-z]{14}|my-filaments|my-shapes|my-fit-tests)\.[0-9a-f]{16}\.tmp$/;
/** The only names of the lists. */
export const LISTS = { filaments: 'my-filaments.json', shapes: 'my-shapes.json', fits: 'my-fit-tests.json' } as const;

export interface FolderCard { id: string; version: string; name: string; about: string; savedAt: string; picture: Record<string, unknown> | null }
type Word = 'not-allowed' | 'not-here' | 'changed' | 'too-big' | 'full' | 'not-a-design' | 'busy' | 'failed' | 'broken';
/** Said to the app: a number and one fixed word. */
export class Refused extends RefusedWith<Word> {}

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
  private lists = new Map<string, { mark: string; list: unknown }>();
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
      const { size, count } = await this.used();
      if (size + bytes.length > this.limits.folder || (!now && count >= this.limits.designs)) throw new Refused(507, 'full');
      await this.write(card.id, name, bytes);
      return { version: card.version };
    });
  }

  /** Everything in the folder, with what was deleted. */
  private async used(): Promise<{ size: number; count: number }> {
    let size = 0, count = 0;
    for (const folder of [this.root, join(this.root, 'deleted')]) for (const e of await readdir(folder, { withFileTypes: true })) {
      if (!e.isFile()) continue;
      count++;
      size += (await lstat(join(folder, e.name)).catch(() => null))?.size ?? 0;
    }
    return { size, count };
  }

  /** One of the lists; `none` when there is no file yet. A file that is something else, or not whole, is never read in part and never replaced. */
  private async listed<T>(name: string, most: number, none: T, reader: (v: unknown) => T | null | Promise<T | null>): Promise<T> {
    const s = await lstat(join(this.root, name)).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e; return null; });
    if (!s) return none;
    const mark = `${s.mtimeMs}:${s.size}:${s.ino}`, known = this.lists.get(name);
    if (known?.mark === mark) return known.list as T;
    const text = await this.read(name, most, true);
    let list: T | null = null;
    try { list = text === null ? null : await reader(JSON.parse(text.replace(/^\uFEFF/, ''))); } catch { /* not whole */ }
    if (list === null) throw new Refused(409, 'broken');
    this.lists.set(name, { mark, list });
    return list;
  }

  private async keep(name: string, most: number, text: string, list: unknown): Promise<void> {
    const bytes = Buffer.from(text);
    if (bytes.length > most || (await this.used()).size + bytes.length > this.limits.folder) throw new Refused(507, 'full');
    await this.write(name.replace('.json', ''), name, bytes);
    const s = await lstat(join(this.root, name));
    this.lists.set(name, { mark: `${s.mtimeMs}:${s.size}:${s.ino}`, list });
  }

  private rolls = () => this.listed<Rolls>(LISTS.filaments, this.limits.filaments, new Map(), readRolls);
  /** My filaments, with the times. */
  filaments(): Promise<object> { return this.alone(async () => rollsFile((await this.rolls()).values())); }

  /** Join what a device has changed into it. Sent twice it counts once. */
  joinFilaments(given: unknown): Promise<object> {
    const more = readRolls(given);
    if (!more) throw new Refused(422, 'not-a-design');
    return this.alone(async () => {
      const there = await this.rolls(), all = joinRolls(there.values(), more.values()), file = rollsFile(all.values()), text = `${JSON.stringify(file, null, 1)}\n`;
      if ([...all.values()].filter((r) => r.rolls).length > OWNED_MAX) throw new Refused(507, 'full');
      if (text !== `${JSON.stringify(rollsFile(there.values()), null, 1)}\n`) await this.keep(LISTS.filaments, this.limits.filaments, text, all);
      return file;
    });
  }

  private tests = () => this.listed<Fits>(LISTS.fits, this.limits.fits, new Map(), readFits);
  /** Which gap fitted on which printer, with the times. */
  fits(): Promise<object> { return this.alone(async () => fitsFile((await this.tests()).values())); }
  /** As `joinFilaments`. */
  joinFits(given: unknown): Promise<object> {
    const more = readFits(given);
    if (!more) throw new Refused(422, 'not-a-design');
    return this.alone(async () => {
      const there = await this.tests(), all = joinFits(there.values(), more.values()), file = fitsFile(all.values()), text = `${JSON.stringify(file, null, 1)}\n`;
      if ([...all.values()].filter((f) => !isEmptyFit(f)).length > FITS_MAX) throw new Refused(507, 'full');
      if (text !== `${JSON.stringify(fitsFile(there.values()), null, 1)}\n`) await this.keep(LISTS.fits, this.limits.fits, text, all);
      return file;
    });
  }

  // Other requests are answered between two shapes.
  private drawn = () => this.listed<Shapes>(LISTS.shapes, this.limits.shapes, noShapes, (v) => readShapes(v, SHAPES_MAX, () => new Promise((go) => { setImmediate(go); })));
  private static told = ({ shapes, gone }: Shapes) => ({ shapes: [...shapes.values()].map(({ id, at, name }) => ({ id, at, name })), removed: [...gone.values()].map(({ id, at }) => ({ id, at })) });
  /** My shapes: which there are and which were removed, without the drawings. */
  shapes(): Promise<object> { return this.alone(async () => DesignFolder.told(await this.drawn())); }

  /** The shapes with these ids, as many as fit in one answer; `left` are the ids to ask for again. */
  readShapes(ids: unknown): Promise<{ shapes: Shape[]; left: string[] }> {
    if (!Array.isArray(ids) || ids.length > SHAPES_MAX || !ids.every(isShapeId)) throw new Refused(422, 'not-a-design');
    return this.alone(async () => {
      const { shapes } = await this.drawn(), some: Shape[] = [];
      let size = 0, k = 0;
      for (; k < ids.length && size < this.limits.answer; k++) {
        const s = shapes.get(ids[k] as string);
        if (!s) continue;
        some.push(s);
        size += s.text.length;
      }
      return { shapes: some, left: ids.slice(k) as string[] };
    });
  }

  /** Join what a device has changed into it. A drawing that cannot be read is left out, and its id is in `refused`. */
  joinShapes(given: Record<string, unknown>): Promise<object> {
    const { shapes, removed } = given;
    if (!Array.isArray(shapes) || !Array.isArray(removed) || shapes.length > SHAPES_MAX) throw new Refused(422, 'not-a-design');
    const gone = removed.map(readGone), refused: string[] = [], good: Shape[] = [];
    if (gone.includes(null)) throw new Refused(422, 'not-a-design');
    for (const raw of shapes) {
      const s = readWholeShape(raw), id: unknown = isObj(raw) ? raw.id : null;
      if (s) good.push(s);
      else if (isShapeId(id)) refused.push(id);
      else throw new Refused(422, 'not-a-design');
    }
    return this.alone(async () => {
      const there = await this.drawn(), old = this.now() - this.limits.deleted;
      let all = joinShapes(there, { shapes: good, gone: gone as GoneShape[] });
      if (all.shapes.size > SHAPES_MAX) throw new Refused(507, 'full');
      const without = (keep: (g: GoneShape) => boolean): Shapes => ({ shapes: all.shapes, gone: new Map([...all.gone].map(([id, g]) => [id, g.was && !keep(g) ? { id, at: g.at } : g])) });
      if (good.length || gone.length) {
        all = without((g) => g.at > old);
        // Room for what is there goes before what was removed.
        if (Buffer.byteLength(shapesFile(all)) > this.limits.shapes) all = without(() => false);
        const text = shapesFile(all);
        if (text !== shapesFile(there)) await this.keep(LISTS.shapes, this.limits.shapes, text, all);
      }
      return { ...DesignFolder.told(all), refused };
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
  const set = ownerSettings(env, 'CHARM_DESIGNS', 'CHARM_DESIGNS_FOLDER');
  if (!set) return null;
  if (!isAbsolute(set.main)) throw new Error('CHARM_DESIGNS_FOLDER must be a full path');
  return { folder: set.main, login: set.login, site: set.site };
}

/** My filaments, My shapes and the fit tests in the folder too: a switch of its own, off unless it says "on". Throws when it says something else. */
export function listsSetting(env: Record<string, string | undefined>): boolean {
  const said = env.CHARM_DESIGNS_LISTS?.trim() ?? '';
  if (said && said !== 'on') throw new Error('CHARM_DESIGNS_LISTS must be "on", or not set');
  return said === 'on';
}

export interface DesignRequests {
  isOwner: OwnerOnly['isOwner'];
  /** My filaments, My shapes and the fit tests are kept too. */
  lists: boolean;
  answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void>;
}

export async function designRequests({ folder, login, site }: DesignSettings, limits: Limits = LIMITS, lists = false): Promise<DesignRequests> {
  const store = await DesignFolder.open(folder, limits), who = ownerOnly({ login, site }, 'x-charm-designs', limits.requestsPerMinute);
  let uploads = 0;

  // As text inside JSON a design is a little longer.
  const body = async (req: IncomingMessage, most = limits.file * 1.5 + limits.card * 4): Promise<Record<string, unknown>> => {
    if (!/^application\/json(; ?charset=utf-8)?$/i.test(req.headers['content-type'] ?? '') || req.headers['content-encoding']) throw new Refused(415, 'not-allowed');
    const parts: Buffer[] = [];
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
    who.check(req);
    const list = lists && path.startsWith(`${DESIGNS_PATH}/`) ? path.slice(DESIGNS_PATH.length + 1) : '';
    if (req.method === 'GET' && list === 'filaments') return store.filaments();
    if (req.method === 'GET' && list === 'shapes') return store.shapes();
    if (req.method === 'GET' && list === 'fits') return store.fits();
    if (req.method === 'POST' && list === 'fits') return store.joinFits(await body(req, limits.fits));
    if (req.method === 'POST' && list === 'filaments') return store.joinFilaments(await body(req, limits.filaments));
    if (req.method === 'POST' && list === 'shapes') return store.joinShapes(await body(req, limits.shapes + limits.filaments));
    if (req.method === 'POST' && list === 'shapes/read') return store.readShapes((await body(req, limits.filaments)).ids);
    if (req.method === 'GET') return path === DESIGNS_PATH ? store.list() : store.get(path.slice(DESIGNS_PATH.length + 1));
    if (req.method !== 'POST') throw new Refused(405, 'not-allowed');
    if (path === `${DESIGNS_PATH}/save`) { const b = await body(req); return store.save(b.card, b.from, b.design); }
    if (path === `${DESIGNS_PATH}/delete`) { const b = await body(req); return store.remove(b.id, b.version); }
    throw new Refused(404, 'not-here');
  };

  return {
    isOwner: who.isOwner,
    lists,
    async answer(req, res, path) {
      let code = 200, said: object;
      try {
        said = await work(req, path);
      } catch (e) {
        code = e instanceof RefusedWith ? e.code : 500;
        said = { error: e instanceof RefusedWith ? e.word : 'failed' };
      }
      if (res.destroyed) return;
      res.writeHead(code, dataOnly('application/json; charset=utf-8', 'designs.json', req));
      // A body that was refused is not read to its end.
      res.end(JSON.stringify(said), () => { if (!req.complete) req.destroy(); });
    },
  };
}

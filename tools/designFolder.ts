/**
 * The owner's designs in one folder on this PC, for their phone and their computer (W-27, docs/design/PHONE_AND_COMPUTER.md).
 * Off unless it is switched on (docs/DEPLOYMENT.md). `DesignFolder` is the only code that writes; `designRequests` decides who may ask.
 *
 * One design is one file, `<id>.wcad`: a normal design file with its card (name, version, picture) on the first line, so the list
 * never reads whole designs and the two can never disagree. A save names the version it replaces and is refused when the folder has
 * another one. Nothing here logs, and no answer holds a path or what went wrong inside.
 *
 * With a switch of its own it also keeps the filaments of the Inventory, My shapes, the fit tests and what was learned, in files of fixed names. A device sends only what
 * it changed, and that is joined with the file here, one after another, so no list ever replaces another one. Filaments.csv is also
 * changed by hand (docs/design/INVENTORY.md): what is new in it since it was last read counts as changed when it was saved.
 */
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, open, readdir, realpath, rename, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join, parse, resolve } from 'node:path';
import { parseProject, serializeProject } from '@charm-studio/document';
import { joinShared, noShared, readShared, sharedFile, type Shared } from '@charm-studio/learning';
import { decodeText } from '../apps/web/src/inventory/csv';
import { FILAMENTS, type Filament } from '../apps/web/src/inventory/filaments';
import { JOBS, type Job } from '../apps/web/src/inventory/jobs';
import { badLines, join as joinRows, keyed, live, readSent, readTable, seenInFile, toSend, writeTable, type BadLine, type Entries, type Table, type TableFault } from '../apps/web/src/inventory/table';
import { FITS_MAX, fitsFile, isEmptyFit, isShapeId, joinFits, joinShapes, noShapes, readFits, readGone, readRolls, readShapes, readWholeShape, shapesFile, type Fits, type GoneShape, type Shape, type Shapes } from '../apps/web/src/state/joinLists';
import { SHAPES_MAX } from '@charm-studio/persistence';
import { dataOnly, ownerOnly, ownerSettings, Refused as RefusedWith, type OwnerOnly } from './ownerOnly';

export const DESIGNS_PATH = '/__charm_designs';
const DAY = 86_400_000;
export const LIMITS = {
  /**
   * One design, and everything in the folder with what was deleted (bytes); how many designs. Measured on 2026-12-29: 128 MB take this
   * program 0.9 GB and hold it up for 2 s, 192 MB take 1.3 GB and 3.3 s. A design travels as a text inside JSON, and from 256 MB on Node
   * ends there without a word, and the app with it. So this is not to be raised further without another way of sending.
   */
  file: 128 * 2 ** 20, folder: 2 * 2 ** 30, designs: 2000,
  /** Deleted designs are kept this long (ms). */
  deleted: 30 * DAY,
  /** The first line of a file, with its picture (characters). */
  card: 400_000, picture: 300_000,
  /** The filaments, the saved prints that wait, My shapes and the fit tests, and how much of My shapes goes in one answer (bytes). */
  filaments: 2 * 2 ** 20, prints: 2 * 2 ** 20, shapes: 32 * 2 ** 20, fits: 2 ** 20, learned: 2 ** 20, answer: 8 * 2 ** 20,
  requestsPerMinute: 300, uploadsAtOnce: 3,
};
export type Limits = typeof LIMITS;

const ID = /^n_[0-9a-z]{14}$/;
const LIVE = /^(n_[0-9a-z]{14})\.wcad$/;
const GONE = /^(n_[0-9a-z]{14})\.(n_[0-9a-z]{14})\.(\d{13})\.wcad$/;
const HALF = /^(n_[0-9a-z]{14}|my-shapes|my-fit-tests|what-i-learned|saved-prints|Filaments|filaments-times)\.[0-9a-f]{16}\.tmp$/;
/** The list as it was before lines were taken out of the file by hand. */
const COPY = /^Filaments\.(\d{13})\.csv$/;
/** The only names of the lists. `times`: when each row of the filaments last changed, and what was removed. `before`: the filaments until 2026-12-24, taken over once. `prints`: what was saved and not printed yet. */
export const LISTS = { filaments: FILAMENTS.file, times: 'filaments-times.json', before: 'my-filaments.json', prints: JOBS.file, shapes: 'my-shapes.json', fits: 'my-fit-tests.json', learned: 'what-i-learned.json' } as const;

export interface FolderCard { id: string; version: string; name: string; about: string; savedAt: string; picture: Record<string, unknown> | null }
type Word = 'not-allowed' | 'not-here' | 'changed' | 'too-big' | 'full' | 'not-a-design' | 'busy' | 'failed' | 'broken' | 'open';
/** Said to the app: a number and one fixed word. */
export class Refused extends RefusedWith<Word> {}
/** The file here is not the one any more that the work went on from: it is read again, and the work done once more. */
class Overtaken extends Refused { constructor() { super(409, 'changed'); } }
/** What the app is told about the filaments. `bad`: lines of the file that cannot be read, or why none can. */
export type Stock = { mark: string } & ({ same: true } | (ReturnType<typeof toSend<Filament>> & { bad: BadLine[] }) | TableFault);
interface Stocked { mark: string; all: Entries<Filament>; table: Table<Filament> | null; text: string | null; fault: TableFault | null }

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

/** Tells whether a file is still the one that was read or written. */
const markOf = (s: { mtimeMs: number; size: number; ino: number }): string => `${s.mtimeMs}:${s.size}:${s.ino}`;
/** Excel holds the file that it shows. */
function held(e: NodeJS.ErrnoException): never {
  if (['EPERM', 'EACCES', 'EBUSY'].includes(e.code ?? '')) throw new Refused(423, 'open');
  throw e;
}

export class DesignFolder {
  /** One thing at a time: what a save has checked is still so when it writes. */
  private queue: Promise<unknown> = Promise.resolve();
  private seen = new Map<string, { mark: string; card: FolderCard | null }>();
  private lists = new Map<string, { mark: string; list: unknown }>();
  private stock: Stocked | null = null;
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

  /** `alone`, and once more from the start when a file was changed by hand before it could be written. */
  private again<T>(work: () => Promise<T>): Promise<T> {
    return this.alone(async () => {
      for (let i = 0; ; i++) {
        try { return await work(); } catch (e) { if (!(e instanceof Overtaken) || i >= 3) throw e; }
      }
    });
  }

  /** Both folders are still themselves, not links to somewhere else (a junction counts as one). */
  private async check(): Promise<void> {
    for (const at of [this.root, join(this.root, 'deleted')]) {
      if (!(await lstat(at)).isDirectory() || (await realpath(at)) !== at) throw new Refused(503, 'failed');
    }
  }

  /** Reads a plain file, never through a link; null when there is none. */
  private async read(name: string, most: number, whole: boolean): Promise<string | null> { return (await this.bytes(name, most, whole))?.toString('utf8') ?? null; }
  private async bytes(name: string, most: number, whole: boolean): Promise<Buffer | null> {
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
      return bytes.subarray(0, got);
    } finally {
      await file.close();
    }
  }

  private async card(id: string): Promise<FolderCard | null> {
    const name = `${id}.wcad`, s = await lstat(join(this.root, name)).catch(() => null);
    if (!s?.isFile()) return null;
    const mark = markOf(s), known = this.seen.get(id);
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
      const copy = COPY.exec(e.name);
      if (copy && e.isFile() && Number(copy[1]) + this.limits.deleted < this.now()) await rm(join(this.root, 'deleted', e.name), { force: true });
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
    let seen = false;
    return this.again(async () => {
      const name = `${card.id}.wcad`, there = await lstat(join(this.root, name)).catch(() => null), now = there && (await this.card(card.id));
      // Something with this name that is not one of our designs stays as it is.
      if (there && !now) throw new Refused(409, 'changed');
      // Deleted while this waited: whether it comes back is not decided here.
      if (!now && seen) throw new Refused(409, 'changed');
      seen = !!now;
      if (now && now.version === card.version) return { version: card.version };
      if (now && now.version !== from) throw new Refused(409, 'changed');
      const { size, count } = await this.used();
      if (size + bytes.length > this.limits.folder || (!now && count >= this.limits.designs)) throw new Refused(507, 'full');
      await this.write(card.id, name, bytes, there ? markOf(there) : 'none');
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

  /** A list; `none` when there is no file yet. A file that is something else, or not whole, is never read in part and never replaced. */
  private async listed<T>(name: string, most: number, none: T, reader: (v: unknown) => T | null | Promise<T | null>): Promise<T> {
    const s = await lstat(join(this.root, name)).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e; return null; });
    if (!s) { this.lists.delete(name); return none; }
    const mark = markOf(s), known = this.lists.get(name);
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
    this.lists.set(name, { mark: await this.write(name.replace('.json', ''), name, bytes, this.lists.get(name)?.mark ?? 'none'), list });
  }

  private async markOf(name: string): Promise<{ mark: string; at: number; file: boolean }> {
    const s = await lstat(join(this.root, name)).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e; return null; });
    return s ? { mark: markOf(s), at: Math.round(s.mtimeMs), file: s.isFile() } : { mark: 'none', at: 0, file: true };
  }

  /** The filaments as they are in the file now, with what was changed there by hand since it was last read. */
  private async stocked(): Promise<Stocked> {
    const file = await this.markOf(LISTS.filaments), times = await this.markOf(LISTS.times), old = await this.markOf(LISTS.before), mark = [file, times, old].map((m) => m.mark).join(' ');
    if (this.stock?.mark === mark) return this.stock;
    // A link or a folder of this name is none of ours.
    if (![file, times, old].every((m) => m.file)) throw new Refused(409, 'broken');
    let known: Entries<Filament> = new Map();
    if (times.mark !== 'none') {
      const text = await this.read(LISTS.times, this.limits.filaments * 2, true).catch(held);
      try { known = readSent(FILAMENTS, JSON.parse(text ?? '')) ?? known; } catch { /* below */ }
      // Only times are lost with it: the rows are in the file, and count from when that was saved. Kept, in case it was something else.
      if (!known.size && text !== null && !/"rows": ?\[\]/.test(text)) await moved(join(this.root, LISTS.times), join(this.root, 'deleted', `filaments-times.${this.now()}.json`));
    }
    const broken = (fault: TableFault): Stocked => (this.stock = { mark, all: known, table: null, text: null, fault });
    let table: Table<Filament> | null = null, text: string | null = null, all = known;
    if (file.mark !== 'none') {
      const bytes = await this.bytes(LISTS.filaments, this.limits.filaments, true).catch(held);
      if (!bytes) return broken({ fault: 'long', line: 1 });
      const read = readTable(FILAMENTS, (text = decodeText(bytes)));
      if ('fault' in read) return broken(read);
      table = keyed(read, known);
      all = seenInFile(FILAMENTS, known, table, Math.min(file.at, this.now()));
    }
    const before = old.mark === 'none' ? null : await this.before();
    if (before) all = joinRows(FILAMENTS, all.values(), before.values());
    // A file that could not be opened again is never written.
    if (before && live(all).length > FILAMENTS.most) throw new Refused(507, 'full');
    // Whatever was taken out by hand can be found again for a while.
    if (live(known).some((e) => !all.get(e.key)?.item)) await this.write('Filaments', join('deleted', `Filaments.${this.now()}.csv`), Buffer.from(writeTable(FILAMENTS, known, null)));
    this.stock = { mark, all, table, text, fault: null };
    if (before || (file.mark === 'none' && live(all).length)) await this.keepStock(all);
    else if (!sameEntries(all, known)) await this.keepTimes(all);
    if (before) { await moved(join(this.root, LISTS.before), join(this.root, 'deleted', `my-filaments.${this.now()}.json`)); this.marked(2, 'none'); }
    return this.stock;
  }

  /** The list of before, by the names of the catalogue. Null when it cannot be read: then it stays where it is. */
  private async before(): Promise<Entries<Filament> | null> {
    const text = await this.read(LISTS.before, this.limits.filaments, true);
    let rolls: ReturnType<typeof readRolls> = null;
    try { rolls = text === null ? null : readRolls(JSON.parse(text.replace(/^\uFEFF/, ''))); } catch { /* not whole */ }
    if (!rolls) return null;
    // Only then: the catalogue is large, and the server needs it for nothing else.
    const [{ fromRolls }, { mergeVendors }, { bambuCatalog }, { vendorData }] = await Promise.all([import('../apps/web/src/inventory/known'), import('@charm-studio/catalog'), import('@charm-studio/catalog/bambu'), import('@charm-studio/catalog/vendors')]);
    return fromRolls(rolls.values(), mergeVendors(bambuCatalog, vendorData).filaments);
  }

  /** One of the three files is now as it was written here. How the others are is only noted when they are read. */
  private marked(which: 0 | 1 | 2, mark: string): void {
    this.stock!.mark = this.stock!.mark.split(' ').map((m, i) => (i === which ? mark : m)).join(' ');
  }
  private async keepTimes(all: Entries<Filament>): Promise<void> {
    const mark = await this.write('filaments-times', LISTS.times, Buffer.from(`${JSON.stringify(toSend(FILAMENTS, all.values()))}\n`));
    this.stock = { ...this.stock!, all };
    this.marked(1, mark);
  }
  /** The file first and then the times: after a crash between the two what is new in the file counts as changed by hand, which it is as well. */
  private async keepStock(all: Entries<Filament>): Promise<void> {
    const { table, text, mark } = this.stock!, next = writeTable(FILAMENTS, all, table), bytes = Buffer.from(next);
    if (next !== text) {
      if (bytes.length > this.limits.filaments || (await this.used()).size + 2 * bytes.length > this.limits.folder) throw new Refused(507, 'full');
      const written = await this.write('Filaments', LISTS.filaments, bytes, mark.split(' ')[0]).catch(held);
      this.stock = { ...this.stock!, text: next, table: keyed(readTable(FILAMENTS, next) as Table<Filament>, all) };
      this.marked(0, written);
    }
    await this.keepTimes(all);
  }

  private static stockSaid = (s: Stocked): Stock => ({ mark: s.mark, ...(s.fault ?? { ...toSend(FILAMENTS, s.all.values()), bad: s.table ? badLines(s.table) : [] }) });
  /** The filaments, with the times. */
  filaments(): Promise<Stock> { return this.again(async () => { try { return DesignFolder.stockSaid(await this.stocked()); } catch (e) { this.stock = null; throw e; } }); }

  /** Join what a device has changed into them. Sent twice it counts once. `mark`: what the device has seen; when nothing is new it hears only that. */
  joinFilaments(given: Record<string, unknown>): Promise<Stock> {
    const more = readSent(FILAMENTS, given);
    if (!more) throw new Refused(422, 'not-a-design');
    return this.again(async () => {
      const s = await this.stocked();
      if (!more.size) return given.mark === s.mark ? { mark: s.mark, same: true } : DesignFolder.stockSaid(s);
      // A file that is only half understood is never written.
      if (s.fault) throw new Refused(409, 'broken');
      const all = joinRows(FILAMENTS, s.all.values(), more.values());
      if (live(all).length > FILAMENTS.most) throw new Refused(507, 'full');
      try {
        if (!sameEntries(all, s.all)) await this.keepStock(all);
        return DesignFolder.stockSaid(this.stock!);
      } catch (e) {
        this.stock = null;
        throw e;
      }
    });
  }

  private tests = () => this.listed<Fits>(LISTS.fits, this.limits.fits, new Map(), readFits);
  /** Which gap fitted on which printer, with the times. */
  fits(): Promise<object> { return this.alone(async () => fitsFile((await this.tests()).values())); }
  /** As `joinFilaments`. */
  joinFits(given: unknown): Promise<object> {
    const more = readFits(given);
    if (!more) throw new Refused(422, 'not-a-design');
    return this.again(async () => {
      const there = await this.tests(), all = joinFits(there.values(), more.values()), file = fitsFile(all.values()), text = `${JSON.stringify(file, null, 1)}\n`;
      if ([...all.values()].filter((f) => !isEmptyFit(f)).length > FITS_MAX) throw new Refused(507, 'full');
      if (text !== `${JSON.stringify(fitsFile(there.values()), null, 1)}\n`) await this.keep(LISTS.fits, this.limits.fits, text, all);
      return file;
    });
  }

  private known = () => this.listed<Shared>(LISTS.learned, this.limits.learned, noShared, readShared);
  /** What was learned from use (W-72), with what each device has seen. */
  learned(): Promise<object> { return this.alone(async () => sharedFile(await this.known())); }
  /** As `joinFilaments`. The oldest entries go when there are too many. */
  joinLearned(given: unknown): Promise<object> {
    const more = readShared(given);
    // What cannot be read stays in the file, but nothing like that is taken from a device.
    if (!more || more.aside) throw new Refused(422, 'not-a-design');
    return this.again(async () => {
      const there = await this.known(), all = joinShared(there, more);
      // Entries of more devices than may be known: nothing is changed.
      if (!all) throw new Refused(507, 'full');
      const text = `${JSON.stringify(sharedFile(all), null, 1)}\n`;
      if (text !== `${JSON.stringify(sharedFile(there), null, 1)}\n`) await this.keep(LISTS.learned, this.limits.learned, text, all);
      return sharedFile(all);
    });
  }

  private waiting = () => this.listed<Entries<Job>>(LISTS.prints, this.limits.prints, new Map(), (v) => readSent(JOBS, v));
  /** Saved prints that wait to be printed. */
  prints(): Promise<object> { return this.alone(async () => toSend(JOBS, (await this.waiting()).values())); }
  /** Join what a device has changed into them. */
  joinPrints(given: Record<string, unknown>): Promise<object> {
    const more = readSent(JOBS, given);
    if (!more) throw new Refused(422, 'not-a-design');
    return this.again(async () => {
      const there = await this.waiting(), all = joinRows(JOBS, there.values(), more.values());
      if (live(all).length > JOBS.most) throw new Refused(507, 'full');
      const text = `${JSON.stringify(toSend(JOBS, all.values()))}\n`;
      if (text !== `${JSON.stringify(toSend(JOBS, there.values()))}\n`) await this.keep(LISTS.prints, this.limits.prints, text, all);
      return toSend(JOBS, all.values());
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
    return this.again(async () => {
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

  /** Beside it first and then in its place, in one step: a half file never has the name of a design. `over`: the mark of the file it takes the place of ("none"). */
  private async write(id: string, name: string, bytes: Buffer, over?: string): Promise<string> {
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
      // Of the file as it is written here, before it has its name: a change by hand right after that is seen as one.
      const mark = markOf(await lstat(half));
      await moved(half, join(this.root, name), over === undefined ? undefined : () => this.stillThere(name, over));
      return mark;
    } catch (e) {
      await rm(half, { force: true }).catch(() => undefined);
      throw e;
    }
  }

  private async stillThere(name: string, mark: string): Promise<void> { if ((await this.markOf(name)).mark !== mark) throw new Overtaken(); }

  /** Into the "deleted" folder, when it is still the version that was seen. */
  remove(id: unknown, version: unknown): Promise<object> {
    if (!isId(id) || !isId(version)) throw new Refused(422, 'not-a-design');
    return this.again(async () => {
      const now = await this.card(id);
      if (!now) return {};
      if (now.version !== version) throw new Refused(409, 'changed');
      const { mark } = this.seen.get(id)!;
      await moved(join(this.root, `${id}.wcad`), join(this.root, 'deleted', `${id}.${version}.${this.now()}.wcad`), () => this.stillThere(`${id}.wcad`, mark));
      await this.purge();
      return {};
    });
  }
}

const sameEntries = (a: Entries<Filament>, b: Entries<Filament>): boolean => a.size === b.size && [...a].every(([k, e]) => { const o = b.get(k); return o === e || (!!o && o.at === e.at && JSON.stringify(o.item) === JSON.stringify(e.item)); });

/** A virus scanner or a backup may hold a file for a moment on Windows. `still` is asked before every try: a person can save the file meanwhile. */
async function moved(from: string, to: string, still?: () => Promise<void>): Promise<void> {
  for (let i = 0; ; i++) {
    await still?.();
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

/** The filaments, My shapes and the fit tests in the folder too: a switch of its own, off unless it says "on". Throws when it says something else. */
export function listsSetting(env: Record<string, string | undefined>): boolean {
  const said = env.CHARM_DESIGNS_LISTS?.trim() ?? '';
  if (said && said !== 'on') throw new Error('CHARM_DESIGNS_LISTS must be "on", or not set');
  return said === 'on';
}

export interface DesignRequests {
  isOwner: OwnerOnly['isOwner'];
  /** The filaments, My shapes and the fit tests are kept too. */
  lists: boolean;
  answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void>;
}

export async function designRequests({ folder, login, site }: DesignSettings, limits: Limits = LIMITS, lists = false): Promise<DesignRequests> {
  const store = await DesignFolder.open(folder, limits), who = ownerOnly({ login, site }, 'x-charm-designs', limits.requestsPerMinute);
  let uploads = 0, holding = 0;

  // As text inside JSON a design is a little longer.
  const body = async (req: IncomingMessage, most = limits.file * 1.5 + limits.card * 4): Promise<Record<string, unknown>> => {
    if (!/^application\/json(; ?charset=utf-8)?$/i.test(req.headers['content-type'] ?? '') || req.headers['content-encoding']) throw new Refused(415, 'not-allowed');
    const parts: Buffer[] = [];
    if (Number(req.headers['content-length'] ?? 0) > most) throw new Refused(413, 'too-big');
    if (uploads >= limits.uploadsAtOnce) throw new Refused(429, 'busy');
    uploads++;
    let size = 0;
    try {
      for await (const part of req as AsyncIterable<Buffer>) {
        holding += part.length;
        if ((size += part.length) > most) throw new Refused(413, 'too-big');
        // Several large ones at once would take too much memory. The one that is refused is sent again later.
        if (holding > size && holding > limits.file * 1.5) throw new Refused(429, 'busy');
        parts.push(part);
      }
    } finally {
      uploads--;
      holding -= size;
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
    if (req.method === 'GET' && list === 'prints') return store.prints();
    if (req.method === 'GET' && list === 'shapes') return store.shapes();
    if (req.method === 'GET' && list === 'fits') return store.fits();
    if (req.method === 'GET' && list === 'learned') return store.learned();
    if (req.method === 'POST' && list === 'learned') return store.joinLearned(await body(req, limits.learned));
    if (req.method === 'POST' && list === 'fits') return store.joinFits(await body(req, limits.fits));
    if (req.method === 'POST' && list === 'filaments') return store.joinFilaments(await body(req, limits.filaments * 1.5));
    if (req.method === 'POST' && list === 'prints') return store.joinPrints(await body(req, limits.prints * 1.5));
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

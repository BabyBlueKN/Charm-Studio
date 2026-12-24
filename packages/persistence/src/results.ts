/**
 * What the steps of a split made, kept so that a large figure opens again quickly (W-12). Only ever a shortcut: whatever is missing, damaged
 * or half written here is worked out again, and everything here can be thrown away at any time. It has a database of its own, apart
 * from the designs of the person, and where the browser can do that a storage bucket of its own, which the browser empties by itself.
 */
import { wrap, type DBSchema, type IDBPDatabase } from 'idb';

/** Numbers of a mesh, words, and lists and objects of them. */
export type Plain = unknown;
export interface ResultCard {
  key: string;
  /** The file it was made from (`sumOf` its bytes), so that all of it goes when the model is deleted. */
  figure: string;
  /** Of the same kind only the last few are kept for a file. */
  kind: string;
  bytes: number;
  /** When it was kept or used last, by a count that only goes up. */
  used: number;
  /** `sumOf` what is kept. */
  sum: string;
}
export interface ResultRoom {
  /** All results together take this much at most, bytes. */
  mostBytes: number;
  /** One result that is larger is not kept. */
  mostEachBytes: number;
  /** So much is always left of what the browser gives this page, for the designs. */
  leaveBytes: number;
  /** How many of a kind are kept for one file; others as many as there is room for. */
  mostOf: Readonly<Record<string, number>>;
}
interface ResultsDB extends DBSchema {
  cards: { key: string; value: ResultCard };
  data: { key: string; value: { key: string; value: Plain } };
}

const rotl = (x: number, r: number): number => (x << r) | (x >>> (32 - r));
const mix = (h: number): number => { h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return h ^ (h >>> 16); };
/** A sum of 128 bits (MurmurHash3 x86-128): quick, and also there where the browser gives no `crypto.subtle`. It finds damage; it is no guard against intent. */
class Sum {
  private a = 0; private b = 0; private c = 0; private d = 0; private length = 0;
  bytes(v: Uint8Array): void {
    const whole = v.byteLength >>> 4, C1 = 0x239b961b, C2 = 0xab0e9789, C3 = 0x38b34ae5, C4 = 0xa1e38b93;
    const w = v.byteOffset % 4 ? new Uint32Array(v.slice(0, 16 * whole).buffer) : new Uint32Array(v.buffer, v.byteOffset, 4 * whole);
    let { a, b, c, d } = this;
    for (let i = 0; i < w.length; i += 4) {
      a ^= Math.imul(rotl(Math.imul(w[i]!, C1), 15), C2); a = (Math.imul((rotl(a, 19) + b) | 0, 5) + 0x561ccd1b) | 0;
      b ^= Math.imul(rotl(Math.imul(w[i + 1]!, C2), 16), C3); b = (Math.imul((rotl(b, 17) + c) | 0, 5) + 0x0bcaa747) | 0;
      c ^= Math.imul(rotl(Math.imul(w[i + 2]!, C3), 17), C4); c = (Math.imul((rotl(c, 15) + d) | 0, 5) + 0x96cd1c35) | 0;
      d ^= Math.imul(rotl(Math.imul(w[i + 3]!, C4), 18), C1); d = (Math.imul((rotl(d, 13) + a) | 0, 5) + 0x32ac3b17) | 0;
    }
    const left = v.byteLength - 16 * whole;
    this.a = a; this.b = b; this.c = c; this.d = d;
    if (left) { const end = new Uint8Array(16); end.set(v.subarray(16 * whole)); this.bytes(end); }
    this.length = (this.length + v.byteLength - (left ? 16 : 0)) | 0;
  }
  end(): string {
    const n = this.length;
    let a = this.a ^ n, b = this.b ^ n, c = this.c ^ n, d = this.d ^ n;
    a = (a + b + c + d) | 0; b = (b + a) | 0; c = (c + a) | 0; d = (d + a) | 0;
    a = mix(a); b = mix(b); c = mix(c); d = mix(d);
    a = (a + b + c + d) | 0; b = (b + a) | 0; c = (c + a) | 0; d = (d + a) | 0;
    return [a, b, c, d].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }
}
const words = new TextEncoder();
/**
 * A sum of a value: numbers to their last bit, lists of numbers with their kind, objects whatever the order of their names. What is `undefined` in
 * an object counts as not there, as it is not there either after saving.
 */
export function sumOf(value: Plain): string {
  const sum = new Sum(), one = new Float64Array(1), bits = new Uint8Array(one.buffer);
  let text = '';
  const flush = (): void => { if (text) { sum.bytes(words.encode(`${text.length}:${text}`)); text = ''; } };
  const walk = (v: Plain): void => {
    if (typeof v === 'number') {
      if (Number.isSafeInteger(v) && !Object.is(v, -0)) text += `i${v};`;
      // What is not a number has many forms in bits, and saving gives it another one.
      else { one[0] = Number.isNaN(v) ? NaN : v; text += 'd'; flush(); sum.bytes(bits); }
    } else if (typeof v === 'string') text += `s${v.length}:${v}`;
    else if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
      text += `${v.constructor.name}${v.byteLength};`;
      flush();
      sum.bytes(v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    } else if (Array.isArray(v)) { text += `[${v.length};`; for (const q of v) walk(q); }
    else if (v && typeof v === 'object') {
      const o = v as Record<string, Plain>;
      text += '{';
      for (const k of Object.keys(o).sort()) if (o[k] !== undefined) { text += `${k.length}:${k}=`; walk(o[k]); }
      text += '}';
    } else text += `${v};`;
    if (text.length > 1 << 16) flush();
  };
  walk(value);
  flush();
  return sum.end();
}
/** About how many bytes a value takes. */
export function sizeOf(v: Plain): number {
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v.byteLength;
  if (typeof v === 'string') return 2 * v.length;
  if (Array.isArray(v)) return v.reduce((n: number, q) => n + sizeOf(q), 8);
  return v && typeof v === 'object' ? Object.entries(v).reduce((n, [k, q]) => n + 2 * k.length + sizeOf(q), 8) : 8;
}

/** The browser has no room left. */
export const isFull = (e: unknown): boolean => e instanceof Error && (e.name === 'QuotaExceededError' || (e.name === 'AbortError' && /quota/i.test(e.message)));

interface Buckets { open(name: string, o: { durability: 'relaxed'; persisted: false }): Promise<{ indexedDB: IDBFactory }>; delete(name: string): Promise<void> }

export class ResultLibrary {
  private dbp: Promise<IDBPDatabase<ResultsDB>> | null = null;
  /** One thing after another, so that the room is counted right. */
  private line: Promise<unknown> = Promise.resolve();
  constructor(private readonly room: ResultRoom, private readonly dbName = 'charm-studio-split-results') {}

  private db(): Promise<IDBPDatabase<ResultsDB>> {
    this.dbp ??= (async () => {
      let factory = indexedDB;
      try {
        const buckets = (globalThis.navigator as unknown as { storageBuckets?: Buckets } | undefined)?.storageBuckets;
        if (buckets) factory = (await buckets.open('split-results', { durability: 'relaxed', persisted: false })).indexedDB;
      } catch { /* the usual place, then */ }
      const request = factory.open(this.dbName, 1);
      request.onupgradeneeded = () => { for (const s of ['cards', 'data'] as const) request.result.createObjectStore(s, { keyPath: 'key' }); };
      const db = await wrap(request) as unknown as IDBPDatabase<ResultsDB>;
      // A page that is deleting them, or the browser itself, need not wait for this one: the next use opens what is there then.
      db.addEventListener('versionchange', () => { db.close(); this.dbp = null; });
      db.addEventListener('close', () => { this.dbp = null; });
      return db;
    })().catch((e: unknown) => { this.dbp = null; throw e; });
    return this.dbp;
  }
  private inLine<T>(job: () => Promise<T>): Promise<T> {
    const next = this.line.then(job);
    this.line = next.catch(() => undefined);
    return next;
  }

  /** What is kept under this key, or null: also when it is damaged (then it goes), or cannot be read. Never fails. */
  async get(key: string): Promise<Plain | null> {
    try {
      const tx = (await this.db()).transaction(['cards', 'data']), [card, data] = await Promise.all([tx.objectStore('cards').get(key), tx.objectStore('data').get(key)]);
      if (!card || !data) {
        // One half alone is of no use to anybody, and takes room.
        if (card || data) await this.drop([key]);
        return null;
      }
      if (sumOf(data.value) !== card.sum) {
        await this.drop([key]);
        return null;
      }
      void this.touch(key);
      return data.value;
    } catch {
      return null;
    }
  }
  private touch(key: string): Promise<void> {
    return this.inLine(async () => {
      const tx = (await this.db()).transaction('cards', 'readwrite'), all = await tx.store.getAll(), card = all.find((c) => c.key === key), last = Math.max(0, ...all.map((c) => c.used));
      if (card && card.used < last) await tx.store.put({ ...card, used: last + 1 });
      await tx.done;
    }).catch(() => undefined);
  }

  /** Keeps a result, and lets the oldest go for it. False when there was no room, or nothing can be kept in this browser. Never fails. */
  put(key: string, figure: string, kind: string, value: Plain): Promise<boolean> {
    return this.inLine(async () => {
      const bytes = sizeOf(value), { mostBytes, mostEachBytes, leaveBytes, mostOf } = this.room;
      if (bytes > mostEachBytes || bytes > mostBytes) return false;
      const db = await this.db(), cards = (await db.getAll('cards')).filter((c) => c.key !== key).sort((a, b) => a.used - b.used), gone: ResultCard[] = [], most = mostOf[kind];
      if (most !== undefined) { const same = cards.filter((c) => c.figure === figure && c.kind === kind); gone.push(...same.slice(0, Math.max(0, same.length + 1 - most))); }
      const stay = cards.filter((c) => !gone.includes(c)), free = await roomLeft();
      let held = stay.reduce((n, c) => n + c.bytes, 0), short = free === null ? 0 : bytes + leaveBytes - free - gone.reduce((n, c) => n + c.bytes, 0);
      while (stay.length && (held + bytes > mostBytes || short > 0)) { const c = stay.shift()!; gone.push(c); held -= c.bytes; short -= c.bytes; }
      if (gone.length) await this.drop(gone.map((c) => c.key));
      if (short > 0) return false;
      try {
        // Both or none of it.
        const tx = db.transaction(['cards', 'data'], 'readwrite', { durability: 'relaxed' });
        await Promise.all([tx.objectStore('data').put({ key, value }), tx.objectStore('cards').put({ key, figure, kind, bytes, used: Math.max(0, ...cards.map((c) => c.used)) + 1, sum: sumOf(value) }), tx.done]);
        return true;
      } catch (e) {
        // The disk is full before the browser said so: the older half goes, and this one is not kept.
        if (isFull(e)) await this.drop(stay.slice(0, Math.ceil(stay.length / 2)).map((c) => c.key));
        return false;
      }
    }).catch(() => false);
  }

  private async drop(keys: readonly string[]): Promise<void> {
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite');
    await Promise.all([...keys.flatMap((k) => [tx.objectStore('cards').delete(k), tx.objectStore('data').delete(k)]), tx.done]);
  }
  /** All that was made from this file goes, when its model is deleted. */
  forget(figure: string): Promise<void> {
    return this.inLine(async () => this.drop((await (await this.db()).getAll('cards')).filter((c) => c.figure === figure).map((c) => c.key))).catch(() => undefined);
  }
  /** Everything goes: the room is needed for something of the person's own. */
  clear(): Promise<void> {
    return this.inLine(async () => {
      const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite');
      await Promise.all([tx.objectStore('cards').clear(), tx.objectStore('data').clear(), tx.done]);
    }).catch(() => undefined);
  }
  /** Oldest first. */
  async list(): Promise<ResultCard[]> {
    return (await (await this.db()).getAll('cards')).sort((a, b) => a.used - b.used);
  }
}

/** How much the browser still gives this page; null when it does not say. */
async function roomLeft(): Promise<number | null> {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return quota === undefined || usage === undefined ? null : quota - usage;
  } catch {
    return null;
  }
}

/** Writes something of the person's own. When there is no room, `results` go for it and it is written once more. */
export async function withRoom<T>(results: Pick<ResultLibrary, 'clear'> | null, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (e) {
    if (!results || !isFull(e)) throw e;
    await results.clear();
    return write();
  }
}

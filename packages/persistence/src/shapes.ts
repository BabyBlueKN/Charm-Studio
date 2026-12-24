import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { withRoom, type ResultLibrary } from './results';
import { newId } from '@charm-studio/core';

/**
 * "My shapes": the person's own drawings, to add to any design. A shape is a card for the list and a
 * text with the drawing, which belongs to the app and is not looked into here.
 *
 * Every change is one transaction on the shapes it is about, never a write of the whole list, so two
 * windows cannot wipe each other's shapes. Names are made different inside that transaction.
 */
export interface ShapeCard {
  id: string;
  name: string;
  savedAt: string;
  /** A whole cookie with its settings, or outlines only. */
  kind: 'cookie' | 'pieces';
  /** SVG path data, never markup. */
  picture: { box: string; size: number; outline: string; detail: string };
  /** When it was last added or renamed (ms), to join My shapes of two devices. None for one kept before that was noted. */
  at?: number;
}
/** What was never timed: anything that is timed is later. */
export const UNTIMED = 1;
/** Far away; keeps a wrong clock or a broken file from counting on without end. */
export const TIME_MAX = Date.UTC(2100, 0, 1);
/** The time of a change. Always later than what it changes, also when the clock of the other device is ahead. */
export const later = (seen = 0, now = Date.now()): number => Math.min(TIME_MAX, Math.max(Math.round(now), seen + 1));

export type NewShape = Omit<ShapeCard, 'id'> & { /** Only to put a deleted shape back, or to take one over once. */ id?: string; text: string };

/** A shape from the other device; `whole` when it is not here yet. */
export type TakenShape = Pick<ShapeCard, 'id' | 'name'> & { at: number; whole?: Omit<ShapeCard, 'id' | 'name' | 'at'> & { text: string } };

export const SHAPE_NAME_MAX = 60;
/** The most shapes kept; one file holds as many, so all of them always fit in one. */
export const SHAPES_MAX = 500;

/** A row beside the drawings: what was removed since the shapes are the same on two devices. Beside them, so that both change in one step. */
const REMOVED = '#removed';
interface Removed { /** They have been joined with those of the other device. */ joined: boolean; at: Record<string, number> }
const removedOf = (row: { text: string } | undefined): Removed => (row ? (JSON.parse(row.text) as Removed) : { joined: false, at: {} });

interface ShapesDB extends DBSchema {
  cards: { key: string; value: ShapeCard };
  data: { key: string; value: { id: string; text: string } };
}

/** `name`, or `name 2`, `name 3`… when it is taken. */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let i = 2; ; i++) {
    const end = ` ${i}`, next = name.slice(0, SHAPE_NAME_MAX - end.length).replace(/[\uD800-\uDBFF]$/, '') + end;
    if (!taken.has(next)) return next;
  }
}

export class ShapeShelf {
  private dbp: Promise<IDBPDatabase<ShapesDB>> | null = null;
  /** `results`: what goes when there is no room for a shape. */
  constructor(private readonly dbName = 'charm-studio-shapes', private readonly results: Pick<ResultLibrary, 'clear'> | null = null) {}

  /** Opened on first use. A browser that refuses storage fails each call, not the start of the app. */
  private db(): Promise<IDBPDatabase<ShapesDB>> {
    // In a function of its own: a browser that refuses storage may throw at once.
    const open = async () => openDB<ShapesDB>(this.dbName, 1, {
      upgrade(db) {
        // Apart, so the list never reads the drawings themselves.
        for (const s of ['cards', 'data'] as const) db.createObjectStore(s, { keyPath: 'id' });
      },
    });
    this.dbp ??= open().catch((e: unknown) => {
      this.dbp = null;
      throw e instanceof Error && e.name === 'QuotaExceededError' ? e : new ShapesBlockedError(e);
    });
    return this.dbp;
  }

  /** One change: all of it is written, or nothing. A full disk is reported as that, not as the aborted request it causes. */
  private change<T>(work: (tx: { cards: Store<ShapeCard>; data: Store<{ id: string; text: string }> }) => Promise<T>): Promise<T> {
    return withRoom(this.results, () => this.once(work));
  }
  private async once<T>(work: (tx: { cards: Store<ShapeCard>; data: Store<{ id: string; text: string }> }) => Promise<T>): Promise<T> {
    const tx = (await this.db()).transaction(['cards', 'data'], 'readwrite');
    const done = tx.done.then(() => null, (e: unknown) => tx.error ?? e);
    try {
      const out = await work({ cards: tx.objectStore('cards'), data: tx.objectStore('data') });
      const failed = await done;
      if (failed) throw failed;
      return out;
    } catch (e) {
      try { tx.abort(); } catch { /* it has ended already */ }
      await done;
      throw tx.error ?? e;
    }
  }

  /** Newest first. */
  async list(): Promise<ShapeCard[]> {
    return (await (await this.db()).getAll('cards')).sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.name.localeCompare(b.name));
  }

  /** The drawing; null when the shape was deleted meanwhile, for example in another window. */
  async text(id: string): Promise<string | null> {
    return (await (await this.db()).get('data', id))?.text ?? null;
  }

  /** Every shape with its drawing, read at one moment. */
  async all(): Promise<(ShapeCard & { text: string })[]> {
    const tx = (await this.db()).transaction(['cards', 'data']);
    const [cards, data] = await Promise.all([tx.objectStore('cards').getAll(), tx.objectStore('data').getAll()]);
    const texts = new Map(data.map((d) => [d.id, d.text]));
    return cards.flatMap((c) => (texts.has(c.id) ? [{ ...c, text: texts.get(c.id)! }] : [])).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** What the other device has to know: the cards, and when which shape was removed. */
  async marks(): Promise<{ cards: ShapeCard[]; removed: Record<string, number> }> {
    const tx = (await this.db()).transaction(['cards', 'data']);
    const [cards, row] = await Promise.all([tx.objectStore('cards').getAll(), tx.objectStore('data').get(REMOVED)]);
    return { cards, removed: removedOf(row).at };
  }

  /**
   * Take over what the folder on the computer has, as far as it is later than what is here. Its names are different from each other
   * already. A shape that comes without its drawing and is not here is left out. True when something changed.
   */
  take(shapes: readonly TakenShape[], gone: readonly { id: string; at: number }[]): Promise<boolean> {
    return this.change(async ({ cards, data }) => {
      const here = new Map((await cards.getAll()).map((c) => [c.id, c])), removed = removedOf(await data.get(REMOVED));
      let did = false;
      for (const { id, at } of gone) {
        const card = here.get(id);
        if (card && (card.at ?? UNTIMED) >= at) continue;
        removed.at[id] = Math.max(at, removed.at[id] ?? 0);
        if (!card) continue;
        here.delete(id);
        await Promise.all([cards.delete(id), data.delete(id)]);
        did = true;
      }
      for (const { id, name, at, whole } of shapes) {
        const card = here.get(id);
        if (card) {
          if ((card.at ?? UNTIMED) > at || (card.at === at && card.name === name)) continue;
          await cards.put({ ...card, name, at });
        } else {
          if (!whole || (removed.at[id] ?? 0) > at) continue;
          if (here.size >= SHAPES_MAX) throw new ShapesFullError();
          const { text, ...rest } = whole, made = { ...rest, id, name, at };
          here.set(id, made);
          await cards.put(made);
          await data.put({ id, text });
        }
        delete removed.at[id];
        did = true;
      }
      await data.put({ id: REMOVED, text: JSON.stringify({ joined: true, at: removed.at }) });
      return did;
    });
  }

  /** Keep shapes beside those that are there: a name that is taken gets a number. An id that is there already is left alone. */
  add(shapes: readonly NewShape[]): Promise<ShapeCard[]> {
    return this.change(async ({ cards, data }) => {
      const now = await cards.getAll(), removed = removedOf(await data.get(REMOVED));
      const ids = new Set(now.map((c) => c.id)), names = new Set(now.map((c) => c.name));
      const made: ShapeCard[] = [];
      for (const { text, id = newId('s'), ...rest } of shapes) {
        const gone = removed.at[id] ?? 0, at = rest.at ?? later(gone);
        if (ids.has(id) || at <= gone) continue;
        if (ids.size >= SHAPES_MAX) throw new ShapesFullError();
        const card: ShapeCard = { ...rest, id, name: freeName(rest.name, names), at };
        ids.add(id);
        names.add(card.name);
        made.push(card);
        await cards.put(card);
        await data.put({ id, text });
        if (!gone) continue;
        delete removed.at[id];
        await data.put({ id: REMOVED, text: JSON.stringify(removed) });
      }
      return made;
    });
  }

  /** The new card, or null when the shape is gone. */
  rename(id: string, name: string): Promise<ShapeCard | null> {
    return this.change(async ({ cards }) => {
      const now = await cards.getAll(), card = now.find((c) => c.id === id);
      if (!card) return null;
      const next = { ...card, name: freeName(name, new Set(now.filter((c) => c.id !== id).map((c) => c.name))), at: later(card.at) };
      await cards.put(next);
      return next;
    });
  }

  /** Delete one shape. Returns it, to put it back with `add`; null when it was gone already. */
  remove(id: string): Promise<(ShapeCard & { text: string }) | null> {
    return this.change(async ({ cards, data }) => {
      const [card, d, removed] = await Promise.all([cards.get(id), data.get(id), data.get(REMOVED).then(removedOf)]);
      await Promise.all([cards.delete(id), data.delete(id)]);
      // Until the first joining nothing is noted: that one keeps everything.
      if (card && removed.joined) await data.put({ id: REMOVED, text: JSON.stringify({ joined: true, at: { ...removed.at, [id]: later(card.at) } }) });
      return card && d ? { ...card, text: d.text } : null;
    });
  }
}

/** What `change` needs of a store in a writing transaction. */
interface Store<T> { get(id: string): Promise<T | undefined>; getAll(): Promise<T[]>; put(v: T): Promise<unknown>; delete(id: string): Promise<void> }

export class ShapesFullError extends Error {
  constructor() {
    super(`My shapes holds up to ${SHAPES_MAX} shapes.`);
    this.name = 'ShapesFullError';
  }
}

/** The browser does not let this window keep anything (storage switched off, some private windows). */
export class ShapesBlockedError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'ShapesBlockedError';
  }
}

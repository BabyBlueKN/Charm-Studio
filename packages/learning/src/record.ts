/**
 * The record of decisions (W-72a). One entry says what was decided, in what situation, what the fixed
 * rule gave, what was proposed and what the person kept. Only numbers and short code words can be in
 * it: a word with a space, a capital or a dot is refused, so no name of a file or design and no text
 * someone wrote can get in, also by mistake.
 *
 * Where it is stored is passed in. It is read again before every change, so two windows add to the
 * same record instead of writing over each other.
 *
 * The record of several devices is joined (`joinShared`): the entries of all, the newest of each thing. From then on each
 * entry has the device it was made on and a number that only goes up there, and each device knows up to which number of every
 * device it has seen everything. An entry that one of them has seen and does not have was removed there, so it goes on all.
 * One that it has not seen is new. So nothing has to be remembered of what was removed, and no clock decides it.
 */

import { learnedLineDefaults } from '@charm-studio/defaults';

/** A number, or a code word such as `drawing`. */
export type Value = number | string;

/** Where a fact comes from that is no decision in the app: a real print, a sliced file, a figure made by hand. */
export const SOURCES = ['print', 'slice', 'hand-made'] as const;
export type Source = (typeof SOURCES)[number];

export interface Decision {
  /** The kind of decision: a code word. */
  about: string;
  /** What it was decided for, as a code. The same thing decided again replaces its earlier entry. */
  of: string;
  /** When, in milliseconds since 1970. */
  when: number;
  /** Version of the app. */
  app: string;
  /** What is known about the case, in a few numbers and code words. */
  situation: Readonly<Record<string, Value>>;
  /** What the fixed rule gives. */
  usual: Value;
  /** What the app started with: the usual value, or a learned one. */
  proposed: Value;
  /** What the person left it at, or what turned out. */
  kept: Value;
  /** Missing: decided in the app. */
  from?: Source;
}
/** An entry of a record that is shared: the device it was made on, and its number there. */
export interface Entry extends Decision { by: string; n: number }

/** Where the text of the record is kept. Both may throw: the app then goes on without it. */
export interface Store {
  read(): string | null;
  write(text: string | null): void;
}

/** 2 is written once there is something in it that 1 did not know: a source, or what has to be known to share it. */
export const RECORD_VERSION = 2;
export const recordLimits = {
  /** Entries of one kind, and of all kinds together. */
  perKind: 200, entries: 1000,
  characters: 400_000,
  /** Facts in one situation. */
  facts: 8,
  /** Devices that are known; a browser whose data was cleared is a new one. The ones that did nothing for longest go first. */
  devices: 200,
  /** The year 2100: a time or number after that is damage. */
  latest: 4_102_444_800_000,
} as const;

const CODE = /^[a-z0-9][a-z0-9-]{0,39}$/, VERSION = /^[0-9][0-9a-z.+-]{0,29}$/;
const isCode = (v: unknown): v is string => typeof v === 'string' && CODE.test(v);
const isValue = (v: unknown): v is Value => (typeof v === 'number' ? Number.isFinite(v) : isCode(v));
const isTime = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= recordLimits.latest;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Kinds that are the setting of a control. An older app kept values that its control cannot have, such as the 0.4 mm lines of a picture: they are read and stay, but none is kept anew, and none is proposed. */
const CONTROLS: Readonly<Record<string, { min: number; max: number }>> = { 'picture-line-width': learnedLineDefaults.width, 'picture-line-smooth': learnedLineDefaults.smooth };

const controlOf = (about: string) => (Object.hasOwn(CONTROLS, about) ? CONTROLS[about]! : null);
/** Whether the control of its kind can be set to all of these. */
export const canBeSet = (about: string, ...values: readonly Value[]): boolean => { const c = controlOf(about); return !c || values.every((v) => typeof v === 'number' && v >= c.min && v <= c.max); };

/** An entry with only what belongs in it, or null when anything in it is broken. */
export function cleanDecision(v: unknown): Decision | null {
  if (!isObj(v) || !isObj(v.situation)) return null;
  const { about, of, when, app, usual, proposed, kept, from } = v, facts = Object.entries(v.situation);
  if (!isCode(about) || !isCode(of) || !isTime(when)) return null;
  if (typeof app !== 'string' || !VERSION.test(app) || !isValue(usual) || !isValue(proposed) || !isValue(kept)) return null;
  if (typeof usual !== typeof kept || typeof proposed !== typeof kept) return null;
  if (controlOf(about) && typeof kept !== 'number') return null;
  if (facts.length > recordLimits.facts || !facts.every(([k, x]) => /^[a-z][a-zA-Z0-9]{0,29}$/.test(k) && isValue(x))) return null;
  if (from !== undefined && !SOURCES.includes(from as Source)) return null;
  // In one order, so that the same entry is the same text on every device.
  const situation = Object.fromEntries(facts.sort(([a], [b]) => (a < b ? -1 : 1))) as Record<string, Value>;
  return { about, of, when, app, situation, usual, proposed, kept, ...(from !== undefined && { from: from as Source }) };
}

const byWord = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const inOrder = (a: Decision, b: Decision) => a.when - b.when || byWord(a.about, b.about) || byWord(a.of, b.of) || byWord(JSON.stringify(a), JSON.stringify(b));

/** The print an entry is of: `p-` and its code, and for one part or connector of it a number behind that (`answerCode`). */
const PART_OF = /^(p-[a-z0-9]+)-[0-9]+$/;
export const answerCode = (print: string, nth: number): string => (nth ? `${print}-${nth}` : print);
/** What is decided as one: a kind of decision about something, but all that was said of one print, with its parts, for one answer takes the place of another as a whole. */
const thing = (d: Decision): string => (d.from === 'print' ? `|${PART_OF.exec(d.of)?.[1] ?? d.of}` : `${d.about}|${d.of}`);
type Kept = Decision & Partial<Entry>;
/** What was put in, and what it took the place of. */
export interface Change { made: readonly Kept[]; before: readonly Kept[] }
/** The same content with the same time, whether or not it has its number yet. A later one about the same thing always has a later time. */
const sameEntry = (a: Decision, b: Decision): boolean => JSON.stringify(cleanDecision(a)) === JSON.stringify(cleanDecision(b));
const later = (a: Kept, b: Kept): number => a.when - b.when || byWord(a.by ?? '', b.by ?? '');

/** Oldest first, the newest of each thing only, and within the limits: the oldest go first. */
function tidy<T extends Kept>(all: readonly T[]): T[] {
  const last = new Map<string, T>(), newest = new Map<string, T>();
  for (const d of all) { const o = last.get(thing(d)); if (!o || later(d, o) > 0) last.set(thing(d), d); }
  for (const d of all.filter((o) => later(o, last.get(thing(o))!) === 0).sort(inOrder)) newest.set(`${d.about}|${d.of}`, d);
  const count = new Map<string, number>();
  let size = 0, n = 0;
  const kept: T[] = [];
  for (const d of [...newest.values()].sort(inOrder).reverse()) {
    const c = (count.get(d.about) ?? 0) + 1, long = JSON.stringify(d).length + 1;
    if (c > recordLimits.perKind) continue;
    if (n + 1 > recordLimits.entries || size + long > recordLimits.characters) break;
    count.set(d.about, c);
    n++;
    size += long;
    kept.push(d);
  }
  return kept.reverse();
}

/** Of each device the number up to which everything was seen, whether it is still there or not. */
export type Seen = Readonly<Record<string, number>>;
const hasSeen = (seen: Seen, d: Entry): boolean => (seen[d.by] ?? -1) >= d.n;
/**
 * Every device that has an entry is in it, and `me`: without its number an entry could not be told from one that was removed, and this device would give out
 * numbers again. Null when these alone are more than may be known. The rest goes when there are too many.
 */
function joinSeen(entries: readonly Entry[], me: string | null, ...all: readonly Seen[]): Seen | null {
  const most = new Map<string, number>();
  for (const [by, n] of all.flatMap((s) => Object.entries(s))) most.set(by, Math.max(most.get(by) ?? -1, n));
  const needed = new Set(entries.map((d) => d.by));
  if (me !== null) needed.add(me);
  if (needed.size > recordLimits.devices) return null;
  const first = (by: string) => (needed.has(by) ? 0 : 1);
  return Object.fromEntries([...most].sort((a, b) => first(a[0]) - first(b[0]) || b[1] - a[1] || byWord(a[0], b[0])).slice(0, recordLimits.devices).sort((a, b) => byWord(a[0], b[0])));
}
const cleanEntry = (v: unknown): Entry | null => {
  const d = cleanDecision(v), { by, n } = (d ? v : {}) as Record<string, unknown>;
  return d && isCode(by) && isTime(n) ? { ...d, by, n } : null;
};

/** Those that `read` understands, and the others as they are. */
function sorted<T>(all: readonly unknown[], read: (v: unknown) => T | null): { good: T[]; aside: unknown[] } {
  const good: T[] = [], aside: unknown[] = [];
  for (const v of all) { const d = read(v); if (d) good.push(d); else aside.push(v); }
  return { good, aside };
}

/** What the devices of one person share: one file in the folder on their computer. The switch is not in it, it stays with each device. */
export interface Shared {
  decisions: readonly Entry[];
  seen: Seen;
  /** Entries that could not be read, as they were found; missing when there are none. They stay in the file, are used for nothing and never count as removed. */
  aside?: readonly unknown[];
}
/** Each of them once, in one order, without those that are there in a readable form. */
function asideOf(decisions: readonly Kept[], ...all: readonly (readonly unknown[] | undefined)[]): unknown[] {
  const has = new Set(decisions.flatMap((d) => (d.by === undefined ? [] : `${d.by} ${d.n}`)));
  const texts = new Set(all.flatMap((l) => l ?? []).filter((v) => !(isObj(v) && has.has(`${String(v.by)} ${String(v.n)}`))).map((v) => JSON.stringify(v)));
  return [...texts].sort(byWord).map((t) => JSON.parse(t) as unknown);
}
const withAside = <T extends object>(s: T, aside: readonly unknown[]): T & { aside?: readonly unknown[] } => (aside.length ? { ...s, aside } : s);
export const SHARED_FORMAT = 'charm-studio-learned', SHARED_VERSION = 1;
export const noShared: Shared = { decisions: [], seen: {} };
const names = (s: { decisions: readonly Entry[] }): Set<string> => new Set(s.decisions.map((d) => `${d.by} ${d.n}`));
/** Those of `mine` that the other one has, or has not seen yet: the rest was removed there. */
const without = (mine: readonly Entry[], there: Shared): Entry[] => { const has = names(there); return mine.filter((d) => has.has(`${d.by} ${d.n}`) || !hasSeen(there.seen, d)); };
/** The entries of both, the newest of each thing, without what either of them removed. Whichever comes first, the result is the same. Null when it would have entries of more devices than may be known. */
export function joinShared(a: Shared, b: Shared, me: string | null = null): Shared | null {
  const all = new Map([...without(a.decisions, b), ...without(b.decisions, a)].map((d) => [JSON.stringify(d), d]));
  const decisions = tidy([...all.values()]), seen = joinSeen(decisions, me, a.seen, b.seen);
  return seen && withAside({ seen, decisions }, asideOf(decisions, a.aside, b.aside));
}
export const sharedFile = (s: Shared): { format: string; version: number } & Shared => ({ format: SHARED_FORMAT, version: SHARED_VERSION, seen: s.seen, decisions: [...s.decisions, ...((s.aside ?? []) as Entry[])] });
const isSeen = (v: unknown): v is Seen => isObj(v) && Object.keys(v).length <= recordLimits.devices && Object.entries(v).every(([by, n]) => isCode(by) && isTime(n));
/** Null when it is no such file, or what was seen cannot be read. An entry that cannot be read is left `aside` and costs none of the others. */
export function readShared(v: unknown): Shared | null {
  if (!isObj(v) || v.format !== SHARED_FORMAT || v.version !== SHARED_VERSION || !Array.isArray(v.decisions) || !isSeen(v.seen)) return null;
  const { seen } = v, { good, aside } = sorted(v.decisions, (o) => { const d = cleanEntry(o); return d && hasSeen(seen, d) ? d : null; });
  // An entry that its own list has not seen would come back after it was removed.
  if (good.length > recordLimits.entries) return null;
  const kept = tidy(good), known = joinSeen(kept, null, seen);
  return known && withAside({ seen: known, decisions: kept }, asideOf(good, aside));
}
export const sameShared = (a: Shared, b: Shared): boolean => JSON.stringify(sharedFile(a)) === JSON.stringify(sharedFile(b));

interface State {
  on: boolean;
  /** All of them entries once it is shared. */
  decisions: Kept[];
  /** It was joined with another device once: the name of this one, and what it has seen. */
  shared: { me: string; seen: Seen } | null;
  /** Written by a newer app: not understood, so left alone. */
  newer: boolean;
  /** Entries that could not be read, as they are: this device's own, and those of the shared file. They are stored again with the others. */
  aside: readonly unknown[];
  /** There is something, but it could not be read. */
  damaged?: true;
}
/** A name for this device that says nothing about it. */
const newName = (): string => `d-${Array.from({ length: 3 }, () => Math.floor(Math.random() * 2 ** 32).toString(36)).join('')}`;

function parse(text: string | null): State {
  const none: State = { on: true, decisions: [], shared: null, newer: false, aside: [] };
  if (!text) return none;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ...none, damaged: true }; }
  if (!isObj(raw)) return { ...none, damaged: true };
  const on = raw.on !== false;
  if (typeof raw.version === 'number' && raw.version > RECORD_VERSION) return { ...none, on, newer: true };
  if ((raw.version !== 1 && raw.version !== RECORD_VERSION) || !Array.isArray(raw.decisions)) return { ...none, on, damaged: true };
  if (raw.shared !== true || !isObj(raw.seen)) {
    const { good, aside } = sorted(raw.decisions, cleanDecision);
    return { ...none, on, decisions: tidy(good), aside: asideOf([], aside) };
  }
  const me = isCode(raw.me) ? raw.me : newName(), known = Object.fromEntries(Object.entries(raw.seen).filter((e): e is [string, number] => isCode(e[0]) && isTime(e[1])));
  // One of another device with a number that was not seen: taking that number as seen would remove what that device made before it.
  const { good, aside } = sorted(raw.decisions, (v) => { const d = cleanEntry(v); return d && (d.by === me || hasSeen(known, d)) ? d : null; });
  const decisions = tidy(good), seen = joinSeen(decisions, me, known, ...good.filter((d) => d.by === me).map((d) => ({ [me]: d.n })));
  return seen ? { on, newer: false, decisions, shared: { me, seen }, aside: asideOf(good, aside) } : { ...none, on, damaged: true };
}

export class LearningRecord {
  private seen: { text: string | null; state: State } | null = null;
  constructor(private readonly store: Store, private readonly now: () => number = Date.now) {}

  private get state(): State {
    let text: string | null;
    // Not readable: as if there were nothing.
    try { text = this.store.read(); } catch { return { ...parse(null), damaged: true }; }
    if (!this.seen || this.seen.text !== text) this.seen = { text, state: parse(text) };
    return this.seen.state;
  }
  /** False when it could not be stored. */
  private write({ on, decisions, shared, aside }: Pick<State, 'on' | 'shared' | 'aside'> & { decisions: readonly Decision[] }): boolean {
    const plain = !shared && !decisions.some((d) => d.from), all = [...decisions, ...aside];
    try {
      this.store.write(on && !shared && !all.length ? null : JSON.stringify(plain ? { version: 1, on, decisions: all } : { version: RECORD_VERSION, on, decisions: all, ...(shared && { shared: true, ...shared }) }));
      return true;
    } catch {
      return false;
    }
  }

  /** Off: nothing new is kept, and nothing that was learned is used. */
  get on(): boolean { return this.state.on && !this.state.newer; }
  setOn(on: boolean): boolean {
    const s = this.state;
    return !s.newer && this.write({ ...s, on });
  }

  /** Every decision, or those of one kind, oldest first. */
  decisions(about?: string): readonly Decision[] {
    const all = this.state.decisions;
    return about === undefined ? all : all.filter((d) => d.about === about);
  }

  /** Entries that could not be read, as they are. */
  get unread(): readonly unknown[] { return this.state.aside; }

  /** Keep these. Broken ones are left out, and those with a value their control cannot have. False when nothing was kept. */
  keep(...given: readonly Decision[]): boolean { return this.keepFor(given) !== null; }
  /** The same, with what is needed to take back exactly this. */
  keepFor(given: readonly Decision[]): Change | null {
    if (!this.on) return null;
    const good = given.flatMap((d) => cleanDecision(d) ?? []).filter((d) => canBeSet(d.about, d.usual, d.proposed, d.kept));
    if (!good.length) return null;
    const s = this.state, had = new Map<string, number>(), of = new Set(good.map(thing));
    for (const d of s.decisions) had.set(thing(d), Math.max(had.get(thing(d)) ?? -1, d.when));
    // Later than what it replaces, also when the clock was put back: of two devices that decided the same thing the later one counts.
    const now = good.map((d) => ({ ...d, when: Math.min(recordLimits.latest, Math.max(d.when, (had.get(thing(d)) ?? -1) + 1)) })), left = s.decisions.filter((d) => !of.has(thing(d))), before = s.decisions.filter((d) => of.has(thing(d)));
    return this.put(s, left, now) ? { made: now.map((d) => this.state.decisions.find((o) => sameEntry(o, d)) ?? d), before } : null;
  }
  /** Stores what is left and these new ones, with numbers where it is shared. */
  private put(s: State, left: readonly Kept[], now: readonly Decision[]): boolean {
    if (!s.shared) return this.write({ ...s, decisions: tidy([...left, ...now]) });
    const marked = this.number(now, s.shared), decisions = tidy([...(left as readonly Entry[]), ...marked.entries]), seen = joinSeen(decisions, marked.shared.me, marked.shared.seen);
    return seen !== null && this.write({ ...s, decisions, shared: { me: marked.shared.me, seen } });
  }
  /**
   * Takes back what `keepFor` did, known by this device and the whole content with its time (an entry gets its number only when it is shared), and what stood there before is back. Only while the entries it made are still the ones that are there: what was decided since,
   * here or on another device, stays. What comes back is a new entry of this device, because the others may have heard already that it was replaced.
   */
  takeBack({ made, before }: Change): boolean {
    const s = this.state, mine = s.decisions.filter((d) => this.isMine(d) && made.some((m) => sameEntry(m, d)));
    if (s.newer || !mine.length) return false;
    const left = s.decisions.filter((d) => !mine.includes(d)), taken = new Set(left.map(thing));
    return this.put(s, left, before.filter((d) => !taken.has(thing(d))).flatMap((d) => cleanDecision(d) ?? []));
  }
  /** Made on this device. */
  isMine(d: Decision): boolean { const { by } = d as Kept; return by === undefined || by === this.state.shared?.me; }
  /** Gives entries of this device their numbers. */
  private number(all: readonly Decision[], { me, seen }: { me: string; seen: Seen }): { entries: Entry[]; shared: { me: string; seen: Seen } } {
    let n = Math.max(seen[me] ?? -1, Math.min(this.now(), recordLimits.latest) - 1);
    // Out of numbers, which only damage can do: it goes on as a new device.
    if (n + all.length > recordLimits.latest) { me = newName(); n = Math.min(this.now(), recordLimits.latest - all.length) - 1; }
    const entries = all.map((d): Entry => ({ ...d, by: me, n: ++n }));
    return { entries, shared: { me, seen: entries.length ? { ...seen, [me]: n } : seen } };
  }

  /** Forget one kind of decision, one entry of it, or all of them. The switch stays as it is. */
  forget(about?: string, of?: string): boolean {
    const s = this.state;
    // One kind cannot be picked out of a record that is not understood; all of it can go.
    if (s.newer && about !== undefined) return false;
    const goes = (d: Partial<Decision>) => (about === undefined || d.about === about) && (of === undefined || d.of === of);
    return this.write({ ...s, decisions: s.decisions.filter((d) => !goes(d)), aside: s.aside.filter((v) => !goes(isObj(v) ? v : {})) });
  }

  /** False for the record of a newer app. */
  get understood(): boolean { return !this.state.newer; }
  /** The record was read: what is neither among its entries nor `unread` is really gone. */
  get complete(): boolean { return !this.state.newer && !this.state.damaged; }
  /** Whether that can be joined: not when there would be entries of more devices than may be known. */
  fits(there: Shared): boolean { const s = this.state; return s.newer || this.joined(s, there) !== null; }
  private joined(s: State, there: Shared) {
    const { entries, shared } = s.shared ? { entries: s.decisions as Entry[], shared: s.shared } : this.number(s.decisions, { me: newName(), seen: {} }), mine: Shared = withAside({ decisions: entries, seen: shared.seen }, s.aside);
    const all = s.on ? joinShared(mine, there, shared.me) : { ...mine, decisions: without(entries, there) };
    return all && { all, mine, shared };
  }
  /** Joins what the other devices know. While learning is off only what they removed goes here too. False when it could not be stored, or does not fit: then nothing was changed, and nothing may be sent either. */
  take(there: Shared): boolean {
    const s = this.state;
    if (s.newer) return false;
    const joined = this.joined(s, there);
    if (!joined) return false;
    const { all, mine, shared } = joined;
    return (s.shared !== null && sameShared(all, mine)) || this.write({ ...s, decisions: all.decisions, shared: { ...shared, seen: all.seen }, aside: all.aside ?? [] });
  }
  /** What the others have to know after `take`, without what could not be read here: all of it, or while learning is off only what was removed here. Null when there is nothing new for them. */
  answer(there: Shared): Shared | null {
    const { newer, on, decisions, shared } = this.state;
    if (newer || !shared) return null;
    const mine = { decisions: decisions as Entry[], seen: shared.seen }, say = on ? mine : { ...there, decisions: without(there.decisions, mine) };
    const after = joinShared(there, say);
    return after && sameShared(after, there) ? null : say;
  }
}

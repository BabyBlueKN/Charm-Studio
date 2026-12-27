/**
 * The record of decisions (W-72a). One entry says what was decided, in what situation, what the fixed
 * rule gave, what was proposed and what the person kept. Only numbers and short code words can be in
 * it: a word with a space, a capital or a dot is refused, so no name of a file or design and no text
 * someone wrote can get in, also by mistake.
 *
 * Where it is stored is passed in. It is read again before every change, so two windows add to the
 * same record instead of writing over each other.
 *
 * The record of two devices is joined (`joinShared`): the entries of both, the newest of each thing. What was
 * forgotten is then remembered with its time, or the other device would bring it back.
 */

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

/** Where the text of the record is kept. Both may throw: the app then goes on without it. */
export interface Store {
  read(): string | null;
  write(text: string | null): void;
}

/** 2 is written once there is something in it that 1 did not know: a source, or what was forgotten on two devices. */
export const RECORD_VERSION = 2;
export const recordLimits = {
  /** Entries of one kind, and of all kinds together. */
  perKind: 200, entries: 1000,
  characters: 400_000,
  /** Facts in one situation. */
  facts: 8,
  /** Things that were forgotten one by one are remembered for the other device, the latest ones. */
  forgotten: 1000,
} as const;

const CODE = /^[a-z0-9][a-z0-9-]{0,39}$/, VERSION = /^[0-9][0-9a-z.+-]{0,29}$/;
const isCode = (v: unknown): v is string => typeof v === 'string' && CODE.test(v);
const isValue = (v: unknown): v is Value => (typeof v === 'number' ? Number.isFinite(v) : isCode(v));
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** An entry with only what belongs in it, or null when anything in it is broken. */
export function cleanDecision(v: unknown): Decision | null {
  if (!isObj(v) || !isObj(v.situation)) return null;
  const { about, of, when, app, usual, proposed, kept, from } = v, facts = Object.entries(v.situation);
  if (!isCode(about) || !isCode(of) || typeof when !== 'number' || !Number.isFinite(when) || when < 0) return null;
  if (typeof app !== 'string' || !VERSION.test(app) || !isValue(usual) || !isValue(proposed) || !isValue(kept)) return null;
  if (typeof usual !== typeof kept || typeof proposed !== typeof kept) return null;
  if (facts.length > recordLimits.facts || !facts.every(([k, x]) => /^[a-z][a-zA-Z0-9]{0,29}$/.test(k) && isValue(x))) return null;
  if (from !== undefined && !SOURCES.includes(from as Source)) return null;
  // In one order, so that the same entry is the same text on every device.
  const situation = Object.fromEntries(facts.sort(([a], [b]) => (a < b ? -1 : 1))) as Record<string, Value>;
  return { about, of, when, app, situation, usual, proposed, kept, ...(from !== undefined && { from: from as Source }) };
}

const byWord = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const inOrder = (a: Decision, b: Decision) => a.when - b.when || byWord(a.about, b.about) || byWord(a.of, b.of) || byWord(JSON.stringify(a), JSON.stringify(b));

/** Oldest first, the newest of each thing only, and within the limits: the oldest go first. */
function tidy(all: readonly Decision[]): Decision[] {
  const newest = new Map<string, Decision>();
  for (const d of [...all].sort(inOrder)) newest.set(`${d.about}|${d.of}`, d);
  const count = new Map<string, number>();
  let size = 0, n = 0;
  const kept: Decision[] = [];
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

/** When what was forgotten: '' is everything, `about` a kind, `about|of` one entry. Whatever is as old or older is gone. */
export type Forgotten = Readonly<Record<string, number>>;
const isMark = (k: string): boolean => k === '' || (k.split('|').length <= 2 && k.split('|').every(isCode));
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const goneAt = (f: Forgotten, about: string, of: string): number => Math.max(f[''] ?? -1, f[about] ?? -1, f[`${about}|${of}`] ?? -1);
/** Without those that a wider one covers, and only the latest single ones. */
function tidyMarks(marks: readonly (readonly [string, number])[]): Forgotten {
  const all: Record<string, number> = {};
  for (const [k, at] of marks) all[k] = Math.max(all[k] ?? -1, at);
  const left = Object.entries(all).filter(([k, at]) => k === '' || at > Math.max(all[''] ?? -1, k.includes('|') ? all[k.split('|')[0]!] ?? -1 : -1));
  return Object.fromEntries(left.sort((a, b) => b[1] - a[1] || byWord(a[0], b[0])).slice(0, recordLimits.forgotten).sort((a, b) => byWord(a[0], b[0])));
}

/** What the devices of one person share: one file in the folder on their computer. The switch is not in it, it stays with each device. */
export interface Shared { decisions: readonly Decision[]; forgotten: Forgotten }
export const SHARED_FORMAT = 'charm-studio-learned', SHARED_VERSION = 1;
export const noShared: Shared = { decisions: [], forgotten: {} };
/** The entries of all, the newest of each thing, without what was forgotten since. In whatever order they come, the result is the same. */
export function joinShared(...all: readonly Shared[]): Shared {
  const forgotten = tidyMarks(all.flatMap((s) => Object.entries(s.forgotten)));
  return { forgotten, decisions: tidy(all.flatMap((s) => s.decisions).filter((d) => d.when > goneAt(forgotten, d.about, d.of))) };
}
export const sharedFile = (s: Shared): { format: string; version: number; decisions: readonly Decision[]; forgotten: Forgotten } => ({ format: SHARED_FORMAT, version: SHARED_VERSION, ...s });
/** Null when anything in it is not as it should be: a file that is only half understood is never written again. */
export function readShared(v: unknown): Shared | null {
  if (!isObj(v) || v.format !== SHARED_FORMAT || v.version !== SHARED_VERSION || !Array.isArray(v.decisions) || !isObj(v.forgotten)) return null;
  const marks = Object.entries(v.forgotten), decisions = v.decisions.map(cleanDecision);
  if (v.decisions.length > recordLimits.entries || marks.length > recordLimits.forgotten || decisions.includes(null) || !marks.every(([k, at]) => isMark(k) && isTime(at))) return null;
  return joinShared({ decisions: decisions as Decision[], forgotten: v.forgotten as Forgotten });
}
/** What of `mine` the other one does not have. */
export function newerShared(mine: Shared, there: Shared): Shared {
  const has = new Set(there.decisions.map((d) => JSON.stringify(d)));
  return { decisions: mine.decisions.filter((d) => !has.has(JSON.stringify(d))), forgotten: Object.fromEntries(Object.entries(mine.forgotten).filter(([k, at]) => at > (there.forgotten[k] ?? -1))) };
}
export const isEmptyShared = (s: Shared): boolean => !s.decisions.length && !Object.keys(s.forgotten).length;

interface State {
  on: boolean;
  decisions: Decision[];
  forgotten: Forgotten;
  /** It was joined with another device once, so what is forgotten has to be remembered. */
  shared: boolean;
  /** Written by a newer app: not understood, so left alone. */
  newer: boolean;
}

function parse(text: string | null): State {
  const none: State = { on: true, decisions: [], forgotten: {}, shared: false, newer: false };
  if (!text) return none;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return none; }
  if (!isObj(raw)) return none;
  const on = raw.on !== false;
  if (typeof raw.version === 'number' && raw.version > RECORD_VERSION) return { ...none, on, newer: true };
  if ((raw.version !== 1 && raw.version !== RECORD_VERSION) || !Array.isArray(raw.decisions)) return { ...none, on };
  const forgotten = isObj(raw.forgotten) ? tidyMarks(Object.entries(raw.forgotten).filter((m): m is [string, number] => isMark(m[0]) && isTime(m[1]))) : {};
  return { on, newer: false, shared: raw.shared === true, forgotten, decisions: tidy(raw.decisions.flatMap((d) => cleanDecision(d) ?? [])) };
}

export class LearningRecord {
  private seen: { text: string | null; state: State } | null = null;
  constructor(private readonly store: Store, private readonly now: () => number = Date.now) {}

  private get state(): State {
    let text: string | null = null;
    try { text = this.store.read(); } catch { /* not readable: as if there were nothing */ }
    if (!this.seen || this.seen.text !== text) this.seen = { text, state: parse(text) };
    return this.seen.state;
  }
  /** False when it could not be stored. */
  private write({ on, decisions, forgotten, shared }: Pick<State, 'on' | 'forgotten' | 'shared'> & { decisions: readonly Decision[] }): boolean {
    const plain = !shared && !decisions.some((d) => d.from);
    try {
      this.store.write(on && !shared && !decisions.length ? null : JSON.stringify(plain ? { version: 1, on, decisions } : { version: RECORD_VERSION, on, decisions, ...(shared && { shared, forgotten }) }));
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

  /** Keep these. Broken ones are left out. False when nothing was kept. */
  keep(...given: readonly Decision[]): boolean {
    if (!this.on) return false;
    const good = given.flatMap((d) => cleanDecision(d) ?? []);
    if (!good.length) return false;
    const s = this.state, had = new Map(s.decisions.map((d) => [`${d.about}|${d.of}`, d.when])), of = new Set(good.map((d) => `${d.about}|${d.of}`));
    // Later than what it replaces or what was forgotten, also when the clock was put back: another device goes by the time.
    const now = good.map((d) => { const least = Math.max(had.get(`${d.about}|${d.of}`) ?? -1, goneAt(s.forgotten, d.about, d.of)); return d.when > least ? d : { ...d, when: least + 1 }; });
    return this.write({ ...s, decisions: tidy([...s.decisions.filter((d) => !of.has(`${d.about}|${d.of}`)), ...now]) });
  }

  /** Forget one kind of decision, one entry of it, or all of them. The switch stays as it is. */
  forget(about?: string, of?: string): boolean {
    const s = this.state;
    // One kind cannot be picked out of a record that is not understood; all of it can go.
    if (s.newer && about !== undefined) return false;
    const goes = (d: Decision): boolean => (about === undefined || d.about === about) && (of === undefined || d.of === of), gone = s.decisions.filter(goes);
    const mark = about === undefined ? '' : of === undefined ? about : `${about}|${of}`, at = Math.max(this.now(), ...gone.map((d) => d.when));
    return this.write({ ...s, decisions: s.decisions.filter((d) => !goes(d)), forgotten: s.shared ? tidyMarks([...Object.entries(s.forgotten), [mark, at]]) : {} });
  }

  /** For the other devices: everything, or while learning is off only what was forgotten. Null for a record that is not understood. */
  get mine(): Shared | null {
    const { newer, on, decisions, forgotten } = this.state;
    return newer ? null : { decisions: on ? decisions : [], forgotten };
  }
  /** Joins what the other devices know. While learning is off only what they forgot goes here too. False when it could not be stored. */
  take(there: Shared): boolean {
    const s = this.state;
    if (s.newer) return false;
    const all = joinShared(s, s.on ? there : { decisions: [], forgotten: there.forgotten });
    if (s.shared && JSON.stringify([all.decisions, all.forgotten]) === JSON.stringify([s.decisions, s.forgotten])) return true;
    return this.write({ ...s, ...all, shared: true });
  }
}

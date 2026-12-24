/**
 * The record of decisions (W-72a). One entry says what was decided, in what situation, what the fixed
 * rule gave, what was proposed and what the person kept. Only numbers and short code words can be in
 * it: a word with a space, a capital or a dot is refused, so no name of a file or design and no text
 * someone wrote can get in, also by mistake.
 *
 * Where it is stored is passed in. It is read again before every change, so two windows add to the
 * same record instead of writing over each other.
 */

/** A number, or a code word such as `drawing`. */
export type Value = number | string;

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
  /** What the person left it at. */
  kept: Value;
}

/** Where the text of the record is kept. Both may throw: the app then goes on without it. */
export interface Store {
  read(): string | null;
  write(text: string | null): void;
}

export const RECORD_VERSION = 1;
export const recordLimits = {
  /** Entries of one kind, and of all kinds together. */
  perKind: 200, entries: 1000,
  characters: 400_000,
  /** Facts in one situation. */
  facts: 8,
} as const;

const CODE = /^[a-z0-9][a-z0-9-]{0,39}$/, VERSION = /^[0-9][0-9a-z.+-]{0,29}$/;
const isCode = (v: unknown): v is string => typeof v === 'string' && CODE.test(v);
const isValue = (v: unknown): v is Value => (typeof v === 'number' ? Number.isFinite(v) : isCode(v));
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** An entry with only what belongs in it, or null when anything in it is broken. */
export function cleanDecision(v: unknown): Decision | null {
  if (!isObj(v) || !isObj(v.situation)) return null;
  const { about, of, when, app, usual, proposed, kept } = v, facts = Object.entries(v.situation);
  if (!isCode(about) || !isCode(of) || typeof when !== 'number' || !Number.isFinite(when) || when < 0) return null;
  if (typeof app !== 'string' || !VERSION.test(app) || !isValue(usual) || !isValue(proposed) || !isValue(kept)) return null;
  if (typeof usual !== typeof kept || typeof proposed !== typeof kept) return null;
  if (facts.length > recordLimits.facts || !facts.every(([k, x]) => /^[a-z][a-zA-Z0-9]{0,29}$/.test(k) && isValue(x))) return null;
  return { about, of, when, app, situation: Object.fromEntries(facts) as Record<string, Value>, usual, proposed, kept };
}

const inOrder = (a: Decision, b: Decision) => a.when - b.when || (a.about < b.about ? -1 : a.about > b.about ? 1 : a.of < b.of ? -1 : a.of > b.of ? 1 : 0);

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

interface State { on: boolean; decisions: Decision[]; /** Written by a newer app: not understood, so left alone. */ newer: boolean }

function parse(text: string | null): State {
  const none: State = { on: true, decisions: [], newer: false };
  if (!text) return none;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return none; }
  if (!isObj(raw)) return none;
  const on = raw.on !== false;
  if (typeof raw.version === 'number' && raw.version > RECORD_VERSION) return { on, decisions: [], newer: true };
  if (raw.version !== RECORD_VERSION || !Array.isArray(raw.decisions)) return { ...none, on };
  return { on, newer: false, decisions: tidy(raw.decisions.flatMap((d) => cleanDecision(d) ?? [])) };
}

export class LearningRecord {
  private seen: { text: string | null; state: State } | null = null;
  constructor(private readonly store: Store) {}

  private get state(): State {
    let text: string | null = null;
    try { text = this.store.read(); } catch { /* not readable: as if there were nothing */ }
    if (!this.seen || this.seen.text !== text) this.seen = { text, state: parse(text) };
    return this.seen.state;
  }
  /** False when it could not be stored. */
  private write(on: boolean, decisions: readonly Decision[]): boolean {
    try {
      this.store.write(on && !decisions.length ? null : JSON.stringify({ version: RECORD_VERSION, on, decisions }));
      return true;
    } catch {
      return false;
    }
  }

  /** Off: nothing new is kept, and nothing that was learned is used. */
  get on(): boolean { return this.state.on && !this.state.newer; }
  setOn(on: boolean): boolean {
    const s = this.state;
    return !s.newer && this.write(on, s.decisions);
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
    const of = new Set(good.map((d) => `${d.about}|${d.of}`));
    return this.write(true, tidy([...this.state.decisions.filter((d) => !of.has(`${d.about}|${d.of}`)), ...good]));
  }

  /** Forget one kind of decision, or all of them. The switch stays as it is. */
  forget(about?: string): boolean {
    const s = this.state;
    // One kind cannot be picked out of a record that is not understood; all of it can go.
    if (s.newer && about !== undefined) return false;
    return this.write(s.on, about === undefined ? [] : s.decisions.filter((d) => d.about !== about));
  }
}

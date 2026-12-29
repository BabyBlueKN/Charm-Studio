/**
 * Learning from use, in this browser (W-72, docs/design/LEARNING.md): where the record of
 * `packages/learning` is kept, what is learned now, and the words for it. Nothing leaves the person's own
 * devices: it stays in this browser, and in the folder on their computer where that is on (sharedLists.ts). A learned value is a start value that is shown as one; it never changes a design that is
 * already made, a default of the app or the cookie standard. For the lines of a picture it is offered, and only used by itself after the person said so (`always`).
 */
import { create } from 'zustand';
import { learnedLineDefaults } from '@charm-studio/defaults';
import { learn, LearningRecord, type Change, type Decision, type Learned, type Setting, type Shared, type Store } from '@charm-studio/learning';
import { version } from '../../package.json';

export const LEARNING_KEY = 'charm-studio:learning';

const inThisBrowser: Store = {
  read: () => globalThis.localStorage?.getItem(LEARNING_KEY) ?? null,
  write: (text) => {
    if (text === null) globalThis.localStorage?.removeItem(LEARNING_KEY);
    else globalThis.localStorage?.setItem(LEARNING_KEY, text);
  },
};
const record = new LearningRecord(inThisBrowser);

/** The same on the phone and the computer (sharedLists.ts), when that is on. */
export const learnedOutside = { changed: (): void => undefined };
/** False for the record of a newer app: that is left alone, and not shared by this one. */
export const canShareLearned = (): boolean => record.understood;
/** False when it could not be stored here: then nothing may be sent either. */
export function takeLearned(there: Shared): boolean {
  const was = record.decisions(), ok = record.take(there);
  if (JSON.stringify(record.decisions()) !== JSON.stringify(was)) changed();
  return ok;
}
/** False when it is from too many devices to be joined. */
export const fitsLearned = (there: Shared): boolean => record.fits(there);
/** What the others have to know after that, or null. */
export const learnedAnswer = (there: Shared): Shared | null => record.answer(there);

/** `rev` counts changes of the record, so that what shows it reads it again. */
export const useLearning = create<{ on: boolean; rev: number }>(() => ({ on: record.on, rev: 0 }));
/** Something that decides what is made of the record is another now. */
export const learnedAgain = (): void => changed();
const changed = () => useLearning.setState((s) => ({ on: record.on, rev: s.rev + 1 }));
// Another window of the app kept or forgot something.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === LEARNING_KEY || e.key === null) changed(); });

export const LINE_WIDTH: Setting = { about: 'picture-line-width', ...learnedLineDefaults.width };
/** In percent. */
export const LINE_SMOOTH: Setting = { about: 'picture-line-smooth', ...learnedLineDefaults.smooth };

/** Kinds the person wants used without being asked. Only in this browser and not in the record: what comes from outside never switches it on. */
const ALWAYS_KEY = 'charm-studio:learning-always';
const alwaysNow = (): string[] => { try { const v: unknown = JSON.parse(globalThis.localStorage?.getItem(ALWAYS_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((a): a is string => a === LINE_WIDTH.about || a === LINE_SMOOTH.about) : []; } catch { return []; } };
export const isAlways = (about: string): boolean => alwaysNow().includes(about);
/** False when it could not be stored. */
export function setAlways(on: boolean, ...about: readonly string[]): boolean {
  const all = new Set(alwaysNow());
  for (const a of about) if (on) all.add(a); else all.delete(a);
  try { if (all.size) globalThis.localStorage?.setItem(ALWAYS_KEY, JSON.stringify([...all])); else globalThis.localStorage?.removeItem(ALWAYS_KEY); } catch { return false; }
  changed();
  return true;
}

/** What it goes by: nothing while learning is off. */
export const decisionsInUse = (): readonly Decision[] => (record.on ? record.decisions() : []);
/** All that is kept, also while learning is off. */
export const decisionsKept = (): readonly Decision[] => record.decisions();

/** What the photo of an entry goes under: this one answer and no later one. Null for an entry of another device, whose photos are there. */
export const photoKey = (d: Decision): string | null => (record.isMine(d) ? `${d.about}|${d.of}|${d.when}` : null);
/** Those of every entry that is kept; null while the record cannot be read, for then nobody knows. */
export const keptKeys = (): ReadonlySet<string> | null => {
  if (!record.complete) return null;
  const keys = new Set(record.decisions().flatMap((d) => photoKey(d) ?? []));
  for (const v of record.unread) { const { about, of, when } = (v ?? {}) as Partial<Decision>; if (about === undefined || of === undefined || when === undefined) return null; keys.add(`${about}|${of}|${when}`); }
  return keys;
};
/** Entries that could not be read. They stay as they are and are used for nothing. */
export const unreadCount = (): number => record.unread.length;

export const isLearning = (): boolean => record.on;
export function setLearning(on: boolean): boolean {
  const ok = record.setOn(on);
  // Pictures that were being watched are not any more; what was decided before stays.
  if (ok && !on) for (const f of onForget) f();
  changed();
  if (ok) learnedOutside.changed();
  return ok;
}

export const APP_VERSION: string = version;
export function keepDecisions(decisions: readonly Omit<Decision, 'when' | 'app'>[]): boolean {
  return decisions.length > 0 && keepChange(decisions) !== null;
}
/** The same, with what `takeBackChange` needs; null when it could not be stored. */
export function keepChange(decisions: readonly Omit<Decision, 'when' | 'app'>[]): Change | null {
  const when = Date.now(), done = record.keepFor(decisions.map((d) => ({ ...d, when, app: version })));
  if (done) { changed(); learnedOutside.changed(); }
  return done;
}
/** Exactly these entries go, and what they took the place of is back. What was decided since stays. */
export function takeBackChange(c: Change): void {
  if (record.takeBack(c)) { changed(); learnedOutside.changed(); }
}

/** What to start with, where the app would start with `rule`; that itself while learning is off. */
export function startValue(setting: Setting, situation: Decision['situation'], rule: number): Learned {
  return learn(record.on ? record.decisions() : [], setting, situation, rule);
}

/** Told what was forgotten, so that a design made before does not bring it back. */
export const onForget = new Set<(about?: string) => void>();
/** The same for single entries too, for what is kept beside them. */
export const onRemove = new Set<(about?: string, of?: string) => void>();
/** `of`: only that one entry. */
export function forget(about?: string, of?: string): boolean {
  const ok = record.forget(about, of);
  if (ok) for (const f of onRemove) f(about, of);
  if (ok && of === undefined) { setAlways(false, ...(about === undefined ? alwaysNow() : [about])); for (const f of onForget) f(about); }
  changed();
  if (ok) learnedOutside.changed();
  return ok;
}

export interface LearnedLine { about: string; title: string; text: string; from: number }
const pictures = (n: number) => `${n} ${n === 1 ? 'picture' : 'pictures'}`;

/**
 * What was learned, in plain sentences, one for each setting with a decision: what the person chooses, and
 * what a picture like the last one is offered, or starts at, which lies between that and the usual value. `size` writes a
 * length in the unit of the app.
 */
export function learnedLines(size: (mm: number) => string): LearnedLine[] {
  const all = record.decisions();
  const line = (setting: Setting, title: string, say: (v: number) => string): LearnedLine[] => {
    const last = all.filter((d) => d.about === setting.about).at(-1);
    if (!last || typeof last.usual !== 'number') return [];
    const l = learn(all, setting, last.situation, last.usual);
    if (l.usually === null) return [];
    const usually = Math.round(l.usually / setting.step) * setting.step;
    // Whether it is used is asked of the test, not of this one picture: its own value may happen to be the learned one.
    const used = l.enough && !!l.test && l.test.learned < l.test.rule;
    const text = used ? `You usually choose ${say(usually)}. ${isAlways(setting.about) ? 'The next one starts at' : 'For the next one the app offers'} about ${say(l.value)}.` : !l.enough ? 'Not enough to go by yet.' : 'You mostly keep them as they come.';
    return [{ about: setting.about, title, text: `${text} From ${pictures(l.from)}.`, from: l.from }];
  };
  return [
    ...line(LINE_WIDTH, 'Lines from pictures', (v) => size(Number(v.toFixed(2)))),
    ...line(LINE_SMOOTH, 'Smooth lines for pictures', (v) => `${Math.round(v)} %`),
  ];
}

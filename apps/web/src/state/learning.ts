/**
 * Learning from use, in this browser (W-72, docs/design/LEARNING.md): where the record of
 * `packages/learning` is kept, what is learned now, and the words for it. Nothing leaves the person's own
 * devices: it stays in this browser, and in the folder on their computer where that is on (sharedLists.ts). A learned value is a start value that is shown as one; it never changes a design that is
 * already made, a default of the app or the cookie standard.
 */
import { create } from 'zustand';
import { contourDefaults } from '@charm-studio/defaults';
import { learn, LearningRecord, type Decision, type Learned, type Setting, type Shared, type Store } from '@charm-studio/learning';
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
/** What the others have to know after that, or null. */
export const learnedAnswer = (there: Shared): Shared | null => record.answer(there);

/** `rev` counts changes of the record, so that what shows it reads it again. */
export const useLearning = create<{ on: boolean; rev: number }>(() => ({ on: record.on, rev: 0 }));
const changed = () => useLearning.setState((s) => ({ on: record.on, rev: s.rev + 1 }));
// Another window of the app kept or forgot something.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === LEARNING_KEY || e.key === null) changed(); });

export const LINE_WIDTH: Setting = { about: 'picture-line-width', min: contourDefaults.minFeatureWidthMm, max: 10, step: 0.1 };
/** In percent. */
export const LINE_SMOOTH: Setting = { about: 'picture-line-smooth', min: 0, max: 100, step: 5 };

/** What it goes by: nothing while learning is off. */
export const decisionsInUse = (): readonly Decision[] => (record.on ? record.decisions() : []);
/** All that is kept, also while learning is off. */
export const decisionsKept = (): readonly Decision[] => record.decisions();

/** Every entry that is kept, as `about|of`; null while the record cannot be read, for then nobody knows. */
export const keptKeys = (): ReadonlySet<string> | null => (record.complete ? new Set(record.decisions().map((d) => `${d.about}|${d.of}`)) : null);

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
  const when = Date.now(), ok = decisions.length > 0 && record.keep(...decisions.map((d) => ({ ...d, when, app: version })));
  if (ok) { changed(); learnedOutside.changed(); }
  return ok;
}

/** What to start with, where the app would start with `rule`; that itself while learning is off. */
export function startValue(setting: Setting, situation: Decision['situation'], rule: number): Learned {
  return learn(record.on ? record.decisions() : [], setting, situation, rule);
}

/** Told what was forgotten, so that a design made before does not bring it back. */
export const onForget = new Set<(about?: string) => void>();
/** `of`: only that one entry. */
export function forget(about?: string, of?: string): boolean {
  const ok = record.forget(about, of);
  if (ok && of === undefined) for (const f of onForget) f(about);
  changed();
  if (ok) learnedOutside.changed();
  return ok;
}

export interface LearnedLine { about: string; title: string; text: string; from: number }
const pictures = (n: number) => `${n} ${n === 1 ? 'picture' : 'pictures'}`;

/**
 * What was learned, in plain sentences, one for each setting with a decision: what the person chooses, and
 * what a picture like the last one starts at, which lies between that and the usual value. `size` writes a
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
    const text = used ? `You usually choose ${say(usually)}. The next one starts at about ${say(l.value)}.` : !l.enough ? 'Not enough to go by yet.' : 'You mostly keep them as they come.';
    return [{ about: setting.about, title, text: `${text} From ${pictures(l.from)}.`, from: l.from }];
  };
  return [
    ...line(LINE_WIDTH, 'Lines from pictures', (v) => size(Number(v.toFixed(2)))),
    ...line(LINE_SMOOTH, 'Smooth lines for pictures', (v) => `${Math.round(v)} %`),
  ];
}

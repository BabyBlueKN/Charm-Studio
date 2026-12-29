/**
 * What other parts of the app ask of learning and tell it (W-72, docs/design/LEARNING.md), and how a print came out. Each answer is the fixed rule
 * until learning beats that rule on cases it has not seen, and while learning is off. Names of designs and parts are never kept, only codes.
 */
import { codeOf, COLOUR, HELD, holdLimit, learnColour, learnFactor, habits, PARTS, pairOf, readEvidence, type Change, type Decision, type Evidence, type Factor, type Habit, type HoldLimit, type Together, type Value } from '@charm-studio/learning';
import { create } from 'zustand';
import { APP_VERSION, decisionsInUse, isLearning, keepChange, keepDecisions, learnedAgain, photoKey, takeBackChange } from './learning';

type New = Omit<Decision, 'when' | 'app'>;
/** Words of the catalogue as a code: 'PLA Basic' is 'pla-basic'. */
export const wordCode = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

// ---------------------------------------------------------------- for the Print tab and the estimates

export interface HoldHere { printer?: string; material?: string; brim?: 'yes' | 'no' }
const USUAL = 'charm-studio:hold-usual';
const usualSince = (): Record<string, number> => { try { const v = JSON.parse(localStorage.getItem(USUAL) ?? '{}') as unknown; return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, number>) : {}; } catch { return {}; } };
const placeOf = ({ printer, material, brim }: HoldHere): string => [printer, material, brim].map((v) => v ?? '').join('|');
/** A limit of `holdDefaults.lever` (height against the width it stands on) as prints on this printer made it stricter. Never looser than `usual`. */
export const holdLimitFor = (here: HoldHere, usual: number, all: readonly Decision[] = decisionsInUse()): HoldLimit => { const since = usualSince()[placeOf(here)]; return holdLimit(all, { ...here }, usual, typeof since === 'number' ? since : 0); };
/** The person wants the usual limit back: what came loose until now counts no more. Only on this device. Returns what takes that back. */
export function backToUsual(here: HoldHere, now = Date.now()): () => void {
  const place = placeOf(here), was = usualSince()[place], put = (v: number | undefined): void => { try { const { [place]: _, ...rest } = usualSince(); localStorage.setItem(USUAL, JSON.stringify(v === undefined ? rest : { ...rest, [place]: v })); } catch { /* storage is off */ } learnedAgain(); };
  put(now);
  return () => put(was);
}
/** Times the worked out minutes or grams of a plate; 1 until that is nearer. `estimate`: which version of the estimate they are from. */
export const estimateFactor = (about: 'minutes' | 'grams', situation: { printer: string; colours: 'one' | 'two' | 'more'; estimate: number }): Factor => learnFactor(decisionsInUse(), `print-${about}`, situation);

// ---------------------------------------------------------------- for the Splitter

const PARTS_BY_WORD: readonly (readonly [RegExp, string])[] = [
  [/\bleft arm\b/, 'left-arm'], [/\bright arm\b/, 'right-arm'], [/\barms?\b/, 'arms'], [/\bgloves?\b/, 'gloves'], [/\bhands?\b/, 'hands'], [/\bsleeves?\b/, 'sleeves'], [/\bhair ?band\b/, 'hair-band'], [/\b(bun|top knot)\b/, 'bun'],
  [/\bbraid\b/, 'braid'], [/\bfringe\b/, 'fringe'], [/\bhair\b/, 'hair'], [/\beyes?\b/, 'eyes'], [/\bmouth\b/, 'mouth'], [/\bneck\b/, 'neck'], [/\b(head|face)\b/, 'head'], [/\b(crown|hat|cap)\b/, 'hat'], [/\b(body|bodice|dress|belly)\b/, 'body'],
  [/\bskirt\b/, 'skirt'], [/\blegs?\b/, 'legs'], [/\b(feet|foot|boots?|shoes?)\b/, 'feet'], [/\btail\b/, 'tail'], [/\bears?\b/, 'ears'], [/\bwings?\b/, 'wings'],
];
/** The part a name says, or null: one the app does not know, or one of several parts. Whatever else is in a name is not kept. */
export function partCode(name: string): string | null {
  let rest = name.toLowerCase();
  const found = PARTS_BY_WORD.flatMap(([word, code]) => { if (!word.test(rest)) return []; rest = rest.replace(new RegExp(word, 'g'), ' '); return [code]; });
  return found.length === 1 ? found[0]! : null;
}
export interface CutCorrection { /** Any text that is the same for the same figure. */ figure: string; /** Names of the two parts. */ a: string; b: string; /** What the plan of the app had, and what the person made of it. */ was: Together; now: Together }
/** A plan as it was left when the parts were made or saved, one entry for each pair of neighbours; what was left alone counts too. False when nothing was kept. */
export function noteCut(...all: readonly CutCorrection[]): boolean {
  return keepDecisions(all.flatMap(({ figure, a, b, was, now }): New[] => {
    const one = partCode(a), two = partCode(b);
    if (!one || !two) return [];
    const pair = pairOf(one, two), fig = `f-${codeOf(figure)}`;
    return [{ about: PARTS, of: `c-${codeOf(`${fig}|${pair.a}|${pair.b}`)}`, situation: { case: fig, ...pair }, usual: was, proposed: was, kept: now }];
  }));
}
/** Which parts belong together, only where that is better than the plan of the app. */
export const cutHabits = (): Habit[] => habits(decisionsInUse()).filter((h) => h.learned);

// ---------------------------------------------------------------- filaments for the colours of a model

export interface FilamentKey { productId: string; colour: string }
const filamentCode = (f: FilamentKey): string => `s-${codeOf(`${f.productId}\n${f.colour}`)}`;
/** `rgb` from 0 to 255. `usual`: what the app proposed. */
export function noteColour(model: string, rgb: readonly [number, number, number], usual: FilamentKey, taken: FilamentKey): boolean {
  const [r, g, b] = rgb.map(Math.round) as [number, number, number], fig = `f-${codeOf(model)}`, was = filamentCode(usual);
  return keepDecisions([{ about: COLOUR, of: `m-${codeOf(`${fig}|${r}|${g}|${b}`)}`, situation: { case: fig, r, g, b }, usual: was, proposed: was, kept: filamentCode(taken) }]);
}
/** The one of these that was taken for such a colour before, or null: then the rule goes on. */
export function filamentFor<T extends FilamentKey>(rgb: readonly [number, number, number], of: readonly T[]): T | null {
  const code = learnColour(decisionsInUse(), rgb).filament;
  return code === null ? null : of.find((f) => filamentCode(f) === code) ?? null;
}

// ---------------------------------------------------------------- how did it come out?

/** What the Print tab knows of a file when it is saved. All of it may be missing: then the answer is kept and moves no limit. */
export interface PrintFacts {
  printer?: string;
  /** Of the weakest part: its height against the width it stands on. */
  lever?: number;
  heightMm?: number;
  brim?: boolean;
  /** The app had warned that it may come loose. */
  warned?: boolean;
  /** The filament that only the contact of the support is printed in: no part is of it. */
  contact?: string;
}
const FACTS = 'charm-studio:print-facts', MOST_FACTS = 60;
type Kept = [subject: string, facts: PrintFacts][];
const readFacts = (): Kept => { try { const v = JSON.parse(localStorage.getItem(FACTS) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((e): e is Kept[number] => Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'object' && e[1] !== null) : []; } catch { return []; } };
/** `subject` as in `MadeJob`. Only on this device. */
export function notePrintFacts(subject: string, facts: PrintFacts): void {
  try { localStorage.setItem(FACTS, JSON.stringify([...readFacts().filter(([s]) => s !== subject), [subject, facts]].slice(-MOST_FACTS))); } catch { /* storage is off */ }
}
/** A side of a design has the subject in front. */
const factsOf = (id: string): PrintFacts => { const all = readFacts(); return (all.find(([s]) => s === id) ?? all.find(([s]) => id.startsWith(`${s} `)))?.[1] ?? {}; };

export interface Ask { id: string; name: string; /** A code for this print. */ of: string; situation: Record<string, Value>; warned: boolean }
/** The print that is asked about now. */
export const usePrintAsk = create<{ ask: Ask | null }>(() => ({ ask: null }));
/**
 * Somebody said that it was printed. Not asked while learning is off. `materials`: names from the catalogue. `at`: when the print was saved, which is the same on
 * the phone and the computer, so that an answer on each of them is about the same print. Returns the code of the print.
 */
export function askAbout({ id, name, materials, at }: { id: string; name: string; materials: readonly string[]; at: number }): string | null {
  if (!isLearning()) return null;
  const f = factsOf(id), contact = f.contact && wordCode(f.contact), kinds = [...new Set(materials.map(wordCode).filter((m) => m && m !== contact))], good = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const of = `p-${codeOf(`${id}|${at}`)}`;
  usePrintAsk.setState({ ask: { id, name, of, warned: f.warned === true, situation: {
    ...(f.printer && wordCode(f.printer) && { printer: wordCode(f.printer) }), ...(kinds.length === 1 && { material: kinds[0]! }), ...(f.brim !== undefined && { brim: f.brim ? 'yes' : 'no' }),
    ...(good(f.lever) && { lever: Number(f.lever.toFixed(2)) }), ...(good(f.heightMm) && { heightMm: Number(f.heightMm.toFixed(1)) }),
  } } });
  return of;
}
export const stopAsking = (): void => usePrintAsk.setState({ ask: null });
/** What was answered here since the page was loaded, by the code of the print. */
const answered = new Map<string, Change>();
/** It was not printed after all: the question goes, and what was answered to it here. An answer from the other device stays, and one that this one took the place of is back. */
export function takeBack(of: string | null): void {
  if (usePrintAsk.getState().ask?.of === of) stopAsking();
  const done = of === null ? undefined : answered.get(of);
  if (!done) return;
  answered.delete(of!);
  takeBackChange(done);
}

export const SURFACE = 'print-surface', FIT = 'connector-fit';
export type Rough = 'over-support' | 'on-top' | 'on-the-sides' | 'underneath';
export type Answer = 'well' | 'came-loose' | 'too-tight' | 'too-loose' | { rough: Rough };
/** The entries of one answer, always kept together: another answer about the same print takes the place of all of them. Whatever did not come loose held on the plate; what did says nothing about the rest. */
export function entriesOf(ask: Pick<Ask, 'of' | 'situation' | 'warned'>, a: Answer): New[] {
  const one = (about: string, usual: Value, kept: Value): New => ({ about, of: ask.of, situation: { case: ask.of, ...ask.situation }, usual, proposed: usual, kept, from: 'print' }), said = ask.warned ? 'came-loose' : 'held';
  if (a === 'came-loose') return [one(HELD, said, 'came-loose')];
  const held = one(HELD, said, 'held');
  if (a === 'well') return [held, one(SURFACE, 'smooth', 'smooth')];
  if (typeof a === 'object') return [held, one(SURFACE, 'smooth', a.rough)];
  return [held, one(FIT, 'fits', a)];
}
/** Keeps the answer. The key its photo goes under, or null when it could not be stored. */
export function answerPrint(a: Answer): string | null {
  const { ask } = usePrintAsk.getState();
  if (!ask) return null;
  const done = keepChange(entriesOf(ask, a));
  if (!done) return null;
  answered.set(ask.of, done);
  return photoKey(done.made.at(-1)!);
}

// ---------------------------------------------------------------- results from outside

/** Reads a file of results. The same line again is the same entry. `kept` is false when nothing could be stored. */
export function bringIn(text: string): Evidence & { kept: boolean } {
  const e = readEvidence(text, Date.now(), APP_VERSION);
  return { ...e, kept: keepDecisions(e.facts) };
}

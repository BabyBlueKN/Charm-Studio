/**
 * What other parts of the app ask of learning and tell it (W-72, docs/design/LEARNING.md), and how a print came out. Each answer is the fixed rule
 * until learning beats that rule on cases it has not seen, and while learning is off. Names of designs and parts are never kept, only codes.
 */
import { answerCode, cameOff, codeOf, COLOUR, FIT, hardSupport, HELD, holdLimit, learnColour, learnFactor, learnGap, habits, MEASURED, PARTS, pairOf, movedBefore, readEvidence, STOOD, SUPPORT, type CameOff, type Change, type Decision, type Evidence, type Factor, type Habit, type HardSupport, type HoldLimit, type LearnedGap, type MovedBefore, type Together, type Value } from '@charm-studio/learning';
export { FIT, MEASURED, STOOD, SUPPORT };
import { create } from 'zustand';
import { APP_VERSION, decisionsInUse, isLearning, keepChange, keepDecisions, learnedAgain, photoKey, takeBackChange } from './learning';

type New = Omit<Decision, 'when' | 'app'>;
/** Words of the catalogue as a code: 'PLA Basic' is 'pla-basic'. A plus is spelled out, as PLA Tough and PLA Tough+ are two filaments. */
export const wordCode = (text: string): string => text.toLowerCase().replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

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

/** How one connector of a part was made. `lying`: it lies on its side while it is printed. */
export interface JointFacts { kind: 'peg' | 'pin' | 'taper'; gapMm: number; sizeMm?: number; lying: boolean }
/** `lid`: the smooth support of ours stands below it and touches it nowhere. `own`: support of ours that holds it. */
export type SupportKind = 'none' | 'studio' | 'contact' | 'own' | 'lid';
/** One part of a saved file. Its name stays in this browser, for the question after the print, and never goes into the record. */
export interface PartFacts {
  name: string;
  /** Its height against the width it stands on. */
  lever?: number;
  heightMm?: number;
  brim?: boolean;
  foot?: boolean;
  /** Name of its main filament in the catalogue. */
  material?: string;
  support?: SupportKind;
  /** What it was laid for, as a code. */
  way?: string;
  joints?: readonly JointFacts[];
  /** Measured for how it stands (`Stand` in packages/bambu3mf/src/danger.ts), and only kept: no rule comes from it. Places that start in the air and how large they are together; the slimmest leg, its height against its width, and how far it goes; the share that is not over the foot; how often the nozzle comes back from another part. */
  airPlaces?: number;
  airMm2?: number;
  legSlim?: number;
  legMm?: number;
  beside?: number;
  passes?: number;
}
/** What the file was worked out to take. `estimate`: which way of working it out (`printEstimateDefaults.version`). */
export interface EstimateFacts { estimate: number; seconds: number; grams: number; colours: 'one' | 'two' | 'more' }
/** What the Print tab knows of a file when it is saved. All of it may be missing: then the answer is kept and moves no limit. */
export interface PrintFacts {
  printer?: string;
  nozzle?: number;
  layerMm?: number;
  /** Of the weakest part: its height against the width it stands on. */
  lever?: number;
  heightMm?: number;
  brim?: boolean;
  /** The app had warned that it may come loose. */
  warned?: boolean;
  /** The filament that only the contact of the support is printed in: no part is of it. */
  contact?: string;
  parts?: readonly PartFacts[];
  /** There is support from the slicer in it. */
  support?: boolean;
  estimate?: EstimateFacts;
}
const FACTS = 'charm-studio:print-facts', MOST_FACTS = 60, MOST_PARTS = 24;
/** 1, until 2026-12-29, was the bare list. Its entries are read as they are: what came new may be missing in each. */
export const FACTS_VERSION = 2;
type Kept = [subject: string, facts: PrintFacts][];
/** Null: written by a newer app, so left alone. */
function readFacts(): Kept | null {
  try {
    const v = JSON.parse(localStorage.getItem(FACTS) ?? '[]') as { version?: unknown; prints?: unknown } | unknown[] | null, list = Array.isArray(v) ? v : v?.prints;
    if (!Array.isArray(v) && typeof v?.version === 'number' && v.version > FACTS_VERSION) return null;
    return Array.isArray(list) ? list.filter((e): e is Kept[number] => Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'object' && e[1] !== null) : [];
  } catch { return []; }
}
/** `subject` as in `MadeJob`. Only on this device. */
export function notePrintFacts(subject: string, facts: PrintFacts): void {
  const all = readFacts(), kept: PrintFacts = facts.parts && facts.parts.length > MOST_PARTS ? { ...facts, parts: facts.parts.slice(0, MOST_PARTS) } : facts;
  if (!all) return;
  try { localStorage.setItem(FACTS, JSON.stringify({ version: FACTS_VERSION, prints: [...all.filter(([s]) => s !== subject), [subject, kept]].slice(-MOST_FACTS) })); } catch { /* storage is off */ }
}
/** A side of a design has the subject in front. What the whole design takes is not what one side takes. */
function factsOf(id: string): PrintFacts {
  const all = readFacts() ?? [], own = all.find(([s]) => s === id)?.[1];
  if (own) return own;
  const { estimate: _, ...whole } = all.find(([s]) => id.startsWith(`${s} `))?.[1] ?? {};
  return whole;
}

export interface Ask { id: string; name: string; /** A code for this print. */ of: string; situation: Record<string, Value>; warned: boolean; facts: PrintFacts; /** All of it was printed. */ whole: boolean; at: number }
/** The print that is asked about now. */
export const usePrintAsk = create<{ ask: Ask | null }>(() => ({ ask: null }));
const good = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const codeFor = (name: string | undefined): string | undefined => (name && wordCode(name)) || undefined;
/**
 * Somebody said that it was printed. Not asked while learning is off. `materials`: names from the catalogue. `at`: when the print was saved, which is the same on
 * the phone and the computer, so that an answer on each of them is about the same print. `whole`: false when it stopped before its end. Returns the code of the print.
 */
export function askAbout({ id, name, materials, at, whole = true }: { id: string; name: string; materials: readonly string[]; at: number; whole?: boolean }): string | null {
  if (!isLearning()) return null;
  const f = factsOf(id), contact = codeFor(f.contact), kinds = [...new Set(materials.map(wordCode).filter((m) => m && m !== contact))], printer = codeFor(f.printer);
  const of = `p-${codeOf(`${id}|${at}`)}`;
  usePrintAsk.setState({ ask: { id, name, of, warned: f.warned === true, facts: f, whole, at, situation: {
    ...(printer && { printer }), ...(kinds.length === 1 && { material: kinds[0]! }), ...(f.brim !== undefined && { brim: f.brim ? 'yes' : 'no' }),
    ...(good(f.lever) && { lever: Number(f.lever.toFixed(2)) }), ...(good(f.heightMm) && { heightMm: Number(f.heightMm.toFixed(1)) }), ...(good(f.nozzle) && { nozzle: f.nozzle }),
  } } });
  return of;
}
export const stopAsking = (): void => usePrintAsk.setState({ ask: null });
/** What was answered here since the page was loaded, by the code of the print: how it came out, and what it really took. */
const answered = new Map<string, Change>(), really = new Map<string, Change>();
/** It was not printed after all: the question goes, and what was answered to it here. An answer from the other device stays, and one that this one took the place of is back. */
export function takeBack(of: string | null): void {
  if (usePrintAsk.getState().ask?.of === of) stopAsking();
  for (const all of [answered, really]) {
    const done = of === null ? undefined : all.get(of);
    if (!done) continue;
    all.delete(of!);
    takeBackChange(done);
  }
}
/** Keeps it for this print. Another answer here takes the place of the first, and Undo goes back to what stood there before both. */
function keepIn(all: Map<string, Change>, of: string, entries: readonly New[]): Change | null {
  const done = keepChange(entries), was = all.get(of);
  if (!done) return null;
  const same = (a: Decision, b: Decision): boolean => a.about === b.about && a.of === b.of && a.when === b.when;
  all.set(of, was && done.before.some((d) => was.made.some((m) => same(m, d))) ? { made: done.made, before: was.before } : done);
  return done;
}

export const SURFACE = 'print-surface';
export type Rough = 'over-support' | 'on-top' | 'on-the-sides' | 'underneath';
/** `off-support`: it came loose from its support; `shifted`: near its top it is out of place. Both can happen while it keeps hold of the plate. */
export type Answer = 'well' | 'came-loose' | 'off-support' | 'shifted' | 'support-hard' | 'too-tight' | 'too-loose' | { rough: Rough };
/** The parts that an answer can be about, by their number in the facts. Fewer than two: there is nothing to choose. */
export function partsFor({ facts: { parts = [] } }: Pick<Ask, 'facts'>, a: Answer): number[] {
  const can = (p: PartFacts): boolean => (a === 'support-hard' || a === 'off-support' ? p.support !== undefined && p.support !== 'none' : a === 'too-tight' || a === 'too-loose' ? !!p.joints?.length : a !== 'well');
  return parts.flatMap((p, i) => (can(p) ? [i] : []));
}
const jointKey = (j: JointFacts): string => `${j.kind} ${j.gapMm} ${j.lying}`;
/** Connectors that are alike count once. */
const alike = (joints: readonly JointFacts[]): JointFacts[] => [...new Map(joints.map((j) => [jointKey(j), j])).values()];
const pick = (s: Record<string, Value>, ...keys: readonly string[]): Record<string, Value> => Object.fromEntries(Object.entries(s).filter(([k]) => keys.includes(k)));
/** What all of them have in common, or nothing. */
const common = <T,>(all: readonly (T | undefined)[]): T | undefined => (all.length && all.every((v) => v === all[0]) ? all[0] : undefined);
/** Kinds of connector of one print that "came out well" is kept for. */
const MOST_JOINTS = 4;
/**
 * The entries of one answer, always kept together: another answer about the same print takes the place of all of them. Whatever did not come loose held on the plate; what did says
 * nothing about the rest. `which`: the parts it is about, by their numbers in the facts; none: the print as a whole, and then only what all its parts have in common is kept.
 */
export function entriesOf(ask: Pick<Ask, 'of' | 'situation' | 'warned'> & Partial<Pick<Ask, 'facts'>>, a: Answer, which: readonly number[] = []): New[] {
  const { facts = {} } = ask, { nozzle, ...plate } = ask.situation, print = { case: ask.of, ...(plate.printer !== undefined && { printer: plate.printer }), ...(nozzle !== undefined && { nozzle }) };
  const parts = facts.parts ?? [], some = which.flatMap((i) => parts[i] ?? []), about = some.length ? some : [null], layer: Record<string, Value> = good(facts.layerMm) && facts.layerMm > 0 ? { layerMm: Number(facts.layerMm.toFixed(2)) } : {};
  const material = (p: PartFacts | null): Record<string, Value> => { const m = codeFor(p?.material) ?? plate.material; return m === undefined ? {} : { material: m }; };
  const one = (kind: string, usual: Value, kept: Value, situation: Record<string, Value>, nth = 0): New => ({ about: kind, of: answerCode(ask.of, nth), situation: { ...print, ...situation }, usual, proposed: usual, kept, from: 'print' }), said = ask.warned ? 'came-loose' : 'held';
  const { printer: _, material: __, ...weakest } = plate, held = one(HELD, said, 'held', { ...material(null), ...weakest });
  const stood = (p: PartFacts | null): Record<string, Value> => (p ? { ...material(p), ...(p.brim !== undefined && { brim: p.brim ? 'yes' : 'no' }), ...(p.foot && { foot: 'yes' }), ...(good(p.lever) && { lever: Number(p.lever.toFixed(2)) }), ...(good(p.heightMm) && { heightMm: Number(p.heightMm.toFixed(1)) }) } : { ...material(null), ...weakest });
  if (a === 'came-loose') return about.map((p, i) => one(HELD, said, 'came-loose', stood(p), i));
  // Without a part, what every part with support, or with a connector, has.
  const supports = parts.filter((p) => p.support !== undefined && p.support !== 'none'), kind = common(supports.map((p) => p.support)), lies = (p: PartFacts | null): Record<string, Value> => { const way = p ? p.way : common(parts.map((q) => q.way)); return way ? { way } : {}; };
  const support = (p: PartFacts | null): Record<string, Value> => { const s = p ? p.support : kind; return { ...material(p), ...layer, ...(s && { support: s }), ...lies(p) }; };
  // It moved, so nothing is said of how well it held on the plate.
  const moved = (p: PartFacts | null): Record<string, Value> => { const { brim: _b, foot: _f, ...at } = stood(p); return { ...at, ...pick(support(p), 'support', 'way') }; };
  if (a === 'off-support' || a === 'shifted') return about.map((p, i) => one(STOOD, 'firm', a, moved(p), i));
  const joint = (p: PartFacts | null, j: JointFacts | undefined): Record<string, Value> => ({ ...material(p), ...(j && { connector: j.kind, gapMm: Number(j.gapMm.toFixed(3)), lying: j.lying ? 'yes' : 'no', ...(j.sizeMm !== undefined && { sizeMm: Number(j.sizeMm.toFixed(1)) }) }) });
  const joints = alike(parts.flatMap((p) => p.joints ?? []));
  if (a === 'well') return [held, one(SURFACE, 'smooth', 'smooth', { ...material(null), ...layer }), ...(kind && good(plate.lever) ? [one(STOOD, 'firm', 'firm', moved(null))] : []), ...(kind && (kind === 'own' || facts.support) ? [one(SUPPORT, 'easy', 'easy', support(null))] : []), ...joints.slice(0, MOST_JOINTS).map((j, i) => one(FIT, 'fits', 'fits', joint(null, j), i))];
  if (a === 'support-hard') return [held, ...about.map((p, i) => one(SUPPORT, 'easy', 'hard', support(p), i))];
  if (typeof a === 'object') return [held, ...about.map((p, i) => one(SURFACE, 'smooth', a.rough, support(p), i))];
  // Of several kinds of connector nobody said which one it was.
  return [held, ...about.map((p, i) => { const its = p ? alike(p.joints ?? []) : joints; return one(FIT, 'fits', a, joint(p, its.length === 1 ? its[0] : undefined), i); })];
}
/** The measures of these parts beside how they came out. */
function measuresOf({ of, facts }: Parameters<typeof entriesOf>[0], out: readonly { i: number; kept: string }[]): New[] {
  return out.flatMap(({ i, kept }): New[] => {
    const p = facts?.parts?.[i];
    if (!p || !good(p.airPlaces) || !good(p.lever)) return [];
    const s = Object.fromEntries((['lever', 'heightMm', 'airPlaces', 'airMm2', 'legSlim', 'beside', 'passes'] as const).flatMap((k) => { const v = p[k]; return good(v) ? [[k, Number(v.toFixed(2))]] : []; }));
    return [{ about: MEASURED, of, situation: { case: of, ...s }, usual: 'firm', proposed: 'firm', kept, from: 'print' }];
  });
}
/** One thing that went wrong, and the parts it is about. */
export interface Said { a: Answer; which: readonly number[] }
/** So many of the parts that came out well are kept, those that are the tallest for what they stand on. */
const MOST_FIRM = 4;
/** Everything that was said of one print. `rest`: all other parts came out well, which is kept for how they stood on their support. */
export function entriesOfAll(ask: Parameters<typeof entriesOf>[0], said: readonly Said[], rest = false): New[] {
  const named = new Set(said.flatMap((s) => s.which)), moved = said.some(({ a }) => a === 'came-loose' || a === 'off-support' || a === 'shifted'), nth = new Map<string, number>();
  const others = rest && named.size ? (ask.facts?.parts ?? []).flatMap((p, i) => (!named.has(i) && p.support && p.support !== 'none' && good(p.lever) ? [{ i, lever: p.lever }] : [])).sort((x, y) => y.lever - x.lever).slice(0, MOST_FIRM) : [];
  // Measures go first: a photo belongs to the last entry, which is an answer.
  // With "came out well" every part did; of those the tallest for what they stand on are kept.
  const well = said.some(({ a }) => a === 'well') ? (ask.facts?.parts ?? []).flatMap((p, i) => (good(p.lever) ? [{ i, lever: p.lever }] : [])).sort((x, y) => y.lever - x.lever).slice(0, MOST_FIRM) : others;
  const measures = measuresOf(ask, [...said.flatMap(({ a, which }) => (a === 'came-loose' || a === 'off-support' || a === 'shifted' ? which.map((i) => ({ i, kept: a })) : [])), ...well.map(({ i }) => ({ i, kept: 'firm' }))]);
  const all = [...measures, ...said.flatMap(({ a, which }) => entriesOf(ask, a, which)), ...entriesOf(ask, 'shifted', others.map((o) => o.i)).slice(0, others.length).map((e): New => ({ ...e, kept: 'firm' }))];
  // What moved says nothing of the plate, and that all of it held is one entry only.
  let held = false;
  return all.filter((e) => { if (e.about !== HELD || e.kept !== 'held') return true; const first = !held && !moved; held = true; return first; }).map((e) => { const n = nth.get(e.about) ?? 0; nth.set(e.about, n + 1); return { ...e, of: answerCode(ask.of, n) }; });
}
/** Keeps the answer. `which`: the parts it is about; `more`: what was said of the same print before, and whether the rest came out well. The key its photo goes under, or null when it could not be stored. */
export function answerPrint(a: Answer, which: readonly number[] = [], more: { before?: readonly Said[]; rest?: boolean } = {}): string | null {
  const { ask } = usePrintAsk.getState();
  if (!ask) return null;
  const done = keepIn(answered, ask.of, entriesOfAll(ask, [...(more.before ?? []), { a, which }], more.rest));
  return done && photoKey(done.made.at(-1)!);
}

// ---------------------------------------------------------------- what did it really take?

export const MINUTES = 'print-minutes', GRAMS = 'print-grams';
/** A real value more than so many times off the estimate is a slip of the keyboard, or of another print. */
const SLIP = 5;
/** Whether it can be asked: all of it was printed, and the app had worked it out. */
export const canSayTook = (ask: Ask): boolean => ask.whole && !!ask.facts.estimate && !!codeFor(ask.facts.printer);
/** Keeps what the person read off the printer, beside what the app had worked out. 'odd': too far off to be of this print, so nothing is kept. */
export function noteTook({ minutes, grams }: { minutes?: number | undefined; grams?: number | undefined }): 'kept' | 'odd' | 'failed' {
  const { ask } = usePrintAsk.getState(), e = ask?.facts.estimate, printer = codeFor(ask?.facts.printer);
  if (!ask || !e || !printer) return 'failed';
  const rows = [[MINUTES, e.seconds / 60, minutes], [GRAMS, e.grams, grams]] as const, given = rows.flatMap(([about, usual, kept]) => (kept === undefined ? [] : [{ about, usual, kept }]));
  if (!given.length || given.some(({ usual, kept }) => !(kept > 0 && usual > 0 && kept <= SLIP * usual && usual <= SLIP * kept))) return 'odd';
  // The same design printed three times is one model, not three.
  const of = `t-${codeOf(`${ask.id}|${ask.at}`)}`, situation = { case: `f-${codeOf(ask.id)}`, printer, colours: e.colours, estimate: e.estimate };
  return keepIn(really, ask.of, given.map(({ about, usual, kept }): New => ({ about, of, situation, usual: Number(usual.toFixed(1)), proposed: Number(usual.toFixed(1)), kept, from: 'print' }))) ? 'kept' : 'failed';
}

// ---------------------------------------------------------------- what earlier prints say of this one

/** The gap that prints ask for, for a connector of a figure on this printer in this filament; `now`: the usual gap, or that of a fit test. */
export const gapFromPrints = (here: { printer: string; material: string; nozzle: number; connector: string; lying: boolean }, now: number, range: readonly [number, number]): LearnedGap => learnGap(decisionsInUse(), here, now, range);
/** The one filament that fits were told of on this printer, as a code; null: none, or several. */
export function fitMaterial({ printer, nozzle, connector }: { printer: string; nozzle: number; connector: string }): string | null {
  const all = new Set(decisionsInUse().flatMap(({ about, from, situation: s }) => (about === FIT && from === 'print' && s.printer === printer && s.nozzle === nozzle && s.connector === connector ? [s.material] : []))), [one] = all;
  return all.size === 1 && typeof one === 'string' ? one : null;
}
export const cameOffBefore = (here: Parameters<typeof cameOff>[1]): CameOff | null => cameOff(decisionsInUse(), here);
export const movedInPrint = (here: Parameters<typeof movedBefore>[1]): MovedBefore | null => movedBefore(decisionsInUse(), here);
export const hardSupportBefore = (here: Parameters<typeof hardSupport>[1]): HardSupport | null => hardSupport(decisionsInUse(), here);

// ---------------------------------------------------------------- results from outside

/** Reads a file of results. The same line again is the same entry. `kept` is false when nothing could be stored. */
export function bringIn(text: string): Evidence & { kept: boolean } {
  const e = readEvidence(text, Date.now(), APP_VERSION);
  return { ...e, kept: keepDecisions(e.facts) };
}

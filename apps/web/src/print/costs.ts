/**
 * What each way to print something takes, before one chooses: filament changes, time and weight (W-65, slices 5 and 7). Worked out one after another in the
 * worker of the file, from what the file would hold; as soon as the slicer has worked out the layers of a way, its own figures take their place.
 */
import { useEffect, useMemo, useRef } from 'react';
import { create } from 'zustand';
import { littleSavedShare, printEstimateDefaults } from '@charm-studio/defaults';
import type { PrintCost } from '../export/shownPart';
import { useLearning } from '../state/learning';
import { wordCode } from '../state/learnedUse';
import { byPrints, printsSay, useByPrints, type PrintsSay } from './byPrints';
import { gramWords, sameOf, timeWords, useLayers } from './layers';

interface Costs { /** Everything the figures depend on, but the way itself. */ basis: readonly unknown[]; of: Readonly<Record<string, PrintCost>> }
/** Kept while the app is open, so that coming back shows them at once. */
const useStore = create<Costs>(() => ({ basis: [], of: {} }));
const put = (basis: readonly unknown[], id: string, cost: PrintCost): void => useStore.setState((s) => ({ basis, of: { ...(sameOf(basis, s.basis) ? s.of : {}), [id]: cost } }));
const NONE: Readonly<Record<string, PrintCost>> = {};
/** What the changes cost, as shares, stays that of the estimate: the slicer does not say for which part they are. */
const wasteOf = (basis: readonly unknown[], id: string): Pick<Extract<PrintCost, { seconds: number }>, 'waste'> => { const s = useStore.getState(), c = sameOf(basis, s.basis) ? s.of[id] : undefined; return c && !('problem' in c) && c.waste ? { waste: c.waste } : {}; };

/**
 * `ways`: which to work out, the first ones first. `now`: the one that is chosen, and `of` what its layers would be of. `cost`: null when it
 * cannot be told now. `ready`: whether there is anything to work with. `printer`: its full name, for what prints on it said, where the person has that counted in.
 */
export function useCosts({ basis, ways, now, of, cost, ready, printer }: { printer?: string | undefined; basis: readonly unknown[]; ways: readonly string[]; now: string; of: readonly unknown[] | null; cost: (way: string) => Promise<PrintCost | null>; ready: boolean }): Readonly<Record<string, PrintCost>> {
  const store = useStore(), kept = useLayers((l) => l.kept), known = sameOf(basis, store.basis) ? store.of : NONE, list = ways.join(), held = useRef(of);
  // Everything in it as before: then it is the same, whatever list it came in.
  if (!of || !sameOf(of, held.current ?? undefined)) held.current = of;
  const stays = held.current;
  useEffect(() => {
    if (!ready) return;
    let gone = false;
    // What is chosen quickly one after another is one change, and the plates come first.
    const soon = setTimeout(async () => {
      for (const way of ways) {
        const s = useStore.getState();
        if (gone) return;
        // The figures of the slicer do not say what the changes cost: that is still worked out.
        const had = sameOf(basis, s.basis) ? s.of[way] : undefined;
        if (had && ('problem' in had || had.about || had.waste || !had.changes)) continue;
        const c = await cost(way).catch((e: unknown): PrintCost => ({ problem: e instanceof Error ? e.message : String(e) }));
        if (gone || !c) return;
        // The slicer may have been faster.
        const t = useStore.getState();
        const first = sameOf(basis, t.basis) ? t.of[way] : undefined;
        if (!first) put(basis, way, c);
        else if (!('problem' in first) && !first.waste && !('problem' in c) && c.waste) put(basis, way, { ...first, waste: c.waste });
      }
    }, 400);
    return () => { gone = true; clearTimeout(soon); };
  }, [...basis, ready, list]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!kept || !of || !sameOf(of, kept.of)) return;
    const plates = [...kept.plates.values()], sum = (f: (p: (typeof plates)[number]) => number): number => plates.reduce((n, p) => n + f(p), 0);
    put(basis, now, { ...wasteOf(basis, now), seconds: sum((p) => p.seconds), grams: sum((p) => p.grams), binGrams: sum((p) => Object.values(p.thrown).reduce((n, g) => n + g, 0)), changes: sum((p) => p.changes), plates: plates.length, about: false, uses: kept.made.files.flatMap((f) => f.job?.uses ?? []) });
  }, [kept, now, stays]); // eslint-disable-line react-hooks/exhaustive-deps
  const counted = useByPrints((s) => !!printer && s.printers.includes(wordCode(printer))), rev = useLearning((s) => `${s.on} ${s.rev}`);
  return useMemo(() => {
    if (!counted || !printer) return known;
    const said = new Map<string, PrintsSay>();
    return Object.fromEntries(Object.entries(known).map(([id, c]) => [id, byPrints(c, (n) => { const s = said.get(n) ?? printsSay(printer, n); said.set(n, s); return s; })]));
  }, [known, counted, printer, rev]); // eslint-disable-line react-hooks/exhaustive-deps -- rev: what was learned has changed
}

/** Rounded as far as an estimate goes: to 5 minutes, from an hour on to 10, from ten hours on to whole ones. */
export const aboutTime = (seconds: number): string => `≈ ${timeWords(60 * aboutMinutes(seconds))}`;
function aboutMinutes(seconds: number): number {
  const min = seconds / 60, to = min < 57.5 ? 5 : min < 595 ? 10 : 60;
  return Math.max(5, Math.round(min / to) * to);
}
/** To two figures: "≈ 8 g", "≈ 45 g", "≈ 210 g". */
export const aboutGrams = (grams: number): string => `≈ ${roundGrams(grams)} g`;
function roundGrams(grams: number): number {
  const to = grams < 95 ? 1 : 10;
  return Math.max(1, Math.round(grams / to) * to);
}
export const costTime = (c: { seconds: number; about: boolean }): string => (c.about ? aboutTime(c.seconds) : timeWords(c.seconds));
export const costGrams = (c: { grams: number; about: boolean }): string => (c.about ? aboutGrams(c.grams) : gramWords(c.grams));
/** What one choice takes more than another, both worked out here: "≈ 50 min more". Null while that is not known. `times`: how much more it was in sliced files. */
export function moreTime(one: PrintCost | undefined, than: PrintCost | undefined, times = 1): string | null {
  if (!one || !than || 'problem' in one || 'problem' in than) return null;
  const more = times * (one.seconds - than.seconds);
  return more < 150 ? 'hardly any more time' : `${aboutTime(more)} more`;
}
/**
 * What layers that follow the shape take, before they are switched on, and the place of the slider that takes least. All worked out here. `now`: as it is, `at`: at some places of the slider,
 * `on`: they are switched on already. Null while that is not known, or when there is nothing to say.
 */
export function layerTimes(now: PrintCost | undefined, at: Readonly<Record<number, PrintCost | undefined>>, usual: number, on: boolean): { words: string; place: number | null } | null {
  const known = Object.entries(at).flatMap(([place, c]) => (c && !('problem' in c) ? [{ place: Number(place), seconds: c.seconds, cost: c }] : [])), first = known.find((k) => k.place === usual);
  if (!now || 'problem' in now || known.length < Object.keys(at).length || !known.length) return null;
  const least = known.reduce((a, b) => (b.seconds < a.seconds - 1 ? b : a)), end = least.place >= 100 ? 'at “Faster”' : least.place <= 0 ? 'at “Finer”' : `at ${least.place} % of the slider`;
  if (on) return now.seconds - least.seconds < 600 ? null : { words: `${aboutTime(now.seconds - least.seconds)} less ${end}.`, place: least.place };
  if (!first) return null;
  const more = moreTime(first.cost, now)!;
  return first.seconds - least.seconds < 600 ? { words: `Variable: ${more}.`, place: null } : { words: `Variable: ${more}, or ${moreTime(least.cost, now)!} ${end}.`, place: least.place };
}
/** Beside the button for a thin post: "≈ 5 min, 2 g". Null while that is not known. */
export function postNote(one: PrintCost | undefined, than: PrintCost | undefined): string | null {
  const { seconds, grams } = printEstimateDefaults.post;
  return !one || !than || 'problem' in one || 'problem' in than ? null : `${aboutTime(seconds * (one.seconds - than.seconds))}, ${aboutGrams(grams * (one.grams - than.grams)).replace('≈ ', '')}`;
}
/** What one choice takes more than another in time and filament, both worked out here: "≈ 5 min, 3 g more". Null while that is not known. */
export function moreNote(one: PrintCost | undefined, than: PrintCost | undefined): string | null {
  if (!one || !than || 'problem' in one || 'problem' in than) return null;
  const s = one.seconds - than.seconds, g = one.grams - than.grams, list = [...(s >= 150 ? [aboutTime(s)] : []), ...(g >= 0.5 ? [aboutGrams(g)] : [])];
  return list.length ? `≈ ${list.map((t) => t.replace('≈ ', '')).join(', ')} more` : 'hardly any more';
}
/** What `changeNote` says where nothing differs that is worth a word. */
export const SAME = 'about the same';
/** What one choice takes more or less than another: "≈ 30 min more, 2 g less". The two stand beside it, so it is the difference of the figures as `costNote` shows them. */
export function changeNote(one: PrintCost | undefined, than: PrintCost | undefined): string | null {
  if (!one || !than || 'problem' in one || 'problem' in than) return null;
  const minutes = (c: typeof one): number => (c.about ? aboutMinutes(c.seconds) : Math.max(1, Math.round(c.seconds / 60))), weightOf = (c: typeof one): number => (c.about ? roundGrams(c.grams) : Number.parseFloat(gramWords(c.grams)));
  const s = minutes(one) - minutes(than), g = Number((weightOf(one) - weightOf(than)).toFixed(1)), time = s ? timeWords(60 * Math.abs(s)) : null, weight = g ? `${Math.abs(g)} g` : null, way = (v: number): string => (v > 0 ? 'more' : 'less');
  if (!time && !weight) return SAME;
  return `${one.about || than.about ? '≈ ' : ''}${time && weight ? (s > 0 === g > 0 ? `${time} and ${weight} ${way(s)}` : `${time} ${way(s)}, ${weight} ${way(g)}`) : `${time ?? weight} ${way(time ? s : g)}`}`;
}
/** On a card: "≈ 3 h 40 min, 210 g". */
export const costNote = (c: PrintCost | undefined): string | undefined => (c && !('problem' in c) ? `${costTime(c)}, ${costGrams(c).replace('≈ ', '')}` : undefined);
/** Said under the profiles where Speed is hardly worth it. */
export const littleSaved = (speed: PrintCost | undefined, balanced: PrintCost | undefined): string | null => (speed && balanced && !('problem' in speed) && !('problem' in balanced) && speed.seconds > balanced.seconds * (1 - littleSavedShare) ? 'Speed saves hardly any time here.' : null);

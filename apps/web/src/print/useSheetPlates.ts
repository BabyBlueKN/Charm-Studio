/** The plates of the list of parts from several files, worked out beside the page after every change. */
import { useEffect, useMemo, useState } from 'react';
import { colourByCode, filamentById, printerById, slotFor, type BambuCatalog } from '@charm-studio/catalog';
import { tinyFileDefaults } from '@charm-studio/defaults';
import type { StrategyKind } from '@charm-studio/document';
import { sheetCostInWorker, sheetLookInWorker } from '../export/client';
import type { ArrangeBy, FileOf, SheetStay } from '../export/sheetRuns';
import type { PrintCost } from '../export/shownPart';
import type { SheetItem, SheetJob, SheetLook } from '../export/worker';
import { useOwned } from '../printing/ownedFilaments';
import { planInks, spoolsToPrint, type InkPlan } from '../printing/spools';
import { plateOf, SPLIT_PROFILES, useSplitPrinter, useSplitWay, splitWayFor } from '../split/plates';
import { useCosts } from './costs';
import { joinShades, lowestFirst, NOT_JOINED, type Joined } from './fewest';
import { spotNow, type PlatesShown } from './plates';
import { hexesOf, itemKey, itemName, itemsOf, partNames, runNames, useSheet, waysFor, type Sheet } from './sheet';
import { platesOf } from './useSplitPlates';

/** Where each part is now, for keeping it there: its file, and its plate in that file. Not for one in several colours, which gets its place by itself. */
export function placesNow({ runs }: Pick<SheetLook, 'runs'>, items: readonly SheetItem[]): Record<string, SheetStay> {
  return Object.fromEntries(runs.flatMap(({ look, file, items: of }) => (!look.ok ? [] : look.parts.flatMap((p, i) => {
    const item = items[of[i]!];
    if (!item || p.filaments.length > 1) return [];
    return [[itemKey(item), { plate: p.plate, at: spotNow(p), ...(file && { file }) }]];
  }))));
}
interface Known { of: readonly unknown[]; items: readonly SheetItem[]; hexes: readonly string[]; seen: SheetLook }
/** One file, as it is named on the page. */
export interface SheetSide { name: string; printerId: string; cost: PrintCost; file: FileOf; /** Its first plate among all of them, and how many it has. */ first: number; count: number }
/** `ready`: `seen` is of the choices as they are now. */
export interface SheetPlates {
  plan: readonly InkPlan[]; to: ReturnType<typeof spoolsToPrint>; job: SheetJob | null; items: readonly SheetItem[]; seen: SheetLook | null; seenItems: readonly SheetItem[]; ready: boolean; shown: PlatesShown | null; problem: string | null; of: readonly unknown[]; printer: string | null; strategy: StrategyKind; /** The profile and the nozzle. */ way: ReturnType<typeof splitWayFor>; /** What all costs here are of. */ basis: readonly unknown[];
  /** Of each part that is seen, its place among all plates. */ plateAt: ReadonlyMap<number, number>;
  /** The files, one after the other. */ sides: readonly SheetSide[];
  drawnFor: DrawnFor;
  /** How everything prints after one press on "Fewest plates and filament changes" (its cost: `costs[FEWEST]`), and which shades go together then. */ better: Pick<Sheet, 'all' | 'hows' | 'chosen'> | null; joined: Joined;
  /** What is asked of the worker for each way, with only what is held in its place. */ asked: SheetJob | null;
  /** The ways to arrange that make sense for these parts, and what each takes. */ ways: readonly ArrangeBy[]; costs: Readonly<Record<string, PrintCost>>;
}
/** What the printer, its nozzle and the page call things, for drawing a layout. `two`: a second printer helps. */
export interface DrawnFor { catalog: BambuCatalog | null; printer: string | null; nozzleMm: number | undefined; two: boolean; hexes: readonly string[]; /** What each part is called, in the order of the job. */ names: readonly string[] }
/** The plates of a layout, one file after the other. */
export function drawnOf(seen: SheetLook, { catalog, printer, nozzleMm, two, hexes, names: called }: DrawnFor): Pick<SheetPlates, 'shown' | 'plateAt' | 'sides'> {
  if (seen.runs.some((r) => !r.look.ok)) return { shown: null, plateAt: NO_PLATES, sides: NO_SIDES };
  const names = runNames(seen.runs, { printerId: printer ?? '', nozzleMm }, (p) => shortPrinter(catalog, p), two), at = new Map<number, number>(), sides: SheetSide[] = [];
  let first = 0;
  const all = seen.runs.flatMap((r, k): PlatesShown[] => {
    if (!r.look.ok) return [];
    const { widthMm, depthMm } = plateOf(catalog, r.printerId), name = names[k]!, made = platesOf(r.look, { keys: called.map((_, i) => String(i)), hexes, places: {}, widthMm, depthMm, only: r.items }), plates = made.plates.map((p, i) => { const t = r.each?.[i]; return { ...p, parts: p.parts.map((q) => ({ ...q, name: called[Number(q.id)] ?? q.name })), ...(t && { takes: { ...t, about: true } }) }; });
    r.look.parts.forEach((p, i) => at.set(r.items[i]!, first + p.plate));
    sides.push({ name, printerId: r.printerId, cost: r.cost, file: r.file, first, count: r.look.plates.length });
    first += r.look.plates.length;
    return [name ? { ...made, plates: plates.map((p) => ({ ...p, key: `${k} ${p.key}`, file: k, name: `${name}, ${p.name.toLowerCase()}`, size: { widthMm, depthMm, ...(made.headMm && { headMm: made.headMm }), ...(made.room && { room: made.room }) } })) } : { ...made, plates }];
  });
  return { shown: { ...all[0]!, plates: all.flatMap((p) => p.plates) }, plateAt: at, sides };
}
/** Another profile, among the ways and what they take. */
const PROFILE = 'profile ';
export const profileWay = (s: StrategyKind): string => `${PROFILE}${s}`;
/** The one press, among the ways and what they take. */
export const FEWEST = 'fewest';
const NO_SIDES: readonly SheetSide[] = [], NO_PLATES: ReadonlyMap<number, number> = new Map();
/** `held`: the parts that stay where they are whatever way is taken. */
export function useSheetPlates(catalog: BambuCatalog | null, held: ReadonlySet<string>): SheetPlates {
  const sheet: Sheet = useSheet(), { files, choices, hows, all, stays, chosen, support, other, sent } = sheet, owned = useOwned((o) => o.list), printer = useSplitPrinter((p) => p.id), picked = useSplitWay(), [known, setKnown] = useState<Known | null>(null), [failed, setFailed] = useState<{ of: readonly unknown[]; text: string } | null>(null);
  const items = useMemo(() => itemsOf({ files, choices, stays }), [files, choices, stays]), hexes = useMemo(() => hexesOf({ files, choices }), [files, choices]);
  const plan = useMemo(() => (catalog ? planInks(hexes, owned, catalog, null, chosen) : []), [catalog, hexes, owned, chosen]), to = useMemo(() => spoolsToPrint(plan), [plan]), way = useMemo(() => splitWayFor(catalog, printer, picked), [catalog, printer, picked]);
  /** The second printer, and where small parts get a finer nozzle: on that one, or on the first. */
  const second = useMemo(() => (catalog && printer && other && other !== printer ? { printerId: other, ...splitWayFor(catalog, other, picked) } : null), [catalog, printer, other, picked]);
  const fine = useMemo(() => { if (!catalog || !printer) return null; const at = second ?? { printerId: printer, ...way }; return at.nozzleMm > tinyFileDefaults.nozzleMm && printerById(catalog, at.printerId)?.presets.some((p) => p.nozzleMm === tinyFileDefaults.nozzleMm) ? { ...at, nozzleMm: tinyFileDefaults.nozzleMm } : null; }, [catalog, printer, second, way]);
  const ways = useMemo(() => waysFor({ files, choices }, !!fine), [files, choices, fine]), arrange = ways.includes(sheet.arrange) ? sheet.arrange : 'plates';
  /** All but the way to arrange them. */
  const { base, better, joined } = useMemo(() => {
    if (!catalog || !printer || !items.length || to.to.some((f) => !f)) return { base: null, better: null, joined: NOT_JOINED };
    const by = Object.fromEntries(items.flatMap((i, k) => (sent[i.id] === undefined ? [] : [[k, sent[i.id]!]])));
    const jobOf = ({ spools, to: of }: ReturnType<typeof spoolsToPrint>, how: Pick<Sheet, 'all' | 'hows'>): SheetJob => {
      const filaments = spools.map((s) => { const product = filamentById(catalog, s.productId)!; return slotFor(product, (s.code && colourByCode(product, s.code)) || product.colours.find((c) => c.name === s.colour) || null); });
      return { title: 'Several files', catalog, printerId: printer, filaments, items, filamentOf: Object.fromEntries(hexes.map((h, i) => [h, of[i]!])), byColour: true, mainNozzle: true, arrange: 'plates', ...way, ...(!support && { bare: true }), ...(Object.keys(how.hows).length > 0 && { hows: how.hows }), ...(Object.keys(how.all).length > 0 && { own: how.all }), ...(second && { other: second, sent: by }), ...(fine && { fine }) };
    };
    // What one press on "Fewest plates and filament changes" would make of it.
    const join = joinShades({ files, choices }, plan, to), then = { ...lowestFirst({ all, hows }), chosen: { ...chosen, ...join.chosen } };
    return { base: jobOf(to, { all, hows }), joined: join, better: { ...then, job: jobOf(spoolsToPrint(planInks(hexes, owned, catalog, null, then.chosen)), then) } };
  }, [catalog, printer, items, hexes, plan, to, way, support, hows, all, second, fine, sent, files, choices, chosen, owned]);
  const job = useMemo(() => base && { ...base, arrange }, [base, arrange]), of = useMemo(() => [job], [job]), ready = !!job && known?.of === of;
  useEffect(() => {
    if (!job) return;
    let gone = false;
    // Several changes in a row are one.
    const soon = setTimeout(() => {
      sheetLookInWorker(job).then((seen) => { if (!gone) { setKnown({ of, items: job.items, hexes: job.filaments.map((f) => f.hex), seen }); setFailed(null); } }, (e: unknown) => { if (!gone) setFailed({ of, text: e instanceof Error ? e.message : String(e) }); });
    }, 250);
    return () => { gone = true; clearTimeout(soon); };
  }, [job, of]);
  const seen = items.length ? known?.seen ?? null : null;
  const named = useMemo(() => partNames(files), [files]), drawnFor = useMemo((): DrawnFor => ({ catalog, printer, nozzleMm: way.nozzleMm, two: !!second, hexes: known?.hexes ?? [], names: (known?.items ?? []).map((i) => itemName(named, i)) }), [catalog, printer, way.nozzleMm, second, known, named]);
  const { shown, plateAt, sides } = useMemo(() => (seen ? drawnOf(seen, drawnFor) : { shown: null, plateAt: NO_PLATES, sides: NO_SIDES }), [seen, drawnFor]);
  // What each way would take, with only what is held in its place.
  const [asked, fewest] = useMemo(() => [base, better?.job ?? null].map((j) => (j ? { ...j, items: j.items.map(({ stay, ...i }) => (stay && held.has(itemKey(i)) ? { ...i, stay } : i)) } : null)) as [SheetJob | null, SheetJob | null], [base, better, held]), basis = useMemo(() => [catalog, asked && JSON.stringify({ ...asked, catalog: null }), JSON.stringify(files.map((f) => f.parts.map((p) => [p.id, p.sizeMm, p.flat, p.away, p.support?.times]))), JSON.stringify(joined.chosen)], [catalog, asked, files, joined]);
  const costs = useCosts({ basis, ways: [...(items.length > 1 ? [FEWEST, ...ways] : []), ...(items.length ? SPLIT_PROFILES.filter((s) => s !== way.strategy).map(profileWay) : [])], now: arrange, of: null, cost: (w) => sheetCostInWorker(w === FEWEST ? fewest! : w.startsWith(PROFILE) ? { ...asked!, arrange, strategy: w.slice(PROFILE.length) as StrategyKind } : { ...asked!, arrange: w as ArrangeBy }), ready: ready && !!asked });
  const wrong = seen?.runs.flatMap((r) => (r.look.ok ? [] : r.look.issues)).find((i) => i.severity === 'error')?.message ?? (seen?.runs.some((r) => !r.look.ok) ? 'The plates could not be laid out.' : null);
  return { plan, to, job, items, seen, seenItems: known?.items ?? [], ready, shown, problem: failed?.of === of ? failed.text : ready ? wrong : null, of, printer, strategy: way.strategy, way, basis, plateAt, sides, asked, ways, costs, drawnFor, better, joined };
}
export const shortPrinter = (catalog: BambuCatalog | null, id: string): string => ((catalog && printerById(catalog, id)?.name) ?? 'Printer').replace(/^Bambu Lab /, '');

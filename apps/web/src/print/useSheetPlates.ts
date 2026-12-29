/** The plates of the list of parts from several files, worked out beside the page after every change. */
import { useEffect, useMemo, useState } from 'react';
import { colourByCode, filamentById, printerById, slotFor, type BambuCatalog } from '@charm-studio/catalog';
import { tinyFileDefaults } from '@charm-studio/defaults';
import type { StrategyKind } from '@charm-studio/document';
import type { Clash } from '@charm-studio/bambu3mf';
import { sheetCostInWorker, sheetLookInWorker } from '../export/client';
import type { ArrangeBy, FileOf, SheetStay } from '../export/sheetRuns';
import type { PrintCost } from '../export/shownPart';
import type { SheetItem, SheetJob, SheetLook } from '../export/worker';
import { useOwned } from '../printing/ownedFilaments';
import { planInks, spoolsToPrint, type InkPlan } from '../printing/spools';
import { plateOf, useSplitPrinter, useSplitWay, splitWayFor } from '../split/plates';
import { useCosts } from './costs';
import type { PlatesShown } from './plates';
import { hexesOf, itemKey, itemsOf, runNames, useSheet, waysFor, type Sheet } from './sheet';
import { platesOf } from './useSplitPlates';

/** Where each part is now, for keeping it there: its file, and its plate in that file. Not for one in several colours, which gets its place by itself. */
export function placesNow({ runs }: Pick<SheetLook, 'runs'>, items: readonly SheetItem[]): Record<string, SheetStay> {
  return Object.fromEntries(runs.flatMap(({ look, file, items: of }) => (!look.ok ? [] : look.parts.flatMap((p, i) => {
    const item = items[of[i]!];
    if (!item || p.filaments.length > 1) return [];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < p.shape.positions.length; k += 3) { const x = p.shape.positions[k]!, y = p.shape.positions[k + 1]!; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return [[itemKey(item), { plate: p.plate, at: { x: (x0 + x1) / 2 + p.by[0], y: (y0 + y1) / 2 + p.by[1], spin: p.spin ?? 0 }, ...(file && { file }) }]];
  }))));
}
/** What is wrong, in words. `nameOf`: of a part by its place among those on the plates. */
export const clashWords = ({ parts: [a, b], why }: Clash, nameOf: (i: number) => string): string =>
  why === 'room' ? `${nameOf(a)} has no room on that plate. It got another one.` : why === 'load' ? 'A plate has more filaments than can be loaded at once. Move a part to another plate.' : why === 'tall' ? `${nameOf(a)} and ${nameOf(b)} are both tall: the printer would hit one while it prints the other. Move one to another plate.` : `${nameOf(a)} and ${nameOf(b)} are too close to each other. Move one of them.`;

interface Known { of: readonly unknown[]; items: readonly SheetItem[]; hexes: readonly string[]; seen: SheetLook }
/** One file, as it is named on the page. */
export interface SheetSide { name: string; printerId: string; cost: PrintCost; file: FileOf; /** Its first plate among all of them, and how many it has. */ first: number; count: number }
/** `ready`: `seen` is of the choices as they are now. */
export interface SheetPlates {
  plan: readonly InkPlan[]; to: ReturnType<typeof spoolsToPrint>; job: SheetJob | null; items: readonly SheetItem[]; seen: SheetLook | null; seenItems: readonly SheetItem[]; ready: boolean; shown: PlatesShown | null; problem: string | null; of: readonly unknown[]; printer: string | null; strategy: StrategyKind;
  /** Of each part that is seen, its place among all plates. */ plateAt: ReadonlyMap<number, number>;
  /** The files, one after the other. */ sides: readonly SheetSide[];
  drawnFor: DrawnFor;
  /** What is asked of the worker for each way, with only what is held in its place. */ asked: SheetJob | null;
  /** The ways to arrange that make sense for these parts, and what each takes. */ ways: readonly ArrangeBy[]; costs: Readonly<Record<string, PrintCost>>;
}
/** What the printer, its nozzle and the page call things, for drawing a layout. `two`: a second printer helps. */
export interface DrawnFor { catalog: BambuCatalog | null; printer: string | null; nozzleMm: number | undefined; two: boolean; hexes: readonly string[]; count: number }
/** The plates of a layout, one file after the other. */
export function drawnOf(seen: SheetLook, { catalog, printer, nozzleMm, two, hexes, count }: DrawnFor): Pick<SheetPlates, 'shown' | 'plateAt' | 'sides'> {
  if (seen.runs.some((r) => !r.look.ok)) return { shown: null, plateAt: NO_PLATES, sides: NO_SIDES };
  const names = runNames(seen.runs, { printerId: printer ?? '', nozzleMm }, (p) => shortPrinter(catalog, p), two), at = new Map<number, number>(), sides: SheetSide[] = [];
  let first = 0;
  const all = seen.runs.flatMap((r, k): PlatesShown[] => {
    if (!r.look.ok) return [];
    const { widthMm, depthMm } = plateOf(catalog, r.printerId), name = names[k]!, made = platesOf(r.look, { keys: Array.from({ length: count }, (_, i) => String(i)), hexes, places: {}, widthMm, depthMm, only: r.items }), plates = made.plates.map((p, i) => { const t = r.each?.[i]; return t ? { ...p, takes: { ...t, about: true } } : p; });
    r.look.parts.forEach((p, i) => at.set(r.items[i]!, first + p.plate));
    sides.push({ name, printerId: r.printerId, cost: r.cost, file: r.file, first, count: r.look.plates.length });
    first += r.look.plates.length;
    return [name ? { ...made, plates: plates.map((p) => ({ ...p, key: `${k} ${p.key}`, file: k, name: `${name}, ${p.name.toLowerCase()}`, size: { widthMm, depthMm, ...(made.headMm && { headMm: made.headMm }) } })) } : { ...made, plates }];
  });
  return { shown: { ...all[0]!, plates: all.flatMap((p) => p.plates) }, plateAt: at, sides };
}
const NO_SIDES: readonly SheetSide[] = [], NO_PLATES: ReadonlyMap<number, number> = new Map();
/** `held`: the parts that stay where they are whatever way is taken. */
export function useSheetPlates(catalog: BambuCatalog | null, held: ReadonlySet<string>): SheetPlates {
  const sheet: Sheet = useSheet(), { files, choices, hows, stays, chosen, support, other, sent } = sheet, owned = useOwned((o) => o.list), printer = useSplitPrinter((p) => p.id), picked = useSplitWay(), [known, setKnown] = useState<Known | null>(null), [failed, setFailed] = useState<{ of: readonly unknown[]; text: string } | null>(null);
  const items = useMemo(() => itemsOf({ files, choices, stays }), [files, choices, stays]), hexes = useMemo(() => hexesOf({ files, choices }), [files, choices]);
  const plan = useMemo(() => (catalog ? planInks(hexes, owned, catalog, null, chosen) : []), [catalog, hexes, owned, chosen]), to = useMemo(() => spoolsToPrint(plan), [plan]), way = useMemo(() => splitWayFor(catalog, printer, picked), [catalog, printer, picked]);
  /** The second printer, and where small parts get a finer nozzle: on that one, or on the first. */
  const second = useMemo(() => (catalog && printer && other && other !== printer ? { printerId: other, ...splitWayFor(catalog, other, picked) } : null), [catalog, printer, other, picked]);
  const fine = useMemo(() => { if (!catalog || !printer) return null; const at = second ?? { printerId: printer, ...way }; return at.nozzleMm > tinyFileDefaults.nozzleMm && printerById(catalog, at.printerId)?.presets.some((p) => p.nozzleMm === tinyFileDefaults.nozzleMm) ? { ...at, nozzleMm: tinyFileDefaults.nozzleMm } : null; }, [catalog, printer, second, way]);
  const ways = useMemo(() => waysFor({ files, choices }, !!fine), [files, choices, fine]), arrange = ways.includes(sheet.arrange) ? sheet.arrange : 'plates';
  /** All but the way to arrange them. */
  const base = useMemo((): SheetJob | null => {
    if (!catalog || !printer || !items.length || to.to.some((f) => !f)) return null;
    const filaments = to.spools.map((s) => { const product = filamentById(catalog, s.productId)!; return slotFor(product, (s.code && colourByCode(product, s.code)) || product.colours.find((c) => c.name === s.colour) || null); });
    const by = Object.fromEntries(items.flatMap((i, k) => (sent[i.id] === undefined ? [] : [[k, sent[i.id]!]])));
    return { title: 'Several files', catalog, printerId: printer, filaments, items, filamentOf: Object.fromEntries(hexes.map((h, i) => [h, to.to[i]!])), byColour: true, contactOnly: true, arrange: 'plates', ...way, ...(!support && { bare: true }), ...(Object.keys(hows).length > 0 && { hows }), ...(second && { other: second, sent: by }), ...(fine && { fine }) };
  }, [catalog, printer, items, hexes, to, way, support, hows, second, fine, sent]);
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
  const drawnFor = useMemo((): DrawnFor => ({ catalog, printer, nozzleMm: way.nozzleMm, two: !!second, hexes: known?.hexes ?? [], count: known?.items.length ?? 0 }), [catalog, printer, way.nozzleMm, second, known]);
  const { shown, plateAt, sides } = useMemo(() => (seen ? drawnOf(seen, drawnFor) : { shown: null, plateAt: NO_PLATES, sides: NO_SIDES }), [seen, drawnFor]);
  // What each way would take, with only what is held in its place.
  const asked = useMemo(() => (base ? { ...base, items: base.items.map(({ stay, ...i }) => (stay && held.has(itemKey(i)) ? { ...i, stay } : i)) } : null), [base, held]), basis = useMemo(() => [catalog, asked && JSON.stringify({ ...asked, catalog: null }), JSON.stringify(files.map((f) => f.parts.map((p) => [p.id, p.sizeMm, p.flat, p.away, p.support?.times])))], [catalog, asked, files]);
  const costs = useCosts({ basis, ways: items.length > 1 ? ways : [], now: arrange, of: null, cost: (w) => sheetCostInWorker({ ...asked!, arrange: w as ArrangeBy }), ready: ready && !!asked });
  const wrong = seen?.runs.flatMap((r) => (r.look.ok ? [] : r.look.issues)).find((i) => i.severity === 'error')?.message ?? (seen?.runs.some((r) => !r.look.ok) ? 'The plates could not be laid out.' : null);
  return { plan, to, job, items, seen, seenItems: known?.items ?? [], ready, shown, problem: failed?.of === of ? failed.text : ready ? wrong : null, of, printer, strategy: way.strategy, plateAt, sides, asked, ways, costs, drawnFor };
}
export const shortPrinter = (catalog: BambuCatalog | null, id: string): string => ((catalog && printerById(catalog, id)?.name) ?? 'Printer').replace(/^Bambu Lab /, '');

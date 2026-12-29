/** The plates of the list of parts from several files, worked out beside the page after every change. */
import { useEffect, useMemo, useState } from 'react';
import { colourByCode, filamentById, slotFor, type BambuCatalog } from '@charm-studio/catalog';
import type { StrategyKind } from '@charm-studio/document';
import type { Clash, Stay } from '@charm-studio/bambu3mf';
import { sheetLookInWorker } from '../export/client';
import type { SheetItem, SheetJob, SheetLook } from '../export/worker';
import { useOwned } from '../printing/ownedFilaments';
import { planInks, spoolsToPrint, type InkPlan } from '../printing/spools';
import { plateOf, useSplitPrinter, useSplitWay, splitWayFor } from '../split/plates';
import type { PlatesShown } from './plates';
import { hexesOf, itemKey, itemsOf, useSheet, type Sheet } from './sheet';
import { platesOf } from './useSplitPlates';

/** Where each part is now, for keeping it there. Not for one in several colours, which gets its place by itself. */
export function placesNow({ look }: SheetLook, items: readonly SheetItem[]): Record<string, Stay> {
  if (!look.ok) return {};
  return Object.fromEntries(look.parts.flatMap((p, i) => {
    const item = items[i];
    if (!item || p.filaments.length > 1) return [];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < p.shape.positions.length; k += 3) { const x = p.shape.positions[k]!, y = p.shape.positions[k + 1]!; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return [[itemKey(item), { plate: p.plate, at: { x: (x0 + x1) / 2 + p.by[0], y: (y0 + y1) / 2 + p.by[1], spin: p.spin ?? 0 } }]];
  }));
}
/** What is wrong, in words. `nameOf`: of a part by its place among those on the plates. */
export const clashWords = ({ parts: [a, b], why }: Clash, nameOf: (i: number) => string): string =>
  why === 'room' ? `${nameOf(a)} has no room on that plate. It got another one.` : why === 'load' ? 'A plate has more filaments than can be loaded at once. Move a part to another plate.' : why === 'tall' ? `${nameOf(a)} and ${nameOf(b)} are both tall: the printer would hit one while it prints the other. Move one to another plate.` : `${nameOf(a)} and ${nameOf(b)} are too close to each other. Move one of them.`;

interface Known { of: readonly unknown[]; items: readonly SheetItem[]; hexes: readonly string[]; seen: SheetLook }
/** `ready`: `seen` is of the choices as they are now. */
export interface SheetPlates { plan: readonly InkPlan[]; to: ReturnType<typeof spoolsToPrint>; job: SheetJob | null; items: readonly SheetItem[]; seen: SheetLook | null; seenItems: readonly SheetItem[]; ready: boolean; shown: PlatesShown | null; problem: string | null; of: readonly unknown[]; printer: string | null; strategy: StrategyKind }
export function useSheetPlates(catalog: BambuCatalog | null): SheetPlates {
  const sheet: Sheet = useSheet(), { files, choices, stays, chosen, support } = sheet, owned = useOwned((o) => o.list), printer = useSplitPrinter((p) => p.id), picked = useSplitWay(), [known, setKnown] = useState<Known | null>(null), [failed, setFailed] = useState<{ of: readonly unknown[]; text: string } | null>(null);
  const items = useMemo(() => itemsOf({ files, choices, stays }), [files, choices, stays]), hexes = useMemo(() => hexesOf({ files, choices }), [files, choices]);
  const plan = useMemo(() => (catalog ? planInks(hexes, owned, catalog, null, chosen) : []), [catalog, hexes, owned, chosen]), to = useMemo(() => spoolsToPrint(plan), [plan]), way = useMemo(() => splitWayFor(catalog, printer, picked), [catalog, printer, picked]);
  const job = useMemo((): SheetJob | null => {
    if (!catalog || !printer || !items.length || to.to.some((f) => !f)) return null;
    const filaments = to.spools.map((s) => { const product = filamentById(catalog, s.productId)!; return slotFor(product, (s.code && colourByCode(product, s.code)) || product.colours.find((c) => c.name === s.colour) || null); });
    return { title: 'Several files', catalog, printerId: printer, filaments, items, filamentOf: Object.fromEntries(hexes.map((h, i) => [h, to.to[i]!])), byColour: true, contactOnly: true, ...way, ...(!support && { bare: true }) };
  }, [catalog, printer, items, hexes, to, way, support]);
  const of = useMemo(() => [job], [job]), ready = !!job && known?.of === of;
  useEffect(() => {
    if (!job) return;
    let gone = false;
    // Several changes in a row are one.
    const soon = setTimeout(() => {
      sheetLookInWorker(job).then((seen) => { if (!gone) { setKnown({ of, items: job.items, hexes: job.filaments.map((f) => f.hex), seen }); setFailed(null); } }, (e: unknown) => { if (!gone) setFailed({ of, text: e instanceof Error ? e.message : String(e) }); });
    }, 250);
    return () => { gone = true; clearTimeout(soon); };
  }, [job, of]);
  const seen = items.length ? known?.seen ?? null : null, plate = plateOf(catalog, printer), look = seen?.look;
  const shown = useMemo(() => (look?.ok && known ? platesOf(look, { keys: known.items.map((_, i) => String(i)), hexes: known.hexes, places: {}, widthMm: plate.widthMm, depthMm: plate.depthMm }) : null), [look, known, plate.widthMm, plate.depthMm]);
  return { plan, to, job, items, seen, seenItems: known?.items ?? [], ready, shown, problem: failed?.of === of ? failed.text : ready && look && !look.ok ? look.issues.find((i) => i.severity === 'error')?.message ?? 'The plates could not be laid out.' : null, of, printer, strategy: way.strategy };
}

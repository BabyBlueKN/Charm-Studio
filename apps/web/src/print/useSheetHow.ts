/** How each part of a list from several files prints (W-83 c), for `HowParts`: the same choices as for a split model, kept in the list itself. */
import { useMemo } from 'react';
import { planFigure } from '@charm-studio/bambu3mf';
import type { BambuCatalog } from '@charm-studio/catalog';
import { shapeLayerEnds } from '@charm-studio/defaults';
import { HOW_KEYS, withoutKeys, type OwnChanges } from '@charm-studio/printopt';
import { sheetCostInWorker } from '../export/client';
import { turnKey } from '../export/sheetRuns';
import type { SheetPartSaid } from '../export/sheetParts';
import type { PrintCost } from '../export/shownPart';
import { layerTimes, useCosts } from './costs';
import { howChanged, useHow } from './HowParts';
import type { Over } from './laidNow';
import { useBase, valueOf, withThin, type SettingsHost } from './SettingRows';
import { changeOwns, ownsOf, setOwns, useSheet, withOwns } from './sheet';
import type { SheetPlates } from './useSheetPlates';

export function useSheetHow({ catalog, plates: p, parts, open, onOpen, disabled }: { catalog: BambuCatalog | null; plates: SheetPlates; /** Those that print. */ parts: readonly SheetPartSaid[]; open: string | null; onOpen: (id: string | null) => void; disabled: boolean }) {
  const all = useSheet((s) => s.all), hows = useSheet((s) => s.hows), own = useMemo((): OwnChanges => ownsOf({ all, hows }), [all, hows]), { printer, way, job, asked, seen, seenItems, ready } = p;
  const known = useBase(useMemo(() => (catalog && printer ? planFigure(catalog, printer, way) : null), [catalog, printer, way]));
  const h: SettingsHost = { ...known, base: withThin(known.base, p.shown?.plates.flatMap((q) => q.parts) ?? [], (id) => seenItems[Number(id)]?.id), own, wanted: own, disabled, change: changeOwns, setAll: setOwns }, there = parts.some((q) => q.id === open), part = there ? open : null;
  const how = useHow({ h, choice: [open, onOpen], single: parts.length === 1 ? parts[0]!.id : null, apart: false, shown: p.shown, keyOf: (id) => seenItems[Number(id)]?.id,
    orderKey: (id, plate) => {
      const item = seenItems[Number(id)], run = seen?.runs[plate.file ?? 0];
      return item && run && turnKey(item, run.file, plate.plate - 1);
    } });
  // Before and after, and what variable layers would take: after everything else, from the same worker.
  const layersNow = valueOf(h, 'follow_layers', part), follows = layersNow === '1', fine = Number(valueOf(h, 'follow_fine', part) ?? shapeLayerEnds.usual), silent = layersNow === '2' || (follows && fine === 100), places = silent ? [] : [...new Set([...(follows ? [] : [fine]), 100])], layersId = (place: number): string => `how ${place}:${part ?? ''}`, changed = howChanged(own);
  const cost = (id: string): Promise<PrintCost | null> => {
    const [, what] = /^how (.*)$/.exec(id)!;
    if (what === '+') return sheetCostInWorker(job!);
    if (what === '-') return sheetCostInWorker(withOwns(job!, (v) => withoutKeys(v, HOW_KEYS)));
    const at = what!.indexOf(':'), on = what!.slice(at + 1) || null;
    return sheetCostInWorker(withOwns(job!, (v, id) => (id === on ? { ...v, follow_layers: '1', follow_fine: what!.slice(0, at) } : v)));
  };
  const costs = useCosts({ basis: p.basis, ways: ['how +', ...(changed ? ['how -'] : []), ...places.map(layersId)], now: 'how +', of: null, cost, ready: ready && !!asked && !!job && p.ways.every((w) => p.costs[w] || parts.length < 2) });
  const layers = silent ? null : layerTimes(costs['how +'], Object.fromEntries(places.map((v) => [v, costs[layersId(v)]])), fine, follows);
  const looks = useMemo(() => (seen?.runs ?? []).flatMap(({ look, items }) => (look.ok ? [{ look, idOf: (i: number): string | undefined => seenItems[items[i]!]?.id }] : [])), [seen, seenItems]);
  return {
    h, how, part, layers, before: costs['how -'], after: costs['how +'],
    /** Parts that keep even layers all the same. */ even: [...new Set(looks.flatMap(({ look, idOf }) => (look.even ?? []).flatMap((i) => idOf(i) ?? [])))],
    /** Places of denser filling that reach over the top of their part. */ over: [...new Map(looks.flatMap(({ look, idOf }) => (look.over ?? []).flatMap(({ part: i, ...o }): [string, Over][] => { const key = idOf(i); return key === undefined ? [] : [[key, { key, ...o }]]; }))).values()],
  };
}

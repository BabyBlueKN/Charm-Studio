/** The sizes of the parts of a plan, and the box with its measures round the part that is pointed at, chosen or gone over. */
import { useEffect, useRef, type RefObject } from 'react';
import { create } from 'zustand';
import type { PartsView } from '@charm-studio/render';
import { usePrinting } from '../printing/printing';
import { useLengths } from '../state/units';
import { askModel, finishedBox, plannedParts, useModel } from './model';
import { sizeOf, type Box } from './partSize';
import { plateOf, useSplitPrinter, type PlateSize } from './plates';

/** By the `id` of each part of the plan. `at`: the one pointed at in the list. */
export const usePlanSizes = create<{ boxes: Record<string, Box | null>; at: string | null }>(() => ({ boxes: {}, at: null }));

/** The plate of the printer that is chosen. */
export function usePlate(): PlateSize {
  return plateOf(usePrinting((s) => s.catalog), useSplitPrinter((s) => s.id));
}
export function useSizesView(view: RefObject<PartsView | null>, /** Another tool draws on the model. */ busy: boolean): void {
  const L = useLengths(), plan = useModel((s) => s.plan), part = plan?.part, items = plan?.items, selected = useModel((s) => s.selected), now = useModel((s) => s.now), joined = useModel((s) => s.joined), { boxes, at } = usePlanSizes();
  // A new name is no new size.
  const last = useRef<{ part: string; asked: string[] } | null>(null);
  useEffect(() => {
    if (!part || !items) { last.current = null; usePlanSizes.setState({ boxes: {}, at: null }); return; }
    const ask = plannedParts(items), asked = items.map((i, k) => `${i.id} ${ask[k]!.on} ${ask[k]!.object}`), was = last.current;
    if (was?.part === part && was.asked.length === asked.length && was.asked.every((v, k) => v === asked[k])) return;
    const mine = (last.current = { part, asked });
    askModel((a) => a.planSizes(part, ask)).then((list) => { if (last.current === mine) usePlanSizes.setState({ boxes: Object.fromEntries(items.map((i, k) => [i.id, list[k] ?? null])) }); }, () => undefined);
  }, [part, items]);
  const chosen = now.parts.length > 1 ? now.parts.find((p) => p.key === selected) ?? null : null;
  const its = plan ? boxes[plan.walk ?? at ?? ''] ?? null : chosen && finishedBox(joined?.now === now ? joined : null, chosen), on = plan ? part! : selected;
  useEffect(() => {
    if (busy || !its || !on) return;
    const { min, max } = its, [w, d, h] = sizeOf(its).map((v) => `${L.fixed(v, 1)} ${L.unit}`), v = view.current;
    v?.setSizes(on, { min: [...min], max: [...max], labels: [w!, d!, h!] });
    return () => v?.setSizes(null, null);
  }, [its, on, busy, L, view]);
}

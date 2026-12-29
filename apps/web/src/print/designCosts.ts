/** What a design takes in each print order and profile, before one chooses, and what it takes of each filament as it is now (W-65, W-71). */
import type { PieceShape } from '@charm-studio/bambu3mf';
import { fileInUse } from '@charm-studio/printopt';
import type { BambuCatalog } from '@charm-studio/catalog';
import type { StrategyKind } from '@charm-studio/document';
import type { PrintCost } from '../export/shownPart';
import { offersOrder, usePrintOrder } from '../printing/printOrder';
import { designSubject, useOwnOf } from '../printing/ownPrint';
import { costNow, orderCost, requiresGeometryOnly, usePrinting } from '../printing/printing';
import { usePieceShape, type Order } from '../split/plates';
import { useApp } from '../state/app';
import { DESIGN_QUALITIES } from './designChoices';
import { useCosts } from './costs';
import { isTurns, turnsFrom, turnsId, type OrderId } from './PrintOrders';
import { SHAPE_WORDS } from './pieceShapes';

export const ORDERS: readonly OrderId[] = ['layers', 'normal', 'plates'];
/** As it is: for designs without another order or profile to choose. */
const AS_IS = 'now';
/** "normal balanced": an order of the parts and a profile. */
export const costId = (order: Order, strategy: StrategyKind, shape: PieceShape): string => `${turnsId(order, shape)} ${strategy}`;
/** The same, to compare the shapes of the purge piece with each other. */
export const shapeId = (order: Order, strategy: StrategyKind, shape: PieceShape): string => `${costId(order, strategy, shape)} shape`;
/** One after another with the purge piece that is chosen. */
export const rowOrder = (o: OrderId, order: Order): Order => (o === 'normal' && isTurns(order) ? order : o === 'plain' ? 'layers' : o);

/** `now`: what is chosen takes. `only`: nothing but that is worked out. */
export function useDesignCosts(catalog: BambuCatalog | null, ready: boolean, of: readonly unknown[] | null, only = false): { costs: Readonly<Record<string, PrintCost>>; now: PrintCost | undefined } {
  const project = useApp((s) => s.project), results = useApp((s) => s.results), order = usePrintOrder((s) => s.order), shape = usePieceShape((s) => s.shape), quality = usePrinting((s) => s.exportQuality), changes = useOwnOf(designSubject(project)), { strategy, custom } = project.printing.optimisation;
  // Cookie parts and opened files have no such choice.
  const asIs = requiresGeometryOnly(project) || !!fileInUse(project), at = offersOrder(project) ? order : 'layers', now = asIs ? AS_IS : costId(at, strategy, shape);
  const ways = asIs || only ? [now] : [...new Set([now, ...(offersOrder(project) ? ORDERS.map((o) => costId(rowOrder(o, order), strategy, shape)) : []), ...DESIGN_QUALITIES.map((q) => costId(at, q.id, shape)), ...(isTurns(at) && at !== 'bare' ? SHAPE_WORDS.map((w) => shapeId(at, strategy, w.id)) : [])])];
  // The same design with another profile has the same figures for the others.
  const { optimisation: _, ...printing } = project.printing, same = JSON.stringify([project.nodes, project.rootIds, printing, custom]);
  const costs = useCosts({ printer: project.printing.printer?.modelName, basis: [same, results, catalog, changes, asIs ? quality : null], ways, now, of, ready, cost: async (id) => {
    if (!catalog) return null;
    if (id === AS_IS) return costNow(project, results, catalog);
    const [o, s] = id.split(' ') as [string, StrategyKind], turn = turnsFrom(o);
    return orderCost(s === strategy ? project : { ...project, printing: { ...project.printing, optimisation: { ...project.printing.optimisation, strategy: s } } }, results, catalog, turn.order, turn.shape);
  } });
  return { costs, now: costs[now] };
}

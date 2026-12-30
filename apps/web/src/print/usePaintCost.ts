/** What the model takes of each filament as it is painted now, for the panel in the 3D Splitter: the same figure as on the Print page. */
import type { BambuCatalog } from '@charm-studio/catalog';
import { figureCostInWorker } from '../export/client';
import type { PrintCost } from '../export/shownPart';
import type { InkPlan } from '../printing/spools';
import { keepNow, paintedNow, splitJob, useInks } from '../split/inkChoice';
import { useModel } from '../split/model';
import { useOrder, usePieceShape, useSplitWay, useTowerUse } from '../split/plates';
import { usePrinterName } from './byPrints';
import { useCosts } from './costs';
import { isTurns, turnsId, wholeId } from './PrintOrders';
import { useSplitPlates, wayOf } from './useSplitPlates';

/** `ready` false: nothing is worked out, as that would keep the model busy. */
export function usePaintCost(catalog: BambuCatalog | null, plan: readonly InkPlan[] | null, ready: boolean): PrintCost | undefined {
  const plates = useSplitPlates(catalog, ready ? plan : null), many = useModel((s) => s.now.parts.length), busy = useModel((s) => !!s.busy), painted = paintedNow(useInks((i) => i.painted), many), order = useOrder((o) => o.order), shape = usePieceShape((o) => o.shape), { strategy } = useSplitWay();
  // The same names as on the Print page, so that it is worked out once.
  useTowerUse();
  const id = `${wholeId(!painted ? 'plain' : isTurns(order) ? turnsId(order, shape) : order, ready ? keepNow(catalog, plan) : null)} ${strategy}`;
  const costs = useCosts({ printer: usePrinterName(catalog), basis: [...plates.basis, plates.roll], ways: [id], now: id, of: null, ready: ready && !!plates.key && !busy, cost: async () => {
    const job = catalog && plan && splitJob(catalog, plan);
    return job && figureCostInWorker(wayOf(job, plates.key!, plates.held));
  } });
  return costs[id];
}

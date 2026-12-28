/** What the model takes of each filament as it is painted now, for the panel in the 3D Splitter: the same figure as on the Print page. */
import type { BambuCatalog } from '@charm-studio/catalog';
import { figureCostInWorker } from '../export/client';
import type { PrintCost } from '../export/shownPart';
import type { InkPlan } from '../printing/spools';
import { paintedNow, splitJob, useInks } from '../split/inkChoice';
import { orderOf, useModel } from '../split/model';
import { useOrder, usePieceShape, useSplitWay } from '../split/plates';
import { useCosts } from './costs';
import { isTurns, turnsId } from './PrintOrders';
import { useSplitPlates } from './useSplitPlates';

/** `ready` false: nothing is worked out, as that would keep the model busy. */
export function usePaintCost(catalog: BambuCatalog | null, plan: readonly InkPlan[] | null, ready: boolean): PrintCost | undefined {
  const plates = useSplitPlates(catalog, ready ? plan : null), many = useModel((s) => s.now.parts.length), busy = useModel((s) => !!s.busy), painted = paintedNow(useInks((i) => i.painted), many), order = useOrder((o) => o.order), shape = usePieceShape((o) => o.shape), { strategy } = useSplitWay();
  // The same names as on the Print page, so that it is worked out once.
  const id = `${!painted ? 'plain' : isTurns(order) ? turnsId(order, shape) : order} ${strategy}`;
  const costs = useCosts({ basis: plates.basis, ways: [id], now: id, of: null, ready: ready && !!plates.key && !busy, cost: async () => {
    const job = catalog && plan && splitJob(catalog, plan);
    return job && figureCostInWorker({ key: plates.key!, plain: !job.painted, catalog: job.catalog, printerId: job.printerId, filaments: job.filaments, ...orderOf(job) });
  } });
  return costs[id];
}

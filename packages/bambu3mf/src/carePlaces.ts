/**
 * Where a part needs more care than its profile gives (owner, 2026-12-29): thin places, which break first, get more walls; and from the height on at which a part is slim for what carries it,
 * all of it prints slower, as the nozzle pushes it and it sways. Both go into the file as helper shapes with settings of their own (`figure.ts`), so the rest prints as before.
 * CAREFUL GUESSES round one day's prints, NOT PROVEN BY A PRINT.
 */
import { boundsOf } from './hold';
import { densePlaces, type DensePlace, type DenseRules } from './densePlaces';
import { cutsUp } from './safe';

export interface CareRules {
  /** What counts as thin, as for the filling. */
  thin: DenseRules;
  /** So many walls more than elsewhere in a thin place, up to `most`; and how full it comes out with them, %, for the estimate. */
  walls: { more: number; most: number; full: number };
  /** Slim: this many times as high over a cross-section as that is wide on its narrow side, which counts as `leastMm` at least. Looked at every `stepMm`. */
  slim: { times: number; leastMm: number; stepMm: number; cellMm: number; mostCells: number };
  /** The speeds there, times this, but not below `leastMmS`. */
  slower: number;
  leastMmS: number;
}
export interface CarePlaces { thin: readonly DensePlace[]; /** From so high over its lowest point on it is slim, mm; null: nowhere. */ slimFrom: number | null }

type Mesh = Parameters<typeof densePlaces>[0];
/** `mesh`: as it lies on the plate. */
export function carePlaces(mesh: Mesh, r: CareRules): CarePlaces {
  const { lo, hi } = boundsOf([mesh]), { times, leastMm, ...cut } = r.slim;
  // The lowest height at which any cross-section below it is that slim for it.
  const from = cutsUp([mesh], lo, hi, cut).reduce((z, c) => (c.area ? Math.min(z, c.z + times * Math.max(leastMm, c.wide)) : z), Infinity);
  return { thin: densePlaces(mesh, r.thin).auto, slimFrom: from < hi[2]! - lo[2]! - r.slim.stepMm ? from : null };
}

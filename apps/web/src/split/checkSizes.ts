import { splitterDefaults } from '@charm-studio/defaults';
import type { PartsCheckSizes } from '@charm-studio/mesh';

/** The check before printing in mm, for the nozzle the projects are made for. `away`: a part must also get past the others once its joint is clear, and a wall has to be left behind each joint that tapers in, as when such a cut is made. Only the check itself asks that: the cuts choose their ways without it, so that a kept split comes out as it was. */
export function checkSizes(away = false): PartsCheckSizes {
  const { nozzleMm } = splitterDefaults.project, { thinReachNozzles, flakeNozzles, flakeReachNozzles, leaves, ...sizes } = splitterDefaults.partsCheck;
  return { ...sizes, ...(away && { leaves, wallMm: splitterDefaults.taperCut.wallMm }), thinMm: nozzleMm, thinReachMm: thinReachNozzles * nozzleMm, flakeMm: flakeNozzles * nozzleMm, flakeReachMm: flakeReachNozzles * nozzleMm };
}

import { splitterDefaults } from '@charm-studio/defaults';
import type { PartsCheckSizes } from '@charm-studio/mesh';

/** The check before printing in mm, for the nozzle the projects are made for. */
export function checkSizes(): PartsCheckSizes {
  const { nozzleMm } = splitterDefaults.project, { thinReachNozzles, flakeNozzles, flakeReachNozzles, ...sizes } = splitterDefaults.partsCheck;
  return { ...sizes, thinMm: nozzleMm, wallMm: splitterDefaults.taperCut.wallMm, thinReachMm: thinReachNozzles * nozzleMm, flakeMm: flakeNozzles * nozzleMm, flakeReachMm: flakeReachNozzles * nozzleMm };
}

/**
 * Round places of solid plastic that go along in a GLB file of ours (W-86): where a thread or an insert is, so that the 3D Splitter can still
 * tell the slicer. Other programs do not look at them. Points and lengths are in the file's own units and directions, like its points.
 */
export interface SolidPlace {
  /** Where the hole begins, and the way out of the part. */
  at: [number, number, number];
  n: [number, number, number];
  holeMm: number;
  wideMm: number;
  /** How deep the hole is; null: through everything. */
  depthMm: number | null;
}
const MOST = 500;

/** For the file: metres and y up. */
export const writeSolid = (list: readonly SolidPlace[]): unknown => list.slice(0, MOST).map(({ at, n, holeMm, wideMm, depthMm }) => [at[0] / 1000, at[2] / 1000, -at[1] / 1000, n[0], n[2], -n[1], holeMm / 1000, wideMm / 1000, depthMm === null ? null : depthMm / 1000]);

/** What of it can be used; a file can hold anything there. */
export function readSolid(asset: unknown): SolidPlace[] {
  const list = (asset as { extras?: { charmSolid?: unknown } } | undefined)?.extras?.charmSolid;
  if (!Array.isArray(list)) return [];
  return list.slice(0, MOST).flatMap((v: unknown): SolidPlace[] => {
    if (!Array.isArray(v) || v.length !== 9 || !v.slice(0, 8).every((x) => typeof x === 'number' && Number.isFinite(x))) return [];
    const [x, y, z, a, b, c, hole, wide] = v as number[], deep = v[8] as unknown;
    if (!(hole! > 0) || !(wide! > hole!) || Math.abs(Math.hypot(a!, b!, c!) - 1) > 1e-3 || (deep !== null && !(typeof deep === 'number' && deep > 0 && Number.isFinite(deep)))) return [];
    return [{ at: [x!, y!, z!], n: [a!, b!, c!], holeMm: hole!, wideMm: wide!, depthMm: deep as number | null }];
  });
}

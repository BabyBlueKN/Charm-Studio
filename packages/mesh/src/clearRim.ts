/**
 * Where the seam of a shell can lie so that less of its finished surface rests on support.
 *
 * A shell comes off as a dome that is open at the bottom, and lying more or less on that opening is the way that keeps its back clean. But
 * a rim that is a round bead curls under: between the groove where it meets the body and the line where the bead is widest its surface
 * looks down, at the plate, and is held by support there. As in a mould, where the two halves meet on the line round the thing where it is widest,
 * the seam can go to that line: what curls under then stays on the body, where it looks up when the body stands on its own flat face.
 *
 * Only worked out on the skin, before anything is cut; estimates, like all of `wayUp`.
 */
import { grown } from './edgeLoop';
import { skinOf, smoothOutline } from './partPlan';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';
import { bestWayUp, wayOf, type WaySizes, type WayUp } from './wayUp';

export interface ClearRimSizes {
  /** Skin of the piece that leans over more than this, from upright, when it lies on its opening goes to the other side of the seam: a little before a slicer would hold it. */
  leanDeg: number;
  /** The seam moves at most this far along the skin from the edge of the piece, mm. */
  reachMm: number;
  /** At most this share of the skin of the piece goes to the other side of the seam. */
  mostShare: number;
  /** It only moves when at least this much less finished surface rests on support than any way the piece could lie with its seam as it was, mm2 and as a share of that. */
  leastMm2: number;
  leastShare: number;
  /** The piece is judged as a skin this thick, mm. */
  skinMm: number;
  /** The new outline is smoothed over this length, mm. */
  smoothMm: number;
  /** How closely the other ways up are looked for (`bestWayUp`). */
  care: number;
}

export interface ClearRim {
  /** 1 for each triangle that stays on the piece. */
  on: Uint8Array;
  /** Skin that goes to the other side of the seam, mm2. */
  givenMm2: number;
  /** Finished surface of the piece that rests on support, lying as it lies best: with its seam as it was, and there, mm2. */
  beforeMm2: number;
  afterMm2: number;
}

/**
 * `piece`: 1 for each triangle of the shell; `down`: what points to the plate when it lies on its opening; `gone`: what is cut off before.
 * Null when the seam does well where it is: the piece can lie so that hardly any of its surface is touched, what looks down goes on too
 * far for a rim, or too little is won.
 */
export function clearRim(mesh: TriMesh, piece: Uint8Array, down: Vec3, ways: WaySizes, sizes: ClearRimSizes, gone: Uint8Array | null = null, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): ClearRim | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, long = Math.hypot(...down), steep = Math.sin((sizes.leanDeg * Math.PI) / 180);
  const mine = (t: number): boolean => !!piece[t] && !gone?.[t], area = new Float32Array(n), clear = new Uint8Array(n);
  let all = 0;
  for (let t = 0; t < n; t++) {
    if (!mine(t)) continue;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    all += area[t] = triangleArea(p, x, t);
    clear[t] = Number((nx * down[0] + ny * down[1] + nz * down[2]) / (Math.hypot(nx, ny, nz) * long || 1) <= steep);
  }
  // The dome: the largest area that holds itself.
  const seen = new Uint8Array(n);
  let dome: number[] = [], most = 0;
  for (let from = 0; from < n; from++) {
    if (!clear[from] || seen[from]) continue;
    const list = [from];
    let sum = 0;
    seen[from] = 1;
    for (let i = 0; i < list.length; i++) {
      sum += area[list[i]!]!;
      for (let k = 0; k < 3; k++) { const o = near[3 * list[i]! + k]!; if (o >= 0 && clear[o] && !seen[o]) { seen[o] = 1; list.push(o); } }
    }
    if (sum > most) [dome, most] = [list, sum];
  }
  if (!dome.length) return null;
  // All that is reached from outside without crossing the dome goes to the other side. What lies in the middle of the dome, such as a groove in it, stays.
  const kept = new Uint8Array(n), out = new Uint8Array(n), todo: number[] = [];
  for (const t of dome) kept[t] = 1;
  const take = (o: number): void => { if (o >= 0 && mine(o) && !kept[o] && !out[o]) { out[o] = 1; todo.push(o); } };
  for (let t = 0; t < n; t++) if (!mine(t)) for (let k = 0; k < 3; k++) take(near[3 * t + k]!);
  for (let i = 0; i < todo.length; i++) for (let k = 0; k < 3; k++) take(near[3 * todo[i]! + k]!);
  if (!todo.length) return null;
  // Its outline smoothed, with what is cut off before left out of it, as for the piece itself.
  const even = smoothOutline(mesh, Uint8Array.from(out, (v, t) => (gone?.[t] || (mine(t) && !v) ? 1 : 0)), sizes.smoothMm, near), on = Uint8Array.from(even, (v, t) => (v && mine(t) ? 1 : 0));
  // Not into the piece further than a rim reaches.
  const core = grown(mesh, piece, -sizes.reachMm, near, null);
  let givenMm2 = 0, deepMm2 = 0;
  for (let t = 0; t < n; t++) {
    if (!mine(t) || on[t]) continue;
    givenMm2 += area[t]!;
    if (core[t]) deepMm2 += area[t]!;
  }
  if (!(givenMm2 > 0) || givenMm2 > sizes.mostShare * all || deepMm2 > 0.01 * all) return null;
  const was = skinOf(mesh, Uint8Array.from(piece, (_, t) => Number(mine(t))), sizes.skinMm), now = skinOf(mesh, on, sizes.skinMm);
  if (!was || !now) return null;
  const lies = (s: NonNullable<typeof was>): WayUp => { const { best } = bestWayUp(s.mesh, { ...ways, leastMm3: 0, leastShare: 0 }, sizes.care, s.hidden), opened = wayOf(s.mesh, down, ways, sizes.care, s.hidden); return opened.costMm3 < best.costMm3 ? opened : best; };
  const before = lies(was), after = lies(now), wonMm2 = before.skinTouchedMm2 - after.skinTouchedMm2;
  if (wonMm2 < sizes.leastMm2 || wonMm2 < sizes.leastShare * before.skinTouchedMm2 || after.costMm3 >= before.costMm3) return null;
  return { on, givenMm2, beforeMm2: before.skinTouchedMm2, afterMm2: after.skinTouchedMm2 };
}

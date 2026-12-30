/**
 * How much is left round a hole for hardware (W-86): beside it, and under its end. Measured with straight lines from the hole's own axis
 * outward, on the part as it is shown, with the hole in it or before. Quick: only the triangles near the hole are looked at.
 */
import type { TriMesh, Vec3 } from './types';

export interface WallAsk {
  point: Vec3;
  x: Vec3;
  y: Vec3;
  /** Out of the part. */
  n: Vec3;
  /** Radius and how deep, from the face down, of each round part of the hole. */
  rings: { r: number; from: number; to: number }[];
  /** Where the hole ends; null when it goes through everything. */
  depthMm: number | null;
  /** Radius at its end. */
  endMm: number;
  /** Radius of all of it, a slot toward `x` left out. */
  outMm: number;
  /** A hole that goes through everything, with a step in it that a head, a nut or a bearing rests on: how deep, and a radius on that step. The mesh is open `openMm` above it. */
  seat?: { deepMm: number; r: number; openMm: number } | null;
  /** Wanted beside it, and under its end, mm. No need to look further. */
  wantMm: number;
  floorMm: number;
  /** The hole is in the mesh already. */
  cut: boolean;
}
export interface HoleWalls {
  /** Least wall beside it; null when it is at least what was asked for. Negative or 0: it comes out at the side. */
  besideMm: number | null;
  /** Least that stays under its end, or under the step where something rests, in the same way. */
  underMm: number | null;
}
const TURNS = 48, LEVELS = 6;
/** A surface that looks less than 60 degrees away from the face the hole is in is that face, going round. */
const SAME_FACE = 0.5;
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function wallsRound(mesh: TriMesh, ask: WallAsk): HoleWalls {
  const { positions: p, indices: x } = mesh, wide = Math.max(ask.outMm, ...ask.rings.map((r) => r.r)) + ask.wantMm + 0.2, low = -Math.max(...ask.rings.map((r) => r.to), (ask.depthMm ?? ask.seat?.deepMm ?? 0) + ask.floorMm + 0.2);
  // Triangles near the hole, in its own frame.
  const near: number[] = [], q = new Float64Array(9);
  for (let i = 0; i < x.length; i += 3) {
    let out = 0b111111;
    for (let k = 0; k < 3; k++) {
      const v = 3 * x[i + k]!, d: Vec3 = [p[v]! - ask.point[0], p[v + 1]! - ask.point[1], p[v + 2]! - ask.point[2]], a = dot(d, ask.x), b = dot(d, ask.y), c = dot(d, ask.n);
      q[3 * k] = a; q[3 * k + 1] = b; q[3 * k + 2] = c;
      out &= (a > wide ? 1 : 0) | (a < -wide ? 2 : 0) | (b > wide ? 4 : 0) | (b < -wide ? 8 : 0) | (c > 0.01 ? 16 : 0) | (c < low ? 32 : 0);
    }
    if (!out) near.push(...q);
  }
  /** What a line meets, nearest first: how far, and whether it leaves the material there. */
  const along = (o: Vec3, w: Vec3): { far: number; leaves: boolean; faces: number }[] => {
    const hits: { far: number; leaves: boolean; faces: number }[] = [];
    for (let i = 0; i < near.length; i += 9) {
      const ax = near[i]!, ay = near[i + 1]!, az = near[i + 2]!, ux = near[i + 3]! - ax, uy = near[i + 4]! - ay, uz = near[i + 5]! - az, vx = near[i + 6]! - ax, vy = near[i + 7]! - ay, vz = near[i + 8]! - az;
      const hx = w[1] * vz - w[2] * vy, hy = w[2] * vx - w[0] * vz, hz = w[0] * vy - w[1] * vx, det = ux * hx + uy * hy + uz * hz;
      if (Math.abs(det) < 1e-14) continue;
      const sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, s = (sx * hx + sy * hy + sz * hz) / det;
      if (s < -1e-9 || s > 1 + 1e-9) continue;
      const gx = sy * uz - sz * uy, gy = sz * ux - sx * uz, gz = sx * uy - sy * ux, t = (w[0] * gx + w[1] * gy + w[2] * gz) / det;
      if (t < -1e-9 || s + t > 1 + 1e-9) continue;
      const far = (vx * gx + vy * gy + vz * gz) / det;
      if (far <= 1e-6) continue;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      hits.push({ far, leaves: nx * w[0] + ny * w[1] + nz * w[2] > 0, faces: nz / (Math.hypot(nx, ny, nz) || 1) });
    }
    return hits.sort((a, b) => a.far - b.far);
  };
  /** How deep the plastic goes right beside a hole that goes through everything: below that there is no wall to look at. */
  const leaves = ({ r, from, to }: WallAsk['rings'][number]): number => {
    let end = to, met = false;
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.31) * 2 * Math.PI) / 16, first = along([(r + 0.03) * Math.cos(a), (r + 0.03) * Math.sin(a), -from - 0.01], [0, 0, -1])[0];
      if (first) met = true;
      if (first?.leaves && first.faces < -SAME_FACE) end = Math.min(end, from + 0.01 + first.far);
    }
    // The part ends above it: that is said by what is left under the step.
    return met ? end : from;
  };
  let beside = Infinity, under = Infinity;
  for (const ring of ask.rings) for (let l = 0, ends = ask.depthMm === null ? leaves(ring) : ring.to; l < LEVELS; l++) {
    if (ends <= ring.from) break;
    const z = -(ring.from + ((l + 0.5) / LEVELS) * (ends - ring.from));
    for (let i = 0; i < TURNS; i++) {
      const a = ((i + 0.31) * 2 * Math.PI) / TURNS, hits = along([0, 0, z], [Math.cos(a), Math.sin(a), 0]);
      let k = 0;
      if (ask.cut) {
        // Its own wall comes first. Where there is none, the hole is open to the side there, or its mouth is.
        const wall = hits[0];
        if (!wall || wall.leaves || wall.far > ring.r + 0.3) { if (z < -ring.r) beside = Math.min(beside, 0); continue; }
        k = 1;
      }
      const out = hits.slice(k).find((h) => h.leaves);
      if (out && out.faces < SAME_FACE) beside = Math.min(beside, out.far - ring.r);
    }
  }
  const end = ask.depthMm !== null ? { deep: ask.depthMm, open: ask.depthMm * 0.5, at: [[0, 1], [ask.endMm * 0.98, 16]] } : ask.seat ? { deep: ask.seat.deepMm, open: ask.seat.openMm, at: [[ask.seat.r, 16]] } : null;
  /** Cut already and open below: how thick the part is right beside the hole, less what the hole needs, looked at on the side away from `x`. 0 when that cannot be seen. */
  const missing = (deep: number): number => {
    const r = ask.outMm + 0.05;
    let least = 0;
    for (let i = 0; i < 16; i++) { const a = Math.PI * (0.5 + (i + 0.31) / 16), out = along([r * Math.cos(a), r * Math.sin(a), -0.02], [0, 0, -1])[0]; if (out?.leaves && out.faces < -SAME_FACE) least = Math.min(least, out.far + 0.02 - deep); }
    return least;
  };
  if (end) for (const [r, many] of end.at as [number, number][]) for (let i = 0; i < many; i++) {
    const a = ((i + 0.31) * 2 * Math.PI) / many, start = ask.cut ? end.deep - end.open : 0.02, hits = along([r * Math.cos(a), r * Math.sin(a), -start], [0, 0, -1]).map((h) => ({ ...h, far: h.far + start }));
    let k = 0;
    if (ask.cut) {
      const floor = hits[0];
      if (!floor || floor.leaves || floor.far > end.deep + 0.3) { under = Math.min(under, missing(end.deep)); break; }
      k = 1;
    }
    const out = hits.slice(k).find((h) => h.leaves);
    if (out) under = Math.min(under, out.far - end.deep);
  }
  const told = (v: number, want: number): number | null => (v < want - 1e-3 ? v : null);
  // Open to the side, its end is open there too: that is said once.
  return { besideMm: told(beside, ask.wantMm), underMm: beside <= 0 && under <= 0 ? null : told(under, ask.floorMm) };
}

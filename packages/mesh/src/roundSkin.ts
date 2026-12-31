/**
 * Closes a shape where a part of its skin is not known, as round as the rest asks for: a palm that lay on another hand, the seam of a wrist.
 *
 * The skin that is known gives places and the way outwards there. A field is looked for on a grid that is 0 on those places, grows inwards by one
 * millimeter a millimeter, and bends as little as it can everywhere else (smooth signed distance: Calakli and Taubin, "SSD: Smooth Signed Distance
 * Surface Reconstruction", Computer Graphics Forum 30(7), 2011). Where nothing is known the level 0 closes by itself. The equations are linear and
 * are solved by conjugate gradients, from a coarse grid to the fine one.
 */
import type { Vec3 } from './types';

/** Places on a skin: where, the way outwards, how much skin each stands for (mm2), how strongly the place and the way count. */
export class SkinPlaces {
  readonly at: number[] = [];
  readonly out: number[] = [];
  readonly weight: number[] = [];
  readonly pull: number[] = [];
  add(at: Vec3, out: Vec3, mm2: number, place = 1, way = 1): void {
    this.at.push(...at); this.out.push(...out); this.weight.push(way * Math.sqrt(mm2)); this.pull.push(place * Math.sqrt(mm2));
  }
  get length(): number { return this.weight.length; }
}
export interface Room { min: Vec3; max: Vec3 }
export interface RoundSizes {
  /** The finest grid, mm. */
  stepMm: number;
  /** How stiff the skin is, mm: more is smoother. */
  stiffMm: number;
  /** A place may be missed by about this much, mm. */
  missMm: number;
}

/** A number for each place of a room, kept on a grid. */
export class Grid {
  readonly n: Vec3;
  readonly at: Float64Array;
  constructor(readonly room: Room, readonly step: number) {
    this.n = [0, 1, 2].map((d) => Math.ceil((room.max[d]! - room.min[d]!) / step) + 2) as Vec3;
    this.at = new Float64Array(this.n[0] * this.n[1] * this.n[2]);
  }
  read(x: number, y: number, z: number): number {
    const { n, at, room: { min }, step } = this, X = Math.min(n[0] - 1.0001, Math.max(0, (x - min[0]) / step)), Y = Math.min(n[1] - 1.0001, Math.max(0, (y - min[1]) / step)), Z = Math.min(n[2] - 1.0001, Math.max(0, (z - min[2]) / step));
    const a = Math.floor(X), b = Math.floor(Y), c = Math.floor(Z), u = X - a, v = Y - b, w = Z - c, J = n[2], I = n[1] * J, o = a * I + b * J + c;
    return (1 - u) * ((1 - v) * ((1 - w) * at[o]! + w * at[o + 1]!) + v * ((1 - w) * at[o + J]! + w * at[o + J + 1]!)) + u * ((1 - v) * ((1 - w) * at[o + I]! + w * at[o + I + 1]!) + v * ((1 - w) * at[o + I + J]! + w * at[o + I + J + 1]!));
  }
  /** Fills it from what `of` gives at each place. */
  fill(of: (x: number, y: number, z: number, o: number) => number): this {
    const { n, step, room: { min } } = this;
    for (let a = 0, o = 0; a < n[0]; a++) for (let b = 0; b < n[1]; b++) for (let c = 0; c < n[2]; c++, o++) this.at[o] = of(min[0] + a * step, min[1] + b * step, min[2] + c * step, o);
    return this;
  }
}

/** More than 0 inside. `tick` is called now and then; what it throws stops the work. */
export function roundSkin(skin: SkinPlaces, room: Room, { stepMm, stiffMm, missMm }: RoundSizes, tick: () => void = () => undefined): Grid {
  let last: Grid | null = null;
  // The finer the grid, the fewer rounds: what is wide was found on the coarse ones. More change it by less than 0.003 of a wrist.
  for (const [times, most] of [[8, 1200], [4, 1200], [2, 400], [1, 120]] as const) {
    const step = times * stepMm, grid: Grid = new Grid(room, step), was = last;
    if (was) grid.fill((x, y, z) => was.read(x, y, z));
    solve(grid, skin, stiffMm, missMm, most, tick);
    last = grid;
  }
  return last!;
}

function solve({ n, at: x, step, room: { min } }: Grid, skin: SkinPlaces, stiffMm: number, missMm: number, most: number, tick: () => void): void {
  const J = n[2], I = n[1] * J, size = x.length, corner = Int32Array.from({ length: 8 }, (_, e) => (e & 1) * I + ((e >> 1) & 1) * J + (e >> 2));
  const stiff = stiffMm / step;
  // Four rows for each place: the field is 0 there, and its slope is the way inwards. Each row has the eight corners of its cell, so the rows of one
  // cell add up to one small matrix.
  const cells = new Map<number, number>(), of = new Int32Array(skin.length).fill(-1), cellAt = new Float64Array(3 * skin.length);
  for (let i = 0; i < skin.length; i++) {
    let o = 0, out = false;
    for (let d = 0; d < 3; d++) { const g = (skin.at[3 * i + d]! - min[d]!) / step, k = Math.floor(g); if (k < 0 || k > n[d]! - 2) out = true; cellAt[3 * i + d] = g - k; o += k * [I, J, 1][d]!; }
    if (out) continue;
    if (!cells.has(o)) cells.set(o, cells.size);
    of[i] = cells.get(o)!;
  }
  const base = Int32Array.from(cells.keys()), block = new Float64Array(64 * base.length), own = new Float64Array(size).fill(18 * stiff), left = new Float64Array(size), near = new Float64Array(size), way = new Float64Array(size), made = new Float64Array(size), share = new Float64Array(8);
  for (let i = 0; i < skin.length; i++) {
    const m = of[i]!, w = skin.weight[i]!, pull = skin.pull[i]! / missMm;
    if (m < 0) continue;
    for (let r = 0; r < 4; r++) {
      const wish = r ? -skin.out[3 * i + r - 1]! * w : 0;
      for (let e = 0; e < 8; e++) {
        let s = r ? w : pull;
        for (let d = 0; d < 3; d++) { const on = (e >> d) & 1, f = cellAt[3 * i + d]!; s *= r === d + 1 ? (on ? 1 : -1) / step : on ? f : 1 - f; }
        share[e] = s;
      }
      for (let e = 0; e < 8; e++) { const o = base[m]! + corner[e]!; left[o]! += share[e]! * wish; own[o]! += share[e]! ** 2; for (let g = 0; g < 8; g++) block[64 * m + 8 * e + g]! += share[e]! * share[g]!; }
    }
  }
  const [A, B] = n, here = new Float64Array(8), twice = 2 * stiff;
  /** What the equations make of `v`. */
  const times = (v: Float64Array, out: Float64Array): void => {
    out.fill(0);
    for (let m = 0; m < base.length; m++) {
      const o = base[m]!, k = 64 * m;
      for (let e = 0; e < 8; e++) here[e] = v[o + corner[e]!]!;
      for (let e = 0; e < 8; e++) { let s = 0; for (let g = 0; g < 8; g++) s += block[k + 8 * e + g]! * here[g]!; out[o + corner[e]!]! += s; }
    }
    for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) {
      const row = a * I + b * J, x0 = a > 0 && a < A - 1, y0 = b > 0 && b < B - 1, x1 = a < A - 1, y1 = b < B - 1;
      if (x0) for (let o = row, end = row + J; o < end; o++) { const s = stiff * (v[o - I]! - 2 * v[o]! + v[o + I]!); out[o - I]! += s; out[o]! -= 2 * s; out[o + I]! += s; }
      if (y0) for (let o = row, end = row + J; o < end; o++) { const s = stiff * (v[o - J]! - 2 * v[o]! + v[o + J]!); out[o - J]! += s; out[o]! -= 2 * s; out[o + J]! += s; }
      for (let o = row + 1, end = row + J - 1; o < end; o++) { const s = stiff * (v[o - 1]! - 2 * v[o]! + v[o + 1]!); out[o - 1]! += s; out[o]! -= 2 * s; out[o + 1]! += s; }
      if (x1 && y1) for (let o = row, end = row + J; o < end; o++) { const s = twice * (v[o]! - v[o + I]! - v[o + J]! + v[o + I + J]!); out[o]! += s; out[o + I]! -= s; out[o + J]! -= s; out[o + I + J]! += s; }
      if (x1) for (let o = row, end = row + J - 1; o < end; o++) { const s = twice * (v[o]! - v[o + I]! - v[o + 1]! + v[o + I + 1]!); out[o]! += s; out[o + I]! -= s; out[o + 1]! -= s; out[o + I + 1]! += s; }
      if (y1) for (let o = row, end = row + J - 1; o < end; o++) { const s = twice * (v[o]! - v[o + J]! - v[o + 1]! + v[o + J + 1]!); out[o]! += s; out[o + J]! -= s; out[o + 1]! -= s; out[o + J + 1]! += s; }
    }
  };
  let whole = 0, now = 0;
  times(x, made);
  for (let i = 0; i < size; i++) { whole += left[i]! ** 2 / own[i]!; left[i]! -= made[i]!; way[i] = near[i] = left[i]! / own[i]!; now += left[i]! * near[i]!; }
  for (let go = 0; go < most && now > 1e-9 * whole; go++) {
    if (go % 20 === 0) tick();
    times(way, made);
    let s = 0;
    for (let i = 0; i < size; i++) s += way[i]! * made[i]!;
    const far = now / s;
    let next = 0;
    for (let i = 0; i < size; i++) { x[i]! += far * way[i]!; left[i]! -= far * made[i]!; near[i] = left[i]! / own[i]!; next += left[i]! * near[i]!; }
    const again = next / now;
    now = next;
    for (let i = 0; i < size; i++) way[i] = near[i]! + again * way[i]!;
  }
}

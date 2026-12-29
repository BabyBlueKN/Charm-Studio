/**
 * Wide surfaces made even (CX-82; owner, 2026-12-25: "like handmade": a skirt or a back that waves where it should run smooth). The shape is
 * laid once more as a bent sheet would lie: waves shorter than `waveMm` go, and how it bends as a whole stays. What has to stay to 0.05 mm:
 *
 *  - Folds, hems and edges (folds.ts) are held, and the skin moves less and less towards them. So narrow things, such as fingers and laces, stay as a whole; so does what is round, such as strands and arms.
 *  - Where the sheet would move by more than `mostMm` it is no unevenness but a shape, as a soft pleat or a nose: that is held too, and it is laid again round it.
 *  - A colour that is mostly folds, as hair and lace are: its shallow furrows are its shape, not waves. On six figures cloth had 0.50 to 0.71 of its skin
 *    more than 3 mm from a fold, skin about 0.41, hair at most 0.25.
 *  - The face: the skin round the eyes, with all that is in it (`faceOf`), and what the user protected.
 *
 * It gives a way for each point, so that a slider can show any share of it at once. No triangle is turned over: points that would do that stay.
 * Only sums, products and roots are used, so that a saved step comes out the same in every browser.
 */
import { FREE, foldsOf, netOf, type FoldSizes, type Net } from './folds';
import type { TriMesh } from './types';

export interface EvenSizes {
  /** Waves shorter than this go, mm. */
  waveMm: number;
  /** So near to what is held the skin does not move, and so far from it freely, mm. */
  nearMm: number;
  freeMm: number;
  /** A place that would move further than this is a shape, mm, and so far round it nothing moves, nor near what is as round as `thinMm`. */
  mostMm: number;
  roundMm: number;
  /** An area is wide when some of it is this far from all that is held, mm. */
  wideMm: number;
  /** A tube of this radius or a larger one is flat enough to be laid freely, and one of this or a smaller one keeps its shape, mm. */
  flatMm: number;
  thinMm: number;
  /** A patch that moves and is smaller than this is let be, mm2: hair and laces are full of such small ones. */
  leastMm2: number;
  /** A colour with less of its skin than this so far from all folds stays, 0 to 1. */
  wideShare: number;
  /** What a triangle may turn by at most: the cosine. */
  turnCos: number;
}
export interface EvenWay { /** How far each point goes in full, x, y, z, mm. */ by: Float32Array; /** The skin that moves by more than 0.01 mm, mm2, and the furthest, mm. */ mm2: number; furthestMm: number }

/** The way each point goes. `still`: points that stay. `kinds`: the colour of each triangle, -1 for none. Null when nothing is wide or uneven enough. */
export function evenWide(mesh: TriMesh, sizes: EvenSizes, folds: FoldSizes, still?: ArrayLike<number> | null, kinds?: ArrayLike<number> | null): EvenWay | null {
  const { positions: p, indices: x } = mesh, n = p.length / 3, net = netOf(mesh), folded = foldsOf(mesh, net, folds).held, narrow = kinds && mostlyFolds(mesh, net, folded, kinds, sizes), held = Uint8Array.from(folded, (h, v) => (h !== FREE || still?.[v] || narrow?.[v] ? 1 : 0)), L = lapOf(mesh), out = outwards(mesh), flat = flatness(p, L, net, sizes);
  let free = freedom(p, net, held, flat, sizes), by = laid(p, L, free, sizes.waveMm, out);
  if (!by) return null;
  // What would move far is a shape. Found on the sheet as it lies without it, so it is looked for until no more turns up.
  for (let round = 0; round < ROUNDS; round++) {
    const more: number[] = [];
    for (let v = 0; v < n; v++) if (!held[v] && far(by, v) > sizes.mostMm) more.push(v);
    if (!more.length) break;
    const d = away(p, net, more, sizes.roundMm);
    for (let v = 0; v < n; v++) if (d[v]! <= sizes.roundMm) held[v] = 1;
    free = freedom(p, net, held, flat, sizes);
    by = laid(p, L, free, sizes.waveMm, out);
    if (!by) return null;
  }
  alone(by, L, sizes.leastMm2);
  unturned(mesh, by, sizes.turnCos);
  let mm2 = 0, furthestMm = 0;
  for (let t = 0; t < x.length; t += 3) if (far(by, x[t]!) > LITTLE || far(by, x[t + 1]!) > LITTLE || far(by, x[t + 2]!) > LITTLE) mm2 += size(p, x, t);
  for (let v = 0; v < n; v++) furthestMm = Math.max(furthestMm, far(by, v));
  return mm2 > 0 ? { by, mm2, furthestMm } : null;
}
/** The points of a surface with a share of their way gone, 0 to 1. */
export const evened = (p: Float32Array, by: Float32Array, share: number): Float32Array => p.map((v, i) => v + share * by[i]!);

const ROUNDS = 3, STEPS = 90, BENDS = 6, LITTLE = 0.01;
/** From 0 to 1 without a corner. */
const gently = (s: number): number => { const q = Math.max(0, Math.min(1, s)); return q * q * (3 - 2 * q); };
const far = (d: Float32Array, v: number): number => Math.hypot(d[3 * v]!, d[3 * v + 1]!, d[3 * v + 2]!);
function size(p: ArrayLike<number>, x: ArrayLike<number>, t: number): number {
  const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
}

/** How far each point is from some points, along the edges, up to `most` mm; further away: Infinity. */
export function away(p: ArrayLike<number>, { first, to }: Net, from: readonly number[], most: number): Float32Array {
  const d = new Float32Array(p.length / 3).fill(Infinity);
  let now = from.slice();
  for (const v of now) d[v] = 0;
  // Again and again from what came nearer: a point is seldom reached more than a few times.
  while (now.length) {
    const next: number[] = [];
    for (const v of now) for (let j = first[v]!; j < first[v + 1]!; j++) {
      const o = to[j]!, l = d[v]! + Math.hypot(p[3 * v]! - p[3 * o]!, p[3 * v + 1]! - p[3 * o + 1]!, p[3 * v + 2]! - p[3 * o + 2]!);
      if (l < d[o]! - 1e-5 && l <= most) { d[o] = l; next.push(o); }
    }
    now = next;
  }
  return d;
}

/** The points of colours that are mostly folds. Null for a model of one colour: that says nothing. */
function mostlyFolds({ positions: p, indices: x }: TriMesh, net: Net, folded: Uint8Array, kinds: ArrayLike<number>, { wideMm, wideShare }: EvenSizes): Uint8Array | null {
  const from: number[] = [], all = new Map<number, [number, number]>();
  folded.forEach((h, v) => { if (h !== FREE) from.push(v); });
  const d = away(p, net, from, wideMm);
  for (let t = 0; t < kinds.length; t++) {
    const s = all.get(kinds[t]!) ?? [0, 0], mm2 = size(p, x, 3 * t);
    s[0] += mm2;
    if (d[x[3 * t]!] === Infinity) s[1] += mm2;
    all.set(kinds[t]!, s);
  }
  if (all.size < 2) return null;
  const stays = new Uint8Array(folded.length);
  for (let t = 0; t < kinds.length; t++) { const [whole, wide] = all.get(kinds[t]!)!; if (wide < wideShare * whole) for (let k = 0; k < 3; k++) stays[x[3 * t + k]!] = 1; }
  return stays;
}

/** 1 where the surface is about flat, 0 where it is as round as a strand of hair, an arm or the crest of a pleat: that is its shape. Looked at over some mm, so that waves in it do not count. */
function flatness(p: Float32Array, { first, to, pull, area }: Lap, net: Net, { flatMm, thinMm, roundMm, nearMm }: EvenSizes): Float32Array {
  const n = area.length;
  let b = new Float64Array(3 * n);
  for (let v = 0; v < n; v++) for (let j = first[v]!; j < first[v + 1]!; j++) for (let c = 0; c < 3; c++) b[3 * v + c]! += (pull[j]! * (p[3 * to[j]! + c]! - p[3 * v + c]!)) / area[v]!;
  for (let round = 0; round < BENDS; round++) {
    const next = new Float64Array(3 * n);
    for (let v = 0; v < n; v++) {
      let sum = area[v]!;
      for (let c = 0; c < 3; c++) next[3 * v + c] = area[v]! * b[3 * v + c]!;
      for (let j = first[v]!; j < first[v + 1]!; j++) { const o = to[j]!, w = area[o]!; sum += w; for (let c = 0; c < 3; c++) next[3 * v + c]! += w * b[3 * o + c]!; }
      for (let c = 0; c < 3; c++) next[3 * v + c]! /= sum;
    }
    b = next;
  }
  // A tube of radius r bends by 1 / r here.
  const flat = Float32Array.from({ length: n }, (_, v) => gently((1 / thinMm - Math.hypot(b[3 * v]!, b[3 * v + 1]!, b[3 * v + 2]!)) / (1 / thinMm - 1 / flatMm))), round: number[] = [];
  flat.forEach((f, v) => { if (!f) round.push(v); });
  // The foot of something round, such as a nose, is flat for a moment as it turns the other way: it belongs to it.
  const d = away(p, net, round, nearMm + roundMm);
  return flat.map((f, v) => (d[v] === Infinity ? f : f * gently((d[v]! - nearMm) / roundMm)));
}

/** How free each point is, 0 to 1: not at all near what is held, and nowhere in an area that is not wide. */
function freedom(p: Float32Array, net: Net, held: Uint8Array, flat: Float32Array, { nearMm, freeMm, wideMm }: EvenSizes): Float32Array {
  const from: number[] = [];
  held.forEach((h, v) => { if (h) from.push(v); });
  const d = away(p, net, from, wideMm), free = new Float32Array(held.length), wide: number[] = [];
  for (let v = 0; v < d.length; v++) if (d[v] === Infinity) wide.push(v);
  const w = away(p, net, wide, wideMm);
  for (let v = 0; v < free.length; v++) { if (w[v] === Infinity) continue; free[v] = gently((Math.min(d[v]!, freeMm) - nearMm) / (freeMm - nearMm)) * flat[v]!; }
  return free;
}

/** How much each point is drawn to each beside it (the cotangents, none below nothing), and the skin that belongs to it, mm2. */
interface Lap { first: Uint32Array; to: Uint32Array; pull: Float64Array; area: Float64Array }
function lapOf({ positions: p, indices: x }: TriMesh): Lap {
  const n = p.length / 3, area = new Float64Array(n), first = new Uint32Array(n + 1);
  for (let i = 0; i < x.length; i++) first[x[i]! + 1]! += 2;
  for (let v = 0; v < n; v++) first[v + 1]! += first[v]!;
  const put = first.slice(0, n), to = new Uint32Array(2 * x.length), pull = new Float64Array(2 * x.length), add = (a: number, b: number, w: number): void => { to[put[a]!] = b; pull[put[a]!++] = w; };
  for (let t = 0; t < x.length; t += 3) {
    const s = size(p, x, t);
    for (let k = 0; k < 3; k++) {
      const a = x[t + k]!, b = x[t + ((k + 1) % 3)]!, c = x[t + ((k + 2) % 3)]!, dot = (p[3 * b]! - p[3 * a]!) * (p[3 * c]! - p[3 * a]!) + (p[3 * b + 1]! - p[3 * a + 1]!) * (p[3 * c + 1]! - p[3 * a + 1]!) + (p[3 * b + 2]! - p[3 * a + 2]!) * (p[3 * c + 2]! - p[3 * a + 2]!), w = Math.max(0, Math.min(MOST_PULL, s > 0 ? dot / (4 * s) : 0));
      area[a]! += s / 3;
      add(b, c, w); add(c, b, w);
    }
  }
  for (let v = 0; v < n; v++) area[v] = Math.max(area[v]!, 1e-6);
  return { first, to, pull, area };
}
const MOST_PULL = 5;

/** The sheet that keeps to where the points are and bends evenly: how far each point goes. Solved for the points that are free (conjugate gradients). */
function laid(p: Float32Array, { first, to, pull, area }: Lap, free: Float32Array, waveMm: number, up: Float32Array): Float32Array | null {
  const n = free.length, on: number[] = [];
  for (let v = 0; v < n; v++) if (free[v]! > 0) on.push(v);
  if (!on.length) return null;
  // Half of a wave of this length goes, and of shorter ones nearly all.
  const k = waveMm / (2 * Math.PI), stiff = k ** 4, bend = new Float64Array(n), out = new Float32Array(3 * n), rows = new Uint8Array(n);
  for (const v of on) { rows[v] = 1; for (let j = first[v]!; j < first[v + 1]!; j++) rows[to[j]!] = 1; }
  const all: number[] = [];
  for (let v = 0; v < n; v++) if (rows[v]) all.push(v);
  const lap = (f: Float64Array, v: number): number => { let s = 0; for (let j = first[v]!; j < first[v + 1]!; j++) s += pull[j]! * (f[to[j]!]! - f[v]!); return s; };
  // How much of each point's own place counts: all of it where it is held, less where it is free.
  const twice = (f: Float64Array, into: Float64Array): void => { for (const v of all) bend[v] = lap(f, v) / area[v]!; for (const v of on) into[v] = stiff * lap(bend, v); };
  for (let c = 0; c < 3; c++) {
    const at = new Float64Array(n), d = new Float64Array(n), r = new Float64Array(n), q = new Float64Array(n), z = new Float64Array(n), under = new Float64Array(n), Aq = new Float64Array(n);
    for (let v = 0; v < n; v++) at[v] = p[3 * v + c]!;
    twice(at, r);
    let rz = 0;
    for (const v of on) { let s = 0; for (let j = first[v]!; j < first[v + 1]!; j++) s += pull[j]!; under[v] = area[v]! + (stiff * free[v]! ** 2 * s * s) / area[v]!; r[v] = -r[v]! * free[v]!; z[v] = r[v]! / under[v]!; q[v] = z[v]!; rz += r[v]! * z[v]!; }
    const start = rz;
    // In steps scaled by the freedom of each point, so that the whole stays even about its middle and one that is hardly free hardly goes.
    const f = new Float64Array(n);
    for (let i = 0; i < STEPS && rz > 1e-5 * start && rz > 0; i++) {
      for (const v of on) f[v] = q[v]! * free[v]!;
      twice(f, Aq);
      let qAq = 0;
      for (const v of on) { Aq[v] = Aq[v]! * free[v]! + area[v]! * q[v]!; qAq += q[v]! * Aq[v]!; }
      const a = rz / qAq;
      let next = 0;
      for (const v of on) { d[v]! += a * q[v]!; r[v]! -= a * Aq[v]!; z[v] = r[v]! / under[v]!; next += r[v]! * z[v]!; }
      const b = next / rz;
      rz = next;
      for (const v of on) q[v] = z[v]! + b * q[v]!;
    }
    for (const v of on) out[3 * v + c] = d[v]! * free[v]!;
  }
  // Only up and down: along the surface nothing is uneven, and the triangles keep their places.
  for (const v of on) { const i = 3 * v, l = out[i]! * up[i]! + out[i + 1]! * up[i + 1]! + out[i + 2]! * up[i + 2]!; for (let c = 0; c < 3; c++) out[i + c] = l * up[i + c]!; }
  return out;
}
/** The way out of the surface at each point. */
function outwards({ positions: p, indices: x }: TriMesh): Float32Array {
  const n = new Float32Array(p.length);
  for (let t = 0; t < x.length; t += 3) { const w = way(p, x, t); for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) n[3 * x[t + k]! + c]! += w[c]!; }
  for (let i = 0; i < n.length; i += 3) { const l = Math.sqrt(n[i]! ** 2 + n[i + 1]! ** 2 + n[i + 2]! ** 2) || 1; for (let c = 0; c < 3; c++) n[i + c]! /= l; }
  return n;
}

/** Small patches that would move by themselves stay. */
function alone(by: Float32Array, { first, to, area }: Lap, leastMm2: number): void {
  const n = area.length, seen = new Uint8Array(n);
  for (let v = 0; v < n; v++) if (!seen[v] && far(by, v) > LITTLE) {
    const part = [v];
    let mm2 = 0;
    seen[v] = 1;
    for (const u of part) { mm2 += area[u]!; for (let j = first[u]!; j < first[u + 1]!; j++) { const o = to[j]!; if (!seen[o] && far(by, o) > LITTLE) { seen[o] = 1; part.push(o); } } }
    if (mm2 < leastMm2) for (const u of part) by.fill(0, 3 * u, 3 * u + 3);
  }
}
/** Points of triangles that would turn by too much stay, with those beside them that then would. */
function unturned({ positions: p, indices: x }: TriMesh, by: Float32Array, turnCos: number): void {
  for (let round = 0; round < 6; round++) {
    const q = evened(p, by, 1);
    let any = false;
    for (let t = 0; t < x.length; t += 3) {
      const a = way(p, x, t), b = way(q, x, t), la = Math.hypot(...a), lb = Math.hypot(...b);
      if (!la || (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] >= turnCos * la * lb && lb > 0)) continue;
      for (let k = 0; k < 3; k++) { const v = 3 * x[t + k]!; if (by[v] || by[v + 1] || by[v + 2]) { by[v] = by[v + 1] = by[v + 2] = 0; any = true; } }
    }
    if (!any) return;
  }
}
function way(p: ArrayLike<number>, x: ArrayLike<number>, t: number): [number, number, number] {
  const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

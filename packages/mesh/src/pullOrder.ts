/**
 * Which order the parts of a plan come off in. Cuts go straight (`pull.ts`), so where one part goes round another some skin has to end on the wrong
 * one; how much depends on what is gone by then: a lock of hair over a forehead holds the face, arms round a chest hold the top between them.
 * Here each order is thought through without cutting: for every part the way it would come off, and the skin that lands on the wrong part
 * further from its line than an eye forgives (`skinAstray`). Only the plan asks: a split that was kept has its order in its steps.
 */
import { lostSkin } from './lostSkin';
import { frameOf, pullWays, type PullSizes } from './pull';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';

export interface PullOrderSizes {
  /** Skin this near its line does not count, mm. */
  nearMm: number;
  /** The columns a way is looked at in, mm. */
  cellMm: number;
  /** Another order than the first is taken when it leaves so much less skin on the wrong part, mm2, and at least this share less. */
  gainMm2: number; gainShare: number;
  /** A part with no way off at all counts as if this share of its skin were wrong. */
  heldShare: number;
  /** A top that arms go round is planned in two pieces where one piece leaves at least so much wrong, mm2, and two do not leave `gainMm2` more than that. */
  halvesFromMm2: number;
  /** A half of a part is at least this share of it. The plane between the halves is looked for at so many places, and then between the best ones; each half may lean up so far on its way off, degrees. */
  halfShare: number; planes: number; leansDeg: readonly number[];
  /** No more of the skin of a half may be wrong, near its line or far: well under `mostWrong` of a cut, which refuses the half otherwise. */
  halfWrong: number;
}
export interface Astray { /** Skin on the wrong part, and what of it lies further from the line than `nearMm` and is seen, mm2. */ mm2: number; farMm2: number }

/** Whether a place lies no further than `nearMm` from the line round `on`, where it meets what is not gone. */
function besideLine({ positions: p, indices: x }: TriMesh, near: Int32Array, on: Uint8Array, gone: Uint8Array | null, nearMm: number): (q: Vec3) => boolean {
  const n = on.length;
  // The line between the two, as points in boxes as wide as what counts as near.
  const boxes = new Map<string, Vec3[]>(), box = (q: Vec3): Vec3 => q.map((c) => Math.floor(c / nearMm)) as Vec3;
  for (let t = 0; t < n; t++) if (on[t] && !gone?.[t]) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || on[o] || gone?.[o]) continue;
    const mine = [0, 1, 2].map((e) => x[3 * t + e]!), ends = mine.filter((i) => [0, 1, 2].some((e) => { const j = x[3 * o + e]!; return i === j || [0, 1, 2].every((c) => p[3 * i + c] === p[3 * j + c]); }));
    if (ends.length < 2) continue;
    const [a, b] = [ends[0]!, ends[1]!].map((i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!] as Vec3) as [Vec3, Vec3], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (nearMm / 2)));
    for (let s = 0; s <= steps; s++) { const q = a.map((c, e) => c + (s / steps) * (b[e]! - c)) as Vec3, key = box(q).join(); (boxes.get(key) ?? boxes.set(key, []).get(key)!).push(q); }
  }
  return (q) => { const [i, j, k] = box(q); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const o of boxes.get(`${i + a},${j + b},${k + c}`) ?? []) if (Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]) <= nearMm) return true; return false; };
}

/** One part of a cut that was made: `source` are the triangles of the file, as in the mesh it was cut from, and -1 on the faces of the cut. */
interface CutPart { mesh: TriMesh & { source: Int32Array }; chosen: boolean }
/**
 * Skin that a cut left on the wrong part, further than `nearMm` from the line round `on`, mm2: what is seen of it. `seen` is asked for only where
 * all of it, seen or not, comes to more than `enough`; less than that counts as nothing. A triangle of the file that the line itself divides does not count.
 */
export function leftOver(mesh: TriMesh & { source: Int32Array }, on: Uint8Array, parts: readonly CutPart[], { nearMm, enough }: { nearMm: number; enough: number }, seen: () => Uint8Array): number {
  const side = new Map<number, number>();
  mesh.source.forEach((s, t) => { if (s >= 0) side.set(s, (side.get(s) ?? 0) | (on[t] ? 1 : 2)); });
  const wrong: { from: number; mid: Vec3; mm2: number }[] = [];
  for (const { mesh: m, chosen } of parts) m.source.forEach((s, t) => {
    if (s < 0 || side.get(s) !== (chosen ? 2 : 1)) return;
    const v = [0, 1, 2].map((k) => 3 * m.indices[3 * t + k]!);
    wrong.push({ from: s, mid: [0, 1, 2].map((c) => (m.positions[v[0]! + c]! + m.positions[v[1]! + c]! + m.positions[v[2]! + c]!) / 3) as Vec3, mm2: triangleArea(m.positions, m.indices, t) });
  });
  const sum = (list: typeof wrong): number => list.reduce((n, q) => n + q.mm2, 0);
  if (sum(wrong) <= enough) return 0;
  const beside = besideLine(mesh, neighboursOf(mesh.indices, mesh.positions.length / 3), on, null, nearMm), far = wrong.filter((q) => !beside(q.mid));
  if (sum(far) <= enough) return 0;
  const shows = new Set<number>();
  seen().forEach((yes, t) => { if (yes) shows.add(mesh.source[t]!); });
  return sum(far.filter((q) => shows.has(q.from)));
}

/** Skin that a cut left on none of its parts (`lostSkin`), further than `nearMm` from the line round `on`, mm2, of what `seen` has: next to the line it is the room between the two. */
export function bareSkin(mesh: TriMesh & { source: Int32Array }, on: Uint8Array, parts: readonly CutPart[], nearMm: number, seen: () => Uint8Array): number {
  if (lostSkin(mesh, parts) <= 0) return 0;
  const { positions: p, indices: x } = mesh, lost = new Map<number, number>(), beside = besideLine(mesh, neighboursOf(x, p.length / 3), on, null, nearMm);
  lostSkin(mesh, parts, seen(), (s, mm2) => { lost.set(s, mm2); });
  mesh.source.forEach((s, t) => { if (lost.has(s) && beside([0, 1, 2].map((c) => (p[3 * x[3 * t]! + c]! + p[3 * x[3 * t + 1]! + c]! + p[3 * x[3 * t + 2]! + c]!) / 3) as Vec3)) lost.delete(s); });
  return [...lost.values()].reduce((sum, mm2) => sum + mm2, 0);
}

/** Skin that a straight cut leaves on the wrong part when `on` comes off along `way`. `gone`: triangles that are off already. `near`: the triangle over each edge. `seen`: what shows on the whole figure (`seenFrom`); all when it is not given. */
export function skinAstray(mesh: TriMesh, near: Int32Array, on: Uint8Array, gone: Uint8Array, way: Vec3, { cellMm, nearMm }: Pick<PullOrderSizes, 'cellMm' | 'nearMm'>, seen: Uint8Array | null = null): Astray {
  const { positions: p, indices: x } = mesh, n = on.length, [u, v, w] = frameOf(way), columns = new Map<number, number[]>(), column = new Float64Array(n), height = new Float32Array(n), mid = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
  const along = (q: Vec3, a: Vec3): number => q[0] * a[0] + q[1] * a[1] + q[2] * a[2];
  for (let t = 0; t < n; t++) {
    if (gone[t]) continue;
    const q = mid(t);
    column[t] = Math.floor(along(q, u) / cellMm) * 65536 + Math.floor(along(q, v) / cellMm);
    height[t] = along(q, w);
    if (on[t]) columns.set(column[t]!, []);
  }
  for (let t = 0; t < n; t++) if (!gone[t]) columns.get(column[t]!)?.push(t);
  const wrong: number[] = [];
  for (const list of columns.values()) {
    list.sort((a, b) => height[a]! - height[b]!);
    // The part gets what is above one height: where least is wrong.
    let bad = 0, at = 0;
    for (const t of list) if (!on[t]) bad += triangleArea(p, x, t);
    let least = bad;
    list.forEach((t, i) => { bad += (on[t] ? 1 : -1) * triangleArea(p, x, t); if (bad < least - 1e-9) { least = bad; at = i + 1; } });
    list.forEach((t, i) => { if (i < at ? on[t] : !on[t]) wrong.push(t); });
  }
  if (!wrong.length) return { mm2: 0, farMm2: 0 };
  const beside = besideLine(mesh, near, on, gone, nearMm);
  let mm2 = 0, farMm2 = 0;
  for (const t of wrong) { const a = triangleArea(p, x, t); mm2 += a; if ((!seen || seen[t]) && !beside(mid(t))) farMm2 += a; }
  return { mm2, farMm2 };
}

const areaOf = (mesh: TriMesh, on: Uint8Array): number => on.reduce((s, yes, t) => s + (yes ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0);
/** The mesh without what is gone, as `pullWays` takes it. */
function without(mesh: TriMesh, on: Uint8Array, gone: Uint8Array): { mesh: TriMesh; on: Uint8Array } {
  const stays: number[] = [];
  for (let t = 0; t < on.length; t++) if (!gone[t]) stays.push(t);
  const indices = new Uint32Array(3 * stays.length);
  stays.forEach((t, i) => indices.set(mesh.indices.subarray(3 * t, 3 * t + 3), 3 * i));
  return { mesh: { positions: mesh.positions, indices }, on: Uint8Array.from(stays, (t) => on[t]!) };
}
/** Thinks orders of the same parts through; what was looked at for one is not looked at again for the next. `first`: what comes off before all of them. */
export function pullOrders(mesh: TriMesh, near: Int32Array, first: Uint8Array, pull: PullSizes, sizes: PullOrderSizes, seen: Uint8Array | null = null): (order: readonly Uint8Array[]) => number {
  const known = new Map<string, number>(), names = new Map<Uint8Array, number>(), name = (q: Uint8Array): number => { if (!names.has(q)) names.set(q, names.size); return names.get(q)!; };
  return (order) => {
    const gone = first.slice(), off: number[] = [];
    let sum = 0;
    for (const on of order) {
      const key = `${name(on)} after ${[...off].sort((a, b) => a - b).join()}`;
      if (!known.has(key)) {
        const left = without(mesh, on, gone), [way] = pullWays(left.mesh, left.on, pull);
        known.set(key, way ? skinAstray(mesh, near, on, gone, way.way, sizes, seen).farMm2 : sizes.heldShare * areaOf(mesh, on));
      }
      sum += known.get(key)!;
      on.forEach((yes, t) => { if (yes) gone[t] = 1; });
      off.push(name(on));
    }
    return sum;
  };
}
/** The place in `sums` of the order to take: the first, unless another leaves clearly less on the wrong part. */
export function cleanerOrder(sums: readonly number[], { gainMm2, gainShare }: Pick<PullOrderSizes, 'gainMm2' | 'gainShare'>): number {
  const best = sums.indexOf(Math.min(...sums)), gain = sums[0]! - sums[best]!;
  return gain >= gainMm2 && gain >= gainShare * sums[0]! ? best : 0;
}

/**
 * A part that others go round, such as a top between two arms, in a front and a back, divided by one upright plane across `front`: the one
 * where the two, the back off backward and then the front off forward, leave least on the wrong part. Null when no plane gives two halves.
 */
export function frontAndBack(mesh: TriMesh, near: Int32Array, on: Uint8Array, gone: Uint8Array, front: Vec3, sizes: PullOrderSizes, seen: Uint8Array | null = null): { front: Uint8Array; back: Uint8Array } | null {
  const { positions: p, indices: x } = mesh, far = (t: number): number => [0, 1, 2].reduce((s, c) => s + (p[3 * x[3 * t + c]!]! * front[0] + p[3 * x[3 * t + c]! + 1]! * front[1] + p[3 * x[3 * t + c]! + 2]! * front[2]) / 3, 0), all = areaOf(mesh, on);
  let lo = Infinity, hi = -Infinity;
  on.forEach((yes, t) => { if (yes) { const d = far(t); lo = Math.min(lo, d); hi = Math.max(hi, d); } });
  const leaning = (sign: number): Vec3[] => sizes.leansDeg.map((deg) => { const a = (deg * Math.PI) / 180; return [sign * front[0] * Math.cos(a), sign * front[1] * Math.cos(a), Math.sin(a)]; });
  // The least that is far from the line, and how much more of the skin is wrong than may be: a plane near a good one is worth looking beside.
  const least = (half: Uint8Array, off: Uint8Array, sign: number, mm2: number): { far: number; over: number } => leaning(sign).map((way) => skinAstray(mesh, near, half, off, way, sizes, seen)).map((q) => ({ far: q.farMm2, over: Math.max(0, q.mm2 / mm2 - sizes.halfWrong) })).reduce((a, b) => (b.over < a.over || (b.over === a.over && b.far < a.far) ? b : a));
  let best: { front: Uint8Array; back: Uint8Array; wrong: number; over: number; at: number } | null = null;
  const look = (at: number): void => {
    const half = (ahead: boolean): Uint8Array => Uint8Array.from(on, (yes, t) => Number(yes && far(t) >= at === ahead)), a = half(true), b = half(false), share = areaOf(mesh, a) / all;
    if (share < sizes.halfShare || share > 1 - sizes.halfShare) return;
    const after = gone.slice();
    b.forEach((yes, t) => { if (yes) after[t] = 1; });
    const [behind, ahead] = [least(b, gone, -1, (1 - share) * all), least(a, after, 1, share * all)], wrong = behind.far + ahead.far, over = Math.max(behind.over, ahead.over);
    if (!best || over < best.over || (over === best.over && wrong < best.wrong)) best = { front: a, back: b, wrong, over, at };
  };
  const step = (hi - lo) / (sizes.planes + 1);
  for (let i = 1; i <= sizes.planes; i++) look(lo + i * step);
  const found = (): typeof best => best;
  for (const part of [0.5, 0.25]) { const now = found(); if (now) for (const side of [-1, 1]) look(now.at + side * part * step); }
  const last = found();
  return last && !last.over ? { front: last.front, back: last.back } : null;
}

/**
 * Brushing while the pointer moves: where a ray from the eye meets the surface as it is now, dabs evenly along the way it goes, both sides at
 * once if asked for, and the strokes as they are kept. The brushes are in `brush.ts`. Knows nothing of a screen, so that any view can use it.
 */
import { halved, longestSide } from './alongPicture';
import { otherSide, Sculptor, type BrushKind, type BrushSizes, type BrushStroke, type Dab } from './brush';
import type { Local } from './cut';
import type { Folds, Net } from './folds';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface BrushHow { kind: BrushKind; radiusMm: number; strength: number; /** Goes over folds and colour lines. */ free: boolean; /** The same on the other side. */ mirror: boolean }

/** To a thousandth of a mm: what is kept is what was done. */
const kept = (v: number): number => Math.round(v * 1000) / 1000;

export class BrushSession {
  readonly sculptor: Sculptor;
  private readonly tree: TriTree;
  /** Triangles with a point that was moved: the tree does not know where they are now. */
  private readonly moved = new Set<number>();
  private readonly done: BrushStroke[] = [];
  private readonly undone: BrushStroke[] = [];
  private now: { how: BrushHow; dabs: Dab[]; last: Vec3 | null; /** Of Move: the place it was taken hold of, and the way it was looked at. */ held: { at: Vec3; way: Vec3 } | null; by: Vec3[] } | null = null;
  private middle: number | null = null;

  /** `apartShare`: a dab each time the brush went on by this share of its radius. `strokeMost`: dabs of one stroke at most. */
  constructor(readonly mesh: TriMesh, private readonly net: Net, folds: Folds, sizes: BrushSizes, private readonly apart: { apartShare: number; strokeMost: number }) {
    this.sculptor = new Sculptor(mesh, net, folds, sizes);
    this.tree = new TriTree(mesh.positions, mesh.indices);
  }
  /** What was done, stroke after stroke: `Sculptor.stroke` makes the same of it again. */
  get strokes(): readonly BrushStroke[] { return this.done; }
  get steps(): { back: number; forth: number } { return { back: this.done.length, forth: this.undone.length }; }

  /** The first triangle a ray meets on the surface as it is now, and where. */
  meet(eye: Vec3, way: Vec3): { triangle: number; at: Vec3 } | null {
    const { positions: p } = this.sculptor, { indices: x } = this.mesh, { moved } = this;
    let far = Infinity, triangle = -1;
    this.tree.ray(eye, way, (t, d) => { if (d < far && !moved.has(t)) { far = d; triangle = t; } });
    const [ex, ey, ez] = eye, [wx, wy, wz] = way;
    for (const t of moved) {
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
      const hx = wy * vz - wz * vy, hy = wz * vx - wx * vz, hz = wx * vy - wy * vx, d = ux * hx + uy * hy + uz * hz;
      if (!(Math.abs(d) > 1e-14)) continue;
      const sx = ex - p[a]!, sy = ey - p[a + 1]!, sz = ez - p[a + 2]!, u = (sx * hx + sy * hy + sz * hz) / d;
      if (u < 0 || u > 1) continue;
      const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (wx * qx + wy * qy + wz * qz) / d;
      if (v < 0 || u + v > 1) continue;
      const f = (vx * qx + vy * qy + vz * qz) / d;
      if (f > 0 && f < far) { far = f; triangle = t; }
    }
    return triangle < 0 ? null : { triangle, at: eye.map((e, k) => e + far * way[k]!) as Vec3 };
  }

  begin(how: BrushHow): void { this.sculptor.dropStroke(); this.now = { how, dabs: [], last: null, held: null, by: [] }; }
  /** The pointer went on through these ways. Gives the points that moved. */
  to(eye: Vec3, ways: readonly Vec3[]): number[] {
    const { now } = this, moved: number[] = [];
    if (!now) return moved;
    for (const way of ways) {
      if (now.how.kind === 'move' && now.held) continue;
      const hit = this.meet(eye, way);
      if (!hit) { now.last = null; continue; }
      const { triangle } = hit, at = hit.at.map(kept) as Vec3;
      if (now.how.kind === 'move') { now.held = { at, way }; now.dabs = this.both([triangle, ...at], now.how); break; }
      if (now.last && Math.sqrt((at[0] - now.last[0]) ** 2 + (at[1] - now.last[1]) ** 2 + (at[2] - now.last[2]) ** 2) < this.apart.apartShare * now.how.radiusMm) continue;
      now.last = at;
      for (const dab of this.both([triangle, ...at], now.how)) {
        if (now.dabs.length >= this.apart.strokeMost) return moved;
        now.dabs.push(dab);
        moved.push(...this.sculptor.dab(this.plain(now.how), dab));
      }
    }
    const { held } = now, last = ways.at(-1);
    if (held && last) {
      // Along with the pointer, as far away as where it was taken hold of.
      const [n, w] = [held.way, last], up = n[0] * (held.at[0] - eye[0]) + n[1] * (held.at[1] - eye[1]) + n[2] * (held.at[2] - eye[2]), on = n[0] * w[0] + n[1] * w[1] + n[2] * w[2];
      if (on > 1e-6) {
        const by = held.at.map((h, k) => kept(eye[k]! + (up / on) * w[k]! - h)) as Vec3;
        now.by = now.dabs.map((_, i) => (i ? [-by[0], by[1], by[2]] : by));
        moved.push(...this.sculptor.dropStroke());
        now.dabs.forEach((d, i) => moved.push(...this.sculptor.dab(this.plain(now.how), d, now.by[i])));
      }
    }
    return this.noted(moved);
  }
  /** The stroke is done; false when it changed nothing. */
  end(): boolean {
    const { now } = this;
    this.now = null;
    if (!now || !this.sculptor.endStroke()) return false;
    this.done.push({ ...this.plain(now.how), dabs: now.dabs, ...(now.by.length && { by: now.by }) });
    this.undone.length = 0;
    return true;
  }
  /** The stroke under way is given up. */
  drop(): number[] { this.now = null; return this.sculptor.dropStroke(); }
  step(way: 'back' | 'forth'): number[] {
    const dropped = this.drop(), from = way === 'back' ? this.done : this.undone, one = from.pop();
    if (!one) return dropped;
    (way === 'back' ? this.undone : this.done).push(one);
    return [...dropped, ...this.noted(this.sculptor.step(way))];
  }

  private plain({ kind, radiusMm, strength, free }: BrushHow): Omit<BrushStroke, 'dabs' | 'by'> { return { kind, radiusMm, strength, ...(free && { free: true as const }) }; }
  private noted(moved: number[]): number[] {
    const { start, at } = this.net;
    for (const v of moved) for (let j = start[v]!; j < start[v + 1]!; j++) this.moved.add((at[j]! / 3) | 0);
    return moved;
  }
  private both(dab: Dab, { mirror, radiusMm }: BrushHow): Dab[] {
    if (!mirror) return [dab];
    this.middle ??= middleOf(this.mesh, this.tree);
    // Right on the middle both sides are the same place.
    if (Math.abs(dab[1] - this.middle) < 0.1 * radiusMm) return [dab];
    const other = otherSide(dab, this.middle, radiusMm, (q, within) => { const [, t] = this.tree.near(...q, within); return t < 0 ? null : { triangle: t, at: q }; });
    return other ? [dab, [other[0], kept(other[1]), kept(other[2]), kept(other[3])]] : [dab];
  }
}

/** Where the middle between left and right is, x: the place about which the most of the surface has its like on the other side. */
export function middleOf({ positions: p }: TriMesh, tree: TriTree): number {
  let lo = Infinity, hi = -Infinity;
  for (let v = 0; v < p.length; v += 3) { if (p[v]! < lo) lo = p[v]!; if (p[v]! > hi) hi = p[v]!; }
  const wide = hi - lo, some: number[] = [], every = Math.max(1, Math.floor(p.length / 3 / 500));
  for (let v = 0; v < p.length / 3; v += every) some.push(3 * v);
  const fits = (c: number, within: number): number => { let n = 0; for (const v of some) { const d = tree.nearest(2 * c - p[v]!, p[v + 1]!, p[v + 2]!, within); if (d < within) n += 1 - d / within; } return n; };
  let best = (lo + hi) / 2, step = wide / 40, within = wide / 40;
  for (let round = 0; round < 4; round++) {
    const from = best, reach = round ? 3 : 14;
    let most = -1;
    // From the middle outward, so that of equal ones the nearest to it is taken.
    for (let i = 0; i <= reach; i++) for (const c of i ? [from - i * step, from + i * step] : [from]) { const n = fits(c, within); if (n > most + 1e-9) { most = n; best = c; } }
    step /= 4;
    within = Math.max(within / 3, 1e-3 * wide);
  }
  return best;
}

/**
 * How fine a model has to be made before it is brushed, as the longest side of its triangles; null when it is fine enough. A model with a few
 * large triangles, as under its base, is; one that is mostly made of them is not.
 */
export function fineFor(mesh: TriMesh, { fineMm, mostTriangles }: { fineMm: number; mostTriangles: number }): number | null {
  const { positions: p, indices: x } = mesh;
  let all = 0, large = 0;
  for (let t = 0; t < x.length / 3; t++) { const a = triangleArea(p, x, t); all += a; if (longestSide(p, x, t).mm > 2 * fineMm) large += a; }
  if (!(large > 0.25 * all)) return null;
  // About so many triangles of that size cover it.
  return Math.ceil(100 * Math.max(fineMm, Math.sqrt((4 * all) / mostTriangles))) / 100;
}
/** The same surface in triangles with no side longer than this. Each piece keeps the `source` of its triangle. */
export function madeFine(mesh: Local, longMm: number): Local {
  let { positions, indices, source } = mesh;
  for (let round = 0; round < 40; round++) {
    const divide: number[] = [];
    for (let t = 0; t < source.length; t++) if (longestSide(positions, indices, t).mm > longMm) divide.push(t);
    if (!divide.length) break;
    const p = Array.from(positions), { indices: x, of } = halved(p, indices, divide), was = source;
    [positions, indices, source] = [Float32Array.from(p), Uint32Array.from(x), Int32Array.from(of, (t) => was[t]!)];
  }
  return { ...mesh, positions, indices, source };
}

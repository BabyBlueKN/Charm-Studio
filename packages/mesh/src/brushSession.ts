/**
 * Brushing while the pointer moves: where a ray from the eye meets the surface as it is now, dabs evenly along the way it goes, both sides at
 * once if asked for, and the strokes as they are kept. The brushes are in `brush.ts`. Knows nothing of a screen, so that any view can use it.
 */
import { longestSide } from './alongPicture';
import { roundingOf } from './bodies';
import { otherSide, Sculptor, type BrushKind, type BrushSizes, type BrushStroke, type Dab } from './brush';
import type { Halved } from './brushSkin';
import type { Local } from './cut';
import { seenPast, type CutAway } from './cutAway';
import { crossesNow } from './crossedNow';
import type { Folds, Net } from './folds';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { toTriangle, TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

export interface BrushHow { kind: BrushKind; radiusMm: number; strength: number; /** Goes over folds and colour lines. */ free: boolean; /** The same on the other side. */ mirror: boolean }

/**
 * `apartShare`: a dab each time the brush went on by this share of its radius. `strokeMost`: dabs of one stroke at most, `mostStrokes`: strokes,
 * as many as a kept model is read back with. `mirrorCos`: on the other side only skin that faces the mirrored way this well is taken.
 */
export interface BrushLimits { apartShare: number; strokeMost: number; mostStrokes: number; mirrorCos: number }
/** Why a stroke was not made, or not all of it: it made the surface run through itself, there are as many as can be kept, it is as long as can be. */
export type BrushWhy = 'crosses' | 'many' | 'long';

/** To a thousandth of a mm: what is kept is what was done. */
const kept = (v: number): number => Math.round(v * 1000) / 1000;

/** Whether all strokes together made the surface run through itself where it did not before. */
export function brushedThrough({ skin }: Sculptor): boolean {
  const positions = skin.p.subarray(0, 3 * skin.points), rest = skin.rest.subarray(0, 3 * skin.points), indices = skin.x.subarray(0, 3 * skin.triangles), was = new Map<number, Vec3>(), moved = new Set<number>();
  for (let v = 0; v < skin.points; v++) if (positions[3 * v] !== rest[3 * v] || positions[3 * v + 1] !== rest[3 * v + 1] || positions[3 * v + 2] !== rest[3 * v + 2]) {
    was.set(v, [rest[3 * v]!, rest[3 * v + 1]!, rest[3 * v + 2]!]);
    for (let j = skin.start[v]!; j < skin.end[v]!; j++) moved.add((skin.at[j]! / 3) | 0);
  }
  return was.size > 0 && crossesNow({ positions, indices, was, moved, tree: new TriTree(rest, indices), net: skin, leastMm: 4 * roundingOf(rest) });
}

export class BrushSession {
  readonly sculptor: Sculptor;
  private readonly tree: TriTree;
  /** Triangles with a point that was moved: the tree does not know where they are now. */
  private readonly moved = new Set<number>();
  private readonly done: BrushStroke[] = [];
  private readonly undone: BrushStroke[] = [];
  private now: { how: BrushHow; dabs: Dab[]; last: Vec3 | null; /** Of Move: the place it was taken hold of, and the way it was looked at. */ held: { at: Vec3; way: Vec3 } | null; by: Vec3[] } | null = null;
  private middle: number | null = null;

  /** Of the stroke under way, or the last one. */
  why: BrushWhy | null = null;
  private readonly leastMm: number;

  constructor(readonly mesh: TriMesh & { source?: Int32Array }, net: Net, folds: Folds, sizes: BrushSizes, private readonly apart: BrushLimits, kept?: Uint8Array | null) {
    this.sculptor = new Sculptor(mesh, net, folds, sizes, kept);
    this.tree = new TriTree(mesh.positions, mesh.indices);
    const { skin } = this.sculptor;
    skin.tell = (h, back) => {
      const [t, , o] = h;
      this.halved?.(h, back);
      // The tree has the whole ones.
      this.moved.add(t);
      if (o >= 0) this.moved.add(o);
      const n = o >= 0 ? 2 : 1;
      for (let i = 0; i < n; i++) if (back) this.moved.delete(skin.triangles + i); else this.moved.add(skin.triangles - 1 - i);
    };
    // As the check of a model has it.
    this.leastMm = 4 * roundingOf(mesh.positions);
  }
  /** Is told of the triangles whose side was halved, or is whole again: the new ones are the last. */
  halved: ((now: Halved, back: boolean) => void) | null = null;
  /** What was done, stroke after stroke: `Sculptor.stroke` makes the same of it again. */
  get strokes(): readonly BrushStroke[] { return this.done; }
  get steps(): { back: number; forth: number } { return { back: this.done.length, forth: this.undone.length }; }

  /** The first triangle a ray meets on the surface as it is now, and where. */
  meet(eye: Vec3, way: Vec3): { triangle: number; at: Vec3 } | null {
    const { p, x } = this.sculptor.skin, { moved } = this;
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

  begin(how: BrushHow): void {
    this.sculptor.dropStroke();
    this.why = this.done.length >= this.apart.mostStrokes ? 'many' : null;
    this.now = this.why ? null : { how, dabs: [], last: null, held: null, by: [] };
  }
  /** Lets go of all that is protected, as a stroke of its own. Gives those points. */
  clear(how: BrushHow): number[] {
    this.begin({ ...how, kind: 'clear' });
    if (!this.now) return [];
    const dab: Dab = [0, 0, 0, 0], points = this.sculptor.dab(this.plain(this.now.how), dab);
    this.now.dabs.push(dab);
    this.end();
    return points;
  }
  /** The pointer went on through these ways. What is `cut` away of the view is not met. Gives the points that moved. */
  to(eye: Vec3, ways: readonly Vec3[], cut?: CutAway): number[] {
    const { now } = this, moved: number[] = [];
    if (!now) return moved;
    for (const way of ways) {
      if (now.how.kind === 'move' && now.held) continue;
      const from = seenPast(this.tree, eye, way, cut), hit = from && this.meet(from, way);
      if (!hit) { now.last = null; continue; }
      const { triangle } = hit, at = hit.at.map(kept) as Vec3;
      if (now.how.kind === 'move') { now.held = { at, way }; now.dabs = this.both([triangle, ...at], now.how); break; }
      if (now.last && Math.sqrt((at[0] - now.last[0]) ** 2 + (at[1] - now.last[1]) ** 2 + (at[2] - now.last[2]) ** 2) < this.apart.apartShare * now.how.radiusMm) continue;
      now.last = at;
      for (const dab of this.both([triangle, ...at], now.how)) {
        if (now.dabs.length >= this.apart.strokeMost) { this.why = 'long'; return moved; }
        // Noted at once: the next place is looked for on the surface as this dab leaves it.
        const some = this.noted(this.sculptor.dab(this.plain(now.how), dab));
        now.dabs.push(dab);
        for (const v of some) moved.push(v);
      }
    }
    const { held } = now, last = ways.at(-1);
    if (held && last) {
      // Along with the pointer, as far away as where it was taken hold of.
      const [n, w] = [held.way, last], up = n[0] * (held.at[0] - eye[0]) + n[1] * (held.at[1] - eye[1]) + n[2] * (held.at[2] - eye[2]), on = n[0] * w[0] + n[1] * w[1] + n[2] * w[2];
      if (on > 1e-6) {
        const by = held.at.map((h, k) => kept(eye[k]! + (up / on) * w[k]! - h)) as Vec3;
        now.by = now.dabs.map((_, i) => (i ? [-by[0], by[1], by[2]] : by));
        for (const v of this.sculptor.dropStroke()) moved.push(v);
        now.dabs.forEach((d, i) => { for (const v of this.noted(this.sculptor.dab(this.plain(now.how), d, now.by[i]))) moved.push(v); });
      }
    }
    return moved;
  }
  /** The stroke is done; false when it changed nothing, or was taken back because the surface would run through itself (`why`). */
  end(): boolean {
    const { now } = this, { strokeWas: was, positions, indices, skin } = this.sculptor;
    this.now = null;
    if (now && was.size && crossesNow({ positions, indices, was, moved: this.moved, tree: this.tree, net: skin, leastMm: this.leastMm })) {
      this.why = 'crosses';
      this.sculptor.dropStroke();
      return false;
    }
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
    const { start, end, at } = this.sculptor.skin;
    for (const v of moved) for (let j = start[v]!; j < end[v]!; j++) this.moved.add((at[j]! / 3) | 0);
    return moved;
  }
  private both(dab: Dab, { mirror, radiusMm }: BrushHow): Dab[] {
    if (!mirror) return [dab];
    this.middle ??= middleOf(this.mesh, this.tree);
    // Right on the middle both sides are the same place.
    if (Math.abs(dab[1] - this.middle) < 0.1 * radiusMm) return [dab];
    const { x } = this.sculptor.skin, w: Vec3 = [0, 0, 0];
    for (let k = 0; k < 3; k++) this.sculptor.pointWay(x[3 * dab[0] + k]!).forEach((v, i) => { w[i]! += v; });
    const other = otherSide(dab, this.middle, radiusMm, (q, within) => { const t = this.nearNow(q, within, [-w[0], w[1], w[2]]); return t < 0 ? null : { triangle: t, at: q }; });
    return other ? [dab, [other[0], kept(other[1]), kept(other[2]), kept(other[3])]] : [dab];
  }
  /** The nearest triangle of the surface as it is now that faces this way, -1 when there is none so near. */
  private nearNow([x, y, z]: Vec3, within: number, way: Vec3): number {
    const { p, x: indices } = this.sculptor.skin, l = Math.sqrt(way[0] ** 2 + way[1] ** 2 + way[2] ** 2), at = [x, y, z];
    let best = within * within, found = -1;
    const look = (t: number): void => {
      const [a, b, c] = [3 * indices[3 * t]!, 3 * indices[3 * t + 1]!, 3 * indices[3 * t + 2]!];
      for (let k = 0; k < 3; k++) if (Math.min(p[a + k]!, p[b + k]!, p[c + k]!) > at[k]! + within || Math.max(p[a + k]!, p[b + k]!, p[c + k]!) < at[k]! - within) return;
      const d = toTriangle(p, a, b, c, x, y, z);
      if (d >= best) return;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!, n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      if (n[0]! * way[0] + n[1]! * way[1] + n[2]! * way[2] < this.apart.mirrorCos * l * Math.sqrt(n[0]! ** 2 + n[1]! ** 2 + n[2]! ** 2)) return;
      best = d;
      found = t;
    };
    this.tree.query(x - within, y - within, z - within, x + within, y + within, z + within, (t) => { if (!this.moved.has(t)) look(t); });
    for (const t of this.moved) look(t);
    return found;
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
/**
 * A model made fine enough to be brushed, and how fine; null when it is so already, or cannot be within `mostTriangles`. How many triangles come
 * out is counted before they are made: long thin ones give many more than their area says.
 */
export function fineWithin(mesh: Local, sizes: { fineMm: number; mostTriangles: number }): { mesh: Local; mm: number } | null {
  let mm = fineFor(mesh, sizes);
  if (mm === null || mesh.source.length > sizes.mostTriangles) return null;
  for (let tries = 0; tries < 60; tries++, mm = Math.ceil(125 * mm) / 100) {
    const made = divided(mesh, mm, sizes.mostTriangles);
    // So coarse that nothing is divided any more.
    if (made === mesh) return null;
    if (made) return { mesh: made, mm };
  }
  return null;
}
/** The same surface in triangles with no side longer than this. Each piece keeps the `source` of its triangle. */
export const madeFine = (mesh: Local, longMm: number): Local => divided(mesh, longMm, Infinity)!;
/** Null when that would be more triangles than `mostTriangles`; the very mesh when all are small enough. */
function divided(mesh: Local, longMm: number, mostTriangles: number): Local | null {
  let { positions: p, indices: x, source } = mesh;
  const most = longMm * longMm;
  // Each round halves every side that is too long, so a few are enough.
  for (let round = 0; round < 40; round++) {
    const near = neighboursOf(x, p.length / 3), middle = new Int32Array(x.length).fill(-1), next = (i: number): number => (i % 3 === 2 ? i - 2 : i + 1), n = p.length / 3;
    let points = 0, pieces = 0;
    for (let i = 0; i < x.length; i++) {
      if (middle[i]! >= 0) { pieces++; continue; }
      const a = 3 * x[i]!, b = 3 * x[next(i)]!;
      if ((p[a]! - p[b]!) ** 2 + (p[a + 1]! - p[b + 1]!) ** 2 + (p[a + 2]! - p[b + 2]!) ** 2 <= most) continue;
      const o = near[i]!;
      middle[i] = n + points;
      if (o >= 0) for (let j = 3 * o; j < 3 * o + 3; j++) if (x[j] === x[next(i)] && x[next(j)] === x[i]) middle[j] = n + points;
      points++;
      pieces++;
    }
    if (!points) { if (!round) return mesh; break; }
    if (source.length + pieces > mostTriangles) return null;
    const q = new Float32Array(p.length + 3 * points), y = new Uint32Array(x.length + 3 * pieces), of = new Int32Array(source.length + pieces);
    q.set(p);
    for (let i = 0; i < x.length; i++) if (middle[i]! >= 0) for (let k = 0; k < 3; k++) q[3 * middle[i]! + k] = (p[3 * x[i]! + k]! + p[3 * x[next(i)]! + k]!) / 2;
    let m = 0;
    const far = (a: number, b: number): number => (q[3 * a]! - q[3 * b]!) ** 2 + (q[3 * a + 1]! - q[3 * b + 1]!) ** 2 + (q[3 * a + 2]! - q[3 * b + 2]!) ** 2;
    for (let t = 0; t < source.length; t++) {
      const add = (a: number, b: number, c: number): void => { y[3 * m] = a; y[3 * m + 1] = b; y[3 * m + 2] = c; of[m++] = source[t]!; };
      const cut = [0, 1, 2].filter((k) => middle[3 * t + k]! >= 0);
      // Turned so that the sides that are cut come first; of two, the whole one last.
      const from = cut.length === 1 ? cut[0]! : cut.length === 2 ? ([0, 1, 2].find((k) => !cut.includes(k))! + 1) % 3 : 0, [a, b, c] = [0, 1, 2].map((k) => x[3 * t + ((from + k) % 3)]!) as [number, number, number], [d, e, f] = [0, 1, 2].map((k) => middle[3 * t + ((from + k) % 3)]!) as [number, number, number];
      if (!cut.length) add(a, b, c);
      else if (cut.length === 1) { add(a, d, c); add(d, b, c); }
      else if (cut.length === 3) { add(a, d, f); add(d, b, e); add(e, c, f); add(d, e, f); }
      else { add(d, b, e); if (far(a, e) <= far(d, c)) { add(a, d, e); add(a, e, c); } else { add(a, d, c); add(d, e, c); } }
    }
    [p, x, source] = [q, y, of];
  }
  return { ...mesh, positions: p, indices: x, source };
}

/**
 * What a loop drawn on the screen goes around: the triangles of a part that are seen inside it, as from the eye. Hidden ones, behind the
 * part or turned away, are not chosen; so a loop around a place under an ear takes that place and not the back of the head.
 *
 * Only the one part is looked at: another part standing in front of it hides nothing here.
 */
import { neighboursOf } from './regions';
import { toTriangle, TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[]): Vec3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};

export interface LoopSizes {
  /**
   * A pit of a rough place hides behind its own rim, or a side of it is turned away. Such a triangle inside the loop is part of the place
   * when it lies no more than this behind what is seen in front of it, mm, along the line from the eye...
   */
  pitMm: number;
  /** ...and no more than this share of the width of the loop there: a small loop takes no deep hole. */
  pitOfLoop: number;
  /** ...and is turned from the eye by no more than this, degrees. 90 is edge on; the back of a thin ear is at 180 and is never taken. */
  pitTurnDeg: number;
  /** A pit is taken in from its rim, a ring of triangles at a time, this many times. */
  pitRounds: number;
}
export const LOOP_SIZES: LoopSizes = { pitMm: 1.5, pitOfLoop: 0.25, pitTurnDeg: 120, pitRounds: 8 };

/** Lines from the eye through the inside of the loop, across and down, that look for what is seen first there. */
const LINES = 24;

/**
 * A point lies on a triangle when it is no further from it than this, mm, and this many steps of the numbers the part is stored in: the
 * middle of a piece of a divided triangle is on that triangle only as far as its rounding goes. The distance of the eye has no say in it,
 * so a thin plate close in front of a surface hides it from any distance.
 */
const ON_MM = 1e-4, ON_STEPS = 16, STEP = 2 ** -23;
/** A loop that covers less than this share of the box around it on the screen is a line, not a loop. */
const LEAST_OF_BOX = 1e-6;

type Flat = [number, number];
const turn = (a: Flat, b: Flat, c: Flat): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Whether two stretches cross. Touching ends do not count: others here see to those. */
const crossing = (a: Flat, b: Flat, c: Flat, d: Flat): boolean => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;

/** A loop drawn on the screen. `eye`: where the view is from, in the part's own place. `ways`: from the eye through each point of the loop, in order. The loop closes itself from its last point to its first. */
export class DrawnLoop {
  /** The loop on a screen across its middle, one unit from the eye. */
  private readonly loop: Flat[] = [];
  private readonly c: Vec3;
  private readonly u: Vec3;
  private readonly v: Vec3;
  private readonly lo: Flat = [Infinity, Infinity];
  private readonly hi: Flat = [-Infinity, -Infinity];

  /** A loop with a way that cannot be drawn on the screen across its middle, or one that goes around nothing, is refused whole. */
  constructor(private readonly eye: Vec3, ways: readonly Vec3[]) {
    const refuse: () => never = () => { throw new MeshError('bad-pick', 'The loop could not be read. Draw it again around the place, in one go.'); };
    const sum = ways.reduce<number[]>((s, w) => { const d = unit(w); return [s[0]! + d[0], s[1]! + d[1], s[2]! + d[2]]; }, [0, 0, 0]);
    // Ways that point against each other have no middle.
    if (ways.length < 3 || !eye.every(Number.isFinite) || !(Math.hypot(...sum) > 1e-6)) refuse();
    this.c = unit(sum);
    this.u = unit(cross(this.c, Math.abs(this.c[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    this.v = cross(this.c, this.u);
    for (const w of ways) {
      // One way that points back, or is no number, spoils the loop: left out, the loop would be another than was drawn.
      const q = this.flat(unit(w));
      if (!q || !Number.isFinite(q[0]) || !Number.isFinite(q[1])) refuse();
      this.loop.push(q);
    }
    for (const q of this.loop) for (let k = 0; k < 2; k++) {
      this.lo[k] = Math.min(this.lo[k]!, q[k]!);
      this.hi[k] = Math.max(this.hi[k]!, q[k]!);
    }
    // Twice what it goes around, measured from a corner of its box so that a small loop far from the middle loses nothing to rounding.
    let twice = 0;
    for (let i = 0, j = this.loop.length - 1; i < this.loop.length; j = i++) twice += (this.loop[j]![0] - this.lo[0]) * (this.loop[i]![1] - this.lo[1]) - (this.loop[i]![0] - this.lo[0]) * (this.loop[j]![1] - this.lo[1]);
    if (!(Math.abs(twice) > 2 * LEAST_OF_BOX * (this.hi[0] - this.lo[0]) * (this.hi[1] - this.lo[1]))) refuse();
  }

  /** How wide the loop is, mm, for something this far from the eye: the lesser of across and down. */
  private width(far: number): number {
    return far * Math.min(this.hi[0] - this.lo[0], this.hi[1] - this.lo[1]);
  }

  /** Where a direction from the eye is on the screen; null behind the eye. */
  private flat(d: readonly number[]): Flat | null {
    const along = dot(d, this.c);
    return along > 1e-9 ? [dot(d, this.u) / along, dot(d, this.v) / along] : null;
  }
  /** Where a point of the part is on the screen. */
  private at(p: Float32Array, i: number): Flat | null {
    return this.flat([p[i]! - this.eye[0], p[i + 1]! - this.eye[1], p[i + 2]! - this.eye[2]]);
  }
  private inside([px, py]: Flat): boolean {
    if (px < this.lo[0] || px > this.hi[0] || py < this.lo[1] || py > this.hi[1]) return false;
    const loop = this.loop;
    let yes = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [xi, yi] = loop[i]!, [xj, yj] = loop[j]!;
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) yes = !yes;
    }
    return yes;
  }

  /**
   * Whether any of a triangle lies under the loop on the screen, seen or not. A large triangle can reach under a small loop with its middle
   * far outside.
   */
  touches({ positions: p, indices: x }: TriMesh, t: number): boolean {
    const a = this.at(p, 3 * x[3 * t]!), b = this.at(p, 3 * x[3 * t + 1]!), c = this.at(p, 3 * x[3 * t + 2]!);
    if (!a || !b || !c) return false;
    for (let k = 0; k < 2; k++) if (Math.min(a[k]!, b[k]!, c[k]!) > this.hi[k]! || Math.max(a[k]!, b[k]!, c[k]!) < this.lo[k]!) return false;
    if (this.inside(a) || this.inside(b) || this.inside(c)) return true;
    const way = Math.sign(turn(a, b, c)), loop = this.loop;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const q = loop[i]!, r = loop[j]!;
      // A point of the loop in the triangle, or a side of the loop across a side of the triangle.
      if (way && way * turn(a, b, q) >= 0 && way * turn(b, c, q) >= 0 && way * turn(c, a, q) >= 0) return true;
      if (crossing(a, b, q, r) || crossing(b, c, q, r) || crossing(c, a, q, r)) return true;
    }
    return false;
  }

  /**
   * The triangles that are seen first along lines from the eye through the loop and through its inside. They are found also where the
   * triangles are much larger than the loop, and none of their middles lies in it. `tree`: of the part.
   */
  first(tree: TriTree): Set<number> {
    const out = new Set<number>(), loop = this.loop;
    const step = Math.max(this.hi[0] - this.lo[0], this.hi[1] - this.lo[1]) / LINES || 1;
    const look = ([a, b]: Flat): void => {
      const way = unit([0, 1, 2].map((k) => this.c[k]! + a * this.u[k]! + b * this.v[k]!));
      let best = -1, least = Infinity;
      tree.ray(this.eye, way, (t, distance) => { if (distance < least) [best, least] = [t, distance]; });
      if (best >= 0) out.add(best);
    };
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const q = loop[i]!, r = loop[j]!, parts = Math.max(1, Math.ceil(Math.hypot(q[0] - r[0], q[1] - r[1]) / step));
      for (let k = 0; k < parts; k++) look([q[0] + ((r[0] - q[0]) * k) / parts, q[1] + ((r[1] - q[1]) * k) / parts]);
    }
    for (let i = 0; i < LINES; i++) for (let j = 0; j < LINES; j++) {
      const q: Flat = [this.lo[0] + (i + 0.5) * step, this.lo[1] + (j + 0.5) * step];
      if (this.inside(q)) look(q);
    }
    return out;
  }

  /**
   * A 1 for each triangle whose middle is seen inside the loop, and for the pits between them (see `LoopSizes`). `tree`: of the same
   * surface; its triangles may be others, such as those of the part before it was divided.
   *
   * Seen is what nothing lies in front of, on the line from the eye to its middle. The surface at the middle itself is told from what
   * lies in front by where it is, not by how far it is from the eye: see `ON_MM`.
   */
  seen(mesh: TriMesh, tree?: TriTree, sizes: Partial<LoopSizes> = {}): Uint8Array {
    const s = { ...LOOP_SIZES, ...sizes }, { positions: p, indices: x } = mesh, n = x.length / 3, out = new Uint8Array(n), eye = this.eye;
    const near = tree ?? new TriTree(p, x), q = near.pos, y = near.idx, least = Math.cos((s.pitTurnDeg * Math.PI) / 180), pits = s.pitRounds >= 1;
    let size = 0;
    for (let i = 0; i < q.length; i++) size = Math.max(size, Math.abs(q[i]!));
    const on = (ON_MM + ON_STEPS * STEP * size) ** 2;
    // Shallow ones that are hidden or turned away, each with its own triangle in the tree and the one that hides it; -1 for none.
    const held: number[] = [], own: number[] = [], hides: number[] = [];
    for (let t = 0; t < n; t++) {
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!;
      const mx = (p[a]! + p[b]! + p[k]!) / 3, my = (p[a + 1]! + p[b + 1]! + p[k + 1]!) / 3, mz = (p[a + 2]! + p[b + 2]! + p[k + 2]!) / 3;
      const d: Vec3 = [mx - eye[0], my - eye[1], mz - eye[2]], at = this.flat(d);
      if (!at || !this.inside(at)) continue;
      const normal = cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[k]! - p[a]!, p[k + 1]! - p[a + 1]!, p[k + 2]! - p[a + 2]!]);
      // How far it is turned towards the eye: 1 is full face, 0 edge on. A triangle of no area is turned nowhere, and is left out.
      const far = Math.hypot(...d), facing = -dot(normal, d) / (Math.hypot(...normal) * far);
      if (!(facing >= least)) continue;
      // What is in front of it, and how far in front. A triangle the middle lies on is the surface there itself, and hides nothing.
      let first = far, by = -1, self = tree ? -1 : t, nearest = Infinity;
      near.ray(eye, [d[0] / far, d[1] / far, d[2] / far], (h, distance) => {
        if (!(distance < first) && !pits) return;
        const off = toTriangle(q, 3 * y[3 * h]!, 3 * y[3 * h + 1]!, 3 * y[3 * h + 2]!, mx, my, mz);
        if (off > on) { if (distance < first) [first, by] = [distance, h]; }
        else if (tree && off < nearest) [self, nearest] = [h, off];
      }, far);
      if (facing > 0 && by < 0) out[t] = 1;
      else if (pits && far - first <= Math.min(s.pitMm, s.pitOfLoop * this.width(far))) {
        held.push(t);
        own.push(self);
        hides.push(by);
      }
    }
    if (!held.length) return out;
    // A pit hides behind its own rim. What another piece of the part hides, such as a plate that lies close over it, is no pit of the place.
    const piece = hides.some((h) => h >= 0) ? this.pieces(near, s.pitOfLoop) : null, pit = held.filter((_, i) => hides[i]! < 0 || (own[i]! >= 0 && piece!(own[i]!) >= 0 && piece!(own[i]!) === piece!(hides[i]!)));
    if (!pit.length) return out;
    // With two of the three triangles beside it chosen, a shallow one is in a pit of the place and not on another side of the part.
    const beside = neighboursOf(x, p.length / 3);
    for (let round = 0, more = true; more && round < s.pitRounds; round++) {
      more = false;
      for (const t of pit) {
        if (out[t]) continue;
        let chosen = 0;
        for (let k = 0; k < 3; k++) if (beside[3 * t + k]! >= 0 && out[beside[3 * t + k]!]) chosen++;
        if (chosen < 2) continue;
        out[t] = 1;
        more = true;
      }
    }
    return out;
  }

  /**
   * Which piece of the surface under the loop a triangle belongs to: triangles have one number when the surface goes from one to the
   * other without leaving the loop and a border around it, `border` of its size. -1 outside. Two shells have two numbers, and so have two
   * sides of the part that only meet far from the loop.
   */
  private pieces({ pos: p, idx: x }: TriTree, border: number): (t: number) => number {
    const { eye, c, u, v } = this, n = p.length / 3, lo = [0, 1].map((k) => this.lo[k]! - border * (this.hi[k]! - this.lo[k]!)), hi = [0, 1].map((k) => this.hi[k]! + border * (this.hi[k]! - this.lo[k]!));
    // Where each point is on the screen, as far as the box of the loop goes: 1 left of it or below, 2 right or above, for across and down.
    const side = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const dx = p[3 * i]! - eye[0], dy = p[3 * i + 1]! - eye[1], dz = p[3 * i + 2]! - eye[2], along = dx * c[0] + dy * c[1] + dz * c[2];
      if (!(along > 1e-9)) { side[i] = 15; continue; }
      const a = (dx * u[0] + dy * u[1] + dz * u[2]) / along, b = (dx * v[0] + dy * v[1] + dz * v[2]) / along;
      side[i] = (a < lo[0]! ? 1 : a > hi[0]! ? 2 : 0) | (b < lo[1]! ? 4 : b > hi[1]! ? 8 : 0);
    }
    // Triangles that reach into the box, joined across the sides they share.
    const root = new Map<number, number>(), open = new Map<number, number>();
    const find = (t: number): number => { let r = t; while (root.get(r)! !== r) r = root.get(r)!; for (let w = t; w !== r; ) { const up = root.get(w)!; root.set(w, r); w = up; } return r; };
    for (let t = 0; t < x.length / 3; t++) {
      if (side[x[3 * t]!]! & side[x[3 * t + 1]!]! & side[x[3 * t + 2]!]!) continue;
      root.set(t, t);
      for (let k = 0; k < 3; k++) {
        const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, other = open.get(b * n + a);
        if (other === undefined) open.set(a * n + b, t);
        else root.set(find(t), find(other));
      }
    }
    return (t) => (root.has(t) ? find(t) : -1);
  }
}

/**
 * `eye`: where the view is from, in the part's own place. `ways`: from the eye through each point of the loop, in order. Gives a 1 for each
 * triangle whose middle is seen inside the loop. The loop closes itself from its last point to its first. Triangles much larger than the
 * loop are chosen whole or not at all: `smoothArea` takes the loop itself and divides them first.
 */
export function insideLoop(mesh: TriMesh, eye: Vec3, ways: readonly Vec3[], tree?: TriTree, sizes?: Partial<LoopSizes>): Uint8Array {
  return new DrawnLoop(eye, ways).seen(mesh, tree, sizes);
}

/**
 * What a loop drawn on the screen goes around: the triangles of a part that are seen inside it, as from the eye. Hidden ones, behind the
 * part or turned away, are not chosen; so a loop around a place under an ear takes that place and not the back of the head.
 *
 * Only the one part is looked at: another part standing in front of it hides nothing here.
 */
import { neighboursOf } from './regions';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';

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

  constructor(private readonly eye: Vec3, ways: readonly Vec3[]) {
    this.c = unit(ways.reduce<number[]>((s, w) => { const d = unit(w); return [s[0]! + d[0], s[1]! + d[1], s[2]! + d[2]]; }, [0, 0, 0]));
    this.u = unit(cross(this.c, Math.abs(this.c[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    this.v = cross(this.c, this.u);
    for (const w of ways) {
      const q = this.flat(w);
      if (q) this.loop.push(q);
    }
    if (this.loop.length < 3) this.loop.length = 0;
    for (const q of this.loop) for (let k = 0; k < 2; k++) {
      this.lo[k] = Math.min(this.lo[k]!, q[k]!);
      this.hi[k] = Math.max(this.hi[k]!, q[k]!);
    }
  }

  /** Whether it goes around anything at all. */
  get drawn(): boolean {
    return this.loop.length > 0;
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
    if (!a || !b || !c || !this.drawn) return false;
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
    if (!this.drawn) return out;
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
   */
  seen(mesh: TriMesh, tree?: TriTree, sizes: Partial<LoopSizes> = {}): Uint8Array {
    const s = { ...LOOP_SIZES, ...sizes }, { positions: p, indices: x } = mesh, n = x.length / 3, out = new Uint8Array(n), eye = this.eye;
    if (!this.drawn) return out;
    const near = tree ?? new TriTree(p, x), held: number[] = [], least = Math.cos((s.pitTurnDeg * Math.PI) / 180);
    for (let t = 0; t < n; t++) {
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, k = 3 * x[3 * t + 2]!;
      const m: Vec3 = [(p[a]! + p[b]! + p[k]!) / 3, (p[a + 1]! + p[b + 1]! + p[k + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[k + 2]!) / 3];
      const d: Vec3 = [m[0] - eye[0], m[1] - eye[1], m[2] - eye[2]], q = this.flat(d);
      if (!q || !this.inside(q)) continue;
      const normal = cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[k]! - p[a]!, p[k + 1]! - p[a + 1]!, p[k + 2]! - p[a + 2]!]);
      // How far it is turned towards the eye: 1 is full face, 0 edge on. A triangle of no area is turned nowhere, and is left out.
      const far = Math.hypot(...d), facing = -dot(normal, d) / (Math.hypot(...normal) * far);
      if (!(facing >= least)) continue;
      // What is in front of it, and how far in front. The surface at the triangle itself is no nearer than the slack.
      const way = unit(d), slack = 0.02 + 1e-4 * far;
      let first = far;
      near.ray(eye, way, (_, distance) => { if (distance < far - slack && distance < first) first = distance; }, far);
      if (facing > 0 && first === far) out[t] = 1;
      else if (far - first <= Math.min(s.pitMm, s.pitOfLoop * this.width(far))) held.push(t);
    }
    if (!held.length || s.pitRounds < 1) return out;
    // With two of the three triangles beside it chosen, a shallow one is in a pit of the place and not on another side of the part.
    const beside = neighboursOf(x, p.length / 3);
    for (let round = 0, more = true; more && round < s.pitRounds; round++) {
      more = false;
      for (const t of held) {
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
}

/**
 * `eye`: where the view is from, in the part's own place. `ways`: from the eye through each point of the loop, in order. Gives a 1 for each
 * triangle whose middle is seen inside the loop. The loop closes itself from its last point to its first. Triangles much larger than the
 * loop are chosen whole or not at all: `smoothArea` takes the loop itself and divides them first.
 */
export function insideLoop(mesh: TriMesh, eye: Vec3, ways: readonly Vec3[], tree?: TriTree, sizes?: Partial<LoopSizes>): Uint8Array {
  return new DrawnLoop(eye, ways).seen(mesh, tree, sizes);
}

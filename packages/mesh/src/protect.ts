/**
 * Places of a model that no tool may move or recolour. They are known by where they lie, not by the numbers of their triangles: what is protected
 * never moves, so it is found again on whatever a step made of the model, also when its triangles were divided. Knows nothing of a screen.
 */
import { BrushSkin } from './brushSkin';
import type { Local } from './cut';
import { netOf } from './folds';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { likeOf, type TriMesh, type Vec3 } from './types';

/** On the surface, mm: points are kept as 32-bit numbers, and halving a side rounds them. */
const ON_MM = 1e-3;
/** Facing the same way: the cosine of what lies between two of them. */
const SAME_WAY = 0.99;

const wayOf = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 | null => {
  const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
  const n: Vec3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
  return l > 1e-9 ? (n.map((w) => w / l) as Vec3) : null;
};

/** Triangles by the places of their points: three numbers for each point, three points for each triangle. */
export interface Pieces { points: number[]; corners: number[] }

export class Protection {
  /** The protected triangles alone, and which they are in the model they were protected on. */
  private readonly own: TriMesh;
  private readonly which: number[] = [];
  private readonly tree: TriTree;
  private readonly found = new WeakMap<TriMesh, Int32Array>();
  private readonly marked = new WeakMap<TriMesh, Uint8Array>();

  constructor(private readonly mesh: Local, faces: ArrayLike<number>, pieces?: Pieces | null) {
    const corners: number[] = [];
    for (let t = 0; t < mesh.source.length; t++) if (faces[t]) { this.which.push(t); corners.push(mesh.indices[3 * t]!, mesh.indices[3 * t + 1]!, mesh.indices[3 * t + 2]!); }
    let { positions } = mesh;
    if (pieces?.corners.length) {
      const { points, corners: at } = pieces, n = positions.length / 3, on = new TriTree(positions, mesh.indices);
      positions = new Float32Array(positions.length + points.length);
      positions.set(mesh.positions);
      positions.set(points, mesh.positions.length);
      for (let i = 0; i < at.length; i += 3) {
        const middle = [0, 1, 2].map((k) => (points[3 * at[i]! + k]! + points[3 * at[i + 1]! + k]! + points[3 * at[i + 2]! + k]!) / 3) as Vec3, t = on.nearestTriangle(...middle, 5 * ON_MM);
        // Of another model: nothing of it is there.
        if (t < 0) continue;
        this.which.push(t);
        corners.push(n + at[i]!, n + at[i + 1]!, n + at[i + 2]!);
      }
    }
    this.own = { positions, indices: Uint32Array.from(corners) };
    this.tree = new TriTree(this.own.positions, this.own.indices);
  }
  get none(): boolean { return !this.which.length; }

  /** For each triangle of a model the protected one it is, or is a piece of; -1 for all others. */
  within(mesh: TriMesh): Int32Array {
    const had = this.found.get(mesh);
    if (had) return had;
    const { positions: p, indices: x } = mesh, out = new Int32Array(x.length / 3).fill(-1);
    if (!this.none) for (let t = 0; t < out.length; t++) {
      const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], near = this.tree.nearestTriangle((p[a]! + p[b]! + p[c]!) / 3, (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3, ON_MM);
      if (near < 0) continue;
      // All three corners as well: a large triangle can come through a protected place.
      if (![a, b, c].every((v) => this.tree.nearest(p[v]!, p[v + 1]!, p[v + 2]!, 2 * ON_MM) < ON_MM)) continue;
      const m = wayOf(mesh, t), n = wayOf(this.own, near);
      if (!m || !n || m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > SAME_WAY) out[t] = this.which[near]!;
    }
    this.found.set(mesh, out);
    return out;
  }
  /** A 1 for each protected triangle of a model, and for each larger one with something protected on it: it cannot move and leave that as it is. */
  faces(mesh: TriMesh): Uint8Array {
    const had = this.marked.get(mesh);
    if (had) return had;
    const out = Uint8Array.from(this.within(mesh), (t) => (t >= 0 ? 1 : 0));
    if (!this.allOn(mesh)) {
      const tree = new TriTree(mesh.positions, mesh.indices);
      this.eachMiddle((x, y, z, t) => { const on = tree.nearestTriangle(x, y, z, ON_MM); if (on >= 0 && this.facesAs(mesh, on, t)) out[on] = 1; });
    }
    this.marked.set(mesh, out);
    return out;
  }
  /** Whether all of it is on that model as triangles of their own, none a part of a larger one. */
  allOn(mesh: TriMesh): boolean {
    const own = this.within(mesh), area = (m: TriMesh, on: (t: number) => boolean): number => { let sum = 0; for (let t = 0; t < m.indices.length / 3; t++) if (on(t)) sum += triangleArea(m.positions, m.indices, t); return sum; }, all = area(this.own, () => true);
    return all - area(mesh, (t) => own[t]! >= 0) <= 1e-6 * all;
  }
  /** What of it lies on larger triangles of a model and is none of their own there; null when all of it is. To be saved beside the numbers of the others. */
  pieces(mesh: TriMesh): Pieces | null {
    if (this.allOn(mesh)) return null;
    const tree = new TriTree(mesh.positions, mesh.indices), whole = this.within(mesh), { positions: p, indices: x } = this.own, number = new Map<number, number>(), points: number[] = [], corners: number[] = [];
    this.eachMiddle((a, b, c, t) => {
      const on = tree.nearestTriangle(a, b, c, ON_MM);
      if (on < 0 || whole[on]! >= 0 || !this.facesAs(mesh, on, t)) return;
      for (let k = 0; k < 3; k++) {
        const v = x[3 * t + k]!;
        let i = number.get(v);
        if (i === undefined) { number.set(v, (i = number.size)); for (let q = 0; q < 3; q++) points.push(Math.round(1e5 * p[3 * v + q]!) / 1e5); }
        corners.push(i);
      }
    });
    return corners.length ? { points, corners } : null;
  }
  points(mesh: TriMesh): Uint8Array { return pointsOf(mesh, this.faces(mesh)); }
  /** Whether all that is protected is still there on a model as it was: the skin where it was, and in the colours it had. */
  heldBy(made: Local): boolean {
    if (this.none) return true;
    const tree = new TriTree(made.positions, made.indices), { positions: p, indices: x } = this.own, like = (s: number): number => (s < -1 ? likeOf(s) : s), on = (v: number): boolean => tree.nearest(p[v]!, p[v + 1]!, p[v + 2]!, 2 * ON_MM) < 2 * ON_MM;
    let held = true;
    this.eachMiddle((a, b, c, t) => {
      if (!held) return;
      const at = tree.nearestTriangle(a, b, c, 2 * ON_MM);
      held = at >= 0 && this.facesAs(made, at, t) && like(made.source[at]!) === like(this.mesh.source[this.which[t]!]!) && [0, 1, 2].every((k) => on(3 * x[3 * t + k]!));
    });
    return held;
  }
  private eachMiddle(go: (x: number, y: number, z: number, t: number) => void): void {
    const { positions: p, indices: x } = this.own, at = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
    for (let t = 0; t < x.length / 3; t++) go(at(t, 0), at(t, 1), at(t, 2), t);
  }
  private facesAs(mesh: TriMesh, t: number, own: number): boolean { const m = wayOf(mesh, t), n = wayOf(this.own, own); return !m || !n || m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > SAME_WAY; }
  /** A model that was recoloured, with the protected places in the colours they had. */
  coloursBack(made: Local): Local {
    const of = this.within(made), source = made.source.map((s, t) => (of[t]! >= 0 ? this.mesh.source[of[t]!]! : s));
    const mesh = { ...made, source };
    this.found.set(mesh, of);
    return mesh;
  }
}

/**
 * The same surface with the large triangles that something protected lies on divided, so far that it has triangles of its own there. They are always
 * halved across the longest side, as a brush does it, so that what a brush made of a large triangle comes out again. `leastMm`: smaller ones are left
 * as they are, and stay as a whole. The very mesh when there is nothing to divide. `source` is that of the triangle each one was a part of.
 */
export function fittedTo(mesh: Local, guard: Protection | null | undefined, leastMm: number): Local {
  if (!guard || guard.none || guard.allOn(mesh)) return mesh;
  const n = mesh.positions.length / 3, skin = new BrushSkin(mesh, netOf(mesh), new Uint8Array(n), new Float32Array(n), new Uint8Array(n)), least = leastMm * leastMm;
  let look = new Set<number>();
  { const own = guard.within(mesh); guard.faces(mesh).forEach((v, t) => { if (v && own[t]! < 0) look.add(t); }); }
  skin.tell = ([t, , o]) => { look.add(t); look.add(skin.triangles - 1); if (o >= 0) { look.add(o); look.add(skin.triangles - 2); } };
  for (let round = 0; round < 80 && look.size && skin.halved < 1e6; round++) {
    const list = [...look], some: TriMesh = { positions: skin.p.subarray(0, 3 * skin.points), indices: Uint32Array.from(list.flatMap((t) => [skin.x[3 * t]!, skin.x[3 * t + 1]!, skin.x[3 * t + 2]!])) }, own = guard.within(some), all = guard.faces(some);
    look = new Set();
    list.forEach((t, i) => { if (all[i] && own[i]! < 0 && skin.side2(t, skin.longest(t)) > least && skin.halveLongest(t) && !look.has(t)) look.add(t); });
  }
  return { ...mesh, positions: skin.p.slice(0, 3 * skin.points), indices: skin.x.slice(0, 3 * skin.triangles), source: skin.of.slice(0, skin.triangles) };
}

/** A 1 for each point of these triangles. */
export function pointsOf({ positions, indices: x }: TriMesh, faces: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(positions.length / 3);
  for (let t = 0; t < x.length / 3; t++) if (faces[t]) for (let k = 0; k < 3; k++) out[x[3 * t + k]!] = 1;
  return out;
}
/** Whether two models of one shape are painted the same, however their triangles are divided. */
export function samePaint(a: Local, b: Local): boolean {
  const mm2 = new Map<number, number>();
  for (const [m, s] of [[a, 1], [b, -1]] as const) for (let t = 0; t < m.source.length; t++) mm2.set(m.source[t]!, (mm2.get(m.source[t]!) ?? 0) + s * triangleArea(m.positions, m.indices, t));
  return [...mm2.values()].every((v) => Math.abs(v) < 1e-5);
}

/** Triangles as stretches, to be saved in a step: the first of each and how many there are. */
export function stretches(faces: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let t = 0; t < faces.length; t++) if (faces[t]) { if (out.length && out.at(-2)! + out.at(-1)! === t) out[out.length - 1]!++; else out.push(t, 1); }
  return out;
}
export function fromStretches(list: readonly number[], triangles: number): Uint8Array {
  const out = new Uint8Array(triangles);
  for (let i = 0; i < list.length; i += 2) out.fill(1, list[i]!, list[i]! + list[i + 1]!);
  return out;
}

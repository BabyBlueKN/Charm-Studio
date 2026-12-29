/**
 * "Support here" and "no support here", painted on one part of the list as it lies on the plate (W-83 d). Works on the triangles that go into the file, so what is painted is what
 * Bambu Studio gets. What a part was painted with belongs to its triangles: it stays when the plates are arranged again, and when the part is turned.
 */
import { supportPaintDefaults } from '@charm-studio/defaults';
import { paintDab, paintPieces, paintStates, renumberPaint } from '@charm-studio/io';
import { connect, neighboursOf, TriTree } from '@charm-studio/mesh';

type P = [number, number, number];
export type Marks = ReadonlyMap<number, string>;
/** What the brush does. */
export type SupportBrush = 'here' | 'none' | 'off';
const STATE = { off: 0, here: 1, none: 2 } as const;
interface Mesh { positions: ArrayLike<number>; indices: ArrayLike<number> }
/** To draw: the painted places, green where support comes and red where none may, one colour for each corner. */
export interface PaintedShape { positions: Float32Array; indices: Uint32Array; tint: Float32Array; edge: Float32Array }

/** Whether any of it asks for support. */
export const asksSupport = (marks: Marks): boolean => [...new Set(marks.values())].some((m) => paintStates(m, 2)!.includes(1));
/** Support only where it is painted: everything else is kept free of it. */
export function onlyPainted(marks: Marks, triangles: number): Map<number, string> {
  const turned = new Map<string, string>(), of = (m: string): string => { let k = turned.get(m); if (k === undefined) turned.set(m, (k = renumberPaint(m, [2, 1, 2]))); return k; };
  return new Map(Array.from({ length: triangles }, (_, t) => { const m = marks.get(t); return [t, m ? of(m) : '8'] as const; }));
}
/** How far each triangle looks down: 1 is level, 0 upright. Negative: it looks up, or lies on the plate. */
export function lookingDown({ positions: p, indices: x }: Mesh): { down: Float32Array; areas: Float32Array } {
  const n = x.length / 3, down = new Float32Array(n), areas = new Float32Array(n);
  let low = Infinity;
  for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]!);
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as P, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as P;
    const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as P, long = Math.hypot(...w);
    areas[t] = long / 2;
    down[t] = !long || Math.min(p[a + 2]!, p[b + 2]!, p[c + 2]!) < low + supportPaintDefaults.onPlateMm ? -1 : -w[2] / long;
  }
  return { down, areas };
}
/** Where the slicer would put support by itself: 1 for each triangle that hangs over more than its limit. */
export function hangs(mesh: Mesh, deg: number): Uint8Array { const { down } = lookingDown(mesh), flat = Math.cos((deg * Math.PI) / 180); return Uint8Array.from(down, (d) => (d > flat ? 1 : 0)); }

export class SupportPaint {
  private readonly tree: TriTree;
  private readonly p: Float32Array;
  private readonly x: Uint32Array;
  private readonly was: Map<number, string>[] = [];
  marks: Map<number, string>;
  constructor(mesh: Mesh, marks: Marks) {
    this.p = Float32Array.from(mesh.positions); this.x = Uint32Array.from(mesh.indices);
    this.tree = new TriTree(this.p, this.x);
    this.marks = new Map(marks);
  }
  get steps(): number { return this.was.length; }
  private at(t: number): [P, P, P] { return [0, 1, 2].map((k) => { const v = 3 * this.x[3 * t + k]!; return [this.p[v]!, this.p[v + 1]!, this.p[v + 2]!]; }) as [P, P, P]; }
  private keep(): void { this.was.push(new Map(this.marks)); if (this.was.length > supportPaintDefaults.undo) this.was.shift(); }
  /** One stroke, as the eye and the ways from it. Only faces that look to the eye are painted. False: it met nothing. */
  stroke(eye: P, ways: readonly P[], radiusMm: number, how: SupportBrush): boolean {
    const D = supportPaintDefaults, dabs: { at: P; way: P }[] = [];
    for (const way of ways) {
      let far = Infinity;
      this.tree.ray(eye, way, (_, d) => { if (d > 0 && d < far) far = d; });
      if (far === Infinity) continue;
      const at = eye.map((v, k) => v + far * way[k]!) as P, last = dabs.at(-1);
      if (!last || Math.hypot(at[0] - last.at[0], at[1] - last.at[1], at[2] - last.at[2]) >= D.apartShare * radiusMm) dabs.push({ at, way });
    }
    if (!dabs.length) return false;
    this.keep();
    for (const { at, way } of dabs) {
      const near: number[] = [];
      this.tree.query(at[0] - radiusMm, at[1] - radiusMm, at[2] - radiusMm, at[0] + radiusMm, at[1] + radiusMm, at[2] + radiusMm, (t) => near.push(t));
      for (const t of near) {
        const c = this.at(t), [a, b, d] = c, u = [0, 1, 2].map((k) => b[k]! - a[k]!), v = [0, 1, 2].map((k) => d[k]! - a[k]!);
        if ((u[1]! * v[2]! - u[2]! * v[1]!) * way[0] + (u[2]! * v[0]! - u[0]! * v[2]!) * way[1] + (u[0]! * v[1]! - u[1]! * v[0]!) * way[2] >= 0) continue;
        const next = paintDab(this.marks.get(t), c, at, radiusMm, STATE[how], D.leastMm);
        if (next) this.marks.set(t, next); else this.marks.delete(t);
      }
    }
    return true;
  }
  /** The triangles beside each one, three for each, -1 for none. Points are joined by their place first, as a mesh has some of them more than once. */
  private beside(): Int32Array {
    if (this.sides) return this.sides;
    const { positions, indices, source } = connect({ positions: this.p, indices: this.x }), near = neighboursOf(indices, positions.length / 3), out = new Int32Array(this.x.length).fill(-1);
    for (let i = 0; i < near.length; i++) if (near[i]! >= 0) out[3 * source[Math.floor(i / 3)]! + (i % 3)] = source[near[i]!]!;
    return (this.sides = out);
  }
  private sides: Int32Array | null = null;
  private normal(t: number): P | null {
    const [a, b, c] = this.at(t), u = [0, 1, 2].map((k) => b[k]! - a[k]!) as P, v = [0, 1, 2].map((k) => c[k]! - a[k]!) as P;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as P, long = Math.hypot(...n);
    return long ? (n.map((q) => q / long) as P) : null;
  }
  /**
   * The whole face under a click: from there on over the sides of its triangles, as long as it bends only a little from one to the next and does not turn far away from where it
   * was clicked. `hidden`: it ends where the hidden faces do. One step. False: the click met nothing.
   */
  area(eye: P, way: P, how: SupportBrush, hidden?: ArrayLike<number>): boolean {
    const D = supportPaintDefaults, cos = (deg: number): number => Math.cos((deg * Math.PI) / 180), dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let far = Infinity, start = -1;
    this.tree.ray(eye, way, (t, d) => { if (d > 0 && d < far) { far = d; start = t; } });
    const first = start < 0 ? null : this.normal(start);
    if (!first) return false;
    const beside = this.beside(), bend = cos(D.areaBendDeg), turn = cos(D.areaTurnDeg), found = new Map<number, P>([[start, first]]), mark = { off: null, here: '4', none: '8' }[how];
    for (const [t, n] of found) for (let k = 0; k < 3; k++) {
      const o = beside[3 * t + k]!;
      if (o < 0 || found.has(o) || (hidden && !hidden[o] !== !hidden[start])) continue;
      // A triangle without an area has no side it looks to: it is gone over.
      const m = this.normal(o) ?? n;
      if (dot(n, m) >= bend && dot(first, m) >= turn) found.set(o, m);
    }
    this.keep();
    for (const t of found.keys()) if (mark) this.marks.set(t, mark); else this.marks.delete(t);
    return true;
  }
  /** No support where the part shows: only its hidden faces may have some. */
  onlyHidden(hidden: ArrayLike<number>): void {
    this.keep();
    const { down } = lookingDown({ positions: this.p, indices: this.x });
    for (let t = 0; t < down.length; t++) if (!hidden[t] && down[t]! > 0) this.marks.set(t, '8');
  }
  clear(): void { if (this.marks.size) { this.keep(); this.marks = new Map(); } }
  undo(): void { const m = this.was.pop(); if (m) this.marks = m; }
  /** The painted places. */
  shape(): PaintedShape {
    const at: number[] = [], tint: number[] = [], { here, none } = supportPaintDefaults.tints;
    for (const [t, m] of this.marks) {
      const c = this.at(t);
      for (const { corners, state } of paintPieces(m, 2)!) {
        if (!state) continue;
        for (const s of corners) { for (let k = 0; k < 3; k++) at.push(s[0] * c[0][k]! + s[1] * c[1][k]! + s[2] * c[2][k]!); tint.push(...(state === 1 ? here : none)); }
      }
    }
    return { positions: Float32Array.from(at), indices: Uint32Array.from({ length: at.length / 3 }, (_, i) => i), tint: Float32Array.from(tint), edge: new Float32Array(0) };
  }
}

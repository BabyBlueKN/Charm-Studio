/**
 * Brushes that change the shape of a model by hand (owner, 2026-12-26: "quickly repair 3D models and make changes"). Points of the surface are
 * moved, none is added or taken away, so a closed model stays closed and every triangle keeps its colour. A stroke is a row of dabs; each dab
 * works on the skin round its middle that can be reached without crossing a held line (`folds.ts`), least at its edge.
 *
 *  - Smooth: bumps go, and the round of the surface stays. What a point stands out of those beside it is taken away, less what they all stand
 *    out by further round: a ball or a finger does not get thinner.
 *  - Fill: skin that lies lower than the surface round it (the bent sheet that fits it best) comes up to it, and nothing goes down.
 *  - Puff, press: up or down along the surface.
 *  - Flatten: to the flat sheet that fits best.
 *  - Sharpen: the calm surface on the two sides of a fold is carried on until it meets, and the worn points between go there. It goes over the
 *    fold and moves only what lies beside one.
 *  - Move: what is held goes along with the pointer, less towards the edge.
 *
 * No triangle is ever turned over: points that would do that stay where they were. Only sums, products and roots are used, so that a saved
 * stroke comes out the same in every browser.
 */
import { type Folds, type Net } from './folds';
import type { TriMesh, Vec3 } from './types';

export type BrushKind = 'smooth' | 'fill' | 'puff' | 'press' | 'flatten' | 'sharpen' | 'move';
export const BRUSHES: readonly BrushKind[] = ['smooth', 'fill', 'puff', 'press', 'flatten', 'sharpen', 'move'];
/** A triangle, and the place on it: x, y, z in mm. */
export type Dab = [triangle: number, x: number, y: number, z: number];
/** `free`: held lines are not looked at. `by`, of Move: how far each dab is pulled. */
export interface BrushStroke { kind: BrushKind; radiusMm: number; strength: number; free?: true; dabs: Dab[]; by?: Vec3[] }
export interface BrushSizes {
  /** Smooth: rounds of a dab at full strength, and over how many steps the round of the surface is looked at. */
  rounds: number;
  roundSteps: number;
  /** ...and how much of that round is kept, 1 for all. */
  keep: number;
  /** Puff and press: how far one dab goes at full strength, as a share of the brush. */
  lift: number;
  /** Sharpen: looks at the surface in a place so many times as wide as the brush; what has less of a fold than this is calm; the two sides must differ
   *  by this slope at least; and no point goes further than this, as a share of the brush. */
  crispWide: number;
  crispCalm: number;
  crispLeast: number;
  crispMost: number;
  /** Move: at most so many times the brush. */
  mostPull: number;
}
/** What a dab may turn a triangle by at most: the cosine. */
const LEAST_COS = 0.2;

/** Points, and where they were. */
interface Moved { at: Uint32Array; was: Float32Array }
export class Sculptor {
  /** Where the points are now. */
  readonly positions: Float32Array;
  private readonly x: Uint32Array;
  /** Place in the list of the dab, or -1. */
  private readonly slot: Int32Array;
  private list: number[] = [];
  private weight = new Float64Array(0);
  private far = new Float64Array(0);
  /** What the stroke that is under way began from, by its points. */
  private readonly was = new Map<number, Vec3>();
  private readonly undo: Moved[] = [];
  private readonly redo: Moved[] = [];

  constructor(mesh: TriMesh, private readonly net: Net, private readonly folds: Folds, private readonly sizes: BrushSizes) {
    this.positions = Float32Array.from(mesh.positions);
    this.x = mesh.indices;
    this.slot = new Int32Array(mesh.positions.length / 3).fill(-1);
  }

  get steps(): { back: number; forth: number } { return { back: this.undo.length, forth: this.redo.length }; }

  /** The place on the surface now that was on this triangle, there, before: as far along its sides. */
  placeOn(triangle: number, share: Vec3): Vec3 {
    const { positions: p, x } = this, [a, b, c] = [3 * x[3 * triangle]!, 3 * x[3 * triangle + 1]!, 3 * x[3 * triangle + 2]!];
    return [0, 1, 2].map((k) => share[0] * p[a + k]! + share[1] * p[b + k]! + share[2] * p[c + k]!) as Vec3;
  }

  /** One dab of the stroke under way. Gives the points that moved. `by`: of Move. */
  dab({ kind, radiusMm, strength, free }: Omit<BrushStroke, 'dabs' | 'by'>, dab: Dab, by?: Vec3): number[] {
    if (!(dab[0] >= 0 && 3 * dab[0] < this.x.length)) return [];
    const crisp = kind === 'sharpen';
    const pull = by ? Math.min(Math.sqrt(by[0] ** 2 + by[1] ** 2 + by[2] ** 2), this.sizes.mostPull * radiusMm) : 0;
    // Move takes along what it comes to as well.
    this.reach(dab, radiusMm + (kind === 'move' ? pull : 0), crisp || !!free);
    const { list, positions: p } = this;
    if (!list.length) return [];
    const old = new Float64Array(3 * list.length);
    list.forEach((v, i) => { for (let k = 0; k < 3; k++) old[3 * i + k] = p[3 * v + k]!; });
    if (kind === 'move') this.pull(dab, by ?? [0, 0, 0], pull * strength, radiusMm);
    else if (crisp) this.sharpen(dab, radiusMm, strength);
    else if (kind === 'smooth') this.smooth(strength);
    else if (kind === 'puff' || kind === 'press') this.lift((kind === 'puff' ? 1 : -1) * strength * this.sizes.lift * radiusMm);
    else this.level(dab, radiusMm, strength, kind === 'fill');
    this.noneTurned(old);
    const moved: number[] = [];
    list.forEach((v, i) => {
      if (p[3 * v] === old[3 * i] && p[3 * v + 1] === old[3 * i + 1] && p[3 * v + 2] === old[3 * i + 2]) return;
      moved.push(v);
      if (!this.was.has(v)) this.was.set(v, [old[3 * i]!, old[3 * i + 1]!, old[3 * i + 2]!]);
    });
    for (const v of list) this.slot[v] = -1;
    return moved;
  }
  /** Takes back what the stroke under way did. Gives the points. */
  dropStroke(): number[] {
    const moved = [...this.was.keys()];
    for (const [v, q] of this.was) this.positions.set(q, 3 * v);
    this.was.clear();
    return moved;
  }
  /** The stroke is done: from here on it is one step to undo. False when it moved nothing. */
  endStroke(): boolean {
    if (!this.was.size) return false;
    this.undo.push({ at: Uint32Array.from(this.was.keys()), was: Float32Array.from([...this.was.values()].flat()) });
    this.was.clear();
    this.redo.length = 0;
    return true;
  }
  /** Undoes the last stroke, or does it again. Gives the points that moved. */
  step(way: 'back' | 'forth'): number[] {
    this.dropStroke();
    const from = way === 'back' ? this.undo : this.redo, to = way === 'back' ? this.redo : this.undo, step = from.pop();
    if (!step) return [];
    const { positions: p } = this;
    // What was there before goes where it was, and what is there now is kept for the way back.
    step.at.forEach((v, i) => { for (let k = 0; k < 3; k++) { const q = p[3 * v + k]!; p[3 * v + k] = step.was[3 * i + k]!; step.was[3 * i + k] = q; } });
    to.push(step);
    return [...step.at];
  }
  /** A saved stroke, made again. */
  stroke({ dabs, by, ...how }: BrushStroke): void {
    dabs.forEach((d, i) => this.dab(how, d, by?.[i]));
    this.endStroke();
  }

  /** The points of a dab: what hangs together round its middle, faces about the same way, and is not beyond a held line. */
  private reach([triangle, cx, cy, cz]: Dab, radius: number, over: boolean): void {
    const { positions: p, x, slot, net: { first, to }, folds: { held } } = this, r2 = radius * radius, off = (v: number): number => (p[3 * v]! - cx) ** 2 + (p[3 * v + 1]! - cy) ** 2 + (p[3 * v + 2]! - cz) ** 2;
    const list: number[] = (this.list = []), take = (v: number): void => { slot[v] = list.length; list.push(v); }, stops = (v: number): boolean => !over && held[v] !== 0, up = this.faceWay(triangle);
    let from = [x[3 * triangle]!, x[3 * triangle + 1]!, x[3 * triangle + 2]!].filter((v) => !stops(v));
    if (!from.length) {
      // On a line: what lies nearest beside it.
      const near = [x[3 * triangle]!], seen = new Set(near);
      let best = -1, least = r2;
      for (const v of near) for (let j = first[v]!; j < first[v + 1]!; j++) {
        const o = to[j]!, d = off(o);
        if (seen.has(o) || d > r2) continue;
        seen.add(o);
        if (stops(o)) near.push(o);
        else if (d < least) { least = d; best = o; }
      }
      from = best < 0 ? [] : [best];
    }
    for (const v of from) if (slot[v]! < 0 && (off(v) < r2 || from.length <= 3)) take(v);
    for (let i = 0; i < list.length; i++) for (let v = list[i]!, j = first[v]!; j < first[v + 1]!; j++) {
      const o = to[j]!;
      if (slot[o]! >= 0 || stops(o) || off(o) >= r2) continue;
      const n = this.pointWay(o);
      if (n[0] * up[0] + n[1] * up[1] + n[2] * up[2] <= 0) continue;
      take(o);
    }
    this.weight = new Float64Array(list.length);
    this.far = new Float64Array(list.length);
    list.forEach((v, i) => { const f = Math.min(1, off(v) / r2); this.far[i] = f; this.weight[i] = (1 - f) * (1 - f); });
  }
  private faceWay(t: number, p: ArrayLike<number> = this.positions): Vec3 {
    const { x } = this, a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  }
  /** The way the surface faces at a point, as long as twice the area round it. */
  pointWay(v: number): Vec3 {
    const { start, at } = this.net, n: Vec3 = [0, 0, 0];
    for (let j = start[v]!; j < start[v + 1]!; j++) { const f = this.faceWay((at[j]! / 3) | 0); n[0] += f[0]; n[1] += f[1]; n[2] += f[2]; }
    return n;
  }
  /** The way the surface faces at each point of the dab, evened out over so many steps, each of length one. */
  private ways(rounds: number): Float64Array {
    const { list, slot, net: { first, to } } = this;
    let now = new Float64Array(3 * list.length);
    list.forEach((v, i) => { const n = this.pointWay(v), l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; for (let k = 0; k < 3; k++) now[3 * i + k] = n[k]! / l; });
    for (let round = 0; round < rounds; round++) {
      const then = now.slice();
      list.forEach((v, i) => {
        for (let j = first[v]!; j < first[v + 1]!; j++) { const o = slot[to[j]!]!; if (o >= 0) for (let k = 0; k < 3; k++) then[3 * i + k]! += now[3 * o + k]!; }
        const l = Math.sqrt(then[3 * i]! ** 2 + then[3 * i + 1]! ** 2 + then[3 * i + 2]! ** 2) || 1;
        for (let k = 0; k < 3; k++) then[3 * i + k]! /= l;
      });
      now = then;
    }
    return now;
  }

  private smooth(strength: number): void {
    const { list, weight, slot, positions: p, net: { first, to }, sizes } = this, n = list.length, ways = this.ways(3), high = new Float64Array(n);
    const rounds = Math.max(1, Math.round(sizes.rounds * strength)), by = 0.6 * Math.min(1, sizes.rounds * strength);
    for (let round = 0; round < rounds; round++) {
      for (let i = 0; i < n; i++) {
        const v = list[i]!, from = first[v]!, end = first[v + 1]!;
        let x = 0, y = 0, z = 0;
        for (let j = from; j < end; j++) { const o = 3 * to[j]!; x += p[o]!; y += p[o + 1]!; z += p[o + 2]!; }
        const s = 1 / (end - from || 1);
        high[i] = (s * x - p[3 * v]!) * ways[3 * i]! + (s * y - p[3 * v + 1]!) * ways[3 * i + 1]! + (s * z - p[3 * v + 2]!) * ways[3 * i + 2]!;
      }
      let mean = high;
      for (let step = 0; step < sizes.roundSteps; step++) {
        const then = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          let sum = mean[i]!, many = 1;
          for (let v = list[i]!, j = first[v]!; j < first[v + 1]!; j++) { const o = slot[to[j]!]!; if (o >= 0) { sum += mean[o]!; many++; } }
          then[i] = sum / many;
        }
        mean = then;
      }
      for (let i = 0; i < n; i++) { const v = 3 * list[i]!, d = by * weight[i]! * (high[i]! - sizes.keep * mean[i]!); for (let k = 0; k < 3; k++) p[v + k] = p[v + k]! + d * ways[3 * i + k]!; }
    }
  }
  private lift(mm: number): void {
    const { list, weight, positions: p } = this, ways = this.ways(4);
    list.forEach((v, i) => { for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + mm * weight[i]! * ways[3 * i + k]!; });
  }
  /** To the sheet that fits the dab best: a flat one, or a bent one that is weighed towards the edge, and then only up. */
  private level([, cx, cy, cz]: Dab, radius: number, strength: number, fill: boolean): void {
    const { list, weight, far, positions: p } = this, n: Vec3 = [0, 0, 0], own = this.ways(0);
    list.forEach((_, i) => { for (let k = 0; k < 3; k++) n[k]! += (fill ? far[i]! : weight[i]!) * own[3 * i + k]!; });
    const l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
    if (!(l > 0)) return;
    for (let k = 0; k < 3; k++) n[k]! /= l;
    const [u, w] = sideways(n);
    const size = fill && list.length >= 24 ? 6 : 3, sums = new Float64Array(size * (size + 1)), row = (v: number): [number[], number] => {
      const x = (p[3 * v]! - cx) / radius, y = (p[3 * v + 1]! - cy) / radius, z = (p[3 * v + 2]! - cz) / radius, a = x * u[0] + y * u[1] + z * u[2], b = x * w[0] + y * w[1] + z * w[2];
      return [size === 6 ? [1, a, b, a * a, a * b, b * b] : [1, a, b], x * n[0] + y * n[1] + z * n[2]];
    };
    // Twice: what lies far below the first sheet is the dent, and has no say in the second.
    let sheet: number[] | null = null;
    for (let round = 0; round < (fill ? 3 : 1); round++) {
      sums.fill(0);
      for (let i = 0; i < list.length; i++) {
        const [q, z] = row(list[i]!), low = sheet ? z - sheet.reduce((s, c, k) => s + c * q[k]!, 0) : 0, much = fill ? far[i]! * far[i]! * (low < 0 ? 1 / (1 + (low / 0.01) ** 2) : 1) + 1e-6 : weight[i]!;
        for (let r = 0; r < size; r++) { for (let c = 0; c < size; c++) sums[r * (size + 1) + c]! += much * q[r]! * q[c]!; sums[r * (size + 1) + size]! += much * q[r]! * z; }
      }
      const made = solved(sums, size);
      if (!made) return;
      sheet = made;
    }
    const by = 0.5 * strength;
    list.forEach((v, i) => {
      const [q, z] = row(v), d = (sheet!.reduce((s, c, k) => s + c * q[k]!, 0) - z) * radius;
      if (fill && d <= 0) return;
      for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + by * weight[i]! * d * n[k]!;
    });
  }
  /**
   * The fold runs where the calm surface on its two sides would meet, carried on. A ridge is as high as the lower of the two sheets, a groove as
   * deep as the higher one. Points that lie nearly under the line go onto it, so that edges of triangles run along it.
   */
  private sharpen(dab: Dab, radius: number, strength: number): void {
    const { positions: p, slot, folds: { strong }, net: { first, to }, sizes } = this, brush = this.list, weight = this.weight;
    // The sheets are taken from a wider place than the brush.
    for (const v of brush) slot[v] = -1;
    this.reach(dab, sizes.crispWide * radius, true);
    const wide = this.list, far = this.far, own = this.ways(0), n: Vec3 = [0, 0, 0], calm = wide.map((v) => strong[v]! < sizes.crispCalm);
    for (const v of wide) slot[v] = -1;
    this.list = brush;
    this.weight = weight;
    brush.forEach((v, i) => { slot[v] = i; });
    wide.forEach((_, i) => { if (calm[i]) for (let k = 0; k < 3; k++) n[k]! += (1 - far[i]!) * own[3 * i + k]!; });
    const l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
    if (!(l > 0)) return;
    for (let k = 0; k < 3; k++) n[k]! /= l;
    const [u, w] = sideways(n);
    // The way across the fold: the one in which the calm surface faces most differently.
    let uu = 0, uw = 0, ww = 0;
    wide.forEach((_, i) => { if (!calm[i]) return; const s = 1 - far[i]!, a = dot3(own, 3 * i, u), b = dot3(own, 3 * i, w); uu += s * a * a; uw += s * a * b; ww += s * b * b; });
    const half = (uu - ww) / 2, off = Math.sqrt(half * half + uw * uw);
    if (!(off > 0)) return;
    const ca = half >= 0 ? half + off : Math.abs(uw), cb = half >= 0 ? uw : (uw < 0 ? -1 : 1) * (off - half), cl = Math.sqrt(ca * ca + cb * cb) || 1;
    const g = u.map((c, k) => (ca * c + cb * w[k]!) / cl) as Vec3, f: Vec3 = [n[1] * g[2] - n[2] * g[1], n[2] * g[0] - n[0] * g[2], n[0] * g[1] - n[1] * g[0]];
    const [, cx, cy, cz] = dab, place = (v: number): Vec3 => { const x = (p[3 * v]! - cx) / radius, y = (p[3 * v + 1]! - cy) / radius, z = (p[3 * v + 2]! - cz) / radius; return [x * g[0] + y * g[1] + z * g[2], x * f[0] + y * f[1] + z * f[2], x * n[0] + y * n[1] + z * n[2]]; };
    // A sheet for each side: straight across the fold, bent along it.
    const sheets: number[][] = [];
    let ridge = 0;
    for (const side of [-1, 1]) {
      const sums = new Float64Array(20);
      let many = 0;
      wide.forEach((v, i) => {
        const faces = dot3(own, 3 * i, g);
        if (!calm[i] || side * faces <= 0) return;
        const [a, b, z] = place(v), q = [1, a, b, b * b], s = 1 - far[i]!;
        many++;
        ridge += s * a * side;
        for (let r = 0; r < 4; r++) { for (let c = 0; c < 4; c++) sums[5 * r + c]! += s * q[r]! * q[c]!; sums[5 * r + 4]! += s * q[r]! * z; }
      });
      const made = many >= 10 ? solved(sums, 4) : null;
      if (!made) return;
      sheets.push(made);
    }
    const [one, two] = sheets as [number[], number[]], slope = one[1]! - two[1]!;
    if (Math.abs(slope) < sizes.crispLeast) return;
    brush.forEach((v, i) => {
      const s = strength * Math.min(1, 2 * weight[i]!);
      if (!(s > 0) || strong[v]! < sizes.crispCalm) return;
      const [a, b, z] = place(v), at = (sheet: number[], x: number): number => sheet[0]! + sheet[1]! * x + sheet[2]! * b + sheet[3]! * b * b;
      let near = Infinity;
      for (let j = first[v]!; j < first[v + 1]!; j++) { const o = place(to[j]!); near = Math.min(near, Math.abs(o[0] - a) + Math.abs(o[1] - b)); }
      const line = a - (at(one, a) - at(two, a)) / slope, x = Math.abs(line - a) < 0.5 * near ? line : a;
      const h = ridge > 0 ? Math.min(at(one, x), at(two, x)) : Math.max(at(one, x), at(two, x));
      if (Math.abs(h - z) > sizes.crispMost) return;
      for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + s * radius * ((x - a) * g[k]! + (h - z) * n[k]!);
    });
  }
  /** In small steps, the brush going along: so the skin before it is pushed on and not run over. */
  private pull([, cx, cy, cz]: Dab, by: Vec3, far: number, radius: number): void {
    const { list, positions: p } = this, l = Math.sqrt(by[0] ** 2 + by[1] ** 2 + by[2] ** 2), steps = Math.ceil(far / (0.15 * radius));
    if (!(l > 0)) return;
    const c = [cx, cy, cz], d = by.map((b) => (b * far) / (l * steps));
    for (let step = 0; step < steps; step++) {
      for (const v of list) {
        const f = ((p[3 * v]! - c[0]!) ** 2 + (p[3 * v + 1]! - c[1]!) ** 2 + (p[3 * v + 2]! - c[2]!) ** 2) / (radius * radius), w = (1 - f) * (1 - f);
        if (f < 1) for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + w * d[k]!;
      }
      for (let k = 0; k < 3; k++) c[k]! += d[k]!;
    }
  }
  /** Points of a triangle that would be turned over or lose nearly all of its size, go back to where they were. */
  private noneTurned(old: Float64Array): void {
    const { list, slot, positions: p, x, net: { start, at } } = this, tris = new Set<number>();
    for (const v of list) for (let j = start[v]!; j < start[v + 1]!; j++) tris.add((at[j]! / 3) | 0);
    const was = (v: number, k: number): number => { const o = slot[v]!; return o >= 0 ? old[3 * o + k]! : p[3 * v + k]!; };
    for (let round = 0; ; round++) {
      let bad = 0;
      for (const t of tris) {
        const now = this.faceWay(t), [a, b, c] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!];
        const ux = was(b, 0) - was(a, 0), uy = was(b, 1) - was(a, 1), uz = was(b, 2) - was(a, 2), vx = was(c, 0) - was(a, 0), vy = was(c, 1) - was(a, 1), vz = was(c, 2) - was(a, 2);
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz), m = Math.sqrt(now[0] ** 2 + now[1] ** 2 + now[2] ** 2);
        if (nx * now[0] + ny * now[1] + nz * now[2] > LEAST_COS * l * m && m > 0.02 * l) continue;
        let back = false;
        for (const v of [a, b, c]) { const o = slot[v]!; if (o < 0) continue; for (let k = 0; k < 3; k++) if (p[3 * v + k] !== old[3 * o + k]) { p[3 * v + k] = old[3 * o + k]!; back = true; } }
        if (back) bad++;
      }
      if (!bad) return;
      if (round > 20) { list.forEach((v, i) => { for (let k = 0; k < 3; k++) p[3 * v + k] = old[3 * i + k]!; }); return; }
    }
  }
}

const dot3 = (a: ArrayLike<number>, i: number, b: Vec3): number => a[i]! * b[0] + a[i + 1]! * b[1] + a[i + 2]! * b[2];
/** Two ways square to this one and to each other. */
function sideways(n: Vec3): [Vec3, Vec3] {
  const e: Vec3 = Math.abs(n[0]) > 0.6 ? [0, 1, 0] : [1, 0, 0], ux = n[1] * e[2] - n[2] * e[1], uy = n[2] * e[0] - n[0] * e[2], uz = n[0] * e[1] - n[1] * e[0], l = Math.sqrt(ux * ux + uy * uy + uz * uz), u: Vec3 = [ux / l, uy / l, uz / l];
  return [u, [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]];
}

/** The answer to equations written row by row with their right side at the end; null when there is none. */
function solved(m: Float64Array, n: number): number[] | null {
  const w = n + 1;
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r * w + c]!) > Math.abs(m[best * w + c]!)) best = r;
    if (!(Math.abs(m[best * w + c]!) > 1e-12)) return null;
    if (best !== c) for (let k = 0; k < w; k++) { const q = m[c * w + k]!; m[c * w + k] = m[best * w + k]!; m[best * w + k] = q; }
    for (let r = 0; r < n; r++) if (r !== c) { const f = m[r * w + c]! / m[c * w + c]!; if (f) for (let k = c; k < w; k++) m[r * w + k]! -= f * m[c * w + k]!; }
  }
  return Array.from({ length: n }, (_, r) => m[r * w + n]! / m[r * w + r]!);
}

/** A stroke on both sides: each dab also where it lies on the other side of the plane x = `middle`, when the skin is no further from there than half the brush. */
export function otherSide(dab: Dab, middle: number, radiusMm: number, near: (q: Vec3, within: number) => { triangle: number; at: Vec3 } | null): Dab | null {
  const q: Vec3 = [2 * middle - dab[1], dab[2], dab[3]], hit = near(q, radiusMm / 2);
  return hit && [hit.triangle, ...hit.at];
}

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
 *  - Sharpen: what bends more than the place as a whole bends more still: crests up, grooves down. It goes over the fold.
 *  - Move: what is held goes along with the pointer, less towards the edge.
 *  - Protect: from here on the points under the brush stay to the last bit, whatever is brushed, until Clear lets all of them go.
 *
 * No triangle is ever turned over: points that would do that stay where they were. Only sums, products and roots are used, so that a saved
 * stroke comes out the same in every browser.
 */
import { foldLengths, type Folds, type Net } from './folds';
import type { TriMesh, Vec3 } from './types';

export type BrushKind = 'smooth' | 'fill' | 'puff' | 'press' | 'flatten' | 'sharpen' | 'move' | 'protect' | 'clear';
export const BRUSHES: readonly BrushKind[] = ['smooth', 'fill', 'puff', 'press', 'flatten', 'sharpen', 'move', 'protect', 'clear'];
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
  /** How far from what stays (a held line, a protected place) a push reaches its full strength, as a share of the radius. */
  fade: number;
  /** Sharpen: how far a dab goes for how much the skin bends; at most this far, as a share of the brush; a bend this tight, mm, is crisp. */
  crisp: number;
  crispMost: number;
  crispMm: number;
  /** ...and over how many steps a bend is evened out, and how wide the bend of the whole place is taken, as a share of the brush. */
  crispSteps: number;
  crispWide: number;
  /** A fold shorter than so many times the brush is a wrinkle of the place and goes along; Smooth keeps those longer than its own width. */
  wrinkle: number;
  /** Move: at most so many times the brush, in steps of this share of it. */
  mostPull: number;
  pullStep: number;
  /** What a dab may turn a triangle by at most: the cosine. */
  turnCos: number;
  /** Smooth keeps to a fold longer than so many times the brush, and how much of a bump one round takes. */
  smoothWrinkle: number;
  smoothBy: number;
  /** Fill and flatten: how much of the way one dab goes. Fill: what lies this share of the brush below the first sheet has half a say in the next. */
  levelBy: number;
  fillLow: number;
  /** Sharpen: the bend of the whole place is evened out over at most so many steps. */
  crispMostSteps: number;
}

/** Points, and where they were. */
interface Moved { at: Uint32Array; was: Float32Array; /** Points that became protected, or no longer are. */ kept: Uint32Array }
export class Sculptor {
  /** Where the points are now. */
  readonly positions: Float32Array;
  private readonly x: Uint32Array;
  /** Place in the list of the dab, or -1. */
  private readonly slot: Int32Array;
  private list: number[] = [];
  /** Points that the last dab came to and that stay. */
  private readonly barred: Uint8Array;
  private readonly bars: number[] = [];
  private weight = new Float64Array(0);
  private far = new Float64Array(0);
  /** What the stroke that is under way began from, by its points. */
  private readonly was = new Map<number, Vec3>();
  /** For each point on a fold how long that fold is from end to end, mm; for one on a line of colours without end. */
  private readonly long: Float32Array;
  /** A 1 for each protected point, and those that changed in the stroke under way. */
  readonly kept: Uint8Array;
  private readonly turned = new Set<number>();
  private readonly undo: Moved[] = [];
  private readonly redo: Moved[] = [];

  constructor(mesh: TriMesh, private readonly net: Net, private readonly folds: Folds, private readonly sizes: BrushSizes, /** A 1 for each point that is protected from the start. */ kept?: Uint8Array | null) {
    this.positions = Float32Array.from(mesh.positions);
    this.x = mesh.indices;
    this.kept = kept ? kept.slice() : new Uint8Array(mesh.positions.length / 3);
    this.barred = new Uint8Array(this.kept.length);
    this.long = foldLengths(mesh.positions, net, folds);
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
    if (kind === 'clear') return this.keep([...this.kept.keys()].filter((v) => this.kept[v]));
    const crisp = kind === 'sharpen';
    const pull = by ? Math.min(Math.sqrt(by[0] ** 2 + by[1] ** 2 + by[2] ** 2), this.sizes.mostPull * radiusMm) : 0;
    // Move takes along what it comes to as well.
    this.reach(dab, radiusMm + (kind === 'move' ? pull : 0), crisp || !!free, kind === 'protect', kind === 'smooth' ? this.sizes.smoothWrinkle : this.sizes.wrinkle);
    // Smooth keeps to what is beside it by itself, and Sharpen works on the line.
    if (kind !== 'smooth' && !crisp && kind !== 'protect') this.fade(this.sizes.fade * radiusMm);
    const { list, positions: p } = this;
    if (!list.length) return [];
    if (kind === 'protect') { for (const v of list) this.slot[v] = -1; return this.keep(list.filter((v) => !this.kept[v])); }
    const old = new Float64Array(3 * list.length);
    list.forEach((v, i) => { for (let k = 0; k < 3; k++) old[3 * i + k] = p[3 * v + k]!; });
    try {
      if (kind === 'move') this.pull(dab, by ?? [0, 0, 0], pull * strength, radiusMm);
      else if (crisp) this.sharpen(radiusMm, strength);
      else if (kind === 'smooth') this.smooth(strength);
      else if (kind === 'puff' || kind === 'press') this.lift((kind === 'puff' ? 1 : -1) * strength * this.sizes.lift * radiusMm);
      else this.level(dab, radiusMm, strength, kind === 'fill');
      this.noneTurned(old);
    } catch (e) {
      // A dab is done as a whole or not at all; what the stroke did before it is `dropStroke`'s.
      list.forEach((v, i) => { this.slot[v] = -1; for (let k = 0; k < 3; k++) p[3 * v + k] = old[3 * i + k]!; });
      throw e;
    }
    const moved: number[] = [];
    list.forEach((v, i) => {
      if (p[3 * v] === old[3 * i] && p[3 * v + 1] === old[3 * i + 1] && p[3 * v + 2] === old[3 * i + 2]) return;
      moved.push(v);
      if (!this.was.has(v)) this.was.set(v, [old[3 * i]!, old[3 * i + 1]!, old[3 * i + 2]!]);
    });
    for (const v of list) this.slot[v] = -1;
    return moved;
  }
  /** The points the stroke under way moved so far, and where they were. */
  get strokeWas(): ReadonlyMap<number, Vec3> { return this.was; }
  /** Protects these points, or lets them go when they are. */
  private keep(points: number[]): number[] {
    for (const v of points) { this.kept[v] = this.kept[v] ? 0 : 1; if (!this.turned.delete(v)) this.turned.add(v); }
    return points;
  }
  /** Takes back what the stroke under way did. Gives the points. */
  dropStroke(): number[] {
    const moved = [...this.was.keys(), ...this.turned];
    this.keep([...this.turned]);
    for (const [v, q] of this.was) this.positions.set(q, 3 * v);
    this.was.clear();
    return moved;
  }
  /** The stroke is done: from here on it is one step to undo. False when it moved nothing. */
  endStroke(): boolean {
    if (!this.was.size && !this.turned.size) return false;
    this.undo.push({ at: Uint32Array.from(this.was.keys()), was: Float32Array.from([...this.was.values()].flat()), kept: Uint32Array.from(this.turned) });
    this.was.clear();
    this.turned.clear();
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
    this.keep([...step.kept]);
    this.turned.clear();
    to.push(step);
    return [...step.at, ...step.kept];
  }
  /** A saved stroke, made again. */
  stroke({ dabs, by, ...how }: BrushStroke): void {
    dabs.forEach((d, i) => this.dab(how, d, by?.[i]));
    this.endStroke();
  }

  /** The points of a dab: what hangs together round its middle, faces about the same way, and is not beyond a held line. */
  private reach([triangle, cx, cy, cz]: Dab, radius: number, over: boolean, all = false, wrinkle = 2): void {
    const { positions: p, x, slot, net: { first, to }, folds: { held } } = this, r2 = radius * radius, off = (v: number): number => (p[3 * v]! - cx) ** 2 + (p[3 * v + 1]! - cy) ** 2 + (p[3 * v + 2]! - cz) ** 2;
    for (const v of this.bars) this.barred[v] = 0;
    this.bars.length = 0;
    const list: number[] = (this.list = []), take = (v: number): void => { slot[v] = list.length; list.push(v); }, kept = (v: number): boolean => !all && this.kept[v] === 1, stops = (v: number): boolean => kept(v) || (!over && held[v] !== 0 && this.long[v]! > wrinkle * radius), up = this.faceWay(triangle);
    let from = [x[3 * triangle]!, x[3 * triangle + 1]!, x[3 * triangle + 2]!].filter((v) => !stops(v));
    // On what is protected nothing is done, also not beside it.
    if (!from.length && [0, 1, 2].some((k) => kept(x[3 * triangle + k]!))) return;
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
      if (slot[o]! >= 0) continue;
      if (stops(o)) { if (!this.barred[o]) { this.barred[o] = 1; this.bars.push(o); } continue; }
      if (off(o) >= r2) continue;
      const n = this.pointWay(o);
      if (n[0] * up[0] + n[1] * up[1] + n[2] * up[2] <= 0) continue;
      take(o);
    }
    this.weight = new Float64Array(list.length);
    this.far = new Float64Array(list.length);
    list.forEach((v, i) => { const f = Math.min(1, off(v) / r2); this.far[i] = f; this.weight[i] = (1 - f) * (1 - f); });
  }
  /** Less and less beside what stays, so that no step comes up along it. */
  private fade(wide: number): void {
    const { list, slot, positions: p, net: { first, to } } = this, from = new Int32Array(list.length).fill(-1), least = new Float64Array(list.length).fill(wide * wide), queue: number[] = [];
    const off = (v: number, o: number): number => (p[3 * v]! - p[3 * o]!) ** 2 + (p[3 * v + 1]! - p[3 * o + 1]!) ** 2 + (p[3 * v + 2]! - p[3 * o + 2]!) ** 2, look = (i: number, o: number): void => { const d = off(list[i]!, o); if (d < least[i]!) { least[i] = d; from[i] = o; queue.push(i); } };
    for (let i = 0; i < list.length; i++) for (let v = list[i]!, j = first[v]!; j < first[v + 1]!; j++) { const o = to[j]!; if (slot[o]! < 0 && this.barred[o]) look(i, o); }
    for (let q = 0; q < queue.length; q++) { const i = queue[q]!, o = from[i]!; for (let v = list[i]!, j = first[v]!; j < first[v + 1]!; j++) { const n = slot[to[j]!]!; if (n >= 0) look(n, o); } }
    for (const i of new Set(queue)) { const f = Math.sqrt(least[i]!) / wide; this.weight[i]! *= f * f * (3 - 2 * f); }
    for (const v of this.bars) this.barred[v] = 0;
    this.bars.length = 0;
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
    const rounds = Math.max(1, Math.round(sizes.rounds * strength)), by = sizes.smoothBy * Math.min(1, sizes.rounds * strength);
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
  /** All one way, the one that the place faces as a whole: each point its own way would push the two sides of a groove into each other. */
  private lift(mm: number): void {
    const { list, weight, positions: p } = this, n: Vec3 = [0, 0, 0];
    list.forEach((v, i) => { const f = this.pointWay(v); for (let k = 0; k < 3; k++) n[k]! += weight[i]! * f[k]!; });
    const l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
    if (!(l > 0)) return;
    list.forEach((v, i) => { for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + (mm * weight[i]! * n[k]!) / l; });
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
        const [q, z] = row(list[i]!), low = sheet ? z - sheet.reduce((s, c, k) => s + c * q[k]!, 0) : 0, much = fill ? far[i]! * far[i]! * (low < 0 ? 1 / (1 + (low / this.sizes.fillLow) ** 2) : 1) + 1e-6 : weight[i]!;
        for (let r = 0; r < size; r++) { for (let c = 0; c < size; c++) sums[r * (size + 1) + c]! += much * q[r]! * q[c]!; sums[r * (size + 1) + size]! += much * q[r]! * z; }
      }
      const made = solved(sums, size);
      if (!made) return;
      sheet = made;
    }
    const by = this.sizes.levelBy * strength;
    list.forEach((v, i) => {
      const [q, z] = row(v), d = (sheet!.reduce((s, c, k) => s + c * q[k]!, 0) - z) * radius;
      if (fill && d <= 0) return;
      for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + by * weight[i]! * d * n[k]!;
    });
  }
  /**
   * How much the skin bends at each point, evened out over its neighbours, less what the whole place bends: a crest goes up and its foot down, a
   * groove the other way, both a little. Where the bend is as tight as `crispMm` already, nothing is added, so that rubbing on comes to an end.
   */
  private sharpen(radius: number, strength: number): void {
    const { list, weight, slot, positions: p, net: { first, to }, sizes } = this, n = list.length, ways = this.ways(sizes.crispSteps), bend = new Float64Array(n);
    let edge = 0;
    for (let i = 0; i < n; i++) {
      const v = list[i]!, from = first[v]!, end = first[v + 1]!;
      let high = 0, square = 0;
      for (let j = from; j < end; j++) { const o = 3 * to[j]!, x = p[o]! - p[3 * v]!, y = p[o + 1]! - p[3 * v + 1]!, z = p[o + 2]! - p[3 * v + 2]!, l = x * x + y * y + z * z; high += x * ways[3 * i]! + y * ways[3 * i + 1]! + z * ways[3 * i + 2]!; square += l; }
      bend[i] = square > 0 ? (4 * high) / square : 0;
      edge += Math.sqrt(square / (end - from || 1)) / n;
    }
    const even = (values: Float64Array, steps: number): Float64Array => {
      let now = values;
      for (let step = 0; step < steps; step++) {
        const then = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          let sum = now[i]!, many = 1;
          for (let v = list[i]!, j = first[v]!; j < first[v + 1]!; j++) { const o = slot[to[j]!]!; if (o >= 0) { sum += now[o]!; many++; } }
          then[i] = sum / many;
        }
        now = then;
      }
      return now;
    };
    const near = even(bend, sizes.crispSteps), wide = even(near, Math.min(sizes.crispMostSteps, Math.ceil(((sizes.crispWide * radius) / (edge || 1)) ** 2))), most = sizes.crispMost * radius, by = even(near.map((b, i) => Math.max(0, 1 - Math.abs(b) * sizes.crispMm) * (b - wide[i]!)), 2);
    for (let i = 0; i < n; i++) { const v = 3 * list[i]!, d = -strength * weight[i]! * Math.max(-most, Math.min(most, sizes.crisp * radius * radius * by[i]!)); for (let k = 0; k < 3; k++) p[v + k] = p[v + k]! + d * ways[3 * i + k]!; }
  }
  /** In small steps, the brush going along: so the skin before it is pushed on and not run over. */
  private pull([, cx, cy, cz]: Dab, by: Vec3, far: number, radius: number): void {
    const { list, positions: p } = this, l = Math.sqrt(by[0] ** 2 + by[1] ** 2 + by[2] ** 2), steps = Math.ceil(far / (this.sizes.pullStep * radius));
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
        if (nx * now[0] + ny * now[1] + nz * now[2] > this.sizes.turnCos * l * m && m > 0.02 * l) continue;
        let back = false;
        for (const v of [a, b, c]) { const o = slot[v]!; if (o < 0) continue; for (let k = 0; k < 3; k++) if (p[3 * v + k] !== old[3 * o + k]) { p[3 * v + k] = old[3 * o + k]!; back = true; } }
        if (back) bad++;
      }
      if (!bad) return;
      if (round > 20) { list.forEach((v, i) => { for (let k = 0; k < 3; k++) p[3 * v + k] = old[3 * i + k]!; }); return; }
    }
  }
}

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

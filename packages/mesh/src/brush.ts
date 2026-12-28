/**
 * Brushes that change the shape of a model by hand (owner, 2026-12-26: "quickly repair 3D models and make changes"). Points of the surface are
 * moved, and triangles that are large beside the brush are divided first (`brushSkin.ts`), or its edge would show their corners. A closed model
 * stays closed so and every triangle keeps its colour. A stroke is a row of dabs; each dab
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
import { BrushSkin, type Halved } from './brushSkin';
import { foldLengths, type Folds, type Net } from './folds';
import { solved } from './solved';
import { toTriangle } from './tree';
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
  /** Sharpen: how much of what stands out a dab adds; at most this far, as a share of the brush; what stands out by this share of it is crisp. */
  crisp: number;
  crispMost: number;
  crispDeep: number;
  /** ...looked at on a net of so many squares to the brush, evened out so often for what stands out, and so often for the place as a whole. */
  crispNet: number;
  crispSteps: number;
  /** How often what is left beside a line is evened out on that net. */
  softSteps: number;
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
  /** ...and, where the skin was divided, how much of what stands out wider than its small triangles one dab takes. */
  smoothWide: number;
  /** Fill and flatten: how much of the way one dab goes. Fill: what lies this share of the brush below the first sheet has half a say in the next. */
  levelBy: number;
  fillLow: number;
  /** Skin that faces away from the way the place faces is not brushed, and what faces sideways less: all of it from this cosine on, with the way it faces evened out over so many steps. */
  asideCos: number;
  asideSteps: number;
  /** What is enclosed by held lines and covers less than this times the square of the radius is a part of the line. */
  leastShare: number;
  /** All but Smooth and Protect: sides under the brush are at most so long, as a share of the brush, and none shorter than so many mm is halved. So many are at most. */
  sideShare: number;
  sideMm: number;
  mostHalved: number;
}

function meanSide2(p: Float32Array, to: Uint32Array, v: number, from: number, end: number): number {
  let sum = 0;
  for (let j = from; j < end; j++) { const o = 3 * to[j]!, x = p[o]! - p[3 * v]!, y = p[o + 1]! - p[3 * v + 1]!, z = p[o + 2]! - p[3 * v + 2]!; sum += x * x + y * y + z * z; }
  return sum / (end - from || 1);
}

/** Points, and where they were. */
interface Moved { at: Uint32Array; was: Float32Array; /** Points that became protected, or no longer are. */ kept: Uint32Array; /** Sides that were halved for it. */ halved: Halved[] }
export class Sculptor {
  /** The surface as it is now, with all that is known of its points. */
  readonly skin: BrushSkin;
  /** Place in the list of the dab, or -1. */
  private slot: Int32Array;
  private list: number[] = [];
  /** Points that the last dab came to and that stay. */
  private barred: Uint8Array;
  private readonly bars: number[] = [];
  private weight = new Float64Array(0);
  private far = new Float64Array(0);
  /** The way the place under the dab faces; null for its triangle alone. */
  private up: Vec3 | null = null;
  /** How much of it is left where the skin turns away. */
  private turn = new Float64Array(0);
  /** How much of it is left beside what stays. */
  private soft = new Float64Array(0);
  /** What the stroke that is under way began from, by its points, and how many sides were halved before it. */
  private readonly was = new Map<number, Vec3>();
  private halvedWas = 0;
  /** The points of the last two dabs of the stroke: on both sides at once they take turns. */
  private side = new Set<number>();
  private sideWas = new Set<number>();
  private sides = false;
  /** Protected points that changed in the stroke under way. */
  private readonly turned = new Set<number>();
  private readonly undo: Moved[] = [];
  private readonly redo: Moved[] = [];

  /** Of each point there was at first: the mean of its sides, squared. Worked out when it is asked for. */
  private side2: Float64Array | null = null;

  constructor(private readonly mesh: TriMesh & { source?: Int32Array }, private readonly net: Net, folds: Folds, private readonly sizes: BrushSizes, /** A 1 for each point that is protected from the start. */ kept?: Uint8Array | null) {
    const n = mesh.positions.length / 3;
    this.skin = new BrushSkin(mesh, net, folds.held, foldLengths(mesh.positions, net, folds), kept ?? new Uint8Array(n));
    this.barred = new Uint8Array(n);
    this.slot = new Int32Array(n).fill(-1);
  }
  /** Where the points are now, their triangles, and a 1 for each point that is protected. */
  get positions(): Float32Array { return this.skin.p.subarray(0, 3 * this.skin.points); }
  get indices(): Uint32Array { return this.skin.x.subarray(0, 3 * this.skin.triangles); }
  get kept(): Uint8Array { return this.skin.kept.subarray(0, this.skin.points); }

  get steps(): { back: number; forth: number } { return { back: this.undo.length, forth: this.redo.length }; }

  /** The place on the surface now that was on this triangle, there, before: as far along its sides. */
  placeOn(triangle: number, share: Vec3): Vec3 {
    const { p, x } = this.skin, [a, b, c] = [3 * x[3 * triangle]!, 3 * x[3 * triangle + 1]!, 3 * x[3 * triangle + 2]!];
    return [0, 1, 2].map((k) => share[0] * p[a + k]! + share[1] * p[b + k]! + share[2] * p[c + k]!) as Vec3;
  }

  /** One dab of the stroke under way. Gives the points that moved. `by`: of Move. */
  dab({ kind, radiusMm, strength, free }: Omit<BrushStroke, 'dabs' | 'by'>, dab: Dab, by?: Vec3): number[] {
    if (!(dab[0] >= 0 && dab[0] < this.skin.triangles)) return [];
    if (kind === 'clear') return this.keep(Array.from({ length: this.skin.points }, (_, v) => v).filter((v) => this.skin.kept[v]));
    const crisp = kind === 'sharpen';
    const pull = by ? Math.min(Math.sqrt(by[0] ** 2 + by[1] ** 2 + by[2] ** 2), this.sizes.mostPull * radiusMm) : 0;
    // Move takes along what it comes to as well.
    this.sides = true;
    this.up = kind === 'smooth' || kind === 'protect' || crisp ? null : this.about(dab, radiusMm / 3);
    let on = dab;
    const reach = (): void => this.reach(on, radiusMm + (kind === 'move' ? pull : 0), crisp || !!free, kind === 'protect', kind === 'smooth' ? this.sizes.smoothWrinkle : this.sizes.wrinkle);
    reach();
    if (kind !== 'smooth') for (let round = 0; round < 40; round++) {
      const from = this.skin.triangles;
      if (!this.divide(on, radiusMm + (kind === 'move' ? pull : 0), Math.max(this.sizes.sideMm, this.sizes.sideShare * radiusMm), kind === 'protect')) break;
      on = this.under(on, from);
      reach();
    }
    if (this.up) this.aside(this.up);
    // Smooth keeps to what is beside it by itself, and Sharpen works on the line.
    if (kind !== 'smooth' && !crisp && kind !== 'protect') this.fade(dab, radiusMm + (kind === 'move' ? pull : 0), this.sizes.fade * radiusMm, kind === 'puff' || kind === 'press');
    const { list } = this, { p } = this.skin;
    if (!list.length) return [];
    if (kind === 'protect') {
      for (const v of list) this.slot[v] = -1;
      // No further than the brush: a triangle is protected when all of its corners are.
      return this.keep(list.filter((v) => !this.skin.kept[v] && (p[3 * v]! - dab[1]) ** 2 + (p[3 * v + 1]! - dab[2]) ** 2 + (p[3 * v + 2]! - dab[3]) ** 2 < radiusMm * radiusMm));
    }
    const old = new Float64Array(3 * list.length);
    list.forEach((v, i) => { for (let k = 0; k < 3; k++) old[3 * i + k] = p[3 * v + k]!; });
    try {
      if (kind === 'move') this.pull(dab, by ?? [0, 0, 0], pull * strength, radiusMm);
      else if (crisp) this.sharpen(dab, radiusMm, strength);
      else if (kind === 'smooth') this.smooth(dab, radiusMm, strength);
      else if (kind === 'puff' || kind === 'press') this.lift((kind === 'puff' ? 1 : -1) * strength * this.sizes.lift * radiusMm);
      else this.level(dab, radiusMm, strength, kind === 'fill');
      // Move looks after itself, step by step: all in all it may turn the skin a long way.
      if (kind !== 'move') this.lessened(old, radiusMm);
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
    for (const v of points) { this.skin.kept[v] = this.skin.kept[v] ? 0 : 1; if (!this.turned.delete(v)) this.turned.add(v); }
    return points;
  }
  /** Takes back what the stroke under way did. Gives the points. */
  dropStroke(): number[] {
    const moved = [...this.was.keys(), ...this.turned];
    this.keep([...this.turned]);
    for (const [v, q] of this.was) this.skin.p.set(q, 3 * v);
    this.was.clear();
    this.side = this.sideWas = new Set();
    this.skin.wholeAgain(this.halvedWas);
    return moved.filter((v) => v < this.skin.points);
  }
  /** The stroke is done: from here on it is one step to undo. False when it moved nothing. */
  endStroke(): boolean {
    if (!this.was.size && !this.turned.size) { this.side = this.sideWas = new Set(); this.skin.wholeAgain(this.halvedWas); return false; }
    this.undo.push({ at: Uint32Array.from(this.was.keys()), was: Float32Array.from([...this.was.values()].flat()), kept: Uint32Array.from(this.turned), halved: this.halvedNow() });
    this.halvedWas = this.skin.halved;
    this.side = this.sideWas = new Set();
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
    if (way === 'forth') for (const h of step.halved) this.skin.halve(h);
    const { p } = this.skin;
    // What was there before goes where it was, and what is there now is kept for the way back.
    step.at.forEach((v, i) => { for (let k = 0; k < 3; k++) { const q = p[3 * v + k]!; p[3 * v + k] = step.was[3 * i + k]!; step.was[3 * i + k] = q; } });
    this.keep([...step.kept]);
    this.turned.clear();
    to.push(step);
    if (way === 'back') this.skin.wholeAgain(this.skin.halved - step.halved.length);
    this.halvedWas = this.skin.halved;
    return [...step.at, ...step.kept].filter((v) => v < this.skin.points);
  }
  private halvedNow(): Halved[] { return this.skin.halvedSince(this.halvedWas); }
  /**
   * Halves sides under the brush that are longer than this. False when none was: then the points of the dab are right as they are. What is moved
   * by the stroke already is so on both ends of a side: where the new point was before it lies between them too. `rim`: only those that reach out
   * of the brush, as none of them moves.
   */
  private divide([triangle, cx, cy, cz]: Dab, radius: number, longMm: number, rim = false): boolean {
    const { skin, list, slot } = this, most = longMm * longMm, r2 = radius * radius, todo = new Set<number>(), stays = (t: number): boolean => [0, 1, 2].every((k) => skin.kept[skin.x[3 * t + k]!]);
    const large = (t: number): boolean => Math.max(skin.side2(t, 0), skin.side2(t, 1), skin.side2(t, 2)) > most && toTriangle(skin.p, 3 * skin.x[3 * t]!, 3 * skin.x[3 * t + 1]!, 3 * skin.x[3 * t + 2]!, cx, cy, cz) < r2 && !(rim && [0, 1, 2].every((k) => { const v = 3 * skin.x[3 * t + k]!; return (skin.p[v]! - cx) ** 2 + (skin.p[v + 1]! - cy) ** 2 + (skin.p[v + 2]! - cz) ** 2 < r2; }));
    // The one under the brush, also when all of its corners are on lines.
    if (large(triangle) && !stays(triangle)) todo.add(triangle);
    for (const v of list) for (let j = skin.start[v]!; j < skin.end[v]!; j++) { const t = (skin.at[j]! / 3) | 0; if (!todo.has(t) && large(t) && !stays(t)) todo.add(t); }
    let any = false;
    for (const t of todo) while (skin.halved < this.sizes.mostHalved && large(t)) {
      const m = skin.points;
      if (!skin.halveLongest(t)) break;
      any = true;
      const a = skin.to[skin.first[m]!]!, b = skin.to[skin.first[m]! + 1]!, wa = this.was.get(a), wb = this.was.get(b);
      if (wa || wb) { const u = wa ?? skin.at3(a), w = wb ?? skin.at3(b); this.was.set(m, [Math.fround((u[0] + w[0]) / 2), Math.fround((u[1] + w[1]) / 2), Math.fround((u[2] + w[2]) / 2)]); }
    }
    if (!any) return false;
    for (const v of list) slot[v] = -1;
    if (this.slot.length < skin.points) {
      const n = Math.ceil(1.15 * skin.points) + 4000, old = this.slot, bars = this.barred;
      this.slot = new Int32Array(n).fill(-1);
      this.slot.set(old);
      this.barred = new Uint8Array(n);
      this.barred.set(bars);
    }
    return true;
  }
  /** The piece of the triangle under the brush that the middle of the dab lies on, after sides were halved: the last ones, from `from` on, are new. */
  private under([triangle, ...c]: Dab, from: number): Dab {
    const { p, x, triangles } = this.skin, off = (t: number): number => toTriangle(p, 3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!, ...c);
    let best = triangle, least = off(triangle);
    for (let t = from; t < triangles; t++) { const d = off(t); if (d < least) { least = d; best = t; } }
    return [best, ...c];
  }
  /** A saved stroke, made again. */
  stroke({ dabs, by, ...how }: BrushStroke): void {
    dabs.forEach((d, i) => {
      if (!(d[0] >= 0 && d[0] < this.skin.triangles)) throw new RangeError('The model has no such triangle.');
      this.dab(how, d, by?.[i]);
    });
    this.endStroke();
  }

  /** The points of a dab: what hangs together round its middle, faces about the same way, and is not beyond a held line. */
  private reach([triangle, cx, cy, cz]: Dab, radius: number, over: boolean, all = false, wrinkle = 2): void {
    const { slot } = this, { p, x, first, last, to, held, long, kept: spared } = this.skin, r2 = radius * radius, off = (v: number): number => (p[3 * v]! - cx) ** 2 + (p[3 * v + 1]! - cy) ** 2 + (p[3 * v + 2]! - cz) ** 2;
    for (const v of this.bars) this.barred[v] = 0;
    this.bars.length = 0;
    const list: number[] = (this.list = []), take = (v: number): void => { slot[v] = list.length; list.push(v); }, kept = (v: number): boolean => !all && spared[v] === 1, stops = (v: number): boolean => kept(v) || (!over && held[v] !== 0 && long[v]! > wrinkle * radius), up = this.up ?? this.faceWay(triangle), upLong = Math.sqrt(up[0] ** 2 + up[1] ** 2 + up[2] ** 2);
    const small = new Set<number>();
    for (let round = 0; round < 12; round++) {
      let from = [x[3 * triangle]!, x[3 * triangle + 1]!, x[3 * triangle + 2]!].filter((v) => !stops(v) && !small.has(v));
      // On what is protected nothing is done, also not beside it.
      if (!from.length && [0, 1, 2].some((k) => kept(x[3 * triangle + k]!))) return;
      if (!from.length) {
        // On a line: what lies nearest beside it, on the side where the stroke was; else it would go to and fro between them.
        const near = [x[3 * triangle]!], seen = new Set(near);
        let best = -1, least = r2, same = false;
        for (const v of near) for (let j = first[v]!; j < last[v]!; j++) {
          const o = to[j]!, d = off(o);
          if (seen.has(o) || d > r2) continue;
          seen.add(o);
          if (stops(o) || small.has(o)) near.push(o);
          else { const on = this.side.has(o) || this.sideWas.has(o); if (on === same ? d < least : on) { least = d; best = o; same = on; } }
        }
        from = best < 0 ? [] : [best];
      }
      for (const v of from) if (slot[v]! < 0 && (off(v) < r2 || from.length <= 3)) take(v);
      for (let i = 0; i < list.length; i++) for (let v = list[i]!, j = first[v]!; j < last[v]!; j++) {
        const o = to[j]!;
        if (slot[o]! >= 0) continue;
        if (stops(o)) { if (!this.barred[o]) { this.barred[o] = 1; this.bars.push(o); } continue; }
        if (off(o) >= r2) continue;
        // With those that face away a little, so that `aside` sees where the skin turns; they do not go along.
        const n = this.pointWay(o), way = n[0] * up[0] + n[1] * up[1] + n[2] * up[2];
        if (way <= 0 && !(this.up && way * way < (0.8 * upLong) ** 2 * (n[0] ** 2 + n[1] ** 2 + n[2] ** 2))) continue;
        take(o);
      }
      // A line is a few points wide, and may leave some free between them: brushed alone they would stand out of it.
      if (!this.bars.length || !list.length) break;
      let area = 0;
      for (const v of list) { const n = this.pointWay(v); area += Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2) / 6; }
      if (area >= this.sizes.leastShare * r2) break;
      for (const v of list) { small.add(v); slot[v] = -1; }
      for (const v of this.bars) this.barred[v] = 0;
      this.bars.length = list.length = 0;
    }
    if (list.length && this.sides) { this.sideWas = this.side; this.side = new Set(list); this.sides = false; }
    this.weight = new Float64Array(list.length);
    this.soft = new Float64Array(list.length).fill(1);
    this.turn = new Float64Array(list.length).fill(1);
    this.far = new Float64Array(list.length);
    list.forEach((v, i) => { const f = Math.min(1, off(v) / r2); this.far[i] = f; this.weight[i] = (1 - f) * (1 - f); });
  }
  /** The way the skin near the middle of a dab faces as a whole: on a wall, or in a crumple, a single triangle says little about it. */
  private about([triangle, cx, cy, cz]: Dab, near: number): Vec3 {
    const { p, x, first, last, to } = this.skin, own = this.faceWay(triangle), seen = new Set<number>([0, 1, 2].map((k) => x[3 * triangle + k]!)), n: Vec3 = [0, 0, 0];
    for (const v of seen) {
      const f = 1 - ((p[3 * v]! - cx) ** 2 + (p[3 * v + 1]! - cy) ** 2 + (p[3 * v + 2]! - cz) ** 2) / (near * near);
      if (f <= 0) continue;
      const w = this.pointWay(v);
      for (let k = 0; k < 3; k++) n[k]! += f * w[k]!;
      for (let j = first[v]!; j < last[v]!; j++) seen.add(to[j]!);
    }
    return n[0] * own[0] + n[1] * own[1] + n[2] * own[2] > 0 ? n : own;
  }
  /** Less and less of it where the skin turns away from the brush: points beside each other are not taken by turns there. */
  private aside(up: Vec3): void {
    const l = Math.sqrt(up[0] ** 2 + up[1] ** 2 + up[2] ** 2), ways = this.ways(this.sizes.asideSteps);
    if (!(l > 0)) return;
    this.list.forEach((_, i) => { const f = Math.min(1, Math.max(0, (ways[3 * i]! * up[0] + ways[3 * i + 1]! * up[1] + ways[3 * i + 2]! * up[2]) / (l * this.sizes.asideCos))); this.turn[i] = f * f * (3 - 2 * f); this.weight[i]! *= this.turn[i]!; });
  }
  /** Less and less beside what stays, so that no step comes up along it. `steep`: all in all the skin goes no further there than it lies away from it. */
  private fade([, ...c]: Dab, radius: number, wide: number, steep: boolean): void {
    const { list, slot } = this, { p, first, last, to } = this.skin, from = new Int32Array(list.length).fill(-1), least = new Float64Array(list.length).fill(wide * wide), queue: number[] = [];
    const off = (v: number, o: number): number => (p[3 * v]! - p[3 * o]!) ** 2 + (p[3 * v + 1]! - p[3 * o + 1]!) ** 2 + (p[3 * v + 2]! - p[3 * o + 2]!) ** 2, look = (i: number, o: number): void => { const d = off(list[i]!, o); if (d < least[i]!) { least[i] = d; from[i] = o; queue.push(i); } };
    for (let i = 0; i < list.length; i++) for (let v = list[i]!, j = first[v]!; j < last[v]!; j++) { const o = to[j]!; if (slot[o]! < 0 && this.barred[o]) look(i, o); }
    for (let q = 0; q < queue.length; q++) { const i = queue[q]!, o = from[i]!; for (let v = list[i]!, j = first[v]!; j < last[v]!; j++) { const n = slot[to[j]!]!; if (n >= 0) look(n, o); } }
    const { rest } = this.skin, beside = new Set(queue);
    const soft = new Float64Array(list.length).fill(1);
    for (const i of beside) {
      const v = 3 * list[i]!, far = Math.sqrt(least[i]!), f = far / wide, went = steep ? Math.sqrt((p[v]! - rest[v]!) ** 2 + (p[v + 1]! - rest[v + 1]!) ** 2 + (p[v + 2]! - rest[v + 2]!) ** 2) : 0;
      soft[i] = f * f * (3 - 2 * f) * Math.max(0, 1 - went / far);
    }
    if (beside.size) {
      // How much is left goes in corners there, as the line does from point to point: evened out on a net of squares they do not show.
      const n: Vec3 = [0, 0, 0];
      list.forEach((v, i) => { const f = this.pointWay(v); for (let k = 0; k < 3; k++) n[k]! += this.weight[i]! * f[k]!; });
      const l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
      if (l > 0) {
        const { spread, even, look } = this.squares(c, radius, [n[0] / l, n[1] / l, n[2] / l]), { high, much } = spread((i) => soft[i]!), b = even(much, this.sizes.softSteps), left = even(high, this.sizes.softSteps).map((h, i) => (b[i]! > 0 ? h / b[i]! : 0));
        list.forEach((_, i) => { const f = beside.has(i) ? Math.min(1, Math.sqrt(least[i]!) / ((steep ? 0.25 : 0.6) * wide)) : 1; soft[i] = look(left, i) * f * f * (3 - 2 * f); });
      }
    }
    this.soft = soft;
    list.forEach((_, i) => { this.weight[i]! *= soft[i]!; });
    for (const v of this.bars) this.barred[v] = 0;
    this.bars.length = 0;
  }
  private faceWay(t: number): Vec3 {
    const { p, x } = this.skin, a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  }
  /** The way the surface faces at a point, as long as twice the area round it. */
  pointWay(v: number): Vec3 {
    const { start, end, at } = this.skin, n: Vec3 = [0, 0, 0];
    for (let j = start[v]!; j < end[v]!; j++) { const f = this.faceWay((at[j]! / 3) | 0); n[0] += f[0]; n[1] += f[1]; n[2] += f[2]; }
    return n;
  }
  /** The way the surface faces at each point of the dab, evened out over so many steps, each of length one. */
  private ways(rounds: number): Float64Array {
    const { list, slot } = this, { first, last, to } = this.skin;
    let now = new Float64Array(3 * list.length);
    list.forEach((v, i) => { const n = this.pointWay(v), l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; for (let k = 0; k < 3; k++) now[3 * i + k] = n[k]! / l; });
    for (let round = 0; round < rounds; round++) {
      const then = now.slice();
      list.forEach((v, i) => {
        for (let j = first[v]!; j < last[v]!; j++) { const o = slot[to[j]!]!; if (o >= 0) for (let k = 0; k < 3; k++) then[3 * i + k]! += now[3 * o + k]!; }
        const l = Math.sqrt(then[3 * i]! ** 2 + then[3 * i + 1]! ** 2 + then[3 * i + 2]! ** 2) || 1;
        for (let k = 0; k < 3; k++) then[3 * i + k]! /= l;
      });
      now = then;
    }
    return now;
  }

  /**
   * How much finer the place is than it was before anything was divided there: by the squares of the sides, 1 where nothing was. Smooth goes from
   * point to point, so it would reach that much less far, and do nothing that can be seen, after Puff has been there.
   */
  private finer(): number {
    const { list, skin: { first, last, to, rest } } = this, { mesh: { positions: p }, net } = this, n = p.length / 3;
    if (!list.some((v) => v >= n)) return 1;
    this.side2 ??= Float64Array.from({ length: n }, (_, v) => meanSide2(p, net.to, v, net.first[v]!, net.first[v + 1]!));
    let now = 0, was = 0, old = 0;
    for (const v of list) {
      now += meanSide2(rest, to, v, first[v]!, last[v]!);
      if (v < n) { was += this.side2[v]!; old++; }
    }
    // None of them: the brush is within one that was large.
    return !old ? Infinity : now > 0 ? Math.max(1, was / old / (now / list.length)) : 1;
  }
  /** Takes away what stands out wider than the small triangles, seen on a net of squares: out of the bent sheet that fits the place best, so its round stays. */
  private evened([, cx, cy, cz]: Dab, radius: number, by: number): void {
    const { list, weight, sizes } = this, { p } = this.skin, n: Vec3 = [0, 0, 0], ways = this.ways(3);
    list.forEach((_, i) => { for (let k = 0; k < 3; k++) n[k]! += weight[i]! * ways[3 * i + k]!; });
    const l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
    if (!(l > 0)) return;
    for (let k = 0; k < 3; k++) n[k]! /= l;
    const { at, spread, even, look } = this.squares([cx, cy, cz], radius, n), { high, much } = spread((i) => at[3 * i + 2]!), wide = 2 * sizes.crispNet + 3, sums = new Float64Array(42);
    const [h, m] = [even(high, 1), even(much, 1)], row = (i: number): number[] => { const a = (i % wide) / sizes.crispNet - 1, b = ((i / wide) | 0) / sizes.crispNet - 1; return [1, a, b, a * a, a * b, b * b]; };
    h.forEach((high, i) => { if (m[i]! > 0) { const q = row(i); for (let r = 0; r < 6; r++) { for (let c = 0; c < 6; c++) sums[7 * r + c]! += m[i]! * q[r]! * q[c]!; sums[7 * r + 6]! += high * q[r]!; } } });
    const sheet = solved(sums, 6);
    if (!sheet) return;
    const most = sizes.crispMost * radius;
    // Evened out once more, so that its own corners do not show, and no more at a time than Sharpen does: a steep wall would tear.
    const out = even(h.map((high, i) => (m[i]! > 0 ? high / m[i]! - row(i).reduce((s, q, k) => s + q * sheet[k]!, 0) : 0)), 1);
    list.forEach((v, i) => {
      const way = 3 * i, facing = Math.max(0, (ways[way]! * n[0] + ways[way + 1]! * n[1] + ways[way + 2]! * n[2] - sizes.asideCos) / (1 - sizes.asideCos)), far = weight[i]! * facing * Math.max(-most, Math.min(most, by * look(out, i)));
      for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! - far * n[k]!;
    });
  }
  private smooth(dab: Dab, radius: number, strength: number): void {
    const { list, weight, slot, sizes } = this, { p, first, last, to } = this.skin, n = list.length, ways = this.ways(3), high = new Float64Array(n);
    const finer = this.finer(), rounds = Math.max(1, Math.round(sizes.rounds * strength)), by = sizes.smoothBy * Math.min(1, sizes.rounds * strength);
    if (finer > 1 && sizes.smoothWide > 0) {
      // It pushes more than Smooth does by itself, so it ends softly beside a line that stays, as the other brushes do.
      const plain = weight.slice();
      this.fade(dab, radius, sizes.fade * radius, false);
      this.evened(dab, radius, sizes.smoothWide * strength * (1 - 1 / finer));
      weight.set(plain);
    }
    for (let round = 0; round < rounds; round++) {
      for (let i = 0; i < n; i++) {
        const v = list[i]!, from = first[v]!, end = last[v]!;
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
          for (let v = list[i]!, j = first[v]!; j < last[v]!; j++) { const o = slot[to[j]!]!; if (o >= 0) { sum += mean[o]!; many++; } }
          then[i] = sum / many;
        }
        mean = then;
      }
      for (let i = 0; i < n; i++) { const v = 3 * list[i]!, d = by * weight[i]! * (high[i]! - sizes.keep * mean[i]!); for (let k = 0; k < 3; k++) p[v + k] = p[v + k]! + d * ways[3 * i + k]!; }
    }
  }
  /** All one way, the one that the place faces as a whole: each point its own way would push the two sides of a groove into each other. */
  private lift(mm: number): void {
    const { list, weight } = this, { p } = this.skin, n: Vec3 = [0, 0, 0];
    list.forEach((v, i) => { const f = this.pointWay(v); for (let k = 0; k < 3; k++) n[k]! += weight[i]! * f[k]!; });
    const l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
    if (!(l > 0)) return;
    for (let k = 0; k < 3; k++) n[k]! /= l;
    list.forEach((v, i) => { for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + mm * weight[i]! * n[k]!; });
  }
  /** To the sheet that fits the dab best: a flat one, or a bent one that is weighed towards the edge, and then only up. */
  private level([, cx, cy, cz]: Dab, radius: number, strength: number, fill: boolean): void {
    const { list, weight, far } = this, { p } = this.skin, n: Vec3 = [0, 0, 0], own = this.ways(0);
    list.forEach((_, i) => { for (let k = 0; k < 3; k++) n[k]! += (fill ? far[i]! * this.turn[i]! : weight[i]!) * own[3 * i + k]!; });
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
        const [q, z] = row(list[i]!), low = sheet ? z - sheet.reduce((s, c, k) => s + c * q[k]!, 0) : 0, much = fill ? this.turn[i]! * far[i]! * far[i]! * (low < 0 ? 1 / (1 + (low / this.sizes.fillLow) ** 2) : 1) + 1e-6 : weight[i]!;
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
   * How far the skin stands out of the place as a whole, closely looked at: a crest goes up and its foot down, a groove the other way, all one way.
   * It is looked at on a net of squares laid over the place and not from triangle to triangle, whose own size and shape would show in it. What
   * stands out by `crispDeep` already gets nothing more, so that rubbing on comes to an end.
   */
  private sharpen([, cx, cy, cz]: Dab, radius: number, strength: number): void {
    const { list, weight, sizes } = this, { p } = this.skin, n: Vec3 = [0, 0, 0];
    list.forEach((v, i) => { const f = this.pointWay(v); for (let k = 0; k < 3; k++) n[k]! += weight[i]! * f[k]!; });
    const l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2);
    if (!(l > 0)) return;
    for (let k = 0; k < 3; k++) n[k]! /= l;
    const { at, spread, even, look } = this.squares([cx, cy, cz], radius, n), { high, much } = spread((i) => at[3 * i + 2]!);
    const [a1, b1, a2, b2] = [even(high, sizes.crispSteps), even(much, sizes.crispSteps), even(high, sizes.crispWide), even(much, sizes.crispWide)], most = sizes.crispMost * radius, deep = sizes.crispDeep * radius;
    // How far each square stands out, evened out once more so that its own corners do not show.
    const out = even(a1.map((h, i) => { if (!(b1[i]! > 0) || !(b2[i]! > 0)) return 0; const d = h / b1[i]! - a2[i]! / b2[i]!; return d * Math.max(0, 1 - Math.abs(d) / deep); }), 1);
    list.forEach((v, i) => {
      const far = strength * weight[i]! * Math.max(-most, Math.min(most, sizes.crisp * look(out, i)));
      for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + far * n[k]!;
    });
  }
  /**
   * A net of squares over the dab, laid square to `n`. `spread` puts what is known of each point on it, as much as the skin round the point covers,
   * shared by the four corners of its square; `even` evens it out; `look` reads it at a point.
   */
  private squares([cx, cy, cz]: Vec3, radius: number, n: Vec3): { at: Float64Array; spread: (of: (i: number) => number) => { high: Float64Array; much: Float64Array }; even: (values: Float64Array, times: number) => Float64Array; look: (values: Float64Array, i: number) => number } {
    const { list } = this, { p } = this.skin, [u, w] = sideways(n), net = this.sizes.crispNet, half = net + 1, wide = 2 * half + 1, scale = net / radius, at = new Float64Array(3 * list.length);
    list.forEach((v, i) => {
      const x = p[3 * v]! - cx, y = p[3 * v + 1]! - cy, z = p[3 * v + 2]! - cz;
      at.set([half + scale * (x * u[0] + y * u[1] + z * u[2]), half + scale * (x * w[0] + y * w[1] + z * w[2]), x * n[0] + y * n[1] + z * n[2]], 3 * i);
    });
    return {
      at,
      spread: (of) => {
        const high = new Float64Array(wide * wide), much = new Float64Array(wide * wide);
        list.forEach((v, i) => {
          const own = this.pointWay(v), m = Math.max(0, own[0] * n[0] + own[1] * n[1] + own[2] * n[2]), h = of(i), a = at[3 * i]!, b = at[3 * i + 1]!, c = Math.floor(a), d = Math.floor(b);
          for (const [q, r, s] of [[c, d, (c + 1 - a) * (d + 1 - b)], [c + 1, d, (a - c) * (d + 1 - b)], [c, d + 1, (c + 1 - a) * (b - d)], [c + 1, d + 1, (a - c) * (b - d)]] as const) if (q >= 0 && r >= 0 && q < wide && r < wide) { high[r * wide + q]! += m * s * h; much[r * wide + q]! += m * s; }
        });
        return { high, much };
      },
      even: (values, times) => {
        let now = values.slice(), then = new Float64Array(now.length);
        for (let time = 0; time < times; time++) for (const by of [1, wide]) {
          for (let i = 0; i < now.length; i++) { const c = by === 1 ? i % wide : (i / wide) | 0; then[i] = 0.5 * now[i]! + (c > 0 ? 0.25 * now[i - by]! : 0) + (c < wide - 1 ? 0.25 * now[i + by]! : 0); }
          [now, then] = [then, now];
        }
        return now;
      },
      look: (values, i) => {
        const a = at[3 * i]!, b = at[3 * i + 1]!, c = Math.min(wide - 2, Math.max(0, Math.floor(a))), d = Math.min(wide - 2, Math.max(0, Math.floor(b))), s = Math.min(1, Math.max(0, a - c)), t = Math.min(1, Math.max(0, b - d)), q = d * wide + c;
        return (1 - s) * (1 - t) * values[q]! + s * (1 - t) * values[q + 1]! + (1 - s) * t * values[q + wide]! + s * t * values[q + wide + 1]!;
      },
    };
  }
  /** In small steps, the brush going along: so the skin before it is pushed on and not run over. */
  private pull([, cx, cy, cz]: Dab, by: Vec3, far: number, radius: number): void {
    const { list } = this, { p } = this.skin, l = Math.sqrt(by[0] ** 2 + by[1] ** 2 + by[2] ** 2), steps = Math.ceil(far / (this.sizes.pullStep * radius));
    if (!(l > 0)) return;
    const c = [cx, cy, cz], d = by.map((b) => (b * far) / (l * steps));
    const old = new Float64Array(3 * list.length);
    for (let step = 0; step < steps; step++) {
      list.forEach((v, i) => { for (let k = 0; k < 3; k++) old[3 * i + k] = p[3 * v + k]!; });
      for (let i = 0; i < list.length; i++) {
        const v = list[i]!, f = ((p[3 * v]! - c[0]!) ** 2 + (p[3 * v + 1]! - c[1]!) ** 2 + (p[3 * v + 2]! - c[2]!) ** 2) / (radius * radius), w = (1 - f) * (1 - f) * this.soft[i]! * this.turn[i]!;
        if (f < 1) for (let k = 0; k < 3; k++) p[3 * v + k] = p[3 * v + k]! + w * d[k]!;
      }
      while (this.jams(old, radius)) {
        for (let i = 0; i < list.length; i++) { const v = list[i]!, f = ((old[3 * i]! - c[0]!) ** 2 + (old[3 * i + 1]! - c[1]!) ** 2 + (old[3 * i + 2]! - c[2]!) ** 2) / (radius * radius), w = f < 1 ? (1 - f) * (1 - f) * this.soft[i]! * this.turn[i]! : 0; for (let k = 0; k < 3; k++) p[3 * v + k] = old[3 * i + k]! + w * d[k]!; }
      }
      for (let k = 0; k < 3; k++) c[k]! += d[k]!;
    }
  }
  /** The triangles at the points of the dab that would be turned over or lose nearly all of their size. `now` tells of each; true when it was changed. */
  private turnedOver(old: Float64Array, now: (corners: Vec3) => boolean): boolean {
    const { list, slot } = this, { p, x, start, end, at } = this.skin, tris = new Set<number>(), was = (v: number, k: number): number => { const o = slot[v]!; return o >= 0 ? old[3 * o + k]! : p[3 * v + k]!; };
    for (const v of list) for (let j = start[v]!; j < end[v]!; j++) tris.add((at[j]! / 3) | 0);
    let any = false;
    for (const t of tris) {
      const f = this.faceWay(t), [a, b, c] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!];
      const ux = was(b, 0) - was(a, 0), uy = was(b, 1) - was(a, 1), uz = was(b, 2) - was(a, 2), vx = was(c, 0) - was(a, 0), vy = was(c, 1) - was(a, 1), vz = was(c, 2) - was(a, 2);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz), m = Math.sqrt(f[0] ** 2 + f[1] ** 2 + f[2] ** 2);
      if (nx * f[0] + ny * f[1] + nz * f[2] > this.sizes.turnCos * l * m && m > 0.02 * l) continue;
      if (now([a, b, c])) any = true;
    }
    return any;
  }
  /** What the dab did, as far as it turns no triangle over: less of it round such a place, and not a single point thrown back there. */
  private lessened(old: Float64Array, radius: number): void {
    const { list } = this, { p } = this.skin, by = Float64Array.from(old, (o, i) => p[3 * list[(i / 3) | 0]! + (i % 3)]! - o);
    this.soft.fill(1);
    while (this.jams(old, radius)) {
      list.forEach((v, i) => { for (let k = 0; k < 3; k++) p[3 * v + k] = old[3 * i + k]! + this.soft[i]! * by[3 * i + k]!; });
    }
  }
  /**
   * Where a triangle would be turned over, the skin round it goes along less, and less and less so further off: no point stays behind alone. False
   * when there is none. It comes to an end: what is nearly still stays, and a triangle that does not move at all is not turned.
   */
  private jams(old: Float64Array, radius: number): boolean {
    const { list, slot, soft } = this, { first, last, to } = this.skin, jam = new Set<number>();
    this.turnedOver(old, (corners) => { for (const v of corners) if (slot[v]! >= 0 && soft[slot[v]!]! > 0) jam.add(slot[v]!); return false; });
    if (!jam.size) return false;
    const queue = [...jam];
    for (const i of queue) soft[i] = soft[i]! > 0.01 ? 0.6 * soft[i]! : 0;
    // Back to all of it over half the brush.
    for (let q = 0; q < queue.length; q++) for (let i = queue[q]!, v = list[i]!, j = first[v]!; j < last[v]!; j++) {
      const o = slot[to[j]!]!;
      if (o < 0) continue;
      const most = soft[i]! + (2 * Math.sqrt((old[3 * i]! - old[3 * o]!) ** 2 + (old[3 * i + 1]! - old[3 * o + 1]!) ** 2 + (old[3 * i + 2]! - old[3 * o + 2]!) ** 2)) / radius;
      if (most < soft[o]! - 1e-6) { soft[o] = most; queue.push(o); }
    }
    return true;
  }
}

/** Two ways square to this one and to each other. */
function sideways(n: Vec3): [Vec3, Vec3] {
  const e: Vec3 = Math.abs(n[0]) > 0.6 ? [0, 1, 0] : [1, 0, 0], ux = n[1] * e[2] - n[2] * e[1], uy = n[2] * e[0] - n[0] * e[2], uz = n[0] * e[1] - n[1] * e[0], l = Math.sqrt(ux * ux + uy * uy + uz * uz), u: Vec3 = [ux / l, uy / l, uz / l];
  return [u, [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]];
}

/** A stroke on both sides: each dab also where it lies on the other side of the plane x = `middle`, when the skin is no further from there than half the brush. */
export function otherSide(dab: Dab, middle: number, radiusMm: number, near: (q: Vec3, within: number) => { triangle: number; at: Vec3 } | null): Dab | null {
  const q: Vec3 = [2 * middle - dab[1], dab[2], dab[3]], hit = near(q, radiusMm / 2);
  return hit && [hit.triangle, ...hit.at];
}

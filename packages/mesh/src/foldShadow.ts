/**
 * Shadow that a picture has painted into the folds of one colour (CX-85; owner, 2026-12-29: "make sure color cleanup on ai generated models is accurate").
 * A model made by AI has its light painted on: along the bottom of a fold in a yellow dress runs a brown line. By its colour alone it is the brown of the
 * hair, so the clean-up made a stripe of it, even and wider than it was, and it would have been printed in brown.
 *
 * Such a line has the hue of what lies round it and is only darker, has the same colour on both sides, and is thin. So has a brown button on a yellow
 * dress, or a belt painted into its groove. By itself only what can be nothing but shadow is taken (`isShadow`): long for its width, in the fold for most of
 * its length, and fading out into the colour beside it. What is painted has an edge. All the rest is offered, with a picture of before and after
 * (`maybeShadow`), and what was taken can be put back. A line in the face, as a smile, is meant and is never touched.
 */
import type { Local } from './cut';
import { groupsOf } from './colourLines';
import { asFixed, faceIn, seenFromOutside, type Fault, type FaultSizes } from './faults';
import type { HealPaint } from './heal';
import type { Grooves } from './plates';
import { labOf, neighboursOf } from './regions';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { likeOf, madeLike, type TriMesh, type Vec3 } from './types';

export interface ShadowSizes {
  /** No wider than this, mm: its area over half of its outline. */
  mostMm: number;
  /** At least this share of its outline is against the one colour that it takes. */
  ring: number;
  /** Its hue is no further off than this, degrees, and it is darker by at least so much (CIE Lab, 0 to 100). */
  hueDeg: number;
  darker: number;
  /** The colour round it is at least this strong (CIE Lab a and b): on skin and other pale colours a darker line is not told from one that is meant. */
  strong: number;
  /** And there is at least so much of it, mm2, in one patch: a mouth has its own shades. */
  aroundMm2: number;
  /** It is offered as a shadow when at least this share of it lies `deepMm` or more in a fold. */
  inFold: number;
  deepMm: number;
  /** And taken by itself when it is this many times as long as wide, */
  times: number;
  /** goes through a fold for this share of its length, */
  along: number;
  /** and its colour fades out over so far on each side, mm: from a quarter to three quarters of the way to the colour round it. Lines that are meant come to 0.13 to 0.21 on pictures of 2048 dots, and so do many shadows: those are offered. */
  fadeMm: number;
  /** A round one stays, and its edge made even takes or gives no more than this share of it: a button of 2.4 mm lost more. */
  lostShare: number;
  /** The soft edge of a shadow goes with it: what is still darker by `edge`, up to so far from it, mm. */
  edge: number;
  edgeMm: number;
  /** Round an eye, mm, and what lies in the skin of the face, up to this large (mm2), nothing is taken for a shadow. */
  eyeMm: number;
  inMm2: number;
}
/** `to`: the colour round it. `wide`, `ring`, `fold`: as in the sizes, `fold` being the share of `inFold`. */
export interface Streak { triangles: number[]; to: number; mm2: number; wide: number; ring: number; fold: number }
/** What tells a shadow from paint: `times`, `along` and `fadeMm` as in the sizes. */
export interface StreakShape { times: number; along: number; fadeMm: number }
/** One that was taken: the triangles of the original it lay on, as stretches of them (the first of each and how many), and one that has its colour. */
export interface TakenShadow { like: number; faces: number[] }
type Colours = readonly (readonly [number, number, number])[];
/** So much of a streak, by how far its colour is from the one round it, is its core. */
const CORE = 0.25;
const NONE = 255;
/** The surface was smoothed or made lighter since: what lay on a triangle of the original is looked for this near to it, mm. */
const AWAY_MM = 0.5;
/** Under this strength (CIE Lab) a darker colour has no hue that could be told: black and grey are no shade of another. */
const FAINT = 20;

/** Every thin patch with the hue of the one colour round most of it, and darker. `own`: the colour of each triangle, `deep`: how deep each point lies in a fold, mm. */
export function streaksIn({ positions: p, indices: x }: Local, paint: Uint8Array, near: Int32Array, own: Uint8Array, deep: Float32Array, colours: Colours, none: number, z: Pick<ShadowSizes, 'mostMm' | 'hueDeg' | 'darker' | 'deepMm' | 'strong' | 'aroundMm2'>): Streak[] {
  const lab = labOf(Uint8Array.from(colours.flat())), its = labOf(own), out: Streak[] = [], around = new Float64Array(paint.length), hues = new Float64Array(paint.length).fill(NaN);
  /** Each triangle's own hue is asked for by every color: worked out once, Infinity for one too faint to have any. */
  const hueOf = (t: number): number => { const h = hues[t]!; return h === h ? h : (hues[t] = Math.hypot(its[3 * t + 1]!, its[3 * t + 2]!) < FAINT ? Infinity : Math.atan2(its[3 * t + 2]!, its[3 * t + 1]!)); };
  for (const list of groupsOf(paint, near, (c) => c !== none)) { const mm2 = list.reduce((s, t) => s + triangleArea(p, x, t), 0); for (const t of list) around[t] = mm2; }
  colours.forEach((_, to) => {
    const c = lab.subarray(3 * to, 3 * to + 3);
    if (Math.hypot(c[1]!, c[2]!) < z.strong) return;
    const hue = Math.atan2(c[2]!, c[1]!), like = (t: number): boolean => turnBy(hueOf(t), hue) <= z.hueDeg;
    const mask = paint.map((is, t) => (is !== none && c[0]! - its[3 * t]! >= z.darker && like(t) ? 1 : 0));
    for (const list of groupsOf(mask, near, (v) => v === 1)) {
      let mm2 = 0, long = 0, by = 0, low = 0, large = 0;
      for (const t of list) {
        const a = triangleArea(p, x, t);
        mm2 += a;
        for (let k = 0; k < 3; k++) {
          if (deep[x[3 * t + k]!]! >= z.deepMm) low += a / 3;
          const o = near[3 * t + k]!;
          if (o >= 0 && mask[o]) continue;
          const u = 3 * x[3 * t + k]!, v = 3 * x[3 * t + ((k + 1) % 3)]!, l = Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!);
          long += l;
          // The soft edge can count as the darker filament already.
          if (o >= 0 && (paint[o] === to || (paint[o] !== none && like(o)))) { by += l; large = Math.max(large, around[o]!); }
        }
      }
      const wide = (2 * mm2) / (long || 1);
      if (wide <= z.mostMm && large >= z.aroundMm2) out.push({ triangles: list, to, mm2, wide, ring: by / (long || 1), fold: low / (mm2 || 1) });
    }
  });
  return out;
}
/** How far a colour is turned from the hue of another, degrees; 180 for one too faint to have a hue. */
function turnOf(lab: ArrayLike<number>, i: number, c: ArrayLike<number>): number {
  const a = lab[i + 1]!, b = lab[i + 2]!;
  return turnBy(Math.hypot(a, b) < FAINT ? Infinity : Math.atan2(b, a), Math.atan2(c[2]!, c[1]!));
}
function turnBy(hue: number, other: number): number {
  if (hue === Infinity) return 180;
  const turn = Math.abs(hue - other);
  return (Math.min(turn, 2 * Math.PI - turn) * 180) / Math.PI;
}

/** Whether it could be a shadow in a fold, and could as well be painted: it is offered, and stays until that is taken. */
export const maybeShadow = (s: Streak, z: ShadowSizes): boolean => s.wide <= z.mostMm && s.ring >= z.ring && s.fold >= z.inFold;
/** Whether it can be nothing else. */
export const isShadow = (s: Streak, shape: StreakShape, z: ShadowSizes): boolean => maybeShadow(s, z) && shape.times >= z.times && shape.along >= z.along && shape.fadeMm >= z.fadeMm;

/** From each triangle to those beside it, for many walks over the same skin. */
interface Walk {
  /** How far each triangle is from these, over those it may go on, up to `most`: the ones that were come to, in that order. `off` is right until the next walk. */
  from: (start: readonly number[], most: number, may?: (t: number) => boolean) => number[];
  off: Float64Array;
}
/** `step`: how far it is over each side to the triangle there, NaN for one that is not known: then `far` tells it. */
function walkOver(near: Int32Array, step: Float64Array, far?: (t: number, o: number) => number): Walk {
  const n = near.length / 3, off = new Float64Array(n).fill(Infinity), asked = new Int32Array(n);
  let been: number[] = [], round = 0;
  return { off, from(start, most, may) {
    for (const t of been) off[t] = Infinity;
    been = [...start];
    for (const t of been) off[t] = 0;
    for (let ring = been.slice(), next: number[] = []; ring.length; [ring, next] = [next, ring]) {
      round++;
      next.length = 0;
      for (const t of ring) for (let i = 3 * t; i < 3 * t + 3; i++) {
        const o = near[i]!;
        if (o < 0 || (may && !may(o))) continue;
        let l = step[i]!;
        if (l !== l && far) l = step[i] = far(t, o);
        const d = off[t]! + l, was = off[o]!;
        if (!(d <= most && d < was - 1e-9)) continue;
        if (was === Infinity) been.push(o);
        off[o] = d;
        if (asked[o] !== round) { asked[o] = round; next.push(o); }
      }
    }
    return been;
  } };
}

/** Of each streak how long it is for its width, how much of its length lies in a fold, and how softly it ends beside. */
export function shapesOf(mesh: Local, streaks: readonly Streak[], paint: Uint8Array, near: Int32Array, own: Uint8Array, deep: Float32Array, z: Pick<ShadowSizes, 'deepMm' | 'edgeMm'>): StreakShape[] {
  if (!streaks.length) return [];
  const { positions: p, indices: x } = mesh, middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const far = (t: number, o: number): number => Math.hypot(middle(t, 0) - middle(o, 0), middle(t, 1) - middle(o, 1), middle(t, 2) - middle(o, 2));
  const walk = walkOver(near, new Float64Array(near.length).fill(NaN), far), its = labOf(own), on = new Int32Array(paint.length).fill(-1);
  return streaks.map((s) => {
    s.triangles.forEach((t, i) => { on[t] = i; });
    // Its own triangles by their place in it: a large one is gone over many times, and so lies close together.
    const beside = new Int32Array(3 * s.triangles.length), step = new Float64Array(beside.length);
    s.triangles.forEach((t, i) => { for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!, there = o < 0 ? -1 : on[o]!; beside[3 * i + k] = there; if (there >= 0) step[3 * i + k] = far(t, o); } });
    const shape = shapeOf(mesh, s, walk, walkOver(beside, step), on, paint, its, deep, z);
    for (const t of s.triangles) on[t] = -1;
    return shape;
  });
}
/** `inside`: over its own triangles, by their place in it. `on`: that place for each triangle, -1 for all others. `its`: the colour of each triangle, as CIE Lab. */
function shapeOf({ positions: p, indices: x }: Local, { triangles, to, mm2 }: Streak, { from, off }: Walk, inside: Walk, on: Int32Array, paint: Uint8Array, its: Float32Array, deep: Float32Array, z: Pick<ShadowSizes, 'deepMm' | 'edgeMm'>): StreakShape {
  const area = (l: readonly number[]): number => l.reduce((s, t) => s + triangleArea(p, x, t), 0);
  const farthest = (i: number): number => inside.from([i], Infinity).reduce((a, b) => (inside.off[b]! > inside.off[a]! ? b : a)), long = inside.off[farthest(farthest(0))]!, wide = mm2 / (long || 1);
  // Across it, all that lies beside a point in the fold counts as in it.
  const along = area(inside.from(triangles.flatMap((t, i) => ([0, 1, 2].some((k) => deep[x[3 * t + k]!]! >= z.deepMm) ? [i] : [])), Math.max(z.edgeMm / 2, wide)).map((i) => triangles[i]!)) / mm2;
  // The colour round it is read beyond its soft edge, not from the whole model: light and shade lie on that too.
  const round = from(triangles, 2 * z.edgeMm, (o) => paint[o] === to || on[o]! >= 0), beyond = round.filter((t) => off[t]! > z.edgeMm), rim = round.filter((t) => off[t]! <= z.edgeMm);
  if (!beyond.length) return { times: (long * long) / mm2, along, fadeMm: 0 };
  const mean = (l: readonly number[]): number[] => { const all = area(l); return [0, 1, 2].map((k) => l.reduce((s, t) => s + its[3 * t + k]! * triangleArea(p, x, t), 0) / all); };
  const base = mean(beyond), apart = new Map(triangles.map((t) => [t, Math.hypot(...base.map((v, k) => its[3 * t + k]! - v))])), sorted = [...triangles].sort((a, b) => apart.get(b)! - apart.get(a)!), core: number[] = [];
  for (let sum = 0, i = 0; sum < CORE * mm2 && i < sorted.length; i++) { core.push(sorted[i]!); sum += triangleArea(p, x, sorted[i]!); }
  const way = mean(core).map((v, k) => v - base[k]!), l = way.reduce((s, v) => s + v * v, 0) || 1, part = (t: number): number => way.reduce((s, v, k) => s + v * (its[3 * t + k]! - base[k]!), 0) / l;
  // How long its outline is, by the skin beside it: along the triangles it would be all teeth.
  const edge = area(rim.filter((t) => on[t]! < 0)) / z.edgeMm;
  return { times: (long * long) / mm2, along, fadeMm: area(rim.filter((t) => { const q = part(t); return q > 0.25 && q < 0.75; })) / (edge || 1) };
}

/** Gives such shadows the colour round them in `paint`, with their soft edge: what is still darker beside them, by less. 1 for each triangle of them. */
export function withoutShadows({ positions: p, indices: x }: Local, found: readonly Streak[], paint: Uint8Array, near: Int32Array, own: Uint8Array, colours: Colours, z: ShadowSizes, none: number): Uint8Array {
  const lab = labOf(Uint8Array.from(colours.flat())), its = labOf(own), out = new Uint8Array(paint.length), off = new Float32Array(paint.length).fill(Infinity), list: number[] = [], middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  for (const s of found) for (const t of s.triangles) { out[t] = 1; paint[t] = s.to; off[t] = 0; list.push(t); }
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!, to = paint[t]!, c = lab.subarray(3 * to, 3 * to + 3);
    if (o < 0 || paint[o] === none || c[0]! - its[3 * o]! < z.edge || (paint[o] !== to && (c[0]! - its[3 * o]! >= z.darker || turnOf(its, 3 * o, c) > z.hueDeg))) continue;
    const d = off[t]! + Math.hypot(middle(t, 0) - middle(o, 0), middle(t, 1) - middle(o, 1), middle(t, 2) - middle(o, 2));
    if (d <= z.edgeMm && d < off[o]!) { off[o] = d; out[o] = 1; paint[o] = to; list.push(o); }
  }
  return out;
}

/** What is kept of shadows that were taken, so that each can be put back. `mesh`: divided along the picture. `opened`: as it came in, `rgb` being the colours of the original. Null for one on skin that had another colour before: it could not be put back, so it is not taken. */
export function takenFrom(mesh: Local, found: readonly Streak[], own: Uint8Array, opened: Local, rgb: Uint8Array): (TakenShadow | null)[] {
  const its = new Map<number, number>();
  if (found.length) opened.source.forEach((s, t) => { if (s >= 0) its.set(s, (its.get(s) ?? 0) + triangleArea(opened.positions, opened.indices, t)); });
  return found.map(({ triangles, mm2 }) => {
    const on = new Map<number, number>(), mean = [0, 0, 0];
    for (const t of triangles) { const a = triangleArea(mesh.positions, mesh.indices, t), s = mesh.source[t]!; for (let k = 0; k < 3; k++) mean[k]! += (a * own[3 * t + k]!) / mm2; if (s >= 0) on.set(s, (on.get(s) ?? 0) + a); }
    // Of a triangle that its edge goes through, those with the most of it in the shadow.
    const faces = [...on].filter(([s, a]) => a >= its.get(s)! / 2).map(([s]) => s).sort((a, b) => a - b);
    if (!faces.length) return null;
    const off = (s: number): number => Math.hypot(...mean.map((v, k) => rgb[3 * s + k]! - v)), like = faces.reduce((a, b) => (off(b) < off(a) ? b : a)), list: number[] = [];
    for (const s of faces) if (list.length && list.at(-2)! + list.at(-1)! === s) list[list.length - 1]!++; else list.push(s, 1);
    return { like, faces: list };
  });
}

/**
 * Every place of a model that could be a shadow in a fold, the largest first, for the user to say whether it is one: a dark line painted in a groove looks the
 * same. `triangles`: what would take the colour round it, with its soft edge; `like`: a triangle of the original that has that.
 */
export function foldShadows(mesh: Local, paint: HealPaint, grooves: Grooves, z: ShadowSizes, fix: FaultSizes['fix'], least: number, most: number): (Pick<Fault, 'at' | 'way' | 'rgb' | 'to' | 'mm2' | 'triangles' | 'like'>)[] {
  const { positions: p, indices: x, source } = mesh, n = source.length, near = neighboursOf(x, p.length / 3), own = new Uint8Array(3 * n), kind = new Uint8Array(n).fill(NONE);
  for (let t = 0; t < n; t++) { const m = Math.max(source[t]!, likeOf(source[t]!)); if (m < 0) continue; own.set(paint.rgb.subarray(3 * m, 3 * m + 3), 3 * t); kind[t] = paint.kind(own[3 * t]!, own[3 * t + 1]!, own[3 * t + 2]!); }
  const colours = paint.colours.map((c) => c.rgb), found = streaksIn(mesh, kind, near, own, grooves.deep, colours, NONE, z).filter((s) => s.mm2 >= least && maybeShadow(s, z));
  if (!found.length) return [];
  const face = faceIn(mesh, kind, colours, near, z.eyeMm, z.inMm2), area = Float64Array.from({ length: n }, (_, t) => triangleArea(p, x, t)), tree = new TriTree(p, x), out: ReturnType<typeof foldShadows> = [];
  for (const { triangles, to, mm2 } of found.filter((s) => !s.triangles.some((t) => face[t])).sort((a, b) => b.mm2 - a.mm2)) {
    const seen = seenFromOutside(mesh, tree, triangles, area), rgb: Vec3 = [0, 0, 0];
    if (!seen) continue;
    for (const t of triangles) for (let k = 0; k < 3; k++) rgb[k]! += (area[t]! * own[3 * t + k]!) / mm2;
    out.push({ ...seen, rgb, mm2, ...asFixed(mesh, paint, near, triangles, fix, to, (_, o) => !face[o]) });
    if (out.length >= most) break;
  }
  return out;
}
/** Where a shadow that was taken lay on the model as it is now: what lies nearest to those triangles of the original, and has another colour now. */
export function takenSkin(mesh: Local, model: TriMesh, tree: TriTree, { faces, like }: TakenShadow): number[] {
  const on = new Set<number>(), { positions: p, indices: x, source } = mesh, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], out: number[] = [];
  for (let i = 0; i < faces.length; i += 2) for (let s = faces[i]!; s < faces[i]! + faces[i + 1]!; s++) on.add(s);
  for (const s of on) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { const v = model.positions[3 * model.indices[3 * s + c]! + k]!; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); }
  for (let t = 0; t < source.length; t++) {
    // Its own skin as it came: it was given nothing, or has been put back.
    if (source[t]! >= -1 || source[t] === madeLike(like)) continue;
    const m = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3);
    if (m.every((v, k) => v >= lo[k]! - AWAY_MM && v <= hi[k]! + AWAY_MM) && on.has(tree.nearestTriangle(m[0]!, m[1]!, m[2]!, AWAY_MM))) out.push(t);
  }
  return out;
}

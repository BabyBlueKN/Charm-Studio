/**
 * What a thing is on one part of a figure that was cut, told by where it was on the whole figure (CX-56). A part has its own top and bottom:
 * the end of a skirt that was cut across is no leg, and an arm that lies on its own is no tail. What is not sure gets no name here; the app
 * calls that by its colour and its place.
 */
import type { Limb, LimbKind } from './limbs';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';

/**
 * How far the whole figure reaches and its middle, mm, in the place its parts have too. `front`: the way it faces, level, length 1, told once
 * from the whole of it (`PickJob.front`). A part alone does not tell: it may have no eyes, and two spots of a shade in hair look like some.
 */
export interface WholeFigure { low: Vec3; high: Vec3; centre: Vec3; front: Vec3 }
/**
 * Shares of the height of the whole figure, and of its width from its left to its right. `whole`: a part that reaches at least this share of the
 * figure every way is the figure itself, a few small things taken off it.
 */
export interface WholeSizes {
  whole: number;
  /** A leg ends below `end` and begins below `joint`, at least `side` beside the middle. One that lies wholly below `foot` is only a foot. */
  leg: { end: number; joint: number; side: number; foot: number };
  /** An arm begins between `from` and `to`, and ends at least `side` beside the middle, further out than it begins and neither further than `back` of the height behind the middle: long hair is no arm. */
  arm: { from: number; to: number; side: number; back: number };
  /** A head ends above `end`, and begins no further beside the middle than `side`. It has eyes: the top of hair is none. */
  head: { end: number; side: number };
  /** A tail begins below `joint`, no further beside the middle than `side`. */
  tail: { joint: number; side: number };
  /** A face reaches above `top`, with its middle above `mid`; an ear begins above `mid`. */
  face: { top: number; mid: number };
  /** What ends this near to the face of a cut, of the height, was cut there: nobody knows what it was. Not for a head. */
  nearCut: number;
  /** Two eyes lie higher than `above`, before the middle of the figure. They are on one level, and as far in front, to within `level` of the height, and their middle is as near to the middle of the figure as this share of how far they are apart. Each has at least `least` times the height squared: a speck is none. */
  eyes: { above: number; level: number; middle: number; least: number };
  /** A belly is at least `tall` times as tall as wide, two arms in front of the body are not, and has at least `least` times the height squared: a bodice or a bow is none. */
  belly: { tall: number; least: number };
}

/** What lies in this share of the height above its lowest point is what a figure stands on. */
const STANDS_ON = 0.1;
export function wholeFigure({ positions: p }: TriMesh, front: Vec3): WholeFigure {
  const low: Vec3 = [Infinity, Infinity, Infinity], high: Vec3 = [-Infinity, -Infinity, -Infinity], mean: Vec3 = [0, 0, 0];
  for (let i = 0; i < p.length; i++) { const k = i % 3, v = p[i]!; low[k] = Math.min(low[k]!, v); high[k] = Math.max(high[k]!, v); mean[k]! += (3 * v) / p.length; }
  // Of what it stands on as well. The one in the middle of the three: a long braid moves the middle of the points, a tail that of the box.
  const from = [Infinity, Infinity], to = [-Infinity, -Infinity], foot = low[2] + STANDS_ON * (high[2] - low[2]);
  for (let i = 0; i < p.length; i += 3) if (p[i + 2]! <= foot) for (const k of [0, 1] as const) { from[k] = Math.min(from[k]!, p[i + k]!); to[k] = Math.max(to[k]!, p[i + k]!); }
  const centre = mean.map((m, k) => (k === 2 ? m : [m, (low[k]! + high[k]!) / 2, (from[k]! + to[k]!) / 2].sort((a, b) => a - b)[1]!)) as Vec3;
  return { low, high, centre, front };
}
/** The figure a part was cut from, or null for a part that is as large as the figure itself: there everything is where it was. */
export function cutFrom(mesh: TriMesh, figure: WholeFigure | undefined, { whole }: Pick<WholeSizes, 'whole'>): WholeFigure | null {
  if (!figure) return null;
  const { low, high } = wholeFigure(mesh, figure.front);
  return [0, 1, 2].some((k) => high[k]! - low[k]! < whole * (figure.high[k]! - figure.low[k]!)) ? figure : null;
}
/** Whether a place lies within `mm` of a face that a cut left. */
export function nearFace({ positions: p, indices: x }: TriMesh, cutFace: ArrayLike<number> | null, at: Vec3, mm: number): boolean {
  if (cutFace) for (let i = 0; i < x.length; i++) if (cutFace[Math.floor(i / 3)] && Math.hypot(p[3 * x[i]!]! - at[0], p[3 * x[i]! + 1]! - at[1], p[3 * x[i]! + 2]! - at[2]) < mm) return true;
  return false;
}
/** What a limb of such a part is for sure, or 'other'. `front`: the way the figure faces, length 1, level. `ends`: whether a cut went through its end. */
export function sureKind(limb: Pick<Limb, 'kind' | 'plane' | 'tip'>, { low, high, centre }: WholeFigure, front: Vec3, S: WholeSizes, ends: boolean): LimbKind {
  if (limb.kind === 'other') return 'other';
  const left: Vec3 = [-front[1], front[0], 0], tall = high[2] - low[2] || 1, wide = Math.abs(left[0]) * (high[0] - low[0]) + Math.abs(left[1]) * (high[1] - low[1]) || 1;
  const at = (q: Vec3): { up: number; side: number; ahead: number } => ({ up: (q[2] - low[2]) / tall, side: ((q[0] - centre[0]) * left[0] + (q[1] - centre[1]) * left[1]) / wide, ahead: (q[0] - centre[0]) * front[0] + (q[1] - centre[1]) * front[1] });
  const joint = at(limb.plane.point), end = at(limb.tip), beside = Math.abs(joint.side);
  if (limb.kind === 'ear') return joint.up > S.face.mid ? 'ear' : 'other';
  if (end.up > S.head.end && end.up > joint.up && beside < S.head.side) return 'head';
  if (ends) return 'other';
  if (end.up < S.leg.end && joint.up < S.leg.joint && joint.up > end.up && Math.abs(end.side) > S.leg.side && beside > S.leg.side) return 'leg';
  if (beside < S.tail.side && joint.up < S.tail.joint && joint.ahead < 0 && end.ahead < joint.ahead && Math.abs(end.side) < S.arm.side) return 'tail';
  if (joint.up > S.arm.from && joint.up < S.arm.to && end.side * joint.side > 0 && Math.abs(end.side) > S.arm.side && Math.abs(end.side) > beside && Math.min(joint.ahead, end.ahead) > -S.arm.back * tall) return 'arm';
  return 'other';
}
/** How much of the edge of an area lies along another one, 0 to 1. `near`: the triangle beyond each side, -1 for none. */
export function edgeAlong(near: ArrayLike<number>, triangles: ArrayLike<number>, own: (t: number) => boolean, other: (t: number) => boolean): number {
  let edge = 0, its = 0;
  for (let i = 0; i < triangles.length; i++) for (let k = 0; k < 3; k++) {
    const o = near[3 * triangles[i]! + k]!;
    if (o < 0 || own(o)) continue;
    edge++;
    if (other(o)) its++;
  }
  return its / (edge || 1);
}
/** Whether most of an area was made by a cut: the hole an eye came out of has the colour of that eye, and is none. */
export function mostlyMade({ positions, indices, source }: TriMesh, triangles: ArrayLike<number>): boolean {
  let all = 0, made = 0;
  for (let i = 0; source && i < triangles.length; i++) { const t = triangles[i]!, a = triangleArea(positions, indices, t); all += a; if (source[t]! < 0) made += a; }
  return made > all / 2;
}

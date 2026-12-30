/**
 * What a thing is on one part of a figure that was cut, told by where it was on the whole figure (CX-56). A part has its own top and bottom:
 * the end of a skirt that was cut across is no leg, and an arm that lies on its own is no tail. What is not sure gets no name here; the app
 * calls that by its colour and its place.
 */
import type { Limb, LimbKind } from './limbs';
import type { TriMesh, Vec3 } from './types';

/** How far the whole figure reaches and the middle of its points, mm, in the place its parts have too. */
export interface WholeFigure { low: Vec3; high: Vec3; centre: Vec3 }
/**
 * Shares of the height of the whole figure, and of its width from its left to its right. `whole`: a part that reaches at least this share of the
 * figure every way is the figure itself, a few small things taken off it.
 */
export interface WholeSizes {
  whole: number;
  /** A leg ends below `end` and begins below `joint`, at least `side` beside the middle. */
  leg: { end: number; joint: number; side: number };
  /** An arm begins between `from` and `to`, and ends at least `side` beside the middle, further out than it begins. */
  arm: { from: number; to: number; side: number };
  /** A head ends above `end`, and begins no further beside the middle than `side`. */
  head: { end: number; side: number };
  /** A tail begins below `joint`, no further beside the middle than `side`. */
  tail: { joint: number; side: number };
  /** A face reaches above `top`, with its middle above `mid`; an ear begins above `mid`. */
  face: { top: number; mid: number };
  /** What ends this near to the face of a cut, of the height, was cut there: nobody knows what it was. Not for a head. */
  nearCut: number;
  /** Two eyes are on one level, and as far in front, to within `level` of the height, and their middle is as near to the middle of the figure as this share of how far they are apart. Each has at least `least` times the height squared: a speck is none. */
  eyes: { level: number; middle: number; least: number };
  /** A belly is at least this many times as tall as wide: two arms in front of the body are not. */
  bellyTall: number;
}

export function wholeFigure({ positions: p }: TriMesh): WholeFigure {
  const low: Vec3 = [Infinity, Infinity, Infinity], high: Vec3 = [-Infinity, -Infinity, -Infinity], centre: Vec3 = [0, 0, 0];
  for (let i = 0; i < p.length; i++) { const k = i % 3, v = p[i]!; low[k] = Math.min(low[k]!, v); high[k] = Math.max(high[k]!, v); centre[k]! += (3 * v) / p.length; }
  return { low, high, centre };
}
/** The figure a part was cut from, or null for a part that is as large as the figure itself: there everything is where it was. */
export function cutFrom(mesh: TriMesh, figure: WholeFigure | undefined, { whole }: Pick<WholeSizes, 'whole'>): WholeFigure | null {
  if (!figure) return null;
  const { low, high } = wholeFigure(mesh);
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
  if (joint.up > S.arm.from && joint.up < S.arm.to && end.side * joint.side > 0 && Math.abs(end.side) > S.arm.side && Math.abs(end.side) > beside) return 'arm';
  return 'other';
}

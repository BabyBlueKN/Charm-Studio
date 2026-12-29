/**
 * Colours on thin shapes, such as the ribbons of a lacing 1 mm wide (owner, 2026-12-25: "none worked properly on the crosses"):
 *  - Grooves as wide as usual run together on such a shape, so a click found next to nothing. Then they are looked for once more, finer.
 *  - A wrong bit that runs into the large area beside it is no patch of its own. It is a part of the shape it lies on, and takes its colour.
 *  - A stroke can stay inside the shapes it goes along: the brush is mostly wider than they are.
 * Later (CX-83) such shapes are taken as what they are, islands above the grooves round them (`shapesOf` in plates.ts): finer grooves let the colour of a
 * ribbon that goes under another run out over its end. And a click on a lacing that is painted as such does not wipe it away: it cleans the ribbon.
 */
import type { Local } from './cut';
import { openSides, pieceOf, putBack, type ColourLineSizes } from './colourLines';
import { evenArea, fillFind, mainColour, ownColour, sizesFor, type FillSizes } from './fill';
import { furthestOff, nearestTo, strokeCut, under, type HealFailed, type HealFound, type HealMark, type HealPaint, type Healed } from './heal';
import { heldShare, plateAt, type Plates } from './plates';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { likeOf, madeLike, type Vec3 } from './types';

export interface ThinSizes {
  /** So much finer grooves are looked for on a thin shape, and at least so deep, mm. */
  fine: number;
  depthMm: number;
  /** An area is thin up to this width, and nothing at all below this size. */
  widthMm: number;
  leastMm2: number;
  /** A stroke goes along an area when this share of it lies there. */
  strokeShare: number;
  /** Shapes that stand out: see `HealMark.raised`. A patch so many times as large as the paint on the one it was clicked on is a painted pattern. */
  raised: { edgeMm: number; evenMm: number; restMm: number; ownShare: number };
  patternTimes: number;
  /** How round such a patch is at most, a disc being 1: a lacing is long and narrow, a smudge over some strands is not. */
  roundMost: number;
  /** One of which less of the edge lies in a groove half as deep as asked for is none, but a piece of something larger. */
  heldShare: number;
}
/** The areas between grooves at least so deep, looked for so much finer; `raised`: the shapes that stand out by so much. */
export type PlatesFor = (leastMm: number, fine?: number, raised?: boolean) => Plates;
/** The areas that a mark goes by. */
export const platesOn = (mark: HealMark, platesFor: PlatesFor): Plates => platesFor(mark.fill!, mark.fine, !!mark.raised);
/** Twice the area by the length of its edge: about how wide it is. */
function wideOf({ shape: { edge }, mm2 }: HealFound): number {
  let round = 0;
  for (let i = 0; i < edge.length; i += 6) round += Math.hypot(edge[i]! - edge[i + 3]!, edge[i + 1]! - edge[i + 4]!, edge[i + 2]! - edge[i + 5]!);
  return round ? (2 * mm2) / round : Infinity;
}

/** A mark that fills an area, with the finer grooves when what it is on is too thin for the usual ones. */
export function fitted(mesh: Local, mark: HealMark, platesFor: PlatesFor, sizes: FillSizes, thin: ThinSizes): HealMark {
  if (mark.fill === undefined || mark.turns !== undefined) return mark;
  const usual = fillFind(mesh, mark, platesFor(mark.fill), sizes);
  if (!usual.ok) return mark;
  if (usual.mm2 >= thin.leastMm2 && wideOf(usual) >= thin.widthMm) return mark;
  const own: HealMark = { ...mark, raised: { ...thin.raised } }, shape = fillFind(mesh, own, platesOn(own, platesFor), sizesFor(sizes, own));
  if (shape.ok && shape.mm2 >= thin.leastMm2 && wideOf(shape) < thin.widthMm && heldShare(mesh, plateAt(mesh, platesOn(own, platesFor), nearestTo(mesh, mark.lines[0]![0]!), sizesFor(sizes, own)), mark.fill / 2) >= thin.heldShare) return own;
  const next: HealMark = { ...mark, fill: Math.min(mark.fill, thin.depthMm), fine: thin.fine }, found = fillFind(mesh, next, platesOn(next, platesFor), sizesFor(sizes, next));
  return found.ok && found.mm2 >= thin.leastMm2 ? next : mark;
}

/** A click on a bit that is no patch of its own: the shape it is on, when most of that has another colour. Null when it is of the colour of its shape. */
export function onShape(mesh: Local, paint: HealPaint, mark: HealMark, leastMm: number, platesFor: PlatesFor, sizes: FillSizes, thin: ThinSizes, mostMm2: number): HealMark | null {
  const spot = mark.lines[0]?.[0], at = spot ? nearestTo(mesh, spot) : -1;
  if (at < 0) return null;
  const next = fitted(mesh, { lines: mark.lines, ...(mark.to !== undefined && { to: mark.to }), fill: leastMm }, platesFor, sizes, thin), { on } = plateAt(mesh, platesOn(next, platesFor), at, sizesFor(sizes, next)), main = mainColour(mesh, paint, on);
  let mm2 = 0;
  for (let t = 0; t < on.length; t++) if (on[t]) mm2 += triangleArea(mesh.positions, mesh.indices, t);
  const kind = (s: number): number => { const m = Math.max(s, likeOf(s)); return paint.kind(paint.rgb[3 * m]!, paint.rgb[3 * m + 1]!, paint.rgb[3 * m + 2]!); };
  // A colour chosen for the bit is for the bit: the whole shape takes it only when that is the shape's own colour.
  return main !== null && mm2 <= mostMm2 && kind(main) !== kind(mesh.source[at]!) && (mark.to === undefined || kind(mark.to) === kind(main)) ? { ...next, to: mark.to ?? main } : null;
}

/**
 * A click on a small shape that stands out and is painted as a part of a pattern, as one ribbon of a lacing: the shape, to be filled with its own colour up
 * to its grooves. For a click the whole lacing is one patch on the dress, and it would be gone. Null for a patch that keeps to no shapes, or only to one: a smudge
 * that lies over some strands goes as before, and does not fill one of them.
 */
export function inPattern(mesh: Local, paint: HealPaint, mark: HealMark, found: HealFound, leastMm: number, platesFor: PlatesFor, sizes: FillSizes, thin: ThinSizes): HealMark | null {
  const spot = mark.lines[0]?.[0], at = spot && mark.to === undefined ? nearestTo(mesh, spot) : -1, { mm2 } = found;
  // Four pi times the area by the square of its edge.
  if (at < 0 || (Math.PI * wideOf(found) ** 2) / mm2 > thin.roundMost) return null;
  const next = fitted(mesh, { lines: mark.lines, fill: leastMm }, platesFor, sizes, thin);
  if (!next.raised) return null;
  const { positions: p, indices: x } = mesh, { on, near } = plateAt(mesh, platesOn(next, platesFor), at, sizesFor(sizes, next)), own = ownColour(mesh, paint, on, near, thin.raised.ownShare);
  let its = 0;
  on.forEach((v, t) => { if (v) its += triangleArea(p, x, t); });
  // The patch runs on over the shapes beside this one.
  return own && mm2 >= thin.patternTimes * own.share * its ? { ...next, to: own.triangle } : null;
}

/** Places along a stroke that are looked at, and the most areas it can go along. */
const MOST_SPOTS = 60, MOST_AREAS = 8;
/** Inside a shape a stroke also takes the skin under its bulge, down to its foot, but not the other side of a sheet: up to 120 degrees from the eye. */
const PAST = -0.5;
/** The areas that a stroke goes along: those with at least `share` of its length, and the one with most of it. One of more than `mostMm2` is a surface, not a shape: it does not count, and when most of the stroke lies there nothing does. */
function alongOf(mesh: Local, mark: HealMark, plates: Plates, sizes: FillSizes, share: number, mostMm2: number): Uint8Array {
  // Every bit of the stroke counts by its length, a click as one.
  const r = mark.radiusMm!, spots: { at: Vec3; mm: number }[] = [];
  for (const l of mark.lines) if (l.length < 2) spots.push(...l.map((at) => ({ at, mm: 1e-3 }))); else for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1]!, l[i]!], mm = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(mm / Math.max(0.25, 0.5 * r)));
    for (let k = 0; k < n; k++) spots.push({ at: a.map((v, j) => v + ((k + 0.5) / n) * (b[j]! - v)) as Vec3, mm: mm / n });
  }
  const every = Math.max(1, Math.ceil(spots.length / MOST_SPOTS)), areas: { on: Uint8Array; mm: number }[] = [], on = new Uint8Array(mesh.source.length);
  let long = 0;
  for (let i = 0; i < spots.length; i += every) {
    const { at, mm } = spots[i]!, t = nearestTo(mesh, at);
    if (t < 0) continue;
    long += mm;
    let its = areas.find((a) => a.on[t]);
    if (!its && areas.length < MOST_AREAS) areas.push((its = { on: plateAt(mesh, plates, t, sizes).on, mm: 0 }));
    if (its) its.mm += mm;
  }
  const most = Math.max(...areas.map((a) => a.mm)), large = (a: { on: Uint8Array }): boolean => { let mm2 = 0; a.on.forEach((v, t) => { if (v) mm2 += triangleArea(mesh.positions, mesh.indices, t); }); return mm2 > mostMm2; };
  for (const a of areas) if (a.mm >= Math.min(most, share * long)) if (!large(a)) a.on.forEach((v, t) => { if (v) on[t] = 1; }); else if (a.mm === most) return on.fill(0);
  return on;
}
/**
 * A stroke made to stay inside the shapes it goes along; null where they have no edge near, such as on a face: there it paints as wide as it is.
 * What it is made with is kept in the mark, so that a saved one comes out the same.
 */
export function staying(mesh: Local, mark: HealMark, leastMm: number, platesFor: PlatesFor, sizes: FillSizes, thin: ThinSizes, mostMm2: number): HealMark | null {
  const points = mark.lines.flat(), some = [0.1, 0.3, 0.5, 0.7, 0.9].map((s) => points[Math.min(points.length - 1, Math.floor(s * points.length))]).filter((q): q is Vec3 => !!q);
  if (mark.radiusMm === undefined || !some.length) return null;
  const by = some.map((at) => fitted(mesh, { lines: [[at]], fill: leastMm }, platesFor, sizes, thin)), one = by.find((m) => m.raised) ?? by.find((m) => m.fine !== undefined) ?? by[0]!;
  const next: HealMark = { ...mark, fill: one.fill!, ...(one.fine !== undefined && { fine: one.fine }), ...(one.raised && { raised: one.raised }), stay: thin.strokeShare }, on = alongOf(mesh, next, platesOn(next, platesFor), sizesFor(sizes, next), thin.strokeShare, mostMm2);
  let mm2 = 0;
  for (let t = 0; t < on.length; t++) if (on[t]) mm2 += triangleArea(mesh.positions, mesh.indices, t);
  return mm2 >= thin.leastMm2 ? next : null;
}
/** The skin that such a stroke goes over, by whole triangles: for a coat, which divides nothing. */
export function strokeInside(mesh: Local, mark: HealMark, plates: Plates, sizes: FillSizes, mostMm2: number): Uint8Array {
  const on = alongOf(mesh, mark, plates, sizes, mark.stay ?? 0, mostMm2), brushed = under(mesh, neighboursOf(mesh.indices, mesh.positions.length / 3), mark, 0, PAST);
  return on.map((v, t) => (v && brushed[t] ? 1 : 0));
}
/** Paints such a stroke. Without `to` it gives the shapes the colour that most of them has. */
export function brushWithin(mesh: Local, paint: HealPaint, mark: HealMark, plates: Plates, sizes: FillSizes, lines: ColourLineSizes, stepMm: number, mostMm2: number): Healed | HealFailed {
  const r = mark.radiusMm!, points = mark.lines.flat();
  if (!points.length) return { ok: false, why: 'missed' };
  const on = alongOf(mesh, mark, plates, sizes, mark.stay ?? 0, mostMm2);
  const to = mark.to ?? mainColour(mesh, paint, on);
  if (to === null) return { ok: false, why: 'missed' };
  // A small shape brushed all over but for a rim takes the colour to its edge.
  if (mark.raised && furthestOff(mesh, mark.lines, (t) => !!on[t]) <= r + mark.raised.restMm) {
    const { mesh: whole, inside } = evenArea(mesh, on, sizes, lines), like = madeLike(to), source = Int32Array.from(whole.source, (t, i) => (inside[i] ? like : mesh.source[t]!));
    let mm2 = 0;
    whole.source.forEach((t, i) => { if (inside[i] && mesh.source[t] !== like) mm2 += triangleArea(whole.positions, whole.indices, i); });
    return mm2 > 0 ? { ok: true, mesh: { ...whole, source }, mm2 } : { ok: false, why: 'same' };
  }
  const { mesh: laid, inside } = evenArea(mesh, on, sizes, lines), like = madeLike(to), self: Local = { ...laid, source: Int32Array.from(inside, (_, t) => t) }, p = self.positions, seeds: number[] = [];
  const lo = [0, 1, 2].map((k) => Math.min(...points.map((q) => q[k]!)) - r), hi = [0, 1, 2].map((k) => Math.max(...points.map((q) => q[k]!)) + r);
  for (let v = 0; v < p.length / 3; v++) if ([0, 1, 2].every((k) => p[3 * v + k]! >= lo[k]! && p[3 * v + k]! <= hi[k]!)) seeds.push(v);
  for (const q of points.length > MOST_SPOTS ? [points[0]!, points.at(-1)!] : points) { const t = nearestTo(self, q); seeds.push(...self.indices.subarray(3 * t, 3 * t + 3)); }
  // With more skin round it when a triangle at the border of the piece was divided, and at last with all of it.
  for (const reach of [2 * r + 1, 8 * r + 8, Infinity]) {
    const piece = pieceOf(self, inside, [...new Set(seeds)], reach), cut = strokeCut(piece.mesh, mark, stepMm);
    if (reach < Infinity && openSides(cut) !== openSides(piece.mesh)) continue;
    const brushed = under(cut, neighboursOf(cut.indices, cut.positions.length / 3), mark, 0, PAST), paints = Uint8Array.from(cut.source, (t, i) => (inside[t] && brushed[i] ? 1 : 0));
    const { mesh: whole, paint: painted } = putBack(self, new Uint8Array(inside.length), piece, cut, paints);
    let mm2 = 0;
    const source = Int32Array.from(whole.source, (t, i) => { const was = mesh.source[laid.source[t]!]!; if (!painted[i]) return was; if (was !== like) mm2 += triangleArea(whole.positions, whole.indices, i); return like; });
    return mm2 > 0 ? { ok: true, mesh: { ...whole, source }, mm2 } : { ok: false, why: 'same' };
  }
  return { ok: false, why: 'stuck' };
}

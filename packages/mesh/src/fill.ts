/**
 * One area between grooves filled with one clean colour (CX-67): a stripe of a sleeve, a plate of a shell, whatever was painted on it. The
 * area is found by the shape (plates.ts); its edge is laid even as Fix colours does. The shape does not change.
 */
import { choiceShape } from './choice';
import { evenLines, openSides, pieceOf, putBack, spread, type ColourLineSizes } from './colourLines';
import type { Local } from './cut';
import { nearestTo, type HealFailed, type HealFound, type HealMark, type HealPaint, type Healed } from './heal';
import { plateAt, type PlateSizes, type Plates } from './plates';
import type { StripeSizes } from './stripes';
import { triangleArea } from './topology';
import { likeOf, madeLike } from './types';

export interface FillSizes extends PlateSizes {
  /** Skin this narrow between the area and one that was filled before goes with it, mm. */
  betweenMm: number;
  /** Its edge is laid as stiff as this, and moves up to so far, mm. Always, also where its teeth are larger than Fix colours takes for teeth. */
  evenMm: number;
  mostMm: number;
  /** Which areas are the stripes of one ring. */
  stripes: StripeSizes;
}
const model = (s: number): number => Math.max(s, likeOf(s));

/** The area a click would fill, without changing anything. */
export function fillFind(mesh: Local, mark: HealMark, plates: Plates, sizes: FillSizes): HealFound | HealFailed {
  const at = mark.lines[0]?.[0] ? nearestTo(mesh, mark.lines[0][0]) : -1;
  if (at < 0) return { ok: false, why: 'missed' };
  const { on, near } = plateAt(mesh, plates, at, sizes);
  let mm2 = 0;
  for (let t = 0; t < on.length; t++) if (on[t]) mm2 += triangleArea(mesh.positions, mesh.indices, t);
  return { ok: true, shape: choiceShape(mesh, near, on), mm2 };
}

/** How much of an area has each colour of the model, the most first: colour and mm2. */
function coloursOn({ positions, indices, source }: Local, paint: HealPaint, on: Uint8Array): [number, number][] {
  const by = new Map<number, number>();
  on.forEach((v, t) => { const s = v ? model(source[t]!) : -1, k = s < 0 ? 255 : paint.kind(paint.rgb[3 * s]!, paint.rgb[3 * s + 1]!, paint.rgb[3 * s + 2]!); if (k !== 255) by.set(k, (by.get(k) ?? 0) + triangleArea(positions, indices, t)); });
  return [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}
/** The colour of the model that most of an area has, by its triangle. */
export function mainColour(mesh: Local, paint: HealPaint, on: Uint8Array): number | null {
  const most = coloursOn(mesh, paint, on)[0];
  return most ? paint.colours[most[0]]!.triangle : null;
}
/**
 * The colour of a small shape that stands out, and the share of it that has it. Its paint is often shifted against it, so that what it lies on covers
 * the larger part of it: where most has the colour of the skin right beside it, another that covers at least `leastShare` is its own.
 */
export function ownColour(mesh: Local, paint: HealPaint, on: Uint8Array, near: Int32Array, leastShare: number): { triangle: number; share: number } | null {
  const its = coloursOn(mesh, paint, on), all = its.reduce((s, [, a]) => s + a, 0), ring = new Uint8Array(on.length);
  if (!its.length) return null;
  let last: number[] = [];
  on.forEach((v, t) => { if (v) last.push(t); });
  for (let i = 0; i < 3; i++) { const next: number[] = []; for (const t of last) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on[o] && !ring[o]) { ring[o] = 1; next.push(o); } } last = next; }
  const round = coloursOn(mesh, paint, ring)[0]?.[0], [c, a] = (its[0]![0] === round && its[1] && its[1][1] >= leastShare * all ? its[1] : its[0])!;
  return { triangle: paint.colours[c]!.triangle, share: a / all };
}

/** The same areas with all that is looked for so much finer: a ribbon of 1 mm lies in grooves narrower than itself. Two of them come closer to each other than two stripes do, so what is joined between them is less still. */
export const finer = <S extends FillSizes>(sizes: S, fine = 1): S => (fine === 1 ? sizes : { ...sizes, grooveMm: fine * sizes.grooveMm, aroundMm: fine * sizes.aroundMm, edgeMm: fine * sizes.edgeMm, lowMm: fine * sizes.lowMm, betweenMm: fine ** 3 * sizes.betweenMm, evenMm: fine * sizes.evenMm, mostMm: fine * sizes.mostMm });

/** The sizes a mark is made with. The edge of a shape that stands out is in the bottom of its groove already, so it hardly moves. */
export const sizesFor = <S extends FillSizes>(sizes: S, { fine, raised }: Pick<HealMark, 'fine' | 'raised'>): S => (raised ? { ...finer(sizes, 0.5), edgeMm: raised.edgeMm, evenMm: raised.evenMm, mostMm: raised.evenMm / 2 } : finer(sizes, fine));

/** The surface divided along the edge of an area, laid even, and which of its triangles are in the area. Their `source` is the triangle of `mesh` they were. */
export function evenArea(mesh: Local, on: Uint8Array, sizes: FillSizes, lines: ColourLineSizes): { mesh: Local; inside: Uint8Array } {
  const self: Local = { ...mesh, source: Int32Array.from(on, (_, t) => t) }, seeds = between(mesh, (t) => on[t]!, 1, 0);
  if (!seeds.length) return { mesh: self, inside: on };
  const some = pieceOf(self, on, seeds, 2 * lines.mostMm + 3.5), even = evenLines(some.mesh, some.paint, lines, { stepMm: Infinity, evenMm: sizes.evenMm, mostMm: sizes.mostMm }, () => true);
  // Only when the skin beside it still meets it as it did.
  if (!even.lines || openSides(even.mesh) !== openSides(some.mesh)) return { mesh: self, inside: on };
  const { mesh: last, paint: inside } = putBack(self, on, some, even.mesh, even.paint);
  return { mesh: last, inside };
}

/** Fills it: with the colour `to`, or with the one that most of it has already. `plates`: of this surface, or of the one it was before any colour was changed. */
export function fill(mesh: Local, paint: HealPaint, mark: HealMark, plates: Plates, sizes: FillSizes, lines: ColourLineSizes): Healed | HealFailed {
  const at = mark.lines[0]?.[0] ? nearestTo(mesh, mark.lines[0][0]) : -1;
  if (at < 0) return { ok: false, why: 'missed' };
  const { indices: x, source } = mesh, { on, near } = plateAt(mesh, plates, at, sizes);
  const to = mark.to ?? (mark.raised ? ownColour(mesh, paint, on, near, mark.raised.ownShare)?.triangle : mainColour(mesh, paint, on)) ?? null;
  if (to === null) return { ok: false, why: 'missed' };
  const seeds = between(mesh, (t) => on[t]!, 1, 0);
  // Filled before: its edge would only be laid once more, a hair further.
  const like = madeLike(to), rim = seeds.length && source[at] === like ? spread(mesh, seeds, sizes.mostMm) : null;
  if (source[at] === like && !on.some((v, t) => v && source[t] !== like && !(rim && [0, 1, 2].some((k) => rim[x[3 * t + k]!]! < Infinity)))) return { ok: false, why: 'same' };
  // Skin that was given a colour of the model by hand. Not all that has a lent colour: a model made ready has that along all its colour lines.
  const filled = new Set(paint.colours.map((c) => madeLike(c.triangle)));
  const { mesh: last, inside: its } = evenArea(mesh, on, sizes, lines), inside = seeds.length ? joined(last, its, (t) => filled.has(source[last.source[t]!]!), sizes.betweenMm) : its;
  let mm2 = 0, any = false;
  const out = new Int32Array(last.source.length);
  /** Whether it showed that colour all over: a triangle of the original with several on it did not. */
  const alike = (s: number): boolean => (s < 0 || !paint.mixed?.[s]) && model(s) >= 0 && [0, 1, 2].every((k) => paint.rgb[3 * model(s) + k] === paint.rgb[3 * to + k]);
  for (let t = 0; t < out.length; t++) { const was = source[last.source[t]!]!; out[t] = inside[t] ? like : was; if (inside[t] && was !== like) { any = true; if (!alike(was)) mm2 += triangleArea(last.positions, last.indices, t); } }
  return any ? { ok: true, mesh: { ...last, source: out }, mm2 } : { ok: false, why: 'same' };
}

/** The points where triangles of these two kinds meet. */
function between({ indices: x, positions: p }: Local, kind: (t: number) => number, a: number, b: number): number[] {
  const at = new Uint8Array(p.length / 3), out: number[] = [];
  for (let i = 0; i < x.length; i++) { const k = kind((i - (i % 3)) / 3); at[x[i]!]! |= k === a ? 1 : k === b ? 2 : 0; }
  for (let v = 0; v < at.length; v++) if (at[v] === 3) out.push(v);
  return out;
}
/** The area with the slivers between it and skin that had its colour changed before: two edges in the same groove are never quite the same line. */
function joined(mesh: Local, inside: Uint8Array, changed: (t: number) => boolean, mm: number): Uint8Array {
  const { indices: x } = mesh, is = new Uint8Array(inside.length);
  // Which triangle filled before is at each point, as it was before the edge divided it; -2 for several.
  const met = new Int32Array(mesh.positions.length / 3).fill(-1), more = (v: number, t: number): void => { met[v] = met[v] === -1 || met[v] === t ? t : -2; };
  for (let t = 0; t < is.length; t++) if (inside[t]) is[t] = 1; else if (changed(t)) { is[t] = 2; for (let k = 0; k < 3; k++) more(x[3 * t + k]!, mesh.source[t]!); }
  // One triangle by itself was not filled: it is the one a colour is named by.
  let any = false;
  for (let t = 0; t < is.length; t++) if (is[t] === 2) { if ([0, 1, 2].some((k) => met[x[3 * t + k]!] === -2)) any = true; else is[t] = 0; }
  if (!any) return inside;
  const a = spread(mesh, between(mesh, (t) => is[t]!, 1, 0), mm), b = spread(mesh, between(mesh, (t) => is[t]!, 2, 0), mm);
  return inside.map((v, t) => (v || (!is[t] && [0, 1, 2].every((k) => a[x[3 * t + k]!]! + b[x[3 * t + k]!]! <= mm)) ? 1 : 0));
}

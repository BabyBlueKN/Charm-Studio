/**
 * A wrong colour taken off a model by hand (CX-66; owner, 2026-12-24: "fix color problems like this, similar to healing or patch tool in
 * Photoshop"). A click takes the patch it is on, with the smudge round it, and a brush takes what it goes over; the skin there takes the
 * colour that is round it. Where two colours meet beside the patch, the line between them goes on through it as it comes in from both sides.
 * Or the patch takes a colour of the model that was chosen.
 *
 * The shape does not change: triangles are only divided, as in colourLines.ts, and a triangle takes another colour by naming the triangle
 * of the model it is shown as (`madeLike`). Only the skin near the mark is gone through, so that it is done while one waits.
 */
import { alongPicture, halved, longestSide, type PaintedPicture } from './alongPicture';
import type { Local } from './cut';
import { choiceShape } from './choice';
import { evenLines, groupsOf, nearestOf, openSides, pieceOf, putBack, shadeGroups, spread, type AlongSizes, type ColourLineSizes } from './colourLines';
import { paletteOf } from './palette';
import { labOf, neighboursOf } from './regions';
import { divided } from './smoothSeam';
import { withoutSplinters } from './splinters';
import { triangleArea } from './topology';
import { likeOf, madeLike, type TriMesh, type Vec3 } from './types';

export interface HealSizes {
  /** So far round a mark the skin is gone through first, mm, and at most: a longer patch is no patch. */
  reachMm: number;
  mostReachMm: number;
  /** A click takes a patch up to this, mm2. */
  mostMm2: number;
  /** A smudge reaches so far beyond its patch, mm, and the colours round it are read so much further. */
  smudgeMm: number;
  /** So much of the clean skin round it goes too: a picture blends its colours from one dot to the next, mm. */
  rimMm: number;
  roundMm: number;
  /** Skin differs from the colour round the patch when it is further from it than this (CIE Lab, lightness less), or than its own spread there. */
  differs: number;
  mostDiffers: number;
  /** A colour with less of the skin round the patch than this share is a detail beside it, and not carried on into it. */
  leastShare: number;
  /** Skin left between a patch and its smudge goes with them up to this, mm2. */
  holeMm2: number;
  lines: ColourLineSizes;
  picture: AlongSizes;
  mostColours: number;
  /** Lightness counts so much beside the hue when colours are compared: pictures have light and shade painted in. */
  light: number;
  /** Beside a click on no patch of its own, skin this much like it counts to it. */
  alike: number;
  /** A stroke takes all of a patch that is up to so many times as large as what of it lies under the stroke. And a bit of a smudge, mm2. */
  strokeTimes: number;
  crumbMm2: number;
  /** Skin that turns more than this is folded there: the cosine of the angle. */
  foldCos: number;
}
/**
 * One click or one stroke, in the model's own place. `lines`: a click is one point; a stroke has one line for each stretch of it on the model.
 * `radiusMm` and `eye`, of a stroke: how wide, and from where it was drawn, as it takes only what is seen from there. `to`: a triangle of the
 * model as it was opened whose colour it gives; missing: the colour round it. `fill`: a click that fills the area between grooves at least so
 * deep, mm (fill.ts); without `to` it takes the colour that most of it has.
 */
export interface HealMark { lines: Vec3[][]; radiusMm?: number; eye?: Vec3; to?: number; fill?: number; /** With `fill`: grooves are looked for this much finer, for a shape too thin for the usual ones (within.ts). */ fine?: number; /** With `fill`: the areas are small shapes that stand out (`shapesOf`): their edge moves up to `edgeMm` and is laid as stiff as `evenMm`, and a stroke that leaves only skin within `restMm` of it takes a whole one. */ raised?: { edgeMm: number; evenMm: number; restMm: number; /** See `ownColour`. */ ownShare: number }; /** A stroke with `fill` stays inside the areas that this share of it goes along. */ stay?: number; /** With `fill`: all stripes around it too, by turns in `to` and this one; true: in what those beside it have. */ turns?: number | true; /** `lines` are the middles of the triangles that take the colour of `to`, these and no others (onlyThese.ts). */ only?: true }
/** The colours of a model: red, green and blue of each triangle as it was opened, those with several, its picture, and its filament colours. */
export interface HealPaint { rgb: Uint8Array; mixed: Uint8Array | null; picture?: PaintedPicture; kind: (r: number, g: number, b: number) => number; colours: HealColour[] }
/** `triangle`: one that has this colour all over. */
export interface HealColour { rgb: Vec3; triangle: number }
/** Why nothing was done: the click is on no patch but a larger area, the skin has the colour round it already, nothing of the model was met, or the skin could not be put back. */
export type HealWhy = 'large' | 'same' | 'missed' | 'stuck' | 'kept';
export interface HealFound { ok: true; /** The skin that would change, and its edge as pairs of points. */ shape: TriMesh & { edge: Float32Array }; mm2: number }
export interface Healed { ok: true; mesh: Local; /** So much skin looks different now. Fill gives 0 where the skin showed this colour all over already: nothing to tell or to undo. */ mm2: number }
export interface HealFailed { ok: false; why: HealWhy }

const NONE = 255;
/** Places the way on is worked out from, for all colours, and how many shades of each colour are lent. */
const MOST_PLACES = 220, MOST_LENT = 160;
/** Up to here the distance to the edge of a colour is taken at its word, mm. */
const TRUST_MM = 2, OUTWARDS = 0.1, LOOSE = 0.05;
/** So near to the line between two colours a point lies on it, mm. */
const ON_MM = 0.02;

/** What `heal` needs to know of the colours of a model, once for each model. */
export function healPaint(opened: TriMesh, { rgb, mixed, picture }: Pick<HealPaint, 'rgb' | 'mixed' | 'picture'>, sizes: Pick<HealSizes, 'mostColours' | 'lines'>): HealPaint {
  const palette = paletteOf(opened, rgb, sizes.mostColours), shades = shadeGroups(palette.colours.map((c) => c.rgb), sizes.lines), best = shades.rgb.map(() => ({ off: Infinity, triangle: 0 }));
  palette.of.forEach((c, t) => {
    const g = shades.group[c]!, want = shades.rgb[g]!, b = best[g]!;
    // One dot of a triangle with several colours says nothing of the others.
    const off = Math.hypot(rgb[3 * t]! - want[0], rgb[3 * t + 1]! - want[1], rgb[3 * t + 2]! - want[2]) + (mixed?.[t] ? 1000 : 0);
    if (off < b.off) { b.off = off; b.triangle = t; }
  });
  return { rgb, mixed, ...(picture && { picture }), kind: nearestOf(palette.colours.map((c) => c.rgb), shades.group), colours: shades.rgb.map((c, i) => ({ rgb: c, triangle: best[i]!.triangle })) };
}

const model = (s: number): number => Math.max(s, likeOf(s));
const middleOf = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function normalOf({ positions: p, indices: x }: TriMesh, t: number): Vec3 {
  const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as Vec3, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as Vec3;
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}
/** How far a point is from a line through some points. */
function offLine(q: Vec3, line: readonly Vec3[]): number {
  let best = Infinity;
  for (let i = 0; i < Math.max(1, line.length - 1); i++) {
    const a = line[i]!, b = line[i + 1] ?? a, w = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, l = w[0] ** 2 + w[1] ** 2 + w[2] ** 2, s = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * w[0] + (q[1] - a[1]) * w[1] + (q[2] - a[2]) * w[2]) / l)) : 0;
    best = Math.min(best, Math.hypot(q[0] - a[0] - s * w[0], q[1] - a[1] - s * w[1], q[2] - a[2] - s * w[2]));
  }
  return best;
}
/** The triangle nearest to a point that lies on the skin. Without a search tree: it is asked for once or a few times. */
export function nearestTo(mesh: TriMesh, q: Vec3): number {
  const { positions: p, indices: x } = mesh;
  let best = Infinity, is = -1;
  for (let t = 0; t < x.length / 3; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    // Not within its box: no need to look closer.
    let box = 0;
    for (let k = 0; k < 3; k++) { const u = p[a + k]!, v = p[b + k]!, w = p[c + k]!, d = Math.max(Math.min(u, v, w) - q[k]!, q[k]! - Math.max(u, v, w), 0); box += d * d; }
    if (box >= best) continue;
    const d = toTriangle(q, [p[a]!, p[a + 1]!, p[a + 2]!], [p[b]!, p[b + 1]!, p[b + 2]!], [p[c]!, p[c + 1]!, p[c + 2]!]);
    if (d < best) { best = d; is = t; }
  }
  return is;
}
/** The square of how far a point is from a triangle. */
function toTriangle(q: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const, d = [q[0] - a[0], q[1] - a[1], q[2] - a[2]] as const, dot = (u: readonly number[], v: readonly number[]): number => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const ee = dot(e, e), ef = dot(e, f), ff = dot(f, f), ed = dot(e, d), fd = dot(f, d), det = ee * ff - ef * ef, u = ff * ed - ef * fd, v = ee * fd - ef * ed;
  if (det > 0 && u >= 0 && v >= 0 && u + v <= det) { const s = u / det, r = v / det; return Math.hypot(d[0] - s * e[0] - r * f[0], d[1] - s * e[1] - r * f[1], d[2] - s * e[2] - r * f[2]) ** 2; }
  return offLine(q, [a, b, c, a]) ** 2;
}

/** The colours round a patch, each with its usual shade, how far it spreads, and what it is lent from. */
interface Round { kind: number; lab: Vec3; differs: number; share: number }
/** Skin round a mark, with what has the wrong colour on it. */
interface Look {
  piece: ReturnType<typeof pieceOf>;
  /** The piece, divided at the edge of a stroke, and the colour of each of its triangles. */
  base: Local; flat: Uint8Array;
  /** That divided along its picture, its colours, and the triangle of `base` each one is of. */
  fine: Local; own: Uint8Array; lab: Float32Array; kinds: Uint8Array; from: Int32Array; near: Int32Array;
  /** The mark itself, and all that goes with it. */
  core: Uint8Array; wrong: Uint8Array;
  round: Round[];
  /** How far each triangle is from the mark. */
  off: Float64Array;
}

const farBy = (light: number) => (lab: Float32Array, t: number, c: Vec3): number => Math.hypot(light * (lab[3 * t]! - c[0]), lab[3 * t + 1]! - c[1], lab[3 * t + 2]! - c[2]);
/** Which of the colours round the patch a colour is, by its place in the list, or -1 when it is none of them. */
function cleanAs(lab: Float32Array, t: number, round: readonly Round[], light: number): number {
  const far = farBy(light);
  let best = -1, off = Infinity;
  round.forEach((r, i) => { const d = far(lab, t, r.lab); if (d <= r.differs && d < off) { best = i; off = d; } });
  return best;
}
/** The triangles that share a corner with one: a bit of a smudge can hang on the rest by a corner only. */
function aroundOf({ positions, indices: x }: TriMesh): (t: number) => number[] {
  const first = new Int32Array(positions.length / 3 + 1);
  for (const v of x) first[v + 1]!++;
  for (let v = 1; v < first.length; v++) first[v]! += first[v - 1]!;
  const at = first.slice(), of = new Int32Array(x.length);
  x.forEach((v, i) => { of[at[v]!++] = Math.floor(i / 3); });
  return (t) => [0, 1, 2].flatMap((k) => { const v = x[3 * t + k]!; return Array.from(of.subarray(first[v]!, first[v + 1]!)); });
}
/** Takes small bits along that hang on what is taken by a corner only. */
function crumbs(mesh: TriMesh, near: Int32Array, on: Uint8Array, takes: (t: number) => boolean, mostMm2: number): void {
  const beside = aroundOf(mesh), was = on.slice();
  for (const g of groupsOf(Uint8Array.from(on, (_, t) => Number(takes(t))), near, (v) => v === 1)) if (g.reduce((s, t) => s + triangleArea(mesh.positions, mesh.indices, t), 0) < mostMm2 && g.some((t) => beside(t).some((o) => was[o]))) for (const t of g) on[t] = 1;
}
const areasOf = (m: TriMesh): Float64Array => Float64Array.from({ length: m.indices.length / 3 }, (_, t) => triangleArea(m.positions, m.indices, t));

/** What a mark takes: the skin with the wrong colour. */
function lookAt(mesh: Local, paint: HealPaint, mark: HealMark, sizes: HealSizes, wide = 0): Look | HealFailed {
  const points = mark.lines.flat(), brush = mark.radiusMm !== undefined, r = mark.radiusMm ?? 0, far = farBy(sizes.light);
  if (!points.length) return { ok: false, why: 'missed' };
  const at = brush ? -1 : nearestTo(mesh, points[0]!), beyond = sizes.smudgeMm + sizes.roundMm;
  // The points of the skin near the mark: from there it is gone through along the skin.
  const seeds: number[] = [];
  if (brush) {
    const lo = [0, 1, 2].map((k) => Math.min(...points.map((q) => q[k]!)) - r), hi = [0, 1, 2].map((k) => Math.max(...points.map((q) => q[k]!)) + r), p = mesh.positions;
    for (let v = 0; v < p.length / 3; v++) if ([0, 1, 2].every((k) => p[3 * v + k]! >= lo[k]! && p[3 * v + k]! <= hi[k]!) && mark.lines.some((l) => offLine([p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], l) <= r)) seeds.push(v);
    for (const l of mark.lines) if (l.length) for (const q of [l[0]!, l.at(-1)!]) { const t = nearestTo(mesh, q); seeds.push(...mesh.indices.subarray(3 * t, 3 * t + 3)); }
  } else if (at < 0) return { ok: false, why: 'missed' };
  else seeds.push(...mesh.indices.subarray(3 * at, 3 * at + 3));
  const reach = wide || (brush ? 1.3 * beyond : sizes.reachMm), piece = pieceOf(mesh, new Uint8Array(mesh.source.length), [...new Set(seeds)], reach), whole = brush ? strokeCut(piece.mesh, mark, sizes.picture.stepMm) : piece.mesh;
  const flat = new Uint8Array(3 * whole.source.length), mixed = paint.mixed ?? new Uint8Array(paint.rgb.length / 3);
  whole.source.forEach((s, t) => flat.set(paint.rgb.subarray(3 * model(s), 3 * model(s) + 3), 3 * t));
  const cut = paint.picture ? alongPicture(whole, flat, mixed, paint.kind, paint.picture, sizes.picture.stepMm) : { mesh: whole, rgb: flat, from: Int32Array.from(whole.source, (_, t) => t) };
  const { mesh: fine, rgb: own, from } = cut, n = fine.source.length, lab = labOf(own), near = neighboursOf(fine.indices, fine.positions.length / 3), area = areasOf(fine);
  const kinds = Uint8Array.from({ length: n }, (_, t) => paint.kind(own[3 * t]!, own[3 * t + 1]!, own[3 * t + 2]!));

  let core: Uint8Array, smudge = false;
  if (brush) {
    core = under(fine, near, mark, 0);
    if (!core.includes(1)) return { ok: false, why: 'missed' };
    // A stroke that lies mostly on one patch means that patch.
    const sum = (l: readonly number[]): number => l.reduce((s, t) => s + area[t]!, 0), stroke = sum([...core.keys()].filter((t) => core[t]));
    if (mark.to === undefined) for (const g of groupsOf(kinds, near, () => true)) {
      const over = sum(g.filter((t) => core[t])), all = sum(g);
      if (over >= 0.5 * stroke && all <= Math.min(sizes.mostMm2, sizes.strokeTimes * over) && g.every((t) => [0, 1, 2].every((k) => near[3 * t + k]! >= 0))) for (const t of g) core[t] = 1;
    }
  } else {
    const start = nearestTo(fine, points[0]!), flood = (same: (t: number) => boolean): Uint8Array | null | 'edge' => {
      const on = new Uint8Array(n), list = [start];
      let sum = 0;
      on[start] = 1;
      for (const t of list) {
        sum += area[t]!;
        if (sum > sizes.mostMm2) return null;
        for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0) return 'edge'; if (!on[o] && same(o)) { on[o] = 1; list.push(o); } }
      }
      return on;
    };
    // A patch of a colour of its own; or a smudge, which is a shade of the colour round it.
    const its: Vec3 = [lab[3 * start]!, lab[3 * start + 1]!, lab[3 * start + 2]!], found = [flood((t) => kinds[t] === kinds[start]), flood((t) => far(lab, t, its) < sizes.alike)], is = found.find((f): f is Uint8Array => !!f && f !== 'edge');
    if (!is) return found.includes('edge') && reach < sizes.mostReachMm ? lookAt(mesh, paint, mark, sizes, Math.min(sizes.mostReachMm, 2 * reach)) : { ok: false, why: 'large' };
    core = is;
    smudge = is === found[1];
  }
  const cornersOf = (on: Uint8Array): number[] => { const out = new Set<number>(); on.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) out.add(fine.indices[3 * t + k]!); }); return [...out]; };
  const from0 = spread(fine, cornersOf(core), beyond), off = Float64Array.from({ length: n }, (_, t) => (core[t] ? 0 : Math.min(from0[fine.indices[3 * t]!]!, from0[fine.indices[3 * t + 1]!]!, from0[fine.indices[3 * t + 2]!]!)));
  // The skin round the patch has to be there in full.
  if (!brush && reach < sizes.mostReachMm && off.some((d, t) => d < sizes.smudgeMm + 0.5 * sizes.roundMm && [0, 1, 2].some((k) => near[3 * t + k]! < 0))) return lookAt(mesh, paint, mark, sizes, Math.min(sizes.mostReachMm, 2 * reach));

  // Bits of other colours that lie wholly beside the patch go with it: the rest of a smudge. What goes on beyond is a part of the model.
  const wrong = core.slice(), coreMm2 = core.reduce((s, v, t) => s + (v ? area[t]! : 0), 0);
  for (const g of groupsOf(kinds, near, () => true)) {
    if (!g.some((t) => off[t]! < 0.5)) continue;
    // Of a patch that a stroke goes over in part, the rest goes too; and the patch itself when its smudge was clicked.
    const all = g.reduce((s, t) => s + area[t]!, 0), beside = g.reduce((s, t) => s + (core[t] ? 0 : area[t]!), 0);
    if (beside && beside <= Math.max(4, smudge ? sizes.mostMm2 : brush ? 4 * (all - beside) : coreMm2) && g.every((t) => off[t]! <= sizes.smudgeMm)) for (const t of g) wrong[t] = 1;
  }
  // The colours round it, read beyond the smudge where there is enough skin there.
  const facing = [0, 0, 0] as Vec3;
  core.forEach((v, t) => { if (v) normalOf(fine, t).forEach((c, k) => { facing[k]! += c; }); });
  const seen = (t: number): boolean => { const q = normalOf(fine, t); return q[0] * facing[0] + q[1] * facing[1] + q[2] * facing[2] > 0; };
  const about = Array.from({ length: n }, (_, t) => t).filter((t) => !wrong[t] && off[t]! < Infinity && seen(t)), sum = (l: readonly number[]): number => l.reduce((s, t) => s + area[t]!, 0);
  const beyondIt = about.filter((t) => off[t]! > 0.6 * sizes.smudgeMm), ring = sum(beyondIt) >= 0.3 * sum(about) ? beyondIt : about, all = sum(ring), by = new Map<number, number[]>();
  if (!all) return { ok: false, why: 'large' };
  for (const t of ring) { const l = by.get(kinds[t]!); if (l) l.push(t); else by.set(kinds[t]!, [t]); }
  const round: Round[] = [...by].map(([kind, list]) => {
    const share = sum(list) / all, inner = list.filter((t) => [0, 1, 2].every((k) => { const o = near[3 * t + k]!; return o < 0 || kinds[o] === kind; })), flat = inner.length ? inner : list;
    // The shade in the middle, and how far most of it is from that; not where it meets another colour, as those blend there.
    const middle = [0, 1, 2].map((k) => halfway(flat.map((t) => ({ v: lab[3 * t + k]!, w: area[t]! })), 0.5)) as Vec3, wide = halfway(flat.map((t) => ({ v: far(lab, t, middle), w: area[t]! })), 0.75);
    return { kind, share, lab: middle, differs: Math.min(sizes.mostDiffers, Math.max(sizes.differs, 1.6 * wide)) };
  }).filter((c) => c.share >= sizes.leastShare).sort((a, b) => b.share - a.share || a.kind - b.kind);
  if (!round.length) return { ok: false, why: 'large' };
  // The smudge: skin in another shade than what is round it, as far as it hangs on the patch.
  if (mark.to === undefined || !brush) {
    const ours = new Set(round.map((c) => c.kind)), list = [...wrong.keys()].filter((t) => wrong[t]);
    const more = (o: number): boolean => !wrong[o] && off[o]! <= sizes.smudgeMm && ours.has(kinds[o]!) && cleanAs(lab, o, round, sizes.light) < 0;
    for (const t of list) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o >= 0 && !wrong[o] && off[o]! <= sizes.smudgeMm && ours.has(kinds[o]!) && cleanAs(lab, o, round, sizes.light) < 0) { wrong[o] = 1; list.push(o); }
    }
    crumbs(fine, near, wrong, more, sizes.crumbMm2);
  } else wrong.set(core);
  return { piece, base: whole, flat, fine, own, lab, kinds, from, near, core, wrong, round, off };
}
/** The value that this share of the weight lies under. */
function halfway(list: { v: number; w: number }[], share: number): number {
  list.sort((a, b) => a.v - b.v);
  let left = share * list.reduce((s, q) => s + q.w, 0);
  for (const q of list) if ((left -= q.w) <= 0) return q.v;
  return list.at(-1)?.v ?? 0;
}

/** What a stroke goes over: the skin within its width that hangs together with it and is seen from where it was drawn, so never the other side of a thin part. `more`: this much wider. `past`: skin that faces away from there counts up to this cosine. */
export function under(mesh: Local, near: Int32Array, { lines, radiusMm = 0, eye }: HealMark, more: number, past = 0): Uint8Array {
  const n = mesh.source.length, on = new Uint8Array(n), { positions: p, indices: x } = mesh, corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
  for (const line of lines) {
    if (!line.length) continue;
    const mine = new Uint8Array(n), looked = new Uint8Array(n), list = [...new Set(line.map((q) => nearestTo(mesh, q)))].filter((t) => t >= 0), within = radiusMm + more;
    const takes = (t: number): boolean => {
      if (mesh.source[t] === -1) return false;
      const m = middleOf(mesh, t);
      if (eye) { const q = normalOf(mesh, t), to = [eye[0] - m[0], eye[1] - m[1], eye[2] - m[2]] as const; if (q[0] * to[0] + q[1] * to[1] + q[2] * to[2] <= past * Math.hypot(...q) * Math.hypot(...to)) return false; }
      return offLine(m, line) <= within || (more > 0 && [0, 1, 2].some((k) => offLine(corner(x[3 * t + k]!), line) <= within));
    };
    // Where the stroke itself is it goes through, though the middle of a large triangle there lies further off.
    for (const t of list) { looked[t] = 1; if (takes(t) || (more > 0 && mesh.source[t] !== -1)) mine[t] = 1; }
    for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !looked[o]) { looked[o] = 1; if (takes(o)) { mine[o] = 1; list.push(o); } } }
    mine.forEach((v, t) => { if (v) on[t] = 1; });
  }
  return on;
}
/** The surface divided at the edge of a stroke. */
/** How far the furthest of these triangles lies from a stroke, mm. */
export const furthestOff = (mesh: Local, line: readonly Vec3[][], on: (t: number) => boolean): number => { let most = 0; for (let t = 0; t < mesh.source.length; t++) if (on(t)) { const m = middleOf(mesh, t); most = Math.max(most, Math.min(...line.map((l) => (l.length ? offLine(m, l) : Infinity)))); } return most; };
export function strokeCut(mesh: Local, mark: HealMark, stepMm: number): Local {
  const r = mark.radiusMm!, p = Array.from(mesh.positions), small = Math.max(stepMm, 0.3 * r);
  let x: Uint32Array = mesh.indices, from = Int32Array.from(mesh.source, (_, t) => t);
  const now = (): Local => ({ positions: Float32Array.from(p), indices: x, source: from.map((t) => mesh.source[t]!) });
  // Triangles larger than the stroke first: no corner of theirs may lie in it.
  for (let round = 0; round < 24; round++) {
    const m = now(), on = under(m, neighboursOf(x, p.length / 3), mark, small), divide: number[] = [];
    on.forEach((v, t) => { if (v && longestSide(p, x, t).mm > small) divide.push(t); });
    if (!divide.length) break;
    const parts = halved(p, x, divide);
    x = Uint32Array.from(parts.indices);
    from = Int32Array.from(parts.of, (t) => from[t]!);
  }
  const m = now(), on = under(m, neighboursOf(x, p.length / 3), mark, small), f = new Float64Array(p.length / 3).fill(NaN);
  on.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) { const c = x[3 * t + k]!; if (f[c] !== f[c]) { const d = r - Math.min(...mark.lines.filter((l) => l.length).map((l) => offLine([p[3 * c]!, p[3 * c + 1]!, p[3 * c + 2]!], l))); f[c] = Math.abs(d) < ON_MM ? 0 : d; } } });
  const cut = divided(m, f, () => 0, (t) => on[t] === 1).mesh;
  return { ...cut, source: cut.source.map((t) => m.source[t]!) };
}

/**
 * How the colours round a patch go on into it: for each of them a value that is over that of the others where it lies. Each is known round the
 * patch as how far it is to the edge of that colour, and carried on so that it bends as little as it can: a straight edge goes on straight.
 * `edges`: places on the lines between them, with the two colours there; a place with `is` below 0 is one of those.
 */
function wayOn(places: readonly { at: Vec3; is: number; of?: readonly [number, number] }[], edges: readonly { at: Vec3; of: readonly [number, number] }[], kinds: number, most: number, out: Vec3): (q: Vec3) => number[] {
  const m = places.length, o = places.reduce((s, { at }) => s.map((v, k) => v + at[k]! / m) as Vec3, [0, 0, 0] as Vec3), scale = Math.max(1e-6, ...places.map(({ at }) => apart(at, o)));
  // A patch on a round body lies further out than the skin round it: how the colours go outwards is not known, and counts for little.
  const long = Math.hypot(...out) || 1, laid = (q: Vec3): Vec3 => { const d = (1 - OUTWARDS) * q.reduce((s, v, k) => s + ((v - o[k]!) * out[k]!) / long, 0); return q.map((v, k) => (v - o[k]! - (d * out[k]!) / long) / scale) as Vec3; };
  const u = places.map(({ at }) => laid(at)), size = m + 4, a = Array.from({ length: size }, () => new Float64Array(size + kinds));
  for (let i = 0; i < m; i++) {
    const row = a[i]!;
    for (let j = 0; j < m; j++) row[j] = apart(u[i]!, u[j]!) ** 3;
    const near = Math.min(...edges.map((q) => apart(q.at, places[i]!.at)));
    // A little loose: edges have small teeth. More so far from them: the nearest edge may be the one that the patch hides.
    row[i]! += near < TRUST_MM ? LOOSE : 5;
    [1, ...u[i]!].forEach((v, k) => { row[m + k] = v; a[m + k]![i] = v; });
    for (let c = 0; c < kinds; c++) {
      let edge = most;
      if (places[i]!.is < 0 && places[i]!.of!.includes(c)) continue;
      const mine = places[i]!.is === c;
      for (const q of edges) if (q.of.includes(c)) edge = Math.min(edge, apart(q.at, places[i]!.at));
      row[size + c] = mine ? edge : -edge;
    }
  }
  // Skin that is flat says nothing of the way out of it.
  for (let k = 0; k < 4; k++) a[m + k]![m + k] = -1e-6;
  for (let i = 0; i < size; i++) {
    let best = i;
    for (let j = i + 1; j < size; j++) if (Math.abs(a[j]![i]!) > Math.abs(a[best]![i]!)) best = j;
    [a[i], a[best]] = [a[best]!, a[i]!];
    const row = a[i]!, by = row[i]! || 1e-12;
    for (let j = i + 1; j < size; j++) {
      const s = a[j]![i]! / by;
      if (s) for (let k = i; k < size + kinds; k++) a[j]![k]! -= s * row[k]!;
    }
  }
  const w = Array.from({ length: kinds }, (_, c) => {
    const out = new Float64Array(size);
    for (let i = size - 1; i >= 0; i--) { let s = a[i]![size + c]!; for (let k = i + 1; k < size; k++) s -= a[i]![k]! * out[k]!; out[i] = s / (a[i]![i]! || 1e-12); }
    return out;
  });
  return (q) => {
    const v = laid(q), d = u.map((e) => apart(e, v) ** 3);
    return w.map((c) => { let s = c[m]! + c[m + 1]! * v[0] + c[m + 2]! * v[1] + c[m + 3]! * v[2]; for (let i = 0; i < m; i++) s += c[i]! * d[i]!; return s; });
  };
}
/** So many of a list, evenly by their order. */
const someOf = <T>(list: readonly T[], most: number): T[] => (list.length <= most ? [...list] : Array.from({ length: most }, (_, i) => list[Math.floor((i * list.length) / most)]!));

/** The skin a click would take, without changing anything. */
export function healFind(mesh: Local, paint: HealPaint, mark: HealMark, sizes: HealSizes): HealFound | HealFailed {
  const l = lookAt(mesh, paint, mark, sizes);
  if ('ok' in l) return l;
  return { ok: true, shape: choiceShape(l.fine, l.near, l.wrong), mm2: l.wrong.reduce((s, v, t) => s + (v ? triangleArea(l.fine.positions, l.fine.indices, t) : 0), 0) };
}

/** Gives the skin of one mark its new colour. The surface and its volume stay. */
export function heal(mesh: Local, paint: HealPaint, mark: HealMark, sizes: HealSizes, wide = 0): Healed | HealFailed {
  const l = lookAt(mesh, paint, mark, sizes, wide);
  if ('ok' in l) return l;
  const { piece, base, flat, round, kinds } = l, brush = mark.radiusMm !== undefined, chosen = mark.to, far = farBy(sizes.light), key = (t: number, kind: number): number => 256 * t + kind;
  // Of each triangle the colours on it that go, and those that stay; `kept`: those that stay though they are none of the colours round the patch.
  const goes = new Set<number>(), stays = new Set<number>(), kept = new Set<number>(), zone = new Uint8Array(base.source.length);
  l.wrong.forEach((v, t) => { (v ? goes : stays).add(key(l.from[t]!, kinds[t]!)); if (v) zone[l.from[t]!] = 1; else if (cleanAs(l.lab, t, round, sizes.light) < 0) kept.add(key(l.from[t]!, kinds[t]!)); });

  // An edge that only cuts a corner off the triangle beside those.
  neighboursOf(base.indices, base.positions.length / 3).forEach((o, i) => { if (o >= 0 && zone[o] === 1 && !zone[Math.floor(i / 3)]) zone[Math.floor(i / 3)] = 2; });

  // The surface divided where the picture goes over into the colours round it.
  const mixed = paint.mixed ?? new Uint8Array(paint.rgb.length / 3);
  const known = new Map<number, number>(), clean = (r: number, g: number, b: number): number => { const at = (r << 16) | (g << 8) | b; let is = known.get(at); if (is === undefined) known.set(at, (is = cleanAs(labOf(Uint8Array.of(r, g, b)), 0, round, sizes.light))); return is < 0 ? 100 + paint.kind(r, g, b) : is; };
  const plain = brush && chosen !== undefined, cut = paint.picture && !plain ? alongPicture(base, flat, mixed, clean, paint.picture, sizes.picture.stepMm, zone) : { mesh: base, rgb: flat, from: Int32Array.from(zone, (_, t) => t) };
  let fine = cut.mesh;
  let own = cut.rgb, lab = labOf(own), n = fine.source.length, near = neighboursOf(fine.indices, fine.positions.length / 3);
  const parent = cut.from;
  let shade = Int16Array.from({ length: n }, (_, t) => cleanAs(lab, t, round, sizes.light)), kind = Uint8Array.from({ length: n }, (_, t) => paint.kind(own[3 * t]!, own[3 * t + 1]!, own[3 * t + 2]!));
  let isIn = brush ? under(fine, near, mark, 0) : new Uint8Array(n);
  if (!plain) {
    // Of a triangle on which some of a colour goes and some stays, all of it that is not clean goes.
    const list: number[] = [], core = new Uint8Array(base.source.length), wrongOne = (t: number): boolean => zone[parent[t]!]! > 0 && shade[t]! < 0 && !kept.has(key(parent[t]!, kind[t]!));
    l.core.forEach((v, t) => { if (v) core[l.from[t]!] = 1; });
    const its = new Set<number>();
    l.core.forEach((v, t) => { if (v) its.add(kinds[t]!); });
    for (let t = 0; t < n; t++) if (isIn[t] || (!brush && core[parent[t]!] && its.has(kind[t]!) && (wrongOne(t) || goes.has(key(parent[t]!, kind[t]!)) && !stays.has(key(parent[t]!, kind[t]!))))) { isIn[t] = 1; list.push(t); }
    for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !isIn[o] && wrongOne(o)) { isIn[o] = 1; list.push(o); } }
    crumbs(fine, near, isIn, (t) => !isIn[t] && shade[t]! < 0, sizes.crumbMm2);
    // Bits left in it.
    for (const g of groupsOf(isIn, near, (v) => v === 0)) if (g.length < n / 2 && g.every((t) => [0, 1, 2].every((k) => near[3 * t + k]! >= 0)) && g.reduce((s, t) => s + triangleArea(fine.positions, fine.indices, t), 0) < sizes.holeMm2) for (const t of g) isIn[t] = 1;
  }
  if (!isIn.includes(1)) return { ok: false, why: 'same' };
  if (!plain) {
    // A picture blends its colours from one dot to the next: a narrow rim of the skin round it goes too, or the patch would leave its outline.
    const { positions: p, indices: x } = fine, edge = new Set<number>(), beside = new Uint8Array(n), f = new Float64Array(p.length / 3).fill(NaN), corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], rims: [Vec3, Vec3][] = [], rim = sizes.rimMm;
    isIn.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !isIn[o]) { const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!; edge.add(a).add(b); rims.push([corner(a), corner(b)]); } } });
    const at = spread(fine, [...edge], 2 * rim);
    for (let t = 0; t < n; t++) if (!isIn[t] && shade[t]! >= 0 && [0, 1, 2].some((k) => at[x[3 * t + k]!]! < 2 * rim)) beside[t] = 1;
    beside.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) { const c = x[3 * t + k]!; if (f[c] !== f[c]) { const q = corner(c), d = edge.has(c) ? rim : rim - Math.min(...rims.map((l) => offLine(q, l))); f[c] = Math.abs(d) < ON_MM ? 0 : d; } } });
    const wider = divided(fine, f, () => 0, (t) => beside[t] === 1), of = wider.mesh.source, next = wider.mesh, was = { isIn, shade, kind, own, source: fine.source };
    n = of.length;
    fine = { ...next, source: of.map((t) => was.source[t]!) };
    isIn = Uint8Array.from(of, (s, t) => (was.isIn[s] || (beside[s] && [0, 1, 2].reduce((m, k) => m + (f[next.indices[3 * t + k]!] ?? 0), 0) > 0) ? 1 : 0));
    shade = Int16Array.from(of, (s) => was.shade[s]!);
    kind = Uint8Array.from(of, (s) => was.kind[s]!);
    own = Uint8Array.from({ length: 3 * n }, (_, i) => was.own[3 * of[Math.floor(i / 3)]! + (i % 3)]!);
    lab = labOf(own);
    near = neighboursOf(fine.indices, fine.positions.length / 3);
  }
  const asCut = fine;

  // What the skin round it can lend, the nearest first.
  const facing = [0, 0, 0] as Vec3, points = new Set<number>();
  isIn.forEach((v, t) => { if (v) { normalOf(fine, t).forEach((c, k) => { facing[k]! += c; }); for (let k = 0; k < 3; k++) points.add(fine.indices[3 * t + k]!); } });
  const reach = spread(fine, [...points], sizes.smudgeMm + sizes.roundMm), about = Array.from({ length: n }, (_, t) => ({ t, off: Math.min(reach[fine.indices[3 * t]!]!, reach[fine.indices[3 * t + 1]!]!, reach[fine.indices[3 * t + 2]!]!) })).filter(({ t, off }) => {
    if (isIn[t] || off === Infinity || shade[t]! < 0) return false;
    const q = normalOf(fine, t);
    return q[0] * facing[0] + q[1] * facing[1] + q[2] * facing[2] > 0;
  }).sort((a, b) => a.off - b.off || a.t - b.t);
  const met = new Set(about.map(({ t }) => shade[t]!)), used = round.map((_, i) => i).filter((i) => met.has(i));
  const label = new Uint8Array(n).fill(NONE);
  const wants = plain || chosen !== undefined ? paint.kind(paint.rgb[3 * chosen!]!, paint.rgb[3 * chosen! + 1]!, paint.rgb[3 * chosen! + 2]!) : -1;
  if (chosen === undefined && !used.length) return { ok: false, why: 'large' };
  let made = isIn, now = Int32Array.from({ length: n }, (_, t) => t);
  if (chosen === undefined && used.length > 1) {
    const places = someOf(about.filter(({ off }) => off < 1.5 * sizes.roundMm), 4000), few = [...someOf(places.slice(0, places.length >> 1), MOST_PLACES >> 1), ...someOf(places.slice(places.length >> 1), MOST_PLACES >> 1)].map(({ t }) => ({ at: middleOf(fine, t), is: used.indexOf(shade[t]!) }));
    // The lines between them as they come in; a blend on such a line counts to the nearer colour.
    const nearer = shade.map((s, t) => { if (s >= 0 || isIn[t]) return s; let best = -1, off = sizes.lines.offLine / 2; round.forEach((r, i) => { const d = far(lab, t, r.lab); if (d < off) { off = d; best = i; } }); return best; });
    const edges: { at: Vec3; of: [number, number]; off: number }[] = [], corner = (v: number): Vec3 => [fine.positions[3 * v]!, fine.positions[3 * v + 1]!, fine.positions[3 * v + 2]!];
    for (let t = 0; t < n; t++) if (!isIn[t] && nearer[t]! >= 0) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o <= t || isIn[o] || nearer[o]! < 0 || nearer[o] === nearer[t]) continue;
      const [a, b] = [fine.indices[3 * t + k]!, fine.indices[3 * t + ((k + 1) % 3)]!], off = Math.min(reach[a]!, reach[b]!), u = corner(a), v = corner(b);
      if (off < 2 * sizes.roundMm) edges.push({ at: u.map((c, i) => (c + v[i]!) / 2) as Vec3, of: [used.indexOf(nearer[t]!), used.indexOf(nearer[o]!)], off });
    }
    edges.sort((a, b) => a.off - b.off);
    const go = wayOn([...few, ...someOf(edges, MOST_PLACES >> 2).map((e) => ({ ...e, is: -1 }))], edges, used.length, 2 * sizes.roundMm + sizes.smudgeMm, facing);
    // Divided where one colour comes to be over the others, one after the other.
    for (let c = 1; c < used.length; c++) {
      const f = new Float64Array(fine.positions.length / 3).fill(NaN), { positions: p, indices: x } = fine;
      made.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) { const i = x[3 * t + k]!; if (f[i] === f[i]) continue; const g = go([p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]), d = g[c]! - Math.max(...g.filter((_, j) => j !== c)); f[i] = Math.abs(d) < ON_MM ? 0 : d; } });
      const is = made, parts = divided(fine, f, () => 0, (t) => is[t] === 1).mesh;
      made = Uint8Array.from(parts.source, (t) => is[t]!);
      now = Int32Array.from(parts.source, (t) => now[t]!);
      fine = { ...parts, source: parts.source.map((t) => fine.source[t]!) };
    }
    const out = new Uint8Array(fine.source.length).fill(NONE);
    made.forEach((v, t) => { if (v) { const g = go(middleOf(fine, t)); out[t] = round[used[g.indexOf(Math.max(...g))]!]!.kind; } });
    return finish(out);
  }
  isIn.forEach((v, t) => { if (v) label[t] = chosen === undefined ? round[used[0]!]!.kind : wants; });
  return finish(label);

  /** The line round what was changed laid even, and each triangle shown in a shade of its colour from beside it. */
  function finish(given: Uint8Array): Healed | HealFailed {
    // The colour of all skin of the piece; a blend counts to the nearest colour round the patch.
    const colour = Uint8Array.from(given, (c, t) => { if (c !== NONE) return c; const o = now[t]!; if (fine.source[t] === -1) return NONE; const near = round.reduce((m, r) => (far(lab, o, r.lab) < far(lab, o, m.lab) ? r : m), round[0]!); return far(lab, o, near.lab) < sizes.lines.offLine / 2 ? near.kind : kind[o]!; });
    const mine: Local = { ...fine, source: Int32Array.from(fine.source, (_, t) => t) }, rim = new Set<string>(), nameOf = (q: Vec3): string => q.join(), beside = neighboursOf(fine.indices, fine.positions.length / 3), seeds = new Set<number>();
    made.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) { const o = beside[3 * t + k]!; if (o >= 0 && colour[o] !== colour[t]) for (const c of [fine.indices[3 * t + k]!, fine.indices[3 * t + ((k + 1) % 3)]!]) { seeds.add(c); rim.add(nameOf([fine.positions[3 * c]!, fine.positions[3 * c + 1]!, fine.positions[3 * c + 2]!])); } } });
    let last = mine, paints: Uint8Array = colour;
    // A stroke that paints has an even edge of its own.
    if (seeds.size && !plain) {
      const some = pieceOf(mine, colour, [...seeds], 2 * sizes.lines.mostMm + 3.5), even = evenLines(some.mesh, some.paint, sizes.lines, paint.picture ? sizes.picture : undefined, (q) => q.some((c) => rim.has(nameOf(c))));
      if (even.lines) ({ mesh: last, paint: paints } = putBack(mine, colour, some, even.mesh, even.paint));
    }
    const lent = round.map((r, i) => { const l = about.filter(({ t }) => shade[t] === i && !(asCut.source[t]! >= 0 && mixed[asCut.source[t]!])); return { kind: r.kind, list: someOf(l.slice(0, 4 * MOST_LENT), MOST_LENT).map(({ t }) => ({ at: middleOf(asCut, t), s: model(asCut.source[t]!) })) }; });
    /** The shade the skin round a place has, nearer skin counting more, as the triangle that has it. */
    const shadeAt = (q: Vec3, of: number): number => {
      const list = lent.filter((r) => r.kind === of).flatMap((r) => r.list), sum = [0, 0, 0, 0];
      if (!list.length) return paint.colours[of]!.triangle;
      for (const e of list) { const w = 1 / (0.05 + apart(e.at, q) ** 3); for (let k = 0; k < 3; k++) sum[k]! += w * paint.rgb[3 * e.s + k]!; sum[3]! += w; }
      let best = list[0]!.s, off = Infinity;
      for (const e of list) { const d = Math.hypot(...[0, 1, 2].map((k) => paint.rgb[3 * e.s + k]! - sum[k]! / sum[3]!)); if (d < off) { off = d; best = e.s; } }
      return best;
    };
    let mm2 = 0;
    const partly = new Set<number>();
    if (!plain) made.forEach((v, t) => { if (v) partly.add(fine.source[t]!); });
    const source = Int32Array.from(last.source, (o, t) => {
      const s = fine.source[o]!;
      if (!made[o] && paints[t] === colour[o]) {
        // What is left of a triangle whose wrong colour went: for a list of colours and a printer it still counted as that one.
        if (s < 0 || !partly.has(s) || shade[now[o]!]! < 0 || paint.kind(paint.rgb[3 * s]!, paint.rgb[3 * s + 1]!, paint.rgb[3 * s + 2]!) === colour[o]) return s;
        return madeLike(shadeAt(middleOf(last, t), colour[o]!));
      }
      mm2 += triangleArea(last.positions, last.indices, t);
      const of = paints[t]!;
      if (chosen !== undefined && of === wants && made[o]) return madeLike(chosen);
      // The line was moved over skin that was right: it takes what it is on the side of now.
      if (!made[o] && chosen !== undefined && of === wants && !lent.some((r) => r.kind === of && r.list.length)) return madeLike(chosen);
      return madeLike(shadeAt(middleOf(last, t), of));
    });
    if (!(mm2 > 0)) return { ok: false, why: 'same' };
    const tidy = withoutSplinters({ ...last, source }, Float32Array.from([...piece.mesh.positions, ...foldsOf(last, sizes.foldCos)]), sizes.lines.splinterMm);
    // Divided skin has to meet the skin beside it as it did: its first points are those of the piece.
    const border = openSides(piece.mesh), back = [tidy, { ...last, source }].map((m) => inOrder(m, piece.mesh.positions)).find((m): m is Local => !!m && openSides(m) === border);
    // Large triangles: one was divided at the border of the piece. Again with more skin round it, and at last with all of it.
    if (!back) return wide === Infinity ? { ok: false, why: 'stuck' } : heal(mesh, paint, mark, sizes, wide ? Infinity : sizes.mostReachMm);
    const whole = putBack(mesh, new Uint8Array(mesh.source.length), piece, back, new Uint8Array(back.source.length));
    return { ok: true, mesh: whole.mesh, mm2 };
  }
}
/** The points on the folds of a surface: moved, they would take a nick out of it. */
function foldsOf(mesh: TriMesh, cos: number): number[] {
  const out: number[] = [], done = new Set<number>(), { positions: p, indices: x } = mesh, normal = Array.from({ length: x.length / 3 }, (_, t) => normalOf(mesh, t));
  neighboursOf(x, p.length / 3).forEach((o, i) => {
    const t = Math.floor(i / 3);
    if (o <= t) return;
    const [a, b] = [normal[t]!, normal[o]!];
    if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < cos * Math.hypot(...a) * Math.hypot(...b)) for (const v of [x[i]!, x[i % 3 === 2 ? i - 2 : i + 1]!]) if (!done.has(v)) { done.add(v); out.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); }
  });
  return out;
}
/** The points of a surface with those of another first, in their order there; null when one of them is gone. */
function inOrder(mesh: Local, first: Float32Array): Local | null {
  const at = new Map<string, number>(), p = mesh.positions, to = new Uint32Array(p.length / 3), more: number[] = [], n = first.length / 3;
  for (let v = 0; v < n; v++) at.set(`${first[3 * v]},${first[3 * v + 1]},${first[3 * v + 2]}`, v);
  let kept = 0;
  for (let v = 0; v < to.length; v++) {
    const known = at.get(`${p[3 * v]},${p[3 * v + 1]},${p[3 * v + 2]}`);
    if (known !== undefined) { to[v] = known; kept++; } else { to[v] = n + more.length / 3; more.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); }
  }
  if (kept !== at.size || at.size !== n) return null;
  return { positions: Float32Array.from([...first, ...more]), indices: mesh.indices.map((v) => to[v]!), source: mesh.source };
}

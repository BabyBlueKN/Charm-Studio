/**
 * Small parts that are mainly one colour, with patches of the colours of other parts on them (CX-84; owner, 2026-12-25: "no colour bleed"): the purple of a
 * dress on the toe of a cream shoe. Such a patch came with the model, and only its owner knows whether it is meant. So the part is offered in one colour,
 * with a picture of before and after, and nothing changes until that is taken.
 *
 * What is meant has a sharp edge, as a sole, a flower or a hem, or an edge that goes along the shape, as an earring. What ran over from another part fades
 * out on smooth skin. A highlight or a shadow has the same hue, and the blush of a face lies on a face: none of them is offered away.
 */
import type { Local } from './cut';
import { faceOf, seenFromOutside } from './faults';
import type { HealPaint } from './heal';
import { middleAt } from './onlyThese';
import type { Grooves } from './plates';
import { labOf, neighboursOf } from './regions';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { likeOf, type Vec3 } from './types';

export interface OneColourSizes {
  /** Skin this near to the colour of the part belongs to it (CIE Lab, lightness counted less). */
  nearLab: number;
  /** A patch goes on over the skin beside it where the colour changes by less than this from one triangle to the next. */
  jump: number;
  /** A part is between these, mm2: a skirt or the hair is not made one colour. */
  leastPartMm2: number;
  mostPartMm2: number;
  /** A patch is at least so large, mm2, and all of them together at most this share of the part. */
  leastMm2: number;
  share: number;
  /** The colours this far inside and outside of its edge are compared, mm. */
  ringMm: number;
  /** An edge is soft when at least this share of the difference is not there yet. */
  soft: number;
  /** Beside such a patch another one on the same part goes with it from this share on: its edge was made cleaner before. */
  softToo: number;
  /** At most this share of its edge lies beside something else than the part. */
  open: number;
  /** From so far apart in hue (CIE Lab, a and b) it is no shade of the part. */
  hue: number;
  /** An edge follows the shape from this deep or high on, mm, and at most this share of it does. */
  shapedMm: number;
  shaped: number;
  /** The face: skin so near an eye, mm, and what lies in it up to this size, mm2. */
  eyeMm: number;
  inMm2: number;
}
/** `triangles`: all of the part, patches too. `patches`: just those. `like`: a triangle of the original whose colour the part gets. `rgb`: the colour of the largest patch. */
export interface OneColour { triangles: number[]; patches: number[]; like: number; rgb: Vec3; to: Vec3; at: Vec3; way: Vec3; mm2: number; partMm2: number }

/** Lightness counts so much beside the hue: pictures have light and shade painted in. */
const LIGHT = 0.4;
/** The mean of a part lies this near to the colour it was looked for by: else it is looked for by another one. */
const MIDDLE = 9;
/** From this strength on a colour has a hue of its own, and what lies on the way to grey is a shade of it. */
const STRONG = 25;
/** More than this share of a part in the face, and it is one of the face. */
const FACE = 0.05;
/** A crumb is of the hue of a patch when it differs from the part in the same direction: the cosine between the two. */
const ALIKE = 0.9;
/** A patch that is larger than the part is none. */
const PATCH = 0.8;

export function findOneColour(mesh: Local, paint: HealPaint, { deep }: Pick<Grooves, 'deep'>, sizes: OneColourSizes): OneColour[] {
  const { positions: p, indices: x, source } = mesh, n = source.length, near = neighboursOf(x, p.length / 3), model = (t: number): number => Math.max(source[t]!, likeOf(source[t]!)), own = new Uint8Array(3 * n), kind = new Uint8Array(n).fill(255);
  for (let t = 0; t < n; t++) { const m = model(t); if (m < 0) continue; own.set(paint.rgb.subarray(3 * m, 3 * m + 3), 3 * t); kind[t] = paint.kind(own[3 * t]!, own[3 * t + 1]!, own[3 * t + 2]!); }
  const lab = labOf(own), colours = labOf(Uint8Array.from(paint.colours.flatMap((c) => c.rgb.map(Math.round)))), area = Float64Array.from({ length: n }, (_, t) => triangleArea(p, x, t));
  const apart = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number): number => Math.hypot(LIGHT * (a[3 * i]! - b[3 * j]!), a[3 * i + 1]! - b[3 * j + 1]!, a[3 * i + 2]! - b[3 * j + 2]!);
  const mean = (list: readonly number[], of: ArrayLike<number>): Vec3 => { const s: Vec3 = [0, 0, 0]; let all = 0; for (const t of list) { all += area[t]!; for (let k = 0; k < 3; k++) s[k]! += area[t]! * of[3 * t + k]!; } return [s[0] / all, s[1] / all, s[2] / all]; };
  const side = (t: number, k: number): { mm: number; low: number } => { const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!; return { mm: Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!), low: Math.abs(deep[a]! + deep[b]!) / 2 }; };
  /** How far a colour is from being a shade of the other. */
  const turned = (a: Vec3, b: Vec3): number => { const c = Math.hypot(b[1], b[2]), u = a[1] - b[1], v = a[2] - b[2]; return c < STRONG ? Math.hypot(u, v) : Math.abs(u * b[2] - v * b[1]) / c; };
  /** The colour of the skin on one side of an edge, so far from it. */
  const beside = (start: number, on: (t: number) => boolean): Vec3 => {
    const list = [start], seen = new Set(list), at = middleAt(mesh, start);
    for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || seen.has(o) || !on(o)) continue; const m = middleAt(mesh, o); if (Math.hypot(m[0] - at[0], m[1] - at[1], m[2] - at[2]) <= sizes.ringMm) { seen.add(o); list.push(o); } }
    return mean(list, lab);
  };
  let face: Uint8Array | null = null, tree: TriTree | null = null;
  const found: OneColour[] = [];
  for (let c = 0; c < paint.colours.length; c++) {
    const is = (t: number): boolean => kind[t] !== 255 && apart(lab, t, colours, c) <= sizes.nearLab, of = new Int32Array(n).fill(-1);
    for (let start = 0; start < n; start++) {
      if (of[start] !== -1 || kind[start] !== c || !is(start)) continue;
      const part = [start];
      let mm2 = 0;
      of[start] = start;
      for (const t of part) { mm2 += area[t]!; for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o] === -1 && is(o)) { of[o] = start; part.push(o); } } }
      if (mm2 < sizes.leastPartMm2 || mm2 > sizes.mostPartMm2) continue;
      const usual = mean(part, lab);
      if (apart(usual, 0, colours, c) > MIDDLE) continue;
      const patches = patchesOf(part, start, mm2, usual, of);
      if (!patches.some((q) => q.soft >= sizes.soft)) continue;
      const all = patches.reduce((s, q) => s + q.mm2, 0);
      if (all > sizes.share * mm2) continue;
      face ??= faceOf(mesh, paint, sizes.eyeMm, sizes.inMm2);
      if (part.reduce((s, t) => s + (face![t] ? area[t]! : 0), 0) > FACE * mm2) continue;
      const large = patches.reduce((a, b) => (b.mm2 > a.mm2 ? b : a));
      const seen = seenFromOutside(mesh, tree ??= new TriTree(p, x), large.list, area);
      if (!seen) continue;
      // The shade that it mostly has already.
      let like = part[0]!, off = Infinity;
      for (const t of part) { const d = Math.hypot(lab[3 * t]! - usual[0], lab[3 * t + 1]! - usual[1], lab[3 * t + 2]! - usual[2]); if (d < off) { off = d; like = t; } }
      const list = patches.flatMap((q) => q.list);
      list.push(...crumbsOf(part, patches.map((q) => q.list), usual));
      found.push({ triangles: [...part, ...list], patches: list, like: model(like), rgb: mean(large.list, own), to: Array.from(own.subarray(3 * like, 3 * like + 3)) as unknown as Vec3, ...seen, mm2: all, partMm2: mm2 + all });
    }
  }
  // Two shades of one part find it twice: the larger find stands for both.
  const taken = new Uint8Array(n);
  return found.sort((a, b) => b.mm2 - a.mm2 || b.partMm2 - a.partMm2).filter((f) => { if (f.triangles.some((t) => taken[t])) return false; for (const t of f.triangles) taken[t] = 1; return true; });

  /** Crumbs that would be left over: with nothing but the part and its patches round them, and beside a patch or of the hue of one. */
  function crumbsOf(part: readonly number[], patches: readonly (readonly number[])[], usual: Vec3): number[] {
    const spilled = new Set(patches.flat()), own = new Set([...part, ...spilled]), hues = patches.map((q) => mean(q, lab)), seen = new Set<number>(), out: number[] = [];
    for (const b of own) for (let k = 0; k < 3; k++) {
      const start = near[3 * b + k]!;
      if (start < 0 || own.has(start) || seen.has(start)) continue;
      const list = [start];
      let mm2 = 0, beside = false;
      seen.add(start);
      for (const t of list) {
        if ((mm2 += area[t]!) >= sizes.leastMm2) break;
        for (let j = 0; j < 3; j++) { const o = near[3 * t + j]!; if (o < 0) continue; if (spilled.has(o)) beside = true; else if (!own.has(o) && !seen.has(o)) { seen.add(o); list.push(o); } }
      }
      if (mm2 >= sizes.leastMm2) continue;
      const [l, a, c] = mean(list, lab), alike = (h: Vec3): boolean => { const u = [h[1] - usual[1], h[2] - usual[2]] as const, v = [a - usual[1], c - usual[2]] as const, far = Math.hypot(...u) * Math.hypot(...v); return far > 0 && u[0] * v[0] + u[1] * v[1] >= ALIKE * far && turned([l, a, c], usual) >= sizes.hue / 2; };
      if (beside || hues.some(alike)) out.push(...list);
    }
    return out;
  }

  function patchesOf(part: readonly number[], id: number, partMm2: number, usual: Vec3, of: Int32Array): { list: number[]; mm2: number; soft: number }[] {
    const seen = new Set<number>(), out: { list: number[]; mm2: number; soft: number }[] = [];
    for (const b of part) for (let k = 0; k < 3; k++) {
      const start = near[3 * b + k]!;
      if (start < 0 || of[start] === id || seen.has(start) || kind[start] === 255) continue;
      const list = [start], mine = new Set(list);
      let mm2 = 0;
      seen.add(start);
      for (const t of list) {
        if ((mm2 += area[t]!) > PATCH * partMm2) break;
        for (let j = 0; j < 3; j++) { const o = near[3 * t + j]!; if (o >= 0 && of[o] !== id && !seen.has(o) && kind[o] !== 255 && apart(lab, t, lab, o) <= sizes.jump) { seen.add(o); mine.add(o); list.push(o); } }
      }
      if (mm2 < sizes.leastMm2 || mm2 > PATCH * partMm2 || turned(mean(list, lab), usual) < sizes.hue) continue;
      let edge = 0, other = 0, step = 0, shaped = 0;
      const sides: [t: number, o: number, mm: number][] = [];
      for (const t of list) for (let j = 0; j < 3; j++) {
        const o = near[3 * t + j]!;
        if (o < 0 || mine.has(o)) continue;
        const { mm, low } = side(t, j);
        if (of[o] !== id) { other += mm; continue; }
        edge += mm;
        if (low >= sizes.shapedMm) shaped += mm;
        sides.push([t, o, mm]);
      }
      if (!edge || other > sizes.open * (edge + other) || shaped > sizes.shaped * edge) continue;
      // What it differs by where it is strongest, and how much of that is there right beside the edge.
      const strong = list.map((t) => apart(lab, t, usual, 0)).sort((a, z) => z - a)[Math.floor(list.length / 10)]!;
      for (const [t, o, mm] of sides) step += mm * apart(beside(t, (q) => mine.has(q)), 0, beside(o, (q) => of[q] === id), 0);
      const soft = 1 - step / (strong * edge);
      if (soft >= sizes.softToo) out.push({ list, mm2, soft });
    }
    return out;
  }
}

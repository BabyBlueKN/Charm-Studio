/** The few colours a model is painted in: light and shade of one colour are one, so that they can be matched to filaments. */
import { labOf, neighboursOf } from './regions';
import { triangleArea, weld } from './topology';
import type { TriMesh } from './types';

export interface PaletteColour { /** Red, green, blue, 0 to 255. */ rgb: [number, number, number]; /** Of the whole surface. */ share: number }
export interface Palette { colours: PaletteColour[]; /** Which of them each triangle has. */ of: Uint8Array; /** Small details whose colour is nowhere else and that found no place among `most` (`Details`): each looks like the nearest of `colours` now. To be said, not to be left out in silence. */ rare?: { rgb: [number, number, number]; mm2: number }[]; /** With `Details`: the colours it was made from, for telling a small detail (`detailOn`). */ rgb?: Uint8Array }

/** Colours nearer than this are one. Lightness counts half: pictures have light and shade painted in. */
const ONE = 16;
/** Less of the surface than this is a speck, not a colour. */
const SPECK = 0.0005;

/** What is white: at least this light, with at most `grey` colour in it (CIELAB). It never becomes one with what has more than `coloured`: white gloves are not pale blue. */
export interface Whites { light: number; grey: number; coloured: number; /** From this many colours on, white is not one of those given up for fewer: the white of the eyes is small but counts. */ stays: number }

/**
 * A small detail, as the yellow middle of a flower: not shade, which lies about in hundreds of specks. Nearly all of it (`solid`) is in its `patches`
 * largest patches, and it is at least `far` from every other colour there still is. It counts from `seenMm2` on, however large the model is, as a kept
 * detail must have a colour to print in (review of 2026-12-29: a black button came out red). From `least` of the surface on it is given up only once no
 * other colour under `under` of the surface is left, so it never costs a large one; a smaller one takes a free place only. What is given up is told (`rare`).
 */
export interface Details { /** mm2; without it `least` is where it starts. */ seenMm2?: number; least: number; solid: number; patches: number; far: number; under: number }

/** `rgb`: three values per triangle. The colour that covers most comes first. `most`: the smallest ones join the one that looks nearest. */
export function paletteOf(mesh: TriMesh, rgb: Uint8Array, most: number, one = ONE, whites: Whites | null = null, details: Details | null = null): Palette {
  const lab = labOf(rgb), n = rgb.length / 3, bin = new Map<number, number>(), binOf = new Uint32Array(n), w: number[] = [], sum: number[][] = [];
  // Save the exact areas for the final shares without another large buffer.
  // Each 8-byte area fits behind the 12 bytes of Lab just consumed.
  const areas = new Float64Array(lab.buffer, lab.byteOffset, n);
  let all = 0;
  for (let t = 0; t < n; t++) {
    const area = triangleArea(mesh.positions, mesh.indices, t);
    const key = ((Math.round(lab[3 * t]! / 5) + 64) << 16) | ((Math.round(lab[3 * t + 1]! / 5) + 64) << 8) | (Math.round(lab[3 * t + 2]! / 5) + 64);
    let b = bin.get(key);
    if (b === undefined) {
      bin.set(key, (b = w.length));
      w.push(0);
      sum.push([0, 0, 0, 0, 0, 0]);
    }
    binOf[t] = b;
    w[b]! += area;
    all += area;
    for (let k = 0; k < 3; k++) {
      sum[b]![k]! += area * lab[3 * t + k]!;
      sum[b]![k + 3]! += area * rgb[3 * t + k]!;
    }
    areas[t] = area;
  }
  // The largest first: each joins the nearest there is, or starts a colour of its own.
  const groups: { w: number; sum: number[] }[] = [], home = new Uint16Array(w.length);
  const far = (a: { w: number; sum: number[] }, b: { w: number; sum: number[] }): number => Math.hypot(0.5 * (a.sum[0]! / a.w - b.sum[0]! / b.w), a.sum[1]! / a.w - b.sum[1]! / b.w, a.sum[2]! / a.w - b.sum[2]! / b.w);
  const strong = (g: { w: number; sum: number[] }): number => Math.hypot(g.sum[1]!, g.sum[2]!) / g.w, white = (g: { w: number; sum: number[] }): boolean => !!whites && g.sum[0]! / g.w >= whites.light && strong(g) <= whites.grey;
  const apart = (a: { w: number; sum: number[] }, b: { w: number; sum: number[] }): boolean => !!whites && ((white(a) && strong(b) > whites.coloured) || (white(b) && strong(a) > whites.coloured));
  const nearest = (a: { w: number; sum: number[] }, list: readonly number[]): number => list.reduce((m, g) => (m < 0 || far(a, groups[g]!) < far(a, groups[m]!) ? g : m), -1);
  const join = (g: number, b: { w: number; sum: number[] }): void => {
    groups[g]!.w += b.w;
    b.sum.forEach((v, k) => { groups[g]!.sum[k]! += v; });
  };
  for (const b of w.map((_, i) => i).filter((i) => w[i]! > 0).sort((i, j) => w[j]! - w[i]! || i - j)) {
    const me = { w: w[b]!, sum: sum[b]! }, g = nearest(me, groups.flatMap((o, i) => (apart(me, o) ? [] : [i])));
    if (g >= 0 && far(me, groups[g]!) < one) join(home[b] = g, me);
    else {
      home[b] = groups.length;
      groups.push({ w: me.w, sum: me.sum.slice() });
    }
  }
  const labels = details && Uint16Array.from(binOf, (b) => home[b]!), sizes = groups.map((g) => g.w), solid = details ? solidOf(mesh, labels!, sizes, all, { ...details, least: details.seenMm2 && all ? Math.min(details.least, details.seenMm2 / all) : details.least }) : null;
  const detail = (g: number, among: readonly number[]): boolean => !!solid?.[g] && far(groups[g]!, groups[nearest(groups[g]!, among.filter((o) => o !== g))]!) >= details!.far;
  const to = groups.map((_, i) => i);
  let left = to.slice();
  for (;;) {
    if (left.length < 2) break;
    const meant = left.filter((g) => detail(g, left)), kept = meant.filter((g) => groups[g]!.w >= details!.least * all), speck = (g: number): boolean => groups[g]!.w < SPECK * all && !meant.includes(g), specks = left.filter(speck);
    if (left.length <= most && !specks.length) break;
    const free = whites && most >= whites.stays ? left.filter((g) => !white(groups[g]!) || speck(g)) : left, small = kept.length ? free.filter((g) => !kept.includes(g) && groups[g]!.w < details!.under * all) : [];
    const gives = specks.length ? specks : small.length ? small : free.length ? free : left, least = gives.reduce((m, g) => (groups[g]!.w < groups[m]!.w ? g : m), gives[0]!);
    left = left.filter((g) => g !== least);
    // It goes along without changing the colour it goes to.
    to[least] = nearest(groups[least]!, left);
  }
  const end = (g: number): number => (to[g] === g ? g : end(to[g]!));
  left.sort((a, b) => groups[b]!.w - groups[a]!.w);
  const rare = solid && groups.flatMap((g, i) => (solid[i] && !left.includes(i) && far(g, groups[nearest(g, left)]!) >= details!.far ? [{ rgb: [3, 4, 5].map((k) => Math.round(g.sum[k]! / g.w)) as [number, number, number], mm2: g.w }] : []));
  const place = groups.map((_, g) => left.indexOf(end(g))), of = new Uint8Array(n), area = new Float64Array(left.length);
  for (let t = 0; t < n; t++) {
    of[t] = Math.max(0, place[home[binOf[t]!]!]!);
    area[of[t]!]! += areas[t]!;
  }
  return { colours: left.map((g, i) => ({ rgb: [3, 4, 5].map((k) => Math.round(groups[g]!.sum[k]! / groups[g]!.w)) as [number, number, number], share: all ? area[i]! / all : 0 })), of, ...(rare?.length && { rare }), ...(details && { rgb }) };
}

/** Which colours lie in a few patches, and are neither too small to count nor so large that they need no care. */
function solidOf(mesh: TriMesh, of: Uint16Array, areas: readonly number[], all: number, { least, solid, patches, under }: Details): boolean[] {
  const asked = areas.map((a) => a >= least * all && a < under * all);
  if (!asked.some(Boolean)) return asked;
  // In many files no two triangles share a corner: each would be a patch of its own.
  const { positions, indices, source } = weld({ positions: mesh.positions, indices: mesh.indices }), has = Uint16Array.from(source, (t) => of[t]!), near = neighboursOf(indices, positions.length / 3), seen = new Uint8Array(has.length), found = areas.map(() => [] as number[]);
  for (let t = 0; t < has.length; t++) {
    if (seen[t] || !asked[has[t]!]) continue;
    const list = [t];
    let area = 0;
    seen[t] = 1;
    for (const q of list) {
      area += triangleArea(positions, indices, q);
      for (let k = 0; k < 3; k++) { const o = near[3 * q + k]!; if (o >= 0 && !seen[o] && has[o] === has[t]) { seen[o] = 1; list.push(o); } }
    }
    found[has[t]!]!.push(area);
  }
  return asked.map((a, g) => a && found[g]!.sort((x, y) => y - x).slice(0, patches).reduce((x, y) => x + y, 0) >= solid * areas[g]!);
}

/** How much of a part has each colour, as shares of its surface without its cut faces. `like`: the triangle of the model that each one comes from or looks like, or less than 0. */
export function coloursOfPart(mesh: TriMesh, like: (t: number) => number, { colours, of }: Palette): number[] {
  const area = new Array<number>(colours.length).fill(0);
  for (let t = 0; t < mesh.indices.length / 3; t++) {
    const s = like(t);
    if (s >= 0) area[of[s]!]! += triangleArea(mesh.positions, mesh.indices, t);
  }
  const all = area.reduce((a, b) => a + b, 0);
  return area.map((a) => (all ? a / all : 0));
}

const NO_PAINT = 255;
/** A patch too small or too thin, as `withoutSpecks` finds it. `edge`: how much of its outline each other colour has, mm; `long`: all of it, the edge of a cut too. */
export interface SmallPatch { list: readonly number[]; is: number; mm2: number; edge: ReadonlyMap<number, number>; long: number }
/**
 * Patches of one colour smaller than `leastMm2` take the colour they share most of their edge with. Changes `paint`, one value per
 * triangle. 255 is no colour (a face of a cut): it is never changed and never given to another patch, however thin.
 * `stays`: whether such a patch is meant, and keeps its colour (smallDetails.ts).
 */
export function withoutSpecks(mesh: TriMesh, paint: Uint8Array, leastMm2: number, widthMm = 0, stays?: (patch: SmallPatch) => boolean, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): Uint8Array {
  const { positions: p, indices: x } = mesh, n = x.length / 3;
  const side = (i: number): number => {
    const a = 3 * x[i]!, b = 3 * x[i - (i % 3) + ((i + 1) % 3)]!;
    return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
  };
  // Every round adds them up again.
  const areas = Float64Array.from({ length: n }, (_, t) => triangleArea(p, x, t)), queue = new Int32Array(n), of = new Int32Array(n).fill(-1);
  /** A patch: its first triangle, its area and how long its outline is. `list`: of a small one. `up`: the one it went to, itself while it is one. */
  interface Patch { from: number; area: number; perimeter: number; list: number[] | null; up: number }
  const patches: Patch[] = [], head = (i: number): number => { while (patches[i]!.up !== i) i = patches[i]!.up = patches[patches[i]!.up]!.up; return i; };
  const patchFrom = (from: number): number => {
    const id = patches.length, is = paint[from]!;
    let end = 0, area = 0, perimeter = 0;
    queue[end++] = from;
    of[from] = id;
    for (let i = 0; i < end; i++) {
      const t = queue[i]!;
      area += areas[t]!;
      for (let k = 3 * t; k < 3 * t + 3; k++) {
        const o = near[k]!;
        if (o < 0) continue;
        if (paint[o] !== is) { if (widthMm) perimeter += side(k); }
        else if (of[o] !== id) { of[o] = id; queue[end++] = o; }
      }
    }
    patches.push({ from, area, perimeter, list: area < leastMm2 || 2 * area < widthMm * perimeter ? Array.from(queue.subarray(0, end)) : null, up: id });
    return id;
  };
  for (let t = 0; t < n; t++) if (of[t]! < 0 && paint[t] !== NO_PAINT) patchFrom(t);
  let small = patches.map((_, i) => i).filter((i) => patches[i]!.list);
  // The smallest go first, so that specks beside each other end in the colour around all of them.
  for (let round = 0; round < 8; round++) {
    const changed: number[] = [];
    for (const id of small.sort((a, b) => patches[a]!.area - patches[b]!.area || patches[a]!.from - patches[b]!.from)) {
      const { area, list } = patches[id]!, was = paint[list![0]!]!, edge = new Map<number, number>();
      let long = 0;
      for (const t of list!) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o >= 0 && paint[o] === was) continue;
        const l = side(3 * t + k);
        long += l;
        if (o >= 0 && paint[o] !== NO_PAINT) edge.set(paint[o]!, (edge.get(paint[o]!) ?? 0) + l);
      }
      const to = [...edge].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      if (!to || stays?.({ list: list!, is: was, mm2: area, edge, long })) continue; // a piece of its own, or one that is meant
      for (const t of list!) paint[t] = to[0];
      changed.push(id);
    }
    if (!changed.length || round === 7) break;
    // Only what a changed patch went to is another patch now; all others are as they were.
    const grown = new Set<number>();
    for (const id of changed) for (const t of patches[id]!.list!) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || paint[o] !== paint[t]) continue;
      const a = head(id), b = head(of[o]!);
      if (a === b) continue;
      const one = patches[a]!, two = patches[b]!;
      two.up = a;
      one.area += two.area;
      one.perimeter += two.perimeter;
      one.from = Math.min(one.from, two.from);
      grown.add(a);
    }
    small = small.filter((i) => patches[i]!.up === i && !grown.has(i));
    for (const i of grown) {
      const { up, area, perimeter, from } = patches[i]!;
      if (up !== i) continue;
      // Its outline is no longer than those of all that came together: a large one is surely no speck, and is not gone through again.
      if (area * SURE >= leastMm2 && 2 * area * SURE >= widthMm * perimeter) { patches[i]!.list = null; continue; }
      const made = patchFrom(from);
      if (patches[made]!.list) small.push(made);
    }
  }
  return paint;
}
/** Less than one by far more than sums are rounded by. */
const SURE = 1 - 1e-9;

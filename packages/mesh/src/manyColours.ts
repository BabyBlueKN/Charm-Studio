/**
 * The parts of a figure of several large colours, such as a doll in a gown (owner, 2026-12-24): one area for each thing a person would
 * name. An area has one colour, or takes in what belongs to it: stripes of two colours that take turns inside one shape (a sleeve), and
 * what lies in small pieces close together (an eye with its pupil). Skin and hair never join because they touch. Colours painted by a
 * picture run over their borders and have wrong spots: those are closed, and a border goes to the groove when there is one near it.
 * A figure of one body colour is planned by `colourCandidates` and `oneBody` as before; `severalColours` tells the two apart.
 */
import { cuffsIn } from './cleanSplit';
import { keepCuffs, type CuffSizes } from './cuff';
import { labOf, neighboursOf } from './regions';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';

/** Lengths are for a figure 150 mm tall and grow with it. */
export interface ManyColourSizes {
  cuff: CuffSizes;
  /** Colours nearer than this are one (`paletteOf`): nearer than for the filaments, as tanned skin and brown hair are two things. */
  paletteOne: number;
  /** A colour with at least this share of the skin is a large one. */
  largeShare: number;
  /** So many large colours besides the largest make a figure of several colours... */
  leastLarge: number;
  /** ...when the largest covers less than this of the head, as a dress does... */
  mostOnHead: number;
  /** ...or less than this of the lower part, as hair does. */
  mostBelow: number;
  /** ...which is then hair, and covers less than this share of the skin: a figure lying on its back has its one body colour not below either. */
  mostHair: number;
  /** This much of the height from the top counts as the head, and as much from the ground as the lower part. */
  headShare: number;
  /** Hair and trousers of one color are no body: then there is a face, one place of another color with at least this share of the skin of the hair, at its height. */
  faceShare: number;
  /** Two colours are one in light and shade when their hues are within this, degrees, and their lightness is within `shadeLight` of each other... */
  shadeDeg: number;
  shadeLight: number;
  /** Never one in light and shade further apart than this in lightness: brown hair has the hue of skin, and a picture can blur the line between them. */
  shadeMost: number;
  /** ...or runs over from one to the other: the step where they meet is less than this share of the way between them. */
  softShare: number;
  /** Below this strength a colour is a grey, and only its lightness counts. */
  greyStrength: number;
  /** Stripes and what else lies this close to a border on both sides are thin: half the width of the widest stripe, mm. */
  thinMm: number;
  /** Thin pieces of two colours or more that cover something wider than this many times `thinMm` all round are one patterned thing. */
  patternTimes: number;
  /** A piece smaller than this share of the skin is a small thing, or a wrong spot. */
  smallShare: number;
  /** A small thing is a part of its own only from this size, mm2 (as printed)... */
  leastMm2: number;
  /** ...and when at least this share of its edge lies in a groove, as that of a flower laid on... */
  grooveShare: number;
  /** The body is the largest part that reaches down into this share of the height, with at least this share of the skin of the largest of all. */
  bodyLow: number;
  /** What ends below this share of the height is no body, mostly shoes. */
  bodyEnds: number;
  bodyShare: number;
  /** ...or two colours cover this share of it each, as those of an eye: a wrong spot has one (see `grooveShare`). */
  secondShare: number;
  /** A small area on a thing, with less than `stainOther` of it in a colour further from that of the thing than this (Lab), is a stain. So is one in the colour of the thing in shade: darker, with a hue within `stainDeg`, degrees. */
  stainApart: number;
  stainDeg: number;
  stainOther: number;
  /** Two large areas of one colour with no more than this of another thing's skin between them are one: a hem under a fold of the skirt, mm. */
  foldMm: number;
  /** What is white or grey, touches a small thing and is further than this (Lab) from the even colour of the skin around it goes with it, as the white of an eye does... */
  whiteApart: number;
  /** ...where less than this share of that skin is so far off itself... */
  whiteEven: number;
  /** ...up to so far from it, mm, and so many times its own size. */
  whiteMm: number;
  whiteMost: number;
  /** Of two small things of one colour, neither more than so many times as large as the other: when one is a part, so is the other. */
  twinTimes: number;
  /** ...if it has at least this share of the groove that one by itself needs. */
  twinGroove: number;
  /** A small plain piece goes with a patterned thing that has its colour and this much of its edge. */
  cuffShare: number;
  /** A larger plain piece in a colour of the patterned thing, smaller than that, does so with this much of its edge against it, or when it is no wider than a stripe: a long stripe, or one that is wide where the cloth lies flat. */
  stripeShare: number;
  /** A part with at least this share of its skin in a planned part is that part, come loose already. */
  allShare: number;
  /** What lies wholly on a part and has at most this share of its skin, a flower on hair, goes with it unless it comes off by itself. */
  onShare: number;
  /** Borders are evened over this, mm. */
  evenMm: number;
  /** The skin bends inward this much per mm in a groove: from the first on it counts, from the second on fully. */
  groove: readonly [number, number];
}
/** `large`: a thing of one colour. `pattern`: of colours that take turns. `small`: a flower, an eye. */
export interface ColourPart { /** Number of sleeve openings on this connected piece of skin. */ openings?: number; triangles: Uint8Array; kind: 'large' | 'pattern' | 'small'; areaMm2: number; /** The palette colour most of it has. */ colour: number; /** The parts it touches, by their place in the list, with the length of the line between them, mm. */ beside: ReadonlyMap<number, number>; /** Of a part of one colour: what along its edge is painted in another one, as colours run over a border. It takes the colour of the part when it is cut off. */ fringe: Uint32Array }

const corner = (p: Float32Array, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];

/** Each colour of the palette as the largest one that it is in light or shade. 255 stays 255. `rgb`: the colour of each triangle, to see how the two meet. */
export function withoutShades(mesh: TriMesh, paint: Uint8Array, colours: readonly (readonly [number, number, number])[], sizes: Pick<ManyColourSizes, 'shadeDeg' | 'shadeLight' | 'shadeMost' | 'softShare' | 'greyStrength'>, rgb?: (t: number) => readonly [number, number, number] | null, near = neighboursOf(mesh.indices, mesh.positions.length / 3)): Uint8Array {
  const { positions: p, indices: x } = mesh, n = x.length / 3, k = colours.length, lab = labOf(Uint8Array.from(colours.flat())), area = new Float64Array(k), step = new Float64Array(k * k), long = new Float64Array(k * k);
  const of = (i: number): Vec3 => [lab[3 * i]!, lab[3 * i + 1]!, lab[3 * i + 2]!], apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const seen = rgb ? labOf(Uint8Array.from({ length: 3 * n }, (_, i) => rgb((i / 3) | 0)?.[i % 3] ?? 0)) : null, labAt = (t: number): Vec3 => [seen![3 * t]!, seen![3 * t + 1]!, seen![3 * t + 2]!];
  for (let t = 0; t < n; t++) {
    const a = paint[t]!;
    if (a === 255) continue;
    area[a]! += triangleArea(p, x, t);
    if (seen) for (let j = 0; j < 3; j++) {
      const o = near[3 * t + j]!, b = o > t ? paint[o]! : 255;
      if (b === 255 || b === a) continue;
      const u = labAt(t), v = labAt(o), l = apart(corner(p, x[3 * t + j]!), corner(p, x[3 * t + ((j + 1) % 3)]!)), i = Math.min(a, b) * k + Math.max(a, b);
      step[i]! += l * apart(u, v);
      long[i]! += l;
    }
  }
  const strong = (c: Vec3): number => Math.hypot(c[1], c[2]), to = colours.map((_, i) => i), order = to.slice().sort((a, b) => area[b]! - area[a]!), heads: number[] = [];
  for (const i of order) {
    const c = of(i), head = heads.find((h) => {
      const d = of(h), grey = strong(c) < sizes.greyStrength || strong(d) < sizes.greyStrength;
      if (grey ? Math.max(strong(c), strong(d)) >= 1.5 * sizes.greyStrength : Math.abs(((Math.atan2(c[2], c[1]) - Math.atan2(d[2], d[1]) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) > (sizes.shadeDeg * Math.PI) / 180) return false;
      const e = Math.min(i, h) * k + Math.max(i, h);
      return Math.abs(c[0] - d[0]) <= sizes.shadeLight && Math.abs(strong(c) - strong(d)) <= sizes.shadeLight || (Math.abs(c[0] - d[0]) <= sizes.shadeMost && long[e]! > 0 && step[e]! / long[e]! < sizes.softShare * apart(c, d));
    });
    if (head === undefined) heads.push(i);
    else to[i] = head;
  }
  return Uint8Array.from(paint, (c) => (c === 255 ? 255 : to[c]!));
}

/**
 * Whether a figure has several large colours, a dress, hair and skin, and not one body colour that its head and its lower part both have.
 * Hair and trousers of one colour are no body: that colour lies in two places that do not touch, and beside the hair there is a face of another color. A body that lies on its shell is no hair: it has most of the skin. `paint`: without shades.
 */
export function severalColours({ positions: p, indices: x }: TriMesh, paint: Uint8Array, sizes: Pick<ManyColourSizes, 'largeShare' | 'leastLarge' | 'mostOnHead' | 'mostBelow' | 'mostHair' | 'headShare' | 'faceShare'>, near = neighboursOf(x, p.length / 3)): boolean {
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); }
  const third = sizes.headShare * (hi - lo), sum = new Map<number, number>(), up = new Map<number, number>(), down = new Map<number, number>();
  let all = 0, top = 0, low = 0;
  for (let t = 0; t < x.length / 3; t++) {
    const c = paint[t]!;
    if (c === 255) continue;
    const a = triangleArea(p, x, t), z = (p[3 * x[3 * t]! + 2]! + p[3 * x[3 * t + 1]! + 2]! + p[3 * x[3 * t + 2]! + 2]!) / 3;
    sum.set(c, (sum.get(c) ?? 0) + a);
    all += a;
    if (z > hi - third) { up.set(c, (up.get(c) ?? 0) + a); top += a; }
    if (z < lo + third) { down.set(c, (down.get(c) ?? 0) + a); low += a; }
  }
  const [main, ...rest] = [...sum].sort((a, b) => b[1] - a[1]);
  if (!main || rest.filter(([, a]) => a >= sizes.largeShare * all).length < sizes.leastLarge) return false;
  if ((up.get(main[0]) ?? 0) < sizes.mostOnHead * top || (main[1] < sizes.mostHair * all && (down.get(main[0]) ?? 0) < sizes.mostBelow * low)) return true;
  // Each place of one color: its skin, and how much of it lies in the head's part and in the lower part.
  const seen = new Uint8Array(x.length / 3), places: { colour: number; list: number[]; mm2: number; up: number; down: number }[] = [];
  const high = (t: number): number => (p[3 * x[3 * t]! + 2]! + p[3 * x[3 * t + 1]! + 2]! + p[3 * x[3 * t + 2]! + 2]!) / 3;
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || paint[s] === 255) continue;
    const place = { colour: paint[s]!, list: [s], mm2: 0, up: 0, down: 0 };
    seen[s] = 1;
    for (let i = 0; i < place.list.length; i++) {
      const t = place.list[i]!, a = triangleArea(p, x, t), z = high(t);
      place.mm2 += a;
      if (z > hi - third) place.up += a;
      if (z < lo + third) place.down += a;
      for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !seen[o] && paint[o] === place.colour) { seen[o] = 1; place.list.push(o); } }
    }
    places.push(place);
  }
  const head = places.filter((q) => q.colour === main[0]).sort((a, b) => b.up - a.up)[0]!;
  if (head.down >= sizes.mostBelow * low || head.mm2 >= sizes.mostHair * all) return false;
  // The face: one place of another color, large beside the hair, and most of it at the height of the hair.
  const from = head.list.reduce((m, t) => Math.min(m, high(t)), Infinity);
  return places.some((q) => q.colour !== main[0] && q.mm2 >= sizes.faceShare * head.mm2 && q.list.reduce((sum, t) => (high(t) > from ? sum + triangleArea(p, x, t) : sum), 0) >= q.mm2 / 2);
}

/** How much of a groove each side of each triangle lies in, 0 to 1: how fast the evened skin bends inward across it. */
export function grooveDepths({ positions: p, indices: x }: TriMesh, near: Int32Array, [from, full]: readonly [number, number], mmScale = 1): Float32Array {
  const n = x.length / 3, out = new Float32Array(3 * n), mid = new Float32Array(3 * n);
  const raw = new Float32Array(3 * n), normal = new Float32Array(3 * n);
  for (let t = 0; t < n; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    raw[3 * t] = u[1]! * v[2]! - u[2]! * v[1]!;
    raw[3 * t + 1] = u[2]! * v[0]! - u[0]! * v[2]!;
    raw[3 * t + 2] = u[0]! * v[1]! - u[1]! * v[0]!;
    for (let k = 0; k < 3; k++) mid[3 * t + k] = (p[a + k]! + p[b + k]! + p[c + k]!) / 3;
  }
  // One round over the neighbours, weighted by area: the facets of a coarse place are no grooves.
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { let s = 2 * raw[3 * t + k]!; for (let j = 0; j < 3; j++) { const o = near[3 * t + j]!; if (o >= 0) s += raw[3 * o + k]!; } normal[3 * t + k] = s; }
  for (let t = 0; t < n; t++) { const l = Math.hypot(normal[3 * t]!, normal[3 * t + 1]!, normal[3 * t + 2]!) || 1; for (let k = 0; k < 3; k++) normal[3 * t + k]! /= l; }
  for (let t = 0; t < n; t++) for (let j = 0; j < 3; j++) {
    const o = near[3 * t + j]!;
    if (o < 0) continue;
    const dx = mid[3 * o]! - mid[3 * t]!, dy = mid[3 * o + 1]! - mid[3 * t + 1]!, dz = mid[3 * o + 2]! - mid[3 * t + 2]!, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const rise = (dx * (normal[3 * t]! - normal[3 * o]!) + dy * (normal[3 * t + 1]! - normal[3 * o + 1]!) + dz * (normal[3 * t + 2]! - normal[3 * o + 2]!)) / l;
    if (rise <= 0) continue;
    // Bent inward: the neighbour rises on the side the skin looks to. Per mm, not over less than half a mm.
    const turn = rise / Math.max(0.5, l / mmScale);
    out[3 * t + j] = Math.min(1, Math.max(0, (turn - from) / (full - from)));
  }
  return out;
}

/** The parts, largest first; no triangle is in two of them. A small thing that is no part of its own is in the one around it. */
export function colourParts(mesh: TriMesh, paint: Uint8Array, sizes: ManyColourSizes, near = neighboursOf(mesh.indices, mesh.positions.length / 3), colours?: readonly (readonly [number, number, number])[], own?: (t: number) => readonly [number, number, number] | null, cleanup?: number): ColourPart[] {
  const lab = colours && labOf(Uint8Array.from(colours.flat())), apart = (a: number, b: number): number => (lab ? Math.hypot(...[0, 1, 2].map((k) => lab[3 * a + k]! - lab[3 * b + k]!)) : Infinity);
  const { positions: p, indices: x } = mesh, n = x.length / 3, area = Float64Array.from({ length: n }, (_, t) => triangleArea(p, x, t)), all = area.reduce((a, b) => a + b, 0), mid = new Float32Array(3 * n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); }
  const mm = Math.max(1e-6, (hi - lo) / 150), thin = sizes.thinMm * mm;
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) mid[3 * t + k] = (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  /** Whether a colour is nearly that of the thing it lies on, or that one in shade: darker, with its hue. */
  const likeUnder = (c: number, under: number): boolean => {
    if (!lab) return false;
    if (apart(c, under) < sizes.stainApart) return true;
    const strong = (i: number): number => Math.hypot(lab[3 * i + 1]!, lab[3 * i + 2]!), hue = (i: number): number => Math.atan2(lab[3 * i + 2]!, lab[3 * i + 1]!), turn = Math.abs(((hue(c) - hue(under) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    return lab[3 * c]! < lab[3 * under]! && Math.min(strong(c), strong(under)) > sizes.greyStrength && turn < (sizes.stainDeg * Math.PI) / 180;
  };
  const long = (a: number, b: number): number => Math.hypot(mid[3 * a]! - mid[3 * b]!, mid[3 * a + 1]! - mid[3 * b + 1]!, mid[3 * a + 2]! - mid[3 * b + 2]!);
  const side = (t: number, k: number): number => { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); };
  /** How far over the skin from `start`, out to `most`, through what `may` be gone through from one to the next. */
  const reach = (start: readonly number[], most: number, may: (t: number, o: number) => boolean): Float32Array => {
    const far = new Float32Array(n).fill(Infinity);
    let todo = start.slice();
    for (const t of todo) far[t] = 0;
    while (todo.length) {
      const next: number[] = [];
      for (const t of todo) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || !may(t, o)) continue;
        const d = far[t]! + long(t, o);
        if (d < far[o]! - 1e-5 && d <= most) { far[o] = d; next.push(o); }
      }
      todo = next;
    }
    return far;
  };
  /** Joined pieces of one label. */
  const piecesOf = (label: Int32Array): { of: Int32Array; list: { label: number; ts: number[]; area: number }[] } => {
    const of = new Int32Array(n).fill(-1), list: { label: number; ts: number[]; area: number }[] = [], all = new Int32Array(n);
    for (let s = 0, end = 0; s < n; s++) {
      const its = label[s]!;
      if (of[s]! >= 0 || its < 0) continue;
      const id = list.length, from = end;
      let sum = 0;
      of[s] = id;
      all[end++] = s;
      for (let i = from; i < end; i++) {
        const t = all[i]!;
        sum += area[t]!;
        for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o]! < 0 && label[o] === its) { of[o] = id; all[end++] = o; } }
      }
      list.push({ label: its, ts: Array.from(all.subarray(from, end)), area: sum });
    }
    return { of, list };
  };
  const label = Int32Array.from(paint, (c) => (c === 255 ? -1 : c)), groove = grooveDepths(mesh, near, sizes.groove, mm);

  // Thin: further than its own width from any place of its colour that is wide. Stripes, the rings of an eye, and the ragged edge of anything.
  const edge: number[] = [];
  for (let t = 0; t < n; t++) if (label[t]! >= 0 && [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && label[o]! >= 0 && label[o] !== label[t]; })) edge.push(t);
  const same = (t: number, o: number): boolean => label[t] === label[o], fromEdge = reach(edge, thin, same), wide: number[] = [];
  for (let t = 0; t < n; t++) if (label[t]! >= 0 && fromEdge[t] === Infinity) wide.push(t);
  const fromWide = reach(wide, 1.4 * thin, same), isThin = Uint8Array.from(label, (c, t) => (c >= 0 && fromWide[t] === Infinity ? 1 : 0));
  // A patterned thing is thin all over and wide itself; a ragged edge is not.
  const rim: number[] = [];
  for (let t = 0; t < n; t++) if (isThin[t] && [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && !isThin[o]; })) rim.push(t);
  const within = (t: number, o: number): boolean => isThin[t] === 1 && isThin[o] === 1, broad = sizes.patternTimes * thin, fromRim = reach(rim, broad, within), heart: number[] = [];
  for (let t = 0; t < n; t++) if (isThin[t] && fromRim[t] === Infinity) heart.push(t);
  // It goes on through its own colours only, to the cuff of a sleeve, and not into the ragged edge of what is beside it.
  const hearts = piecesOf(Int32Array.from(isThin, (v) => (v ? 1 : -1))).of, inHeart = new Map<number, Map<number, number>>();
  for (const t of heart) { const m = inHeart.get(hearts[t]!) ?? new Map<number, number>(); m.set(label[t]!, (m.get(label[t]!) ?? 0) + area[t]!); inHeart.set(hearts[t]!, m); }
  const its = (t: number): boolean => { const m = inHeart.get(hearts[t]!); return !!m && (m.get(label[t]!) ?? 0) > 0.1 * [...m.values()].reduce((a, b) => a + b, 0); };
  const fromHeart = reach(heart, 3 * broad, (t, o) => within(t, o) && (its(o) || fromRim[o] === Infinity)), PATTERN = 1000, zone = piecesOf(Int32Array.from(fromHeart, (d) => (d < Infinity ? 1 : -1)));
  zone.list.forEach((z, i) => { if (new Set(z.ts.map((t) => label[t])).size > 1) for (const t of z.ts) label[t] = PATTERN + i; });

  // What is small: together with small pieces it touches, a thing of its own or a spot that takes the colour around it.
  const settle = (round: number): boolean => {
    const { of, list } = piecesOf(label), small = list.map((q) => q.area < sizes.smallShare * all), touch = list.map(() => new Map<number, number>()), around = list.map(() => 0), deep = list.map(() => 0);
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, a = of[t]!;
      if (o < 0 || a < 0 || of[o]! < 0 || of[o] === a) continue;
      const l = side(t, k);
      touch[a]!.set(of[o]!, (touch[a]!.get(of[o]!) ?? 0) + l);
      around[a]! += l;
      deep[a]! += l * groove[3 * t + k]!;
    }
    /** The colour most of a piece has. Hundreds of spots can lie on one piece, so it is kept. */
    const mains = new Map<number, number | undefined>(), mainOf = (i: number): number | undefined => {
      if (!mains.has(i)) {
        const by = new Map<number, number>();
        for (const t of list[i]!.ts) by.set(paint[t]!, (by.get(paint[t]!) ?? 0) + area[t]!);
        mains.set(i, [...by].sort((a, b) => b[1] - a[1])[0]?.[0]);
      }
      return mains.get(i);
    };
    /** The patterned thing a plain piece belongs to, as the cuff of a striped sleeve does: it lies against it with enough of its edge, and that has its colour `main`. */
    const cuffOf = (beside: Iterable<[number, number]>, outer: number, main: number): number | undefined => [...beside].find(([q, l]) => list[q]!.label >= PATTERN && l > sizes.cuffShare * outer && list[q]!.ts.reduce((a, t) => a + (paint[t] === main ? area[t]! : 0), 0) > 0.1 * list[q]!.area)?.[0];
    const seen = new Set<number>(), next = label.slice(), decide: ((twin: boolean) => boolean)[] = [], things: { colour: number; mm2: number }[] = [];
    list.forEach((q, i) => {
      // A long stripe is no small piece, and still one of the pattern.
      if (!small[i] && q.label < PATTERN) {
        const main = mainOf(i), to = main === undefined ? undefined : cuffOf(touch[i]!, around[i]!, main);
        if (to !== undefined && (q.area < thin * around[i]! || (q.area < list[to]!.area && touch[i]!.get(to)! > sizes.stripeShare * around[i]!))) for (const t of q.ts) next[t] = list[to]!.label;
      }
      if (!small[i] || seen.has(i)) return;
      const group = [i];
      seen.add(i);
      for (let g = 0; g < group.length; g++) for (const [o, l] of touch[group[g]!]!) if (small[o] && !seen.has(o) && l > 0.15 * Math.min(around[o]!, around[group[g]!]!)) { seen.add(o); group.push(o); }
      const inside = new Set(group), sum = group.reduce((s, g) => s + list[g]!.area, 0);
      let outer = 0, sunk = 0;
      const beside = new Map<number, number>();
      for (const g of group) for (const t of list[g]!.ts) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || of[o]! < 0 || inside.has(of[o]!)) continue;
        const l = side(t, k);
        outer += l;
        // The groove lies on the line or close by it: colours run over it.
        sunk += l * Math.max(groove[3 * t + k]!, ...[t, o].flatMap((q) => [0, 1, 2].map((j) => groove[3 * q + j]!)));
        beside.set(of[o]!, (beside.get(of[o]!) ?? 0) + l);
      }
      const patterned = group.some((g) => list[g]!.label >= PATTERN), by = new Map<number, number>();
      for (const g of group) for (const t of list[g]!.ts) by.set(paint[t]!, (by.get(paint[t]!) ?? 0) + area[t]!);
      const mixed = [...by.values()].filter((a) => a >= sizes.secondShare * sum).length > 1;
      // A plain piece in a colour of the patterned thing it lies against is of that thing: the cuff of a striped sleeve.
      const main = [...by].sort((a, b) => b[1] - a[1])[0]![0], cuff = patterned ? undefined : cuffOf(beside, outer, main);
      // A flower like the others, whose groove is shallow on one side, is a flower too.
      // One that lies on one thing, and has nothing but nearly its colour, is a stain in a fold of it, not a thing.
      const [on, l0] = [...beside].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0], its0 = lab && l0 > 0.6 * outer ? mainOf(on) : undefined, stain = its0 !== undefined && [...by].reduce((a, [c, v]) => a + (likeUnder(c, its0) ? 0 : v), 0) < sizes.stainOther * sum;
      const own = sum >= sizes.leastMm2 && !stain && (patterned || mixed || sunk >= sizes.grooveShare * outer), like = (): boolean => sum >= sizes.leastMm2 && !stain && sunk >= sizes.twinGroove * sizes.grooveShare * outer && things.some((q) => q.colour === main && Math.max(q.mm2, sum) <= sizes.twinTimes * Math.min(q.mm2, sum));
      if (own && cuff === undefined) things.push({ colour: main, mm2: sum });
      decide.push((twin) => {
      if (twin && !(like() && !own && cuff === undefined)) return false;
      if (cuff !== undefined) for (const g of group) for (const t of list[g]!.ts) next[t] = list[cuff]!.label;
      else if (own || twin) {
        // One label for all of it.
        const first = group.reduce((m, g) => (list[g]!.area > list[m]!.area ? g : m), i), to = patterned || group.length > 1 ? 2 * PATTERN + i + round * PATTERN * 100 : list[first]!.label;
        for (const g of group) for (const t of list[g]!.ts) next[t] = to;
      } else if (beside.size) {
        const to = [...beside].sort((a, b) => b[1] - a[1])[0]![0];
        for (const g of group) for (const t of list[g]!.ts) next[t] = list[to]!.label;
      }
      return true;
      });
    });
    for (const d of decide) if (!d(true)) d(false);
    const moved = next.some((v, t) => v !== label[t]);
    label.set(next);
    return moved;
  };
  /**
   * Two neighbours with the same main colour and no groove between them are one thing: a hem of which one end was read as a pattern and the
   * other as plain. Not with the largest of all: a striped sleeve may have the colour of the dress.
   */
  const joinAlike = (marks: Set<number>): void => {
    const { of, list } = piecesOf(label), most = list.reduce((m, q, i) => (q.area > list[m]!.area ? i : m), 0), long = new Map<number, [number, number]>();
    const main = list.map((q) => { const by = new Map<number, number>(); for (const t of q.ts) by.set(paint[t]!, (by.get(paint[t]!) ?? 0) + area[t]!); return [...by].sort((a, b) => b[1] - a[1])[0]?.[0]; });
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, a = of[t]!, b = o > t ? of[o]! : -1;
      if (a < 0 || b < 0 || a === b || a === most || b === most || main[a] !== main[b] || Math.min(list[a]!.area, list[b]!.area) < sizes.leastMm2) continue;
      const e = Math.min(a, b) * list.length + Math.max(a, b), s = long.get(e) ?? [0, 0], l = side(t, k);
      s[0] += l;
      s[1] += l * Math.max(...[t, o].flatMap((q) => [0, 1, 2].map((j) => groove[3 * q + j]!)));
      long.set(e, s);
    }
    const to = list.map((_, i) => i), root = (i: number): number => { while (to[i] !== i) i = to[i]!; return i; };
    for (const [e, [l, sunk]] of long) {
      if (sunk >= sizes.grooveShare * l) continue;
      const a = root(Math.floor(e / list.length)), b = root(e % list.length);
      if (list[a]!.area >= list[b]!.area) to[b] = a; else to[a] = b;
    }
    // Two ends of a hem that a fold of the skirt parts: the strip of skin between them goes with them.
    // A fold can bridge two hems, but must never bridge the gap between separate hands.
    const arms = new Set([...marks].map((t) => root(of[t]!)));
    const large = list.map((q, i) => i).filter((i) => i !== most && root(i) === i && list[i]!.area >= sizes.smallShare * all), fold = sizes.foldMm * mm;
    for (let i = 0; i < large.length; i++) for (let j = i + 1; j < large.length; j++) {
      const a = root(large[i]!), b = root(large[j]!);
      if (a === b || arms.has(a) || arms.has(b) || main[a] !== main[b]) continue;
      const rimOf = (q: number): number[] => list[q]!.ts.filter((t) => [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && of[o] !== q; }));
      const free = (_: number, o: number): boolean => of[o] === most, fa = reach(rimOf(a), fold, free), fb = reach(rimOf(b), fold, free), strip: number[] = [];
      for (let t = 0; t < n; t++) if (of[t] === most && fa[t]! + fb[t]! <= fold) strip.push(t);
      if (!strip.length) continue;
      to[b] = a;
      for (const t of strip) label[t] = list[a]!.label;
    }
    list.forEach((q, i) => { const r = root(i); if (r !== i) for (const t of q.ts) if (label[t] === q.label) label[t] = list[r]!.label; });
  };
  /**
   * The white of an eye has no place of its own among few colours, and counts as the skin beside it. What touches a small thing on something
   * of one even colour, and is itself white or grey and not in that colour, belongs to the thing. Shade in a fold keeps its colour, and hair
   * has light and dark strands: there it is not told.
   */
  const takeWhites = (): void => {
    if (!own) return;
    const { of, list } = piecesOf(label), seen = labOf(Uint8Array.from({ length: 3 * n }, (_, i) => own((i / 3) | 0)?.[i % 3] ?? 0)), even = new Map<number, Vec3 | null>();
    const off = (t: number, c: Vec3): boolean => Math.hypot(seen[3 * t]! - c[0], seen[3 * t + 1]! - c[1], seen[3 * t + 2]! - c[2]) > sizes.whiteApart;
    const colourOf = (i: number): Vec3 | null => {
      let c = even.get(i);
      if (c !== undefined) return c;
      const ts = list[i]!.ts, mid3 = [0, 1, 2].map((k) => { const v = Float32Array.from(ts, (t) => seen[3 * t + k]!).sort(); return v[v.length >> 1]!; }) as Vec3;
      c = ts.reduce((a, t) => a + (off(t, mid3) ? area[t]! : 0), 0) < sizes.whiteEven * list[i]!.area ? mid3 : null;
      even.set(i, c);
      return c;
    };
    list.forEach((q, i) => {
      if (q.area >= sizes.smallShare * all || q.area < sizes.leastMm2) return;
      const touch = new Map<number, number>(), rims: number[] = [];
      let around = 0;
      for (const t of q.ts) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || of[o]! < 0 || of[o] === i) continue; const l = side(t, k); around += l; touch.set(of[o]!, (touch.get(of[o]!) ?? 0) + l); rims.push(t); }
      const [on, l] = [...touch].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0], c = on >= 0 && l > 0.6 * around && list[on]!.area >= sizes.smallShare * all ? colourOf(on) : null;
      if (!c) return;
      const far = reach(rims, sizes.whiteMm * mm, (_, o) => of[o] === on && off(o, c) && Math.hypot(seen[3 * o + 1]!, seen[3 * o + 2]!) < 1.5 * sizes.greyStrength), more: number[] = [];
      for (const t of list[on]!.ts) if (far[t]! < Infinity) more.push(t);
      if (more.reduce((a, t) => a + area[t]!, 0) <= sizes.whiteMost * q.area) for (const t of more) label[t] = q.label;
    });
  };
  takeWhites();
  settle(0);
  evenLabels(mesh, label, area, groove, sizes.evenMm * mm, near);
  // What is given to a spot that is itself given away goes on with it.
  for (let round = 1; round < 5 && settle(round); round++);
  const trim = new Set<number>();
  const marks = cuffsIn(cleanup) ? keepCuffs({ mesh, near, area, groove, mid, side, long, mm, headFrom: hi - sizes.headShare * (hi - lo), bodyFrom: lo + sizes.bodyLow * (hi - lo) }, label, paint, piecesOf(label), sizes, trim) : new Set<number>();
  joinAlike(marks);
  const { list } = piecesOf(label), of = new Int32Array(n).fill(-1), kept = list.filter((q) => q.area >= sizes.leastMm2).sort((q, r) => r.area - q.area), beside = kept.map(() => new Map<number, number>());
  kept.forEach((q, i) => { for (const t of q.ts) of[t] = i; });
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!, i = of[t]!, j = o < 0 ? -1 : of[o]!; if (i >= 0 && j >= 0 && i !== j) beside[i]!.set(j, (beside[i]!.get(j) ?? 0) + side(t, k)); }
  return kept.map((q, i): ColourPart => {
    const triangles = new Uint8Array(n), by = new Map<number, number>();
    for (const t of q.ts) { triangles[t] = 1; if (paint[t] !== 255) by.set(paint[t]!, (by.get(paint[t]!) ?? 0) + area[t]!); }
    const colour = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1, rims = q.ts.filter((t) => [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && of[o] !== i; }));
    const close = q.label >= PATTERN ? null : reach(rims, sizes.evenMm * mm, (_, o) => of[o] === i);
    const openings = [...marks].filter((t) => of[t] === i).length;
    return { triangles, ...(openings && { openings }), kind: q.area < sizes.smallShare * all ? 'small' : q.label >= PATTERN ? 'pattern' : 'large', areaMm2: q.area, colour, beside: beside[i]!, fringe: Uint32Array.from(close ? q.ts.filter((t) => !trim.has(t) && close[t]! < Infinity && paint[t] !== 255 && paint[t] !== colour) : []) };
  });
}

/** Every border made even at once, in place: each label is blurred over the skin, hardly across a groove, and each triangle takes the one it has most of. */
function evenLabels({ indices: x }: TriMesh, label: Int32Array, area: Float64Array, groove: Float32Array, radiusMm: number, near: Int32Array): void {
  const n = x.length / 3, mean = area.reduce((a, b) => a + b, 0) / n, h = Math.sqrt(mean * 2.3) * 0.58, steps = Math.min(200, Math.ceil((radiusMm / h) ** 2)), wide = Math.ceil(2 * Math.sqrt(steps)) + 2;
  const at = new Int32Array(n).fill(-1), todo: number[] = [], depth: number[] = [];
  for (let t = 0; t < n; t++) if (label[t]! >= 0 && [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && label[o]! >= 0 && label[o] !== label[t]; })) { at[t] = todo.length; todo.push(t); depth.push(0); }
  for (let i = 0; i < todo.length; i++) if (depth[i]! < wide) for (let k = 0; k < 3; k++) { const o = near[3 * todo[i]! + k]!; if (o >= 0 && at[o]! < 0 && label[o]! >= 0) { at[o] = todo.length; todo.push(o); depth.push(depth[i]! + 1); } }
  const m = todo.length, best = new Float32Array(m), take = Int32Array.from(todo, (t) => label[t]!), beside = new Int32Array(3 * m), weight = new Float32Array(3 * m), total = new Float32Array(m);
  todo.forEach((t, i) => {
    total[i] = area[t]!;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!, on = o >= 0 && label[o]! >= 0;
      beside[3 * i + k] = on ? at[o]! : -2;
      weight[3 * i + k] = on ? area[o]! * (1 - 0.98 * groove[3 * t + k]!) : 0;
      total[i]! += weight[3 * i + k]!;
    }
  });
  // Each label only where it can get to: near its own border.
  const starts = new Map<number, number[]>(), mark = new Int32Array(m).fill(-1);
  for (let i = 0; i < m && depth[i] === 0; i++) { const l = label[todo[i]!]!; let list = starts.get(l); if (!list) starts.set(l, (list = [])); list.push(i); }
  const place = new Int32Array(m);
  let turn = 0;
  for (const [l, first] of starts) {
    const list = first.slice(), id = turn++;
    let from = 0;
    for (const i of list) mark[i] = id;
    for (let d = 0; d < wide; d++) { const to = list.length; for (; from < to; from++) for (let k = 0; k < 3; k++) { const j = beside[3 * list[from]! + k]!; if (j >= 0 && mark[j] !== id) { mark[j] = id; list.push(j); } } }
    // Beyond what is reached a label is as it was, all or nothing.
    const still = (t: number): number => (label[t] === l ? 1 : 0), count = list.length;
    // Everything a step needs, in the order it is gone through; after the triangles of the list one that is and one that is not of the label.
    const near3 = new Int32Array(3 * count), share = new Float32Array(3 * count), own = new Float64Array(count), sum = new Float32Array(count);
    let v = new Float32Array(count + 2), w = new Float32Array(count + 2);
    v[count] = w[count] = 1;
    list.forEach((i, q) => { place[i] = q; });
    list.forEach((i, q) => {
      own[q] = area[todo[i]!]!;
      sum[q] = total[i]!;
      v[q] = still(todo[i]!);
      for (let k = 0; k < 3; k++) {
        const j = beside[3 * i + k]!;
        near3[3 * q + k] = j >= 0 && mark[j] === id ? place[j]! : still(todo[j >= 0 ? j : i]!) ? count : count + 1;
        share[3 * q + k] = weight[3 * i + k]!; // 0 where there is no neighbour
      }
    });
    for (let s = 0; s < steps; s++) {
      for (let q = 0, e = 0; q < count; q++, e += 3) w[q] = (own[q]! * v[q]! + share[e]! * v[near3[e]!]! + share[e + 1]! * v[near3[e + 1]!]! + share[e + 2]! * v[near3[e + 2]!]!) / sum[q]!;
      [v, w] = [w, v];
    }
    list.forEach((i, q) => { if (v[q]! > best[i]!) { best[i] = v[q]!; take[i] = l; } });
  }
  todo.forEach((t, i) => { label[t] = take[i]!; });
}

/**
 * The parts with the one all others come off first: a large one with the most skin near the ground, a skirt or a coat; long hair can be larger than that.
 * Shoes and a plate to stand on are none, though they lie on the ground: then it is what stands in or on them.
 */
export function bodyFirst(mesh: TriMesh, parts: readonly ColourPart[], { bodyShare, bodyLow, bodyEnds }: Pick<ManyColourSizes, 'bodyShare' | 'bodyLow' | 'bodyEnds'>): ColourPart[] {
  const { positions: p, indices: x } = mesh;
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); }
  const ends = parts.map((q) => { let from = Infinity, to = -Infinity; q.triangles.forEach((v, t) => { if (v) { const z = p[3 * x[3 * t]! + 2]!; from = Math.min(from, z); to = Math.max(to, z); } }); return { from, to }; });
  const large = parts.map((q) => q.areaMm2 >= bodyShare * parts[0]!.areaMm2), stands = ends.map(({ to }, i) => large[i]! && to >= lo + bodyEnds * (hi - lo)), some = stands.includes(true) ? stands : large, ground = Math.min(...ends.map(({ from }, i) => (some[i] ? from : Infinity)));
  // The most skin near the ground tells a skirt from the end of a long braid.
  const low = parts.map((q, i) => {
    let a = 0;
    if (some[i]) q.triangles.forEach((v, t) => { if (v && p[3 * x[3 * t]! + 2]! < ground + bodyLow * (hi - lo)) a += triangleArea(p, x, t); });
    return a;
  });
  const most = Math.max(...low), at = most > 0 ? low.indexOf(most) : 0;
  if (at <= 0) return [...parts];
  // Neighbours are told by their place in the list.
  const order = [at, ...parts.map((_, i) => i).filter((i) => i !== at)], to = new Map(order.map((o, i) => [o, i]));
  return order.map((o) => ({ ...parts[o]!, beside: new Map([...parts[o]!.beside].map(([k, l]) => [to.get(k) ?? k, l])) }));
}

/**
 * Which areas have to come off too because nothing would hold them once the taken ones are off: the band between hair and a bun. `taken`:
 * what comes off, `others`: what could, by their places. What no area covers stays a loose piece.
 */
export function leftLoose(near: Int32Array, area: ArrayLike<number>, body: Uint8Array, taken: readonly Uint8Array[], others: readonly Uint8Array[], leastMm2: number): number[] {
  const n = body.length, off = new Uint8Array(n), of = new Int32Array(n).fill(-1), sums: number[] = [], bodies: number[] = [], out: number[] = [];
  for (const q of taken) for (let t = 0; t < n; t++) if (q[t]) off[t] = 1;
  for (let s = 0; s < n; s++) {
    if (off[s] || of[s]! >= 0) continue;
    const list = [s], id = sums.length;
    let sum = 0, its = 0;
    of[s] = id;
    for (const t of list) { sum += area[t]!; if (body[t]) its += area[t]!; for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !off[o] && of[o]! < 0) { of[o] = id; list.push(o); } } }
    sums.push(sum);
    bodies.push(its);
  }
  const main = bodies.indexOf(Math.max(...bodies));
  others.forEach((q, i) => {
    const by = new Map<number, number>();
    let all = 0;
    for (let t = 0; t < n; t++) if (q[t]) { all += area[t]!; if (of[t]! >= 0) by.set(of[t]!, (by.get(of[t]!) ?? 0) + area[t]!); }
    const [at, its] = [...by].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0];
    // Nearly all of the area lies in that loose piece, and is most of it.
    if (at >= 0 && at !== main && sums[at]! >= leastMm2 && its > 0.8 * all && its > 0.6 * sums[at]!) out.push(i);
  });
  return out;
}

/**
 * The order in which areas come off so that nothing hangs loose on the way: a band round a bun waits until the bun is off, a choker until
 * the head is. Otherwise as they were given. Where every one left would let something fall, the first goes all the same.
 */
export function heldOrder(near: Int32Array, area: ArrayLike<number>, body: Uint8Array, list: readonly Uint8Array[], leastMm2: number): number[] {
  const n = body.length, off = new Uint8Array(n), left = list.map((_, i) => i), out: number[] = [];
  /** Whether something of some size would hang on nothing once this one is off as well. */
  const drops = (q: Uint8Array): boolean => {
    const seen = new Uint8Array(n), sums: number[] = [], bodies: number[] = [];
    for (let s = 0; s < n; s++) {
      if (off[s] || q[s] || seen[s]) continue;
      const stack = [s];
      let sum = 0, its = 0;
      seen[s] = 1;
      while (stack.length) {
        const t = stack.pop()!;
        sum += area[t]!;
        if (body[t]) its += area[t]!;
        for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !off[o] && !q[o] && !seen[o]) { seen[o] = 1; stack.push(o); } }
      }
      sums.push(sum);
      bodies.push(its);
    }
    const main = bodies.indexOf(Math.max(...bodies));
    return sums.some((a, i) => i !== main && a >= leastMm2);
  };
  while (left.length) {
    const k = left.length > 1 ? Math.max(0, left.findIndex((i) => !drops(list[i]!))) : 0, [i] = left.splice(k, 1);
    list[i!]!.forEach((v, t) => { if (v) off[t] = 1; });
    out.push(i!);
  }
  return out;
}

/**
 * The parts of a figure of several large colours, the body first, with the colours they are told by (`paint`, a place in `colours` or 255 for
 * none); null for a figure of one body colour. `palette`: the place of the colour of each triangle, `own`: that colour itself.
 */
export function figureParts(mesh: TriMesh, palette: Uint8Array, colours: readonly (readonly [number, number, number])[], own: (t: number) => readonly [number, number, number] | null, sizes: ManyColourSizes, near = neighboursOf(mesh.indices, mesh.positions.length / 3), cleanup?: number): { parts: ColourPart[]; paint: Uint8Array } | null {
  const paint = withoutShades(mesh, palette, colours, sizes, own, near);
  if (!severalColours(mesh, paint, sizes, near)) return null;
  const parts = bodyFirst(mesh, colourParts(mesh, paint, sizes, near, colours, own, cleanup), sizes);
  for (const q of parts) for (const t of q.fringe) paint[t] = q.colour;
  return { parts, paint };
}

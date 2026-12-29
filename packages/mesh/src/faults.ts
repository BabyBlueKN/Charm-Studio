/**
 * Places of a model that look wrong, worst first (CX-81; owner, 2026-12-25: "a finder that names the wrong spots"). They are only named and shown: each is
 * put right by a click of the user, and can be undone. Two things a model made by AI gets wrong with its colours:
 *
 *  - `patch`: a patch or streak of a colour that lies in another one: yellow on brown hair, a blue streak beside a blue band.
 *  - `over`: a colour that runs over a groove into the area beside it: the yellow of a dress on the arm, a purple edge on a pink stripe.
 *
 * What is meant to be there has a shape of its own, or a twin: the edge of a button, a jewel or an eye lies in a groove or on a ridge, and brows, cheeks and
 * earrings come in twos. A patch on skin that runs on under it as if it were not there is painted by mistake. So each place is weighed by how large it is, how much
 * its colour differs, and how little of its edge follows the shape. It stays a guess, chosen on six figures.
 */
import type { Local } from './cut';
import type { HealMark, HealPaint } from './heal';
import { middleAt, onlyMark } from './onlyThese';
import { groovesOf, platesOf, type PlateSizes } from './plates';
import { labOf, neighboursOf } from './regions';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { likeOf, type TriMesh, type Vec3 } from './types';

export interface FaultSizes extends Pick<PlateSizes, 'grooveMm' | 'aroundMm' | 'neck' | 'middle' | 'through'> {
  /** A place is between these, mm2, and at most so many are named. */
  leastMm2: number;
  mostMm2: number;
  most: number;
  /** From so far apart (CIE Lab) two colours differ enough to be seen, and from so far apart in their shares of red, green and blue one is no shade of the other. */
  differs: number;
  hue: number;
  /** That for a colour that runs over a groove and does not differ strongly. */
  hueOver: number;
  /** The edge follows the shape where the skin lies this deep in a groove or this high on a ridge, mm. For a place that lies in a hollow itself, of a colour with so much skin elsewhere (mm2), it has to be that much deeper or higher than the place: a smudge there was spilled. */
  shapedMm: number;
  elsewhereMm2: number;
  /** A patch with more than this share of its edge along the shape is meant. */
  shaped: number;
  /** Unless it is dark, as a shadow painted in, has so much skin elsewhere and differs by this much: then up to this share. */
  strong: number;
  shapedStrong: number;
  /** A colour runs over into an area when it has at most this share of it. */
  overShare: number;
  /** And it is no sliver along a line: its area over the length of its edge, mm. */
  wideMm: number;
  /** Nor thinner than a printed line, mm: its area over half of its whole outline, where it ends in the groove as well. Nobody sees it, and its new edge is no better. */
  lineMm: number;
  /** Twins: within so many mm of the same height, and at most so many times as large. */
  twinMm: number;
  twinTimes: number;
  /** A pattern, as drops on a sleeve: so many others of its colour in the same colour, at most `patternTimes` as large. None of them is named. */
  pattern: number;
  patternTimes: number;
  /** Nothing is named within so many mm of a colour as dark as this (CIE Lab, 0 to 100) with a light one beside it: an eye. */
  eyeMm: number;
  /** What Fix takes along: the soft edge of a picture beside a place, so wide at most (mm), so far on the way to its colour, and so near to that way (red, green, blue). The colour it gives is read this far round, mm. */
  fix: { rimMm: number; tint: number; aside: number; ringMm: number };
}
export type FaultKind = 'patch' | 'over';
/** `at`: a point on it, for a click, that is seen from outside. `way`: from where it is seen. `rgb`: its colour; `to`: the one round it, that of the triangle `like`. `weight`: how wrong it looks. */
export interface Fault { kind: FaultKind; at: Vec3; way: Vec3; rgb: Vec3; to: Vec3; mm2: number; weight: number; triangles: number[]; /** A triangle of the original that has the colour round it: it takes just that. */ like: number; /** Of `over`: how large the area is that it runs into, mm2. */ areaMm2: number }

const model = (s: number): number => Math.max(s, likeOf(s));
/** Lightness counts so much beside the hue: pictures have light and shade painted in. */
const LIGHT = 0.6;
/** A colour runs over a groove when this share of where it comes from lies in one. */
const CROSSED = 0.6;
/** A colour round a place counts in full from so large an area, mm2, and a smaller one so much. */
const LARGE_MM2 = 20, HALO = 0.1;
/** Lightness of a colour that is dark: a shadow or a lash (CIE Lab). */
const DARK = 25;
/** The white of an eye is at least so large, mm2: the glint of an apple is not. */
const WHITE_MM2 = 3;
/** A colour so near to the line from one to another is a blend of them (CIE Lab). */
const BLEND = 28;
/** Of the edge of such a place this share lies beside the colour it would take. */
const BESIDE = 0.5;
/** So many points of a place are looked at from outside, and at least this share of them has to be seen. */
const TRIES = 24, OPEN = 0.3, FAR = 1000;
/** So near an eye, mm, black on the hair is of its lashes. */
const LASH_MM = 8;
/** More than this share of its edge lies beside the hair, or another wide area that is no face: then black is no lash and no pupil. */
const ON_HAIR = 0.5;
/** Ways to look from, evenly round a ball. */
const WAYS: readonly Vec3[] = Array.from({ length: 60 }, (_, i) => { const z = 1 - (2 * i + 1) / 60, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5)); return [r * Math.cos(a), r * Math.sin(a), z]; });

export function findFaults(mesh: Local, paint: HealPaint, sizes: FaultSizes, leastMm: number, grooves = groovesOf(mesh, sizes)): Fault[] {
  const { positions: p, indices: x, source } = mesh, n = source.length, near = neighboursOf(x, p.length / 3), kind = Uint8Array.from(source, (s) => { const m = model(s); return m < 0 ? 255 : paint.kind(paint.rgb[3 * m]!, paint.rgb[3 * m + 1]!, paint.rgb[3 * m + 2]!); }), area = Float64Array.from({ length: n }, (_, t) => triangleArea(p, x, t));
  const lab = labOf(Uint8Array.from(paint.colours.flatMap((c) => c.rgb.map(Math.round)))), differs = (a: number, b: number): number => Math.hypot(LIGHT * (lab[3 * a]! - lab[3 * b]!), lab[3 * a + 1]! - lab[3 * b + 1]!, lab[3 * a + 2]! - lab[3 * b + 2]!);
  const share = paint.colours.map(({ rgb }) => { const sum = rgb[0] + rgb[1] + rgb[2] || 1; return rgb.map((v) => v / sum); }), other = (a: number, b: number): number => Math.hypot(...share[a]!.map((v, k) => v - share[b]![k]!));
  /** Whether a colour is about a mix of two others. */
  const blend = (c: number, a: number, b: number): boolean => {
    const at3 = (i: number, k: number): number => lab[3 * i + k]!, w = [0, 1, 2].map((k) => at3(b, k) - at3(a, k)), v = [0, 1, 2].map((k) => at3(c, k) - at3(a, k)), l = w.reduce((s, q) => s + q * q, 0) || 1, u = Math.max(0, Math.min(1, w.reduce((s, q, k) => s + q * v[k]!, 0) / l));
    return Math.hypot(...v.map((q, k) => q - u * w[k]!)) <= BLEND;
  };
  const { deep } = grooves, at = platesOf(grooves, leastMm, sizes).of, plate = Int32Array.from({ length: n }, (_, t) => { const a = at[x[3 * t]!]!, b = at[x[3 * t + 1]!]!, c = at[x[3 * t + 2]!]!; return b === c ? b : a; });
  const long = (t: number, k: number): number => { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); }, low = (t: number, k: number): number => (deep[x[3 * t + k]!]! + deep[x[3 * t + ((k + 1) % 3)]!]!) / 2;
  const middle = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
  // What each area is mostly made of.
  const by = new Map<number, { mm2: number; of: Map<number, number> }>();
  for (let t = 0; t < n; t++) { if (kind[t] === 255) continue; const b = by.get(plate[t]!) ?? { mm2: 0, of: new Map<number, number>() }; by.set(plate[t]!, b); b.mm2 += area[t]!; b.of.set(kind[t]!, (b.of.get(kind[t]!) ?? 0) + area[t]!); }
  const all = new Float64Array(256);
  for (let t = 0; t < n; t++) all[kind[t]!]! += area[t]!;
  const main = new Map([...by].map(([a, { of }]) => [a, [...of].reduce((m, q) => (q[1] > m[1] ? q : m))[0]]));
  const { near: eye, rim } = roundEyes(mesh, kind, lab, near, sizes.eyeMm), skin = rimColour(kind, rim), out: (Fault & { is: number; to0: number; high: number; dim: number; centre: Vec3 })[] = [], seen = new Uint8Array(n), islands: { is: number; to: number; mm2: number; dim: number }[] = [], island = new Int32Array(n).fill(-1);
  // Skin that is no narrow blend beside something: the colour round a place is read from it.
  const large = new Uint8Array(n), wide = new Uint8Array(n);
  for (let t = 0; t < n; t++) if (!seen[t]) {
    const list = [t];
    let mm2 = 0;
    seen[t] = 1;
    for (const u of list) { mm2 += area[u]!; for (let k = 0; k < 3; k++) { const o = near[3 * u + k]!; if (o >= 0 && !seen[o] && kind[o] === kind[t]) { seen[o] = 1; list.push(o); } } }
    if (mm2 >= LARGE_MM2) for (const u of list) { large[u] = 1; if (mm2 >= sizes.elsewhereMm2) wide[u] = 1; }
  }
  seen.fill(0);
  const atEyes = rim.map((t) => middleAt(mesh, t)), byEye = (list: readonly number[]): boolean => list.some((t) => { const c = middleAt(mesh, t); return atEyes.some((e) => Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]) <= LASH_MM); });
  /** One place: joined skin of one colour, within one area when `over`. */
  const place = (start: number, over: boolean): void => {
    const is = kind[start]!, list = [start], border = new Map<number, number>(), beyond = { groove: 0, same: 0 };
    let mm2 = 0, edge = 0, deepest = 0, blocked = false;
    const edges: [number, number][] = [], hair: [number, number][] = [];
    seen[start] = 1;
    for (const t of list) {
      mm2 += area[t]!;
      deepest += (area[t]! * (deep[x[3 * t]!]! + deep[x[3 * t + 1]!]! + deep[x[3 * t + 2]!]!)) / 3;
      if (eye[t]) blocked = true;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0) continue;
        if (kind[o] === is) {
          if (over && plate[o] !== plate[t]) { const l = long(t, k); if (main.get(plate[o]!) === is) { beyond.same += l; if (low(t, k) >= sizes.shapedMm) beyond.groove += l; } } else if (!seen[o]) { seen[o] = 1; list.push(o); }
          continue;
        }
        const l = long(t, k);
        edge += l;
        edges.push([low(t, k), l]);
        if (wide[o] && kind[o] !== skin) hair.push([low(t, k), l]);
        if (kind[o] !== 255) border.set(kind[o]!, (border.get(kind[o]!) ?? 0) + (large[o] ? l : HALO * l));
      }
    }
    if (blocked || !edge || mm2 < sizes.leastMm2 || mm2 > sizes.mostMm2) return;
    const whole = by.get(plate[start]!)!, to = over ? main.get(plate[start]!)! : [...border].reduce((m, q) => (q[1] > m[1] ? q : m))[0];
    if (over && (to === is || beyond.groove <= CROSSED * beyond.same || mm2 > sizes.overShare * whole.mm2 || mm2 < sizes.wideMm * edge || 2 * mm2 < sizes.lineMm * (edge + beyond.same))) return;
    // It lies beside the colour its area has, or a blend of the two, not beside a third one.
    if (over && [...border].reduce((sum, [c, l]) => sum + (c === to || blend(c, is, to) ? l : 0), 0) < BESIDE * [...border.values()].reduce((a, b) => a + b, 0)) return;
    if (!over) { for (const t of list) island[t] = islands.length; islands.push({ is, to, mm2, dim: mm2 / edge }); }
    const d = differs(is, to), mean = deepest / mm2, spilled = all[is]! - mm2 >= sizes.elsewhereMm2, hollow = spilled && mean >= sizes.shapedMm, sum = (of: typeof edges): number => of.reduce((s, [, l]) => s + l, 0);
    // The black of a lash on the hair beside it: black is nowhere but at the eyes, and the side toward the face lies in the hairline.
    const lash = !over && skin >= 0 && d >= sizes.strong && lab[3 * is]! < DARK && all[is]! < sizes.elsewhereMm2 && sum(hair) > ON_HAIR * edge && byEye(list), judged = lash ? hair : edges, follows = judged.reduce((s, [e, l]) => s + ((hollow ? Math.min(Math.abs(e), Math.abs(e - mean)) : Math.abs(e)) >= sizes.shapedMm ? l : 0), 0) / sum(judged);
    if (d < sizes.differs || (!lash && other(is, to) < (over && d < sizes.strong - 10 ? sizes.hueOver : sizes.hue)) || follows > (lash || (spilled && !over && d >= sizes.strong && lab[3 * is]! < DARK) ? sizes.shapedStrong : sizes.shaped)) return;
    const c = [0, 0, 0], rgb: Vec3 = [0, 0, 0];
    for (const t of list) { const m = middle(t), s = model(source[t]!); for (let k = 0; k < 3; k++) { c[k]! += (area[t]! * m[k]!) / mm2; rgb[k]! += (area[t]! * paint.rgb[3 * s + k]!) / mm2; } }
    out.push({ kind: over ? 'over' : 'patch', at: middle(start), way: [0, 0, 1], centre: c as Vec3, rgb, to: paint.colours[to]!.rgb, mm2, weight: Math.sqrt(Math.min(mm2, 40)) * d * (1 - follows), triangles: list, areaMm2: whole.mm2, like: paint.colours[to]!.triangle, is, to0: to, high: c[2]!, dim: mm2 / edge });
  };
  // Whole patches first; what is larger than a patch may still run over a groove somewhere.
  for (let t = 0; t < n; t++) if (!seen[t] && kind[t] !== 255) place(t, false);
  const patches = new Set(out.flatMap((f) => f.triangles));
  seen.fill(0);
  for (let t = 0; t < n; t++) if (!seen[t] && kind[t] !== 255 && !patches.has(t) && main.get(plate[t]!) !== kind[t]) place(t, true);
  const like = (a: number, b: number): boolean => Math.max(a, b) <= sizes.twinTimes * Math.min(a, b), twin = (a: typeof out[number], b: typeof out[number]): boolean => a !== b && a.is === b.is && like(a.mm2, b.mm2) && like(a.dim, b.dim) && Math.abs(a.high - b.high) <= sizes.twinMm;
  const times = (a: number, b: number): number => Math.max(a, b) / Math.min(a, b), pattern = (f: typeof out[number]): boolean => {
    // Of what runs over a groove the whole patch counts: a drop that a fold goes through is still one of the drops.
    const own = islands[island[f.triangles[0]!]!];
    return !!own && islands.filter((o) => o.is === own.is && o.to === own.to && times(o.mm2, own.mm2) <= sizes.patternTimes && times(o.dim, own.dim) <= sizes.patternTimes).length > sizes.pattern;
  };
  const tree = new TriTree(p, x), named: Fault[] = [];
  // Shades of one smudge lie beside each other: the largest of them stands for it, as a click takes the others along.
  const owner = new Int32Array(n).fill(-1);
  out.forEach((f, i) => { if (f.kind === 'patch') for (const t of f.triangles) owner[t] = i; });
  const part = (f: typeof out[number], i: number): boolean => f.kind === 'patch' && f.triangles.some((t) => [0, 1, 2].some((k) => { const o = near[3 * t + k]! < 0 ? -1 : owner[near[3 * t + k]!]!; return o >= 0 && o !== i && out[o]!.mm2 > f.mm2; }));
  for (const { is: _i, to0, high: _h, dim: _d, centre, ...f } of out.filter((q, i) => !part(q, i) && !pattern(q) && !out.some((o) => twin(q, o))).sort((a, b) => b.weight - a.weight)) {
    const seen = inView(mesh, tree, f.triangles, centre);
    if (seen) named.push({ ...f, ...seen, ...asFixed(mesh, paint, near, f.triangles, sizes.fix, to0, (t, o) => !eye[o] && (f.kind === 'patch' || plate[o] === plate[t])) });
    if (named.length >= sizes.most) break;
  }
  return named;
}

/** A place nobody can see is not named. From where the most of it is seen, as straight as may be, and the point nearest to its middle that is seen from there. */
function inView(mesh: Local, solid: TriTree, list: readonly number[], centre: Vec3): Pick<Fault, 'at' | 'way'> | null {
  const { positions: p, indices: x } = mesh, off = (t: number): number => { const q = middleAt(mesh, t); return Math.hypot(q[0] - centre[0], q[1] - centre[1], q[2] - centre[2]); }, sorted = [...list].sort((a, b) => off(a) - off(b)), step = Math.max(1, Math.floor(sorted.length / TRIES));
  const facing = (t: number): Vec3 => {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!), n: Vec3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  // How straight each point is seen from each way, 0 where something is before it.
  const points = sorted.filter((_, i) => i % step === 0).map((t) => {
    const at = middleAt(mesh, t), n = facing(t), from = at.map((q, k) => q + 0.02 * n[k]!);
    return { at, seen: WAYS.map((d) => { const up = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; return up < 0.3 || solid.blocks(from, at.map((q, k) => q + FAR * d[k]!)) ? 0 : up; }) };
  });
  if (points.filter((q) => q.seen.some(Boolean)).length < Math.max(1, OPEN * points.length)) return null;
  const all = WAYS.map((_, w) => points.reduce((sum, q) => sum + q.seen[w]!, 0)), way = all.indexOf(Math.max(...all));
  return { at: points.find((q) => q.seen[way])!.at, way: WAYS[way]! };
}
/** The same for a list of triangles, from its own middle. */
export function seenFromOutside(mesh: Local, solid: TriTree, list: readonly number[], area: ArrayLike<number>): Pick<Fault, 'at' | 'way'> | null {
  const centre: Vec3 = [0, 0, 0];
  let all = 0;
  for (const t of list) { const m = middleAt(mesh, t); all += area[t]!; for (let k = 0; k < 3; k++) centre[k]! += area[t]! * m[k]!; }
  return inView(mesh, solid, list, centre.map((v) => v / all) as Vec3);
}

/** Where a dark colour touches a white patch as large as the white of an eye, with what lies round it: `near`, up to so many mm; `rim`: the triangles right beside that. */
function roundEyes({ positions: p, indices: x }: TriMesh, kind: Uint8Array, lab: ArrayLike<number>, beside: Int32Array, mm: number): { near: Uint8Array; rim: number[] } {
  const n = kind.length, near = new Uint8Array(n), list: number[] = [], rim: number[] = [], off = new Float32Array(n).fill(Infinity), whole = new Uint8Array(n), done = new Uint8Array(n), middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const is = (t: number): number => (kind[t] === 255 ? -1 : kind[t]!), dark = (c: number): boolean => c >= 0 && lab[3 * c]! < DARK, white = (c: number): boolean => c >= 0 && lab[3 * c]! > 85 && Math.hypot(lab[3 * c + 1]!, lab[3 * c + 2]!) < 10;
  for (let t = 0; t < n; t++) if (!done[t] && white(is(t))) {
    const part = [t];
    let mm2 = 0;
    done[t] = 1;
    for (const u of part) { mm2 += triangleArea(p, x, u); for (let k = 0; k < 3; k++) { const o = beside[3 * u + k]!; if (o >= 0 && !done[o] && white(is(o))) { done[o] = 1; part.push(o); } } }
    if (mm2 >= WHITE_MM2) for (const u of part) whole[u] = 1;
  }
  for (let t = 0; t < n; t++) if (dark(is(t))) for (let k = 0; k < 3; k++) { const o = beside[3 * t + k]!; if (o >= 0 && whole[o]) { off[t] = 0; near[t] = 1; list.push(t); break; } }
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = beside[3 * t + k]!;
    if (o < 0) continue;
    const d = off[t]! + Math.hypot(middle(t, 0) - middle(o, 0), middle(t, 1) - middle(o, 1), middle(t, 2) - middle(o, 2));
    if (d > mm) rim.push(o); else if (d < off[o]!) { off[o] = d; near[o] = 1; list.push(o); }
  }
  return { near, rim: rim.filter((t) => !near[t]) };
}

/** The colour of the skin round the eyes, -1 without any. */
function rimColour(kind: Uint8Array, rim: readonly number[]): number {
  const by = new Map<number, number>();
  for (const t of rim) if (kind[t] !== 255) by.set(kind[t]!, (by.get(kind[t]!) ?? 0) + 1);
  return [...by].reduce((m, q) => (q[1] > m[1] ? q : m), [-1, 0])[0]!;
}

/**
 * The face of a figure, a 1 for each triangle: the eyes, the skin of one colour round them as far as it goes, and what lies in that, such as the lips. All 0
 * without eyes. The rest of that skin, such as the neck, goes with it.
 */
export function faceOf(mesh: Local, paint: HealPaint, eyeMm: number, inMm2: number): Uint8Array {
  const kind = Uint8Array.from(mesh.source, (s) => { const m = model(s); return m < 0 ? 255 : paint.kind(paint.rgb[3 * m]!, paint.rgb[3 * m + 1]!, paint.rgb[3 * m + 2]!); });
  return faceIn(mesh, kind, paint.colours.map((c) => c.rgb), neighboursOf(mesh.indices, mesh.positions.length / 3), eyeMm, inMm2);
}
/** The same with the filament colour of each triangle at hand, 255 for none. */
export function faceIn(mesh: TriMesh, kind: Uint8Array, colours: readonly ArrayLike<number>[], beside: Int32Array, eyeMm: number, inMm2: number): Uint8Array {
  const { positions: p, indices: x } = mesh, n = kind.length;
  const lab = labOf(Uint8Array.from(colours.flatMap((c) => Array.from(c, Math.round)))), { near, rim } = roundEyes(mesh, kind, lab, beside, eyeMm), skin = rimColour(kind, rim);
  if (skin < 0) return near;
  const face = near.slice(), list = rim.filter((t) => kind[t] === skin);
  for (const t of list) face[t] = 1;
  for (const t of list) for (let k = 0; k < 3; k++) { const o = beside[3 * t + k]!; if (o >= 0 && !face[o] && kind[o] === skin) { face[o] = 1; list.push(o); } }
  // What lies in it, and is no larger than a mouth.
  const seen = face.slice();
  for (let t = 0; t < n; t++) if (!seen[t]) {
    const part = [t];
    let mm2 = 0;
    seen[t] = 1;
    for (const u of part) { mm2 += triangleArea(p, x, u); for (let k = 0; k < 3; k++) { const o = beside[3 * u + k]!; if (o >= 0 && !seen[o]) { seen[o] = 1; part.push(o); } } }
    if (mm2 <= inMm2) for (const u of part) face[u] = 1;
  }
  return face;
}

/**
 * What Fix changes, which is what is shown: a place with the soft edge that the picture has beside it, or that would be left as a line, and the colour
 * it takes, that of a triangle right beside it. `of`: the filament colour it is to have, else that of most of its border. `may`: from one triangle on to the next.
 */
export function asFixed(mesh: Local, paint: HealPaint, near: Int32Array, list: readonly number[], { rimMm, tint, aside, ringMm }: FaultSizes['fix'], of?: number, may: (t: number, o: number) => boolean = () => true): Pick<Fault, 'triangles' | 'like' | 'to'> {
  const { positions: p, indices: x, source } = mesh, rgbOf = (t: number): Uint8Array => paint.rgb.subarray(3 * model(source[t]!), 3 * model(source[t]!) + 3), kindAt = (t: number): number => { const c = rgbOf(t); return source[t] === -1 ? -1 : paint.kind(c[0]!, c[1]!, c[2]!); };
  const go = (off: Map<number, number>, mm: number, takes: (t: number, o: number) => boolean): number[] => {
    const all = [...off.keys()];
    for (const t of all) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || off.has(o) || source[o] === -1) continue;
      const a = middleAt(mesh, t), b = middleAt(mesh, o), d = off.get(t)! + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (d <= mm && takes(t, o)) { off.set(o, d); all.push(o); }
    }
    return all;
  };
  const start = (l: readonly number[]): Map<number, number> => new Map(l.map((t) => [t, 0])), its = new Set(list.map(kindAt)), is = [0, 0, 0], border = new Map<number, number>();
  let mm2 = 0;
  for (const t of list) { const a = triangleArea(p, x, t); mm2 += a; rgbOf(t).forEach((v, k) => { is[k]! += a * v; }); }
  const beside = (l: readonly number[]): number[] => go(start(l), ringMm, () => true).slice(l.length);
  if (of === undefined) { for (const t of beside(list)) { const k = kindAt(t); if (!its.has(k)) border.set(k, (border.get(k) ?? 0) + triangleArea(p, x, t)); } of = [...border].reduce((m, q) => (q[1] > m[1] ? q : m), [kindAt(list[0]!), 0])[0]; }
  const to = paint.colours[of]!.rgb, way = is.map((v, k) => v / mm2 - to[k]!), l = way.reduce((q, v) => q + v * v, 0) || 1;
  // A third colour that goes on farther than a soft edge is wide is a thing of its own, such as a ribbon beside the place: nothing of it is taken.
  const round = new Set(go(start(list), rimMm, () => true)), own = new Map<number, boolean>(), alone = (t: number): boolean => {
    const k = kindAt(t), part = [t], seen = new Set(part);
    if (k === of || its.has(k)) return false;
    if (own.has(t)) return own.get(t)!;
    let away = false;
    for (const u of part) { if (!round.has(u)) { away = true; break; } for (let e = 0; e < 3; e++) { const o = near[3 * u + e]!; if (o >= 0 && !seen.has(o) && source[o] !== -1 && kindAt(o) === k) { seen.add(o); part.push(o); } } }
    for (const u of part) own.set(u, away);
    return away;
  };
  const triangles = go(start(list), rimMm, (t, o) => { const v = [...rgbOf(o)].map((c, k) => c - to[k]!), share = v.reduce((q, u, i) => q + u * way[i]!, 0) / l; return may(t, o) && share >= tint && Math.hypot(...v.map((u, i) => u - share * way[i]!)) <= aside && !alone(o); });
  // The shade that skin of this colour mostly has here.
  const ring = beside(triangles).filter((t) => kindAt(t) === of), mean = [0, 0, 0];
  let all = 0, like = paint.colours[of]!.triangle, off = Infinity;
  for (const t of ring) { const a = triangleArea(p, x, t); all += a; rgbOf(t).forEach((v, k) => { mean[k]! += a * v; }); }
  for (const t of ring) { const d = Math.hypot(...[...rgbOf(t)].map((v, k) => v - mean[k]! / all)); if (d < off) { off = d; like = model(source[t]!); } }
  return { triangles, like, to: Array.from(paint.rgb.subarray(3 * like, 3 * like + 3)) as unknown as Vec3 };
}
/** The mark that puts a place right, so that it is kept and undone like a click: just the triangles that are shown. */
export const faultMark = (mesh: Local, { like, triangles }: Pick<Fault, 'like' | 'triangles'>): HealMark => onlyMark(mesh, triangles, like);

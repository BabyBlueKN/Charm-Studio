/**
 * Every colour its own part (owner, 2026-12-27): the plan by shape and colour (`shapePlan.ts`) with each area of one colour as a piece, so that a
 * part prints in one filament. Same list, names, order and more or fewer parts. What cannot print by itself, by its real size in mm, stays on the
 * part beside it, and `mixedOf` says where and why. Plain functions, without the worker around them.
 */
import { labOf, TriTree, type ManyColourSizes, type TriMesh } from '@charm-studio/mesh';
import { colourWord } from './figure';
import { hidden, joined, measure, partsOf, rootsAt, type Piece, type ShapeFigure } from './shapePlan';

export interface EveryColourSizes {
  /** Two lines of the nozzle side by side, mm: what has less than `coreShare` of its skin further than half of that from its edge is too thin. */
  thinMm: number;
  coreShare: number;
  /** What is nowhere longer than this, mm, or has less skin, mm2, is too small to hold. */
  holdMm: number;
  holdMm2: number;
  /** Small ones are looked at for lying behind something else (`ShapePlanSizes.hidden`), up to this skin, mm2. */
  hiddenMm2: number;
  /**
   * Light and shade of the colour it lies in: a hue as near as this, degrees, or both with less colour than `grey` and no more than `light` (Lab) apart, so not black on white; anywhere in hair, else only what is
   * darker and on average no wider than this, mm, as in a fold.
   */
  shade: { deg: number; grey: number; light: number; wideMm: number };
  /** Smaller than this, mm2, it is a speck and takes the colour around it, as in the saved project. */
  speckMm2: number;
  /** An area with this much of its edge against its own colour on another part goes with that. */
  goesOn: number;
  /** What an area of another colour is worth at least, 0 to 1, and with how much skin fully, mm2. */
  worth: readonly [number, number];
}
/** Why an area of another colour stays on a part: too thin or too small to print by itself, seen from nowhere, painted on bare skin, light or shade of the same colour, part of an eye, or fewer parts were asked for. */
export type MixedWhy = 'thin' | 'small' | 'hidden' | 'skin' | 'shade' | 'eye' | 'fewer';
/** An area of another colour that stays on a part. `sizeMm`: how wide it is about when it is too thin, else how long. `pieces`: to take it off all the same. */
export interface Mixed { why: MixedWhy; colour: number; mm2: number; sizeMm: number; pieces: number[] }

const colourOf = (q: Piece): number => [...q.by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;

/** How far each triangle is from the edge of its area, up to `far` mm. */
function fromEdge({ positions: p, indices: x }: TriMesh, near: Int32Array, of: Int32Array, far: number): Float32Array {
  const n = of.length, d = new Float32Array(n).fill(far), mid = new Float32Array(3 * n), list: number[] = [], waits = new Uint8Array(n);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) mid[3 * t + k] = (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o >= 0 && of[o] === of[t]) continue;
    // To the line itself, not to a corner of it: narrow triangles would seem far.
    const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, e = [0, 1, 2].map((i) => p[b + i]! - p[a + i]!), l = Math.hypot(...e) || 1, v = [0, 1, 2].map((i) => mid[3 * t + i]! - p[a + i]!), s = Math.max(0, Math.min(1, (v[0]! * e[0]! + v[1]! * e[1]! + v[2]! * e[2]!) / (l * l))), h = Math.hypot(...v.map((q, i) => q - s * e[i]!));
    if (h < d[t]!) { d[t] = h; if (!waits[t]) { waits[t] = 1; list.push(t); } }
  }
  for (let i = 0; i < list.length; i++) {
    const t = list[i]!;
    waits[t] = 0;
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || of[o] !== of[t]) continue;
      const v = d[t]! + Math.hypot(mid[3 * o]! - mid[3 * t]!, mid[3 * o + 1]! - mid[3 * t + 1]!, mid[3 * o + 2]! - mid[3 * t + 2]!);
      if (v < d[o]! - 1e-5) { d[o] = v; if (!waits[o]) { waits[o] = 1; list.push(o); } }
    }
  }
  return d;
}

/** The figure with every area of one colour a piece of its own. `whole`: pieces that keep their colours, the eyes. */
export function everyColour(mesh: TriMesh, near: Int32Array, f: ShapeFigure, colours: readonly (readonly [number, number, number])[], sizes: EveryColourSizes, usual: { natural: number; hidden: { farMm: number; share: number } }, many: Pick<ManyColourSizes, 'smallShare' | 'onShare'>): ShapeFigure {
  const { natural } = usual;
  const n = f.of.length, eye = (i: number): boolean => / eye$/.test(f.pieces[i]!.name), paint = f.paint.slice(), of = new Int32Array(n).fill(-1), from: number[] = [], { positions: p, indices: x } = mesh;
  const area = Float32Array.from({ length: n }, (_, t) => { const [a, b, c] = [0, 1, 2].map((k) => 3 * x[3 * t + k]!) as [number, number, number], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!); return Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; });
  /** The connected areas of one colour in one piece; an eye is one whatever its colours. */
  const areas = (): { ts: number[]; mm2: number; piece: number }[] => {
    const met = new Uint8Array(n), out: { ts: number[]; mm2: number; piece: number }[] = [];
    for (let s = 0; s < n; s++) {
      if (met[s] || f.of[s]! < 0) continue;
      const piece = f.of[s]!, any = eye(piece), ts = [s];
      let mm2 = 0;
      met[s] = 1;
      for (let i = 0; i < ts.length; i++) { mm2 += area[ts[i]!]!; for (let k = 0; k < 3; k++) { const o = near[3 * ts[i]! + k]!; if (o >= 0 && !met[o] && f.of[o] === piece && (any || paint[o] === paint[s])) { met[o] = 1; ts.push(o); } } }
      out.push({ ts, mm2, piece });
    }
    return out;
  };
  // Specks take the colour they have most of their edge with in their piece, the smallest first; what has no colour does too, whatever its size.
  for (let round = 0, more = true; more && round < 8; round++) {
    more = false;
    for (const q of areas().sort((a, b) => a.mm2 - b.mm2)) {
      if (eye(q.piece) || (q.mm2 >= sizes.speckMm2 && paint[q.ts[0]!] !== 255)) continue;
      const by = new Map<number, number>(), own = paint[q.ts[0]!]!;
      for (const t of q.ts) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && f.of[o] === q.piece && paint[o] !== own && paint[o] !== 255) { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; by.set(paint[o]!, (by.get(paint[o]!) ?? 0) + Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!)); } }
      const to = [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (to !== undefined) { for (const t of q.ts) paint[t] = to; more = true; }
    }
  }
  // The largest area of a piece keeps its place and its name.
  const all = areas().sort((a, b) => b.mm2 - a.mm2), had = new Set<number>();
  let next = f.pieces.length;
  for (const q of all) {
    // Bits of a piece that hang on it nowhere and are no size of their own stay in it.
    const id = had.has(q.piece) ? (q.mm2 < sizes.speckMm2 || eye(q.piece) ? q.piece : next++) : q.piece;
    if (id >= f.pieces.length) from[id] = q.piece;
    had.add(q.piece);
    for (const t of q.ts) of[t] = id;
  }
  const pieces = measure(mesh, near, of, paint, next, f.front), far = 2 * sizes.thinMm, edge = fromEdge(mesh, near, of, far), core = new Float64Array(next), mean = new Float64Array(next);
  for (let t = 0; t < n; t++) if (of[t]! >= 0) { core[of[t]!]! += edge[t]! > sizes.thinMm / 2 ? area[t]! : 0; mean[of[t]!]! += edge[t]! * area[t]!; }
  const lo = new Float32Array(3 * next).fill(Infinity), hi = new Float32Array(3 * next).fill(-Infinity);
  for (let i = 0; i < 3 * n; i++) { const q = of[(i / 3) | 0]!; if (q >= 0) for (let k = 0; k < 3; k++) { const v = p[3 * x[i]! + k]!; if (v < lo[3 * q + k]!) lo[3 * q + k] = v; if (v > hi[3 * q + k]!) hi[3 * q + k] = v; } }
  const longOf = (i: number): number => Math.max(hi[3 * i]! - lo[3 * i]!, hi[3 * i + 1]! - lo[3 * i + 1]!, hi[3 * i + 2]! - lo[3 * i + 2]!), [first, full] = sizes.worth;
  // The names of the usual plan stay, and an area has the name of what it lies on with its colour.
  const names = new Map<number, string>(), given = new Map<string, number>();
  for (const q of partsOf(mesh, f, rootsAt(f, f.natural), colours, many)) for (const i of q.pieces) names.set(i, q.name);
  const lab = labOf(Uint8Array.from(colours.flat())), skin = colourOf(f.pieces.find((q) => q.name === 'Face') ?? f.pieces[0]!), hasFace = f.pieces.some((q) => q.name === 'Face');
  /** Whether colour `a` is light or shade of colour `b`, and whether it is the darker one. */
  const shadeOf = (a: number, b: number): { same: boolean; darker: boolean } => {
    if (a < 0 || b < 0) return { same: false, darker: false };
    const [la, aa, ba] = [lab[3 * a]!, lab[3 * a + 1]!, lab[3 * a + 2]!], [lb, ab, bb] = [lab[3 * b]!, lab[3 * b + 1]!, lab[3 * b + 2]!], ca = Math.hypot(aa, ba), cb = Math.hypot(ab, bb), turn = Math.abs(((Math.atan2(ba, aa) - Math.atan2(bb, ab)) * 180) / Math.PI);
    return { same: ca < sizes.shade.grey && cb < sizes.shade.grey ? Math.abs(la - lb) <= sizes.shade.light : Math.min(ca, cb) >= sizes.shade.grey && Math.min(turn, 360 - turn) <= sizes.shade.deg, darker: la < lb };
  };
  let tree: TriTree | null = null;
  pieces.forEach((q, i) => {
    const old = f.pieces[i];
    if (old) Object.assign(q, { name: old.name, openings: old.openings, small: old.small, worth: old.worth, from: old.from });
    else Object.assign(q, { from: from[i]!, area: true, small: q.mm2 < 0.008 * f.mm2 });
  });
  pieces.forEach((q, i) => {
    if (i >= f.pieces.length && q.mm2) {
      const host = names.get(q.from) || 'Body', word = colourWord(colours[colourOf(q)] ?? [200, 200, 200]).toLowerCase(), name = `${host}, ${word}`, k = (given.get(name) ?? 0) + 1;
      given.set(name, k);
      q.name = k > 1 ? `${name} ${k}` : name;
    } else if (i && !q.name && /^[^,]+$/.test(names.get(i) ?? '') && q.worth >= natural) q.name = names.get(i)!;
  });
  pieces.forEach((q, i) => {
    if (!i || !q.mm2 || eye(Math.min(i, f.pieces.length - 1)) && i < f.pieces.length) return;
    const wide = Math.min(far, (4 * mean[i]!) / q.mm2), long = longOf(i), old = i < f.pieces.length, on = q.from >= 0 ? q.from : [...q.beside].sort((a, b) => b[1] - a[1])[0]?.[0];
    // Of the colour of what it lies on, it is no part for its colour.
    if (on === undefined || (old && colourOf(pieces[on]!) === colourOf(q))) return;
    // One the plan by shape takes off anyway stays a part.
    if (old && q.worth >= natural) return;
    const host = pieces[on]!, own = colourOf(q), { same, darker } = shadeOf(own, colourOf(host)), bare = hasFace && f.pieces[on]?.name === 'Face';
    // An area that goes on in its own colour on the part beside it is one with that.
    const all = [...q.beside.values()].reduce((a, b) => a + b, 0);
    if (!old && [...q.beside].some(([o, l]) => o !== q.from && colourOf(pieces[o]!) === own && l > sizes.goesOn * all)) return void Object.assign(q, { from: -1, worth: 0.015, stays: { why: same ? 'shade' : 'small', sizeMm: same ? wide : long } });
    if (same && !bare && (/^Hair/.test(names.get(on) ?? '') || (darker && wide < sizes.shade.wideMm))) q.stays = { why: 'shade', sizeMm: wide };
    else if (core[i]! < sizes.coreShare * q.mm2) q.stays = { why: 'thin', sizeMm: wide };
    else if (long < sizes.holdMm || q.mm2 < sizes.holdMm2) q.stays = { why: 'small', sizeMm: long };
    else if (bare && !old && colourOf(host) === skin) q.stays = { why: 'skin', sizeMm: long };
    else if (q.unseen || (q.mm2 < sizes.hiddenMm2 && hidden(mesh, (tree ??= new TriTree(p, x)), of, i, usual.hidden.farMm * f.mm) > usual.hidden.share)) q.stays = { why: 'hidden', sizeMm: long };
    q.worth = q.stays ? 0.01 : Math.max(q.worth, first + (1 - first) * Math.min(1, q.mm2 / full));
  });
  const joins = joined(pieces, (i, sides) => {
    // Back into what it was cut from when that has its colour; else to the neighbour of its own colour it goes on into, if it has one.
    const own = colourOf(pieces[i]!), home = pieces[i]!.from, all = [...sides.values()].reduce((a, b) => a + b, 0);
    if (home >= 0 && sides.has(home) && colourOf(pieces[home]!) === own) return home;
    const same = [...sides].filter(([o, l]) => colourOf(pieces[o]!) === own && l > sizes.goesOn * all).sort((a, b) => b[1] - a[1])[0];
    return same?.[0];
  }), live = pieces.filter((q) => q.mm2 > 0).length;
  return { ...f, of, pieces, joins, paint, most: live, natural: Math.max(2, pieces.filter((q, i) => q.mm2 > 0 && (!i || q.worth >= natural)).length), every: true };
}

/** The areas of another colour on one part, the largest first: what still needs more than one filament. `has`: how much of each piece is in it, mm2. */
export function mixedOf(f: ShapeFigure, has: ReadonlyMap<number, number>, speckMm2: number): Mixed[] {
  const by = new Map<number, number>(), out = new Map<string, Mixed>(), isEye = (i: number): boolean => / eye$/.test(f.pieces[i]!.name), its = [...has].filter(([i]) => f.pieces[i]!.mm2 > 0);
  for (const [i, mm2] of its) by.set(colourOf(f.pieces[i]!), (by.get(colourOf(f.pieces[i]!)) ?? 0) + mm2);
  const main = [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
  const add = (why: MixedWhy, colour: number, mm2: number, sizeMm: number, piece?: number): void => {
    if (colour === main || mm2 < speckMm2) return;
    const key = `${why} ${colour}`, m = out.get(key) ?? { why, colour, mm2: 0, sizeMm: 0, pieces: [] };
    out.set(key, { ...m, mm2: m.mm2 + mm2, sizeMm: Math.max(m.sizeMm, sizeMm), pieces: piece === undefined ? m.pieces : [...m.pieces, piece] });
  };
  for (const [i, mm2] of its) {
    const q = f.pieces[i]!;
    // An eye has its colours however much of it is there.
    if (isEye(i)) for (const [k, a] of q.by) add('eye', k, (a * mm2) / q.mm2, 0);
    else add(q.stays?.why ?? 'fewer', colourOf(q), mm2, q.stays?.sizeMm ?? 0, i);
  }
  return [...out.values()].sort((a, b) => b.mm2 - a.mm2);
}

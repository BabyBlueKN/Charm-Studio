/**
 * The parts of a figure of several large colours by shape and colour together (owner, 2026-12-27), in an order that is kept: any number of them,
 * from a few to many, is read off it at once. `colourParts` says what has a colour of its own, `faceParts` what is painted on the face, `shapeSplit`
 * where the shape folds between two things of one colour. What a piece is (hair, an eye, a skirt) says how much its folds count. Plain functions,
 * without the worker around them.
 */
import { splitterDefaults } from '@charm-studio/defaults';
import { type WholeFigure, faceParts, goesOn, type GoesOnSizes, grooveDepths, settleSeams, shapeSplit, strayBits, TriTree, twoTones, type ColourPart, type FaceSizes, type ManyColourSizes, type ShapeSizes, triangleArea, type TriMesh, type Vec3, type UndersideSizes } from '@charm-studio/mesh';
import { nameParts, type PartFacts } from './figure';

const NONE = new Uint8Array();

export interface ShapePlanSizes {
  /** How much a fold counts in hair, in a layer of a skirt or a band, and in something small, a flower. In an eye never. */
  weigh: { hair: number; layer: number; small: number };
  /** A thing is a part by itself from this on, 0 to 1. */
  natural: number;
  /** What lies so far before the middle of the body is held in the hands, mm. */
  heldMm: number;
  /** Something of one colour counts from the first on, and fully with so much skin, mm2. */
  worth: readonly [number, number];
  /** What lies flat on one thing, with this much of its border against it and closing round itself less than that, is painted on it: a drop on a sleeve. But not a `gem`: as round as the first, 1 for a circle, and with as much of a groove round it as the second. */
  painted: { border: number; closes: number; strip: number; gem: readonly [number, number] };
  /** What touches only something not more than so many times as large belongs to it: a leaf to its apple. */
  onSmall: number;
  /** Thin bits of a part that reach over another one: up to this half width, mm, and this skin, mm2, with this much of their border there. */
  stray: { halfMm: number; mostMm2: number; border: number };
  /** What goes on over another part without a fold between them, the back stripes of a sleeve, the lining of a ribbon, belongs to that part. Never skin, hair or what a face has. */
  goesOn: GoesOnSizes;
  /** Two tones of one colour that meet in a groove are two things: each with this share of the part and of the figure, and this much of the line in the groove. */
  tones: { share: number; ofAll: number; fold: number };
  /** So many small things of one colour on the same part, none so many times as large as another, are its trim, and worth this. */
  row: { least: number; times: number; worth: number };
  /** Bits of an eye smaller than this that hang on it nowhere are no lashes. */
  speckMm2: number;
  /** A small thing with this much of its skin right behind something else, within so many mm, is not seen: it stays on what it lies on. */
  hidden: { farMm: number; share: number };
  /** Hair on both sides of a band is two parts where the line between them is up to this share of what each has along the band (`bandBetween`). */
  bandBetween: { share: number; /** At least so much of the edge of the band lies on hair: a collar under a braid is none. */ onHair: number };
  /** A small piece is a stain between two others where no color has this share of it, `most`, and all of them together lie up to `off` (0 to 255) beside the
   * line between the colors of the two, at least `between` of the way from each (`stainOf`). */
  stain: { most: number; off: number; between: number };
  /** No seam in bare skin (owner, 2026-12-27): a patch of skin at the end of a sleeve, from `leastMm2` on, goes to the arm it lies beside when it is up to
   * `share` of its part and this much of its border, `border`, is skin that goes on there. What the line between two hands that touch is worth, `hands`: less than `natural`. */
  skin: { leastMm2: number; share: number; border: number; hands: number; /** A piece cut off the face within its skin, up to this share of the size of the face, is worth no more than that either. */ neck: number; /** Two pieces of skin hang together by a thread where the square of the line between them is up to this share of the smaller one (`byThread`). */ thread: number };
  /** When the list says that a part takes the underside along (`undersideWith`). */
  under: UndersideSizes;
  /** The line round a mouth may move so far, mm. */
  mouthMm: number;
  /** A mouth smaller than the least part is a part all the same when it stands open: at least so high on average over its width, mm. A closed smile is lower and stays on the face.
   * Its rim, which the usual line would leave on the face, comes along: the line starts `rimMm` outside it and may move by `lineMm`. */
  smallMouth: { openMm: number; rimMm: number; lineMm: number };
  /** When one part is split further by hand, a line this sure is enough, 0 to 1, and each side needs only so much skin, mm2. */
  further: number;
  furtherMm2: number;
  face: FaceSizes;
  shape: ShapeSizes;
}
/** One step to fewer parts: `from` goes into `to`. */
interface Join { from: number; to: number }
export interface Piece extends PartFacts {
  mm2: number; by: Map<number, number>; beside: Map<number, number>; name: string; openings: number; small: boolean; worth: number; from: number;
  /** It lies behind something else. */
  unseen?: true;
  /** With every colour its own part: why it stays on another one all the same, and how wide or long it is, mm. */
  stays?: { why: 'thin' | 'small' | 'hidden' | 'skin' | 'shade'; sizeMm: number };
  /** And that it is a piece only for its colour. */
  area?: true;
}
export interface ShapeFigure {
  /** The smallest pieces: the one of each triangle, -1 for none. */
  of: Int32Array;
  pieces: Piece[];
  joins: Join[];
  /** The piece that is the body in every plan: it holds the others. */
  body: number;
  /** How many parts there are at most, and how many a person would name. */
  most: number;
  natural: number;
  front: Vec3;
  /** Skin of the whole figure, mm2, and mm of it for each mm of a figure 150 mm tall. */
  mm2: number;
  mm: number;
  paint: Uint8Array;
  /** The figure this is one part of, for its names. */
  cut?: WholeFigure | null;
  /** Every colour its own part (`everyColour.ts`). */
  every?: true;
}
/** A part of the plan: the pieces it is made of. */
/** `on`: the pieces of what lies on it and comes off before it, as an eye on a face: not taken off, they stay on it. */
export interface ShapePart { pieces: number[]; on: number[]; name: string; mm2: number; small: boolean; colour: number }

export const LEAST_PARTS = 2;
const closes = (q: Piece): number => 1 - Math.hypot(...q.n) / 2 / (q.mm2 || 1);
const longest = (q: Pick<Piece, 'beside'>): [number, number] => [...q.beside].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0];
const round = (q: Piece): number => [...q.beside.values()].reduce((a, b) => a + b, 0);

/** The skin, the colours, the place and the neighbours of each piece. */
export function measure({ positions: p, indices: x }: TriMesh, near: Int32Array, of: Int32Array, paint: Uint8Array, count: number, F: Vec3): Piece[] {
  const out = Array.from({ length: count }, (): Piece => ({ mm2: 0, by: new Map(), beside: new Map(), mid: [0, 0, 0], n: [0, 0, 0], top: -Infinity, low: Infinity, left: -Infinity, right: Infinity, name: '', openings: 0, small: false, worth: 0, from: -1 }));
  for (let t = 0; t < of.length; t++) {
    const q = out[of[t]!];
    if (!q) continue;
    const at = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!] as const, [a, b, c] = at, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, area = Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
    q.mm2 += area;
    q.n[0] += nx; q.n[1] += ny; q.n[2] += nz;
    if (paint[t] !== 255) q.by.set(paint[t]!, (q.by.get(paint[t]!) ?? 0) + area);
    for (let k = 0; k < 3; k++) {
      const v = at[k]!, z = p[v + 2]!, side = F[0] * p[v + 1]! - F[1] * p[v]!;
      q.mid[k]! += (area * (p[a + k]! + p[b + k]! + p[c + k]!)) / 3;
      if (z > q.top) q.top = z;
      if (z < q.low) q.low = z;
      if (side > q.left) q.left = side;
      if (side < q.right) q.right = side;
      const o = near[3 * t + k]!, j = o < 0 ? -1 : of[o]!;
      if (j < 0 || j === of[t]) continue;
      const w = at[(k + 1) % 3]!;
      q.beside.set(j, (q.beside.get(j) ?? 0) + Math.hypot(p[v]! - p[w]!, p[v + 1]! - p[w + 1]!, z - p[w + 2]!));
    }
  }
  for (const q of out) if (q.mm2) q.mid = q.mid.map((v) => v / q.mm2) as Vec3;
  return out;
}

/** Patches of skin on a part of another colour go to the part of skin beside them, where the skin goes on: so the seam runs where the colours meet. `keep`: parts that stay as they are. */
export function skinHome({ positions: p, indices: x }: TriMesh, near: Int32Array, of: Int32Array, paint: Uint8Array, skin: number, main: readonly number[], keep: readonly number[], { leastMm2, share, border }: ShapePlanSizes['skin'], mm: number): void {
  const n = of.length, met = new Uint8Array(n), mm2 = new Map<number, number>(), area = (t: number): number => triangleArea(p, x, t);
  for (let t = 0; t < n; t++) if (of[t]! >= 0) mm2.set(of[t]!, (mm2.get(of[t]!) ?? 0) + area(t));
  const moves: { list: number[]; to: number }[] = [];
  for (let s = 0; s < n; s++) {
    const from = of[s]!;
    if (met[s] || from < 0 || paint[s] !== skin || main[from] === skin || keep.includes(from)) continue;
    const list = [s], beside = new Map<number, number>();
    let all = 0, its = 0;
    met[s] = 1;
    for (let i = 0; i < list.length; i++) {
      const t = list[i]!;
      its += area(t);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o >= 0 && of[o] === from && paint[o] === skin) { if (!met[o]) { met[o] = 1; list.push(o); } continue; }
        const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!, l = Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
        all += l;
        if (o >= 0 && paint[o] === skin && of[o]! >= 0 && of[o] !== from && main[of[o]!] === skin) beside.set(of[o]!, (beside.get(of[o]!) ?? 0) + l);
      }
    }
    const [to, l] = [...beside].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0];
    if (to >= 0 && l >= border * all && its >= leastMm2 * mm * mm && its <= share * mm2.get(from)!) moves.push({ list, to });
  }
  for (const { list, to } of moves) for (const t of list) of[t] = to;
}

/** How much of a piece has something else right before it, 0 to 1: rays straight out from some of its triangles. */
export function hidden({ positions: p, indices: x }: TriMesh, tree: TriTree, of: Int32Array, piece: number, far: number): number {
  const ts: number[] = [];
  of.forEach((v, t) => { if (v === piece) ts.push(t); });
  const step = Math.max(1, Math.floor(ts.length / 200));
  let all = 0, shut = 0;
  for (let i = 0; i < ts.length; i += step) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * x[3 * ts[i]! + k]!) as [number, number, number], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as Vec3, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as Vec3, n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    if (!l) continue;
    const way = n.map((q) => q / l), from = [0, 1, 2].map((k) => (p[a + k]! + p[b + k]! + p[c + k]!) / 3 + 0.001 * far * way[k]!);
    let hit = false;
    tree.ray(from, way, (_, s) => { if (s > 0) hit = true; }, far);
    all += l;
    if (hit) shut += l;
  }
  return all ? shut / all : 0;
}

/** Gives a part (`its` triangles) what lies beside it of the part `onto`, up to `far` along the skin. */
function widen({ positions: p, indices: x }: TriMesh, near: Int32Array, of: Int32Array, its: readonly number[], onto: number, far: number): void {
  const list = its.filter((t) => [0, 1, 2].some((k) => of[near[3 * t + k]!] === onto)), id = of[its[0]!]!, way = new Map(list.map((t) => [t, 0])), mid = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || of[o] !== onto || way.has(o)) continue;
    const a = mid(t), b = mid(o), d = way.get(t)! + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (d <= far) { way.set(o, d); list.push(o); }
  }
  for (const t of list) of[t] = id;
}

/** `fine`: what `figureParts` found, `front`: the way the figure faces, `figure`: the figure this is one part of. */
export function shapeFigure(mesh: TriMesh, near: Int32Array, fine: { parts: readonly ColourPart[]; paint: Uint8Array }, colours: readonly (readonly [number, number, number])[], own: (t: number) => readonly [number, number, number] | null, front: Vec3, sizes: ShapePlanSizes, many: ManyColourSizes, figure: WholeFigure | null = null): ShapeFigure {
  const { positions: p } = mesh, { paint } = fine, n = near.length / 3, of = new Int32Array(n).fill(-1), names = nameParts(mesh, fine.parts, colours, { front, cut: figure }), left: Vec3 = [-front[1], front[0], 0];
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); }
  const mm = Math.max(1e-6, (hi - lo) / 150), groove = grooveDepths(mesh, near, many.groove, mm), eyes = [names.indexOf('Left eye'), names.indexOf('Right eye')], face = names.findIndex((v) => /^Face/.test(v));
  fine.parts.forEach((q, i) => q.triangles.forEach((v, t) => { if (v) of[t] = i; }));
  strayBits(mesh, near, of, { ...sizes.stray, whole: eyes, mm });
  const into = (from: number, to: number): void => { for (let t = 0; t < n; t++) if (of[t] === from) of[t] = to; };
  // What is painted flat on something, and what sits on something hardly larger, is no thing of its own.
  // But a gem in its setting is one, as flat as it is: it is round, and a groove goes all round it. It is put back once the shapes are told apart, so
  // that so small a thing changes nothing in how the rest is divided.
  const sunk = new Float64Array(names.length), sides = new Float64Array(names.length), gems = new Map<number, number[]>();
  for (let t = 0; t < n; t++) if (of[t]! >= 0) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && of[o] !== of[t]) { sunk[of[t]!]! += Math.max(groove[3 * t]!, groove[3 * t + 1]!, groove[3 * t + 2]!); sides[of[t]!]!++; } }
  for (let i = 0, now = measure(mesh, near, of, paint, names.length, front); i < names.length; i++) {
    const q = now[i]!, [on, l] = longest(q), all = round(q);
    if (fine.parts[i]!.kind !== 'small' || eyes.includes(i) || on < 0 || !q.mm2 || on === face) continue;
    const flat = closes(q) < sizes.painted.closes, compact = (4 * Math.PI * q.mm2) / all ** 2, strip = compact < sizes.painted.strip;
    if (flat && q.mm2 >= many.leastMm2 * mm * mm && compact >= sizes.painted.gem[0] && sunk[i]! >= sizes.painted.gem[1] * sides[i]!) { const its: number[] = []; for (let t = 0; t < n; t++) if (of[t] === i) its.push(t); gems.set(i, its); }
    if ((flat && (strip || l > sizes.painted.border * all)) || (l > sizes.painted.border * all && !/^Hair/.test(names[on]!) && now[on]!.mm2 < sizes.onSmall * q.mm2)) { into(i, on); now = measure(mesh, near, of, paint, names.length, front); }
  }
  goesOn(mesh, near, groove, of, paint, new Set(names.flatMap((v, i) => (eyes.includes(i) || /^Face|^Hair( \d+)?$|^Mouth$|arms?$/i.test(v) ? [i] : []))), sizes.goesOn, sizes.shape.seamFold, mm);
  const extra: { name: string; id: number }[] = [];
  // A small open mouth with its rim. Like a gem it is laid in once the shapes are told apart.
  let openMouth: { id: number; wide: Int32Array } | null = null as { id: number; wide: Int32Array } | null;
  // Eyes without a color of their own are not known here: a mouth still is, by where it lies on the face.
  const seen = eyes.every((i) => i >= 0) ? eyes : [];
  if (face >= 0) {
    const listOf = (i: number): number[] => { const l: number[] = []; for (let t = 0; t < n; t++) if (of[t] === i) l.push(t); return l; }, is = Uint8Array.from(of, (v) => (v === face ? 1 : 0)), found = faceParts(mesh, near, is, seen.map(listOf), own, left, sizes.face, mm);
    found.lashes.forEach((ts, k) => { for (const t of ts) of[t] = eyes[k]!; });
    // A speck beside an eye that hangs on it nowhere stays on the face.
    const met = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (met[s] || !eyes.includes(of[s]!)) continue;
      const bit = [s]; let mm2 = 0;
      met[s] = 1;
      for (let i = 0; i < bit.length; i++) { mm2 += triangleArea(p, mesh.indices, bit[i]!); for (let k = 0; k < 3; k++) { const o = near[3 * bit[i]! + k]!; if (o >= 0 && !met[o] && of[o] === of[s]) { met[o] = 1; bit.push(o); } } }
      if (mm2 < sizes.speckMm2 * mm * mm) for (const t of bit) of[t] = face;
    }
    if (found.mouth.length) {
      // A part that lies there already is the mouth, and takes in its rim.
      const by = new Map<number, number>();
      for (const t of found.mouth) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!, j = o < 0 ? -1 : of[o]!; if (j >= 0 && j !== face && !eyes.includes(j)) by.set(j, (by.get(j) ?? 0) + 1); }
      const had = [...by].filter(([j]) => fine.parts[j]!.kind === 'small').sort((a, b) => b[1] - a[1])[0]?.[0], id = had ?? names.length + extra.length;
      for (const t of found.mouth) of[t] = id;
      if (had === undefined) extra.push({ name: 'Mouth', id }); else names[had] = 'Mouth';
      const its: number[] = []; let mm2 = 0, from = Infinity, to = -Infinity;
      for (let t = 0; t < n; t++) if (of[t] === id) { its.push(t); mm2 += triangleArea(p, mesh.indices, t); for (let k = 0; k < 3; k++) { const v = 3 * mesh.indices[3 * t + k]!, x = p[v]! * left[0] + p[v + 1]! * left[1]; from = Math.min(from, x); to = Math.max(to, x); } }
      const group = Int32Array.from(of, (v) => (v === face || v === id ? 0 : -1)), line = (seamMm: number, on: Int32Array): void => settleSeams(mesh, near, groove, group, on, { seamMm, seamFold: sizes.shape.seamFold }, mm);
      if (mm2 < many.leastMm2 * mm * mm && mm2 >= sizes.smallMouth.openMm * mm * (to - from)) {
        const wide = of.slice();
        widen(mesh, near, wide, its, face, sizes.smallMouth.rimMm * mm);
        line(sizes.smallMouth.lineMm, wide);
        openMouth = { id, wide };
      }
      line(sizes.mouthMm, of);
    }
    found.brows.forEach((ts, k) => { if (!ts.length) return; const id = names.length + extra.length; for (const t of ts) of[t] = id; extra.push({ name: `${k ? 'Right' : 'Left'} eyebrow`, id }); });
  }
  const whole = fine.parts.reduce((s, q) => s + q.areaMm2, 0);
  // Colours that are one in light and shade, as the file has them.
  const tone = Int32Array.from({ length: n }, (_, t) => { const c = own(t); if (!c) return -1; let best = -1, d = Infinity; colours.forEach((q, i) => { const v = (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2 + (c[2] - q[2]) ** 2; if (v < d) [best, d] = [i, v]; }); return best; });
  const toneOf = new Map<number, number>();
  fine.parts.forEach((q, i) => { if (q.kind !== 'small' && i !== face && !/^Hair/.test(names[i]!) && twoTones(mesh, near, groove, of, i, tone, names.length + extra.length, { share: sizes.tones.share, fold: sizes.tones.fold, leastMm2: sizes.tones.ofAll * whole }, sizes.shape, mm)) { toneOf.set(names.length + extra.length, i); extra.push({ name: '', id: names.length + extra.length }); } });
  if (face >= 0) {
    const most = (q: Piece): number => longest({ beside: q.by })[0], now = measure(mesh, near, of, paint, names.length + extra.length, front), skin = most(now[face]!);
    if (skin >= 0) skinHome(mesh, near, of, paint, skin, now.map(most), [...eyes, ...names.flatMap((v, i) => (v === 'Mouth' ? [i] : [])), ...extra.filter((e) => e.name).map((e) => e.id)], sizes.skin, mm);
  }
  const base = [...names, ...extra.map((e) => e.name)], small = (i: number): boolean => (i >= names.length ? !!base[i] : fine.parts[i]!.kind === 'small');
  // What is held far before the body, a flower or an apple, is one thing.
  const lying = measure(mesh, near, of, paint, names.length, front).map((q) => q.mid[0] * front[0] + q.mid[1] * front[1]), held = (i: number): boolean => i > 0 && !/arms?$|gloves?$/i.test(base[i]!) && lying[i]! - lying[0]! > sizes.heldMm * mm;
  const weigh = base.map((v, i) => (/ eye$| eyebrow$|^Mouth$/.test(v) ? 0 : /^Hair( \d+)?$/.test(v) ? sizes.weigh.hair : /skirt|band/i.test(v) ? sizes.weigh.layer : small(i) || held(i) ? sizes.weigh.small : 1));
  const split = shapeSplit(mesh, near, groove, of, weigh, sizes.shape, { left, centre: [0, 1, 2].map((k) => { let a = 0; for (let i = k; i < p.length; i += 3) a += p[i]!; return a / (p.length / 3); }) as Vec3 });
  standsOnFeet(mesh, split, base.length, lo + many.bodyEnds * (hi - lo));
  gems.forEach((ts, i) => { for (const t of ts) split.of[t] = i; });
  if (openMouth) for (let t = 0; t < n; t++) if (openMouth.wide[t] === openMouth.id) split.of[t] = openMouth.id; else if (split.of[t] === openMouth.id) split.of[t] = face;
  const pieces = measure(mesh, near, split.of, paint, base.length + split.cuts.length, front), all = pieces.reduce((s, q) => s + q.mm2, 0), [first, full] = sizes.worth;
  const eyeLow = eyes.every((i) => i >= 0) ? Math.min(...eyes.map((i) => 1.5 * pieces[i]!.low - 0.5 * pieces[i]!.top)) : null;
  const source = (i: number): number => { while (i >= base.length) i = split.cuts[i - base.length]!.from; return i; };
  pieces.forEach((q, i) => {
    const cut = split.cuts[i - base.length], mm2 = q.mm2 / (mm * mm), sure = / eye$| eyebrow$|^Mouth$|^Face/.test(base[i] ?? '');
    q.from = cut?.from ?? toneOf.get(i) ?? -1;
    q.name = sure ? base[i]!.replace(/^Face.*/, 'Face') : '';
    q.small = q.mm2 < many.smallShare * all;
    // What a face has at its sides are its ears: apart only with more parts than a person would name.
    const ear = !!cut && source(i) === face && eyeLow !== null && q.mid[2] > eyeLow;
    q.worth = cut ? (ear ? 0.5 : 1.1) * cut.apart : / eye$|^Mouth$/.test(q.name) ? 1 : / eyebrow$/.test(q.name) ? 0.01 : mm2 < many.leastMm2 ? 0.02 : first + (1 - first) * Math.min(1, mm2 / full);
    if (q.name === 'Mouth' && mm2 < many.leastMm2 && i !== openMouth?.id) q.worth = 0.02;
    if (gems.has(i)) q.worth = Math.max(q.worth, sizes.natural);
  });
  // The end of a band where its color runs into that of the hair is no part of its own.
  pieces.forEach((q, i) => { const to = q.small && !q.name && !split.cuts[i - base.length] && !gems.has(i) ? stainOf(pieces, i, colours, sizes.stain) : -1; if (to >= 0) { q.from = to; q.worth = Math.min(q.worth, 0.02); } });
  // Bits seen from nowhere, skin under hair, are no parts of their own.
  const tree = new TriTree(p, mesh.indices);
  pieces.forEach((q, i) => { if (q.small && q.mm2 && q.worth > 0.02 && !q.name && hidden(mesh, tree, split.of, i, sizes.hidden.farMm * mm) > sizes.hidden.share) { q.worth = 0.02; q.unseen = true; } });
  // Many alike in a row on one thing, buttons or beads, are its trim: parts only when more are asked for.
  const row = pieces.map((q, i) => (i && q.small && q.mm2 && !q.name && !split.cuts[i - base.length] ? { on: longest(q)[0], colour: longest({ beside: q.by })[0], mm2: q.mm2 } : null));
  const alike = row.map((a) => (a ? row.filter((b) => b && b.on === a.on && b.colour === a.colour && Math.max(a.mm2, b.mm2) < sizes.row.times * Math.min(a.mm2, b.mm2)).length : 0));
  pieces.forEach((q, i) => { if (alike[i]! >= sizes.row.least) q.worth = Math.min(q.worth, sizes.row.worth); });
  // Bare arms that are one thing, as their hands touch, and so gloves: no seam between the hands, but when more parts are asked for.
  pieces.forEach((q, i) => { const cut = split.cuts[i - base.length]; if (cut && ((fine.parts[source(i)]?.openings && base[source(i)] === 'Arms') || base[source(i)] === 'Gloves')) q.worth = Math.min(q.worth, sizes.skin.hands); });
  // A neck in the skin of the face stays on it, as it always was: no seam under the chin, but when more parts are asked for. With the arms on it, as large as the face, it is a part.
  if (face >= 0) pieces.forEach((q, i) => { const cut = split.cuts[i - base.length]; if (cut?.from === face && q.beside.has(face) && q.mm2 < sizes.skin.neck * pieces[face]!.mm2) q.worth = Math.min(q.worth, sizes.skin.hands); });
  // A neck and an arm that hang together by a thread of skin inside the sleeve are two things.
  for (const i of byThread(pieces, face, sizes.skin.thread, full * mm * mm)) pieces[i]!.worth = Math.max(pieces[i]!.worth, sizes.natural);
  // Hair in front of a band and behind it are two things.
  for (const i of bandBetween(pieces, (k) => /^Hair( \d+)?$/.test(base[source(k)]!), face, sizes.bandBetween, full * mm * mm)) pieces[i]!.worth = Math.max(pieces[i]!.worth, sizes.natural);
  // An arm hole of each arm, when two came apart.
  fine.parts.forEach((part, i) => { if (!part.openings) return; const its = pieces.filter((q, k) => source(k) === i && q.mm2 > 0.2 * part.areaMm2); for (const q of its) q.openings = Math.max(1, Math.round(part.openings! / its.length)); });

  const live = pieces.map((_, i) => i).filter((i) => pieces[i]!.mm2 > 0), joins = joined(pieces);
  const natural = live.filter((i) => !i || pieces[i]!.worth >= sizes.natural).length;
  return { of: split.of, pieces, joins, body: 0, most: live.length, natural: Math.max(LEAST_PARTS, natural), front, mm2: all, mm, paint, ...(figure && { cut: figure }) };
}

/**
 * The pieces of bare skin that hang on the skin they were cut from by next to nothing: the square of the line between them is up to `thread` of the
 * smaller of the two, each of `leastMm2` or more. Such a line lies in no fold, so it is worth little, though nothing holds the two together: a neck
 * and an arm that touch inside a sleeve would be planned as one part, and the arm would fall off the cut without a name. Not what was cut from the
 * face, whose neck stays on it. One that touches nowhere is told by what lies between.
 */
export function byThread(pieces: readonly Pick<Piece, 'mm2' | 'by' | 'beside' | 'from'>[], face: number, thread: number, leastMm2: number): number[] {
  const most = (q: Pick<Piece, 'by'>): number => longest({ beside: q.by })[0], skin = face >= 0 ? most(pieces[face]!) : -1;
  return pieces.flatMap((q, i) => {
    const o = pieces[q.from], line = q.beside.get(q.from) ?? 0, least = Math.min(q.mm2, o?.mm2 ?? 0);
    return skin >= 0 && o && q.from !== face && i !== face && line > 0 && least >= leastMm2 && most(q) === skin && most(o) === skin && line * line <= thread * least ? [i] : [];
  });
}

/**
 * The piece that a small one is a part of, when it is only where the colors of two larger ones run into each other: the smaller of the two, -1 for
 * none. It has no color of its own: none covers much of it, and all of them mixed lie between the two.
 */
export function stainOf(pieces: readonly Pick<Piece, 'mm2' | 'by' | 'beside'>[], i: number, colours: readonly (readonly [number, number, number])[], { most, off, between }: ShapePlanSizes['stain']): number {
  const mixed = (q: Pick<Piece, 'by'>): Vec3 => { const sum: Vec3 = [0, 0, 0]; let all = 0; for (const [k, mm2] of q.by) { const rgb = colours[k]; if (rgb) { all += mm2; for (const e of [0, 1, 2] as const) sum[e] += mm2 * rgb[e]; } } return sum.map((v) => v / (all || 1)) as Vec3; };
  const q = pieces[i]!, own = mixed(q), sides = [...q.beside.keys()].filter((k) => pieces[k]!.mm2 > q.mm2).sort((a, b) => pieces[a]!.mm2 - pieces[b]!.mm2);
  if (!q.mm2 || Math.max(...q.by.values()) >= most * q.mm2) return -1;
  for (const a of sides) for (const b of sides) {
    if (pieces[b]!.mm2 <= pieces[a]!.mm2) continue;
    const from = mixed(pieces[a]!), way = mixed(pieces[b]!).map((v, e) => v - from[e]!), long = way.reduce((s, v) => s + v * v, 0), at = way.reduce((s, v, e) => s + v * (own[e]! - from[e]!), 0) / (long || 1);
    if (Math.sqrt(long) > 2 * off && at >= between && at <= 1 - between && Math.hypot(...way.map((v, e) => own[e]! - from[e]! - at * v)) <= off) return a;
  }
  return -1;
}

/**
 * The pieces of hair that a band parts from the hair they were cut from: the line between the two is up to `share` of what each has along the band,
 * a piece smaller than both that lies on hair for `onHair` of its edge, and both have `leastMm2` or more. It lies on the face: a braid below its
 * tie does not, and stays with the hair. Kept as one they would hang together beside the ends of the band, and the cut under it tears.
 */
export function bandBetween(pieces: readonly Pick<Piece, 'mm2' | 'beside' | 'from'>[], isHair: (i: number) => boolean, face: number, { share, onHair }: ShapePlanSizes['bandBetween'], leastMm2: number): number[] {
  const lies = (b: number): boolean => { let on = 0, all = 0; for (const [k, l] of pieces[b]!.beside) { all += l; if (isHair(k)) on += l; } return on >= onHair * all; };
  return pieces.flatMap((q, i) => {
    const o = pieces[q.from], line = q.beside.get(q.from) ?? 0, least = Math.min(q.mm2, o?.mm2 ?? 0);
    return o && isHair(i) && isHair(q.from) && q.beside.has(face) && least >= leastMm2 && [...q.beside].some(([b, l]) => b !== q.from && !isHair(b) && pieces[b]!.mm2 < least && lies(b) && line <= share * Math.min(l, o.beside.get(b) ?? 0)) ? [i] : [];
  });
}

/**
 * Joined one by one, what a person would miss least first. The body, the first of the parts of colour, holds what is left. `goal`: what a piece goes
 * into, of all it lies against, when that is not what it was cut from or lies on most.
 */
export function joined(pieces: readonly Piece[], goal?: (i: number, sides: ReadonlyMap<number, number>) => number | undefined): Join[] {
  const live = pieces.map((_, i) => i).filter((i) => pieces[i]!.mm2 > 0), to = new Map<number, number>(), root = (i: number): number => { while (to.has(i)) i = to.get(i)!; return i; }, joins: Join[] = [];
  const bunch = new Map(live.map((i) => [i, [i]]));
  for (const i of live.filter((v) => v).sort((a, b) => pieces[a]!.worth - pieces[b]!.worth || pieces[a]!.mm2 - pieces[b]!.mm2)) {
    if (joins.length >= live.length - LEAST_PARTS) break;
    const sides = new Map<number, number>();
    for (const k of bunch.get(i)!) for (const [o, l] of pieces[k]!.beside) { const r = root(o); if (r !== i) sides.set(r, (sides.get(r) ?? 0) + l); }
    // Back into what it was cut from, else into what it lies on most.
    const home = pieces[i]!.from >= 0 ? root(pieces[i]!.from) : -1, into = goal?.(i, sides) ?? (home >= 0 && home !== i ? home : [...sides].sort((a, b) => b[1] - a[1])[0]?.[0]);
    if (into === undefined) continue;
    joins.push({ from: i, to: into });
    to.set(i, into);
    bunch.get(into)!.push(...bunch.get(i)!);
  }
  return joins;
}

/** Which part each piece is in when there are `count` parts. */
export function rootsAt(f: ShapeFigure, count: number): number[] {
  const to = new Map(f.joins.slice(0, Math.max(0, f.most - Math.round(count))).map((j) => [j.from, j.to]));
  return f.pieces.map((_, i) => { while (to.has(i)) i = to.get(i)!; return i; });
}
/** The order of the cuts with each sleeve after the arms. The sleeve waits, and not the arms go first: what the hands hold, a flower, comes off before them.
 * With both arms in one part it waits for the hair too: cut before it, sleeves under long hair took the room for the connector of the hair. The bodice they sit on
 * comes after them. A band round both shoulders, a collar, counts as the sleeves then. */
export function sleevesLast(order: readonly number[], names: readonly string[]): number[] {
  const is = (i: number, what: RegExp): boolean => what.test(names[i]!), joined = order.some((i) => names[i] === 'Arms');
  const last = order.reduce((m, i, k) => (is(i, /( arm|Arms|arms)$/) || (joined && names[i] === 'Hair') ? k : m), -1), head = order.slice(0, last + 1), tail = order.slice(last + 1);
  const sleeves = head.filter((i) => is(i, joined ? / sleeve$|^Collar$/ : / sleeve$/)), bodice = joined && sleeves.length ? head.filter((i) => names[i] === 'Bodice') : [];
  return [...head.filter((i) => !sleeves.includes(i) && !bodice.includes(i)), ...sleeves, ...bodice, ...tail];
}

/** Trousers and shoes of one color, told apart by their shape: the trousers stay as the body (piece 0), not a shoe. Nothing that ends below `ends` does. */
function standsOnFeet({ positions: p, indices: x }: TriMesh, { of, cuts }: { of: Int32Array; cuts: { from: number }[] }, first: number, ends: number): void {
  const its = [0, ...cuts.flatMap((c, i) => (c.from === 0 ? [first + i] : []))], top = new Map(its.map((i) => [i, -Infinity])), many = new Map<number, number>();
  of.forEach((i, t) => { if (top.has(i)) { top.set(i, Math.max(top.get(i)!, p[3 * x[3 * t]! + 2]!)); many.set(i, (many.get(i) ?? 0) + 1); } });
  const stands = its.filter((i) => top.get(i)! >= ends).sort((a, b) => many.get(b)! - many.get(a)!)[0];
  if (top.get(0)! >= ends || stands === undefined) return;
  // What was cut out of the trousers is cut out of the body from now on, not out of the shoes that take their number.
  for (const c of cuts) if (c.from === stands) c.from = 0;
  of.forEach((i, t) => { if (i === 0) of[t] = stands; else if (i === stands) of[t] = 0; });
}

/**
 * The words for clothes that are no dress, for the list only (the order of the cuts goes by the names as they were): hands that come out of long
 * sleeves are no arms, what both feet stand in is no skirt, and what goes from the neck to the body as wide as that is a shirt.
 */
export function clothesNames(names: readonly string[], parts: readonly { facts: PartFacts; beside: ReadonlyMap<number, number> }[]): string[] {
  const { hands, shoes, shirt } = splitterDefaults.partNames.clothes, low = Math.min(...parts.map((q) => q.facts.low)), tall = Math.max(...parts.map((q) => q.facts.top)) - low;
  const high = (i: number): number => (parts[i]!.facts.top - parts[i]!.facts.low) / tall, near = (i: number): boolean => [...parts[i]!.beside.keys()].some((k) => /^(Face|Neck)/.test(names[k]!));
  const wears = names.map((name, i) => ((name === 'Collar' && parts[i]!.beside.has(0)) || (name === 'Upper skirt' && near(i))) && high(i) > shirt && !names.includes('Bodice'));
  // Short arms that come out of a shirt are hands; below a puffed sleeve or a glove they are still arms.
  const short = (wears.includes(true) || parts[0]!.facts.top > low + 0.4 * tall) && !names.some((n, i) => /sleeve|glove|Bodice|^Neck and arms$/i.test(n) || (/(^Arms| arm)$/.test(n) && high(i) >= hands));
  return names.map((name, i) => {
    if (short && /^(Left arm|Right arm|Arms)$/.test(name)) return name === 'Arms' ? 'Hands' : name.replace('arm', 'hand');
    if (name === 'Lower skirt' && parts[i]!.facts.top < low + shoes * tall && parts[i]!.facts.low < low + 0.02 * tall) return 'Shoes';
    return wears[i] ? 'Shirt' : name;
  });
}

/** The parts of a figure by the part each piece is in, the body first and the rest in the order they come off in, with their names. */
export function partsOf(mesh: TriMesh, f: ShapeFigure, roots: readonly number[], colours: readonly (readonly [number, number, number])[], { smallShare, onShare }: Pick<ManyColourSizes, 'smallShare' | 'onShare'>): ShapePart[] {
  const live = f.pieces.map((_, i) => i).filter((i) => f.pieces[i]!.mm2 > 0), main = roots[f.body]!;
  const parts = [...new Set(live.map((i) => roots[i]!))].map((id) => {
    const pieces = live.filter((i) => roots[i] === id), its = pieces.map((i) => f.pieces[i]!), mm2 = its.reduce((s, q) => s + q.mm2, 0), by = new Map<number, number>(), sum = (of: (q: Piece) => Vec3, w: (q: Piece) => number): Vec3 => [0, 1, 2].map((k) => its.reduce((s, q) => s + w(q) * of(q)[k]!, 0)) as Vec3;
    for (const q of its) for (const [c, a] of q.by) by.set(c, (by.get(c) ?? 0) + a);
    const openings = its.reduce((s, q) => s + q.openings, 0), facts: PartFacts = { mid: sum((q) => q.mid, (q) => q.mm2 / mm2), n: sum((q) => q.n, () => 1), top: Math.max(...its.map((q) => q.top)), low: Math.min(...its.map((q) => q.low)), left: Math.max(...its.map((q) => q.left)), right: Math.min(...its.map((q) => q.right)) };
    return { id, pieces, facts, sure: (f.pieces[id] ?? its.reduce((a, b) => (b.mm2 > a.mm2 ? b : a))).name, areaMm2: mm2, kind: mm2 < smallShare * f.mm2 ? 'small' as const : 'large' as const, colour: [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1, ...(openings && { openings }), triangles: NONE, beside: new Map<number, number>() };
  }).sort((a, b) => Number(b.id === main) - Number(a.id === main) || b.areaMm2 - a.areaMm2);
  const at = new Map(parts.map((q, i) => [q.id, i]));
  parts.forEach((q, i) => { for (const k of q.pieces) for (const [o, l] of f.pieces[k]!.beside) { const j = at.get(roots[o]!); if (j !== undefined && j !== i) q.beside.set(j, (q.beside.get(j) ?? 0) + l); } });
  const names = nameParts(mesh, parts, colours, { front: f.front, cut: f.cut ?? null }, { facts: parts.map((q) => q.facts), sure: parts.map((q, i) => (i ? q.sure : '')) });
  // Small things first, sleeves after the arms, then the smallest first; but nothing that something else hangs on.
  const left = parts.map((_, i) => i).slice(1).sort((a, b) => Number(parts[b]!.kind === 'small') - Number(parts[a]!.kind === 'small') || parts[a]!.areaMm2 - parts[b]!.areaMm2), order = [0];
  left.splice(0, left.length, ...sleevesLast(left, names));
  const holds = (gone: number, rest: readonly number[]): boolean => { const seen = new Set([0]), list = [0]; for (const i of list) for (const j of parts[i]!.beside.keys()) if (j !== gone && rest.includes(j) && !seen.has(j)) { seen.add(j); list.push(j); } return rest.every((i) => i === gone || seen.has(i)); };
  while (left.length) order.push(...left.splice(Math.max(0, left.findIndex((i) => holds(i, left))), 1));
  const line = (q: { beside: Map<number, number> }): number[] => [...q.beside.values()], sum = (l: number[]): number => l.reduce((a, b) => a + b, 0);
  /** What lies on a part goes with it unless it comes off by itself; by the same measures as in a plan by colour alone. */
  const lying = (i: number): number[] => !i ? [] : order.slice(1, order.indexOf(i)).filter((j) => {
    const q = parts[i]!, o = parts[j]!, l = q.beside.get(j) ?? 0, whole = sum(line(o));
    return l > 0 && l < 0.9 * sum(line(q)) && (o.kind === 'small' ? l > 0.9 * whole || (q.kind !== 'small' && l >= Math.max(...line(o))) : o.areaMm2 < onShare * q.areaMm2 && l > 0.9 * whole);
  }).flatMap((j) => parts[j]!.pieces);
  const shown = clothesNames(names, parts);
  return order.map((i) => ({ pieces: parts[i]!.pieces, on: lying(i), name: shown[i]!, mm2: parts[i]!.areaMm2, small: parts[i]!.kind === 'small', colour: parts[i]!.colour }));
}
/** The triangles of a part. */
export function skinOf(f: ShapeFigure, pieces: readonly number[]): Uint8Array {
  const has = new Uint8Array(f.pieces.length);
  for (const i of pieces) has[i] = 1;
  return Uint8Array.from(f.of, (v) => (v < 0 ? 0 : has[v]!));
}
/** Some triangles of a piece as a piece of their own (`on`), joined to it again before anything else. Its number. */
export function addPiece(mesh: TriMesh, near: Int32Array, f: ShapeFigure, from: number, on: Uint8Array): number {
  const id = f.pieces.length;
  f.of.forEach((v, t) => { if (v === from && on[t]) f.of[t] = id; });
  measure(mesh, near, f.of, f.paint, id + 1, f.front).forEach((q, i) => {
    const had = f.pieces[i];
    if (had) f.pieces[i] = { ...q, name: had.name, openings: had.openings, small: q.mm2 > 0 && had.small, worth: had.worth, from: had.from };
    else f.pieces.push({ ...q, from, small: true });
  });
  f.joins.unshift({ from: id, to: from });
  f.most++;
  return id;
}

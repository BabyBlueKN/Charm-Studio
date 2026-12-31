/**
 * The lines where two filament colours meet inside a part, made even (CX-61; owner, 2026-12-23: "fix colours ... to ensure where color joins,
 * lines will be smooth"). A model is painted by triangle or by a picture that is read by triangle, so the edge of an iris runs in teeth, and
 * the triangles on it have a blend of both colours. Four steps:
 *
 * 1. Each triangle gets one of the filament colours; light and shade of one colour count as one, and nothing is changed where they meet.
 * 2. A thin band that is only the blend of the colours on its two sides is shared out between them. Specks and slivers too small to print
 *    take the colour around them. A thin stripe, a pupil and a highlight have a colour of their own, and stay.
 * 3. Each line between two colours is laid even with the seam's own line (`evenSeam`) and the surface divided on it. Places where three
 *    colours meet, and corners, stay where they are. A line that would take too much of a small patch stays as it was.
 * 4. What changed its side, or has several colours, is shown in the clean colour of its side beside it.
 *
 * The shape does not change at all: triangles are only divided. With the picture of the model at hand, a triangle on which it shows several
 * filament colours is first divided along the picture (alongPicture.ts), and the lines are those of the picture and not of the triangles.
 */
import { alongPicture, type PaintedPicture } from './alongPicture';
import { faceIn } from './faults';
import { isShadow, maybeShadow, shapeOf, streaksIn, takenFrom, withoutShadows, type ShadowSizes, type TakenShadow } from './foldShadow';
import { knownOf, metBeside } from './metBeside';
import type { Local } from './cut';
import { depthsOn, farFromDark, linesToGrooves, type GrooveLineSizes } from './grooveLines';
import { paletteOf, withoutSpecks } from './palette';
import { groovesOf } from './plates';
import { labOf, neighboursOf } from './regions';
import { detailOn, metAtCorners, type DetailSizes } from './smallDetails';
import { edgesOf, evenSeam, type EvenSeamSizes } from './smoothSeam';
import { withoutSplinters } from './splinters';
import { thinBits, type ThinSizes } from './thinBits';
import { triangleArea } from './topology';
import { TriTree } from './tree';
import { likeOf, madeLike, type TriMesh, type Vec3 } from './types';

export interface ColourLineSizes extends EvenSeamSizes {
  /** Colours whose hues lie within `shadeDeg` degrees, and whose lightness (CIE Lab, 0 to 100) within `shadeLight`, half of that for greys, are light and shade of one: the line between them is not touched. */
  shadeDeg: number;
  shadeLight: number;
  /** A patch smaller than this, mm2, or thinner than `thinMm` is a speck or a sliver: no nozzle could show it. */
  dotMm2: number;
  thinMm: number;
  /** A band up to this wide, mm, or one triangle where those are larger, whose colour lies between those of its sides is a blend of them. */
  blendMm: number;
  /** So far from the way between two colours (red, green, blue, of 441) a colour is one of its own. */
  offLine: number;
  /** A band whose own colour is further than this from every mix of the two beside it, beside the greys (CIE Lab a and b), is no blend: green between black and white. Missing in a step from before 2026-12-28: only `offLine` counts. */
  hueOff?: number;
  /** Skin takes another shade of its filament than the nearest one when it is more like it by this (red, green, blue, of 441). */
  shadeMost: number;
  /** A triangle has the clean colour of its side up to this share of the way to the other, looked at within `blurMm` of a line. */
  clean: number;
  blurMm: number;
  /** Along a picture its soft edge is this wide on each side of a line, mm: further in, what is part of the way to the colour beside it is shade, as in an iris that gets darker toward its rim, and stays. Missing in a step from before 2026-12-28: `blurMm`. */
  softMm?: number;
  /** A line is uneven when its sides turn off its own way by more than this on average, degrees; shorter ones than `leastMm` are not looked at. */
  toothDeg: number;
  /** Teeth that stand out less than this, mm, are too fine to be seen, let alone printed. */
  toothMm: number;
  leastMm: number;
  /** A line that would change the size of a patch beside it by more than this share stays as it was. */
  lostShare: number;
  /** A side shorter than this that the lines made goes, and a triangle half as high (splinters.ts), mm. */
  splinterMm: number;
  /** Lines beside a groove are brought into it first (grooveLines.ts). Missing in a step from before 2026-12-28: it comes out as it was. */
  grooves?: GrooveLineSizes;
  /** Shadow painted into the folds of one colour takes that colour (foldShadow.ts), once the grooves are looked for. Missing in a step from before 2026-12-29: it stays, as a stripe. */
  shadows?: ShadowSizes;
  /** A bit wider than `wideMm`, so no soft edge, of one shade that is further than `off` (red, green, blue, of 441) from its filament colour is a thing of its own: no line is moved across it. A brown brow that touches yellow hair counted as that, and was cut off along the hair. Missing in a step from before 2026-12-29: it is not looked at. */
  ownShade?: { off: number; wideMm: number };
  /** A patch has one shade when at least this share of it is nearly alike. */
  sameShade?: number;
  /** A small patch that is meant, as a button or a thin stripe, is no speck and stays just as it is (smallDetails.ts). Missing in a step from before 2026-12-29: all below `dotMm2` and `thinMm` goes, as it did. */
  details?: DetailSizes;
  /**
   * No line, looked at once it is laid, lies further than `offMm` from where it was, nor where it was from it; where the sides of the
   * triangles are longer than twice that, than `ofSide` of them: an edge painted on triangles of 1 mm is all teeth of that size, and a line through their middle is
   * half a triangle from their tips. The requested maximum still applies on coarse triangles. Missing in a step from before 2026-12-29: not looked at.
   */
  hold?: { offMm: number; ofSide: number };
}
export interface ColourLines {
  /** The same surface, divided on the lines. `source`: as the mesh that came in has it, or `madeLike` what a triangle is shown as now. */
  mesh: Local;
  /** Lines made even, specks and slivers taken away, and how much skin was given another colour, mm2. */
  lines: number;
  specks: number;
  repaintedMm2: number;
  /** Shadows in folds that took the colour round them, the largest first: each can be put back. */
  shadows: TakenShadow[];
  /** So many places where a line was brought into the groove beside it. */
  toGrooves: number;
  /** No line could be laid without folding the skin: only the colours were cleaned. */
  unlaid?: true;
  /** A point on each place that was changed, for showing them. */
  places: Vec3[];
  /** Along a picture: 1 for each triangle of the original that it shows an edge between two filament colours on. The others with several colours have light and shade only. */
  edged?: Uint8Array;
}

const NONE = 255;
/** `sameShade` of steps from before it was kept with them (2026-12-29). */
const SAME_SHADE = 0.6;
/** A patch this small may go when the line beside it is laid even, mm2. */
const CRUMB_MM2 = 1;
/** Under this strength (CIE Lab) a colour is a grey. */
const GREY = 10;
/** So many lines between two colours are laid at most. */
const MOST_ROUNDS = 200;
/** So often a line that goes too far in some places is put back there, each time further round them. */
const MOST_BACK = 3;
const far = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** How the picture is followed: triangles divided down to `stepMm`, and a line in them laid as stiff as `evenMm` and no further off than `mostMm`, as it is no coarser than that. */
export interface AlongSizes { stepMm: number; evenMm: number; mostMm: number; /** Bits of colour that are left out as too thin to print (thinBits.ts); a step from before that has none. */ thin?: ThinSizes; /** 1: simplified afterwards, only an edge between two colours keeps its triangles. A step from before 2026-12-25 has none: it keeps those of light and shade too, and comes out as it was. */ edged?: number }
export interface Along { picture: PaintedPicture; sizes: AlongSizes }

/**
 * `rgb`: red, green and blue of each triangle of the original as `source` names it; `mixed`: 1 where several colours lie on one.
 * `most`: so many filament colours. `stays`: the protected skin, where no line is moved into a groove. Null when every line is even and clean already.
 */
export function colourLines(opened: Local, rgb: Uint8Array, mixed: Uint8Array | null, most: number, sizes: ColourLineSizes, along: Along | null = null, stays?: (mesh: Local) => Uint8Array): ColourLines | null {
  const start = painting(opened, rgb, mixed, most, sizes, along, stays);
  if (!start) return null;
  const { mesh, first, near, own, blurred, piece: fine, colours: clean, specks, taken, places, toGrooves, paint, moved, creased, dull, doubt, kind, kept, still } = start;

  // Each line between two colours, those of the smallest patches first: an eye before the head. Only the skin around them is gone through.
  const whole: Local = { ...mesh, source: Int32Array.from(mesh.source, (_, t) => t) }, reach = 2 * (2 * sizes.mostMm + 3.5) + 2, band = pieceOf(whole, paint, borderPoints(whole, paint, near, () => true), reach), work = pairsOf(band.mesh, band.paint);
  /** All lines laid but those that go by one of these places. */
  const lay = (but: readonly Vec3[]): { now: Local; paint: Uint8Array; at: Vec3[] } => {
    const at: Vec3[] = [];
    let piece = band.mesh, colours = band.paint;
    for (const { a, b } of work) {
      const made = evenPair(piece, colours, a, b, sizes, along?.sizes, but.length ? (points) => !points.some((q) => but.some((o) => far(q, o) < AROUND_MM)) : undefined, moved, doubt, still);
      if (!made) continue;
      ({ mesh: piece, paint: colours } = made);
      at.push(...made.at);
    }
    if (!at.length) return { now: whole, paint, at };
    const back = putBack(whole, paint, band, piece, colours);
    return { now: back.mesh, paint: back.paint, at };
  };
  let laid = lay([]), done = finished(laid), unlaid = false;
  // Where a line folds the skin over by a hair the whole model would be refused, with all its colours: that line stays as it was.
  if (sizes.grooves) for (let round = 0, but: Vec3[] = []; done.met.length && round < MOST_TRIES; round++) { but = [...but, ...done.met]; laid = lay(but); done = finished(laid); }
  // Still one: no line is laid at all. The colours are put right all the same.
  if (sizes.grooves && done.met.length) { unlaid = true; laid = { now: whole, paint, at: [] }; done = finished(laid); }
  const { mesh: made, repaintedMm2 } = done, lines = laid.at.length;
  places.push(...laid.at);
  if (!lines && !specks && !taken.length && !toGrooves && repaintedMm2 < sizes.dotMm2) return null;
  return { mesh: made, lines, specks, shadows: taken, repaintedMm2, toGrooves, places, ...(unlaid && { unlaid: true as const }), ...(fine && { edged: edgedOf(mesh, fine, mixed!.length) }) };

  /** With its colours and without splinters. `met`: where the lines themselves make the surface pass through itself. */
  function finished({ now, paint: its, at }: ReturnType<typeof lay>): { mesh: Local; repaintedMm2: number; met: Vec3[] } {
    const { source, repaintedMm2 } = repaint(mesh, now, its, first, own, blurred, clean, sizes, moved, creased, dull, kept, fine && { piece: fine, rgb, mixed: mixed!, thin: along?.sizes.thin, kind });
    const made: Local = { positions: now.positions, indices: now.indices, source };
    if (!at.length) return { mesh: made, repaintedMm2, met: [] };
    if (!along?.sizes.thin && !sizes.grooves) return { mesh: withoutSplinters(made, opened.positions, sizes.splinterMm), repaintedMm2, met: [] };
    const clear = cleared(made, opened, sizes.splinterMm);
    return { ...clear, repaintedMm2 };
  }
}

/** 1 for each triangle of the original that the picture shows an edge between two filament colours on. */
function edgedOf(mesh: Local, piece: Uint8Array, count: number): Uint8Array {
  const out = new Uint8Array(count);
  mesh.source.forEach((s, t) => { if (s >= 0 && piece[t]) out[s] = 1; });
  return out;
}

/** So near to a place where the surface came to cross itself splinters stay, mm; and how often that is looked for. */
const AROUND_MM = 0.3, MOST_TRIES = 4;
/** `withoutSplinters`, but not where taking them out would make the surface go through itself, in a narrow crease: a model with that is refused. */
function cleared(made: Local, opened: Local, mm: number): { mesh: Local; /** Where it passes through itself all the same. */ met: Vec3[] } {
  const spared: Vec3[] = [], before = opened.positions, old = knownOf(opened);
  for (let round = 0; round < MOST_TRIES; round++) {
    const out = withoutSplinters(made, before, mm, (x, y, z) => spared.some((q) => Math.hypot(q[0] - x, q[1] - y, q[2] - z) < AROUND_MM));
    const met = metBeside(out, old), more = met.filter((q) => !spared.some((o) => far(q, o) < AROUND_MM / 3));
    if (!more.length) return { mesh: out, met };
    spared.push(...more);
  }
  return { mesh: made, met: metBeside(made, old) };
}

/** How many lines are uneven, and how many specks there are, without changing anything: quick, to say whether there is something to do. */
export function unevenColours(opened: Local, rgb: Uint8Array, mixed: Uint8Array | null, most: number, sizes: ColourLineSizes, along: Along | null = null, stays?: (mesh: Local) => Uint8Array): { lines: number; specks: number; /** Shadows in folds. */ shadows: number; /** Places where a line goes into the groove beside it. */ toGrooves: number; places: Vec3[] } {
  const start = painting(opened, rgb, mixed, most, sizes, along, stays);
  if (!start) return { lines: 0, specks: 0, shadows: 0, toGrooves: 0, places: [] };
  const { mesh, paint, near, places, specks, taken, toGrooves } = start, piece = pieceOf({ ...mesh, source: Int32Array.from(mesh.source, (_, t) => t) }, paint, borderPoints(mesh, paint, near, () => true), 0), beside = neighboursOf(piece.mesh.indices, piece.mesh.positions.length / 3);
  let lines = 0;
  for (const { a, b } of pairsOf(piece.mesh, piece.paint)) {
    const view: Local = { ...piece.mesh, source: Int32Array.from(piece.paint, (c) => (c === a || c === b ? 0 : -1)) }, p = piece.mesh.positions, corner = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
    for (const { corners, closed } of edgesOf(view, Uint8Array.from(piece.paint, (c) => (c === a ? 1 : 0)), beside)) if (toBeLaid(corners.map(corner), closed, sizes, along?.sizes)) { lines++; places.push(corner(corners[corners.length >> 1]!)); }
  }
  return { lines, specks, shadows: taken.length, toGrooves, places };
}

interface Painting { /** As it came in, or divided along the picture. */ mesh: Local; /** 1 for each piece of a triangle that was divided so. */ piece: Uint8Array | null; first: Uint8Array; paint: Uint8Array; near: Int32Array; own: Uint8Array; blurred: Uint8Array; colours: Vec3[]; /** The filament colour that a colour is nearest to. */ kind: (r: number, g: number, b: number) => number; specks: number; /** 1 for each triangle of a small patch that stays just as it is, and the points of those. */ kept: Uint8Array | null; still: ReadonlySet<string>; taken: TakenShadow[]; toGrooves: number; /** The points of the skin that changed sides for that. */ /** 1 for each triangle in a groove, away from an eye. */ creased: Uint8Array | null; /** 1 for each triangle that was in the shadow of a fold, or in its soft edge. */ dull: Uint8Array | null; moved: ReadonlySet<string>; /** The points of what could be a shadow or a painted button. */ doubt: ReadonlySet<string>; places: Vec3[] }
/** Steps 1 and 2: the colour of each triangle, with the blends shared out and the specks gone. Null for a model of one colour. */
function painting(opened: Local, rgb: Uint8Array, mixed: Uint8Array | null, most: number, sizes: ColourLineSizes, by: Along | null, stays?: (mesh: Local) => Uint8Array): Painting | null {
  let mesh = opened;
  const n = mesh.source.length, model = (s: number): number => Math.max(s, likeOf(s)), colour = new Uint8Array(3 * n), several = new Uint8Array(n);
  mesh.source.forEach((s, t) => { if (s !== -1) { colour.set(rgb.subarray(3 * model(s), 3 * model(s) + 3), 3 * t); several[t] = s >= 0 && mixed?.[s] ? 1 : 0; } });
  const palette = paletteOf(mesh, colour, most), shades = shadeGroups(palette.colours.map((c) => c.rgb), sizes);
  let first: Uint8Array = Uint8Array.from(palette.of, (c, t) => (mesh.source[t] === -1 ? NONE : shades.group[c]!)), own: Uint8Array = colour, blurred = several, piece: Uint8Array | null = null;
  if (new Set(first).size < 2) return null;
  const kind = nearestOf(palette.colours.map((c) => c.rgb), shades.group);
  if (by && mixed) {
    const fine = alongPicture(mesh, colour, mixed, kind, by.picture, by.sizes.stepMm);
    // What the picture shows in one filament colour is no blend, however much light and shade it has.
    ({ mesh, rgb: own, piece } = fine);
    blurred = new Uint8Array(mesh.source.length);
    first = Uint8Array.from(mesh.source, (s, t) => (s === -1 ? NONE : kind(own[3 * t]!, own[3 * t + 1]!, own[3 * t + 2]!)));
  }
  const paint: Uint8Array = first.slice(), near = neighboursOf(mesh.indices, mesh.positions.length / 3);
  for (let round = 0; round < 2; round++) shareBlends(mesh, paint, near, own, blurred, shades.rgb, sizes);
  const thin = by?.sizes.thin;
  const before = paint.slice();
  // Tiny, or thin in every place.
  withoutSpecks(mesh, paint, sizes.dotMm2, sizes.thinMm, sizes.details && detailOn(shades.rgb, sizes.details, piece ? 1 : sizes.details.together, metAtCorners(mesh, paint), { of: paint, near, at: (t) => own.subarray(3 * t, 3 * t + 3) }));
  const kept = sizes.details ? smallOnes(mesh, paint, near, sizes) : null, still = new Set<string>();
  // Told of to the user: those of the model, not the thin bits below, which mostly come from dividing it.
  const specks = groupsOf(Uint8Array.from(paint, (c, t) => (c !== before[t] ? 1 : 0)), near, (c) => c === 1);
  if (thin && piece) {
    // Each triangle in the clean colour of its patch, beside what the picture has there.
    const shown = new Uint8Array(3 * paint.length), show = (t: number): void => { if (paint[t] !== NONE) shown.set(shades.rgb[paint[t]!]!, 3 * t); };
    paint.forEach((_, t) => show(t));
    thinBits(mesh, near, shown, own, Uint8Array.from(paint, (c, t) => (c === NONE || kept?.[t] ? 0 : 1)), { ...thin, same: 0 }, (t, o) => { if (paint[o] !== NONE) { paint[t] = paint[o]!; show(t); } });
  }
  let moved: { places: number[] } | null = null, creased: Uint8Array | null = null, dull: Uint8Array | null = null;
  const shadows: number[] = [];
  let taken: TakenShadow[] = [];
  const doubt = new Set<string>(), pointAt = (v: number): string => [mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!].join();
  const names = new Set<string>(), old = paint.slice();
  if (sizes.grooves) {
    const grooves = groovesOf(opened, sizes.grooves), deep = depthsOn(mesh, grooves.deep), { leastMm } = sizes.grooves, held = stays?.(mesh);
    if (sizes.shadows) {
      const face = faceIn(mesh, paint, shades.rgb, near, sizes.shadows.eyeMm, sizes.shadows.inMm2);
      const could = streaksIn(mesh, paint, near, own, deep, shades.rgb, NONE, sizes.shadows).filter((s) => maybeShadow(s, sizes.shadows!) && !s.triangles.some((t) => face[t] || held?.[t]));
      const seen = could.map((s) => ({ s, shape: shapeOf(mesh, s, paint, near, own, deep, sizes.shadows!) })), sure = seen.filter(({ s, shape }) => isShadow(s, shape, sizes.shadows!)).map(({ s }) => s).sort((a, b) => b.mm2 - a.mm2), back = takenFrom(mesh, sure, own, opened, rgb), found = sure.filter((_, i) => back[i]);
      taken = back.filter((k) => k !== null);
      // A round one, such as a button, would lose the most by an even edge.
      for (const { s, shape } of seen) if (shape.times < sizes.shadows.times) for (const t of s.triangles) for (let k = 0; k < 3; k++) doubt.add(pointAt(3 * mesh.indices[3 * t + k]!));
      shadows.push(...found.map((s) => s.triangles[s.triangles.length >> 1]!));
      if (found.length) dull = withoutShadows(mesh, found, paint, near, own, shades.rgb, sizes.shadows, NONE);
      // A shadow is no detail, however small.
      for (const s of found) for (const t of s.triangles) if (kept) kept[t] = 0;
    }
    const free = farFromDark(mesh, paint, near, shades.rgb, sizes.grooves, kept);
    held?.forEach((v, t) => { if (v) free[t] = 0; });
    if (sizes.ownShade) for (const g of ownShades(mesh, paint, near, own, shades.rgb, sizes.ownShade, sizes)) for (const t of g) free[t] = 0;
    moved = linesToGrooves(mesh, paint, deep, near, free, sizes.grooves, NONE);
    creased = free.map((v, t) => (v && [0, 1, 2].some((k) => deep[mesh.indices[3 * t + k]!]! >= leastMm) ? 1 : 0));
    // Two triangles around it too: so far the soft edge of the picture goes.
    for (let ring = Array.from(paint.keys()).filter((t) => paint[t] !== old[t]), seen = new Set(ring), round = 0; round < 3; round++) {
      for (const t of ring) for (let k = 0; k < 3; k++) { const v = 3 * mesh.indices[3 * t + k]!; names.add(pointAt(v)); }
      ring = ring.flatMap((t) => [0, 1, 2].map((k) => near[3 * t + k]!)).filter((o) => o >= 0 && !seen.has(o) && seen.add(o));
    }
  }
  kept?.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) still.add(nameAt(mesh, mesh.indices[3 * t + k]!)); });
  return { mesh, piece, first, paint, near, own, blurred, colours: shades.rgb, kind, specks: specks.length, kept, still, taken, moved: names, doubt, creased, dull, toGrooves: moved?.places.length ?? 0, places: [...specks.map((g) => g[0]!), ...shadows, ...(moved?.places ?? [])].map((t) => middleOf(mesh, t)) };
}

/** The filament colour, by its place in `group`, that a colour is nearest to, as `paletteOf` measures it: lightness counts half. */
export function nearestOf(colours: readonly (readonly [number, number, number])[], group: readonly number[]): (r: number, g: number, b: number) => number {
  const lab = labOf(Uint8Array.from(colours.flat())), known = new Map<number, number>();
  return (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let is = known.get(key);
    if (is === undefined) {
      const q = labOf(Uint8Array.of(r, g, b)), d = colours.map((_, c) => Math.hypot(0.5 * (q[0]! - lab[3 * c]!), q[1]! - lab[3 * c + 1]!, q[2]! - lab[3 * c + 2]!));
      known.set(key, (is = group[d.indexOf(Math.min(...d))]!));
    }
    return is;
  };
}

/** Colours that are light and shade of one, as one: the smaller joins the nearest larger one of the same hue. Greys have no hue, and never join a colour. */
export function shadeGroups(colours: readonly (readonly [number, number, number])[], { shadeDeg, shadeLight }: ColourLineSizes): { group: number[]; rgb: Vec3[] } {
  const lab = labOf(Uint8Array.from(colours.flat())), heads: number[] = [], group: number[] = [];
  colours.forEach((_, c) => {
    const strong = (i: number): number => Math.hypot(lab[3 * i + 1]!, lab[3 * i + 2]!), one = (h: number): boolean => {
      const light = Math.abs(lab[3 * c]! - lab[3 * h]!), u = strong(c), v = strong(h), turn = Math.acos(Math.max(-1, Math.min(1, (lab[3 * c + 1]! * lab[3 * h + 1]! + lab[3 * c + 2]! * lab[3 * h + 2]!) / (u * v || 1))));
      return u < GREY && v < GREY ? light < shadeLight / 2 : Math.min(u, v) >= GREY && Math.min(u, v) > 0.45 * Math.max(u, v) && light < shadeLight && (180 / Math.PI) * turn < shadeDeg;
    };
    const d = (h: number): number => Math.hypot(lab[3 * c]! - lab[3 * h]!, lab[3 * c + 1]! - lab[3 * h + 1]!, lab[3 * c + 2]! - lab[3 * h + 2]!), h = heads.filter(one).reduce((m, q) => (m < 0 || d(q) < d(m) ? q : m), -1);
    if (h >= 0) group.push(heads.indexOf(h));
    else { group.push(heads.length); heads.push(c); }
  });
  return { group, rgb: heads.map((h) => [...colours[h]!] as Vec3) };
}

const middleOf = ({ positions: p, indices: x }: Local, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const nameAt = ({ positions: p }: Local, v: number): string => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!].join();
/** 1 for each triangle of a patch too small or too thin to lay a line round: those that `withoutSpecks` left as they are meant, and no line may take from. */
function smallOnes(mesh: Local, paint: Uint8Array, near: Int32Array, sizes: ColourLineSizes): Uint8Array {
  const out = new Uint8Array(paint.length);
  for (const list of groupsOf(paint, near, (c) => c !== NONE)) {
    let mm2 = 0, long = 0;
    for (const t of list) { mm2 += triangleArea(mesh.positions, mesh.indices, t); for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || paint[o] !== paint[t]) long += sideOf(mesh, t, k); } }
    if (mm2 < sizes.dotMm2 || 2 * mm2 < sizes.thinMm * long) for (const t of list) out[t] = 1;
  }
  return out;
}
const sideOf = ({ positions: p, indices: x }: Local, t: number, k: number): number => {
  const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
  return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
};

/** Joined triangles of one value, for the values asked for. */
export function groupsOf(of: Uint8Array, near: Int32Array, want: (value: number) => boolean): number[][] {
  const seen = new Uint8Array(of.length), out: number[][] = [];
  for (let s = 0; s < of.length; s++) {
    if (seen[s] || !want(of[s]!)) continue;
    const list = [s];
    seen[s] = 1;
    for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
      const o = near[3 * list[i]! + k]!;
      if (o >= 0 && !seen[o] && of[o] === of[s]) { seen[o] = 1; list.push(o); }
    }
    out.push(list);
  }
  return out;
}

/** How far along the way from `a` to `b` a colour lies, and how far beside it. */
function along(c: ArrayLike<number>, a: Vec3, b: Vec3): { s: number; aside: number } {
  const w = [0, 1, 2].map((k) => b[k]! - a[k]!), v = [0, 1, 2].map((k) => c[k]! - a[k]!), l = w[0]! ** 2 + w[1]! ** 2 + w[2]! ** 2 || 1, s = (v[0]! * w[0]! + v[1]! * w[1]! + v[2]! * w[2]!) / l;
  return { s, aside: Math.hypot(...v.map((q, k) => q - s * w[k]!)) };
}

/** Whether the hue of a colour is part of the way from `a` to `b`, however light or dark it is. Not where those two have much the same hue, or it is nearly black. */
function hueBetween(c: ArrayLike<number>, a: Vec3, b: Vec3): boolean {
  const hue = (q: ArrayLike<number>): Vec3 => { const all = q[0]! + q[1]! + q[2]! || 1; return [q[0]! / all, q[1]! / all, q[2]! / all]; }, [u, v] = [hue(a), hue(b)];
  if (c[0]! + c[1]! + c[2]! < DARK || a[0] + a[1] + a[2] < DARK || b[0] + b[1] + b[2] < DARK || far(u, v) < 0.12) return false;
  const { s, aside } = along(hue(c), u, v);
  return s > 0.2 && aside < 0.06;
}
/** Red, green and blue together: below this a colour has no hue to speak of. */
const DARK = 90;

/** Whether the edge between two triangles is sharper than this. */
function sharpIn({ positions: p, indices: x }: TriMesh, deg: number): (t: number, o: number) => boolean {
  const least = Math.cos((deg * Math.PI) / 180), flat = (t: number): Vec3 => {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
    const m: Vec3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...m) || 1;
    return [m[0] / l, m[1] / l, m[2] / l];
  };
  return (t, o) => { const [a, b] = [flat(t), flat(o)]; return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < least; };
}

/** Step 2: thin bands that are a blend of what is on their two sides. Changes `paint`. */
function shareBlends(mesh: Local, paint: Uint8Array, near: Int32Array, own: Uint8Array, blurred: Uint8Array, colours: readonly Vec3[], sizes: ColourLineSizes): void {
  const n = paint.length, { indices: x } = mesh, touches = new Uint8Array(mesh.positions.length / 3), thin = new Uint8Array(n).fill(NONE);
  // Skin whose corners all lie inside its colour is no band, nor is what touches such skin.
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || paint[o] !== paint[t]) touches[x[3 * t + k]!] = touches[x[3 * t + ((k + 1) % 3)]!] = 1; }
  const wide = new Uint8Array(mesh.positions.length / 3);
  for (let t = 0; t < n; t++) if ([0, 1, 2].some((k) => !touches[x[3 * t + k]!])) for (let k = 0; k < 3; k++) wide[x[3 * t + k]!] = 1;
  for (let t = 0; t < n; t++) if (paint[t] !== NONE && ![0, 1, 2].some((k) => wide[x[3 * t + k]!] && touches[x[3 * t + k]!] === 0) && ![0, 1, 2].every((k) => wide[x[3 * t + k]!])) thin[t] = paint[t]!;
  const to = new Map<number, number>(), sharp = sharpIn(mesh, sizes.foldDeg), face = new Int32Array(n).fill(-1);
  // Whole patches first: a rim that is a blend all along. Then the thin bits that hang on larger skin of the same colour.
  for (const list of [...groupsOf(paint, near, (c) => c !== NONE), ...groupsOf(thin, near, (c) => c !== NONE)]) {
    const is = paint[list[0]!]!, border = new Map<number, number>();
    let area = 0, long = 0, several = 0;
    for (const t of list) {
      const mm2 = triangleArea(mesh.positions, x, t);
      area += mm2;
      if (blurred[t]) several += mm2;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!, c = o < 0 ? NONE : paint[o]!;
        if (c === NONE || c === is) continue;
        const l = sideOf(mesh, t, k);
        long += l;
        border.set(c, (border.get(c) ?? 0) + l);
      }
    }
    const sides = [...border].filter(([, l]) => l > 0.12 * long).map(([c]) => c), side = Math.sqrt((4 / Math.sqrt(3)) * (area / list.length));
    // Skin of a colour of its own has triangles of one colour, however thin it is; a blend has several colours on nearly each.
    if (sides.length < 2 || (2 * area > Math.max(sizes.blendMm, side) * long && several < 0.6 * area)) continue;
    if (sizes.hueOff !== undefined && !mixOf(list, sides)) continue;
    // A blend that lies in one face with only one of its sides, and meets the other round a sharp edge, belongs to the one in its face: the
    // blurred rim of a sole is sole, not the skin of the foot above it.
    const mine = new Map<number, number>();
    for (const t of list) face[t] = -2;
    for (const start of list) {
      if (face[start] !== -2) continue;
      const here = [start], meets = new Set<number>();
      face[start] = start;
      for (const t of here) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || paint[o] === NONE || sharp(t, o)) continue;
        if (face[o] === -2) { face[o] = start; here.push(o); } else if (paint[o] !== is && sides.includes(paint[o]!)) meets.add(paint[o]!);
      }
      if (meets.size === 1) mine.set(start, [...meets][0]!);
    }
    for (const t of list) {
      if (to.has(t)) continue;
      const c = own.subarray(3 * t, 3 * t + 3);
      let best = -1, off = sizes.offLine;
      for (const a of sides) for (const b of sides) {
        if (a === b) continue;
        const { s, aside } = along(c, colours[a]!, colours[b]!);
        if (s >= -0.1 && s <= 0.5 && aside < off) [best, off] = [a, aside];
      }
      if (best >= 0) to.set(t, mine.get(face[t]!) ?? best);
    }
  }
  for (const [t, c] of to) paint[t] = c;

  /** Whether the mean colour of a band has the hue of some mix of two of its sides. */
  function mixOf(list: readonly number[], sides: readonly number[]): boolean {
    const sum = [0, 0, 0];
    let all = 0;
    for (const t of list) { const mm2 = triangleArea(mesh.positions, x, t); all += mm2; for (let k = 0; k < 3; k++) sum[k]! += mm2 * own[3 * t + k]!; }
    const mean = sum.map((v) => v / (all || 1));
    return sides.some((a, i) => sides.slice(i + 1).some((b) => {
      const s = Math.max(0, Math.min(1, along(mean, colours[a]!, colours[b]!).s)), lab = labOf(Uint8Array.from([...mean, ...[0, 1, 2].map((k) => colours[a]![k]! + s * (colours[b]![k]! - colours[a]![k]!))]));
      return Math.hypot(lab[1]! - lab[4]!, lab[2]! - lab[5]!) <= sizes.hueOff!;
    }));
  }
}

/** The points where two colours meet, for the pairs asked for. */
function borderPoints({ indices: x }: Local, paint: Uint8Array, near: Int32Array, want: (a: number, b: number) => boolean): number[] {
  const out = new Set<number>();
  for (let t = 0; t < paint.length; t++) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o >= 0 && paint[o] !== paint[t] && paint[o] !== NONE && paint[t] !== NONE && want(paint[t]!, paint[o]!)) { out.add(x[3 * t + k]!); out.add(x[3 * t + ((k + 1) % 3)]!); }
  }
  return [...out];
}

/** The pairs of colours that meet, those with the shortest lines first. */
function pairsOf(mesh: Local, paint: Uint8Array): { a: number; b: number }[] {
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), long = new Map<number, number>();
  for (let t = 0; t < paint.length; t++) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || paint[o] === NONE || paint[t]! >= paint[o]!) continue;
    const key = 256 * paint[t]! + paint[o]!;
    long.set(key, (long.get(key) ?? 0) + sideOf(mesh, t, k));
  }
  // The colour with the higher number covers less: it is what has an edge.
  return [...long].sort((u, v) => u[1] - v[1] || u[0] - v[0]).map(([key]) => ({ a: key & 255, b: key >> 8 }));
}

/** Whether a line runs in teeth: how far its sides turn off the way it goes over a few millimetres, on average along it. */
function toothed(line: readonly Vec3[], closed: boolean, { toothDeg, toothMm, mostMm, leastMm, stepMm }: ColourLineSizes): boolean {
  const n = line.length, sides = closed ? n : n - 1, from: number[] = [0];
  for (let i = 0; i < sides; i++) from.push(from[i]! + far(line[i]!, line[(i + 1) % n]!));
  const all = from[sides]!;
  if (all < leastMm) return false;
  const long = from.slice(1).map((v, i) => v - from[i]!).sort((u, v) => u - v), reach = Math.min(Math.max(1, 1.5 * long[long.length >> 1]!), all / 8), at = (s: number): Vec3 => {
    const q = closed ? ((s % all) + all) % all : Math.max(0, Math.min(all, s));
    let lo = 0, hi = sides;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (from[m]! <= q) lo = m; else hi = m; }
    const a = line[lo]!, b = line[(lo + 1) % n]!, f = (q - from[lo]!) / (from[lo + 1]! - from[lo]! || 1);
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])];
  };
  let sum = 0, count = 0, off = 0;
  for (let s = stepMm / 2; s < all; s += stepMm) {
    const a = at(s - reach), b = at(s + reach), c = at(s - stepMm / 2), d = at(s + stepMm / 2), u = [0, 1, 2].map((k) => b[k]! - a[k]!), v = [0, 1, 2].map((k) => d[k]! - c[k]!), l = Math.hypot(...u) * Math.hypot(...v);
    if (l > 0) sum += Math.acos(Math.max(-1, Math.min(1, (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / l)));
    // How far it lies beside its own mean over a short way.
    const mean = [0, 0, 0], q = at(s);
    for (let j = -3; j <= 3; j++) at(s + (j * Math.min(0.6 * Math.max(1, reach), reach)) / 3).forEach((c, k) => { mean[k]! += c / 7; });
    off += far(mean, q) ** 2;
    count++;
  }
  // Steps larger than a line may be moved are the shape of the colour, or of a model with few triangles, and no teeth.
  const beside = Math.sqrt(off / count);
  if (beside < toothMm || beside > mostMm) return false;
  return (180 / Math.PI) * (sum / count) > toothDeg;
}

/** How far each point is from the nearest of some, along the sides of the triangles, mm; endless from `reach` on. */
export function spread({ positions: p, indices: x }: TriMesh, seeds: readonly number[], reach: number): Float64Array {
  const points = p.length / 3, at = new Float64Array(points).fill(Infinity), first = new Int32Array(points + 1), todo = seeds.slice();
  for (const v of todo) at[v] = 0;
  for (const v of x) first[v + 1]!++;
  for (let v = 0; v < points; v++) first[v + 1]! += first[v]!;
  const around = new Int32Array(x.length), fill = first.slice();
  x.forEach((v, i) => { around[fill[v]!++] = Math.floor(i / 3); });
  for (let i = 0; i < todo.length; i++) {
    const v = todo[i]!;
    for (let j = first[v]!; j < first[v + 1]!; j++) for (let k = 0; k < 3; k++) {
      const o = x[3 * around[j]! + k]!, d = at[v]! + Math.hypot(p[3 * v]! - p[3 * o]!, p[3 * v + 1]! - p[3 * o + 1]!, p[3 * v + 2]! - p[3 * o + 2]!);
      if (d < at[o]! && d <= reach) { at[o] = d; todo.push(o); }
    }
  }
  return at;
}

/** The skin within so many mm of some points, as a surface of its own. `from`: its triangles in the whole, `points`: its points there. */
export interface Piece { mesh: Local; paint: Uint8Array; from: number[]; points: number[] }
export function pieceOf(mesh: Local, paint: Uint8Array, seeds: readonly number[], reach: number): Piece {
  const { positions: p, indices: x, source } = mesh, n = paint.length, at = spread(mesh, seeds, reach), from: number[] = [], to = new Int32Array(at.length).fill(-1), old: number[] = [];
  for (let t = 0; t < n; t++) if (at[x[3 * t]!]! < Infinity || at[x[3 * t + 1]!]! < Infinity || at[x[3 * t + 2]!]! < Infinity) from.push(t);
  const indices = new Uint32Array(3 * from.length);
  from.forEach((t, i) => { for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!; if (to[v]! < 0) { to[v] = old.length; old.push(v); } indices[3 * i + k] = to[v]!; } });
  const positions = new Float32Array(3 * old.length);
  old.forEach((v, i) => positions.set(p.subarray(3 * v, 3 * v + 3), 3 * i));
  return { mesh: { positions, indices, source: Int32Array.from(from, (t) => source[t]!) }, paint: Uint8Array.from(from, (t) => paint[t]!), from, points: old };
}

/** The whole with a piece of it divided. The piece keeps its first points, and its border: `evenPair` sees to that. */
export function putBack({ positions: p, indices: x, source }: Local, paint: Uint8Array, was: Piece, piece: Local, colours: Uint8Array): { mesh: Local; paint: Uint8Array } {
  const old = was.points.length, points = p.length / 3, positions = new Float32Array(p.length + piece.positions.length - 3 * old), total = paint.length - was.from.length + colours.length;
  positions.set(p);
  positions.set(piece.positions.subarray(3 * old), p.length);
  const mesh: Local = { positions, indices: new Uint32Array(3 * total), source: new Int32Array(total) }, out = new Uint8Array(total);
  let next = 0, i = 0;
  for (let t = 0; t < paint.length; t++) {
    if (was.from[i] === t) { i++; continue; }
    mesh.indices.set(x.subarray(3 * t, 3 * t + 3), 3 * next);
    mesh.source[next] = source[t]!;
    out[next++] = paint[t]!;
  }
  mesh.source.set(piece.source, next);
  out.set(colours, next);
  for (const v of piece.indices) mesh.indices[3 * next + (i++ - was.from.length)] = v < old ? was.points[v]! : points + v - old;
  return { mesh, paint: out };
}

/** Step 3 for one pair of colours, one line after the other, so that one that cannot be laid does not keep the others. `at`: a point on each. */
function evenPair(whole: Local, colours: Uint8Array, a: number, b: number, sizes: ColourLineSizes, along?: AlongSizes, want?: (points: readonly Vec3[]) => boolean, moved?: ReadonlySet<string>, doubt?: ReadonlySet<string>, still?: ReadonlySet<string>): { mesh: Local; paint: Uint8Array; at: Vec3[] } | null {
  const around = 2 * sizes.mostMm + 3.5, around0 = pieceOf(whole, colours, borderPoints(whole, colours, neighboursOf(whole.indices, whole.positions.length / 3), (u, v) => (u === a && v === b) || (u === b && v === a)), 2 * around);
  let { mesh, paint } = around0, nearSide = 0;
  const at: Vec3[] = [], done = new Set<string>(), nameOf = (q: Vec3): string => q.join();
  for (let round = 0; round < MOST_ROUNDS; round++) {
    const before = mesh, view: Local = { ...mesh, source: Int32Array.from(paint, (c) => (c === a || c === b ? 0 : -1)) }, on = Uint8Array.from(paint, (c) => (c === a ? 1 : 0)), corner = (v: number): Vec3 => [mesh.positions[3 * v]!, mesh.positions[3 * v + 1]!, mesh.positions[3 * v + 2]!];
    for (const line of edgesOf(view, on, neighboursOf(mesh.indices, mesh.positions.length / 3))) {
      const points = line.corners.map(corner);
      // Each line once: one that was laid, or could not be, has its points among those that are done.
      if (2 * points.filter((q) => done.has(nameOf(q))).length > points.length || (want && !want(points)) || (still?.size && 2 * points.filter((q) => still.has(nameOf(q))).length > points.length) || !toBeLaid(points, line.closed, sizes, along)) continue;
      for (const q of points) done.add(nameOf(q));
      // Teeth are as large as the triangles: on a coarse surface the line may go further, and is stiffer.
      // One that was moved into its groove runs along whole triangles again, not along the picture.
      const side = usualSide(points), fine = !!along && side <= along.stepMm && !(moved && 4 * points.filter((q) => moved.has(nameOf(q))).length > points.length), mostMm = fine ? along.mostMm : Math.min(2 * sizes.mostMm, Math.max(sizes.mostMm, 0.75 * side)), evenMm = fine ? along.evenMm : Math.max(sizes.evenMm, 1.5 * Math.min(side, 2 * sizes.mostMm));
      const hold = sizes.hold && Math.min(fine ? along.mostMm : sizes.mostMm, side <= 2 * sizes.hold.offMm ? sizes.hold.offMm : sizes.hold.ofSide * side);
      if (evenOne(line.corners, line.closed, Math.min(mostMm, hold ?? Infinity), evenMm, hold, sizes.shadows && doubt && 2 * points.filter((q) => doubt.has(nameOf(q))).length > points.length ? sizes.shadows.lostShare : sizes.lostShare)) at.push(corner(line.corners[line.corners.length >> 1]!));
      if (mesh !== before) break;
    }
    if (mesh === before) break;
  }
  return at.length ? { ...putBack(whole, colours, around0, mesh, paint), at } : null;

  /** Whether a point is further than this from each side of a line. */
  function farFrom(q: Vec3, line: readonly number[], closed: boolean, mm: number): boolean {
    const p = mesh.positions, sides = line.length - (closed ? 0 : 1);
    // From where the last one was near: the next lies beside it.
    for (let n = 0; n < sides; n++) {
      const i = (nearSide + n) % sides, a = 3 * line[i]!, b = 3 * line[(i + 1) % line.length]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = q[0] - p[a]!, vy = q[1] - p[a + 1]!, vz = q[2] - p[a + 2]!;
      const f = Math.max(0, Math.min(1, (ux * vx + uy * vy + uz * vz) / (ux * ux + uy * uy + uz * uz || 1))), x = vx - f * ux, y = vy - f * uy, z = vz - f * uz;
      if (x * x + y * y + z * z <= mm * mm) { nearSide = i; return false; }
    }
    return true;
  }
  /** Where a line, now that it is laid, lies further than `mm` from where it was, or where it was from it. */
  function strays(made: Local, now: Uint8Array, was: Uint8Array, line: readonly number[], closed: boolean, mm: number): Vec3[] {
    const most = mm + 1e-3, out: Vec3[] = [], p = made.positions, x = made.indices, beside = neighboursOf(x, p.length / 3), at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], sides: number[] = [];
    for (let t = 0; t < now.length; t++) {
      if (now[t] !== was[made.source[t]!]) for (let k = 0; k < 3; k++) if (farFrom(at(x[3 * t + k]!), line, closed, most)) out.push(at(x[3 * t + k]!));
      for (let k = 0; k < 3; k++) { const o = beside[3 * t + k]!; if (o >= 0 && now[t] === a && now[o] === b) sides.push(x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!, x[3 * t + k]!); }
    }
    if (!sides.length) return line.map((v) => [0, 1, 2].map((k) => mesh.positions[3 * v + k]!) as Vec3);
    const laid = new TriTree(p, Uint32Array.from(sides)), q = mesh.positions, n = line.length - (closed ? 0 : 1);
    for (let i = 0; i < n; i++) { const u = 3 * line[i]!, v = 3 * line[(i + 1) % line.length]!; for (const f of [0, 0.5, 1]) { const o = [0, 1, 2].map((k) => q[u + k]! + f * (q[v + k]! - q[u + k]!)) as Vec3; if (laid.nearest(...o, most) > most) out.push(o); } }
    return out;
  }
  function evenOne(corners: readonly number[], closed: boolean, mostMm: number, evenMm: number, hold: number | undefined, lostShare: number): boolean {
    const here = pieceOf(mesh, paint, corners.slice(), around), mine = new Set(corners), part: Local = { ...here.mesh, source: Int32Array.from(here.paint, (c) => (c === a || c === b ? 0 : -1)) }, border = openSides(part), chosen = Uint8Array.from(here.paint, (c) => (c === a ? 1 : 0));
    for (const by of [1, 0.6, 0.35]) {
      const even = evenSeam(part, chosen, { ...sizes, evenMm: by * evenMm, mostMm: hold === undefined ? Math.max(by * mostMm, 0.25) : by * mostMm }, null, (c) => c.length > 1 && c.slice(0, 2).every((v) => mine.has(here.points[v]!)));
      if (!even || even.mesh.source.length === part.source.length) continue;
      const now = Uint8Array.from(even.mesh.source, (i, t) => { const c = here.paint[i]!; return c === a || c === b ? (even.on[t] ? a : b) : c; });
      // In a sharp corner the line can jump over a whole triangle: skin that lies further from the old line than the line may go keeps its side.
      if (along?.thin) even.mesh.source.forEach((i, t) => { if (now[t] !== here.paint[i] && farFrom(middleOf(even.mesh, t), corners, closed, hold ?? by * mostMm + along.stepMm)) now[t] = here.paint[i]!; });
      if (hold !== undefined) {
        // A long line that goes too far in one place only stays as it was there: for one tip the whole edge of an iris had kept its teeth.
        let off = strays(even.mesh, now, here.paint, corners, closed, hold);
        for (let wide = 1; off.length && wide <= MOST_BACK; wide++) {
          const near = off, mm = 2 * wide * hold;
          now.forEach((c, t) => { if (c !== here.paint[even.mesh.source[t]!] && near.some((q) => far(q, middleOf(even.mesh, t)) < mm)) now[t] = here.paint[even.mesh.source[t]!]!; });
          off = strays(even.mesh, now, here.paint, corners, closed, hold);
        }
        if (off.length) continue;
        // The same where only small patches beside it would lose too much: they stay as they are, not the whole line.
        const small = robbed(part, here.paint, even.mesh, now, [a, b], lostShare, sizes.details ? sizes.details.seenMm2 : CRUMB_MM2, CRUMB_MM2);
        if (small.size) {
          now.forEach((_, t) => { if (small.has(even.mesh.source[t]!)) now[t] = here.paint[even.mesh.source[t]!]!; });
          if (strays(even.mesh, now, here.paint, corners, closed, hold).length) continue;
        }
      }
      // Nothing may be divided on the border of the piece, or the skin beside it would come apart.
      if (openSides(even.mesh) !== border || (along ? loses : shrinks)(part, here.paint, even.mesh, now, [a, b], lostShare, sizes.details ? sizes.details.seenMm2 : CRUMB_MM2)) continue;
      for (const v of borderPoints(even.mesh, now, neighboursOf(even.mesh.indices, even.mesh.positions.length / 3), (u, v) => (u === a && v === b) || (u === b && v === a))) if (v >= here.points.length) done.add(nameOf([0, 1, 2].map((k) => even.mesh.positions[3 * v + k]!) as Vec3));
      ({ mesh, paint } = putBack(mesh, paint, here, { ...even.mesh, source: even.mesh.source.map((i) => here.mesh.source[i]!) }, now));
      return true;
    }
    return false;
  }
}
/**
 * The lines between colours made even near some places only (heal.ts): those `want` says yes to, by their points. `paint`: the colour of each
 * triangle, 255 for none. The mesh that comes back has the `source` of the one that came in.
 */
export function evenLines(mesh: Local, paint: Uint8Array, sizes: ColourLineSizes, along: AlongSizes | undefined, want: (points: readonly Vec3[]) => boolean): { mesh: Local; paint: Uint8Array; lines: number } {
  let lines = 0;
  for (const { a, b } of pairsOf(mesh, paint)) {
    const made = evenPair(mesh, paint, a, b, sizes, along, want);
    if (made) { ({ mesh, paint } = made); lines += made.at.length; }
  }
  return { mesh, paint, lines };
}
export const openSides = ({ indices, positions }: Local): number => neighboursOf(indices, positions.length / 3).reduce((sum, o) => sum + (o < 0 ? 1 : 0), 0);

/** Whether a patch of one of the two colours gets smaller or larger by more than `most` of it, or one of more than a `crumb` comes or goes, mm2. */
function shrinks(from: Local, was: Uint8Array, to: Local, now: Uint8Array, pair: readonly number[], most: number, crumb: number): boolean {
  const patches = (m: Local, of: Uint8Array): Map<number, number[]> => {
    const near = neighboursOf(m.indices, m.positions.length / 3), out = new Map<number, number[]>(pair.map((c) => [c, []]));
    for (const g of groupsOf(of, near, (c) => pair.includes(c))) out.get(of[g[0]!]!)!.push(g.reduce((s, t) => s + triangleArea(m.positions, m.indices, t), 0));
    for (const l of out.values()) l.sort((a, b) => b - a);
    return out;
  };
  const a = patches(from, was), b = patches(to, now);
  return pair.some((c) => { const u = a.get(c)!, v = b.get(c)!; return u.some((s, i) => s > crumb && Math.abs((v[i] ?? 0) - s) > most * s) || v.some((s, i) => s > crumb && !((u[i] ?? 0) > crumb / 2)); });
}

/**
 * The same, by the skin itself: whether a patch of one of the two colours loses more than `most` of it to the other, or takes more than that of its own size from it. A patch that hangs together by
 * a thread, the skin between two claws, may come apart into two or join another: by their sizes alone the whole edge of a sole stayed as it was.
 */
function loses(from: Local, was: Uint8Array, to: Local, now: Uint8Array, pair: readonly number[], most: number, crumb: number): boolean {
  const patch = new Int32Array(was.length).fill(-1), all: number[] = [], left: number[] = [], near = neighboursOf(from.indices, from.positions.length / 3);
  for (const g of groupsOf(was, near, (c) => pair.includes(c))) { for (const t of g) patch[t] = all.length; all.push(g.reduce((s, t) => s + triangleArea(from.positions, from.indices, t), 0)); left.push(0); }
  to.source.forEach((s, t) => { if (patch[s]! >= 0 && now[t] === was[s]) left[patch[s]!]! += triangleArea(to.positions, to.indices, t); });
  if (all.some((s, i) => s > crumb && s - left[i]! > most * s)) return true;
  // What one of them loses the other gets: a small patch may not grow by much either.
  const sum = (c: number, l: number[]): number => l.reduce((s, v, i) => s + (kindOf[i] === c ? v : 0), 0), kindOf: number[] = [];
  patch.forEach((i, t) => { if (i >= 0) kindOf[i] = was[t]!; });
  return pair.some((c, i) => { const mine = sum(c, all), o = pair[1 - i]!, got = sum(o, all) - sum(o, left); return mine > crumb && got > most * mine; });
}
/** The bits of a surface with a shade of their own, far from that of the filament colour they count as. */
function ownShades(mesh: Local, paint: Uint8Array, near: Int32Array, own: Uint8Array, colours: readonly Vec3[], { off, wideMm }: { off: number; wideMm: number }, { dotMm2, shadeMost, sameShade = SAME_SHADE }: ColourLineSizes): number[][] {
  const at = (t: number): Uint8Array => own.subarray(3 * t, 3 * t + 3), odd = Uint8Array.from(paint, (c, t) => (c !== NONE && far(at(t), colours[c]!) > off ? c : NONE));
  return groupsOf(odd, near, (c) => c !== NONE).filter((g) => {
    const area = g.map((t) => triangleArea(mesh.positions, mesh.indices, t)), all = area.reduce((q, v) => q + v, 0);
    let long = 0;
    for (const t of g) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || odd[o] !== odd[t]) long += sideOf(mesh, t, k); }
    if (all < dotMm2 || 2 * all < wideMm * long) return false;
    const usual = usualOf(g, area, at);
    return g.reduce((q, t, i) => q + (far(at(t), usual) <= shadeMost ? area[i]! : 0), 0) >= sameShade * all;
  });
}
/** The colour in the middle for red, green and blue, by area: a rim of other colours does not count in it. */
function usualOf(list: readonly number[], area: readonly number[], at: (t: number) => ArrayLike<number>): number[] {
  const all = area.reduce((q, v) => q + v, 0);
  return [0, 1, 2].map((k) => { const order = list.map((t, i) => ({ v: at(t)[k]!, w: area[i]! })).sort((a, b) => a.v - b.v); let left = all / 2; return (order.find((o) => (left -= o.w) <= 0) ?? order.at(-1)!).v; });
}
/** The triangles of the patches between `crumb` and `small` mm2 that lose more than `most` of their skin. */
function robbed(from: Local, was: Uint8Array, to: Local, now: Uint8Array, pair: readonly number[], most: number, crumb: number, small: number): Set<number> {
  const left = new Float64Array(was.length), out = new Set<number>();
  to.source.forEach((s, t) => { if (now[t] === was[s]) left[s]! += triangleArea(to.positions, to.indices, t); });
  for (const g of groupsOf(was, neighboursOf(from.indices, from.positions.length / 3), (c) => pair.includes(c))) {
    const all = g.reduce((q, t) => q + triangleArea(from.positions, from.indices, t), 0);
    if (all > crumb && all <= small && all - g.reduce((q, t) => q + left[t]!, 0) > most * all) for (const t of g) out.add(t);
  }
  return out;
}

/** The side in the middle of all of a line, by length. */
const usualSide = (points: readonly Vec3[]): number => { const sides = points.slice(1).map((q, i) => far(q, points[i]!)).sort((u, v) => u - v); return sides[sides.length >> 1] ?? 0; };
/** A line with teeth, or one that goes along small pieces of a picture: those are teeth all along it, however fine, and waves where a triangle ends. */
const toBeLaid = (points: readonly Vec3[], closed: boolean, sizes: ColourLineSizes, along?: AlongSizes): boolean => toothed(points, closed, sizes) || (!!along && usualSide(points) <= along.stepMm && points.slice(1).reduce((s, q, i) => s + far(q, points[i]!), 0) >= sizes.leastMm);

/** Step 4: what each triangle is shown as. `now.source` names the triangles of `mesh`. */
function repaint(mesh: Local, now: Local, paint: Uint8Array, first: Uint8Array, own: Uint8Array, blurred: Uint8Array, colours: readonly Vec3[], sizes: ColourLineSizes, moved: ReadonlySet<string>, creased: Uint8Array | null, dull: Uint8Array | null, kept: Uint8Array | null, by: { piece: Uint8Array; rgb: Uint8Array; mixed: Uint8Array; thin: ThinSizes | undefined; kind: (r: number, g: number, b: number) => number } | null): { source: Int32Array; repaintedMm2: number } {
  const n = paint.length, near = neighboursOf(now.indices, now.positions.length / 3), { positions: p, indices: x } = now, off = new Float64Array(n).fill(Infinity), other = new Uint32Array(n), todo: number[] = [];
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || paint[t] === NONE || paint[o] === NONE || paint[o] === paint[t]) continue;
    // Which colours are near, one bit each.
    other[t]! |= 1 << paint[o]!;
    if (off[t]) todo.push(t);
    off[t] = 0;
  }
  for (let i = 0; i < todo.length; i++) {
    const t = todo[i]!, m = middleOf(now, t);
    for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || paint[o] !== paint[t]) continue;
      const d = off[t]! + far(m, middleOf(now, o));
      // Large triangles: the one behind that on the line too.
      if ((d > sizes.blurMm && off[t]) || (d >= off[o]! - 1e-9 && (other[o]! | other[t]!) === other[o])) continue;
      off[o] = Math.min(off[o]!, d);
      other[o]! |= other[t]!;
      todo.push(o);
    }
  }
  const soft = by && sizes.softMm !== undefined ? sizes.softMm : Number.MAX_VALUE;
  const several = (s: number): boolean => !!by && mesh.source[s]! >= 0 && !!by.mixed[mesh.source[s]!];
  /** Whether it is part of the way to a colour near it: in the soft edge that a picture has between two. */
  const between = (t: number): boolean => {
    const s = now.source[t]!;
    return off[t]! <= soft && colours.some((c, i) => {
      if (!(other[t]! & (1 << i))) return false;
      const { s: way, aside } = along(own.subarray(3 * s, 3 * s + 3), colours[paint[t]!]!, c);
      return way > sizes.clean && aside <= sizes.offLine;
    });
  };
  // The same for the whole of a triangle that a line divided, and in shadow too: there a blend is darker than the way from one colour to the other.
  const blend = new Uint8Array(by?.thin ? first.length : 0);
  if (by?.thin) for (let t = 0; t < n; t++) if (paint[t] !== NONE && off[t]! <= soft && !blend[now.source[t]!]) {
    const c = own.subarray(3 * now.source[t]!, 3 * now.source[t]! + 3);
    if (between(t) || colours.some((o, i) => !!(other[t]! & (1 << i)) && hueBetween(c, colours[paint[t]!]!, o))) blend[now.source[t]!] = 1;
  }
  const blended = (t: number): boolean => (by?.thin ? !!blend[now.source[t]!] : between(t));
  /** Along the picture, one with light and shade or a soft edge on it stays as the picture shows it, but its one colour is a mean that nothing else should be shown in. */
  const lendsNot = (t: number): boolean => !!by && (several(now.source[t]!) || blended(t));
  /** A soft edge can be wider than `softMm`: what is on the way between two colours lends its own only to a patch that has nothing else, as a green iris between black and white. */
  const onWay = (t: number): boolean => { const c = own.subarray(3 * now.source[t]!, 3 * now.source[t]! + 3); return soft < Number.MAX_VALUE && off[t]! > soft && colours.some((o, i) => { if (!(other[t]! & (1 << i))) return false; const { s: way, aside } = along(c, colours[paint[t]!]!, o); return way > sizes.clean && aside <= sizes.offLine; }); };
  /** Beside skin that changed sides the picture still has the soft edge of the line that was there. */
  const beside = (t: number): boolean => moved.size > 0 && [0, 1, 2].some((k) => { const v = 3 * x[3 * t + k]!; return moved.has([p[v]!, p[v + 1]!, p[v + 2]!].join()); });
  /** Beside a line in a groove: the soft edge that the picture has there was no edge of either part. */
  const rim = new Uint8Array(n);
  if (creased && by) {
    const way = new Float64Array(n).fill(Infinity), ring: number[] = [];
    for (let t = 0; t < n; t++) if (off[t] === 0 && creased[now.source[t]!]) { way[t] = 0; rim[t] = 1; ring.push(t); }
    for (const t of ring) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || paint[o] !== paint[t]) continue;
      const d = way[t]! + far(middleOf(now, t), middleOf(now, o));
      if (d <= sizes.grooves!.edgeMm && d < way[o]! - 1e-9) { way[o] = d; rim[o] = 1; ring.push(o); }
    }
  }
  /** Such skin, and a piece that shows the picture itself only because of `softMm`: it can hold a little of the soft edge, so it lends its colour last. */
  const last = (t: number): boolean => (soft < Number.MAX_VALUE && !!by?.piece[now.source[t]!]) || onWay(t);
  const clean = (t: number): boolean => {
    const s = now.source[t]!;
    if (first[s] !== paint[t] || dull?.[s]) return false;
    if (kept?.[s]) return true;
    // Along the picture, only a piece has none: the triangle it is of has several colours. What the picture shows in one, stays as it shows it.
    // Away from its soft edge a piece may show the picture too, when its whole triangle counts as that filament: the speckled green of an iris became one flat brown.
    if (rim[t] && (several(s) || between(t) || onWay(t))) return false;
    if (by) return !by.piece[s] || (sizes.softMm !== undefined && off[t]! > soft && !beside(t) && mesh.source[s]! >= 0 && by.kind(by.rgb[3 * mesh.source[s]!]!, by.rgb[3 * mesh.source[s]! + 1]!, by.rgb[3 * mesh.source[s]! + 2]!) === paint[t]);
    // What was given a colour before has a clean one.
    if (off[t] === Infinity || mesh.source[s]! < -1) return true;
    if (blurred[s]) return false;
    return !between(t);
  };
  // The nearest clean skin of the same patch lends its colour, going outward from all of it at once. First without going over a sharp edge:
  // a claw and the sole under it are one filament, but the sole has its own shade, and the claw's would run down onto it.
  const sharp = sharpIn(now, sizes.foldDeg);
  const lends = new Int32Array(n).fill(-1), dirty: number[] = [];
  const lenders: number[] = [], late: number[] = [];
  for (let t = 0; t < n; t++) if (paint[t] !== NONE) { if (clean(t)) { lends[t] = now.source[t]!; if (!lendsNot(t)) (last(t) ? late : lenders).push(t); } else dirty.push(t); }
  // Clean skin that lends last lets the colour of other skin pass over it.
  const waits = new Uint8Array(n), brings = lends.slice(), start = lenders.slice();
  for (const t of late) { waits[t] = 1; brings[t] = -1; }
  for (const [over, from] of [[false, lenders], [true, lenders], [false, late], [true, late]] as const) {
    if (from === late) for (const t of late) if (brings[t]! < 0) brings[t] = lends[t]!;
    for (let ring = from.slice(); ring.length;) {
      const next: number[] = [];
      for (const t of ring) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || brings[o]! >= 0 || paint[o] !== paint[t] || (!over && sharp(t, o))) continue;
        brings[o] = brings[t]!;
        if (!waits[o]) lends[o] = brings[t]!;
        next.push(o);
        lenders.push(o);
      }
      ring = next;
    }
  }
  // Skin shut in by what shows the picture: the clean colour of its patch passes over that too, before a blend of the soft edge is put all over it.
  if (by && sizes.hold && late.length) {
    const lent = new Set(late.map((t) => now.source[t]!)), reached = new Int32Array(n).fill(-1), ring = start;
    if (dirty.some((t) => lent.has(lends[t]!))) {
      for (const t of ring) reached[t] = now.source[t]!;
      for (const t of ring) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && reached[o]! < 0 && paint[o] === paint[t]) { reached[o] = reached[t]!; ring.push(o); } }
      for (const t of dirty) if (lent.has(lends[t]!) && reached[t]! >= 0) lends[t] = reached[t]!;
    }
  }
  // Where one filament has two shades beside each other, a pale claw flush with a darker sole, the nearest may be the wrong one: skin
  // that is clearly more like another shade its patch touches takes that. One triangle stands for all of nearly the same colour.
  const isDirty = new Uint8Array(n), unlikeOwn = (a: number, b: number): number => far(own.subarray(3 * a, 3 * a + 3), own.subarray(3 * b, 3 * b + 3));
  for (const t of dirty) isDirty[t] = 1;
  for (const list of groupsOf(Uint8Array.from(paint, (c, t) => (isDirty[t] ? c : NONE)), near, (c) => c !== NONE)) {
    const shades = new Map<number, number>();
    for (const t of list) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || isDirty[o] || paint[o] !== paint[t]) continue;
      // A pattern in one filament, as on a sole, has a shade of its own all the same.
      if (by?.thin ? blended(o) || last(o) : lendsNot(o)) continue;
      const q = now.source[o]!, key = (own[3 * q]! >> 4) * 256 + (own[3 * q + 1]! >> 4) * 16 + (own[3 * q + 2]! >> 4);
      if (!shades.has(key)) shades.set(key, q);
    }
    if (shades.size > 1) for (const t of list) {
      // What came over from the other side of a line looks like the colour it had there, and shadow like another shade: it takes the clean one.
      if (lends[t]! < 0 || dull?.[now.source[t]!] || (first[now.source[t]!] !== paint[t] && beside(t))) continue;
      let off = unlikeOwn(now.source[t]!, lends[t]!) - sizes.shadeMost;
      for (const q of shades.values()) { const d = unlikeOwn(now.source[t]!, q); if (d < off) [off, lends[t]] = [d, q]; }
    }
  }
  // What came over from the other side takes the nearest that looks as its patch mostly does: beside the old line the picture is a mix of both.
  if (moved.size) {
    const from = new Int32Array(n).fill(-1), start: number[] = [], came = (t: number): boolean => paint[t] !== NONE && first[now.source[t]!] !== paint[t] && beside(t);
    for (const g of groupsOf(paint, near, (c) => c !== NONE)) {
      if (!g.some(came)) continue;
      const mean = [0, 0, 0], can = g.filter((t) => lends[t] === now.source[t] && !lendsNot(t));
      let all = 0;
      for (const t of can) { const mm2 = triangleArea(p, x, t); all += mm2; for (let k = 0; k < 3; k++) mean[k]! += mm2 * own[3 * now.source[t]! + k]!; }
      for (const t of can) if (far(own.subarray(3 * now.source[t]!, 3 * now.source[t]! + 3), mean.map((v) => v / all)) <= sizes.shadeMost) { from[t] = now.source[t]!; start.push(t); }
    }
    for (const t of start) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && from[o]! < 0 && paint[o] === paint[t]) { from[o] = from[t]!; start.push(o); } }
    for (const t of dirty) if (from[t]! >= 0 && came(t)) lends[t] = from[t]!;
  }
  // A patch without any that has one shade nearly all over takes that: a pink sole is on the way from red to cream, but it is no soft edge, and the red of a dress is not its colour.
  if (by && sizes.grooves && dirty.some((t) => lends[t]! < 0)) for (const g of groupsOf(paint, near, (c) => c !== NONE)) {
    const without = g.filter((t) => isDirty[t] && lends[t]! < 0), its = without.length ? g.filter((t) => first[now.source[t]!] === paint[t]) : [];
    if (!its.length) continue;
    const area = its.map((t) => triangleArea(p, x, t)), all = area.reduce((q, v) => q + v, 0), at = (t: number): Uint8Array => own.subarray(3 * now.source[t]!, 3 * now.source[t]! + 3), usual = usualOf(its, area, at);
    if (its.reduce((q, t, i) => q + (far(at(t), usual) <= sizes.shadeMost / 2 ? area[i]! : 0), 0) < (sizes.sameShade ?? SAME_SHADE) * all) continue;
    let like = -1, least = sizes.shadeMost / 2;
    for (const t of its) { const m = Math.max(mesh.source[now.source[t]!]!, likeOf(mesh.source[now.source[t]!]!)), d = far(by.rgb.subarray(3 * m, 3 * m + 3), usual); if (d < least) [like, least] = [now.source[t]!, d]; }
    // No triangle has just this shade: the picture itself has it.
    for (const t of without) if (like >= 0) lends[t] = like; else if (first[now.source[t]!] === paint[t]) lends[t] = now.source[t]!;
  }
  // A patch without any, such as a highlight of a few triangles: what looks most like its colour, on the patch itself or anywhere.
  const best = new Map<number, number>();
  const unlike = (s: number, c: number): number => { const m = Math.max(mesh.source[s]!, likeOf(mesh.source[s]!)); return by?.piece[s] ? far(by.rgb.subarray(3 * m, 3 * m + 3), colours[c]!) + 1000 : far(own.subarray(3 * s, 3 * s + 3), colours[c]!) + (blurred[s] || several(s) ? (sizes.softMm === undefined ? 1000 : sizes.shadeMost) : 0); };
  if (dirty.some((t) => lends[t]! < 0)) for (let s = 0; s < first.length; s++) { const c = first[s]!; if (c !== NONE && (!best.has(c) || unlike(s, c) < unlike(best.get(c)!, c))) best.set(c, s); }
  // Along the picture the nearest of those that look like it well enough. A choice is kept by the triangles that skin looks like (`packChoice`): a bit of
  // one eye that looked like the other was cut off with that one, which then stood out too far to get its flat back.
  if (by && best.size) {
    const good = new Map<number, number[]>();
    for (let s = 0; s < first.length; s++) { const b = best.get(first[s]!); if (b !== undefined && !blend[s] && unlike(s, first[s]!) <= unlike(b, first[s]!) + sizes.shadeMost) (good.get(first[s]!) ?? good.set(first[s]!, []).get(first[s]!)!).push(s); }
    // By a tree of their middles: there can be thousands of such patches, and hundreds of thousands to lend.
    const trees = new Map<number, TriTree>(), nearestGood = (c: number, m: Vec3): number => {
      const list = good.get(c);
      if (!list) return -1;
      const tree = trees.get(c) ?? new TriTree(Float32Array.from(list.flatMap((s) => middleOf(mesh, s))), Uint32Array.from({ length: 3 * list.length }, (_, i) => Math.floor(i / 3)));
      trees.set(c, tree);
      // Two may be as near: the first of them.
      const r = tree.nearest(...m) * (1 + 1e-6) + 1e-5;
      let nearest = -1, least = Infinity;
      tree.query(m[0] - r, m[1] - r, m[2] - r, m[0] + r, m[1] + r, m[2] + r, (i) => { const s = list[i]!, d = far(m, middleOf(mesh, s)); if (d < least || (d === least && s < nearest)) [nearest, least] = [s, d]; });
      return nearest;
    };
    for (const patch of groupsOf(Uint8Array.from(paint, (c, t) => (isDirty[t] && lends[t]! < 0 ? c : NONE)), near, (c) => c !== NONE)) {
      const nearest = nearestGood(paint[patch[0]!]!, middleOf(now, patch[0]!));
      if (nearest >= 0) for (const t of patch) lends[t] = nearest;
    }
  }
  const source = Int32Array.from(now.source, (s) => mesh.source[s]!), model = (s: number): number => Math.max(mesh.source[s]!, likeOf(mesh.source[s]!));
  let repaintedMm2 = 0;
  for (const t of dirty) {
    const from = lends[t]! >= 0 ? lends[t]! : best.get(paint[t]!);
    if (from === undefined || model(from) === model(now.source[t]!)) continue;
    source[t] = madeLike(model(from));
    repaintedMm2 += triangleArea(p, x, t);
  }
  if (by?.thin) {
    const pictured = new Uint8Array(3 * n), shown = new Uint8Array(3 * n), meanOf = (s: number): Uint8Array => { const m = Math.max(s, likeOf(s)); return by.rgb.subarray(3 * m, 3 * m + 3); };
    for (let t = 0; t < n; t++) if (paint[t] !== NONE) { const s = now.source[t]!; pictured.set(own.subarray(3 * s, 3 * s + 3), 3 * t); shown.set(source[t]! < -1 ? meanOf(source[t]!) : pictured.subarray(3 * t, 3 * t + 3), 3 * t); }
    thinBits(now, near, shown, pictured, Uint8Array.from(source, (s) => (s < -1 ? 1 : 0)), by.thin, (t, o) => {
      // Beside a soft edge the picture itself goes on: the mean of a blend is a colour that nothing else should be shown in.
      const soft = source[o]! >= 0 && (blended(o) || onWay(o));
      source[t] = soft ? mesh.source[now.source[t]!]! : source[o]! < -1 ? source[o]! : madeLike(source[o]!);
      shown.set(soft ? pictured.subarray(3 * t, 3 * t + 3) : meanOf(source[t]!), 3 * t);
      // Only within a filament, or to the one that the picture shows all over a triangle: a thin line that was kept whole before it was laid even would be left in dashes.
    }, (t, o) => paint[o] !== NONE && (paint[t] === paint[o] || (!by.piece[now.source[t]!] && first[now.source[t]!] === paint[o])));
  }
  return { source, repaintedMm2 };
}

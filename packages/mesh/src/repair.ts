/**
 * Makes a part whole again where a cut went through it: new skin carries on the curve of the surface around, over the cut faces and a
 * narrow strip beside them, so that no line stays. Everything further away keeps its shape and its triangles.
 */
import { checkMesh } from './check';
import { concat, prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { DrawnLoop } from './loop';
import { carried, type CarrySizes } from './carry';
import { closeOver, onePlace, type RebuildSizes } from './rebuild';
import { neighboursOf } from './regions';
import { connect, edges, triangleArea, volume } from './topology';
import { PointTree } from './nearPoint';
import { toTriangle, TriTree } from './tree';
import { likeOf, madeLike, MeshError, type MeshHealth, type TriMesh, type Vec3 } from './types';

export interface RepairSizes {
  /** Which of the places that `findScars` gives. */
  places: readonly number[];
  /** How wide the strip around a cut face is that is made new with it, mm. */
  aroundMm: number;
}
export interface RepairResult { mesh: Local; /** Can be less than nothing: a bump goes too. */ addedMm3: number; newTriangles: number; /** Of an area made smooth: what was chosen, before the strip around it, mm2. */ areaMm2?: number }

/** More triangles than this would only make it slow: the new skin is smooth. */
const MOST_TRIANGLES = 8000;
/** Shaped again this often, as the size of its triangles settles. */
const ROUNDS = 4;

/** Dividing long triangles beside a cut stops at this many more: such a strip is far too narrow for its model. */
const MOST_DIVIDED = 400_000;
/** New skin further from the old than this share of the size of its place is no carrying on. */
const FURTHEST = 0.6;
/** A part that would lose more than this share is not being made whole. */
const MOST_LOST = 0.05;

/** Cut faces smaller than this are crumbs of a cut beside them: no place of their own, and made new with the strip they lie in. */
const CRUMB_MM2 = 0.05;

/** One place where something was cut off. `floor`: the part stands on it. `base`: the floor, or what rises from it, such as the sides of a solid base. */
export interface Scar { face: TriMesh; centre: Vec3; areaMm2: number; floor: boolean; base: boolean }

/** The triangles of each place, the largest place first. A floor is a place of its own also where another cut runs into it. */
function scarTriangles({ positions: p, indices: x, source }: Local): { triangles: number[]; area: number; floor: boolean; base: boolean }[] {
  let low = Infinity;
  for (let v = 2; v < p.length; v += 3) low = Math.min(low, p[v]!);
  const kind = Uint8Array.from(source, (s, t) => {
    if (s !== -1) return 0;
    // Flat on the plate, to the rounding of its numbers.
    return [0, 1, 2].every((k) => p[3 * x[3 * t + k]! + 2]! - low < 0.005) ? 2 : 1;
  });
  const near = neighboursOf(x, p.length / 3), out: { triangles: number[]; area: number; floor: boolean; base: boolean }[] = [], first = kind.slice();
  for (let t = 0; t < source.length; t++) {
    const mine = kind[t]!;
    if (!mine) continue;
    const triangles = [t];
    let base = mine === 2;
    kind[t] = 0;
    for (const u of triangles) for (let k = 0; k < 3; k++) {
      const o = near[3 * u + k]!;
      if (o >= 0 && first[o] === 2) base = true;
      if (o < 0 || kind[o] !== mine) continue;
      kind[o] = 0;
      triangles.push(o);
    }
    const area = triangles.reduce((n, u) => n + triangleArea(p, x, u), 0);
    if (area >= CRUMB_MM2) out.push({ triangles, area, floor: mine === 2, base });
  }
  return out.sort((a, b) => b.area - a.area || a.triangles[0]! - b.triangles[0]!);
}

/** The places where something was cut off a part, the largest first. The same part always gives the same list. */
export function findScars(part: Local): Scar[] {
  const { positions: p, indices: x } = part;
  return scarTriangles(part).map(({ triangles, area, floor, base }) => {
    const centre: Vec3 = [0, 0, 0], positions = new Float32Array(9 * triangles.length);
    triangles.forEach((t, i) => {
      const a = triangleArea(p, x, t) / (area || 1);
      for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
        const v = (positions[9 * i + 3 * c + k] = p[3 * x[3 * t + c]! + k]!);
        centre[k]! += (a * v) / 3;
      }
    });
    return { face: { positions, indices: Uint32Array.from({ length: 3 * triangles.length }, (_, i) => i) }, centre, areaMm2: area, floor, base };
  });
}

/** `colours`: red, green and blue of every triangle of the original. */
export function repairPart(engine: Engine, part: Local, { aroundMm, places }: RepairSizes, colours?: Uint8Array | null): RepairResult {
  const scars = scarTriangles(part), mark = new Uint8Array(part.source.length);
  if (!places.length || places.some((i) => !scars[i])) throw new MeshError('bad-pick', 'The place to fill is no longer there.');
  scars.forEach(({ triangles }, i) => { for (const t of triangles) mark[t] = places.includes(i) ? FILL : KEEP; });
  return renew(engine, part, finer({ ...part, mark }, aroundMm), aroundMm, MOST_LOST, (patch) => patch.result(colours), 'this cut');
}

/** A spot to be made smooth: around the middle of a triangle of the part. */
export interface SmoothSpot { triangle: number; radiusMm: number }
/** Of the radius of a spot this much is made new whatever it was; the rest blends into the surface around. */
const CORE = 0.65;
/** A bump that goes may take this much of the part along. */
const MOST_SMOOTHED = 0.25;

/** The surface around the middle of a triangle, as far as it hangs together within a distance. */
export function spotAround({ positions: p, indices: x }: TriMesh, { triangle, radiusMm }: SmoothSpot, neighbours?: Int32Array): { centre: Vec3; triangles: number[] } {
  if (!(triangle >= 0 && 3 * triangle < x.length)) throw new MeshError('bad-pick', 'The spot to make smooth is no longer there.');
  const near = neighbours ?? neighboursOf(x, p.length / 3), centre = [0, 1, 2].map((k) => (p[3 * x[3 * triangle]! + k]! + p[3 * x[3 * triangle + 1]! + k]! + p[3 * x[3 * triangle + 2]! + k]!) / 3) as Vec3, triangles = [triangle], seen = new Set(triangles);
  for (const t of triangles) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!;
    if (o < 0 || seen.has(o) || toTriangle(p, 3 * x[3 * o]!, 3 * x[3 * o + 1]!, 3 * x[3 * o + 2]!, ...centre) > radiusMm * radiusMm) continue;
    seen.add(o);
    triangles.push(o);
  }
  return { centre, triangles };
}

/**
 * Makes spots of the surface smooth: bumps, dents and scribbles go, and the surface around is carried on over them. `keepColours`: what
 * was painted there stays, instead of taking the colours from around the spot. `stay`: a 1 for each triangle that is left as it is, as
 * beyond a fold (`staysOf`). `kept`: those of the divided part that stay as well.
 */
export function smoothSpots(engine: Engine, part: Local, { spots, keepColours, stay, kept }: { spots: readonly SmoothSpot[]; keepColours: boolean; stay?: ArrayLike<number>; kept?: Kept }, colours?: Uint8Array | null): RepairResult {
  if (!spots.length) throw new MeshError('bad-pick', 'Choose a spot to make smooth.');
  // Cut faces stay as they are.
  const mark = Uint8Array.from(part.source, (s, t) => (s === -1 || stay?.[t] ? KEEP : 0)), near = neighboursOf(part.indices, part.positions.length / 3), around = (1 - CORE) * Math.min(...spots.map((s) => s.radiusMm));
  const centres = spots.map((s) => {
    const { centre, triangles } = spotAround(part, { ...s, radiusMm: CORE * s.radiusMm }, near);
    for (const t of triangles) if (mark[t] !== KEEP) mark[t] = FILL;
    return { centre, most: CORE * s.radiusMm };
  });
  if (!mark.includes(FILL) && stay) throw new MeshError('bad-pick', 'There is only a fold or a protected place here. Choose a spot beside it, or turn off “Stop at folds and colours”.');
  if (!mark.includes(FILL)) throw new MeshError('bad-pick', 'That is a face made by a cut. Click on the surface of the model itself.');
  // Only now are the triangles small enough to say which lie within.
  const fine = finer({ ...part, mark }, around), { positions: p, indices: x } = fine, hard = kept?.(fine);
  fine.mark.forEach((m, t) => {
    if (m === FILL && !centres.some(({ centre, most }) => Math.hypot(...centre.map((c, k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3 - c)) <= most)) fine.mark[t] = 0;
    if (hard?.[t]) fine.mark[t] = KEEP;
  });
  if (hard && !fine.mark.includes(FILL)) throw new MeshError('bad-pick', 'All of this place is protected.');
  return renew(engine, part, fine, around, MOST_SMOOTHED, (patch) => patch.result(colours, keepColours), 'this spot');
}

/** A loop drawn on the screen around a place: where the view is from, and the way from there through each point of the loop, both in the part's own place. */
export interface SmoothLoop { eye: Vec3; ways: readonly Vec3[] }

/**
 * Makes an area of the surface smooth: it is made new, carried on from the surface around it, and a strip around it blends in. For a long
 * rough place, such as a crease along an ear, where round spots would also take what lies beside it. The area is what is seen inside a
 * `loop` drawn around it, or, without a loop, the triangles `chosen` (a 1 for each). `keepColours`: what was painted there stays.
 *
 * A loop is looked at again after the triangles under it are divided: on a model of large triangles, such as a box, only what lies in
 * the loop is made new, not the whole of each triangle it touches. Triangles in `chosen` are taken whole, as they were asked for.
 */
export function smoothArea(engine: Engine, part: Local, { chosen, loop, keepColours, stay, kept }: { chosen?: ArrayLike<number>; loop?: SmoothLoop; keepColours: boolean; stay?: ArrayLike<number>; kept?: Kept }, colours?: Uint8Array | null): RepairResult {
  // Cut faces stay as they are, under a loop too.
  const marked = loop ? underLoop(part, loop, stay, undefined, kept) : { ...part, mark: Uint8Array.from(part.source, (s, t) => (s === -1 || stay?.[t] ? KEEP : chosen?.[t] ? FILL : 0)) };
  if (!marked.mark.includes(FILL)) throw new MeshError('bad-pick', loop ? 'Draw around a place on the surface of the model itself, not on a face made by a cut.' : 'None of these places is on the surface of the model itself any more, so nothing was made smooth.');
  const areaMm2 = filled(marked), around = stripAround(areaMm2);
  return { ...renew(engine, part, finer(marked, around), around, MOST_SMOOTHED, (patch) => patch.result(colours, keepColours), 'this area'), areaMm2 };
}

/**
 * Rebuilds a crumpled place under a loop: it is taken out with all that is folded into it, and a smooth surface grows over it from the healthy
 * one around. `stay`: folds and lines between colours beside the place, a 1 for each triangle; they stay, but those in the place go with it.
 * `kept`: triangles of the divided part that stay even in the place.
 * `folded`: a 1 for each point on a fold: beside the others the new skin goes on smoothly from what stays. `kinds`: which colour each triangle of the original has, as a number: each colour that comes to the place goes on into it, and no other.
 */
export function rebuildArea(engine: Engine, part: Local, { loop, sizes, stay, kept, folded }: { loop: SmoothLoop; sizes: RebuildSizes; stay?: ArrayLike<number>; kept?: Kept; folded?: ArrayLike<number> }, colours?: Uint8Array | null, kinds?: ((source: number) => number) | null): RepairResult {
  const { mark, ...fine } = underLoop(part, loop, stay, sizes, kept), hard = kept?.(fine);
  if (!mark.includes(FILL)) throw new MeshError('bad-pick', kept ? 'All of this place is protected.' : 'Draw around a place on the surface of the model itself, not on a face made by a cut.');
  const { gone, skin } = closeOver(fine, mark.map((m) => (m === FILL ? 1 : 0)), (t) => fine.source[t] === -1 || !!hard?.[t], (t) => mark[t] === KEEP, sizes), indices: number[] = [], source: number[] = [], marks: number[] = [];
  gone.forEach((yes, t) => {
    if (yes) return;
    indices.push(fine.indices[3 * t]!, fine.indices[3 * t + 1]!, fine.indices[3 * t + 2]!);
    source.push(fine.source[t]!);
    marks.push(mark[t] === KEEP ? KEEP : 0);
  });
  for (const f of skin) { indices.push(...f); source.push(madeLike(0)); marks.push(FILL); }
  const open: Marked = { positions: fine.positions, indices: Uint32Array.from(indices), source: Int32Array.from(source), mark: Uint8Array.from(marks) }, areaMm2 = filled(open), around = stripAround(areaMm2);
  return { ...renew(engine, part, finer(open, around), around, MOST_SMOOTHED, (patch) => patch.result(colours, false, kinds), 'this place', { folded, colourShare: sizes.colourShare, carry: sizes.carry }), areaMm2 };
}

/**
 * What `smoothArea` would make new under a loop, to be shown before it is done: the very triangles, each with its own three points, how
 * much they cover and where their middle is. Null when nothing of the surface is under the loop. Both go the same way to it, so what is
 * shown is what is made smooth.
 */
export function loopArea(part: Local, loop: SmoothLoop, stay?: ArrayLike<number>, whole?: RebuildSizes, kept?: Kept): { positions: Float32Array; indices: Uint32Array; areaMm2: number; centre: Vec3; /** Of a place to be rebuilt: folds that end in it and go on outside. */ foldsIn?: number } | null {
  const { positions: p, indices: x, mark, foldsIn } = underLoop(part, loop, stay, whole, kept), chosen: number[] = [];
  mark.forEach((m, t) => { if (m === FILL) chosen.push(t); });
  if (!chosen.length) return null;
  const positions = new Float32Array(9 * chosen.length), centre: Vec3 = [0, 0, 0];
  let areaMm2 = 0;
  chosen.forEach((t, i) => {
    const a = triangleArea(p, x, t);
    areaMm2 += a;
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) centre[k]! += (a * (positions[9 * i + 3 * c + k] = p[3 * x[3 * t + c]! + k]!)) / 3;
  });
  // Triangles of no size have no say in where the middle is; with nothing but those, it is the middle of their points.
  if (areaMm2 > 0) for (let k = 0; k < 3; k++) centre[k]! /= areaMm2;
  else for (let k = 0; k < 3; k++) centre[k] = positions.reduce((n, v, i) => (i % 3 === k ? n + v : n), 0) / (3 * chosen.length);
  return { positions, indices: Uint32Array.from({ length: 3 * chosen.length }, (_, i) => i), areaMm2, centre, ...(foldsIn !== undefined && { foldsIn }) };
}
/** Which triangles of a part, however it was divided, are protected (`Protection.faces`). */
export type Kept = (part: TriMesh) => ArrayLike<number>;
/** The strip around an area that blends in, mm: at least and at most. */
const AREA_STRIP_MM = [0.5, 5] as const;
/** Dividing under a loop halves the longest triangles each time; a box of 10 m is down to a quarter of a millimetre well before this. */
const MOST_HALVINGS = 24;

/** The area of the faces to be made new, mm2. */
function filled({ positions, indices, mark }: Marked): number {
  let area = 0;
  mark.forEach((m, t) => { if (m === FILL) area += triangleArea(positions, indices, t); });
  return area;
}
/** The strip around an area that blends in: as wide as around a round spot of the same size. */
function stripAround(areaMm2: number): number {
  return Math.min(AREA_STRIP_MM[1], Math.max(AREA_STRIP_MM[0], (Math.sqrt(areaMm2 / Math.PI) * (1 - CORE)) / CORE));
}

/**
 * The part with what is seen inside a loop marked to be made new, its triangles divided there until they are small beside the loop and its
 * strip. Nothing moves, and nothing far from the loop is divided. The one way from a loop to an area: for showing it and for making it new.
 * `whole`: one place to be rebuilt (`onePlace`): folds that lie in it go too.
 */
function underLoop(part: Local, { eye, ways }: SmoothLoop, stay?: ArrayLike<number>, whole?: RebuildSizes, kept?: Kept): Marked & { foldsIn?: number } {
  const view = new DrawnLoop(eye, ways), tree = new TriTree(part.positions, part.indices);
  // Marked while dividing: what has to be small. To begin with what is seen first through the loop, however large and wherever its middle is.
  // Cut faces stay as they are.
  let fine: Marked = { ...part, mark: Uint8Array.from(part.source, (s, t) => (s === -1 || stay?.[t] ? KEEP : 0)) };
  for (const t of view.first(tree)) if (fine.mark[t] !== KEEP) fine.mark[t] = FILL;
  for (let round = 0; ; round++) {
    // Dividing moves nothing, so the tree of the part as it came still says what is hidden. Pits can wait until the triangles are small.
    const { positions: p, indices: x, mark } = fine, seen = view.seen(fine, tree, { pitRounds: 0 });
    let area = 0, longest = 0;
    for (let t = 0; t < mark.length; t++) {
      if (mark[t] === KEEP) continue;
      if (seen[t]) area += triangleArea(p, x, t);
      // Of a triangle that was under the loop, the pieces that still are.
      mark[t] = seen[t] || (mark[t] === FILL && view.touches(fine, t)) ? FILL : 0;
      if (mark[t] === FILL) for (let k = 0; k < 3; k++) {
        const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
        longest = Math.max(longest, Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!));
      }
    }
    // As small as `finer` wants them for an area of this size. While they are large the area is a guess; it settles as they get smaller.
    const around = stripAround(area), small = Math.max(around / 2, Math.sqrt(area) / 60);
    if (longest <= small || round >= MOST_HALVINGS) break;
    fine = finer(fine, around, Math.max(small, longest / 2));
  }
  // Only now are the triangles small enough to say which lie within.
  const seen = view.seen(fine, tree), hard = kept?.(fine);
  if (hard) for (let t = 0; t < fine.mark.length; t++) if (hard[t]) fine.mark[t] = KEEP;
  if (whole) {
    const own = (t: number): boolean => fine.source[t] !== -1 && !hard?.[t], { on: one, foldsIn, enter } = onePlace(fine, seen.map((v, t) => (v && own(t) ? 1 : 0)), (t) => own(t) && view.touches(fine, t), (t) => fine.mark[t] === KEEP && own(t), whole);
    fine.mark.forEach((m, t) => { if (one[t]) fine.mark[t] = FILL; else if (m !== KEEP) fine.mark[t] = 0; });
    letGo(fine, enter, (t) => own(t), stripAround(filled(fine)));
    return { ...fine, foldsIn };
  }
  fine.mark.forEach((m, t) => { if (m !== KEEP) fine.mark[t] = seen[t] ? FILL : 0; });
  return fine;
}

/** A fold that comes into the place blends into what is new, as the skin on both sides of it does: held up to the edge, a tongue of it would stand there. */
function letGo({ positions: p, indices: x, mark }: Marked, enter: readonly number[], own: (t: number) => boolean, far: number): void {
  if (!enter.length) return;
  const points = new Map<number, number[]>();
  mark.forEach((m, t) => { if (m === KEEP && own(t)) for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!, l = points.get(v); if (l) l.push(t); else points.set(v, [t]); } });
  for (const from of enter) {
    const a = 3 * x[3 * from]!, near = (v: number): boolean => Math.hypot(p[3 * v]! - p[a]!, p[3 * v + 1]! - p[a + 1]!, p[3 * v + 2]! - p[a + 2]!) < far, walk = [from], seen = new Set(walk);
    for (const t of walk) for (let k = 0; k < 3; k++) if (near(x[3 * t + k]!)) for (const o of points.get(x[3 * t + k]!) ?? []) if (!seen.has(o)) { seen.add(o); walk.push(o); }
    for (const t of walk) if (mark[t] === KEEP) mark[t] = 0;
  }
}

/** Makes the marked faces and the strip around them new, and checks what comes out. */
function renew(engine: Engine, part: Local, marked: Marked, aroundMm: number, mostLost: number, read: (patch: Patch) => Local, what: string, fresh?: { folded?: ArrayLike<number>; colourShare: number; carry: CarrySizes }): RepairResult {
  const patch = new Patch(marked, aroundMm, fresh);
  for (let k = 0; k < ROUNDS; k++) {
    patch.even();
    patch.shape();
    if (patch.strays()) throw new MeshError('cut-failed', `The surface around ${what} does not show what was there. Try another size.`);
  }
  const mesh = connect(read(patch)) as Local, was = volume(part), now = volume(mesh);
  const crossed = (h: MeshHealth): number => h.issues.find((i) => i.kind === 'self-intersecting')?.count ?? 0;
  // What did not change crosses as often as before, so a look at the new skin is enough; the whole is compared only when it crosses something.
  const after = checkMesh(engine, mesh, (s) => s <= -2), worse = (): boolean => crossed(after) > 0 && crossed(checkMesh(engine, mesh)) > crossed(checkMesh(engine, part));
  if (!after.ready || after.shells !== edges(connect(part).indices).shells || worse()) throw new MeshError('cut-failed', `The surface around ${what} does not show what was there: carried on, it would run into the part itself.`);
  if (now < (1 - mostLost) * was) throw new MeshError('cut-failed', `The part would get much smaller: it would lose ${Math.round(100 * (1 - now / was))} %. It may be too thin here, or too much of it is missing. Try a smaller size.`);
  return { mesh, addedMm3: now - was, newTriangles: patch.count };
}

/** Faces to be made new, and cut faces that stay. */
const FILL = 1, KEEP = 2;
type Marked = Local & { mark: Uint8Array };

/** How far each point is from a face to be filled, along the edges, up to `most`; further ones are infinite. Points of cut faces that stay do not count. */
function fromCut({ positions: p, indices: x, mark }: Marked, most: number): Float64Array {
  const far = new Float64Array(p.length / 3).fill(Infinity), first = new Int32Array(p.length / 3).fill(-1), next = new Int32Array(x.length), queue: number[] = [], stays = new Uint8Array(p.length / 3);
  for (let h = 0; h < x.length; h++) {
    next[h] = first[x[h]!]!;
    first[x[h]!] = h;
    if (mark[(h / 3) | 0] === KEEP) stays[x[h]!] = 1;
  }
  for (let h = 0; h < x.length; h++) if (mark[(h / 3) | 0] === FILL && far[x[h]!] && !stays[x[h]!]) {
    far[x[h]!] = 0;
    queue.push(x[h]!);
  }
  for (let i = 0; i < queue.length; i++) {
    const v = queue[i]!;
    for (let h = first[v]!; h >= 0; h = next[h]!) for (let k = 1; k < 3; k++) {
      const w = x[h - (h % 3) + ((h + k) % 3)]!, d = far[v]! + Math.hypot(p[3 * v]! - p[3 * w]!, p[3 * v + 1]! - p[3 * w + 1]!, p[3 * v + 2]! - p[3 * w + 2]!);
      if (!stays[w] && d < far[w]! - 1e-9 && d < most) {
        far[w] = d;
        queue.push(w);
      }
    }
  }
  return far;
}

/**
 * The same surface with small triangles beside the cut faces: a long one would take the new skin far beyond its strip. Triangles are only
 * ever halved across their longest side, so that they do not get thinner, and the dividing comes to an end. `longest`: the longest side
 * that is left there.
 */
function finer(part: Marked, around: number, longest = Math.max(around / 2, Math.sqrt(filled(part)) / 60)): Marked {
  const { positions: p, indices: x, source, mark } = part;
  // Most of a large model is far from the place: only the piece around it is gone through, unless the dividing runs out of that piece.
  const far = fromCut(part, 4 * (around + longest)), near: number[] = [];
  for (let t = 0; t < source.length; t++) if ([0, 1, 2].some((k) => far[x[3 * t + k]!]! < Infinity)) near.push(t);
  if (2 * near.length > source.length) return divide(part, around, longest, false)!.mesh;
  // Points keep their order too: it decides which of two sides of one length is halved.
  const corners = near.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!]), old = [...new Set(corners)].sort((a, b) => a - b), own = new Map(old.map((v, i) => [v, i])), indices = Uint32Array.from(corners, (v) => own.get(v)!);
  const piece = divide({ positions: Float32Array.from(old.flatMap((v) => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!])), indices, source: Int32Array.from(near, (t) => source[t]!), mark: Uint8Array.from(near, (t) => mark[t]!) }, around, longest, true);
  if (!piece) return divide(part, around, longest, false)!.mesh;
  // Put back as if the whole had been gone through, triangle by triangle and corner by corner: choices are kept by the number of a triangle.
  const { mesh: q, origin } = piece, n = p.length / 3, total = source.length - near.length + origin.length;
  const out: Marked = { positions: new Float32Array(p.length + q.positions.length - 3 * old.length), indices: new Uint32Array(3 * total), source: new Int32Array(total), mark: new Uint8Array(total) };
  out.positions.set(p);
  out.positions.set(q.positions.subarray(3 * old.length), p.length);
  for (let t = 0, at = 0, i = 0, u = 0; t < source.length; t++) {
    if (near[i] !== t) {
      const first = origin.length > near.length ? longestFrom(p, x, t) : 0;
      for (let k = 0; k < 3; k++) out.indices[3 * at + k] = x[3 * t + ((first + k) % 3)]!;
      out.source[at] = source[t]!;
      out.mark[at++] = mark[t]!;
      continue;
    }
    for (; origin[u] === i; u++) {
      for (let k = 0; k < 3; k++) { const v = q.indices[3 * u + k]!; out.indices[3 * at + k] = v < old.length ? old[v]! : n + v - old.length; }
      out.source[at] = q.source[u]!;
      out.mark[at++] = q.mark[u]!;
    }
    i++;
  }
  return out;
}

/** The corner where the longest side of a triangle begins. Of two alike, both neighbours take the same. */
function longestFrom(p: Float32Array, x: Uint32Array, t: number): number {
  let best = 0, l = -1, low = -1, high = -1;
  for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, d = Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!), lo = Math.min(a, b), hi = Math.max(a, b);
    if (d > l || (d === l && (lo > low || (lo === low && hi > high)))) [best, l, low, high] = [k, d, lo, hi];
  }
  return best;
}

/** `origin`: the triangle each one was. `piece`: the surface goes on beyond its border, so null when that would be divided. */
function divide(part: Marked, around: number, longest: number, piece: boolean): { mesh: Marked; origin: Int32Array } | null {
  for (let m = part, origin = Int32Array.from(part.source, (_, t) => t), out = false; ; ) {
    const { positions: p, indices: x, source, mark } = m, far = fromCut(m, around + longest), n = p.length / 3, mid = new Map<number, number>(), more: number[] = [], tris = source.length;
    const key = (a: number, b: number): number => Math.min(a, b) * n + Math.max(a, b), long = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
    const longSide = (t: number): number => longestFrom(p, x, t);
    const near = neighboursOf(x, n), halve = (t: number): void => {
      // Across the longest side; the neighbour there has to be halved too, across its own.
      for (let at = t; at >= 0; ) {
        const k = longSide(at), a = x[3 * at + k]!, b = x[3 * at + ((k + 1) % 3)]!, q = key(a, b);
        if (mid.has(q)) return;
        mid.set(q, n + more.length / 3);
        for (let c = 0; c < 3; c++) more.push((p[3 * a + c]! + p[3 * b + c]!) / 2);
        at = near[3 * at + k]!;
        if (at < 0) out = true;
      }
    };
    for (let t = 0; t < tris; t++) {
      if (far[x[3 * t]!] === Infinity && far[x[3 * t + 1]!] === Infinity && far[x[3 * t + 2]!] === Infinity) continue;
      const k = longSide(t);
      if (long(x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!) > longest) halve(t);
    }
    if (out && piece) return null;
    if (!mid.size) return { mesh: m, origin };
    const tri: number[] = [], from: number[] = [], marks: number[] = [], was: number[] = [], positions = new Float32Array(p.length + more.length);
    positions.set(p);
    positions.set(more, p.length);
    for (let t = 0; t < tris; t++) {
      const k = longSide(t), [a, b, c] = [0, 1, 2].map((q) => x[3 * t + ((k + q) % 3)]!) as [number, number, number], ab = mid.get(key(a, b)), bc = mid.get(key(b, c)), ca = mid.get(key(c, a));
      const made = ab === undefined ? [a, b, c] : [...(ca === undefined ? [c, a, ab] : [c, ca, ab, ca, a, ab]), ...(bc === undefined ? [b, c, ab] : [b, bc, ab, bc, c, ab])];
      tri.push(...made);
      for (let i = 0; i < made.length; i += 3) {
        from.push(source[t]!);
        marks.push(mark[t]!);
        was.push(origin[t]!);
      }
    }
    if (from.length > part.source.length + MOST_DIVIDED) throw new MeshError('cut-failed', 'The strip around the cut is too narrow for a model of this size. Choose a wider one.');
    m = { positions, indices: Uint32Array.from(tri), source: Int32Array.from(from), mark: Uint8Array.from(marks) };
    origin = Int32Array.from(was);
  }
}

/** Overlaps thinner than this on average are rounding, or the two surfaces lying against each other. */
const FILM_MM = 0.01;
/** Loose pieces thinner than this on average cannot be printed. */
const FLAKE_MM = 0.2;

/**
 * Takes out of `other` what `whole` needs, so that a part made whole again still fits in its place. Null when the two do not share any
 * space. Flakes that break off and are thinner than a printer can make go. `loose`: pieces that break off and stay. `lost`: bodies of which
 * nothing is left.
 */
export function makeRoom(engine: Engine, other: Local, whole: Local): { mesh: Local; removedMm3: number; loose: number; lost: number } | null {
  return withSolids((own) => {
    const a = prepare(engine, other, own), tool = own(engine.Manifold.union(prepare(engine, whole, own).bodies.map((b) => b.solid()))), box = tool.boundingBox();
    let removed = 0, loose = 0, lost = 0;
    const made = a.bodies.flatMap(({ part, solid }): Local[] => {
      const p = part.positions, far = [0, 1, 2].some((k) => {
        let lo = Infinity, hi = -Infinity;
        for (let v = k; v < p.length; v += 3) {
          lo = Math.min(lo, p[v]!);
          hi = Math.max(hi, p[v]!);
        }
        return lo > box.max[k]! || hi < box.min[k]!;
      });
      const shared = far ? null : own(solid().intersect(tool));
      if (!shared || 2 * shared.volume() <= FILM_MM * shared.surfaceArea()) return [part];
      const all = own(solid().subtract(tool)).decompose().map(own).sort((m, q) => q.volume() - m.volume());
      // The largest piece always stays, however thin: it is the body.
      const left = all.filter((m, i) => !i || 2 * m.volume() > FLAKE_MM * m.surfaceArea());
      if (!left.length) lost++;
      else loose += left.length - 1;
      removed += solid().volume() - left.reduce((n, m) => n + m.volume(), 0);
      return left.map((m) => read(m, a.originalId));
    });
    if (!removed) return null;
    if (!made.length) throw new MeshError('cut-failed', 'Nothing would be left of another part.');
    const all = concat(made), mesh = { ...all, source: all.source.map((s) => (s < 0 ? -1 : other.source[s]!)) };
    if (!checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'Making room in another part did not pass its checks. Nothing was changed.');
    return { mesh, removedMm3: removed, loose, lost };
  });
}

/** The part of the surface that is made new. Points are numbered as in the part, new ones after them. */
class Patch {
  private p: number[];
  private readonly faces: ([number, number, number] | null)[] = [];
  /** Faces at each point: the new ones, and those beside them. */
  private readonly at = new Map<number, Set<number>>();
  /** When the faces at each point last changed, in changes since the start. */
  private readonly changed: number[] = [];
  private changes = 0;
  /** Faces that stay as they are. They are here because the new skin carries on their curve. */
  private readonly stays = new Set<number>();
  /** Points that may move. */
  private readonly free = new Set<number>();
  private readonly gone: Uint8Array;
  private readonly edge: number;
  private readonly beside: number[] = [];
  /** Points of cut faces that stay: there the surface has an edge, and is not carried on. */
  private readonly edgeAt = new Set<number>();
  /** The box of what is made new, as it was. */
  private readonly was: { lo: number[]; hi: number[] };

  /** `fresh`: what is to be filled is a plain skin over a hole (`closeOver`), so all of it is made new, also a triangle with no point that may move. */
  constructor(private readonly part: Marked, around: number, private readonly fresh?: { folded?: ArrayLike<number>; colourShare: number; carry: CarrySizes }) {
    const { positions, indices: x, source, mark } = part, n = positions.length / 3;
    this.p = Array.from(positions);
    const near: number[][] = Array.from({ length: n }, () => []);
    for (let i = 0; i < x.length; i++) near[x[i]!]!.push((i / 3) | 0);
    const far = fromCut(part, around);
    mark.forEach((m, t) => { if (m === KEEP) for (let k = 0; k < 3; k++) if (source[t] === -1 || fresh?.folded?.[x[3 * t + k]!] !== 0) this.edgeAt.add(x[3 * t + k]!); });
    // A piece that lies in the strip altogether, such as a bead beside the cut, has nothing to carry on from: it stays.
    const seen = new Uint8Array(n);
    for (let v = 0; v < n; v++) if (far[v]! < Infinity && !seen[v]) {
      const list = [v];
      let held = false;
      seen[v] = 1;
      for (const u of list) for (const t of near[u]!) for (let k = 0; k < 3; k++) {
        const w = x[3 * t + k]!;
        if (far[w] === Infinity) held = true;
        else if (!seen[w]) {
          seen[w] = 1;
          list.push(w);
        }
      }
      if (!held) for (const u of list) far[u] = Infinity;
    }
    this.gone = new Uint8Array(source.length);
    for (let v = 0; v < n; v++) if (far[v]! < Infinity) {
      this.free.add(v);
      for (const t of near[v]!) this.gone[t] = 1;
    }
    if (fresh) mark.forEach((m, t) => { if (m === FILL) this.gone[t] = 1; });
    let area = 0;
    const rim = new Set<number>(), lengths: number[] = [];
    this.gone.forEach((yes, t) => {
      if (!yes) return;
      const f: [number, number, number] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!];
      this.add(f);
      area += Math.hypot(...this.normal(f)) / 2;
      for (const v of f) if (!this.free.has(v)) rim.add(v);
    });
    if (!rim.size) throw new MeshError('cut-failed', 'Nothing of the old surface is left here to carry on.');
    this.was = this.box();
    const beside = new Set<number>();
    for (const v of rim) for (const t of near[v]!) if (!this.gone[t]) beside.add(t);
    for (const t of beside) {
      const f: [number, number, number] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!];
      this.beside.push(t);
      this.stays.add(this.add(f));
      for (let k = 0; k < 3; k++) if (rim.has(f[k]!) && rim.has(f[(k + 1) % 3]!)) lengths.push(this.long(f[k]!, f[(k + 1) % 3]!));
    }
    lengths.sort((a, b) => a - b);
    this.edge = Math.max(lengths[lengths.length >> 1] ?? 0, Math.sqrt((area * 4) / Math.sqrt(3) / MOST_TRIANGLES));
  }

  get count(): number {
    return this.faces.reduce((n, f, i) => n + Number(f !== null && !this.stays.has(i)), 0);
  }

  private box(): { lo: number[]; hi: number[] } {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    this.faces.forEach((f, i) => {
      if (f && !this.stays.has(i)) for (const v of f) for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, this.p[3 * v + k]!);
        hi[k] = Math.max(hi[k]!, this.p[3 * v + k]!);
      }
    });
    return { lo, hi };
  }
  /** Whether the new skin went far from where the old one was. */
  strays(): boolean {
    const { lo, hi } = this.was, now = this.box(), most = FURTHEST * Math.hypot(...hi.map((v, k) => v - lo[k]!));
    return ![0, 1, 2].every((k) => now.lo[k]! > lo[k]! - most && now.hi[k]! < hi[k]! + most);
  }

  private long(a: number, b: number): number {
    const p = this.p;
    return Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  }
  private normal([a, b, c]: readonly [number, number, number]): [number, number, number] {
    const p = this.p, ux = p[3 * b]! - p[3 * a]!, uy = p[3 * b + 1]! - p[3 * a + 1]!, uz = p[3 * b + 2]! - p[3 * a + 2]!;
    const vx = p[3 * c]! - p[3 * a]!, vy = p[3 * c + 1]! - p[3 * a + 1]!, vz = p[3 * c + 2]! - p[3 * a + 2]!;
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  }
  private add(f: [number, number, number]): number {
    const i = this.faces.push(f) - 1;
    this.changes++;
    for (const v of f) {
      this.changed[v] = this.changes;
      const s = this.at.get(v);
      if (s) s.add(i);
      else this.at.set(v, new Set([i]));
    }
    return i;
  }
  private drop(i: number): void {
    this.changes++;
    for (const v of this.faces[i]!) {
      this.at.get(v)!.delete(i);
      this.changed[v] = this.changes;
    }
    this.faces[i] = null;
  }
  /** The faces on both sides of an edge, when both are new: first the one that goes from a to b. */
  private sides(a: number, b: number): [number, number] | null {
    let one = -1, two = -1;
    for (const i of this.at.get(a) ?? []) {
      const f = this.faces[i]!, k = f[0] === b ? 0 : f[1] === b ? 1 : f[2] === b ? 2 : -1;
      if (k < 0) continue;
      if (this.stays.has(i)) return null;
      if (f[(k + 2) % 3] === a) one = i;
      else two = i;
    }
    return one >= 0 && two >= 0 ? [one, two] : null;
  }
  private around(v: number): Set<number> {
    const out = new Set<number>();
    for (const i of this.at.get(v)!) for (const w of this.faces[i]!) if (w !== v) out.add(w);
    return out;
  }
  /** Whether two points have an edge between them. */
  private linked(a: number, b: number): boolean {
    for (const i of this.at.get(a)!) { const f = this.faces[i]!; if (f[0] === b || f[1] === b || f[2] === b) return true; }
    return false;
  }
  private third(i: number, a: number, b: number): number {
    const f = this.faces[i]!;
    return f[0] !== a && f[0] !== b ? f[0] : f[1] !== a && f[1] !== b ? f[1] : f[2];
  }
  private edges(): [number, number][] {
    const out: [number, number][] = [];
    this.faces.forEach((f, i) => {
      if (f && !this.stays.has(i)) for (let k = 0; k < 3; k++) if (f[k]! < f[(k + 1) % 3]!) out.push([f[k]!, f[(k + 1) % 3]!]);
    });
    return out;
  }

  /** Gives the new skin triangles of about the same size and good shape. */
  even(): void {
    for (let k = 0; k < 5; k++) {
      this.split();
      this.join();
      this.turn();
      this.relax();
    }
    this.turn();
  }
  private split(): void {
    const list = this.edges().map((e) => ({ e, l: this.long(...e) })).filter((q) => q.l > (4 / 3) * this.edge).sort((q, r) => r.l - q.l);
    for (const { e: [a, b] } of list) {
      const s = this.sides(a, b);
      if (!s) continue;
      const m = this.p.length / 3, c = this.third(s[0], a, b), d = this.third(s[1], a, b);
      for (let k = 0; k < 3; k++) this.p.push((this.p[3 * a + k]! + this.p[3 * b + k]!) / 2);
      this.free.add(m);
      this.drop(s[0]);
      this.drop(s[1]);
      for (const f of [[a, m, c], [m, b, c], [m, a, d], [b, m, d]] as [number, number, number][]) this.add(f);
    }
  }
  private join(): void {
    const short = this.edges().map((e) => ({ e, l: this.long(...e) })).filter((q) => q.l < (4 / 5) * this.edge).sort((q, r) => q.l - r.l);
    for (const { e } of short) {
      if (!this.sides(...e) || this.long(...e) >= (4 / 5) * this.edge) continue;
      const [a, b] = this.free.has(e[0]) ? e : [e[1], e[0]]; // a goes
      if (!this.free.has(a)) continue;
      const mine = this.around(a), other = this.around(b), both = [...mine].filter((v) => other.has(v));
      if (both.length !== 2 || mine.size < 4) continue;
      const to = this.free.has(b) ? [0, 1, 2].map((k) => (this.p[3 * a + k]! + this.p[3 * b + k]!) / 2) : this.p.slice(3 * b, 3 * b + 3);
      const old = [a, b].map((v) => this.p.slice(3 * v, 3 * v + 3)), move = (v: number, q: number[]): void => { for (let k = 0; k < 3; k++) this.p[3 * v + k] = q[k]!; };
      const touched = [...this.at.get(a)!, ...(this.free.has(b) ? this.at.get(b)! : [])].filter((i) => !(this.faces[i]!.includes(a) && this.faces[i]!.includes(b)));
      const was = touched.map((i) => this.normal(this.faces[i]!));
      move(a, to);
      move(b, to);
      const fine = touched.every((i, q) => {
        const n = this.normal(this.faces[i]!), w = was[q]!;
        return n[0] * w[0] + n[1] * w[1] + n[2] * w[2] > 0.2 * Math.hypot(...n) * Math.hypot(...w);
      }) && [...mine].every((v) => v === b || this.long(a, v) < 1.4 * this.edge);
      if (!fine) {
        move(a, old[0]!);
        move(b, old[1]!);
        continue;
      }
      for (const i of [...this.at.get(a)!]) {
        const f = this.faces[i]!;
        this.drop(i);
        if (!f.includes(b)) this.add(f.map((v) => (v === a ? b : v)) as [number, number, number]);
      }
      this.at.delete(a);
      this.free.delete(a);
    }
  }
  /** Turns the edge between two triangles where that gives both a better shape. */
  private turn(): void {
    const p = this.p, changed = this.changed, angle = (at: number, a: number, b: number): number => {
      const x = p[3 * at]!, y = p[3 * at + 1]!, z = p[3 * at + 2]!, ux = p[3 * a]! - x, uy = p[3 * a + 1]! - y, uz = p[3 * a + 2]! - z, vx = p[3 * b]! - x, vy = p[3 * b + 1]! - y, vz = p[3 * b + 2]! - z;
      return Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz) || 1))));
    };
    // No point moves here. So an edge that stayed in one round stays in the next too, unless the faces at its ends or beside it changed since that round began.
    for (let round = 0, before = -1; round < 4; round++) {
      const since = before;
      let turned = 0;
      before = this.changes;
      for (const [a, b] of this.edges()) {
        const same = round > 0 && changed[a]! <= since && changed[b]! <= since, s = this.sides(a, b);
        if (!s) continue;
        const c = this.third(s[0], a, b), d = this.third(s[1], a, b);
        if (same && changed[c]! <= since && changed[d]! <= since) continue;
        if (c === d || angle(c, a, b) + angle(d, a, b) <= Math.PI + 1e-3 || this.linked(c, d)) continue;
        const one: [number, number, number] = [a, d, c], two: [number, number, number] = [d, b, c], n = this.normal(one), m = this.normal(two);
        const o = this.normal(this.faces[s[0]]!), q = this.normal(this.faces[s[1]]!), was = [0, 1, 2].map((k) => o[k]! + q[k]!);
        if ([n, m].some((z) => z[0] * was[0]! + z[1] * was[1]! + z[2] * was[2]! <= 0.2 * Math.hypot(...z) * Math.hypot(...was))) continue;
        this.drop(s[0]);
        this.drop(s[1]);
        this.add(one);
        this.add(two);
        turned++;
      }
      if (!turned) break;
    }
  }
  /** Moves the points along the surface to the middle of those around them. */
  private relax(): void {
    const { p, free } = this, next = new Float64Array(3 * free.size), near: number[] = [];
    let i = 0;
    for (const v of free) {
      let nx = 0, ny = 0, nz = 0, sx = 0, sy = 0, sz = 0;
      near.length = 0;
      for (const t of this.at.get(v)!) {
        const f = this.faces[t]!, n = this.normal(f);
        nx += n[0]; ny += n[1]; nz += n[2];
        for (const w of f) if (w !== v && !near.includes(w)) { near.push(w); sx += p[3 * w]!; sy += p[3 * w + 1]!; sz += p[3 * w + 2]!; }
      }
      const l = Math.hypot(nx, ny, nz) || 1, x = p[3 * v]!, y = p[3 * v + 1]!, z = p[3 * v + 2]!, tx = sx / near.length - x, ty = sy / near.length - y, tz = sz / near.length - z, up = (tx * nx + ty * ny + tz * nz) / l;
      next[i++] = x + 0.5 * (tx - (up * nx) / l);
      next[i++] = y + 0.5 * (ty - (up * ny) / l);
      next[i++] = z + 0.5 * (tz - (up * nz) / l);
    }
    i = 0;
    for (const v of free) for (let k = 0; k < 3; k++) p[3 * v + k] = next[i++]!;
  }

  /** Moves the new skin to where it bends least, going on smoothly from the surface around it. */
  shape(): void {
    const p = this.p, order = this.ordered(), no = new Map(order.map((v, i) => [v, i])), n = order.length;
    // How the surface bends at a point: the difference from those around it, weighed by the shape of the triangles, for its share of the area.
    const links = new Map<number, Map<number, number>>(), area = new Map<number, number>(), link = (a: number, b: number, w: number): void => {
      const m = links.get(a) ?? new Map<number, number>();
      links.set(a, m);
      m.set(b, (m.get(b) ?? 0) + w);
    };
    for (const f of this.faces) if (f) {
      const twice = Math.hypot(...this.normal(f)) + 1e-12;
      for (let k = 0; k < 3; k++) {
        const o = f[k]!, i = f[(k + 1) % 3]!, j = f[(k + 2) % 3]!;
        let d = 0;
        for (let q = 0; q < 3; q++) d += (p[3 * i + q]! - p[3 * o + q]!) * (p[3 * j + q]! - p[3 * o + q]!);
        const w = Math.max(-20, Math.min(20, d / twice)) / 2; // also below zero: only then is something flat found flat
        link(i, j, w);
        link(j, i, w);
        area.set(o, (area.get(o) ?? 0) + twice / 6);
      }
    }
    const inner = [...links.keys()].filter((v) => no.has(v) || !this.edgeAt.has(v) && [...links.get(v)!.keys()].some((w) => no.has(w))), usual = inner.reduce((s, v) => s + area.get(v)!, 0) / inner.length;
    const rows = Array.from({ length: n }, () => new Map<number, number>()), right = [0, 1, 2].map(() => new Float64Array(n));
    for (const v of inner) {
      const own = [...links.get(v)!], all: [number, number][] = [[v, -own.reduce((s, [, w]) => s + w, 0)], ...own], share = usual / Math.max(area.get(v)!, 0.1 * usual);
      for (const [a, wa] of all) {
        const i = no.get(a);
        if (i === undefined) continue;
        for (const [b, wb] of all) {
          const j = no.get(b), w = wa * wb * share;
          if (j === undefined) for (let k = 0; k < 3; k++) right[k]![i]! -= w * p[3 * b + k]!;
          else if (j <= i) rows[i]!.set(j, (rows[i]!.get(j) ?? 0) + w);
        }
      }
    }
    this.folds(inner, links, area, usual, no, right);
    solve(rows, right);
    order.forEach((v, i) => { for (let k = 0; k < 3; k++) p[3 * v + k] = right[k]![i]!; });
  }
  /**
   * With the folds that come in carried on: the skin then bends as they do, and no more than that. Only for what is made anew as a plain skin.
   */
  private folds(inner: readonly number[], links: ReadonlyMap<number, ReadonlyMap<number, number>>, area: ReadonlyMap<number, number>, usual: number, no: ReadonlyMap<number, number>, right: Float64Array[]): void {
    if (!this.fresh) return;
    const { p } = this, at = (v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!], up: Vec3 = [0, 0, 0], middle: Vec3 = [0, 0, 0], rim: [number, number][] = [], still: number[] = [], place = new Map<number, number>(), put = (v: number): number => { let i = place.get(v); if (i === undefined) { place.set(v, (i = still.length)); still.push(v); } return i; };
    let all = 0;
    this.faces.forEach((f, i) => {
      if (!f || this.stays.has(i)) return;
      const n = this.normal(f), a = Math.hypot(...n) / 2;
      all += a;
      for (let k = 0; k < 3; k++) { up[k]! += n[k]!; middle[k]! += (a * (p[3 * f[0] + k]! + p[3 * f[1] + k]! + p[3 * f[2] + k]!)) / 3; }
      // A side with nothing new across it is one of the rim.
      for (let k = 0; k < 3; k++) { const a = f[k]!, b = f[(k + 1) % 3]!; if (!this.free.has(a) && !this.free.has(b) && !this.sides(a, b)) rim.push([put(a), put(b)]); }
    });
    const l = Math.hypot(...up), half = Math.sqrt(all / Math.PI);
    // Round a corner or a finger there is no one way to look at it from.
    if (!rim.length || l < 1.4 * all) return;
    for (let k = 0; k < 3; k++) { up[k]! /= l; middle[k]! /= all; }
    for (const v of inner) if (!no.has(v)) put(v);
    for (const v of inner) for (const w of links.get(v)!.keys()) if (!no.has(w)) put(w);
    const { positions: q, indices: x } = this.part, reach = this.fresh.carry.outShare * half, wide = 2 * half + reach, outside: { at: Vec3; way: Vec3; area: number }[] = [];
    for (let t = 0; t < this.gone.length; t++) {
      if (this.gone[t]) continue;
      const f: [number, number, number] = [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!], m = [0, 1, 2].map((k) => (q[3 * f[0] + k]! + q[3 * f[1] + k]! + q[3 * f[2] + k]!) / 3) as Vec3;
      if (Math.hypot(m[0] - middle[0], m[1] - middle[1], m[2] - middle[2]) > wide) continue;
      const n = this.normal(f), a = Math.hypot(...n);
      if (a > 0) outside.push({ at: m, way: [n[0] / a, n[1] / a, n[2] / a], area: a / 2 });
    }
    const fold = carried({ up, middle, half, still: still.map(at), rim, outside }, this.fresh.carry);
    if (!fold) return;
    let high = new Map<number, number>(still.map((v, i) => [v, fold.still[i]!]));
    for (const v of no.keys()) high.set(v, fold.at(at(v)));
    // Where two folds of different ways meet it may jump.
    for (let round = 0; round < 3; round++) { const then = new Map(high); for (const v of no.keys()) { let sum = 2 * high.get(v)!, many = 2; for (const w of links.get(v)!.keys()) { sum += high.get(w)!; many++; } then.set(v, sum / many); } high = then; }
    // How the fold bends at each point, evened out: the small unevenness of the rim is not to run on into the new skin.
    let bend = new Map(inner.map((v) => { let sum = 0; for (const [w, m] of links.get(v)!) sum += m * (high.get(w)! - high.get(v)!); return [v, sum / Math.max(area.get(v)!, 0.1 * usual)]; }));
    for (let round = 0; round < this.fresh.carry.evenRounds; round++) { const then = new Map(bend); for (const v of inner) { let sum = 2 * bend.get(v)!, many = 2; for (const w of links.get(v)!.keys()) { const b = bend.get(w); if (b !== undefined) { sum += b; many++; } } then.set(v, sum / many); } bend = then; }
    for (const v of inner) {
      const own = [...links.get(v)!], much = usual * bend.get(v)!;
      for (const [a, m] of [[v, -own.reduce((s, [, w]) => s + w, 0)] as const, ...own]) { const i = no.get(a); if (i !== undefined) for (let k = 0; k < 3; k++) right[k]![i]! += m * much * up[k]!; }
    }
  }
  /** The free points so that those near each other have near numbers: the equations then stay in a narrow band. */
  private ordered(): number[] {
    const seen = new Set<number>(), out: number[] = [];
    const walk = (from: number, into: Set<number>): number[] => {
      const list = [from];
      into.add(from);
      for (let h = 0; h < list.length; h++) for (const w of this.around(list[h]!)) if (this.free.has(w) && !into.has(w)) {
        into.add(w);
        list.push(w);
      }
      return list;
    };
    for (const v of this.free) if (!seen.has(v)) {
      // From one far end to the other.
      const end = walk(v, new Set()).at(-1)!;
      for (const w of walk(walk(end, new Set()).at(-1)!, seen)) out.push(w);
    }
    return out;
  }

  result(colours?: Uint8Array | null, keep = false, kinds?: ((source: number) => number) | null): Local {
    const { indices: x, source } = this.part, tri: number[] = [], from: number[] = [];
    source.forEach((s, t) => {
      if (this.gone[t]) return;
      tri.push(x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!);
      from.push(s);
    });
    const made = this.faces.flatMap((f, i) => (f && !this.stays.has(i) ? [f] : [])), like = keep ? this.kept(made) : this.painted(made, colours, kinds);
    made.forEach((f, i) => {
      tri.push(...f);
      from.push(madeLike(like[i]!));
    });
    const used = new Map<number, number>(), positions: number[] = [];
    const indices = Uint32Array.from(tri, (v) => {
      let i = used.get(v);
      if (i === undefined) {
        used.set(v, (i = used.size));
        positions.push(this.p[3 * v]!, this.p[3 * v + 1]!, this.p[3 * v + 2]!);
      }
      return i;
    });
    return { positions: Float32Array.from(positions), indices, source: Int32Array.from(from) };
  }
  /** For every new face the triangle that was painted nearest to it before. */
  private kept(made: [number, number, number][]): number[] {
    const { positions: q, indices: x, source } = this.part, cell = 2 * this.edge, grid = new Map<string, number[]>(), old: { s: number; at: number[] }[] = [];
    this.gone.forEach((yes, t) => {
      const s = source[t]! >= 0 ? source[t]! : likeOf(source[t]!);
      if (!yes || s < 0) return;
      const at = [0, 1, 2].map((k) => (q[3 * x[3 * t]! + k]! + q[3 * x[3 * t + 1]! + k]! + q[3 * x[3 * t + 2]! + k]!) / 3), name = at.map((v) => Math.floor(v / cell)).join();
      grid.set(name, [...(grid.get(name) ?? []), old.length]);
      old.push({ s, at });
    });
    if (!old.length) return made.map(() => 0);
    let all: PointTree | null = null;
    return made.map((f) => {
      const at = [0, 1, 2].map((k) => (this.p[3 * f[0] + k]! + this.p[3 * f[1] + k]! + this.p[3 * f[2] + k]!) / 3), home = at.map((v) => Math.floor(v / cell));
      let best = -1, least = Infinity;
      const look = (i: number): void => {
        const d = Math.hypot(...old[i]!.at.map((v, k) => v - at[k]!));
        if (d < least) [best, least] = [i, d];
      };
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) grid.get([home[0]! + a, home[1]! + b, home[2]! + c].join())?.forEach(look);
      // Under a bump that went there is nothing near: then all of them.
      if (least > cell) best = (all ??= new PointTree(old.map((o) => o.at))).nearest(at, [best, least]);
      return old[best]!.s;
    });
  }
  /** The colour of each face by its number: known for the first `fixed` in `order`, and grown from there. A colour that hardly comes to the edge is none. */
  private grown(near: number[][], order: number[], fixed: number, of: (i: number) => number): Int32Array {
    const kind = new Int32Array(near.length).fill(-1), often = new Map<number, number>();
    for (const i of order.slice(0, fixed)) { kind[i] = of(i); often.set(kind[i]!, (often.get(kind[i]!) ?? 0) + 1); }
    const all = [...often].filter(([k, n]) => k >= 0 && n >= (this.fresh?.colourShare ?? 0) * fixed).map(([k]) => k), best = new Float64Array(near.length).fill(-1), last = kind.slice();
    if (!all.length) return kind.fill(0);
    const free = order.filter((i, h) => h >= fixed || !all.includes(kind[i]!));
    for (const k of all) {
      const w = Float64Array.from(kind, (v) => (v === k ? 1 : 0));
      for (let round = 0; round < 400; round++) for (let h = 0; h < free.length; h++) {
        const i = free[round % 2 ? free.length - 1 - h : h]!, l = near[i]!;
        let sum = 0;
        for (const j of l) sum += w[j]!;
        if (l.length) w[i] = sum / l.length;
      }
      for (const i of free) if (w[i]! > best[i]!) { best[i] = w[i]!; last[i] = k; }
    }
    return last;
  }
  /** For every new face the triangle of the original that it looks like: colours flow in from the surface around it. */
  private painted(made: [number, number, number][], colours?: Uint8Array | null, kinds?: ((source: number) => number) | null): number[] {
    const own = this.beside.map((t) => { const s = this.part.source[t]!; return s >= 0 ? s : likeOf(s); }), known = own.filter((s) => s >= 0);
    if (!known.length) return made.map(() => 0);
    if (!colours) return made.map(() => known[0]!);
    const key = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`), across = new Map<string, number[]>();
    const all = [...made, ...this.beside.map((t) => [0, 1, 2].map((k) => this.part.indices[3 * t + k]!) as [number, number, number])];
    all.forEach((f, i) => { for (let k = 0; k < 3; k++) { const e = key(f[k]!, f[(k + 1) % 3]!); across.set(e, [...(across.get(e) ?? []), i]); } });
    const near = all.map((f, i) => [0, 1, 2].flatMap((k) => across.get(key(f[k]!, f[(k + 1) % 3]!))!.filter((j) => j !== i))), c = new Float64Array(3 * all.length), done = new Uint8Array(all.length), order: number[] = [];
    own.forEach((s, q) => {
      if (s < 0) return;
      const i = made.length + q;
      done[i] = 1;
      order.push(i);
      for (let k = 0; k < 3; k++) c[3 * i + k] = colours[3 * s + k]!;
    });
    const fixed = order.length;
    for (let h = 0; h < order.length; h++) for (const j of near[order[h]!]!) if (!done[j] && j < made.length) {
      done[j] = 1;
      order.push(j);
      for (let k = 0; k < 3; k++) c[3 * j + k] = c[3 * order[h]! + k]!;
    }
    // Each colour that comes to the edge grows into the skin; a triangle has the one that is strongest there, and takes no part of the others.
    const kind = kinds && this.grown(near, order, fixed, (i) => kinds(own[i - made.length]!));
    if (kind) near.forEach((l, i) => { near[i] = l.filter((j) => kind[j] === kind[i]); });
    for (let round = 0; round < 400; round++) for (let h = fixed; h < order.length; h++) {
      const i = order[round % 2 ? fixed + order.length - 1 - h : h]!, l = near[i]!.filter((j) => done[j]);
      if (!l.length) continue;
      for (let k = 0; k < 3; k++) c[3 * i + k] = l.reduce((s, j) => s + c[3 * j + k]!, 0) / l.length;
    }
    const inks = [...new Map(known.map((s) => [colours.subarray(3 * s, 3 * s + 3).join(), s])).values()];
    return made.map((_, i) => {
      let best = known[0]!, least = Infinity;
      for (const s of inks) {
        if (kind && kinds(s) !== kind[i]) continue;
        const d = (colours[3 * s]! - c[3 * i]!) ** 2 + (colours[3 * s + 1]! - c[3 * i + 1]!) ** 2 + (colours[3 * s + 2]! - c[3 * i + 2]!) ** 2;
        if (d < least) {
          least = d;
          best = s;
        }
      }
      return best;
    });
  }
}

/** Cholesky, row by row from the first entry of each. `rows` holds the lower half; `right` becomes the answer. */
function solve(rows: Map<number, number>[], right: Float64Array[]): void {
  const n = rows.length, first = new Int32Array(n), l: Float64Array[] = [];
  for (let i = 0; i < n; i++) {
    let from = i;
    for (const j of rows[i]!.keys()) if (j < from) from = j;
    first[i] = from;
    const a = new Float64Array(i - from + 1);
    for (const [j, v] of rows[i]!) a[j - from] = v;
    l.push(a);
    for (let j = from; j <= i; j++) {
      const b = l[j]!, fj = first[j]!, start = Math.max(from, fj);
      let s = a[j - from]!;
      for (let k = start, u = start - from, w = start - fj; k < j; k++) s -= a[u++]! * b[w++]!;
      if (j < i) a[j - from] = s / b[j - fj]!;
      else if (s > 0) a[j - from] = Math.sqrt(s);
      else throw new MeshError('cut-failed', 'The new surface could not be worked out here.');
    }
  }
  for (const x of right) {
    for (let i = 0; i < n; i++) {
      const a = l[i]!, f = first[i]!;
      let s = x[i]!;
      for (let k = f; k < i; k++) s -= a[k - f]! * x[k]!;
      x[i] = s / a[i - f]!;
    }
    for (let i = n - 1; i >= 0; i--) {
      const a = l[i]!, f = first[i]!, v = (x[i]! /= a[i - f]!);
      for (let k = f; k < i; k++) x[k]! -= a[k - f]! * v;
    }
  }
}

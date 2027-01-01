/**
 * Get your model ready (CX-62; owner, 2026-12-23: "Before splitting, there should be a button to simplify without degrading quality, one
 * button to smooth out and repair surfaces, one button to fix colours ... Maybe there's an auto option?"). What a model needs before it is
 * cut, and the jobs that do it, in the one order that works: what is broken first, as nothing else can be done to a model with holes; then
 * what does not belong to it; then the surface; then the colours, on the surface as it stays; and fewer triangles last, as the jobs before
 * make more of them.
 */
import { checkMesh } from './check';
import type { PaintedPicture } from './alongPicture';
import { colourLines, unevenColours, type Along, type AlongSizes, type ColourLineSizes } from './colourLines';
import type { Local } from './cut';
import type { TakenShadow } from './foldShadow';
import { creases, enhance, flatFaces, roundedMm, type Creases, type EnhanceSizes } from './enhance';
import { isFatal, type Engine } from './engine';
import { lighten, type LightenSizes, type LightenStage } from './lighten';
import { looseBits, withoutBits, type LooseBit, type LooseSizes } from './loose';
import { mend, type Mended, type MendSizes } from './mend';
import type { Protection } from './protect';
import { neighboursOf } from './regions';
import { evenOut, type EvenLimit } from './evenOut';
import { ownNumbers } from './ownNumbers';
import { smoothArea } from './repair';
import { findRough } from './rough';
import { mendThrough, passesThrough, type Through, type ThroughSizes, type ThroughStage } from './through';
import { triangleArea, volume } from './topology';
import { TriTree } from './tree';
import { likeOf, type MeshHealth, type TriMesh, type Vec3 } from './types';

/** In the order they are done. A step with `through` (2026-12-23) is refused by a version from before, which would leave the surface as it is; so is one with `picture` (2026-12-24): the colours are fixed along the picture of the model then, and not along its triangles. It is a part of `colours`, and does nothing without it. */
export const READY_JOBS = ['repair', 'through', 'loose', 'smooth', 'picture', 'colours', 'simplify'] as const;
export type ReadyJob = (typeof READY_JOBS)[number];
export interface ReadySizes {
  mend: MendSizes;
  /** How far a rough place may move when it is made smooth (`evenOut`). Missing in a step from before there was any limit: it is made again without one. */
  even?: EvenLimit;
  /** Missing in a step from before there was any: bodies that share space are joined by `mend` then, and a surface that passes through itself stays. */
  through?: ThroughSizes;
  loose: LooseSizes;
  /** Facets show when most edges turn by more than this, degrees, and there are so few triangles that they are large. */
  facets: { fromDeg: number; mostTriangles: number; /** Missing in a step from before there was any: made round however far that moves the surface. */ limit?: RoundLimit };
  enhance: EnhanceSizes;
  colourLines: ColourLineSizes;
  /** Missing in a step from before there was any: the colours are fixed along the triangles then. */
  picture?: AlongSizes;
  /** So many filament colours at most. */
  mostColours: number;
  simplify: Pick<LightenSizes, 'moveMm' | 'colour' | 'mostLeft'>;
  /** A model with fewer triangles than this is light enough. */
  simplifyFrom: number;
  /** Triangles that were painted anew or made new get numbers of their own in the end (`ownNumbers`). Missing in a step from before: many share one then, as they did. */
  numbers?: 1;
}
/**
 * How far facets may be made round. Points on a round surface with flat triangles between them hold less than that surface, so a round model
 * gets larger, rightly; but the coarser it is, the less anyone can tell whether it is meant to be round. The surface may move by `share`
 * of the size of the model (the longest side of its box), and never by more than `mostMm`. Faces with `corners` corners or more are flat on purpose and stay so.
 */
export interface RoundLimit { share: number; mostMm: number; corners: number }
/** The colours of the model as it was opened: red, green and blue of each of its triangles, and 1 where several colours lie on one. */
export interface ReadyPaint { rgb: Uint8Array; mixed: Uint8Array | null; /** The picture they are from, when there is one. */ picture?: PaintedPicture }
/** What the colours are fixed along, when that is asked for and the model has a picture. */
const alongOf = (paint: ReadyPaint, sizes: ReadySizes, wanted: boolean): Along | null => (wanted && paint.picture && paint.mixed && sizes.picture ? { picture: paint.picture, sizes: sizes.picture } : null);

/** What was found, for each job. A job with nothing to do has nothing here. */
export interface ReadyLook {
  /** False when it can be cut only after the repair; `mendable`: the repair works. */
  sound: boolean;
  mendable: boolean;
  repair?: { holes: number; doubled: number; turned: number; joined: number };
  /** Where the surface passes through itself: places that can be repaired, bodies that become one, and places that stay. */
  through?: { places: number; joined: number; left: number };
  /** So many places where it passes through itself cannot be repaired without harm, when there is nothing else of that kind to do. */
  stays?: number;
  loose?: { crumbs: number; hollows: number };
  /** Flat facets that stay, as the model is too coarse: made round, its surface would move so far, mm. */
  coarse?: { movedMm: number };
  smooth?: { places: number; facets: boolean };
  /** The colours are fixed along the picture of the model. */
  picture?: { stepMm: number };
  colours?: { lines: number; specks: number; /** Lines that lie beside their groove. */ grooves?: number; /** Shadows painted into folds. */ shadows?: number };
  simplify?: { triangles: number };
  /** Where to look, for each job, and the skin of loose bits. */
  places: Partial<Record<ReadyJob, Vec3[]>>;
  faces: TriMesh[];
}
/** What each job did. One that was asked for and changed nothing is not here. */
export interface ReadyDone {
  repair?: { holes: number; doubled: number; turned: number; joined: number };
  through?: { places: number; joined: number; left: number };
  loose?: { crumbs: number; hollows: number };
  /** `stayed`: rough places that kept their skin, as smoothing would have taken part of the shape along. */
  smooth?: { places: number; /** Four triangles for one, so many times. */ levels: number; stayed?: number; /** With `levels`: how far the surface moved at most, and the volume before and after. */ round?: { movedMm: number; fromMm3: number; toMm3: number } };
  /** Flat facets that stayed, as in `ReadyLook`. */
  coarse?: { movedMm: number };
  /** So many triangles more, divided along the picture. */
  picture?: { triangles: number };
  colours?: { lines: number; specks: number; mm2: number; /** Lines brought into the groove beside them. */ grooves?: number; /** Shadows in folds that took the colour round them, each to be put back if it was none. */ shadows?: TakenShadow[]; /** The lines stayed as they were, as each way of laying them folded the skin. */ unlaid?: true };
  /** With what is needed to make the very same again. */
  simplify?: { before: number; after: number; movedMm: number; toleranceMm: number; print: string; frozen: string };
  /** Could not be done without harm: the model stayed as it was there. */
  left?: ReadyJob[];
}

/** The jobs a model needs, in their order. `done`: what was done to it already, which is not done twice. */
export function readyPlan(look: ReadyLook, done: readonly ReadyJob[] = []): ReadyJob[] {
  if (!look.sound && !look.mendable) return [];
  return READY_JOBS.filter((j) => look[j] && !done.includes(j));
}

/** The creases of a model whose facets show; null when they do not. */
function facetsShow(mesh: Local, { facets, enhance: { creaseDeg } }: ReadySizes): Creases | null {
  if (mesh.source.length > facets.mostTriangles) return null;
  const known = creases(mesh, creaseDeg);
  return known.usualDeg > facets.fromDeg ? known : null;
}
/** The model with its facets made round, `mesh` null when it cannot be or that would move the surface further than it may. `levels`: exactly as it was made before. */
function rounded(now: Local, known: Creases | undefined, { facets: { limit }, enhance: sizes }: ReadySizes, levels?: number): { mesh: Local | null; levels: number; movedMm: number; tooFar: boolean } {
  const { mesh, levels: made } = enhance(now, { ...sizes, ...(levels && { levels }) }, { ...(known && { known }), ...(limit && { stay: flatFaces(now, limit.corners) }) });
  if (!mesh) return { mesh, levels: 0, movedMm: 0, tooFar: false };
  const movedMm = roundedMm(now, mesh), tooFar = !levels && !!limit && movedMm > Math.min(limit.mostMm, limit.share * longestSide(now));
  return { mesh: tooFar ? null : mesh, levels: tooFar ? 0 : made, movedMm, tooFar };
}
const alike = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => { if (a === b) return true; if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const sameSurface = (a: TriMesh, b: TriMesh): boolean => alike(a.indices, b.indices) && alike(a.positions, b.positions);
function longestSide({ positions: p }: TriMesh): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const k = i % 3, v = p[i]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v; }
  return Math.max(...hi.map((v, k) => v - lo[k]!));
}
const counted = (bits: readonly LooseBit[]): { crumbs: number; hollows: number } => ({ crumbs: bits.filter((b) => !b.hidden).length, hollows: bits.filter((b) => b.hidden).length });

/** Looks a model over without changing it. `health`: its check, when it was made already. */
export function lookOver(engine: Engine, mesh: Local, paint: ReadyPaint | null, sizes: ReadySizes, health: MeshHealth = checkMesh(engine, mesh)): ReadyLook {
  const out: ReadyLook = { sound: health.ready, mendable: true, places: {}, faces: [] };
  // The rest is looked for on the model as the repair would leave it.
  const r = repaired(engine, mesh, sizes, health, true, true);
  if (!r) return { ...out, mendable: false };
  let now = r.mesh;
  if (r.repair) { out.repair = countsOf(r.repair); out.places.repair = r.repair.places; }
  if (r.through?.mesh) { out.through = throughOf(r.through); out.places.through = r.through.at; }
  else if (r.through?.left) out.stays = r.through.left;
  const bits = looseBits(now, sizes.loose);
  if (bits.length) {
    out.loose = counted(bits);
    out.places.loose = bits.map((b) => b.centre);
    out.faces = bits.map((b) => b.face);
    now = withoutBits(now, bits);
  }
  const rough = findRough(now), known = facetsShow(now, sizes), round = known && sizes.facets.limit ? rounded(now, known, sizes) : null, facets = !!known && (!round || !!round.mesh);
  if (round?.tooFar) out.coarse = { movedMm: round.movedMm };
  if (rough.length || facets) {
    out.smooth = { places: rough.length, facets };
    out.places.smooth = rough.map((r) => r.centre);
  }
  const along = paint && alongOf(paint, sizes, true), uneven = paint && unevenColours(now, paint.rgb, paint.mixed, sizes.mostColours, sizes.colourLines, along);
  if (uneven && (uneven.lines || uneven.specks || uneven.shadows || uneven.toGrooves)) {
    out.colours = { lines: uneven.lines, specks: uneven.specks, ...(uneven.toGrooves && { grooves: uneven.toGrooves }), ...(uneven.shadows && { shadows: uneven.shadows }) };
    out.places.colours = uneven.places;
    if (along) out.picture = { stepMm: along.sizes.stepMm };
  }
  if (now.source.length >= sizes.simplifyFrom) out.simplify = { triangles: now.source.length };
  return out;
}

/**
 * Whether a model stands by itself as it is turned: its middle lies over the points it touches the plate with (within `touchMm` of the
 * lowest one), those are more than a line, and it can lean by `LEAST_TIP_DEG` before it falls over. A figure on two flat feet stands; one on its toes or with a round bottom does not.
 */
export function standsFlat({ positions: p }: TriMesh, touchMm: number): boolean {
  let low = Infinity;
  for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]!);
  const at: [number, number][] = [], middle = [0, 0], count = p.length / 3;
  let high = 0;
  for (let i = 0; i < p.length; i += 3) {
    middle[0]! += p[i]! / count;
    middle[1]! += p[i + 1]! / count;
    high += (p[i + 2]! - low) / count;
    if (p[i + 2]! <= low + touchMm) at.push([p[i]!, p[i + 1]!]);
  }
  // Around the points: every one on the left.
  at.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (a: number[], b: number[], c: number[]): number => (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!), half = (list: [number, number][]): [number, number][] => { const out: [number, number][] = []; for (const q of list) { while (out.length > 1 && turn(out.at(-2)!, out.at(-1)!, q) <= 0) out.pop(); out.push(q); } return out.slice(0, -1); };
  const hull = [...half(at), ...half([...at].reverse())];
  let area = 0;
  hull.forEach((a, i) => { const b = hull[(i + 1) % hull.length]!; area += (a[0] * b[1] - b[0] * a[1]) / 2; });
  const least = high * Math.tan((LEAST_TIP_DEG * Math.PI) / 180);
  return area >= LEAST_STAND_MM2 && hull.every((a, i) => { const b = hull[(i + 1) % hull.length]!; return turn(a, b, middle) >= least * Math.hypot(b[0] - a[0], b[1] - a[1]); });
}
const LEAST_STAND_MM2 = 4, LEAST_TIP_DEG = 10;

/**
 * Which triangle of the model as it was opened each one of now lies on, for a model whose colours were fixed: `source` says what it looks
 * like, and that may be a triangle beside it. A plan of the parts is made with the colours as they came, so that a cleaned line, which can
 * join two claws or part a mouth in two, does not give other parts than without it.
 */
export function liesUpon(mesh: Local, opened: TriMesh): Int32Array {
  const on = liesOn(mesh, opened, (t) => mesh.source[t]! < -1);
  return mesh.source.map((s, t) => (s >= -1 ? s : on[t]! < 0 ? likeOf(s) : on[t]!));
}
/** For each triangle the one of `other`, the same surface divided otherwise, that is nearest to its middle; -1 for those not looked at. */
export function liesOn({ positions: p, indices: x }: TriMesh, other: TriMesh, look: (t: number) => boolean = () => true): Int32Array {
  const tree = new TriTree(other.positions, other.indices), at = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  return Int32Array.from({ length: x.length / 3 }, (_, t) => (look(t) ? tree.nearestTriangle(at(t, 0), at(t, 1), at(t, 2)) : -1));
}

/**
 * What was chosen on `from` on the same surface made ready, `to`. Skin that was given another colour goes with the skin it has that from, so that
 * the cut follows the line as it is now. By where it lies it could be on both sides of the old edge, and as a choice is kept by the triangles
 * that skin looks like (`packChoice`), all of it went to one of them: a notch of 1 mm in the edge of a mouth. Not where any of it lies further
 * than `mostMm` from that edge: that is a detail, a dark line that goes on from an eye, and stays with what is around it. `on`: `liesOn(to, from)`.
 * `lent`: where its triangles have their colors from, when they have numbers of their own.
 */
export function carryChoice(from: Local, chosen: Uint8Array, to: Local, on: Int32Array, mostMm: number, lent?: ReadonlyMap<number, number>): Uint8Array {
  const { positions: p, indices: x } = to, share = new Map<number, number>(), model = (s: number): number => Math.max(s, likeOf(s)), out = Uint8Array.from(on, (t) => chosen[t] ?? 0);
  from.source.forEach((s, t) => { if (model(s) >= 0) share.set(model(s), (share.get(model(s)) ?? 0) + (chosen[t] ? 1 : -1) * triangleArea(from.positions, from.indices, t)); });
  const moved = new Map<number, number[]>();
  to.source.forEach((s, t) => { if (s >= -1) return; const q = lent?.get(likeOf(s)) ?? likeOf(s), by = share.get(q); if (by !== undefined && by > 0 !== !!out[t]) { const l = moved.get(q); if (l) l.push(t); else moved.set(q, [t]); } });
  if (!moved.size) return out;
  const near = neighboursOf(x, p.length / 3), edge: number[] = [];
  for (let i = 0; i < x.length; i++) if (out[Math.floor(i / 3)] && near[i]! >= 0 && !out[near[i]!]) edge.push(3 * x[i]!);
  const isNear = (t: number): boolean => { const m = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3); return edge.some((v) => Math.hypot(p[v]! - m[0]!, p[v + 1]! - m[1]!, p[v + 2]! - m[2]!) <= mostMm); };
  const goes = [...moved.values()].filter((l) => l.every(isNear));
  for (const l of goes) for (const t of l) out[t] = out[t] ? 0 : 1;
  return out;
}

const countsOf = ({ holes, doubled, turned, joined }: Mended): NonNullable<ReadyDone['repair']> => ({ holes, doubled, turned, joined });
const throughOf = ({ places, joined, left }: Through): NonNullable<ReadyDone['through']> => ({ places, joined, left });
/**
 * The two repairs, in their order: faults, then where the surface passes through itself. Bodies that share space are joined by the second;
 * by the first only where the second is not asked for or cannot. Null when the model is still not sound.
 */
function repaired(engine: Engine, mesh: Local, sizes: ReadySizes, health: MeshHealth, faults: boolean, through: boolean, onStage?: ReadyHooks['onStage']): { mesh: Local; health: MeshHealth; repair?: Mended; through?: Through } | null {
  let now = mesh, is = health, repair: Mended | undefined, went: Through | undefined;
  const goes = through && !!sizes.through;
  if (faults && !is.ready && !(goes && passesThrough(is))) {
    onStage?.('repair');
    const m = mended(engine, mesh, sizes, !goes);
    if (m) { repair = m; now = m.mesh; is = m.health; }
  }
  if (goes && passesThrough(is)) {
    onStage?.('through');
    try {
      went = mendThrough(engine, now, sizes.through!, is, (s) => onStage?.('through', undefined, s)) ?? undefined;
    } catch (e) {
      if (isFatal(e)) throw e;
    }
    if (went?.mesh) { now = went.mesh; is = went.health; }
  }
  if (faults && !is.ready) {
    // From the start where the second did nothing, so that it comes out the same when it is not asked for.
    onStage?.('repair');
    const m = mended(engine, went?.mesh ? now : mesh, sizes, true);
    if (!m) return null;
    repair = m;
    now = m.mesh;
    is = m.health;
  }
  return is.ready ? { mesh: now, health: is, ...(repair && { repair }), ...(went && { through: went }) } : null;
}
function mended(engine: Engine, mesh: Local, sizes: ReadySizes, joins: boolean): Mended | null {
  try {
    return mend(engine, mesh, sizes.mend, joins);
  } catch (e) {
    // A shape the library refuses is one that cannot be mended; the library itself failing is not.
    if (isFatal(e)) throw e;
    return null;
  }
}

export interface ReadyHooks {
  onStage?: (job: ReadyJob, pass?: number, stage?: LightenStage | ThroughStage) => void;
  /** Of a step that was kept: made again exactly as it was then, or not at all. */
  again?: ReadyDone;
  /** What `checkMesh` said of the model that comes in, when it is known. */
  health?: MeshHealth;
  /** Places that no job may move or recolour. A job that cannot be done round them is left (`ReadyDone.left`). */
  guard?: Protection | null;
}
export interface MadeReady { /** Null when nothing had to be done. */ mesh: Local | null; done: ReadyDone; health: MeshHealth; /** A step made again came out otherwise. */ other?: boolean; /** As it was before its colours were fixed and it was made lighter, when one of the other jobs changed it: a plan of the parts is made on this. */ before?: Local; /** For each number that a made triangle got for its own, the triangle it has its color from (`OwnNumbers`). */ lent?: Map<number, number> }

/** Does these jobs, each only where the model needs it, and checks the model again. It gives a sound model, or the one that came in. */
export function makeReady(engine: Engine, mesh: Local, paint: ReadyPaint | null, jobs: readonly ReadyJob[], sizes: ReadySizes, { onStage, again, health: known, guard }: ReadyHooks = {}): MadeReady {
  const done: ReadyDone = {}, left: ReadyJob[] = [], wants = (j: ReadyJob): boolean => jobs.includes(j) && (!again || !!again[j]);
  let now = mesh, health = known ?? checkMesh(engine, mesh);
  const kinds = (h: MeshHealth): Set<string> => new Set(h.issues.map((i) => i.kind));
  /** Takes a new surface when it is as sound as the one before it. */
  const take = (job: ReadyJob, next: Local | null): boolean => {
    // The check looks at where the surface is and not at its colours: a model that was only given other colours has the one it had.
    const h = next && (sameSurface(next, now) ? health : checkMesh(engine, next)), was = kinds(health);
    if (!h?.ready || (health.ready && [...kinds(h)].some((k) => !was.has(k))) || (guard && !guard.heldBy(next!))) {
      if (!left.includes(job)) left.push(job);
      return false;
    }
    now = next!;
    health = h;
    return true;
  };
  const tried = <T>(work: () => T): T | null => { try { return work(); } catch (e) { if (isFatal(e)) throw e; return null; } };

  const broken = !health.ready, crosses = !!sizes.through && wants('through') && health.issues.some((i) => i.kind === 'self-intersecting' || i.kind === 'overlapping-shells');
  if ((wants('repair') && broken) || crosses) {
    const r = repaired(engine, now, sizes, health, wants('repair'), wants('through'), onStage);
    if (r && (r.mesh === now || !guard || guard.heldBy(r.mesh))) {
      now = r.mesh;
      health = r.health;
      if (r.repair) done.repair = countsOf(r.repair);
      if (r.through?.mesh) done.through = throughOf(r.through);
      else if (r.through?.left) left.push('through');
    } else left.push(...(['repair', 'through'] as const).filter((j) => jobs.includes(j) && (j === 'repair' || crosses)));
  }
  // Nothing else can be done to a model that is not closed.
  let before = now;
  if (health.ready) {
    if (wants('loose')) {
      onStage?.('loose');
      const bits = looseBits(now, sizes.loose);
      if (bits.length && take('loose', withoutBits(now, bits))) done.loose = counted(bits);
    }
    if (wants('smooth')) {
      onStage?.('smooth');
      const rough = findRough(now);
      let places = 0, stayed = 0;
      const smooth = (triangles: readonly number[]): boolean => {
        const chosen = new Uint8Array(now.source.length);
        for (const t of triangles) chosen[t] = 1;
        const stay = guard?.faces(now);
        stay?.forEach((v, t) => { if (v) chosen[t] = 0; });
        if (stay && !chosen.includes(1)) return false;
        const r = tried(() => smoothArea(engine, now, { chosen, keepColours: true, ...(stay && { stay }) }, paint?.rgb));
        return !!r && take('smooth', r.mesh);
      };
      /** With the limit: how many of these were made smooth; the others keep their skin. */
      const even = (list: typeof rough): number => {
        const r = tried(() => evenOut(engine, now, list, sizes.even!, paint?.rgb, guard?.faces(now)));
        return r?.made && take('smooth', r.made.mesh) ? r.places.filter((p) => p.made).length : 0;
      };
      if (sizes.even) {
        if (rough.length) places = even(rough);
        if (!places && rough.length > 1) for (let i = 0, k = 0; i < rough.length; i++) { const next = findRough(now)[k]; if (!next) break; if (even([next])) places++; else k++; }
        stayed = Math.max(0, rough.length - places);
      } else if (rough.length && smooth(rough.flatMap((r) => r.triangles))) places = rough.length;
      // All at once did not come out sound: one after the other, each found anew as the triangles change.
      else if (rough.length > 1) for (let i = 0, k = 0; i < rough.length; i++) { const next = findRough(now)[k]; if (!next) break; if (smooth(next.triangles)) places++; else k++; }
      if (places) left.splice(0, left.length, ...left.filter((j) => j !== 'smooth'));
      else if (stayed && !left.includes('smooth')) left.push('smooth');
      let levels = 0, round: NonNullable<ReadyDone['smooth']>['round'];
      const known = again?.smooth ? null : facetsShow(now, sizes);
      if (again?.smooth ? again.smooth.levels > 0 : known) {
        const from = now, r = rounded(now, known ?? undefined, sizes, again?.smooth?.levels);
        if (r.tooFar) done.coarse = { movedMm: r.movedMm };
        else if (take('smooth', r.mesh)) { levels = r.levels; round = { movedMm: r.movedMm, fromMm3: volume(from), toMm3: volume(now) }; }
      }
      if (places || levels) done.smooth = { places, levels, ...(stayed && { stayed }), ...(round && sizes.facets.limit && { round }) };
    }
    before = now;
    let edged: Uint8Array | undefined;
    if (wants('colours') && paint) {
      onStage?.('colours');
      const n = now.source.length, lay = (by: ReturnType<typeof alongOf>): ReturnType<typeof colourLines> => { const c = colourLines(now, paint.rgb, paint.mixed, sizes.mostColours, sizes.colourLines, by, guard ? (m) => guard.faces(m) : undefined); return c && guard ? { ...c, mesh: guard.coloursBack(c.mesh) } : c; };
      let along = alongOf(paint, sizes, wants('picture')), c = lay(along), laid = !!c && take('colours', c.mesh);
      if (c && !laid && along) {
        // Not sound along the picture: along the sides of the triangles then, rather than not at all.
        left.splice(left.indexOf('colours'), 1);
        along = null;
        c = lay(null);
        laid = !!c && take('colours', c.mesh);
      }
      if (c && laid) {
        if (sizes.picture?.edged) edged = c.edged;
        done.colours = { lines: c.lines, specks: c.specks, mm2: c.repaintedMm2, ...(c.toGrooves && { grooves: c.toGrooves }), ...(c.shadows.length && { shadows: c.shadows }), ...(c.unlaid && { unlaid: true as const }) };
        if (along) done.picture = { triangles: Math.max(0, c.mesh.source.length - n) };
      }
    }
    if (wants('simplify') && (again || now.source.length >= sizes.simplifyFrom || jobs.length === 1)) {
      const model = (s: number): number => Math.max(s, likeOf(s)), stay = guard?.faces(now), rgb = paint || stay ? new Uint8Array(3 * now.source.length) : null;
      if (rgb && paint) now.source.forEach((s, t) => rgb.set(paint.rgb.subarray(3 * model(s), 3 * model(s) + 3), 3 * t));
      // Light and shade of one filament need no triangle of their own once the lines are laid: thousands stayed for that alone.
      const r = lighten(engine, now, rgb && { rgb, keep: Uint8Array.from(now.source, (s, t) => (stay?.[t] || (s >= 0 && paint?.mixed?.[s] && (!edged || edged[s])) ? 1 : 0)) }, { ...sizes.simplify, ...(again?.simplify && { again: again.simplify }) }, health, (pass, stage) => onStage?.('simplify', pass, stage));
      if (again && !r.mesh) return { mesh: null, done, health, other: true };
      if (r.mesh && guard && !guard.heldBy(r.mesh)) left.push('simplify');
      else if (r.mesh) {
        now = r.mesh;
        const { before, after, movedMm, toleranceMm, print, frozen } = r;
        done.simplify = { before, after, movedMm, toleranceMm, print, frozen };
        health = { ...health, ...r.health };
      } else if (r.reason === 'unsafe') left.push('simplify');
    }
  }
  if (left.length) done.left = left;
  // Last of all, as every job goes by what a triangle looks like. What is protected keeps its number, and so does a color that can be put back.
  const count = paint ? paint.rgb.length / 3 : now.source.reduce((m, s) => Math.max(m, s, likeOf(s)), -1) + 1, own = sizes.numbers && now !== mesh ? ownNumbers(now, count, paint?.rgb ?? null, guard?.faces(now), done.colours?.shadows?.map((s) => s.like)) : null, was = now;
  if (own) now = { ...now, source: own.source };
  return { mesh: now === mesh ? null : now, done, health, ...(before !== mesh && before !== was && { before }), ...(own && { lent: own.lent }) };
}

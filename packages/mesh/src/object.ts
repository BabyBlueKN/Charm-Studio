/**
 * Cutting an object off along its own edge: an apple out of two hands, an arm out of a sleeve. The surface of the object is known, the cut
 * through the inside is not. Every point inside belongs to the surface that is nearer; deeper in, where that would leave ridges, the border is
 * relaxed like a soap film, which the skin of the model holds and cuts off. That the parts have the skin that was chosen is checked afterwards.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { around, bodiesIn, concat, prepare, read, type Body, type Local, type Own, type Piece } from './cut';
import { roundingOf } from './bodies';
import { wayOut } from './choice';
import { engineBytes, isFatal, Solids, withSolids, type Engine } from './engine';
import { flatShaft, type FlatBack, type FlatBackSizes, type FlatShaft } from './flatBack';
import type { HoldSizes } from './howHeld';
import { heldIn } from './cleanSplit';
import { checkCut, refusal, type GateReport } from './gates';
import { planPulls, seamOf, type PullPeg, type PullPlan, type PullSizes, type PullWayPlan } from './pull';
import type { PegPlace } from './pegs';
import { caughtAt, takenOff, type PartsCheckSizes } from './partsCheck';
import { cameLoose, leftOf, piecesOf, type Pieces } from './pieces';
import { jointFace, pegBoxes, type KeptBox, type SourcedMesh } from './jointRoom';
import { neighboursOf } from './regions';
import { withoutStrays } from './pinchLeft';
import { connect, edges, triangleArea, unpinched, volume } from './topology';
import { toTriangle, TriTree } from './tree';
import { seenFrom } from './unseen';
import { likeOf, MeshError, type MeshErrorCode, type TriMesh, type Vec3 } from './types';

/** `mesh.shown`: only after a smooth seam (see `TriMesh`). */
export interface ObjectPart { mesh: Local; volumeMm3: number; /** Belongs to what was chosen. */ chosen: boolean }
export interface ObjectCut {
  smoothed?: boolean;
  fallbacks?: string[];
  /** What was chosen first, then the rest, each largest first. */
  parts: ObjectPart[];
  gates: GateReport;
  /** Only of a deeper cut: something of the rest lies in front of the object, so that it cannot be pulled straight out. */
  blocked: boolean;
}
/** Takes more of the inside along with each object: straight back from where it was joined, with a flat end. `gapMm`: room around that and behind it. */
export interface Deeper { depthMm: number; gapMm: number }

export type ObjectStage = 'shaping' | 'cutting' | 'checking';

/** Around the edge of the object this much stays flat, so that its edge lies on something and a ragged one does not go on down, mm. */
const LEDGE_MM = 0.2;
/** So far in front of an object something in its way is looked for, mm. */
const AHEAD_MM = 10;
/** Material that stays behind a deeper cut, mm. */
const BEHIND_MM = 0.8;

/**
 * Cuts off the triangles with a 1 in `chosen`. Throws instead of returning a result that fails a gate. `onStage` hears what is being done, and at
 * which try. `smoothSeam`: the seam is a smooth line at most one triangle from the edge of the choice, not the steps of its triangles. Where that
 * would change what was chosen, or the cut fails that way, the seam is as without it.
 */
export function cutObject(engine: Engine, mesh: TriMesh, chosen: Uint8Array, onStage: (stage: ObjectStage, attempt: number) => void = () => undefined, deeper: Deeper | null = null, smoothSeam = false): ObjectCut {
  const model = connect({ positions: mesh.positions, indices: mesh.indices }), mine = Uint8Array.from(model.source, (s) => chosen[s]!);
  const hollow = hollowOf(model);
  if (!mine.includes(1)) throw new MeshError('bad-pick', 'Choose something to cut off.');
  if (mine.every((yes, t) => yes || hollow[t])) throw new MeshError('bad-pick', 'Everything is chosen. Leave something to cut it off from.');
  const tries: [number, boolean][] = [0.37, 0.11, 0.73].map((shift) => [shift, false]);
  if (smoothSeam) tries.unshift([0.37, true]);
  let last: MeshError | undefined;
  // Where the grid of the cut happens to lie decides about faults of a thousandth of a millimetre: then it is laid another way.
  for (const [i, [shift, smooth]] of tries.entries()) {
    try {
      return withSolids((own) => {
        const shapes: Shapes = new Map(), cut = (room: boolean): ObjectCut => attempt(engine, model, mine, hollow, shift, own, mesh.source, mesh.shown, (stage) => onStage(stage, Math.max(1, i + 4 - tries.length)), shapes, deeper, room, smooth), r = cut(true);
        if (smoothSeam && !r.smoothed) (r.fallbacks ??= []).push(smooth ? 'Some edges kept their steps.' : 'The smooth cut failed. The original edge was used.');
        if (!deeper) return r;
        // Cut twice, each time checked: the rest with room for the object, and the object as it is.
        return { ...r, parts: [...cut(false).parts.filter((p) => p.chosen), ...r.parts.filter((p) => !p.chosen)], blocked: [...shapes.values()].some((c) => c.shafts.some((h) => h.blocked)) };
      });
    } catch (e) {
      // With a smooth seam nothing may fail that would not have failed anyway.
      if (!(e instanceof MeshError) || (e.code !== 'cut-failed' && !smooth)) throw e;
      if (!smooth) last = e;
    }
  }
  throw last!;
}

export interface FlatCutOut extends ObjectCut, FlatBack {}
/**
 * A small part cut off along its own edge as by `cutObject`, but with a flat back (`flatBack.ts`): where the rest has room, in a shallow seat
 * of its own outline. Throws where it is no small part, or where no such back passes the same checks as `cutObject`.
 */
export function cutFlatBack(engine: Engine, mesh: TriMesh, chosen: Uint8Array, sizes: FlatBackSizes, small: HoldSizes, onStage: (stage: ObjectStage, attempt: number) => void = () => undefined, smoothSeam = false): FlatCutOut {
  const model = connect({ positions: mesh.positions, indices: mesh.indices }), mine = Uint8Array.from(model.source, (s) => chosen[s]!), hollow = hollowOf(model);
  if (!mine.includes(1) || mine.every((yes, t) => yes || hollow[t])) throw new MeshError('bad-pick', 'Choose something to cut off, and leave something to cut it off from.');
  let last: MeshError | undefined;
  // Along the smooth line first, and in the plane of the part before square to its seam. The first seat that has room is taken; where the parts do not pass the checks with it, the next.
  for (const smooth of smoothSeam ? [true, false] : [false]) try {
    return withSolids((own) => {
      // Both ways are cut along the same faces, which take longest to work out.
      const shapes: Shapes = new Map(), backs = backsOf(shapes);
      let seatsMm = [...sizes.seatsMm], slopes = sizes.slopes, refused = '', inPlane = true;
      const next = (e: unknown): void => {
        if (!inPlane || !(e instanceof MeshError) || e.code === 'bad-pick') throw e;
        [seatsMm, slopes, refused, inPlane] = [[...sizes.seatsMm], sizes.slopes, '', false];
      };
      for (;;) {
        const flat = { ...sizes, seatsMm, slopes, small, inPlane }, cut = (room: boolean): ObjectCut => attempt(engine, model, mine, hollow, 0.37, own, mesh.source, mesh.shown, (stage) => onStage(stage, smooth ? 1 : 2), shapes, null, room, smooth, null, flat);
        try {
          const part = cut(false), made = backs(), rest = cut(true);
          if (made.length !== 1) throw new MeshError('bad-pick', 'What was chosen is not one piece.');
          const parts = [...part.parts.filter((p) => p.chosen), ...rest.parts.filter((p) => !p.chosen)].map((p) => ({ ...p, mesh: withoutStrays(unpinched(p.mesh)) }));
          // Pulled straight off, nothing of the rest may be in its way: a petal can lie under a lock of hair.
          const { frame } = made[0]!, held = withSolids((brief) => {
            const solid = (m: TriMesh): Manifold => brief(new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices })));
            return parts.some((p) => p.chosen && parts.some((o) => !o.chosen && heldIn(engine, solid(p.mesh), solid(o.mesh), frame, null)));
          });
          if (held) throw new MeshError('held', 'Something of the rest is in its way.');
          return { ...part, parts, ...made[0]! };
        } catch (e) {
          const used = backs()[0];
          // Refused for the same reason with other walls: it does not lie in the seat, and each further one takes as long.
          if (!(e instanceof MeshError) || e.code === 'bad-pick' || !used || refused === e.message) next(e);
          else {
            refused = e.message;
            // First the same seat with steeper walls, then a shallower one.
            if (used.slope) [seatsMm, slopes] = [seatsMm.filter((mm) => mm <= used.seatMm), slopes.filter((v) => v < used.slope)];
            else [seatsMm, slopes] = [seatsMm.filter((mm) => mm < used.seatMm), sizes.slopes];
            if (!seatsMm.length) next(e);
          }
          for (const shape of shapes.values()) delete shape.flat;
        }
      }
    });
  } catch (e) {
    if (!(e instanceof MeshError) || e.code === 'bad-pick') throw e;
    last = e;
  }
  throw last!;
}
/** Where a peg goes, as the joint is told of it. */
function placeOf({ at: [a, b], deg, widthMm, from, to, deepMm, rootMm }: PullPeg, [u, v, w]: readonly [Vec3, Vec3, Vec3]): PegPlace {
  const low = from + rootMm, high = to - deepMm, h = (low + high) / 2, c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), mix = (x: number, y: number, z: number): Vec3 => [0, 1, 2].map((k) => x * u[k]! + y * v[k]! + z * w[k]!) as Vec3;
  return { at: mix(a, b, h), way: w, side: mix(c, s, 0), widthMm, deepMm, riseMm: Math.max(0, high - low) };
}
/** The flat backs that were made. */
const backsOf = (shapes: Shapes) => (): FlatBack[] => [...shapes.values()].flatMap((s) => (s.flat ? [s.flat.made] : []));

export interface PullCut extends ObjectCut {
  /** The way the part comes off, and the pegs it goes on: they stand on the rest. With `placesOnly` nothing is made of them: `placesOf`. */
  way: Vec3;
  /** Which of the ways that were looked at it is, counted from the first (`onlyWay`, `notWays` of `PullSizes`). */
  at: number;
  pegs: PullPeg[];
  places: PegPlace[];
  /** Skin that lies on the wrong side of the way, mm2. */
  wrongMm2: number;
  /**
   * Triangles of the file on loose pieces of the rest that went with the part, as asked: something of another colour that hangs on it alone, or
   * a piece inside of which little shows (`looseAlong`). Their skin is on another part than its colour says and is no fault of the seam.
   */
  along?: number[];
  /** Behind the seam it has a taper and then a flat face (`flat` of `PullSizes`). */
  flat?: true;
  /** Along `way` it would catch, and this way, a little aside of it, it comes off: loose pegs have to go so (`PartsCheckSizes.aside`). */
  aside?: Vec3;
}
/**
 * What is chosen cut so that it comes straight off the rest (`pull.ts`), with square pegs that stand on the rest. Throws where it has no
 * such way (`held`), or where the cut does not pass the same checks as `cutObject`. `along`: a small piece of the rest that would hang on
 * nothing more goes with the part, where there is no way without that. `failed`: for the two in turn, with the same set: the ways that failed
 * without that, for a reason that it would not change. The second time only the others are tried.
 */
export function cutPull(...given: PullAsk): PullCut {
  const [engine, mesh, chosen, plain, onStage, along, failed, fits, placesOnly, tries] = given, { pastMm, moreMm2, ...flat } = plain.flat ?? {};
  if (!plain.flat || pastMm === undefined || moreMm2 === undefined) return cutPullOnce(...given);
  // The way is chosen without it, and only that one is then cut with the face a little higher: where that changes the seam or is refused, as on a
  // neck whose skin stayed behind, the cut stays as it was.
  const low = { ...plain.flat, pastMm: undefined, moreMm2: undefined }, cut = cutPullOnce(engine, mesh, chosen, { ...plain, flat: low }, onStage, along, failed, fits, placesOnly, tries);
  if (!cut.flat || plain.notWays?.length) return cut;
  try {
    const higher = cutPullOnce(engine, mesh, chosen, { ...plain, flat: { ...low, ...flat, pastMm, moreMm2: undefined }, onlyWay: cut.at }, onStage, along, undefined, fits, placesOnly);
    const free = (c: PullCut): boolean => !plain.comesOff || comesOff(c, plain.comesOff, plain.looseMm3);
    if (higher.flat && higher.parts.length <= cut.parts.length && leftBehind(mesh, chosen, higher) <= leftBehind(mesh, chosen, cut) + moreMm2 && (free(higher) || !free(cut))) return higher;
  } catch (e) {
    if (!(e instanceof MeshError) || !REFUSALS.has(e.code)) throw e;
  }
  return cut;
}
/** Skin that lies on the other side than was chosen, mm2. */
function leftBehind(mesh: TriMesh, chosen: Uint8Array, { parts }: PullCut): number {
  const on = new Map<number, number>();
  chosen.forEach((yes, t) => on.set(mesh.source ? mesh.source[t]! : t, yes));
  return parts.reduce((sum, { mesh: m, chosen: part }) => m.source.reduce((a, s, t) => (s >= 0 && on.has(s) && !!on.get(s) !== part ? a + triangleArea(m.positions, m.indices, t) : a), sum), 0);
}
type PullAsk = Parameters<typeof cutPullWith> extends [Own, ...infer R] ? R : never;
function cutPullOnce(...given: PullAsk): PullCut {
  const [, mesh, chosen, plain, , along = false, failed, fits, placesOnly = false, tries] = given, was = fits ? undefined : knownAs(`${printOf(mesh, chosen, plain)}/${!!plain.own}`).refused, key = `${along}/${placesOnly}/${failed ? [...failed].join() : '-'}/${plain.onlyWay ?? '-'}/${plain.notWays?.join() ?? '-'}`, no = was?.get(key);
  // Asked for once more just as before: refused as before, without going through all of it again.
  if (no) {
    no.failed.forEach((i) => failed?.add(i));
    throw new MeshError(no.code, no.message, no.at);
  }
  const solids = new Solids(), kept = tries?.lumps.size;
  try {
    return cutPullWith(solids.own, ...given);
  } catch (e) {
    if (e instanceof MeshError && REFUSALS.has(e.code)) was?.set(key, { code: e.code, message: e.message, at: e.at, failed: [...(failed ?? [])] });
    throw e;
  } finally {
    // A lump that is kept still needs the cutters of this cut.
    if (tries && tries.lumps.size !== kept) tries.behind.push(solids);
    else solids.free();
  }
}
/** Of a cut along one way that leaves a lump: how large that is, and, while there is room for it, the cut itself, so that it can be gone on with. */
interface LumpTry { mm2: number; r: ObjectCut; shapes: Shapes; solids: Solids }
/** With more memory than this in the engine no lump is kept as solids between two cuts, only how large it was. */
const TRIES_MOST_BYTES = 1 << 30;
/**
 * What the cuts of one search for the best way (`onlyWay`, `notWays`) found out about the ways: the next cut of the search goes through the
 * ways before its own again, and each of them comes out the same. Good for one choice with one set of sizes and one `fits`; for others it
 * knows nothing. Nothing else is kept, such as the cutters of a way that is cut anew: the library puts the triangles of a cut in the order
 * in which its solids were made, so those of a cut made again have to be new as well. To be freed at the end.
 */
export class PullTries {
  /** By way: what came of it, but for what hangs on which other ways are left. */
  readonly ends = new Map<string, { cut: PullCut | number | null } | { error: MeshError }>();
  readonly lumps = new Map<string, LumpTry>();
  /** The cuts that catch on their way out: looked at once. */
  readonly caught = new Set<PullCut>();
  /** The solids of whole cuts that the lumps still need. */
  readonly behind: Solids[] = [];
  private print: string | null = null;
  /** Whether a cut with this print is one of those it knows; the first one settles it. */
  knows(print: string): boolean { return (this.print ??= print) === print; }
  free(): void {
    for (const q of [...[...this.lumps.values()].map((l) => l.solids), ...this.behind]) q.free();
    this.lumps.clear();
    this.behind.length = 0;
  }
}
/** What the shape itself is to blame for, and not a lack of room or time. */
const REFUSALS = new Set<MeshErrorCode>(['held', 'falls-apart', 'cut-failed']);
function cutPullWith(keep: Own, engine: Engine, mesh: TriMesh, chosen: Uint8Array, plain: PullSizes, onStage: (stage: ObjectStage, attempt: number) => void = () => undefined, along = false, failed?: Set<number>, fits?: (cut: PullCut) => boolean, placesOnly = false, tries?: PullTries): PullCut {
  const { wide } = plain, sizes: PullSizes = wide ? { ...plain, ...wide } : plain, model = connect({ positions: mesh.positions, indices: mesh.indices }), mine = Uint8Array.from(model.source, (s) => chosen[s]!), hollow = hollowOf(model);
  if (!mine.includes(1) || mine.every((yes, t) => yes || hollow[t])) throw new MeshError('bad-pick', 'Choose something to cut off, and leave something to cut it off from.');
  onStage('shaping', 1);
  // A part that waits for another one is asked for again and again: what had no way then has none now.
  const print = printOf(mesh, chosen, sizes), same = knownAs(`${print}/${!!sizes.own}`), ways = waysAs(print), takesOf = along ? (failed ? [true] : [false, true]) : [false];
  if (same.held) throw heldFast();
  if (!failed?.size && takesOf.every((takes) => same.apart[Number(takes)])) throw fallenApart();
  const seen = mesh.source ? Uint8Array.from(model.source, (s) => Number(mesh.source![s]! !== -1)) : null;
  if (seen) {
    withHidden(model, mine, seen);
    if (sizes.straySkinMm2) withoutStraySkin(model, mine, seen, sizes.straySkinMm2, sizes.strayHidden, sizes.strayNearMm, sizes.behind && Uint8Array.from(model.source, (s) => { const of = mesh.source![s]!; return Number(sizes.behind!.has(of < 0 ? likeOf(of) : of)); }));
    if (sizes.shortHidden) shortenHidden(model, mine, seen, sizes.shortHidden);
  }
  // Looked at once, and only when something is in the way or it is to count.
  const seenNow = (): Uint8Array => (ways.shown ??= seenFrom(model, sizes.sight));
  const plans = ways.plans ??= planPulls(model, mine, sizes, seen, sizes.unseenLess ? seenNow().map((yes, t) => Number(yes && (!seen || seen[t]))) : seen);
  if (!plans.length) {
    same.held = true;
    throw heldFast();
  }
  const noWay = (takes: boolean): boolean => (same.apart[Number(takes)] ||= plans.every((plan) => !plan(takes, !!sizes.own)));
  // Where nothing may go along and there is no way, whoever asks will want to know next whether there is one with that: with the ways at hand it is soon told.
  // (When every way had failed before, that is the reason, and it is said below.)
  if (plans.some((_, i) => !failed?.has(i)) && takesOf.every(noWay)) {
    noWay(true);
    throw fallenApart();
  }
  // Retain only the two unmodified cutters per way. Loose pieces, catching and clearance checks are per attempt.
  let bodies: Body[] | undefined;
  const pairs: { plan: PullPlan; sizes: PullSizes; body: number; pair: ReturnType<typeof pulled> }[] = [];
  const memo = tries?.knows(`${print}/${!!sizes.own}/${placesOnly}`) ? tries : undefined;
  let last: MeshError | undefined, apart = false, catches: PullCut | undefined;
  const tried = failed ?? new Set<number>(), lumps: { mm2: number; again: () => PullCut | null }[] = [], unfit = (): MeshError => new MeshError('cut-failed', 'Cut so, too much of the skin would be missing.');
  // Asked for one way only, or for any but some: the others count as not there.
  const wanted = (j: number): boolean => (sizes.onlyWay === undefined || j === sizes.onlyWay) && !sizes.notWays?.includes(j);
  for (const takes of takesOf) for (const [i, plan] of plans.entries()) {
    if (tried.has(i) || !wanted(i)) continue;
    onStage('shaping', i + 1);
    const pull = plan(takes, !!sizes.own);
    if (!pull) {
      apart = true;
      continue;
    }
    let finishing = false;
    const goesOn = (lump: number): boolean => !!catches || (!takes && along) || plans.some((_, j) => j > i && wanted(j)) || lumps.some((q) => q.mm2 <= lump);
    // With what would catch taken off; once more looked for at other distances, where its faces came to lie too close; and as it is where neither passes the checks.
    for (const free of [1, sizes.catchAgain, 0]) try {
      // One that takes nothing off what catches is no better than one that still does.
      if (!free && catches) break;
      const name = `${i}/${takes}/${free}`;
      const madeWith = (all: Solids, last: boolean, sizes: PullSizes, which: string): PullCut | number | 'narrow' | null => {
        const { own } = all, cutters: Pull['cutters'] = (body, make) => {
          const saved = pairs.find((p) => p.plan === pull && p.sizes === sizes && p.body === body);
          if (saved) return saved.pair;
          // Bound the live solids even on a model with many bodies or a second set of peg sizes.
          if (pairs.length >= plans.length) return make(own);
          const pair = make(keep);
          pairs.push({ plan: pull, sizes, body, pair });
          return pair;
        };
        const known = memo?.lumps.get(`${name}/${which}`), shift = 0.37, shapes: Shapes = known?.shapes ?? new Map(), cut = (room: boolean): ObjectCut => attempt(engine, model, mine, hollow, shift, own, mesh.source, mesh.shown, (stage) => onStage(stage, i + 1), shapes, null, room, false, { ...pull, sizes, free, takes, cutters, seen: seenNow, ...(placesOnly && { pegs: [] }) }, null, (bodies ??= bodiesIn(model)));
        // Cut twice, each time checked: the part as it is, and the rest with room round the pegs' holes and behind the face. The part first: what of the rest goes along with it is then taken off the rest.
        const r = known?.r ?? cut(false), way = pull.frame[2], lump = known ? (last ? 0 : known.mm2) : last || sizes.lumpMm2 === undefined ? 0 : lumpOf(model, mine, seenNow(), (t) => (mesh.source ? mesh.source[model.source[t]!]! : model.source[t]!), r.parts);
        if (!last && lump > (sizes.lumpMm2 ?? Infinity)) {
          // If this would be the very next fallback, finish the checked cut now. Earlier ties still go first, and so does one that only catches.
          if (goesOn(lump)) {
            if (memo && !known && engineBytes(engine) < TRIES_MOST_BYTES) memo.lumps.set(`${name}/${which}`, { mm2: lump, r, shapes, solids: all });
            return lump;
          }
          finishing = true;
        }
        // How wide the joint is shows on the parts: one that is too small for the sizes of a wide one is cut again with its own.
        if (sizes !== plain && !isWide(r.parts, pegBoxes({ way, pegs: placesOnly ? [] : pull.pegs }, sizes.pegGapMm, sizes.endGapMm), wide!.leastAcrossMm)) return 'narrow';
        const rest = cut(true).parts.filter((p) => !p.chosen);
        const gone = new Set<number>();
        for (const shape of shapes.values()) for (const t of [...(shape.along ?? []), ...(shape.went ?? [])]) { const s = mesh.source ? mesh.source[model.source[t]!]! : model.source[t]!; if (s >= 0) gone.add(s); }
        const both: PullCut = { ...r, ...(gone.size && { along: [...gone] }), parts: [...r.parts.filter((p) => p.chosen), ...rest].map((p) => ({ ...p, mesh: withoutStrays(unpinched(p.mesh)) })), way, at: i, wrongMm2: pull.wrongMm2, pegs: pull.pegs, places: pull.pegs.map((q) => placeOf(q, pull.frame)), ...(pull.flat && { flat: true as const }) };
        return !fits || fits(both) ? both : null;
      };
      const made = (last: boolean, sizes: PullSizes): PullCut | number | 'narrow' | null => {
        const which = sizes === plain ? 'plain' : 'wide', all = memo?.lumps.get(`${name}/${which}`)?.solids ?? new Solids();
        try {
          return madeWith(all, last, sizes, which);
        } finally {
          // What is kept for the next cut is freed with the rest of it.
          if (![...(memo?.lumps.values() ?? [])].some((q) => q.solids === all)) all.free();
        }
      };
      const sized = (last: boolean): PullCut | number | null => {
        const cut = made(last, sizes);
        if (cut !== 'narrow') return cut;
        const plainCut = made(last || finishing, plain) as PullCut | number | null;
        if (plainCut && typeof plainCut !== 'number') (plainCut.fallbacks ??= []).push('The joint was too narrow for a wide fit. A regular joint was used.');
        return plainCut;
      }, outcome = (): PullCut | number | null => {
        const end = memo?.ends.get(name);
        if (end && 'error' in end) throw end.error;
        // A lump may be the way to go on with now that others are left out.
        if (end && (typeof end.cut !== 'number' || goesOn(end.cut))) return end.cut;
        try {
          const cut = sized(false);
          if (!finishing) memo?.ends.set(name, { cut });
          return cut;
        } catch (e) {
          if (!finishing && e instanceof MeshError && (e.code === 'cut-failed' || e.code === 'falls-apart')) memo?.ends.set(name, { error: e });
          throw e;
        }
      }, cut = outcome();
      if (cut === null) {
        // Not good enough for who asked: the next way may be, and so may this one once loose pieces go along with the part (`againAlong`).
        last = unfit();
        if ((takes || !sizes.againAlong) && !finishing) tried.add(i);
        break;
      }
      if (typeof cut === 'number') {
        lumps.push({ mm2: cut, again: () => sized(true) as PullCut | null });
        break;
      }
      if (finishing || !plain.comesOff) return cut;
      if (!memo?.caught.has(cut) && comesOff(cut, plain.comesOff, plain.looseMm3)) return cut;
      memo?.caught.add(cut);
      catches ??= cut;
    } catch (e) {
      if (!(e instanceof MeshError) || (e.code !== 'cut-failed' && e.code !== 'falls-apart')) throw e;
      last = e;
      // Like a deferred fallback below, this gets no further catch retries and leaves the shared set alone.
      if (finishing) {
        if (e.code === 'falls-apart') apart = true;
        break;
      }
      // What comes loose does so with or without what would catch.
      if (e.code === 'falls-apart') {
        apart = true;
        tried.delete(i);
        break;
      }
      // Tried once more with pieces that go along only where one would have come loose.
      tried.add(i);
    }
  }
  // None comes off better: then the first one, and the check of the parts says that it catches.
  if (catches) return catches;
  // No way without a lump: the one with the smallest.
  for (const { again } of lumps.sort((a, b) => a.mm2 - b.mm2)) try {
    const cut = again();
    if (cut) return cut;
    last = unfit();
  } catch (e) {
    if (!(e instanceof MeshError) || (e.code !== 'cut-failed' && e.code !== 'falls-apart')) throw e;
    last = e;
    if (e.code === 'falls-apart') apart = true;
  }
  // Once more is off, nothing may hang on what is chosen any more: that is worth knowing before any other reason.
  // Nothing was tried when every way had failed before (`failed`).
  throw apart ? fallenApart() : last ?? unfit();
}
const heldFast = (): MeshError => new MeshError('held', 'What you chose cannot be pulled straight off.'), fallenApart = (): MeshError => new MeshError('falls-apart', 'Cut so, the rest would fall apart.');
/** What is known of a choice before anything is cut. `apart`: no way leaves the rest in one piece, first with nothing going along with the part, then with a small piece. */
interface Known { held: boolean; apart: [boolean, boolean]; /** By what else was asked: the cuts that were refused, and the ways that had failed by then. */ refused: Map<string, { code: MeshErrorCode; message: string; at?: Vec3; failed: number[] }> }
/** The ways out and what shows of the model: large, so kept only of what was asked for last, and the same with and without `own`. */
interface Ways { print: string; plans?: PullWayPlan[]; shown?: Uint8Array }
/** As many as `pullOf` of the app has lines for one part. */
const WAYS_MOST = 2, waysOf: Ways[] = [];
const knownOf = new Map<string, Known>(), KNOWN_MOST = 200;
/** A print of all that the ways are worked out from: that is all but `own`, and but which of the ways are asked for (`onlyWay`, `notWays`). */
function printOf({ positions, indices, source }: TriMesh, chosen: Uint8Array, sizes: PullSizes): string {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  const add = (list: Uint32Array | Uint8Array): void => {
    a = Math.imul(a ^ list.length, 0x01000193);
    for (let i = 0; i < list.length; i++) {
      a = Math.imul(a ^ list[i]!, 0x01000193);
      b = Math.imul((b << 13) | (b >>> 19), 5) + (list[i]! ^ a) | 0;
    }
  }, words = (q: Float32Array | Uint32Array | Int32Array): Uint32Array => new Uint32Array(q.buffer, q.byteOffset, q.length);
  add(words(positions));
  add(words(indices));
  if (source) add(words(source));
  add(chosen);
  if (sizes.behind) add(Uint32Array.from(sizes.behind));
  return `${a}/${b}/${positions.length}/${indices.length}/${source?.length}/${JSON.stringify({ ...sizes, behind: undefined, own: undefined, onlyWay: undefined, notWays: undefined })}`;
}
function waysAs(print: string): Ways {
  const at = waysOf.findIndex((q) => q.print === print), ways = at < 0 ? { print } : waysOf.splice(at, 1)[0]!;
  waysOf.push(ways);
  if (waysOf.length > WAYS_MOST) waysOf.shift();
  return ways;
}
function knownAs(key: string): Known {
  const was = knownOf.get(key) ?? { held: false, apart: [false, false], refused: new Map() };
  // The one asked for last goes last, and the oldest goes out.
  knownOf.delete(key);
  knownOf.set(key, was);
  if (knownOf.size > KNOWN_MOST) knownOf.delete(knownOf.keys().next().value!);
  return was;
}
/** Whether what was chosen can be taken off the rest. Where that goes aside of the way of the cut only, the cut keeps that way (`aside`). Specks are left out: they are no parts. */
function comesOff(cut: PullCut, { aside, ...sizes }: PartsCheckSizes, leastMm3: number): boolean {
  // Its own pegs lead it straight.
  const { parts, way, pegs } = cut, asked: PartsCheckSizes = aside && !pegs.length ? { ...sizes, aside } : sizes, off = parts.filter((p) => p.chosen && volume(p.mesh) >= leastMm3), all = [...off, ...parts.filter((p) => !p.chosen && volume(p.mesh) >= leastMm3)].map((p) => ({ mesh: p.mesh, ways: p.chosen ? [way] : [] }));
  const ways = off.map((_, i) => takenOff(all, i, asked));
  if (ways.some((w) => !w)) return false;
  const first = asked.aside && ways.length === 1 ? ways[0] : null;
  if (first?.way && first.deg > 0.5) cut.aside = first.way;
  return true;
}
/**
 * Whether a cut comes off as `cutPull` asks of every way it tries (`comesOff` of its sizes), with `parts` in place of its own: what became
 * of them since, as after their seams were made even. `cutPull` gives a cut that catches where no way comes off, and may be asked for one
 * way only: who weighs cuts against each other asks this of each one. Where it comes off, the cut is told the way it does so with these
 * parts (`aside`), in place of the one found with its own: beside the way of the cut, or straight along it, and then it has none.
 */
export function comesOffWith(cut: PullCut, parts: PullCut['parts'], sizes: PartsCheckSizes, leastMm3: number): boolean {
  const now: PullCut = { ...cut, parts: [...parts] };
  delete now.aside;
  if (!comesOff(now, sizes, leastMm3)) return false;
  if (now.aside) cut.aside = now.aside;
  else delete cut.aside;
  return true;
}
/**
 * Where a cut catches with `parts` in place of its own, along the way it is told to come off by (`aside`, else its own way): places on
 * what was chosen and on the rest, as `caughtAt` finds them. For who made the seams of a cut even that came off, and finds that it no longer does.
 */
export function catchesAt(cut: PullCut, parts: PullCut['parts'], sizes: PartsCheckSizes, leastMm3: number): Vec3[] {
  const off = parts.filter((p) => p.chosen && volume(p.mesh) >= leastMm3), all = [...off, ...parts.filter((p) => !p.chosen && volume(p.mesh) >= leastMm3)].map((p) => ({ mesh: p.mesh, ways: p.chosen ? [cut.way] : [] }));
  return off.flatMap((_, i) => caughtAt(all, i, cut.aside ?? cut.way, sizes));
}
/** Something of the rest that lies on the part with less of its edge than this, a share, torn off the rest goes along with the part as a whole. */
const TORN = 0.1;
/** The largest lump of skin that shows and lies on the wrong part, mm2: of what was chosen on the rest, or of the rest on what was chosen. `from`: which triangle of the file one of the model is of; the parts say so of theirs. One that belongs to both is not counted. */
export function lumpOf({ positions: p, indices: x }: TriMesh, mine: Uint8Array, seen: Uint8Array, from: (t: number) => number, parts: readonly { chosen: boolean; mesh: Pick<TriMesh, 'positions' | 'indices'> & { source: ArrayLike<number> } }[]): number {
  // The line may have divided a triangle of the file: a piece of it counts for no more than its share of what is wrong.
  const n = mine.length, all = new Map<number, number>(), wrong = [new Map<number, number>(), new Map<number, number>()] as const, side = new Map<number, number>();
  for (let t = 0; t < n; t++) { const s = from(t); if (s < 0) continue; side.set(s, (side.get(s) ?? 0) | (mine[t] ? 1 : 2)); all.set(s, (all.get(s) ?? 0) + triangleArea(p, x, t)); }
  for (const { chosen, mesh: m } of parts) for (let t = 0; t < m.source.length; t++) {
    const s = m.source[t]!;
    if (s >= 0 && side.get(s) === (chosen ? 2 : 1)) { const to = wrong[chosen ? 1 : 0]!; to.set(s, (to.get(s) ?? 0) + triangleArea(m.positions, m.indices, t)); }
  }
  const near = neighboursOf(x, p.length / 3), done = new Uint8Array(n), bad = (t: number): boolean => Boolean(seen[t]) && (wrong[mine[t] ? 0 : 1]!.get(from(t)) ?? 0) > triangleArea(p, x, t) / 2;
  // Not the line round it, whose triangles are of both, nor what nobody sees.
  const stays = (t: number): boolean => Boolean(seen[t]) && side.get(from(t)) === (mine[t] ? 1 : 2);
  let most = 0;
  for (let first = 0; first < n; first++) {
    if (done[first] || !bad(first)) continue;
    const list = [first];
    done[first] = 1;
    let mm2 = 0, torn = 0, edge = 0;
    for (let i = 0; i < list.length; i++) {
      const s = from(list[i]!);
      mm2 += triangleArea(p, x, list[i]!) * Math.min(1, wrong[mine[first] ? 0 : 1]!.get(s)! / all.get(s)!);
      for (let k = 0; k < 3; k++) {
        const o = near[3 * list[i]! + k]!, same = o >= 0 && mine[o] === mine[first];
        if (same && bad(o)) { if (!done[o]) { done[o] = 1; list.push(o); } } else { edge++; torn += Number(same && stays(o)); }
      }
    }
    // A flower in the hair goes along whole: nothing was torn off.
    if (!mine[first] && torn < TORN * edge) continue;
    most = Math.max(most, mm2);
  }
  return most;
}
/** Whether what was chosen meets the rest over a face at least so wide, mm. */
const isWide = (parts: ObjectCut['parts'], keep: readonly KeptBox[], leastMm: number): boolean => {
  const [on, off] = [true, false].map((yes) => parts.filter((p) => p.chosen === yes).map((p) => p.mesh as SourcedMesh)) as [SourcedMesh[], SourcedMesh[]];
  return on.reduce((s, a) => s + off.reduce((n, b) => n + (jointFace(a, b, { keep })?.areaMm2 ?? 0), 0), 0) >= (Math.PI / 4) * leastMm ** 2;
};
type Pull = PullPlan & { cutters: (body: number, make: (keep: Own) => ReturnType<typeof pulled>) => ReturnType<typeof pulled>; sizes: PullSizes; free: number; takes: boolean; /** Which triangles of the model show. */ seen: () => Uint8Array };
/** What stands loose beside a filled part and is smaller than this is left over from joining the two, mm3: a dot of 0.17 mm. */
const SPLINTER_MM3 = 0.005;
/** Without the hollows that filling closed off, under the round of a petal: shells that look inward. Those of the model are kept apart from it. And without splinters beside it. */
export function withoutVoids(mesh: Local): Local {
  const { shell, shells } = edges(mesh.indices), { positions: p, indices: x } = mesh, sum = new Float64Array(shells);
  shell.forEach((s, t) => {
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!];
    sum[s]! += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  });
  // The sums are six times the volume. The largest always stays.
  const least = Math.min(6 * SPLINTER_MM3, sum.reduce((a, b) => Math.max(a, b), 0)), stays = Array.from(shell, (_, t) => t).filter((t) => sum[shell[t]!]! > 0 && sum[shell[t]!]! >= least);
  if (stays.length === shell.length) return mesh;
  return connect({ positions: p, indices: Uint32Array.from(stays.flatMap((t) => [x[3 * t]!, x[3 * t + 1]!, x[3 * t + 2]!])), source: Int32Array.from(stays, (t) => mesh.source[t]!) });
}
/**
 * What of the part would still catch on something of the rest on its way out, beside the seam, where the skin and not the sheet decides:
 * it stays with the rest, behind what it catches on (`off`). Nothing when that is much of the part: then it is held for another reason.
 * What cannot stay, as it hangs on the part alone or more of the part hangs on it, catches with something in its way. Of these two the one
 * goes that shows less: a lump on the inner side of a lock (`drops`), or what of the rest is in its way, such as the back of an ear (`gives`).
 */
export function caught(engine: Engine, own: Own, whole: Manifold, cut: { cutter: Manifold; rest: Manifold }, way: Vec3, sizes: PullSizes, skinOf: (m: Manifold) => Looks, isPart: (m: Manifold) => boolean, cuts?: Between): Caught {
  const held = new Set<Manifold>();
  try {
    return caughtWith(held, engine, own, whole, cut, way, sizes, skinOf, isPart, cuts);
  } finally {
    for (const q of held) q.delete();
  }
}
interface Caught { off: Manifold | null; gives: Gives[]; drops: Manifold[]; scrapes: Gives[] }
/** `held`: solids that are freed as soon as others take their place, and at the end those still in it. */
function caughtWith(held: Set<Manifold>, engine: Engine, own: Own, whole: Manifold, { cutter, rest }: { cutter: Manifold; rest: Manifold }, way: Vec3, sizes: PullSizes, skinOf: (m: Manifold) => Looks, isPart: (m: Manifold) => boolean, cuts?: Between): Caught {
  const { catchMm, catchLeastMm3, catchShare, givesMm3, givesSeenMm2, dropsSeenMm2, dropsOtherMm2 } = sizes;
  // What is only needed here is freed here, and the large ones at once: on a large figure the library has no room to keep them.
  return withSolids((mine) => {
    const { inside, outside, loose: looseOutside } = cuts ?? between(mine, whole), part = inside(cutter), left = outside(rest), moved = (m: Manifold, by: number): Manifold => m.translate([by * way[0], by * way[1], by * way[2]]);
    const pieces = (m: Manifold): Manifold[] => m.decompose().filter((q) => (q.volume() >= catchLeastMm3 ? !!mine(q) : (q.delete(), false)));
    // Pieces by simple shapes, each drawn out between the two places that `ends` gives. Only the whole is kept, not the hundreds of shapes it is made of.
    const swept = (list: Manifold[], ends: (now: Own, shape: Manifold) => Manifold[]): Manifold => withSolids((now) => {
      const all = mine(engine.Manifold.union(list.flatMap((q) => simple(now, q, SWEPT_HALVINGS)).map((h) => now(engine.Manifold.hull(ends(now, h))))));
      all.volume();
      return all;
    });
    // What stands in the way, where it stands. All of the rest is asked: cut down to what lies near first, its long triangles end elsewhere and the last digits differ.
    const before = catchMm.flatMap((s) => withSolids((now) => pieces(now(cutter.intersect(now(moved(left, -s)))))).map((q) => mine(moved(q, s))));
    if (!before.length && !givesMm3) return { off: null, gives: [], drops: [], scrapes: [] };
    // Everything behind that, as far back as the part goes: each piece by simple shapes, drawn out backwards. Its front lies a little inside what stands there, on no skin of the model.
    const { min, max } = part.boundingBox(), long = Math.hypot(...max.map((v, k) => v - min[k]!)), stands = before.length ? mine(engine.Manifold.union(before)).decompose().map(mine) : [];
    const behind = !stands.length ? null : swept(stands, (now, h) => [now(moved(h, FRONT_MM)), now(moved(h, -long))]);
    // Taken out of the cutter, not out of the part: a face of it on the skin of the model would be taken for that skin.
    const found = behind ? withSolids((now) => pieces(now(cutter.intersect(behind)))) : [];
    // What would cut the part in two, at a thin neck, stays on it: looked for by halves.
    const most = SEVERED_SHARE * part.volume(), largeOf = ({ mm3 }: Pieces): number => mm3.filter((v) => v > most).length, off: Manifold[] = [];
    // Of a part of several pieces each is looked at by itself: one that goes whole would make up for another that is cut in two.
    // Splits saved before that (without `givesMm3`) only count the pieces, and come out as they did.
    const inOne = (was: Pieces, now: Pieces): boolean => { if (!givesMm3) return largeOf(now) <= largeOf(was); const of = leftOf(was, now), seen = new Set<number>(); return of.every((from, i) => now.mm3[i]! <= most || (!seen.has(from) && !!seen.add(from))); };
    let rests = part, inRests = piecesOf(part);
    const take = (bits: Manifold[]): void => {
      const next = withSolids((now) => { const less = rests.subtract(now(engine.Manifold.union(bits))); less.volume(); return less; }), inNext = piecesOf(next);
      if (inOne(inRests, inNext)) {
        if (rests !== part) rests.delete();
        rests = next;
        inRests = inNext;
        off.push(...bits);
        return;
      }
      next.delete();
      if (bits.length > 1) for (const half of [bits.slice(0, bits.length >> 1), bits.slice(bits.length >> 1)]) take(half);
    };
    if (found.length) take(found);
    if (rests !== part) rests.delete();
    // What of the rest hangs on nothing goes with the part, and would catch: what was taken off just now, and what the cut leaves behind
    // anyway. So does what would cut the part in two. All that stays on the part, and what it catches on gives way.
    const gives: Gives[] = [], drops: Manifold[] = [], scrapes: Gives[] = [];
    // All that is left out counts together, and so does all that gives way: many small bits come to no more than one.
    const lost = { seenMm2: 0, otherMm2: 0, mm3: 0 }, given = { seenMm2: 0, mm3: 0, severedMm3: 0 };
    if (givesMm3) {
      const looksAt = (m: Manifold, mm3: number): Looks | null => (mm3 <= givesMm3 ? skinOf(m) : null);
      const mayGo = (l: Looks | null, mm3: number): boolean => !!l && lost.otherMm2 + l.otherMm2 <= dropsOtherMm2 && lost.seenMm2 + l.seenMm2 <= dropsSeenMm2 && lost.mm3 + mm3 <= givesMm3;
      const goes = (l: Looks, mm3: number): void => { lost.otherMm2 += l.otherMm2; lost.seenMm2 += l.seenMm2; lost.mm3 += mm3; };
      // The large ones are freed at once here too: only what is loose is kept.
      const loose = [...withSolids((now) => {
        // With the room the rest is cut with: what hangs on by a thread without it comes loose there, and would be on neither part. (`backShare`: splits saved before that stay as they are.)
        const by = sizes.backShare === undefined ? cutter : rest;
        return off.length ? butLargest(mine, now(whole.subtract(now(by.subtract(now(engine.Manifold.union(off)))))), catchLeastMm3) : looseOutside(by);
      })].filter((q) => {
        if (q.volume() < catchLeastMm3) return false;
        if (!sizes.own || q.volume() < sizes.ownMm3 || goesAlong(sizes, q.volume(), part.volume(), () => skinOf(q).seenMm2, () => q.surfaceArea())) return true;
        // As large as a part of its own, but nearly all of its skin was chosen: it goes back to the part all the same.
        const l = skinOf(q), back = sizes.backShare !== undefined && l.seenMm2 - l.otherMm2 > sizes.backShare * l.seenMm2;
        return back;
      });
      const left1 = new Set<Manifold>(), necks = found.filter((q) => !off.includes(q));
      // What stays on the part as well goes along, and is in nobody's way.
      // The tips of the rest that lie on the part's side of the cut are, with what the gap takes of them: they go back to the rest.
      const tips = withSolids((now) => { const all = now(whole.intersect(rest)).decompose(); return all.filter((q) => (q.volume() <= most && q.volume() >= catchLeastMm3 ? !!mine(q) : (now(q), false))); }).filter((q) => !isPart(q)), alone = tips.length ? mine(part.subtract(mine(engine.Manifold.union(tips)))) : part;
      const without = loose.length ? mine(left.subtract(mine(engine.Manifold.union(loose)))) : left, others = tips.length ? mine(engine.Manifold.union([without, ...tips])) : without;
      // What is taken off the part stays with the rest as well, but for what of it is loose: a path through it takes it away like any other.
      const withRest = (): Manifold | null => {
        if (!off.length) return null;
        const stays = withSolids((now) => { const q = now(whole.intersect(now(engine.Manifold.union(off)))), bare = loose.length ? q.subtract(now(engine.Manifold.union(loose))) : q.translate([0, 0, 0]); bare.volume(); return bare; });
        return mine(stays);
      };
      let stays = withRest();
      // What a path takes of the rest. A tip that lies in it for more than half goes with it whole.
      const met = (path: Manifold): { looks: Looks | null; mm3: number } => {
        const gone = tips.filter((q) => withSolids((now) => now(q.intersect(path)).volume()) > q.volume() / 2);
        // Freed at once: there is one for each loose piece, and together they were more than the library has room for (2026-12-28: a whole head of hair, 150 mm figure).
        return withSolids((now) => {
          const all = gone.length ? now(engine.Manifold.union([path, ...gone])) : path, bit = now(stays ? engine.Manifold.union([now(all.intersect(others)), now(all.intersect(stays))]) : all.intersect(others)), mm3 = bit.volume();
          return { looks: mm3 >= catchLeastMm3 ? looksAt(bit, mm3) : null, mm3 };
        });
      };
      // What giving way would cut off the rest is lost as well: looked for in each piece of the rest by itself, and without what gave way before.
      let standing: { solid: Manifold; pieces: Pieces } | null = null;
      const hold = (solid: Manifold): { solid: Manifold; pieces: Pieces } => { held.add(solid); return { solid, pieces: piecesOf(solid) }; }, free = (q: { solid: Manifold } | null): void => { if (q && held.delete(q.solid)) q.solid.delete(); };
      const giveWay = (path: Manifold, looks: Looks | null, mm3: number): boolean => {
        if (!looks || given.seenMm2 + looks.seenMm2 > givesSeenMm2 || given.mm3 + mm3 > givesMm3) return false;
        standing ??= withSolids((now) => {
          const all = stays ? now(engine.Manifold.union([others, stays])) : others;
          return hold(engine.Manifold.difference([all, ...gives.map((g) => g.path)]));
        });
        const next = hold(standing.solid.subtract(path)), severed = given.severedMm3 + cameLoose(standing.pieces, next.pieces);
        if (severed > SEVERED_MM3) {
          free(next);
          return false;
        }
        free(standing);
        standing = next;
        given.severedMm3 = severed;
        given.seenMm2 += looks.seenMm2;
        given.mm3 += mm3;
        gives.push({ path: own(path.asOriginal()), from: looks.from });
        return true;
      };
      if (loose.length) {
        // Each with what stood in the way right before it, drawn out forwards.
        const paths = loose.map((s) => {
          const first = stands.filter((q) => withSolids((now) => now(s.intersect(now(engine.Manifold.hull([now(moved(q, -FRONT_MM * 4)), q])))).volume() > 0));
          return swept([s, ...first], (now, h) => [h, now(moved(h, long))]);
        });
        loose.forEach((s, i) => {
          const { looks: back, mm3: size } = met(paths[i]!), mm3 = s.volume();
          if (size < catchLeastMm3) return;
          const lump = looksAt(s, mm3), out = mayGo(lump, mm3);
          // What shows less goes, the lump or what it catches on.
          if (!(out && (!back || lump!.seenMm2 <= back.seenMm2)) && giveWay(paths[i]!, back, size)) return;
          if (!out) return;
          goes(lump!, mm3);
          left1.add(s);
          drops.push(own(s.asOriginal()));
        });
      }
      // Taken off, it would only come back with the part. What is left out stays off.
      off.splice(0, off.length, ...off.filter((q) => !loose.some((l) => !left1.has(l) && withSolids((now) => now(l.intersect(q)).volume() >= catchLeastMm3))));
      // What would cut the part in two stays on it, and only what of it really meets something is scraped off: that is often little more than a graze.
      if (necks.length) {
        const taken = off.length ? mine(engine.Manifold.union(off)) : null, bare = taken ? mine(alone.subtract(taken)) : alone;
        const scraped = withSolids((now) => {
          const on = now(now(engine.Manifold.union(necks)).intersect(bare)), { min: a, max: b } = on.boundingBox(), far = catchMm.at(-1)!, step = 2 * SCRAPED_MM;
          // Only what lies before it, so that it can be looked at in steps small enough to leave no ribs.
          const room = now(now(engine.Manifold.cube(a.map((v, k) => b[k]! - v + Math.abs(far * way[k]!) + 2) as Vec3)).translate(a.map((v, k) => v + Math.min(0, far * way[k]!) - 1) as Vec3));
          const near = now(others.intersect(room)), against = taken ? now(near.add(now(now(taken.intersect(whole)).intersect(room)))) : near;
          // Worked out once here, not again for each step.
          against.volume();
          // Each step is freed before the next one: all of them together were more than the library has room for.
          let bits: Manifold | null = null;
          for (let s = step; s < far + step; s += step) {
            const more = withSolids((then) => {
              // Without the list of what it was made of: each bit would get a copy of it, and for 200 bits of a head that was 1.4 GB, more than the library has.
              // Only their shape counts here. Splits saved before cleanup 25 keep it, and come out as they did.
              const hit = then(on.intersect(then(moved(against, -s)))), met = (sizes.comesOff ? then(hit.asOriginal()) : hit).decompose().map(then).filter((q) => q.volume() >= catchLeastMm3);
              const thick = met.flatMap((q) => simple(then, q, SWEPT_HALVINGS)).map((h) => then(engine.Manifold.hull([then(moved(h, -SCRAPED_MM * 1.1)), then(moved(h, SCRAPED_MM * 1.1))])));
              return thick.length ? engine.Manifold.union(bits ? [bits, ...thick] : thick) : null;
            });
            if (!more) continue;
            // Counted now, so that what it is made of can go.
            more.volume();
            bits?.delete();
            bits = more;
          }
          return bits ? pieces(now(bits)) : [];
        });
        // Beside what it is made of, nothing may come loose, be it ever so small.
        let inScraped = piecesOf(bare);
        const whole2 = largeOf(inScraped), beside = ({ mm3 }: Pieces): number => [...mm3].sort((a, b) => b - a).slice(whole2).reduce((a, b) => a + b, 0);
        const least = beside(inScraped) + SEVERED_MM3, refused: Manifold[] = [];
        let scrapedPart = bare;
        const scrape = (s: Manifold, halvings: number): void => {
          const bit = mine(s.intersect(scrapedPart)), size = bit.volume();
          if (size < catchLeastMm3) return;
          const looks = looksAt(bit, size);
          if (mayGo(looks, size)) {
            const next = scrapedPart.subtract(s), inNext = piecesOf(next);
            if (largeOf(inNext) === whole2 && inOne(inScraped, inNext) && beside(inNext) <= least) {
              if (scrapedPart !== bare) scrapedPart.delete();
              scrapedPart = next;
              inScraped = inNext;
              goes(looks!, size);
              scrapes.push({ path: own(s.asOriginal()), from: looks!.from });
              return;
            }
            next.delete();
          }
          if (!halvings) return void refused.push(bit);
          const { min, max } = s.boundingBox(), along = [0, 1, 2].reduce((a, k) => (max[k]! - min[k]! > max[a]! - min[a]! ? k : a), 0), across: Vec3 = [Number(along === 0), Number(along === 1), Number(along === 2)];
          for (const half of s.splitByPlane(across, (min[along]! + max[along]!) / 2).map(mine)) if (half.volume() > 0) scrape(half, halvings - 1);
        };
        for (const s of scraped) scrape(s, SCRAPED_HALVINGS);
        if (scrapedPart !== bare) scrapedPart.delete();
        // Where it is too thin for that, the rest gives way: now with what really stayed off, and without what gave way before.
        if (refused.length) {
          stays = withRest();
          free(standing);
          standing = null;
        }
        for (const bit of refused) {
          const path = swept([bit], (now, h) => [h, now(moved(h, long))]), { looks, mm3 } = met(path);
          giveWay(path, looks, mm3);
        }
      }
    }
    if (!off.length) return { off: null, gives, drops, scrapes };
    // A new solid of its own: its faces came from the model, moved, and are no skin of it any more.
    const all = own(mine(engine.Manifold.union(off)).asOriginal()), sum = mine(part.intersect(all)).volume();
    if (sum > catchShare * part.volume()) return { off: null, gives: [], drops: [], scrapes: [] };
    return { off: sum > 0 ? all : null, gives, drops, scrapes };
  });
}
/** What of a piece is skin of the model: how much of that shows, how much of it was not chosen, and its triangles there. */
interface Looks { seenMm2: number; otherMm2: number; from: number[] }
/** So far before and behind it as well is taken off what the part meets at one of the distances, mm. */
const SCRAPED_MM = 0.15;
/** What would cut the part in two is scraped off in halves, so many times, and what then still would is left on. */
const SCRAPED_HALVINGS = 3;
/** So much may be cut off the rest beside what gives way, mm3: no more than crumbs. */
const SEVERED_MM3 = 0.3;
/**
 * Whether a loose piece of the rest goes along with the part: a small one, and in the last try a larger one that nobody sees, or of which
 * little shows (`join`). It comes off with it for certain: it hung on the part, and what was cut off before came off the two together.
 */
const goesAlong = ({ takeShare, own, ownTakeShare, ownSeenMm2, join }: PullSizes, volume: number, partMm3: number, seenMm2: () => number, areaMm2: () => number): boolean => volume <= takeShare * partMm3
  || (!!own && volume <= ownTakeShare * partMm3 && seenMm2() <= ownSeenMm2) || (!!own && !!join && volume <= join.share * partMm3 && seenMm2() <= join.seenShare * areaMm2());
interface Gives { path: Manifold; from: number[] }
/** So far the front of what is taken off lies inside what stands in the way, mm. */
const FRONT_MM = 0.05;
/** A piece in simple shapes without a dent, which fill what they go round by at least `SWEPT_FULL`, or as near to that as so many halvings come. */
const SWEPT_FULL = 0.7, SWEPT_HALVINGS = 5;
function simple(own: Own, q: Manifold, halvings: number): Manifold[] {
  const hull = own(q.hull()), { min, max } = q.boundingBox();
  if (!halvings || hull.volume() < CRUMB_MM3 || q.volume() >= SWEPT_FULL * hull.volume()) return [hull];
  const long = [0, 1, 2].reduce((a, k) => (max[k]! - min[k]! > max[a]! - min[a]! ? k : a), 0), across: Vec3 = [Number(long === 0), Number(long === 1), Number(long === 2)];
  return q.splitByPlane(across, (min[long]! + max[long]!) / 2).map(own).flatMap((h) => (h.volume() > 0 ? simple(own, h, halvings - 1) : []));
}
/** What of a body lies inside a cutter, and what outside it: asked for by several, and worked out once. */
interface Between { inside: (cutter: Manifold) => Manifold; outside: (cutter: Manifold) => Manifold; /** The pieces of what is outside, but the largest: that one is nearly the whole body, and freed at once. */ loose: (cutter: Manifold) => readonly Manifold[] }
function between(own: Own, whole: Manifold): Between {
  const once = <T>(cut: (cutter: Manifold) => T): ((cutter: Manifold) => T) => {
    const made = new Map<Manifold, T>();
    return (cutter) => {
      if (!made.has(cutter)) made.set(cutter, cut(cutter));
      return made.get(cutter)!;
    };
  }, outside = once((cutter) => own(whole.subtract(cutter)));
  return { inside: once((cutter) => own(whole.intersect(cutter))), outside, loose: once((cutter) => butLargest(own, outside(cutter))) };
}
/** The pieces of a solid in their order, without the largest, and without what is smaller than `leastMm3`. */
function butLargest(own: Own, solid: Manifold, leastMm3 = 0): Manifold[] {
  const all = solid.decompose();
  if (!all.length) return all;
  const most = all.reduce((a, b) => (b.volume() > a.volume() ? b : a));
  return all.filter((q) => (q === most || q.volume() < leastMm3 ? (q.delete(), false) : !!own(q)));
}
/** Pieces of the rest that would hang on nothing more, small beside the part: they are cut off with it. */
function looseOf(own: Own, cuts: Between, { cutter, rest }: { cutter: Manifold; rest: Manifold }, sizes: PullSizes, seenMm2: (m: Manifold) => number): Manifold[] {
  const part = cuts.inside(cutter).volume(), pieces = [...cuts.loose(rest)].sort((a, b) => b.volume() - a.volume());
  return pieces.filter((q) => q.volume() >= sizes.looseMm3 && goesAlong(sizes, q.volume(), part, () => seenMm2(q), () => q.surfaceArea()));
}
/** Pieces of the rest that only come loose when it is cut with its room (`rest`), and that belong to the part or would go along with it. What is left out of both (`out`) is none of them. */
export function looseWithRoom(own: Own, whole: Manifold, rest: Manifold, out: Manifold | undefined, { sizes, takes }: { sizes: PullSizes; takes: boolean }, partMm3: number, looks: (m: Manifold) => { seenMm2: number; otherMm2: number }, cuts = between(own, whole)): Manifold[] {
  return [...cuts.loose(rest)].sort((a, b) => b.volume() - a.volume()).filter((q) => {
    if (q.volume() < sizes.catchLeastMm3 || (out && own(q.intersect(out)).volume() > q.volume() / 2)) return false;
    const { seenMm2, otherMm2 } = looks(q);
    return seenMm2 - otherMm2 > (sizes.backShare ?? 1) * seenMm2 || (takes && goesAlong(sizes, q.volume(), partMm3, () => seenMm2, () => q.surfaceArea()));
  });
}
/** A simple shape round a piece, a little larger than it, so that no face of it lies on the skin of the model. One that is bent or branched is halved until each half fills its shape. */
function blocksRound(own: Own, q: Manifold, halvings = 5): Manifold[] {
  const hull = own(q.hull()), { min, max } = q.boundingBox(), middle = min.map((v, k) => (v + max[k]!) / 2) as Vec3;
  if (hull.volume() <= ALONG_FULL * q.volume() || hull.volume() < CRUMB_MM3) return [own(own(own(own(hull.translate(middle.map((v) => -v) as Vec3)).scale(1.04)).translate(middle)).asOriginal())];
  if (!halvings) return [];
  const long = [0, 1, 2].reduce((a, k) => (max[k]! - min[k]! > max[a]! - min[a]! ? k : a), 0), across: Vec3 = [Number(long === 0), Number(long === 1), Number(long === 2)];
  return q.splitByPlane(across, middle[long]!).map(own).flatMap((h) => (h.volume() > 0 ? blocksRound(own, h, halvings - 1) : []));
}
/** Hidden faces of cuts before go with the skin beside them: the floor of an eye's hole with the face, the inside of a head with the hair round it. Each triangle with the nearest skin, counted in triangles. */
function withHidden({ positions, indices }: TriMesh, mine: Uint8Array, seen: Uint8Array): void {
  if (!seen.includes(0)) return;
  const near = neighboursOf(indices, positions.length / 3), known = seen.slice();
  let ring: number[] = [];
  known.forEach((yes, t) => { if (yes && [0, 1, 2].some((k) => near[3 * t + k]! >= 0 && !known[near[3 * t + k]!])) ring.push(t); });
  while (ring.length) {
    const next: number[] = [];
    for (const t of ring) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !known[o]) { known[o] = 1; mine[o] = mine[t]!; next.push(o); } }
    ring = next;
  }
}
/**
 * The line between the two sides in a hidden face, as `withHidden` leaves it, runs where the skin of both is as near: under a rim that only touches the
 * edge of the face where an arm was, a tongue several mm long. Here it grows short: by turns spread a little over the face and drawn anew where
 * the two sides weigh the same. The skin stays as it is, and holds both ends.
 */
export function shortenHidden({ positions: p, indices: x }: TriMesh, mine: Uint8Array, seen: Uint8Array, { spreadMm, rounds }: NonNullable<PullSizes['shortHidden']>): void {
  const near = neighboursOf(x, p.length / 3), mixed = (t: number): boolean => [0, 1, 2].some((k) => near[3 * t + k]! >= 0 && mine[near[3 * t + k]!] !== mine[t]);
  let line: number[] = [];
  seen.forEach((yes, t) => { if (!yes && mixed(t)) line.push(t); });
  const middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3, apart = (a: number, b: number): number => Math.hypot(middle(a, 0) - middle(b, 0), middle(a, 1) - middle(b, 1), middle(a, 2) - middle(b, 2));
  const place = new Int32Array(mine.length).fill(-1);
  for (let round = 0; round < rounds && line.length; round++) {
    // All hidden triangles within three spreads of the line: beyond, one side weighs nothing.
    const list = [...line], far = line.map(() => 0);
    line.forEach((t, i) => { place[t] = i; });
    for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
      const o = near[3 * list[i]! + k]!;
      if (o < 0 || seen[o] || place[o]! >= 0) continue;
      const d = far[i]! + apart(list[i]!, o);
      if (d > 3 * spreadMm) continue;
      place[o] = list.length;
      far.push(d);
      list.push(o);
    }
    // How much each side of each weighs, found once, and how far one step spreads it (`reach`, mm2). What lies outside stays as it is: after the list, one place for each side.
    const n = list.length, beside = new Int32Array(3 * n), share = new Float32Array(3 * n);
    let reach = 0;
    for (let i = 0; i < n; i++) {
      const t = list[i]!, long = [0, 0, 0];
      let all = 0;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!, a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!;
        beside[3 * i + k] = o < 0 ? i : place[o]! >= 0 ? place[o]! : n + mine[o]!;
        long[k] = o < 0 ? 0 : apart(t, o);
        share[3 * i + k] = o < 0 ? 0 : Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!) / Math.max(1e-6, long[k]!);
        all += share[3 * i + k]!;
      }
      for (let k = 0; k < 3; k++) { share[3 * i + k] = all > 0 ? share[3 * i + k]! / all / 2 : 1 / 6; reach += (share[3 * i + k]! * long[k]! * long[k]!) / n; }
    }
    let weight = new Float32Array(n + 2), next = new Float32Array(n + 2);
    list.forEach((t, i) => { weight[i] = mine[t]!; });
    weight[n + 1] = next[n + 1] = 1;
    for (let s = Math.min(600, Math.ceil((2 * spreadMm * spreadMm) / Math.max(1e-9, reach))); s > 0; s--) {
      for (let i = 0, k = 0; i < n; i++, k += 3) next[i] = weight[i]! / 2 + share[k]! * weight[beside[k]!]! + share[k + 1]! * weight[beside[k + 1]!]! + share[k + 2]! * weight[beside[k + 2]!]!;
      [weight, next] = [next, weight];
    }
    const moved = new Set<number>();
    list.forEach((t, i) => { const to = Number(weight[i]! > 0.5); if (to !== mine[t]) { mine[t] = to; moved.add(t); } place[t] = -1; });
    // Where nothing moved it would come out the same again.
    line = [...new Set([...moved].flatMap((t) => [t, near[3 * t]!, near[3 * t + 1]!, near[3 * t + 2]!]))].filter((t) => t >= 0 && !seen[t] && mixed(t));
  }
}
/**
 * A sliver of skin that an earlier cut left on the wrong side takes the hidden face round it along (`withHidden`): a spot of the rest in the middle of
 * the part, up to which the cut would stand as a needle. Each such spot with at most `mostMm2` of skin, or with a little more on a large hidden face (`hidden`) when that is what an earlier cut left `behind`, goes with the nearest one that has more, also
 * where one lies in the middle of another, and so does a hollow inside that touches no other skin. Never the largest of a side, nor one closer than `nearMm`
 * to the other skin of its own side: that makes no long needle, and turned over it can change which way out is the best.
 */
export function withoutStraySkin({ positions, indices }: TriMesh, mine: Uint8Array, seen: Uint8Array, mostMm2: number, hidden: PullSizes['strayHidden'] = { share: 0, mostMm2: 0, others: 0 }, nearMm = 0, behind: Uint8Array | null = null): void {
  const near = neighboursOf(indices, positions.length / 3), of = new Int32Array(mine.length).fill(-1), spots: { list: number[]; mm2: number; allMm2: number; othersMm2: number; beside: Set<number> }[] = [];
  for (let first = 0; first < mine.length; first++) {
    if (of[first]! >= 0) continue;
    const list = [first], spot = { list, mm2: 0, allMm2: 0, othersMm2: 0, beside: new Set<number>() };
    of[first] = spots.length;
    for (const t of list) {
      const area = triangleArea(positions, indices, t);
      spot.allMm2 += area;
      if (seen[t]) { spot.mm2 += area; if (!behind?.[t]) spot.othersMm2 += area; }
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o >= 0 && of[o]! < 0 && mine[o] === mine[t]) { of[o] = spots.length; list.push(o); }
      }
    }
    spots.push(spot);
  }
  near.forEach((o, i) => { const a = of[Math.floor(i / 3)]!, b = o < 0 ? a : of[o]!; if (a !== b) spots[a]!.beside.add(b); });
  const side = spots.map((s) => mine[s.list[0]!]!), largest = [0, 1].map((v) => spots.reduce((a, s, i) => (side[i] === v ? Math.max(a, s.mm2) : a), 0));
  const stray = (s: (typeof spots)[number]): boolean => s.mm2 <= mostMm2 || (s.mm2 <= hidden.mostMm2 && s.mm2 <= hidden.share * s.allMm2 && s.othersMm2 <= hidden.others * s.mm2), known = spots.map((s, i) => !stray(s) || s.mm2 >= largest[side[i]!]!);
  if (nearMm > 0 && known.includes(false)) for (const v of [0, 1]) {
    // The closest point of each to the skin of its side, and not to no more than another leftover. Only what lies about them is looked at.
    const mostly = spots.map((s, i) => side[i] === v && s.mm2 >= largest[v]! / 10), few = spots.flatMap((s, i) => (side[i] === v && !known[i] ? [{ i, corners: [...new Set(s.list.flatMap((t) => [indices[3 * t]!, indices[3 * t + 1]!, indices[3 * t + 2]!]))] }] : []));
    if (!few.length) continue;
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], about: number[] = [];
    for (const { corners } of few) for (const c of corners) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k]!, positions[3 * c + k]! - nearMm); high[k] = Math.max(high[k]!, positions[3 * c + k]! + nearMm); }
    for (let t = 0; t < mine.length; t++) {
      if (!seen[t] || !mostly[of[t]!]) continue;
      const three = [indices[3 * t]!, indices[3 * t + 1]!, indices[3 * t + 2]!];
      if ([0, 1, 2].every((k) => three.some((c) => positions[3 * c + k]! >= low[k]!) && three.some((c) => positions[3 * c + k]! <= high[k]!))) about.push(...three);
    }
    if (!about.length) continue;
    const skin = new TriTree(positions, Uint32Array.from(about));
    for (const { i, corners } of few) known[i] = corners.some((c) => skin.nearest(positions[3 * c]!, positions[3 * c + 1]!, positions[3 * c + 2]!, nearMm) < nearMm);
  }
  const line = [...spots.keys()].filter((i) => known[i]);
  for (const i of line) for (const o of spots[i]!.beside) if (!known[o]) {
    known[o] = true;
    side[o] = side[i]!;
    line.push(o);
    for (const t of spots[o]!.list) mine[t] = side[o]!;
  }
  if (known.every(Boolean)) return;
  const skins = [0, 1].map((v) => new TriTree(positions, Uint32Array.from([...mine.keys()].filter((t) => mine[t] === v && known[of[t]!]).flatMap((t) => [indices[3 * t]!, indices[3 * t + 1]!, indices[3 * t + 2]!]))));
  spots.forEach(({ list: [first, ...more] }, i) => {
    if (known[i]) return;
    const at = [0, 1, 2].map((k) => [0, 1, 2].reduce((sum, c) => sum + positions[3 * indices[3 * first! + c]! + k]! / 3, 0)) as Vec3, [rest, part] = skins.map((q) => q.nearest(at[0], at[1], at[2], Infinity));
    for (const t of [first!, ...more]) mine[t] = Number(part! < rest!);
  });
}

interface Shaft { room: Manifold; plug: Manifold; blocked: boolean }
/** What cuts each body, worked out once. */
/** `stepped`: triangles of the model around which the seam kept its steps, though a smooth one was asked for. */
type Shapes = Map<number, { notes?: string[]; cutter: Manifold; shafts: Shaft[]; stepped: number[]; /** The flat back of a small part. */ flat?: FlatShaft; /** Triangles of the model on pieces of the rest that go along with the part. */ along?: number[]; /** The same, of loose pieces that the cut itself sent along. */ went?: number[]; /** Of a cut that comes straight off: what cuts the rest. */ rest?: Manifold; /** What of the rest gives way for the part, and the triangles of the model on it. */ gives?: Manifold; gave?: number[]; /** What hangs on the part, would catch, and is left out of both. */ drops?: Manifold; scraped?: number[]; /** The part without its gap, mm3: both times what goes along is measured by the same. */ partMm3?: number }>;

/** Straight back from every object that the cutter takes off a body. */
function shaftsOf(engine: Engine, own: Own, whole: Manifold, cutter: Manifold, originalId: number, { depthMm, gapMm }: Deeper): Shaft[] {
  const [taken, left] = whole.split(cutter).map(own) as [Manifold, Manifold], flat: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (flat.push(c), c);
  try {
    const all = taken.decompose().map(own).sort((a, b) => b.volume() - a.volume()), least = Math.min(CRUMB_MM3, 0.02 * (all[0]?.volume() ?? 0));
    const shafts = all.filter((s) => s.volume() >= least).map((s): Shaft => {
      const mesh = read(s, originalId), w = wayOut(mesh), { positions: p, indices: x } = mesh;
      if (!w) throw new MeshError('too-deep', 'What you chose is held from all around, so it has no straight way in. Set “Cut deeper” to 0.');
      const least = w.map(Math.abs).indexOf(Math.min(...w.map(Math.abs))), e = [0, 1, 2].map((k) => Number(k === least)) as Vec3, cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const n = cross(w, e), l = Math.hypot(...n), u = n.map((v) => v / l) as Vec3, v = cross(w, u), on = (i: number, a: Vec3): number => p[3 * i]! * a[0] + p[3 * i + 1]! * a[1] + p[3 * i + 2]! * a[2];
      // The face it was cut along, seen along the way out.
      const outlines: [number, number][][] = [];
      let low = Infinity, high = -Infinity;
      mesh.source.forEach((from, t) => {
        if (from >= 0) return;
        const c = [0, 1, 2].map((k) => x[3 * t + k]!), q = c.map((i): [number, number] => [on(i, u), on(i, v)]), area = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[1]![1] - q[0]![1]) * (q[2]![0] - q[0]![0]);
        for (const i of c) {
          low = Math.min(low, on(i, w));
          high = Math.max(high, on(i, w));
        }
        if (area) outlines.push(area > 0 ? q : q.reverse());
      });
      const face = keep(new engine.CrossSection(outlines)), smooth = 0.06 * Math.sqrt(face.area()), room = keep(keep(keep(face.offset(-LEDGE_MM - smooth, 'Round')).offset(smooth, 'Round')).simplify(0.02)), plug = keep(room.offset(-gapMm, 'Round'));
      if (plug.isEmpty() || plug.area() < 0.25 * face.area()) throw new MeshError('too-deep', 'What you chose is too small to be cut deeper. Set “Cut deeper” to 0.');
      const back = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0];
      const block = (c: CrossSection, from: number, to: number): Manifold => own(own(own(c.extrude(to - from)).translate([0, 0, from])).transform(back));
      const floor = low - depthMm, fits = (depth: number): boolean => {
        const b = block(room, low - depth - BEHIND_MM, low);
        return own(b.subtract(whole)).volume() <= Math.max(0.05, 2e-3 * b.volume());
      };
      if (!fits(depthMm)) {
        let [yes, no] = [0, depthMm];
        while (no - yes > 0.25) [yes, no] = fits((yes + no) / 2) ? [(yes + no) / 2, no] : [yes, (yes + no) / 2];
        const most = Math.floor(2 * yes) / 2;
        throw new MeshError('too-deep', `So deep the cut would come out of the model somewhere else. ${most >= 1 ? `Here it can be ${most} mm at most.` : 'There is no room behind this object.'}`);
      }
      // The face goes right across, so what is left of the rest falls apart into what is behind it and what is in front of it, such as a lip. That stays.
      const top = (m: Manifold): number => { const { vertProperties: q, numProp } = m.getMesh(); let d = Infinity; for (let i = 0; i < q.length; i += numProp) d = Math.min(d, q[i]! * w[0] + q[i + 1]! * w[1] + q[i + 2]! * w[2]); return d; };
      const front = own(left.intersect(block(room, low - 0.5, high))).decompose().map(own).filter((m) => m.volume() > 0.01 && top(m) > low - 0.4), without = (b: Manifold): Manifold => front.reduce((m, f) => own(m.subtract(f)), b);
      return { room: without(block(room, floor, high)), plug: without(block(plug, floor + gapMm, high)), blocked: front.reduce((n, m) => n + m.volume(), 0) + own(left.intersect(block(room, high, high + AHEAD_MM))).volume() > Math.max(0.1, 0.01 * face.area()) };
    });
    shafts.forEach((a, i) => { if (shafts.some((b, k) => k > i && own(a.room.intersect(b.room)).volume() > 0)) throw new MeshError('too-deep', 'So deep the cuts behind two of the objects would meet. Choose less depth, or split them off one after the other.'); });
    return shafts;
  } finally {
    for (const c of flat) c.delete();
  }
}

/** One cut. `own` keeps what the next cut with the same `shapes` needs again; all other solids, the body and the pieces too, are freed when this one is done. */
function attempt(...given: Parameters<typeof attemptWith> extends [Own, ...infer R] ? R : never): ObjectCut {
  return withSolids((here) => attemptWith(here, ...given));
}
function attemptWith(here: Own, engine: Engine, model: Local, mine: Uint8Array, hollow: Uint8Array, shift: number, own: Own, source: Int32Array | undefined, colour: Int32Array | undefined, onStage: (stage: ObjectStage) => void, shapes: Shapes, deeper: Deeper | null, room: boolean, smooth: boolean, pull: Pull | null = null, flat: (FlatBackSizes & { small: HoldSizes; inPlane: boolean }) | null = null, known?: readonly Body[]): ObjectCut {
  const skin = skinOf(model, mine, hollow);
  // Hidden faces of cuts before have no colour, so it does not matter on which side they end.
  if (pull && source) model.source.forEach((s, t) => { if (source[s] !== -1 || !skin.sure[t]) return; skin.sure[t] = 0; skin.areaMm2[skin.island[t]!]! -= triangleArea(model.positions, model.indices, t); });
  const { originalId, bodies } = prepare(engine, model, here, known), pieces: Piece[] = [];
  const add = (mesh: Local, body: number, taken: boolean, solid?: Manifold): void => {
    pieces.push({ offset: 0, ...(solid ? { solid } : {}), body, side: taken ? 'above' : 'below', mesh, volume: volume(mesh), places: [] });
  };
  onStage('shaping');
  bodies.forEach(({ part, solid }, body) => {
    const on = Uint8Array.from(part.source, (t) => mine[t]!);
    if (!on.includes(1) || part.source.every((t) => mine[t] || hollow[t])) return add(part, body, on.includes(1));
    const whole = solid();
    let shape = shapes.get(body);
    if (!shape) {
      // The cutter is made of the skin without hollows: its triangles, as the model numbers them.
      const stepped: number[] = [];
      if (pull) withSolids((brief) => {
        const cuts = between(brief, whole), looks = (m: Manifold): Looks => {
          const bit = read(m, originalId), seen = pull.seen(), sum = (yes: (t: number) => boolean): number => bit.source.reduce((s, from, t) => s + (from >= 0 && seen[from] && yes(from) ? triangleArea(bit.positions, bit.indices, t) : 0), 0);
          return { seenMm2: sum(() => true), otherMm2: sum((from) => !mine[from]), from: [...bit.source].filter((from) => from >= 0) };
        };
        const alone = pull.cutters(body, (keep) => pulled(engine, own, keep, outside(part, hollow), on.filter((_, t) => !hollow[part.source[t]!]), shift, pull)), loose = pull.takes ? looseOf(brief, cuts, alone, pull.sizes, (m) => looks(m).seenMm2) : [], blocks = loose.flatMap((q) => blocksRound(own, q));
        const made = blocks.length ? { cutter: own(engine.Manifold.union([alone.cutter, ...blocks])), rest: own(engine.Manifold.union([alone.rest, ...blocks])) } : alone, { off, gives, drops, scrapes } = pull.free ? caught(engine, own, whole, made, pull.frame[2], { ...pull.sizes, catchMm: pull.sizes.catchMm.map((mm) => mm * pull.free) }, looks, (m) => holds(skin, mine, read(m, originalId), true), cuts) : { off: null, gives: [], drops: [], scrapes: [] };
        const left = off ? own(made.rest.subtract(off)) : made.rest;
        shapes.set(body, shape = { cutter: off || scrapes.length ? own(made.cutter.subtract(own(engine.Manifold.union([...(off ? [off] : []), ...scrapes.map((s) => s.path)])))) : made.cutter, rest: gives.length ? own(engine.Manifold.union([left, ...gives.map((g) => g.path)])) : left, ...(gives.length && { gives: own(engine.Manifold.union(gives.map((g) => g.path))), gave: gives.flatMap((g) => g.from) }), ...(drops.length + scrapes.length && { drops: own(engine.Manifold.union([...drops, ...scrapes.map((s) => s.path)])), scraped: scrapes.flatMap((s) => s.from) }), shafts: [], stepped, ...(pull.sizes.givesMm3 && { partMm3: cuts.inside(alone.cutter).volume() }), along: loose.flatMap((q) => [...read(q, originalId).source].filter((s) => s >= 0)) });
        // What hangs on the rest by a thread and comes loose with the room would be on neither part: the part was cut without it, and it falls out of the rest. So it is cut off with the part, both times.
        const { rest, drops: out } = shape, late = pull.sizes.backShare === undefined || !rest ? [] : looseWithRoom(own, whole, rest, out, pull, shape.partMm3 ?? Infinity, looks, cuts);
        if (late.length) {
          const more = late.flatMap((q) => blocksRound(own, q));
          shape.cutter = own(engine.Manifold.union([shape.cutter, ...more]));
          shape.rest = own(engine.Manifold.union([rest!, ...more]));
          shape.along = [...shape.along!, ...late.flatMap((q) => looks(q).from)];
        }
      });
    }
    if (!shape) {
      const outer = part.source.filter((t) => !hollow[t]), stepped: number[] = [];
      const notes: string[] = [];
      const natural = own(cutterFor(engine, outside(part, hollow), on.filter((_, t) => !hollow[part.source[t]!]), shift, smooth, (steps) => outer.forEach((t, i) => { if (!steps || steps[i]) stepped.push(t); }), undefined, notes)(0));
      shapes.set(body, shape = { cutter: natural, notes, shafts: deeper ? shaftsOf(engine, own, whole, natural, originalId, deeper) : [], stepped });
    }
    if (flat) shape.flat ??= flatShaft(engine, own, whole, shape.cutter, originalId, flat, flat.small, flat.inPlane);
    // Their skin is on another part than its colour says, which is what was asked for.
    for (const s of [...(shape.along ?? []), ...((room ? shape.gave : shape.scraped) ?? []), ...(shape.flat?.hidden ?? []).filter((t) => !mine[t])]) skin.sure[s] = 0;
    const back = shape.flat;
    // What lies under the plane of its back is the rest's, whatever the cut along its edge took.
    const cutter = back ? here(here(shape.cutter.trimByPlane(back.made.way, room ? back.under : back.floor)).add(room ? back.room : back.plug)) : shape.shafts.length ? here(engine.Manifold.union([shape.cutter, ...shape.shafts.map((h) => (room ? h.room : h.plug))])) : room && shape.rest ? shape.rest : shape.cutter;
    onStage('cutting');
    const [taken, left] = whole.split(cutter).map((s) => { const all = s.decompose().map(here); s.delete(); return all; }) as [Manifold[], Manifold[]];
    if (!taken.some((s) => s.volume() > 0)) throw new MeshError('cut-failed', 'What was chosen is too thin to cut off.');
    for (const s of taken) add(read(s, originalId), body, true, s);
    for (const s of left) add(read(s, originalId), body, false, s);
  });

  // Along its edge a cut leaves crumbs. What has no thickness at all is rounding and goes; a hollow space belongs to the piece around it.
  const rounding = roundingOf(model.positions), real = pieces.filter((q) => Math.abs(q.volume) > 2 * rounding * areaOf(q.mesh));
  const home = real.map((q, i) => (q.volume < 0 ? around(real, i) : i));
  const found = real.flatMap((q, i) => (q.volume > 0 ? [{ ...q, hollows: real.flatMap((h, k) => (k !== i && home[k] === i ? [h.mesh] : [])), joined: [] as (Piece & { hollows: Local[] })[] }] : [])).sort((a, b) => b.volume - a.volume);
  const object = found.find((q) => q.side === 'above'), base = found.find((q) => q.side === 'below');
  if (!object || !base) throw new MeshError('cut-failed', 'What was chosen is too thin to cut off.');
  type Found = (typeof found)[number];
  const crumb = Math.min(CRUMB_MM3, 0.02 * object.volume), into = new Map<Found, Found>(), kept: Found[] = [], crumbs: Found[] = [], dropped = new Set<Found>(), seen = new Set<number>([base.body]), tips = new Map<number, number>(), quiet = new Set<Found>();
  // A loose piece of the rest whose skin is a reason against nothing (`spared`). One that goes with the part, as asked, is such a piece, and the cut says which it was (`went`).
  const spared = (q: Found): void => { for (const s of q.mesh.source) if (s >= 0) skin.sure[s] = 0; };
  const told = (q: Found): void => {
    const shape = shapes.get(q.body), list = shape && (shape.went ??= []);
    for (const s of q.mesh.source) if (s >= 0) list?.push(s);
  };
  const went = (q: Found): void => { spared(q); told(q); };
  for (const q of found) {
    // Pulled straight off, a piece of the rest that hangs on nothing goes with the part, which comes off the same with it. One with skin that shows is no such piece: then the cut goes through the rest.
    const drops = pull && !room && q.side === 'below' && q !== base ? shapes.get(q.body)?.drops : undefined;
    if (drops && q.solid && here(q.solid.intersect(drops)).volume() > q.volume / 2) {
      // The checks still count it: only then it is left out.
      went(q);
      into.set(q, object);
      dropped.add(q);
      continue;
    }
    const fits = pull && q.side === 'below' && q !== base ? q.volume >= pull.sizes.looseMm3 && shows(q.mesh, (s) => !source || source[model.source[s]!] !== -1) > pull.sizes.looseSkin * areaOf(q.mesh) : holds(skin, mine, q.mesh, q.side === 'above');
    const showsMm2 = (): number => ((seen) => q.mesh.source.reduce((s, from, t) => s + (from >= 0 && seen[from] ? triangleArea(q.mesh.positions, q.mesh.indices, t) : 0), 0))(pull!.seen());
    // A large piece of the rest that came loose and shows too little for a part of its own, as one inside between faces of earlier cuts: it lies
    // with what it has the largest cut face in common with, and the little of its skin that shows is no reason against the way.
    // That holds wherever it ends, so a cut with such a piece passes as it did. Said to have gone along only once it has, below: one that finds
    // nothing to lie with stays a piece of the rest.
    if (pull?.sizes.looseAlong && !fits && q.side === 'below' && q !== base && q.body === base.body && q.volume >= pull.sizes.looseMm3) {
      spared(q);
      quiet.add(q);
    }
    if (pull && fits && q.side === 'below' && q !== base && q.body === base.body) {
      const back = pull.sizes.backShare;
      if (back !== undefined) {
        const from = q.mesh.source.reduce((sum, s, t) => { if (s >= 0) { const mm2 = triangleArea(q.mesh.positions, q.mesh.indices, t); sum[1]! += mm2; if (mine[s]) sum[0]! += mm2; } return sum; }, [0, 0]);
        if (from[0]! > back * from[1]!) {
          crumbs.push(q);
          continue;
        }
      }
      if (pull.takes && goesAlong(pull.sizes, q.volume, shapes.get(q.body)?.partMm3 ?? object.volume, showsMm2, () => areaOf(q.mesh))) {
        // Its skin is on another part than its colour says, which is what was asked for.
        went(q);
        crumbs.push(q);
        continue;
      }
      if (!pull.sizes.own || q.volume < pull.sizes.ownMm3) throw new MeshError('falls-apart', 'Cut so, the rest would fall apart.');
    }
    // What gives way for the part goes off the rest, and is no crumb that belongs back on it.
    // A tip of the rest that lay on the part's side as well. Where too much of it shows after all, it goes back.
    const gives = room && q.side === 'above' && q !== object ? shapes.get(q.body)?.gives : undefined;
    if (gives && q.solid && here(q.solid.intersect(gives)).volume() > q.volume / 2) {
      const mm2 = (tips.get(q.body) ?? 0) + showsMm2();
      if (mm2 <= pull!.sizes.givesSeenMm2) {
        tips.set(q.body, mm2);
        into.set(q, object);
        continue;
      }
    }
    if (q === object || q === base) kept.push(q);
    // What is left of another body lies where it lay, beside the rest. What came loose from its body is a part of its own.
    else if (q.side === 'below' && !seen.has(q.body)) into.set(q, base);
    else if (fits && (q.side === 'above' || q.volume >= crumb)) kept.push(q);
    else crumbs.push(q);
    if (q.side === 'below') seen.add(q.body);
  }
  // A crumb goes back to what it was cut from: the piece it shares the most points with.
  const points = (q: Found): Set<string> => {
    const out = new Set<string>(), { positions: p, indices: x, source } = q.mesh;
    source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) out.add(`${p[3 * x[3 * t + k]!]},${p[3 * x[3 * t + k]! + 1]},${p[3 * x[3 * t + k]! + 2]}`); });
    return out;
  };
  if (crumbs.length) {
    const cuts = new Map(found.map((q) => [q, points(q)]));
    // How much cut face two pieces have in common, mm2: the triangles of the one whose corners all lie on the other.
    const faceWith = ({ mesh: { positions: p, indices: x, source } }: Found, on: Set<string>): number => source.reduce((sum, s, t) => (s < 0 && [0, 1, 2].every((k) => on.has(`${p[3 * x[3 * t + k]!]},${p[3 * x[3 * t + k]! + 1]},${p[3 * x[3 * t + k]! + 2]}`)) ? sum + triangleArea(p, x, t) : sum), 0);
    for (const q of crumbs) {
      let best: Found | undefined, most = 0;
      for (const o of found) {
        // Only what comes before it in size, so that two never wait for each other.
        if (o === q) break;
        if (o.side === q.side || o.body !== q.body) continue;
        let shared = 0;
        if (quiet.has(q)) shared = faceWith(q, cuts.get(o)!);
        else for (const k of cuts.get(q)!) if (cuts.get(o)!.has(k)) shared++;
        if (shared > most) [best, most] = [o, shared];
      }
      if (best) into.set(q, best);
      else if (q.volume >= crumb) kept.push(q);
      else into.set(q, q.side === 'above' ? object : base);
    }
  }
  // A piece that goes along quietly has gone along once it lies with something of the part. One that is larger than all it touches lies with
  // nothing and is kept as it is, a piece of the rest: its skin is where its colour says, and the cut does not say that it went along.
  // Where it lies in the end: what it lies with may itself be a crumb that goes back to the rest.
  const ends = (q: Found): Found => { let to = q; for (let k = 0; k <= found.length && into.has(to); k++) to = into.get(to)!; return to; };
  for (const q of quiet) if (into.has(q) && ends(q).side === 'above') told(q);
  // A loose piece of the rest that goes with the part: the rest, which is cut after it, is cut without it. There it may hang on by a thread, and would be in both.
  if (pull && !room) for (const [body, shape] of shapes) {
    const along = [...into].flatMap(([q, to]) => (q.body === body && q.side === 'below' && to.side === 'above' && q.solid && q.volume >= pull.sizes.catchLeastMm3 ? [q.solid] : []));
    const blocks = along.flatMap((q) => blocksRound(own, q));
    // The rest is cut without a piece that goes along quietly, and what shows of it is no reason against the way then either.
    const still = [...into].flatMap(([q, to]) => (quiet.has(q) && q.body === body && to.side === 'above' ? [...q.mesh.source].filter((s) => s >= 0) : []));
    if (still.length) shape.along = [...(shape.along ?? []), ...still];
    if (blocks.length && shape.rest) shape.rest = own(engine.Manifold.union([shape.rest, ...blocks]));
  }
  // Each is joined to something larger, so this ends at a part that is kept.
  for (const q of into.keys()) {
    let to = into.get(q)!;
    while (into.has(to)) to = into.get(to)!;
    to.joined.push(q);
  }
  let stripped = !!pull;
  const made = (without?: Set<Found>, filled = false): { mesh: Local; chosen: boolean }[] => kept.map((q) => {
    const joined = q.joined.filter((o) => !without?.has(o as Found));
    const back = filled && q === object ? shapes.get(q.body)?.flat : undefined, fill = back?.fill;
    // Crumbs only lie against their part; anything that could be seen is made one with it, and all with one that has a flat back: what is loose then is a splinter.
    const fused = joined.filter((o) => o.solid && q.solid && o.body === q.body && o.volume > (pull || back ? 0 : 0.05)), more = [...fused.map((o) => o.solid!), ...(fill ? [fill] : [])];
    const joint = more.length && q.solid ? read(here(engine.Manifold.union([q.solid, ...more])), originalId) : q.mesh, body = back ? withoutVoids(joint) : joint;
    const mesh = concat([body, ...q.hollows, ...joined.flatMap((o) => [...(fused.includes(o) ? [] : [o.mesh]), ...o.hollows])]);
    // Pulled straight off, flakes without thickness go before the checks: what they take of the skin the checks still count.
    return { mesh: stripped ? withoutStrays(mesh) : mesh, chosen: q.side === 'above' };
  });
  let done = made();
  onStage('checking');
  let gates = checkCut(model, done.map((d) => d.mesh), null, false);
  // A place pinched by a cut before leaves such a flake too, and it kept every later part on the body.
  if (!stripped && gates.failed.join() === 'thickness') {
    stripped = true;
    done = made();
    gates = checkCut(model, done.map((d) => d.mesh), null, false);
  }
  if (gates.passed && !matches(skin, mine, done)) {
    gates.failed.push('choice');
    gates.passed = false;
    throw new MeshError('cut-failed', 'The parts would not have been what you chose, so nothing was cut. Choose a little more or less and try again.');
  }
  if (!gates.passed) throw refusal(model, done.map((d) => d.mesh), gates, 'Choose a little more or less and try again.');
  // Along a smooth seam the skin shows the colour of the part it is on: the seam is where the colours meet, not the steps beside it.
  // Where the seam kept its steps the cut is the one without a smooth seam, and so is what is shown.
  const stepped = new Uint8Array(mine.length);
  for (const { stepped: list } of shapes.values()) for (const t of list) stepped[t] = 1;
  // The hollow behind a small part is filled after the checks: it is no part of the model.
  const last = flat && !room ? made(undefined, true) : dropped.size ? made(dropped) : done;
  const shown = smooth ? shownAs(model, mine, hollow, skin, flat ? last : done, (t) => !source || source[model.source[t]!] !== -1, stepped) : null;
  // Where a piece lies (`source`, which the checks go by) and what it is shown as (`shown`) are kept apart. A model that came with
  // `shown` from a cut before hands it on.
  const lies = (s: number): number => (s < 0 ? -1 : source ? source[model.source[s]!]! : model.source[s]!), looks = (s: number): number => (s < 0 ? -1 : colour ? colour[model.source[s]!]! : lies(s));
  return {
    ...(smooth && { smoothed: shapes.size > 0 && !stepped.includes(1) }),
    ...([...shapes.values()].some((s) => s.notes?.length) && { fallbacks: [...shapes.values()].flatMap((s) => s.notes ?? []) }),
    parts: last
      .map(({ mesh, chosen }, i) => {
        const as = shown?.[i] ?? mesh.source;
        return { mesh: { ...mesh, source: mesh.source.map(lies), ...((colour || as !== mesh.source) && { shown: as.map(looks) }) }, volumeMm3: volume(mesh), chosen };
      })
      .sort((a, b) => Number(b.chosen) - Number(a.chosen) || b.volumeMm3 - a.volumeMm3),
    gates,
    blocked: false,
  };
}

/** Less than this, or than a fiftieth of the object, is not a part of its own unless it was chosen, mm3. */
const CRUMB_MM3 = 1;

/** What comes loose of a part when something is taken off it, and is more than this share of it, was held by what was taken off. */
const SEVERED_SHARE = 0.002;

/** A block round a loose piece holds at most so many times what the piece does. */
const ALONG_FULL = 3;

/** Which triangles are walls of a closed hollow inside the model. */
function hollowOf({ positions: p, indices: x }: TriMesh): Uint8Array {
  const { shell, shells } = edges(x), sum = new Float64Array(shells);
  for (let t = 0; t < x.length / 3; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    sum[shell[t]!]! += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return Uint8Array.from({ length: x.length / 3 }, (_, t) => (sum[shell[t]!]! < 0 ? 1 : 0));
}
/** A body as if it had no hollows: then a cut goes straight through one, and through the wall around it. */
const outside = (part: Local, hollow: Uint8Array): TriMesh => ({ positions: part.positions, indices: part.indices.filter((_, i) => !hollow[part.source[Math.floor(i / 3)]!]) });

interface Skin {
  /** Where it is plain which side a triangle belongs to: not at the edge, where the line is made smooth. */
  sure: Uint8Array;
  /** Connected triangles that are all chosen or all not. */
  island: Int32Array;
  islands: number;
  /** Area of the sure triangles of each. */
  areaMm2: Float64Array;
}
function skinOf({ positions: p, indices: x }: TriMesh, mine: Uint8Array, hollow?: Uint8Array): Skin {
  const n = mine.length, near = neighboursOf(x, p.length / 3), island = new Int32Array(n).fill(-1), stack: number[] = [];
  let islands = 0;
  for (let s = 0; s < n; s++) {
    if (island[s]! >= 0) continue;
    island[s] = islands;
    stack.push(s);
    while (stack.length) {
      const t = stack.pop()!;
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || island[o]! >= 0 || mine[o] !== mine[t]) continue;
        island[o] = islands;
        stack.push(o);
      }
    }
    islands++;
  }
  // Four triangles deep.
  const sure = new Uint8Array(n).fill(1);
  let ring: number[] = [];
  for (let t = 0; t < n; t++) if ([0, 1, 2].some((k) => near[3 * t + k]! >= 0 && mine[near[3 * t + k]!] !== mine[t])) ring.push(t);
  for (let round = 0; round < 4; round++) {
    for (const t of ring) sure[t] = 0;
    ring = ring.flatMap((t) => [0, 1, 2].flatMap((k) => (near[3 * t + k]! >= 0 && sure[near[3 * t + k]!] ? [near[3 * t + k]!] : [])));
  }
  // Of something too narrow to have a middle, all of it counts.
  const some = new Uint8Array(islands);
  sure.forEach((v, t) => { if (v) some[island[t]!] = 1; });
  island.forEach((i, t) => { if (!some[i]) sure[t] = 1; });
  // The walls of a hollow cannot be chosen: they go where the cut leaves them.
  hollow?.forEach((yes, t) => { if (yes) sure[t] = 0; });
  const areaMm2 = new Float64Array(islands);
  island.forEach((i, t) => { if (sure[t]) areaMm2[i]! += triangleArea(p, x, t); });
  return { sure, island, islands, areaMm2 };
}

/** How much of a piece is skin of the model that shows, mm2: hidden faces of cuts before are no such skin. */
const shows = (mesh: Local, seen: (s: number) => boolean): number => mesh.source.reduce((sum, s, t) => (s >= 0 && seen(s) ? sum + triangleArea(mesh.positions, mesh.indices, t) : sum), 0);
/** Whether a piece has a real share, a quarter, of something that belongs on its side. Splinters of it do not. Of the rest any skin will do. */
function holds({ sure, island, areaMm2 }: Skin, mine: Uint8Array, mesh: Local, chosen: boolean): boolean {
  const own = new Map<number, number>();
  mesh.source.forEach((s, t) => { if (s >= 0 && sure[s] && (mine[s] === 1) === chosen) own.set(island[s]!, (own.get(island[s]!) ?? 0) + triangleArea(mesh.positions, mesh.indices, t)); });
  return chosen ? [...own].some(([i, a]) => a >= 0.25 * areaMm2[i]!) : own.size > 0;
}

/** An island of the object smaller than this share of it is a speck. */
const SPECK = 0.01;

/** Whether every island of the choice ended up on its own side, but for a little. */
function matches({ sure, island, islands }: Skin, mine: Uint8Array, parts: readonly { mesh: Local; chosen: boolean }[]): boolean {
  const right = new Float64Array(islands), wrong = new Float64Array(islands);
  for (const { mesh, chosen } of parts) mesh.source.forEach((s, t) => {
    if (s >= 0 && sure[s]) ((mine[s] === 1) === chosen ? right : wrong)[island[s]!]! += triangleArea(mesh.positions, mesh.indices, t);
  });
  const side = new Uint8Array(islands);
  mine.forEach((yes, t) => { side[island[t]!] = yes; });
  const all = side.reduce((sum, yes, i) => sum + (yes ? right[i]! + wrong[i]! : 0), 0);
  // The rest of a model is large: what is taken along from it is measured against the object. So are specks of the object, together: on a
  // painted model a colour has many, of a few mm2, and one that stays with the rest is no reason to refuse the whole cut.
  let specks = 0;
  return side.every((yes, i) => {
    const size = right[i]! + wrong[i]!;
    if (yes && size < SPECK * all) return (specks += wrong[i]!) <= 0.05 * all;
    return wrong[i]! <= (yes ? 0.1 * size : 0.05 * all);
  });
}

/**
 * For each part, what each of its triangles is shown as: the triangle of the model it was cut from, or, for skin that the seam left on the
 * other side of the edge that was chosen, the nearest triangle of the side it is on now, of all the skin of that side on its body. So a sliver between the steps and the seam has
 * the colour of its part. An island that went to the other side as a whole, such as a speck that stays with the rest, stays as it was
 * painted. `real`: whether a triangle of the model can be shown as: not a face made by an earlier cut, which has no colour. Such a face
 * is never shown as anything else either: it stays a cut face, wherever the seam leaves it, and counts for no side. `stepped`: triangles
 * around which the seam kept its steps: a piece of one is shown as it is without a smooth seam, the triangle it was cut from.
 */
function shownAs(model: Local, mine: Uint8Array, hollow: Uint8Array, { island, islands }: Skin, parts: readonly { mesh: Local; chosen: boolean }[], real: (t: number) => boolean, stepped: Uint8Array): Int32Array[] {
  const { positions: p, indices: x } = model, right = new Float64Array(islands), wrong = new Float64Array(islands);
  for (const { mesh, chosen } of parts) mesh.source.forEach((s, t) => {
    if (s >= 0 && !hollow[s] && real(s)) ((mine[s] === 1) === chosen ? right : wrong)[island[s]!]! += triangleArea(mesh.positions, mesh.indices, t);
  });
  // The skin a piece can be shown as, by side and by body of the model (what hangs together by its edges): looked through by place,
  // so the nearest of all of it is found, however the triangles lie around the piece.
  let lists: Map<number, number[]> | undefined, shell: Int32Array | undefined;
  const trees = new Map<number, { tree: TriTree; from: number[] } | null>(), skinAt = (side: number, body: number): { tree: TriTree; from: number[] } | null => {
    if (!lists) {
      lists = new Map();
      for (let o = 0; o < mine.length; o++) {
        if (hollow[o] || !real(o)) continue;
        const key = 2 * shell![o]! + mine[o]!, list = lists.get(key);
        if (list) list.push(o);
        else lists.set(key, [o]);
      }
    }
    const key = 2 * body + side;
    let made = trees.get(key);
    if (made === undefined) {
      const from = lists.get(key);
      made = from ? { tree: new TriTree(p, Uint32Array.from(from.flatMap((o) => [x[3 * o]!, x[3 * o + 1]!, x[3 * o + 2]!]))), from } : null;
      trees.set(key, made);
    }
    return made;
  };
  return parts.map(({ mesh, chosen }) => {
    const { positions: q, indices: y } = mesh;
    let out: Int32Array | undefined;
    mesh.source.forEach((s, t) => {
      if (s < 0 || hollow[s] || stepped[s] || !real(s) || (mine[s] === 1) === chosen || wrong[island[s]!]! > right[island[s]!]!) return;
      shell ??= edges(x).shell;
      const skin = skinAt(chosen ? 1 : 0, shell[s]!);
      if (!skin) return;
      const a = 3 * y[3 * t]!, b = 3 * y[3 * t + 1]!, c = 3 * y[3 * t + 2]!, cx = (q[a]! + q[b]! + q[c]!) / 3, cy = (q[a + 1]! + q[b + 1]! + q[c + 1]!) / 3, cz = (q[a + 2]! + q[b + 2]! + q[c + 2]!) / 3;
      const far = skin.tree.nearest(cx, cy, cz), reach = far * (1 + 1e-6) + 1e-6;
      if (far === Infinity) return;
      // Which one that is: the nearest of those within reach, and of two as near the one that comes first in the model.
      let best = -1, least = Infinity;
      skin.tree.query(cx - reach, cy - reach, cz - reach, cx + reach, cy + reach, cz + reach, (i) => {
        const o = skin.from[i]!, d = toTriangle(p, 3 * x[3 * o]!, 3 * x[3 * o + 1]!, 3 * x[3 * o + 2]!, cx, cy, cz);
        if (d < least || (d === least && o < best)) [best, least] = [o, d];
      });
      if (best >= 0) (out ??= mesh.source.slice())[t] = best;
    });
    return out ?? mesh.source;
  });
}

const areaOf = ({ positions, indices }: TriMesh): number => {
  let sum = 0;
  for (let t = 0; t < indices.length / 3; t++) sum += triangleArea(positions, indices, t);
  return sum;
};

/** A solid that holds the inside of the object and nothing else of the model. */
/** `kept`: hears, of a smooth seam, the triangles of `part` around which it keeps its steps: null for all of them. */
/** What cuts a body so that the part comes straight off, along the third way of the frame: for the part, with the holes for its pegs, and for the rest, with room and the pegs left standing. */
function pulled(engine: Engine, own: Own, keep: Own, part: TriMesh, on: Uint8Array, shift: number, pull: Pull): { cutter: Manifold; rest: Manifold } {
  const { frame: [u, v, w], sizes, pegs } = pull, p = part.positions, turned = new Float32Array(p.length), lies: number[] = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1];
  for (let i = 0; i < p.length; i += 3) for (const [k, a] of [u, v, w].entries()) turned[i + k] = p[i]! * a[0] + p[i + 1]! * a[1] + p[i + 2]! * a[2];
  const cutter = cutterFor(engine, { positions: turned, indices: part.indices }, on, shift, false, undefined, pull), [tight, wide] = [0, sizes.gapMm].map((roomMm) => own(cutter(roomMm))) as [Manifold, Manifold];
  const block = ({ at, deg, widthMm }: PullPeg, more: number, from: number, to: number): Manifold => own(own(own(engine.Manifold.cube([widthMm + 2 * more, widthMm + 2 * more, to - from], true)).rotate([0, 0, deg])).translate([at[0], at[1], (from + to) / 2]));
  const bevel = sizes.pegBevelMm ?? 0, tipped = (q: PullPeg): Manifold => {
    const b = Math.min(bevel, q.widthMm / 4, q.deepMm / 3);
    if (!(b > 0)) return block(q, 0, q.from, q.to);
    const h = q.widthMm / 2, square = (r: number, z: number): Vec3[] => [[-r, -r, z], [r, -r, z], [r, r, z], [-r, r, z]];
    return own(own(own(engine.Manifold.hull([...square(h, q.from), ...square(h, q.to - b), ...square(h - b, q.to)])).rotate([0, 0, q.deg])).translate([q.at[0], q.at[1], 0]));
  };
  const joined = (list: Manifold[]): Manifold => (list.length > 1 ? own(engine.Manifold.union(list)) : list[0]!), back = (m: Manifold): Manifold => keep(m.transform(lies as Parameters<Manifold['transform']>[0]));
  if (!pegs.length) return { cutter: back(tight), rest: back(wide) };
  return {
    cutter: back(own(tight.subtract(joined(pegs.map((q) => block(q, sizes.pegGapMm, q.from, q.to + sizes.endGapMm)))))),
    rest: back(own(wide.subtract(joined(pegs.map(tipped))))),
  };
}

/** Whether skin of the rest lies over a place, `above` mm or more further up the third axis, however far: a lock of hair in front of a face. `goes`: skin of the rest at a place that goes along with the part, and so is in nobody's way. */
export function hangsOver({ positions: p, indices: x }: TriMesh, on: Uint8Array, above: number, goes?: (u: number, v: number, w: number) => boolean): (v: Vec3) => boolean {
  const cells = new Map<number, number[]>(), place = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;
  for (let t = 0; t < on.length; t++) {
    if (on[t]) continue;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    for (let i = Math.floor(Math.min(p[a]!, p[b]!, p[c]!)); i <= Math.max(p[a]!, p[b]!, p[c]!); i++) for (let j = Math.floor(Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!)); j <= Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!); j++) {
      const at = place(i, j), list = cells.get(at);
      if (list) list.push(t);
      else cells.set(at, [t]);
    }
  }
  return ([u, v, w]) => (cells.get(place(Math.floor(u), Math.floor(v))) ?? []).some((t) => {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, bx = p[b]! - p[a]!, by = p[b + 1]! - p[a + 1]!, cx = p[c]! - p[a]!, cy = p[c + 1]! - p[a + 1]!, d = bx * cy - by * cx;
    if (!d) return false;
    const g = ((u - p[a]!) * cy - (v - p[a + 1]!) * cx) / d, h = (bx * (v - p[a + 1]!) - by * (u - p[a]!)) / d, top = p[a + 2]! + g * (p[b + 2]! - p[a + 2]!) + h * (p[c + 2]! - p[a + 2]!);
    return g >= 0 && h >= 0 && g + h <= 1 && top >= w + above && !goes?.(u, v, top);
  });
}

/** How high the skin of the rest lies over a place, along the third axis: -Infinity where there is none. */
export function restOver({ positions: p, indices: x }: TriMesh, on: Uint8Array): (u: number, v: number) => number {
  const cells = new Map<number, number[]>(), place = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;
  for (let t = 0; t < on.length; t++) {
    if (on[t]) continue;
    const [a, b, c] = [0, 1, 2].map((k) => 3 * x[3 * t + k]!) as Vec3;
    for (let i = Math.floor(Math.min(p[a]!, p[b]!, p[c]!)); i <= Math.max(p[a]!, p[b]!, p[c]!); i++) for (let j = Math.floor(Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!)); j <= Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!); j++) {
      const at = place(i, j), list = cells.get(at);
      if (list) list.push(t);
      else cells.set(at, [t]);
    }
  }
  return (u, v) => {
    let top = -Infinity;
    for (const t of cells.get(place(Math.floor(u), Math.floor(v))) ?? []) {
      const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, bx = p[b]! - p[a]!, by = p[b + 1]! - p[a + 1]!, cx = p[c]! - p[a]!, cy = p[c + 1]! - p[a + 1]!, d = bx * cy - by * cx;
      if (!d) continue;
      const g = ((u - p[a]!) * cy - (v - p[a + 1]!) * cx) / d, h = (bx * (v - p[a + 1]!) - by * (u - p[a]!)) / d;
      if (g >= 0 && h >= 0 && g + h <= 1) top = Math.max(top, p[a + 2]! + g * (p[b + 2]! - p[a + 2]!) + h * (p[c + 2]! - p[a + 2]!));
    }
    return top;
  };
}
/** Looked for all round a place, so many ways, and at so many distances out to `reach`. */
const SHADE_WAYS = 12, SHADE_RINGS = 3;
/**
 * How far a place is from where the rest hangs over it, `above` mm or more further up the third axis (as `hangsOver` asks): less than
 * nothing under it, more beside it, mm, and no more than `reach` either way. The edge of that shade runs along the way out; it is
 * looked for across the way, all round the place, to within `fine`.
 */
export function shadeOf(over: (u: number, v: number) => number, above: number, reach: number, fine: number): (v: Vec3) => number {
  const ways = Array.from({ length: SHADE_WAYS }, (_, i) => [Math.cos((2 * Math.PI * i) / SHADE_WAYS), Math.sin((2 * Math.PI * i) / SHADE_WAYS)] as const);
  return ([u, v, w]) => {
    const top = over(u, v), under = top >= w + above, by = reach / SHADE_RINGS;
    // Most places have no edge near them: a first look round, at every other way, tells.
    let same = true;
    for (let i = 0; same && i < SHADE_WAYS; i += 2) for (const r of [reach, reach / 2]) if (over(u + r * ways[i]![0], v + r * ways[i]![1]) >= w + above !== under) same = false;
    if (same) return under ? -Math.min(reach, top - above - w) : reach;
    let near = reach;
    for (const [a, b] of ways) for (let r = by; r < near + by / 2; r += by) {
      if (over(u + r * a, v + r * b) >= w + above === under) continue;
      // The edge lies between this place and the one before it.
      let [lo, hi] = [r - by, r];
      while (hi - lo > fine) {
        const mid = (lo + hi) / 2;
        if (over(u + mid * a, v + mid * b) >= w + above === under) lo = mid;
        else hi = mid;
      }
      near = Math.min(near, (lo + hi) / 2);
      break;
    }
    // Under it, the way up to where it no longer counts is as good a way out of it as the way across.
    return under ? -Math.min(near, top - above - w) : near;
  };
}
/** A place this far outside the model has nothing of it before it, mm. */
const SLIDE_OUT = 0.05;
/** Whether skin of the rest goes along with the part is asked this far behind it, mm; away from a jump it does when it lies more than this many steps of the plan above the sheet, which is exact to about one. */
const GOES_IN = 0.05, GOES_OVER = 0.75;
/** How deep a place lies in the model, mm: less than nothing outside it, and no more than `reach` either way. Near its skin by the skin itself (`own`, `other`), further off by the grid of the plan (`inside`). */
export function depthOf(own: TriTree, other: TriTree, inside: (a: number, b: number, c: number) => boolean, reach: number): (v: Vec3) => number {
  const up = [0, 0, 1];
  return (v) => {
    const far = Math.min(own.nearest(v[0], v[1], v[2], reach), other.nearest(v[0], v[1], v[2], reach));
    if (far >= reach) return inside(v[0], v[1], v[2]) ? reach : -reach;
    // In the model when the first skin straight up is one it leaves through.
    let first = Infinity, side = 0;
    for (const tree of [own, other]) tree.ray(v, up, (_, s, leaves) => { if (s < first) [first, side] = [s, leaves]; });
    return side === 1 ? far : -far;
  };
}

/** How far a place is from the seam, as a share of `reach`, mm: 1 for all that is further. */
function seamNear(part: TriMesh, on: Uint8Array, reach: number): (v: Vec3) => number {
  const { positions: p } = part, seam = seamOf(part, on), cells = new Map<string, number[]>(), cell = (v: readonly number[]): Vec3 => [Math.floor(v[0]! / reach), Math.floor(v[1]! / reach), Math.floor(v[2]! / reach)];
  for (let e = 0; e < seam.length; e += 2) {
    const a = 3 * seam[e]!, b = 3 * seam[e + 1]!, long = Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!), parts = Math.max(1, Math.ceil((4 * long) / reach));
    for (let s = 0; s < parts; s++) {
      const q = [0, 1, 2].map((k) => p[a + k]! + (s / parts) * (p[b + k]! - p[a + k]!)), at = cell(q).join(), list = cells.get(at);
      if (list) list.push(...q);
      else cells.set(at, q);
    }
  }
  // Index the same 27 neighbouring cells once per occupied cell, not once per surface sample.
  const nearby = new Map<string, number[][]>();
  for (const points of cells.values()) {
    const [i, j, k] = cell(points);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (let c = k - 1; c <= k + 1; c++) {
      const at = [a, b, c].join(), lists = nearby.get(at);
      if (lists) lists.push(points);
      else nearby.set(at, [points]);
    }
  }
  return (v) => {
    let near = reach * reach;
    for (const list of nearby.get(cell(v).join()) ?? []) for (let o = 0; o < list.length; o += 3) near = Math.min(near, (list[o]! - v[0]) ** 2 + (list[o + 1]! - v[1]) ** 2 + (list[o + 2]! - v[2]) ** 2);
    return Math.sqrt(near) / reach;
  };
}

/**
 * `pull`: the way out is the third axis, and the inside is cut along one sheet across it (`sheetOf`), `roomMm` lower away from the seam.
 * Gives what makes the cutter with so much room: what it is made from is the same for all of them, and worked out once.
 */
function cutterFor(engine: Engine, part: TriMesh, on: Uint8Array, shift: number, smooth: boolean, kept?: (steps: Uint8Array | null) => void, pull?: Pull, notes?: string[]): (roomMm: number) => Manifold {
  const { positions: p, indices: x } = part, lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  on.forEach((yes, t) => {
    if (yes) for (let i = 0; i < 9; i++) {
      const k = i % 3, v = p[3 * x[3 * t + Math.floor(i / 3)]! + k]!;
      lo[k] = Math.min(lo[k]!, v);
      hi[k] = Math.max(hi[k]!, v);
    }
  });
  const size = Math.max(...hi.map((v, k) => v - lo[k]!)), most = (cells: number, room: number): number => Math.cbrt(hi.reduce((v, h, k) => v * (h - lo[k]! + 2 * room), 1) / cells);
  // Fine enough for the object, and never more points than a browser has memory for.
  const wish = Math.min(1.2, Math.max(0.12, size / 50)), step = Math.max(wish, most(2e6, 7 * wish)), cap = 4 * step + 1, room = cap + 3 * step;
  const from = lo.map((v) => v - room - step * shift) as Vec3, n = hi.map((v, k) => Math.ceil((v + room - from[k]!) / step) + 2) as Vec3;
  const X = n[0], Y = X * n[1], cells = Y * n[2];

  // How far a point is from the object's skin, against how far from the rest: 0 halfway.
  const [own, other] = surfaces(part, on, from, from.map((v, k) => v + step * n[k]!) as Vec3, smooth, kept);
  let skin = 0;
  const exact = (a: number, b: number, c: number): number => {
    const u = own.nearest(a, b, c, 3 * cap), v = other.nearest(a, b, c, Math.min(3 * cap, u + cap));
    skin = Math.min(u, v);
    return skin === Infinity ? -cap : Math.max(-cap, Math.min(cap, v - u));
  };

  const solid = inside(part, from, step, n), near = solid.slice(), deep = solid.slice();
  const pass = (grid: Uint8Array, change: (was: Uint8Array, i: number, s: number) => void): void => {
    for (const s of [1, X, Y]) {
      const was = grid.slice();
      for (let i = s; i < cells - s; i++) change(was, i, s);
    }
  };
  for (let round = 0; round < 2; round++) pass(near, (was, i, s) => { if (was[i - s] || was[i + s]) near[i] = 1; });
  // Where the skin lies across the way from one point to the next, such as in a gap too narrow for a point of its own.
  const ways = [1, X, Y].map((_, axis) => crossed(own, other, axis, from, step, n));
  const torn = new Uint8Array(cells);
  for (const [axis, s] of [1, X, Y].entries()) for (let i = 0; i < cells - s; i++) if (ways[axis]![i] && solid[i] && solid[i + s]) torn[i] = torn[i + s] = 1;
  torn.forEach((yes, i) => { if (yes) deep[i] = 0; });
  for (let round = 0; round < 3; round++) pass(deep, (was, i, s) => { if (!was[i - s] || !was[i + s]) deep[i] = 0; });

  const field = new Float32Array(cells + 2).fill(-1), soft: number[] = [];
  for (let k = 0, i = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let h = 0; h < X; h++, i++) {
    if (!near[i]) continue;
    if (!h || !j || !k || h === X - 1 || j === n[1] - 1 || k === n[2] - 1) field[i] = -cap;
    else if (solid[i]) {
      field[i] = 0;
      soft.push(i);
    } else field[i] = exact(from[0] + h * step, from[1] + j * step, from[2] + k * step);
  }
  // The soap film: every point inside becomes the average of the points around it. Where skin lies between, that skin holds it.
  field[cells] = cap;
  field[cells + 1] = -cap;
  const around6 = new Int32Array(6 * soft.length);
  soft.forEach((i, q) => [1, X, Y].forEach((s, axis) => {
    const on = ways[axis]![i]! & 3, back = ways[axis]![i - s]! >> 2;
    around6[6 * q + 2 * axis] = on ? cells + on - 1 : i + s;
    around6[6 * q + 2 * axis + 1] = back ? cells + back - 1 : i - s;
  }));
  if (pull) {
    for (const i of soft) field[i] = Math.max(-cap, Math.min(cap, pull.above(from[0] + (i % X) * step, from[1] + (Math.floor(i / X) % n[1]) * step, from[2] + Math.floor(i / Y) * step)));
  } else for (let round = 0, change = 1; round < 600 && change > 1e-3; round++) {
    change = 0;
    for (let q = 0, o = 0; q < soft.length; q++, o += 6) {
      const i = soft[q]!, by = 1.85 * ((field[around6[o]!]! + field[around6[o + 1]!]! + field[around6[o + 2]!]! + field[around6[o + 3]!]! + field[around6[o + 4]!]! + field[around6[o + 5]!]!) / 6 - field[i]!);
      field[i]! += by;
      change = Math.max(change, Math.abs(by));
    }
    if (round === 599 && change > 1e-3) notes?.push('The inside shape was still changing when the calculation stopped.');
  }

  const beside = pull ? seamNear(part, on, pull.sizes.bandMm + pull.sheetMm) : null, sharp = pull?.sizes.sharpMm;
  const sheet = pull && pull.sizes.skinMm ? (v: Vec3): number => Math.max(-cap, Math.min(cap, pull.above(v[0], v[1], v[2]))) : null;
  // Away from the seam: the sheet, and near a skin the side that skin is of, down to `skinMm` under it.
  const skinMm = pull?.sizes.skinMm ?? 0;
  const awayAt = (v: Vec3, on1: number, room1: number): number => {
    if (!skinMm) return on1 + room1;
    const b = Math.min(skinMm, other.nearest(v[0], v[1], v[2], skinMm)), a = Math.min(skinMm, own.nearest(v[0], v[1], v[2], skinMm)), m = Math.min(a, b);
    if (m >= skinMm) return on1 + room1;
    const k = m / skinMm;
    return (on1 + room1) * k + (b - a) * (1 - k);
  };
  // Where no skin is near: points with nothing but their own kind all round them, inside the model or outside it.
  const calm = sheet && skinMm ? new Uint8Array(cells) : null;
  if (calm) {
    for (let i = Y; i < cells - Y; i++) calm[i] = Number(!torn[i] && [1, X, Y].every((s) => solid[i + s] === solid[i] && solid[i - s] === solid[i] && !torn[i + s] && !torn[i - s]));
  }
  let still = false;
  const plain = (v: Vec3, roomMm: number): number => {
    const a = (v[0] - from[0]) / step, b = (v[1] - from[1]) / step, c = (v[2] - from[2]) / step, h = Math.floor(a), j = Math.floor(b), k = Math.floor(c);
    if (h < 0 || j < 0 || k < 0 || h + 1 >= X || j + 1 >= n[1] || k + 1 >= n[2]) return -1;
    const i = k * Y + j * X + h, u = a - h, w = b - j, s = c - k;
    let sum = 0, some = false, all = true, split = false;
    still = !!calm;
    for (let q = 0; q < 8; q++) {
      const o = i + (q & 1) + (q & 2 ? X : 0) + (q & 4 ? Y : 0);
      sum += field[o]! * (q & 1 ? u : 1 - u) * (q & 2 ? w : 1 - w) * (q & 4 ? s : 1 - s);
      still &&= calm![o] === 1 && solid[o] === solid[i];
      some ||= near[o] === 1;
      all &&= deep[o] === 1;
      split ||= torn[o] === 1;
    }
    if (!some) return -1;
    // Near a jump of the sheet the cut is the jump as the skins have it, not its picture on this grid: that had steps as wide as the grid along the edge of what goes along.
    const edged = pull?.jump ? pull.jump(v[0], v[1], v[2], step) : NaN, jumps = edged === edged, sure = jumps && pull!.jump!.sure;
    if (jumps) sum = Math.max(-cap, Math.min(cap, edged));
    // Pulled straight off with sharp rules, the cut is the sheet itself, not its picture on this coarse grid: that had steps as wide as the grid where the sheet leaves the skin.
    if (sheet) sum = sheet(v);
    if (all) return sum + roomMm;
    if (split && !sheet && !jumps) {
      // Skin runs between the points around this one: only those on the same side of it count.
      let total = 0;
      sum = 0;
      for (let q = 0; q < 8; q++) {
        const o = i + (q & 1) + (q & 2 ? X : 0) + (q & 4 ? Y : 0), there = [from[0] + (h + (q & 1)) * step, from[1] + (j + ((q >> 1) & 1)) * step, from[2] + (k + (q >> 2)) * step];
        if (!solid[o] || own.blocks(v, there) || other.blocks(v, there)) continue;
        const weight = (q & 1 ? u : 1 - u) * (q & 2 ? w : 1 - w) * (q & 4 ? s : 1 - s) + 1e-6;
        sum += weight * field[o]!;
        total += weight;
      }
      if (total) sum /= total;
    }
    if (Math.abs(sum) > 2.5 * step && !split && !sheet) return sum + roomMm;
    // Close to the skin the exact value counts, and it goes over into the film smoothly. Behind a crease a whole wedge of points is as near to
    // the one side as to the other: there the film decides.
    if (pull) {
      // The sheet is held by the seam: the skin decides only beside the seam, and there not where it hangs over what has to come out past it.
      const off = beside!(v), far1 = off >= 0.5 && sheet && !still ? awayAt(v, sum, roomMm) : sum + roomMm;
      if (off >= 1) return far1;
      const reach = Math.max(0.1 + step, roomMm ? pull.sizes.gapInMm : 0), a = Math.min(reach, own.nearest(v[0], v[1], v[2], reach)), b = Math.min(reach, other.nearest(v[0], v[1], v[2], reach));
      // At the edge of a jump the skins have already told: there is no sheet for them to mend.
      if (sure) return sum + (roomMm * Math.min(a, b)) / reach;
      const far = (b - a) * sum < 0 ? Math.min(1, Math.max(0, Math.abs(sum) / pull.sheetMm - 0.6, Math.max(a, b) / step - 0.6) * 2.5) : 0, t = Math.max(far, Math.min(1, Math.max(0, Math.min(a, b) - 0.1) / (0.5 * step)));
      const close = (b - a) * (1 - t) + sum * t + (roomMm * Math.min(a, b)) / reach, w = Math.max(0, 2 * off - 1);
      return close * (1 - w) + far1 * w;
    }
    const value = exact(v[0], v[1], v[2]) + (skin * sum) / cap, t = Math.max(0, Math.min(1, (skin - 0.3 * step) / (1.2 * step))), blend = t * t * (3 - 2 * t);
    return value * (1 - blend) + sum * blend;
  };
  /** Pulled straight off, nothing is of the part that has something of the rest right in front of it on its way out: a neckline that goes on down behind the edge of a dress ends at that edge. */
  // With the edge of a jump found on the skins, the skin of the rest that the sheet takes along is known as well: a lock under it is not held by it.
  const jumped = pull?.jump, goes = jumped ? (a: number, b: number, c: number): boolean => { const edged = jumped(a, b, c + GOES_IN, step); return edged === edged ? edged > 0 : pull!.above(a, b, c + GOES_IN) > GOES_OVER * pull!.sheetMm; } : undefined;
  const hung = pull ? hangsOver(part, on, Math.max(...pull.sizes.slideMm), goes) : null;
  // Of the rest there is as much less beside such a place as there is room between the two.
  const over = (v: Vec3, room: number): boolean => hung!(v) && (!room || [[room, 0], [-room, 0], [0, room], [0, -room]].every(([a, b]) => hung!([v[0] + a!, v[1] + b!, v[2]])));
  const around = room - 2 * step, edge = Math.max(Math.min(pull?.sizes.seamFineMm ?? 0.6, Math.max(0.1, 0.8 * step)), most(1.2e7, around));
  // With sharp rules both say how far a place is from where they begin to hold, so that the cutter's mesh finds that edge between its points and not only at them.
  // The first of them reaches as far as there is room between the two: made for the room that is asked for, and kept while that stays the same.
  const hangs = pull && sharp ? restOver(part, on) : null, depth = pull && sharp ? depthOf(own, other, pull.inside, Math.max(0.3, pull.sheetMm)) : null;
  let shade: ReturnType<typeof shadeOf> | null = null, shadeRoom = NaN;
  const at = pull ? (v: Vec3, roomMm: number): number => {
    let value = plain(v, roomMm);
    if (value <= 0 || value > cap / 2) return value;
    if (hangs) {
      if (roomMm !== shadeRoom) [shade, shadeRoom] = [shadeOf(hangs, Math.max(...pull.sizes.slideMm), roomMm + 1.5 * edge, sharp!), roomMm];
      const out = shade!(v) + roomMm;
      if (out <= 0) return Math.max(-0.5 * step, out);
      value = Math.min(value, out);
    } else if (over(v, roomMm)) return -0.5 * step;
    for (const s of pull.sizes.slideMm) {
      const q: Vec3 = [v[0], v[1], v[2] + s];
      if (depth) {
        const in1 = depth(q);
        if (in1 <= -SLIDE_OUT) continue;
        value = Math.min(value, Math.max(plain(q, roomMm), -in1));
      } else {
        if (!pull.inside(q[0], q[1], q[2])) continue;
        value = Math.min(value, plain(q, roomMm));
      }
      if (value <= 0) break;
    }
    return value;
  } : plain;
  // The cutting library breaks down on some boxes that are short along x: so the longest side lies there while it works.
  const low = lo.map((v) => v - around), high = hi.map((v) => v + around), long = high.map((v, k) => v - low[k]!), X1 = long.indexOf(Math.max(...long)), Y1 = (X1 + 1) % 3, Z1 = (X1 + 2) % 3, u: Vec3 = [0, 0, 0];
  const back = new Array<number>(16).fill(0);
  back[X1] = back[4 + Y1] = back[8 + Z1] = back[15] = 1;
  return (roomMm) => {
    const turned = (v: Vec3): number => {
      u[X1] = v[0];
      u[Y1] = v[1];
      u[Z1] = v[2];
      return at(u, roomMm);
    };
    let made: Manifold;
    try {
      made = engine.Manifold.levelSet(turned, { min: [low[X1]!, low[Y1]!, low[Z1]!], max: [high[X1]!, high[Y1]!, high[Z1]!] }, edge, 0, 0.1 * edge);
    } catch (e) {
      if (isFatal(e)) throw e; // the library itself broke: said as it is, never taken as this choice being too large
      if (e instanceof Error && /out of bounds/i.test(e.message)) throw new MeshError('cut-failed', 'This cut could not be worked out. Choose a little more or less and try again.');
      throw e;
    }
    const out = made.transform(back as Parameters<Manifold['transform']>[0]);
    made.delete();
    return out;
  };
}

/**
 * The skin of the object and that of the rest, as far as they matter inside the box. Triangles make a ragged edge, so the edge is first
 * smoothed over the points, and triangles it runs through are divided.
 */
function surfaces({ positions: p, indices: x }: TriMesh, on: Uint8Array, min: Vec3, max: Vec3, smooth: boolean, kept?: (steps: Uint8Array | null) => void): [TriTree, TriTree] {
  const fair = smooth ? faired(p, x, on) : null;
  if (smooth) kept?.(fair ? fair.steps : null);
  if (fair) return divided(p, x, on, min, max, fair.value, fair.steps);
  const points = p.length / 3, count = new Float32Array(points), start = new Float32Array(points);
  on.forEach((yes, t) => {
    for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!;
      count[v]!++;
      start[v]! += yes ? 1 : -1;
    }
  });
  let value = start.map((s, v) => (count[v] ? s / count[v]! : 0));
  const rounds = smoothing(p, x, on);
  for (let round = 0; round < rounds; round++) {
    const sum = new Float32Array(points), n = new Float32Array(points);
    for (let t = 0; t < x.length; t += 3) {
      const a = x[t]!, b = x[t + 1]!, c = x[t + 2]!, s = value[a]! + value[b]! + value[c]!;
      for (const v of [a, b, c]) {
        sum[v]! += s;
        n[v]! += 3;
      }
    }
    value = sum.map((s, v) => (n[v] ? s / n[v]! : 0));
  }
  return divided(p, x, on, min, max, rounds ? value : null, null);
}

/** The two skins as triangles. Where `value` is given, its sign at the points decides and triangles are divided where it changes, but for those with a 1 in `steps`. */
function divided(p: Float32Array, x: Uint32Array, on: Uint8Array, min: Vec3, max: Vec3, value: Float32Array | null, steps: Uint8Array | null): [TriTree, TriTree] {
  const lists: [number[], number[]] = [[], []];
  for (let t = 0; t < x.length; t += 3) {
    const c = [x[t]!, x[t + 1]!, x[t + 2]!] as const;
    if ([0, 1, 2].some((k) => c.every((v) => p[3 * v + k]! < min[k]!) || c.every((v) => p[3 * v + k]! > max[k]!))) continue;
    const side = value && !steps?.[t / 3] ? c.map((v) => value[v]! >= 0) : Array<boolean>(3).fill(on[t / 3] === 1), corner = (v: number): number[] => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];
    if (side[0] === side[1] && side[1] === side[2]) {
      lists[side[0] ? 0 : 1].push(...c.flatMap(corner));
      continue;
    }
    const k = side[0] === side[1] ? 2 : side[1] === side[2] ? 0 : 1, a = c[k]!, b = c[(k + 1) % 3]!, d = c[(k + 2) % 3]!;
    const between = (v: number): number[] => {
      const s = value![a]! / (value![a]! - value![v]!), q = corner(v);
      return corner(a).map((u, i) => u + s * (q[i]! - u));
    };
    const ab = between(b), ad = between(d), A = corner(a), B = corner(b), D = corner(d);
    lists[side[k] ? 0 : 1].push(...A, ...ab, ...ad);
    lists[side[k] ? 1 : 0].push(...ab, ...B, ...D, ...ab, ...D, ...ad);
  }
  return lists.map((l) => new TriTree(Float32Array.from(l), Uint32Array.from({ length: l.length / 3 }, (_, i) => i))) as [TriTree, TriTree];
}

/** So often the edge is made fair: enough to take out steps of one triangle. */
const FAIR_ROUNDS = 10;
/** A round of smoothing pulls in, the next pushes out by a little more, so that nothing chosen shrinks (Taubin). */
const FAIR_IN = 0.5, FAIR_OUT = -0.53;
/** Of something small this much of its skin may change sides, as a share of it; of the rest, as a share of all that is chosen. The cut is checked against 0.1 and 0.05. */
const FAIR_OWN = 0.085, FAIR_REST = 0.04;

/**
 * The edge of the choice as a smooth line: a number at each point, above 0 on the side of the object. It is the choice made soft without drawing
 * it in. A point with triangles of one side only keeps that side, so the line stays within one triangle of the edge. `steps`: triangles around
 * something so small that the smooth line would change what was chosen. They stay whole. Null where there is no edge to smooth.
 */
function faired(p: Float32Array, x: Uint32Array, on: Uint8Array): { value: Float32Array; steps: Uint8Array } | null {
  const points = p.length / 3, count = new Float32Array(points), value = new Float32Array(points);
  for (let t = 0, i = 0; i < x.length; t++, i += 3) for (let k = 0; k < 3; k++) {
    const v = x[i + k]!;
    count[v]!++;
    value[v]! += on[t] ? 1 : -1;
  }
  // 1 or -1 where all triangles at a point are of one side, 0 at the edge.
  const pure = new Int8Array(points);
  let mixed = false;
  for (let v = 0; v < points; v++) {
    if (!count[v]) continue;
    pure[v] = value[v] === count[v] ? 1 : value[v] === -count[v]! ? -1 : 0;
    value[v] = pure[v]!;
    mixed ||= pure[v] === 0;
  }
  if (!mixed) return null;
  // At the edge: how much of the way around a point is chosen, by angle. On a straight edge that is half, however the triangles lie.
  const turn = new Float32Array(points);
  for (let t = 0, i = 0; i < x.length; t++, i += 3) for (let k = 0; k < 3; k++) {
    const v = x[i + k]!;
    if (pure[v]) continue;
    const a = 3 * v, b = 3 * x[i + ((k + 1) % 3)]!, c = 3 * x[i + ((k + 2) % 3)]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, wx = p[c]! - p[a]!, wy = p[c + 1]! - p[a + 1]!, wz = p[c + 2]! - p[a + 2]!;
    const angle = Math.atan2(Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx), ux * wx + uy * wy + uz * wz);
    turn[v]! += angle;
    value[v]! += on[t] ? angle : -angle;
  }
  for (let v = 0; v < points; v++) if (turn[v]) value[v]! /= turn[v]!;
  const sum = new Float32Array(points);
  for (let round = 0; round < 2 * FAIR_ROUNDS; round++) {
    const by = round % 2 ? FAIR_OUT : FAIR_IN;
    sum.fill(0);
    for (let i = 0; i < x.length; i += 3) {
      const a = x[i]!, b = x[i + 1]!, c = x[i + 2]!, va = value[a]!, vb = value[b]!, vc = value[c]!;
      sum[a]! += vb + vc;
      sum[b]! += va + vc;
      sum[c]! += va + vb;
    }
    for (let v = 0; v < points; v++) if (count[v]) value[v]! += by * (sum[v]! / (2 * count[v]!) - value[v]!);
  }
  const { sure, island, islands, areaMm2 } = skinOf({ positions: p, indices: x }, on), wrong = new Float64Array(islands), side = new Uint8Array(islands);
  // Small round things still come out smaller. Each island of the object gets its own size back: its numbers are raised until it has the area that was chosen.
  const home = new Int32Array(points).fill(-1), at: number[][] = Array.from({ length: islands }, () => []);
  for (let t = 0, i = 0; i < x.length; t++, i += 3) if (on[t]) for (let k = 0; k < 3; k++) home[x[i + k]!] = home[x[i + k]!] === -1 || home[x[i + k]!] === island[t] ? island[t]! : -2;
  for (let t = 0, i = 0; i < x.length; t++, i += 3) {
    const a = x[i]!, b = x[i + 1]!, c = x[i + 2]!, of = !pure[a] ? home[a]! : !pure[b] ? home[b]! : !pure[c] ? home[c]! : -1;
    if (of >= 0) at[of]!.push(t);
  }
  const lift = new Float32Array(islands), raised = (v: number, of: number, by: number): number => {
    const u = value[v]! + (home[v] === of ? by : home[v]! >= 0 ? lift[home[v]!]! : 0);
    return pure[v] === 1 ? Math.max(u, FAIR_LEAST) : pure[v] === -1 ? Math.min(u, -FAIR_LEAST) : u;
  };
  /** The share of a triangle on the side of the object. */
  const share = (va: number, vb: number, vc: number): number => {
    const a = va >= 0, b = vb >= 0, c = vc >= 0;
    if (a === b && b === c) return a ? 1 : 0;
    const [alone, u, w] = a === b ? [vc, va, vb] : b === c ? [va, vb, vc] : [vb, va, vc], part = (alone / (alone - u)) * (alone / (alone - w));
    return alone >= 0 ? part : 1 - part;
  };
  for (let of = 0; of < islands; of++) {
    const list = at[of]!, areas = list.map((t) => triangleArea(p, x, t)), wish = list.reduce((sum, t, q) => sum + (on[t] ? areas[q]! : 0), 0);
    if (!list.length || !wish) continue;
    let [low, high] = [-2, 2];
    for (let round = 0; round < 24; round++) {
      const by = (low + high) / 2;
      let area = 0;
      for (const [q, t] of list.entries()) area += areas[q]! * share(raised(x[3 * t]!, of, by), raised(x[3 * t + 1]!, of, by), raised(x[3 * t + 2]!, of, by));
      if (area < wish) low = by;
      else high = by;
    }
    lift[of] = (low + high) / 2;
  }
  for (let v = 0; v < points; v++) if (count[v]) value[v] = raised(v, -1, 0);
  // Where the line passes close by a point of the edge, the edge was smooth there already, such as along a crease: there it stays on the point.
  const far = turn.fill(-1), reach = (v: number, w: number): void => {
    const a = value[v]!, b = value[w]!;
    if (a >= 0 === b >= 0) return;
    const part = Math.abs(a) / (Math.abs(a) + Math.abs(b));
    far[v] = Math.max(far[v]!, part);
    far[w] = Math.max(far[w]!, 1 - part);
  };
  for (let i = 0; i < x.length; i += 3) {
    reach(x[i]!, x[i + 1]!);
    reach(x[i + 1]!, x[i + 2]!);
    reach(x[i + 2]!, x[i]!);
  }
  for (let v = 0; v < points; v++) if (!pure[v] && far[v]! >= 0 && far[v]! <= FAIR_NEAR) value[v] = 0;
  // What the cut is checked against afterwards, worked out before it: how much of each island the line gives to the other side.
  let all = 0;
  for (let t = 0, i = 0; i < x.length; t++, i += 3) {
    side[island[t]!] = on[t]!;
    if (!sure[t]) continue;
    const part = share(value[x[i]!]!, value[x[i + 1]!]!, value[x[i + 2]!]!);
    wrong[island[t]!]! += triangleArea(p, x, t) * (on[t] ? 1 - part : part);
  }
  for (let i = 0; i < islands; i++) if (side[i]) all += areaMm2[i]!;
  const small = new Uint8Array(points), steps = new Uint8Array(on.length);
  let some = false;
  for (let t = 0, i = 0; i < x.length; t++, i += 3) {
    const of = island[t]!;
    if (wrong[of]! <= (side[of] ? FAIR_OWN * areaMm2[of]! : FAIR_REST * all)) continue;
    small[x[i]!] = small[x[i + 1]!] = small[x[i + 2]!] = 1;
    some = true;
  }
  if (some) for (let t = 0, i = 0; i < x.length; t++, i += 3) if (small[x[i]!] || small[x[i + 1]!] || small[x[i + 2]!]) steps[t] = 1;
  return { value, steps };
}
/** A point inside the object or the rest is at least this far on its side, of 1. */
const FAIR_LEAST = 0.02;
/** So close to a point of the edge, as a share of the way to the next point, the line counts as passing through it. */
const FAIR_NEAR = 0.2;

/** How often the edge can be smoothed before that eats into the smallest thing chosen. With few, large triangles the edge is left as it was chosen. */
function smoothing(p: Float32Array, x: Uint32Array, on: Uint8Array): number {
  const { island, islands } = skinOf({ positions: p, indices: x }, on), area = new Float64Array(islands), side = new Uint8Array(islands);
  let all = 0, n = 0;
  on.forEach((yes, t) => {
    const a = triangleArea(p, x, t);
    area[island[t]!]! += a;
    side[island[t]!] = yes;
    if (yes) {
      all += a;
      n++;
    }
  });
  const least = Math.sqrt(area.reduce((m, a, i) => (side[i] && a > 0.01 * all ? Math.min(m, a) : m), Infinity)), long = Math.sqrt((2.3 * all) / n);
  const rounds = Math.floor((0.1 * least) ** 2 / (0.3 * long * long));
  return rounds < 2 ? 0 : Math.min(12, rounds);
}

/**
 * Which steps from one point of the grid to the next, along one axis, lead through skin: 0 for none. Seen from the first point in the lower two
 * bits and from the next one in the upper two: 1 for skin of the object, 2 for that of the rest.
 */
function crossed(own: TriTree, other: TriTree, axis: number, from: Vec3, step: number, n: Vec3): Uint8Array {
  const A = (axis + 1) % 3, B = (axis + 2) % 3, by = [1, n[0], n[0] * n[1]] as const, cells = by[2] * n[2], out = new Uint8Array(cells);
  const first = new Float32Array(cells).fill(2), last = new Float32Array(cells).fill(-1);
  for (const [which, { pos: p, idx: x }] of [own, other].entries()) for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!, pa = (p[a + A]! - from[A]!) / step, pb = (p[a + B]! - from[B]!) / step;
    const ua = (p[b + A]! - p[a + A]!) / step, ub = (p[b + B]! - p[a + B]!) / step, va = (p[c + A]! - p[a + A]!) / step, vb = (p[c + B]! - p[a + B]!) / step, d = ua * vb - ub * va;
    if (!d) continue;
    const i0 = Math.max(0, Math.ceil(pa + Math.min(0, ua, va))), i1 = Math.min(n[A]! - 1, Math.floor(pa + Math.max(0, ua, va)));
    const j0 = Math.max(0, Math.ceil(pb + Math.min(0, ub, vb))), j1 = Math.min(n[B]! - 1, Math.floor(pb + Math.max(0, ub, vb)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const g = ((i - pa) * vb - (j - pb) * va) / d, h = (ua * (j - pb) - ub * (i - pa)) / d;
      if (g < 0 || h < 0 || g + h > 1) continue;
      const at = (p[a + axis]! + g * (p[b + axis]! - p[a + axis]!) + h * (p[c + axis]! - p[a + axis]!) - from[axis]!) / step, k = Math.floor(at), part = at - k;
      if (k < 0 || k > n[axis]! - 2) continue;
      const cell = i * by[A]! + j * by[B]! + k * by[axis]!;
      if (part < first[cell]!) {
        first[cell] = part;
        out[cell] = (out[cell]! & 12) | (which + 1);
      }
      if (part > last[cell]!) {
        last[cell] = part;
        out[cell] = (out[cell]! & 3) | ((which + 1) << 2);
      }
    }
  }
  return out;
}

/** Which points of a grid lie inside the model: along every upright line, between going in and coming out. */
function inside({ positions: p, indices: x }: TriMesh, from: Vec3, step: number, n: Vec3): Uint8Array {
  const out = new Uint8Array(n[0] * n[1] * n[2]), lines: number[][] = Array.from({ length: n[0] * n[1] }, () => []);
  // A little aside, so that a line hardly ever runs along an edge.
  const ox = from[0] + 0.00137 * step, oy = from[1] + 0.00071 * step;
  for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
    const i0 = Math.max(0, Math.ceil((Math.min(p[a]!, p[b]!, p[c]!) - ox) / step)), i1 = Math.min(n[0] - 1, Math.floor((Math.max(p[a]!, p[b]!, p[c]!) - ox) / step));
    if (i0 > i1) continue;
    const j0 = Math.max(0, Math.ceil((Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!) - oy) / step)), j1 = Math.min(n[1] - 1, Math.floor((Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!) - oy) / step));
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, d = ux * vy - uy * vx;
    if (!d) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const wx = ox + i * step - p[a]!, wy = oy + j * step - p[a + 1]!, g = (wx * vy - wy * vx) / d, h = (ux * wy - uy * wx) / d;
      if (g >= 0 && h >= 0 && g + h <= 1) lines[j * n[0] + i]!.push(p[a + 2]! + g * (p[b + 2]! - p[a + 2]!) + h * (p[c + 2]! - p[a + 2]!));
    }
  }
  lines.forEach((l, at) => {
    l.sort((a, b) => a - b);
    for (let q = 0; q + 1 < l.length; q += 2) for (let k = Math.max(0, Math.ceil((l[q]! - from[2]) / step)); k <= (l[q + 1]! - from[2]) / step && k < n[2]; k++) out[k * n[0] * n[1] + at] = 1;
  });
  return out;
}


/**
 * "Position for me" (owner, 2026-12-29: each part with the best chance to print and the best finished surface): the best way up for one part, judged in this order.
 * First that it prints by itself: on no tip, without a thin neck under a heavy top, not too tall for its foot, with nothing that begins in the air and no wide ceiling over nothing. Then the cost, which is
 * mostly how rough the seen skin gets (`leansOut`, measured on an A1) and how much of it hangs, then what hangs at all, and the height. The support of the slicer is never counted.
 * A thin part, such as a bowl, may stand on its edge although that is tall on little: thin fins of ours beside it then hold it (packages/bambu3mf/src/fin.ts), if they do by the sums.
 */
import { finsAlone, footOut, hangingHidden, joinedFoot, liesFlat, onEdge, restFlat, sizesOf, type Risk } from '@charm-studio/bambu3mf';
import { boundsOf, farFrom, gridOf, sectionAt } from '@charm-studio/bambu3mf/hold';
import { belowDefaults, cradleDefaults, finDefaults, finHoldDefaults, holdDefaults, positionDefaults as P, restFlatDefaults, safeDefaults as S, splitterDefaults } from '@charm-studio/defaults';
import { airStarts, bandBack, ceilings, coarser, laid, layDown, waysAround, type AirStart, type WayUp } from '@charm-studio/mesh';
import { footAt, leaning, riskAs, roughOf, type Shape, type Vec3 } from './saferWay';

/**
 * How a part prints that way. `stands`: by itself. `foot`: with a brim and a joined foot. `held`: pieces of it begin in the air, or a ceiling hangs over nothing that is wide or sticks out far: those need something under them.
 * `falls`: it stands on a tip, on a thin neck, or is top-heavy, and a foot would not save it. `fins`: it would fall, but it is a thin part on its edge, and thin fins of ours beside it hold it.
 */
export type Stands = 'stands' | 'foot' | 'fins' | 'held' | 'falls';
/** How well it prints: by itself or with a foot, on a tip with a foot or on fins, with something under it, not. One that is only top-heavy and lies low and wide does with support of ours as well as one of which pieces begin in the air. */
const rank = (l: Pick<Lying, 'stands' | 'why' | 'low'>): number => (l.stands === 'falls' ? (l.low && l.why === 'top' ? 2 : 3) : l.stands === 'held' ? 2 : l.stands === 'fins' || l.why === 'tip' ? 1 : 0);
export interface Lying {
  down: Vec3;
  stands: Stands;
  /** Why it would not stand by itself. */
  why: Risk['why'] | null;
  /** The pieces that begin in the air and grow by themselves for longer than `airMm`, or join sooner and are as wide as `wideMm2`; the longest first. */
  air: readonly Pick<AirStart, 'atMm' | 'aloneMm' | 'point'>[];
  /** All of these together are only small spots beside the broad side it stands on (`spotsOf`), and this wide, mm2: it stands with them. */
  spotsMm2?: number;
  /** The largest ceiling over nothing, mm2. */
  ceilingMm2: number;
  /** How far a ceiling sticks out that is held on one side only, mm: a shelf, or a peg that lies level. */
  outMm: number;
  footMm2: number;
  /** What of it touches the plate, where that is clearly less than `footMm2`, which is how wide it is just above: under a round bottom. */
  touchMm2?: number;
  heightMm: number;
  /** No higher than it is wide. */
  low: boolean;
  /** Skin that hangs over nothing: seen in the finished figure, and hidden. */
  seenMm2: number;
  hiddenMm2: number;
  /** All but `stands` together, to compare ways that print as well. */
  costMm3: number;
  /** So much hangs that support of ours would stand below it by itself, though it prints without. */
  propped?: true;
  /** With `falls`: a joined foot made wider than usual would hold it, by the sums. */
  wideFoot?: true;
  /** With `fins`: how many hold it, the plastic they take, and how many tines leave a mark that is seen. */
  fins?: { count: number; mm3: number; seen: number };
}
/** `best` is `now` when no other way is better by enough. `cleaner`: it prints by itself like `best`, but as it lay, with support of ours, it would come out much cleaner. */
export interface Position { now: Lying; best: Lying; turned: boolean; cleaner: boolean; looked: number }

/** So many times as high as its foot is wide. */
const slimBy = ({ heightMm, footMm2 }: Pick<Risk, 'heightMm' | 'footMm2'>, times: number): boolean => heightMm > times * Math.sqrt(footMm2);
/**
 * Whether the nozzle would push a part over although it has a joined foot: what it stands on with that sheet round it holds with the grip of PLA (`gripMPa`), against a knock at the top (`knockN`), `knockTimes`
 * as hard to be sure. So 30 mm2 are enough for about 32 mm, 100 mm2 for 69 mm. On a tip no foot is enough for a slim part: so stood all three that failed.
 * `footedMm2`: what it stands on with the foot that can really be made, where that is known.
 */
const FOOT = holdDefaults.foot, widened = (mm2: number, outMm: number): number => (Math.sqrt(mm2) + 2 * outMm) ** 2;
/** The sum itself, which `footOut` solves for the width. */
const pushedOver = (heightMm: number, mm2: number): boolean => FOOT.tall.pushN * heightMm > (FOOT.tall.gripMPa * mm2 ** 1.5) / 6 + 1e-9;
export const tooTall = (l: Pick<Risk, 'heightMm' | 'footMm2'>, footedMm2 = widened(l.footMm2, FOOT.outMm)): boolean => (l.footMm2 < S.tipMm2 && slimBy(l, P.slimTimes)) || pushedOver(l.heightMm, footedMm2);
/** As wide as the joined foot of a part is made by itself (`joinedFoot`), mm. */
const madeOut = (l: Pick<Risk, 'heightMm' | 'footMm2'>): number => Math.min(FOOT.tall.mostMm, footOut(l, FOOT));
/** Of a part that is too tall for the usual foot and has nothing else against it: whether the wider one we make holds it, by the same sum. Only offered; it makes no side better than another. `footed`: as `footedMm2` measures it, asked only where nothing else speaks against it. */
export const wideFootHolds = (l: Pick<Lying, 'stands' | 'why' | 'heightMm' | 'footMm2' | 'ceilingMm2' | 'outMm'>, air: number, footed = (): number => widened(l.footMm2, madeOut(l))): boolean =>
  l.stands === 'falls' && l.why === 'top' && !air && l.ceilingMm2 <= P.hangMm2 && l.outMm <= P.outMm && !pushedOver(l.heightMm, footed());
/** What of a part touches the plate, mm2. */
const touchOf = (part: Pick<Shape, 'positions' | 'indices'>): number => { const { lo, hi } = boundsOf([part]), cell = holdDefaults.cellMm; return sectionAt([part], lo[2]! + holdDefaults.atMm, gridOf(lo, hi, cell, cell)).reduce((n, v) => n + Number(v > 0), 0) * cell ** 2; };
/** So much of the sheet may be lost to the cells it is counted in. */
const CELLS = 0.03;
/**
 * What a part stands on with its joined foot, as the sum counts it, mm2: with the usual width, and with the width that is really made. The sheet takes hold of what lies on the plate, which under a round
 * bottom is far less than a little higher up (`footMm2`), and it stays clear of what leans out just above, so both count only for the share there is room for. Under three real parts there were 139 to 226 mm2
 * where 270 to 330 were counted on (2027-01-01).
 */
function footedMm2({ positions, indices }: Pick<Shape, 'positions' | 'indices'>): { usual: number; made: number } {
  const part = { positions, indices }, foot = joinedFoot({ ...part, filament: 1 }, holdDefaults)?.part.mesh, { lo, hi } = boundsOf([part]), cell = holdDefaults.cellMm, z = lo[2]! + holdDefaults.atMm, areaOf = (cells: ArrayLike<number>): number => Array.from(cells).reduce((n, v) => n + Number(v > 0), 0) * cell ** 2;
  const standsMm2 = areaOf(sectionAt([part], z, gridOf(lo, hi, cell, cell))), outMm = standsMm2 ? madeOut({ heightMm: hi[2]! - lo[2]!, footMm2: standsMm2 }) : FOOT.outMm, g = gridOf(lo, hi, outMm + 2 * cell, cell), on = sectionAt([part], z, g), open = areaOf(farFrom((i) => !!on[i], g).map((mm) => Number(mm <= outMm)));
  if (!foot || !open) return { usual: standsMm2, made: standsMm2 };
  const room = Math.min(1, ((1 + CELLS) * areaOf(sectionAt([part, foot], z, g))) / open);
  return { usual: widened(standsMm2, FOOT.outMm) * room, made: widened(standsMm2, outMm) * room };
}
/** How large a part is `bellyMm` above its lowest point, mm2. */
const bellyOf = (part: Pick<Shape, 'positions' | 'indices'>): number => { const { lo, hi } = boundsOf([part]), cell = holdDefaults.cellMm; return sectionAt([part], lo[2]! + P.bellyMm, gridOf(lo, hi, cell, cell)).reduce((n, v) => n + Number(v > 0), 0) * cell ** 2; };
/** What `safetyOf` leaves alone, and still needs a foot: a low part on a tip, but for a button or an eye that is as wide as it is low, and any part so many times as high as its foot is wide, for which a brim alone is little. */
const slim = ({ heightMm, footMm2 }: Pick<Risk, 'heightMm' | 'footMm2'>): Risk | null => {
  const tip = footMm2 < S.tipMm2;
  return !slimBy({ heightMm, footMm2 }, tip ? P.lowTimes : P.slimTimes) ? null : { why: tip ? 'tip' : 'top', heightMm, footMm2, ...(footMm2 >= S.footedMm2 && { footHelps: true as const }) };
};
/**
 * `air`: how many pieces begin there. `footed`: asked only of a part that a foot may save (`footedMm2`). `belly`: what of it is no higher than `bellyMm`, mm2. A broad underside that is a little uneven or tilted leaves a
 * joined foot no room, but support has to stand under all of it anyway, and that carries it: then it needs support and does not fall.
 */
export function standsAs(said: Risk | null, lies: Pick<Risk, 'heightMm' | 'footMm2'>, air: number, ceilingMm2: number, outMm = 0, footed?: () => number, belly?: () => number): Stands {
  const under = air > 0 || ceilingMm2 > P.hangMm2 || outMm > P.outMm, risk = said ?? slim(lies);
  if (!risk) return under ? 'held' : 'stands';
  // On a tip, and pieces of it begin elsewhere: a foot does not reach those. So stood two of the hairs that failed.
  if (!risk.footHelps || tooTall(risk) || (risk.why === 'tip' && air > 0) || (footed && tooTall(risk, footed()))) return risk.footHelps && risk.footMm2 >= S.tipMm2 && ceilingMm2 > P.hangMm2 && belly && !pushedOver(risk.heightMm, belly()) ? 'held' : 'falls';
  return under ? 'held' : 'foot';
}
/**
 * Pieces that begin in the air and weigh little beside what the part stands on: each joins the rest within `spot.mm`, together they are no wider than a ceiling may be (`hangMm2`) and than `spot.share` of
 * the area on the plate. How wide they are together, mm2; 0 where they are more than that. They come out a little rough, which costs (`spot.mm3`), but that is no reason to stand a broad part on little.
 */
export function spotsOf(air: readonly Pick<AirStart, 'aloneMm' | 'mm2'>[], footMm2: number): number {
  const mm2 = air.reduce((s, a) => s + a.mm2, 0);
  return air.every((a) => a.aloneMm <= P.spot.mm) && mm2 <= Math.min(P.hangMm2, P.spot.share * footMm2) ? mm2 : 0;
}
/** What a way costs, with what it takes to cut a joined foot off again, or with the plastic of its fins and the marks they leave in sight. */
const finCost = (f: Lying['fins']): number => (f ? f.mm3 + f.seen * finDefaults.hold.markMm3 : 0);
const worth = (l: Pick<Lying, 'stands' | 'costMm3' | 'fins' | 'spotsMm2'>): number => l.costMm3 + P.spot.mm3 * (l.spotsMm2 ?? 0) + (l.stands === 'foot' ? P.footMm3 : l.stands === 'fins' ? finCost(l.fins) : 0);
export function better(a: Lying, b: Lying): boolean {
  const prints = rank(a) - rank(b);
  return prints ? prints < 0 : worth(a) < worth(b);
}
/** Lying like `a`, much more of what one sees comes out rough than like `b`. */
export const rougher = (a: Lying, b: Lying): boolean => a.seenMm2 > P.roughMm2 && worth(a) > P.roughTimes * worth(b);
/** Lying like `a` it needs no support of ours, like `b` it does, and it prints as well: it costs no more than what counts as next to nothing (owner: no support first). */
export const spares = (a: Lying, b: Lying): boolean => !!b.propped && !a.propped && rank(a) <= rank(b) && worth(a) <= worth(b) * (1 + P.leastShare) + P.leastMm3;
/** Whether support of ours comes below a part as it lies by itself: enough of it hangs, and it is no small part that gets none (`lidWhere` in packages/bambu3mf). */
const proppedAs = (flat: Pick<Shape, 'positions' | 'indices'>): boolean =>
  hangingHidden(flat, new Uint8Array(flat.indices.length / 3).fill(1), { hangDeg: belowDefaults.hangDeg }) >= cradleDefaults.worthMm2 && sizesOf(flat.positions)[1]! > cradleDefaults.smallMm && !liesFlat(flat, cradleDefaults.flat);
/** Whether a part is turned at all. One that needs support of ours on its best side too is not turned onto a much rougher one: then it stays, and gets it there. Nor is one that needs it now turned for a side where it is much rougher and still only stands with a foot: a printed part that hung so came out in loops, and the support keeps it clean. */
export const worthTurning = (best: Lying, was: Lying): boolean => best !== was && !(was.stands === 'held' && best.stands === 'falls') && !((rank(best) >= 2 || (was.stands === 'held' && best.stands !== 'stands')) && rougher(best, was))
  && (rank(best) < rank(was) || worth(best) <= worth(was) * (1 - P.leastShare) - P.leastMm3 || spares(best, was));

/**
 * The fins that would hold a part as it lies, if it is a thin part on its edge and they hold it by the sums (`finsFor`). Not for a column: fins are offered there once it stands, but no side is chosen for them. `layers`: those of the print; without, the usual ones.
 * `neckMm`: how high a thin neck of it is. On its edge a thin part is one all the way up; the fins hold what is above a neck only when their tines reach above it.
 */
export function finsOn(flat: { positions: Float32Array; indices: Uint32Array }, hidden: ArrayLike<number> | null, neckMm = 0, layers: FinLayers = finDefaults.hold.layers): Lying['fins'] | null {
  const hold = onEdge(flat, finHoldDefaults) ? finsAlone(flat, hidden, layers, finHoldDefaults, neckMm) : null;
  return hold && { count: hold.fins.length, mm3: hold.mm3, seen: hold.seen };
}
/** The first layer and the others, mm, as the part is printed. */
export interface FinLayers { firstMm: number; layerMm: number }
const OUT = { leastMm2: P.outMm2, mostMm2: P.hangMm2, dropMm: P.outDropMm, riseDeg: P.outRiseDeg, farMm: P.outMm, joinMm: P.outJoinMm } as const;
/**
 * Looks at one part from any side. `canFin`: thin fins of ours may hold it on its edge, made for those layers. `outOf`: how far a ceiling sticks out, asked of the part itself, for a coarser copy: its little steps seem to
 * stick out 4 mm where the part does 1 mm.
 */
function looks(shape: Shape, canFin: boolean | FinLayers, outOf: ((down: Vec3) => number) | null = null) {
  const finLayers = typeof canFin === 'object' ? canFin : finDefaults.hold.layers;
  const { positions, indices, hidden } = shape, mesh = { positions, indices }, { layWay, wayUp } = splitterDefaults, { all, more } = waysAround(mesh, { ...wayUp, ...layWay }, hidden ?? null), rough = roughOf(shape), airOf = airStarts(mesh, P.airMm, P.wideMm2, P.spot.mm), ceilingOf = ceilings(mesh, P.hangDeg, outOf ? null : OUT);
  // The way on which it is lowest: across that it is thin, if it is a thin part at all.
  const thin = all.reduce((a, w) => (w.heightMm < a.heightMm ? w : a), all[0]!), edgy = (w: Pick<WayUp, 'down' | 'heightMm'>): boolean => !!canFin && !!thin && ((lean) => lean <= finDefaults.hold.leanBy && thin.heightMm + lean * w.heightMm <= finHoldDefaults.plate * w.heightMm)(Math.abs(w.down[0] * thin.down[0] + w.down[1] * thin.down[1] + w.down[2] * thin.down[2]));
  // What was learned of fins for this part: on how many ways they did not do, and the least they cost.
  let failed = 0, leastMm3 = 0;
  /** A way that was taken to be held by fins, by what is known since: not at all after `tries` that failed, and with what such fins cost. */
  const hope = (q: Lying): Lying => {
    if (q.stands !== 'fins' || q.fins?.count) return q;
    if (failed >= finDefaults.hold.tries) { const { fins: _, ...rest } = q; return { ...rest, stands: 'falls' }; }
    return leastMm3 ? { ...q, fins: { count: 0, mm3: leastMm3, seen: 0 } } : q;
  };
  /** Without the long look: `stands` and `low` are as good as they can be, by its foot, its height and its ceiling. A thin part on its edge is taken to be held by fins, which the long look then asks. */
  const quick = (way: WayUp): Lying => {
    const down = [...way.down] as Vec3, { mm2: ceilingMm2, outMm } = ceilingOf(down), lies = { heightMm: way.heightMm, footMm2: Math.max(way.contactMm2, footAt(shape, down)) }, as = standsAs(null, lies, 0, ceilingMm2, outMm), fins = as === 'falls' && ceilingMm2 <= P.hangMm2 && outMm <= P.outMm && edgy(way);
    return { down, stands: fins ? 'fins' : as, ...(fins && { fins: { count: 0, mm3: 0, seen: 0 } }), why: slim(lies)?.why ?? null, air: [], ceilingMm2, outMm, ...lies, low: true, seenMm2: way.skinTouchedMm2, hiddenMm2: way.touchedMm2 - way.skinTouchedMm2, costMm3: way.costMm3 + layWay.visibleTimes * (rough(down) - way.skinTouchedMm2) };
  };
  /** Null: it is not better than `than`, which is known half way for many. */
  const look = (half: Lying, than: Lying | null): Lying | null => {
    const seen = outOf ? { ...half, outMm: outOf(half.down) } : half;
    if (than && outOf && !seen.fins && !better({ ...seen, stands: standsAs(null, seen, 0, seen.ceilingMm2, seen.outMm) }, than)) return null;
    // As it comes into the file: on its flat cut face, which then is no ceiling over the plate.
    const lay = layDown(positions, seen.down), [wide, deep, high] = lay.size, asLaid = laid(positions, lay), flat = { positions: restFlat({ positions: asLaid, indices }, hidden, restFlatDefaults), indices }, over = flat.positions === asLaid ? null : ceilings(flat, P.hangDeg, OUT)([0, 0, -1]), q = over ? { ...seen, ceilingMm2: over.mm2, outMm: over.outMm } : seen, risk = riskAs(flat), lies = { heightMm: q.heightMm, footMm2: risk?.footMm2 ?? q.footMm2 }, { fins: hoped, ...rest } = q, l = { ...rest, ...lies, low: high <= Math.sqrt(wide * deep), why: (risk ?? slim(lies))?.why ?? null };
    // Fins are for one that would fall only for being tall on little: nothing of it begins in the air and no ceiling hangs. Asked last, as it takes longest.
    let withFoot: ReturnType<typeof footedMm2> | null = null;
    const measured = (): ReturnType<typeof footedMm2> => (withFoot ??= footedMm2(flat)), footed = (): number => measured().usual, belly = (): number => bellyOf(flat), may = !!hoped && q.ceilingMm2 <= P.hangMm2 && q.outMm <= P.outMm, first = standsAs(risk, lies, 0, q.ceilingMm2, q.outMm, footed, belly);
    if (than && !better(may && first === 'falls' ? { ...l, stands: 'fins', fins: hoped } : { ...l, stands: first }, than)) return null;
    const starts = airOf(q.down), air = starts.map(({ atMm, aloneMm, point }) => ({ atMm, aloneMm, point })), few = first === 'stands' ? spotsOf(starts, lies.footMm2) : 0, stands = few ? 'stands' : standsAs(risk, lies, air.length, q.ceilingMm2, q.outMm, footed, belly), asked = may && stands === 'falls' && !air.length, fins = asked ? finsOn(flat, hidden ?? null, risk?.neck?.atMm, finLayers) : null;
    if (asked && !fins) failed++;
    if (fins) leastMm3 = leastMm3 ? Math.min(leastMm3, finCost(fins)) : finCost(fins);
    const touch = touchOf(flat), propped = proppedAs(flat), also = { ...(touch < P.touchShare * lies.footMm2 && { touchMm2: touch }), ...(propped && { propped: true as const }) };
    const said: Lying = fins ? { ...l, ...also, air, stands: 'fins', fins } : { ...l, ...also, air, stands, ...(few && { spotsMm2: few }), ...(wideFootHolds({ ...l, stands }, air.length, () => measured().made) && { wideFoot: true as const }) };
    return than && !better(said, than) ? null : said;
  };
  return { all: () => all.map(quick), quick: (downs: readonly Vec3[]) => more(downs).map(quick), look: (q: Lying, than: Lying | null) => look(hope(q), than), hope };
}
/** The way a broad underside lies level that is a little tilted as the part stands, such as the hem of a skirt: the middle direction of all that looks down there. Null: it has none so wide. */
function levelled({ positions: p, indices: x }: Pick<Shape, 'positions' | 'indices'>, down: Vec3): Vec3 | null {
  let way = down;
  for (const deg of P.sole.withinDeg) {
    const sum: Vec3 = [0, 0, 0], least = Math.cos((deg * Math.PI) / 180);
    let wide = 0;
    for (let t = 0; t < x.length; t += 3) {
      const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (!l || nx * way[0] + ny * way[1] + nz * way[2] < least * l) continue;
      sum[0] += nx; sum[1] += ny; sum[2] += nz; wide += l / 2;
    }
    const l = Math.hypot(...sum);
    if (!l || wide < P.sole.leastMm2) return null;
    way = [sum[0] / l, sum[1] / l, sum[2] / l];
  }
  return way;
}
const byWorth = (a: Lying, b: Lying): number => (better(a, b) ? -1 : better(b, a) ? 1 : 0);

/** `now`: which side is down now. `known`: ways to look at for sure, such as the one the app lays it by. `canFin`: the page that asks can hold a thin part on its edge with thin fins of ours, and gives them to it; only then does such a side count. With the layers they will be made for, where the page knows them. */
export function positionOf(shape: Shape, now: Vec3 = [0, 0, -1], known: readonly Vec3[] = [], canFin: boolean | FinLayers = false): Position {
  const { positions, indices, hidden } = shape, band = bandBack({ positions, indices }, splitterDefaults.flatWay), sole = levelled(shape, now), whole = looks(shape, canFin);
  // Looked for on a coarser copy when the part has very many triangles. What is found there has to hold for the part itself.
  const large = indices.length / 3 > P.coarse.from, real = ceilings({ positions, indices }, P.hangDeg, OUT), { all, quick, look, hope } = large ? looks(((c) => ({ ...c, hidden: c.hidden ?? undefined }))(coarser({ positions, indices }, P.coarse.cellMm, hidden ?? null)), canFin, (down) => real(down).outMm) : whole;
  const was = whole.look(whole.quick([now])[0]!, null)!, round = all().sort(byWorth), first = quick([...known, ...(sole ? [sole] : []), ...(band ? [band] : [])]);
  // The ways looked at are far from each other: also a little to every side of the best ones.
  const close = quick(round.slice(0, S.closer.ways).flatMap(({ down }) => S.closer.leans.flatMap((lean) => Array.from({ length: 6 }, (_, i) => leaning(down, lean, (i * Math.PI) / 3)))));
  const found: Lying[] = [];
  let best = was, looked = 1;
  for (const q of [...first, ...[...round, ...close].sort(byWorth)]) {
    if (looked > P.tries) break;
    // Not even with the best answer would it be better.
    if (!better(hope(q), best)) continue;
    looked++;
    const l = look(q, best);
    if (l) { best = l; found.unshift(l); }
  }
  if (large) {
    best = was;
    for (const l of found.slice(0, P.coarse.sure)) {
      const sure = whole.look(whole.quick([l.down])[0]!, best);
      if (sure) best = sure;
      if (sure && rank(sure) <= rank(l)) break;
    }
  }
  // No support first: where the best side gets support of ours, one that prints as well, costs about the same and needs none.
  if (best.propped && rank(best) < 2) {
    const free = [...first, ...round, ...close].map(hope).filter((q) => q.stands !== 'fins' && rank(q) <= rank(best) && worth(q) <= worth(best) * (1 + P.leastShare) + P.leastMm3).sort(byWorth);
    for (const q of free.slice(0, S.turnTries)) {
      const sure = whole.look(whole.quick([q.down])[0]!, null)!;
      if (spares(sure, best)) { best = sure; break; }
    }
  }
  // The best by the sums may be a side nobody would turn it to; then it may still be laid level on its broad underside.
  if (sole && !worthTurning(best, was)) best = whole.look(whole.quick([sole])[0]!, was) ?? best;
  const turned = worthTurning(best, was);
  return { now: was, best: turned ? best : was, turned, cleaner: turned && rank(best) < 2 && rougher(best, was), looked };
}

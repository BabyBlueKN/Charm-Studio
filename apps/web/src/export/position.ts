/**
 * "Position for me" (owner, 2026-12-29: each part with the best chance to print and the best finished surface): the best way up for one part, judged in this order.
 * First that it prints by itself: on no tip, without a thin neck under a heavy top, not too tall for its foot, with nothing that begins in the air and no wide ceiling over nothing. Then that no seen
 * skin hangs. Then how rough the seen skin gets (`leansOut`, measured on an A1), that little hangs at all, and that it is low. The support of the slicer is never counted.
 */
import type { Risk } from '@charm-studio/bambu3mf';
import { holdDefaults, positionDefaults as P, safeDefaults as S, splitterDefaults, standDefaults } from '@charm-studio/defaults';
import { airStarts, bandBack, hangsOver, laid, layDown, waysAround, type AirStart, type WayUp } from '@charm-studio/mesh';
import { footAt, leaning, riskAs, roughOf, type Shape, type Vec3 } from './saferWay';

/**
 * How a part prints that way. `stands`: by itself. `foot`: with a brim and a joined foot. `held`: pieces of it begin in the air, or a wide ceiling hangs over nothing: those need something under them.
 * `falls`: it stands on a tip, on a thin neck, or is top-heavy, and a foot would not save it.
 */
export type Stands = 'stands' | 'foot' | 'held' | 'falls';
const ORDER: readonly Stands[] = ['stands', 'foot', 'held', 'falls'];
export interface Lying {
  down: Vec3;
  stands: Stands;
  /** Why it would not stand by itself. */
  why: Risk['why'] | null;
  /** The pieces that begin in the air and grow by themselves for longer than `airMm`, the longest first. */
  air: readonly Pick<AirStart, 'atMm' | 'aloneMm' | 'point'>[];
  /** The largest ceiling over nothing, mm2. */
  ceilingMm2: number;
  footMm2: number;
  heightMm: number;
  /** Skin that hangs over nothing: seen in the finished figure, and hidden. */
  seenMm2: number;
  hiddenMm2: number;
  /** Everything but the first three together, to compare ways that print as well. */
  costMm3: number;
}
/** `best` is `now` when no other way is better by enough. */
export interface Position { now: Lying; best: Lying; turned: boolean; looked: number }

/**
 * Whether the nozzle would push a part over although it has a joined foot: what it stands on with that sheet round it holds with the grip of PLA (`gripMPa`), against a knock at the top (`knockN`).
 * So 30 mm2 are enough for about 48 mm, and no foot of that size for a part 90 mm high.
 */
export const tooTall = ({ heightMm, footMm2 }: Pick<Risk, 'heightMm' | 'footMm2'>): boolean => standDefaults.sizes.knockN * heightMm > (standDefaults.filaments.PLA.gripMPa * (Math.sqrt(footMm2) + 2 * holdDefaults.foot.outMm) ** 3) / 6;
/** What `safetyOf` leaves alone, and still needs a foot: a low part on a tip, but for a button or an eye that is as wide as it is low, and any part so many times as high as its foot is wide, for which a brim alone is little. */
const slim = ({ heightMm, footMm2 }: Pick<Risk, 'heightMm' | 'footMm2'>): Risk | null => {
  const tip = footMm2 < S.tipMm2;
  return heightMm <= (tip ? P.lowTimes : P.slimTimes) * Math.sqrt(footMm2) ? null : { why: tip ? 'tip' : 'top', heightMm, footMm2, ...(footMm2 >= S.footedMm2 && { footHelps: true as const }) };
};
/** `air`: how many pieces begin there. */
export function standsAs(said: Risk | null, lies: Pick<Risk, 'heightMm' | 'footMm2'>, air: number, ceilingMm2: number): Stands {
  const under = air > 0 || ceilingMm2 > P.hangMm2, risk = said ?? slim(lies);
  if (!risk) return under ? 'held' : 'stands';
  // On a tip, and pieces of it begin elsewhere: a foot does not reach those. So stood two of the hairs that failed.
  if (!risk.footHelps || tooTall(risk) || (risk.why === 'tip' && air > 0)) return 'falls';
  return under ? 'held' : 'foot';
}
const hangs = (l: Pick<Lying, 'seenMm2'>): boolean => l.seenMm2 > P.cleanMm2;
export function better(a: Lying, b: Lying): boolean {
  const stands = ORDER.indexOf(a.stands) - ORDER.indexOf(b.stands), clean = Number(hangs(a)) - Number(hangs(b));
  return stands ? stands < 0 : clean ? clean < 0 : a.costMm3 < b.costMm3;
}

/** `now`: which side is down now. `known`: ways to look at for sure, such as the one the app lays it by. */
export function positionOf(shape: Shape, now: Vec3 = [0, 0, -1], known: readonly Vec3[] = []): Position {
  const { positions, indices, hidden } = shape, mesh = { positions, indices }, { layWay, flatWay, wayUp } = splitterDefaults, { all, more } = waysAround(mesh, { ...wayUp, ...layWay }, hidden ?? null), rough = roughOf(shape), airOf = airStarts(mesh, P.airMm), ceilingOf = hangsOver(mesh, P.hangDeg), band = bandBack(mesh, flatWay);
  interface Quick { way: WayUp; down: Vec3; ceiling: number; seenMm2: number; cost: number; tip: boolean }
  const quick = (ways: readonly WayUp[]): Quick[] => ways.map((way) => { const down = [...way.down] as Vec3; return { way, down, ceiling: ceilingOf(down), seenMm2: way.skinTouchedMm2, cost: way.costMm3 + layWay.visibleTimes * (rough(down) - way.skinTouchedMm2), tip: footAt(shape, down) < S.tipMm2 }; });
  // What a quick look tells of the same order.
  const first = (a: Quick, b: Quick): number => Number(a.tip) - Number(b.tip) || Number(a.ceiling > P.hangMm2) - Number(b.ceiling > P.hangMm2) || Number(hangs(a)) - Number(hangs(b)) || a.cost - b.cost;
  /** A real look takes long: a second for a large part. */
  const look = ({ way, down, ceiling, cost }: Quick): Lying => {
    const risk = riskAs({ positions: laid(positions, layDown(positions, down)), indices }), air = airOf(down).map(({ atMm, aloneMm, point }) => ({ atMm, aloneMm, point }));
    const lies = { heightMm: way.heightMm, footMm2: risk?.footMm2 ?? Math.max(way.contactMm2, footAt(shape, down)) };
    return { down, stands: standsAs(risk, lies, air.length, ceiling), why: (risk ?? slim(lies))?.why ?? null, air, ceilingMm2: ceiling, ...lies, seenMm2: way.skinTouchedMm2, hiddenMm2: way.touchedMm2 - way.skinTouchedMm2, costMm3: cost };
  };
  const [lies, ...others] = quick(more([now, ...known, ...(band ? [band] : [])])), was = look(lies!), round = quick(all).sort(first);
  // The ways looked at are far from each other: also a little to every side of the best ones.
  const close = quick(more(round.slice(0, S.closer.ways).flatMap(({ down }) => S.closer.leans.flatMap((lean) => Array.from({ length: 6 }, (_, i) => leaning(down, lean, (i * Math.PI) / 3))))));
  let best = was, looked = 1;
  const list = [...others, ...[...round, ...close].sort(first)];
  for (let i = 0; i < list.length && looked <= P.tries; i++) {
    const q = list[i]!, most = q.ceiling > P.hangMm2 ? 'held' : 'stands';
    // Not even with the best answer would it be better.
    if (!better({ ...best, stands: most, seenMm2: q.seenMm2, costMm3: q.cost }, best)) continue;
    const l = look(q);
    looked++;
    if (better(l, best)) best = l;
  }
  const turned = best !== was && (best.stands !== was.stands || (hangs(was) && !hangs(best)) || best.costMm3 <= was.costMm3 * (1 - P.leastShare) - P.leastMm3);
  return { now: was, best: turned ? best : was, turned, looked };
}

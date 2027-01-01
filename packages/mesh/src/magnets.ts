/**
 * Pockets for round magnets in parts that were cut apart, so that two parts hold and come apart again (CX-47). Found from the finished
 * parts alone, as pegs are (`pegParts`). A pocket is made for the magnet that was chosen, never a smaller one: where it does not fit, the
 * joint says why and names the largest common size that does.
 */
import type { Manifold } from 'manifold-3d';
import { checkMesh } from './check';
import { concat, prepare, read, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { keptBlocks, madeIsSkin, PEG_LAYOUT, pegParts, type Peg, type PegJoint, type PegOptions, type PegOverride, type PegSizes } from './pegs';
import { nextDrill } from './roundPin';
import { volume } from './topology';
import { apartOf, boxOf, faceOf, furthest, roundOf, seenBefore, sideOf, SKIN_MM, type Joint, type Place, type Upto } from './jointFace';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';

/** How pockets are laid out, by number, kept with a model so that its pockets are made again the same. 1 (2026-12-22): the first. */
export const MAGNET_LAYOUT = 1;
export interface Magnet { diameterMm: number; thickMm: number }
export interface MagnetSizes {
  common: readonly Magnet[];
  customMm: { diameter: readonly [number, number]; thick: readonly [number, number] };
  /** Room round the magnet on each side, and depth for the glue under it. */
  roomMm: number;
  glueMm: number;
  /** The magnet sits this much below the cut face. */
  belowMm: number;
  /** Material that stays round and behind a pocket. */
  wallMm: number;
  /** How much the face may rise and fall over the mouth of a pocket. */
  flatMm: number;
  /** Cut faces this near each other meet. */
  nearMm: number;
  peg: { widthsMm: readonly number[]; depthMm: number };
}
/**
 * What is asked for one joint. `hold`: 'two' magnets; one and a 'peg', or a round 'pin' in holes of a drill size; 'one' alone, which lets the parts turn; or the first of these that
 * fits (missing). All but 'one' go on to the next as well where they do not fit, and the joint says so.
 */
export interface MagnetAsk { sharedPairs?: readonly MagnetPair[]; shared?: readonly Peg[]; magnet: Magnet; hold?: 'two' | 'peg' | 'pin' | 'one' }
/** A pocket in one part. */
export interface Pocket {
  part: number;
  /** The middle of its mouth, on the lowest place of the cut face there. */
  at: Vec3;
  /** Into the part. */
  way: Vec3;
  diameterMm: number;
  depthMm: number;
  /** The middle of the magnet in it. */
  magnetAt: Vec3;
  /** All magnets are marked on the same pole first (`MAGNET_MARKING`). Whether that mark is seen when this one is in its pocket, or faces the glue. */
  mark: 'seen' | 'hidden';
}
/** Two magnets that pull on each other. `gapMm`: how far apart they are when the parts are together. */
export interface MagnetPair { magnet: Magnet; pockets: [Pocket, Pocket]; gapMm: number }
/**
 * Why no magnet: the parts do not meet in a cut face, or not in a flat one; the face is too small; the wall beside or behind the pocket
 * would be too thin; or the hole, seat or wall of another cut is in the way.
 */
export type NoMagnet = 'apart' | 'not-flat' | 'small-face' | 'thin-beside' | 'thin-behind' | 'cut-near';
export interface MagnetJoint {
  parts: [number, number];
  centre: Vec3;
  magnet: Magnet;
  pairs: MagnetPair[];
  moved?: true;
  /** What keeps the parts from turning on each other: nothing with a single magnet. */
  hold: 'two' | 'peg' | 'pin' | 'one' | null;
  why: NoMagnet | null;
  /** In plain words: why there is none, or what to know about what there is. Empty when all is as asked. */
  text: string;
  /** Where the magnet does not fit: the largest common one of which one fits. Where two do not: the largest of which two do. */
  largest?: Magnet;
  /** The peg to be made beside a single magnet, for `pegParts`. */
  peg?: PegOverride;
}
export const magnetName = ({ diameterMm, thickMm }: Magnet): string => `${+diameterMm.toFixed(2)} × ${+thickMm.toFixed(2)} mm`;

/** How often another place is tried when the exact check refuses one. */
const TRIES = 6;
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, d: Vec3, f: number): Vec3 => [a[0] + f * d[0], a[1] + f * d[1], a[2] + f * d[2]];

const pocketOf = (m: Magnet, s: Pick<MagnetSizes, 'roomMm' | 'belowMm' | 'glueMm'>): { radius: number; depth: number } => ({ radius: m.diameterMm / 2 + s.roomMm, depth: s.belowMm + m.thickMm + s.glueMm });
/** The hole for a magnet as it is made, mm: to be told, from the same numbers. */
export const pocketSize = (m: Magnet, s: Pick<MagnetSizes, 'roomMm' | 'belowMm' | 'glueMm'>): { acrossMm: number; deepMm: number } => { const { radius, depth } = pocketOf(m, s); return { acrossMm: 2 * radius, deepMm: depth }; };
const volumeOf = (m: Magnet): number => m.diameterMm ** 2 * m.thickMm;
/** The two parts of a joint in an order of their own, so that all comes out the same in whatever order they are given. */
function inOrder(parts: readonly Local[], a: number, b: number): [number, number] {
  const va = Math.abs(volume(parts[a]!)), vb = Math.abs(volume(parts[b]!));
  if (Math.abs(va - vb) > 1e-6 * Math.max(va, vb)) return va < vb ? [a, b] : [b, a];
  const ca = boxOf(parts[a]!), cb = boxOf(parts[b]!), k = ca.findIndex((v, i) => Math.abs(v - cb[i]!) > 1e-4);
  return k < 0 || ca[k]! < cb[k]! ? [a, b] : [b, a];
}
/** The joint between two parts, or null where they do not meet in a cut face. `most`: the largest magnet to be tried in it. */
function jointOf(parts: readonly Local[], pair: [number, number], trees: (i: number) => TriTree, taken: readonly TriMesh[][], sizes: MagnetSizes, most: readonly Magnet[], pegs: PegSizes | null): Joint | null {
  const all = [...sizes.common, ...most], peg = pegs ? { across: pegAcross(Math.max(...sizes.peg.widthsMm), pegs) + pegs.wallMm, deep: sizes.peg.depthMm + pegs.endGapMm + pegs.wallMm } : { across: 0, deep: 0 };
  const reach = { across: Math.max(peg.across, ...all.map((m) => pocketOf(m, sizes).radius + sizes.wallMm)) + 2, deep: Math.max(peg.deep, ...all.map((m) => pocketOf(m, sizes).depth + sizes.wallMm)) + 1 };
  return faceOf(parts, pair, trees, taken, sizes, reach);
}
/** From the middle of a square peg to the corners of the mouth of its hole. */
const pegAcross = (widthMm: number, { gapMm, mouthMm, edge }: PegSizes): number => { const half = widthMm / 2 + gapMm + mouthMm; return Math.hypot(half, half - edge * widthMm - (half - widthMm / 2) * 0.586); };
const cutTree = (part: Local): TriTree => {
  const cut: number[] = [];
  part.source.forEach((s, t) => { if (s === -1) cut.push(part.indices[3 * t]!, part.indices[3 * t + 1]!, part.indices[3 * t + 2]!); });
  return new TriTree(part.positions, Uint32Array.from(cut));
};
const lazily = <T>(make: (i: number) => T): ((i: number) => T) => { const had = new Map<number, T>(); return (i) => { if (!had.has(i)) had.set(i, make(i)); return had.get(i)!; }; };

function placesFor(joint: Joint, m: Magnet, sizes: MagnetSizes): { fit: Place[]; two: [Place, Place] | null } {
  const { radius, depth } = pocketOf(m, sizes), fit = joint.fitting(radius, depth, sizes.wallMm), far = furthest(fit);
  return { fit, two: far && apartOf(...far) >= 2 * radius + sizes.wallMm ? far : null };
}
/** For the list a magnet is chosen from: how many of each common size (0, 1 or 2) fit between two parts. By measuring; `magnetParts` has the last word. */
export function magnetChoices(parts: readonly Local[], a: number, b: number, sizes: MagnetSizes): { magnet: Magnet; fit: 0 | 1 | 2 }[] {
  const joint = jointOf(parts, inOrder(parts, a, b), lazily((i) => cutTree(parts[i]!)), parts.map(() => []), sizes, [], null);
  return sizes.common.map((magnet) => {
    const p = joint?.flatEnough ? placesFor(joint, magnet, sizes) : null;
    return { magnet, fit: p?.two ? 2 : p?.fit.length ? 1 : 0 };
  });
}

const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }; };

/**
 * Makes the pockets, joint by joint in the order of the parts. Every pocket is checked against the exact parts and the pockets made
 * before. `asks`: the joints that get magnets, the lower part number first. `pegs`: the sizes of the pegs, where one may stand beside a single magnet; the peg itself
 * is made by `pegParts` afterwards (see `connectParts`). `beside`: the connectors of locked parts, whose holes keep their wall too. `layout`: the peg layout, which says what counts as the face of a cut (`madeIsSkin`).
 */
export function magnetParts(engine: Engine, asGiven: readonly Local[], sizes: MagnetSizes, asks: (a: number, b: number) => MagnetAsk | undefined, pegs: PegSizes | null = null, layout?: number, kept: readonly MagnetJoint[] = [], closed: readonly number[] = [], beside: readonly PegJoint[] = [], layoutFor?: (a: number, b: number) => number): { parts: Local[]; joints: MagnetJoint[] } {
  const parts = madeIsSkin(layout) ? asGiven : seenBefore(asGiven);
  return withSolids((own) => {
    const bodies = lazily((i) => prepare(engine, parts[i]!, own)), trees = lazily((i) => cutTree(parts[i]!));
    const pockets = parts.map((): Manifold[] => []), blocks = parts.map((): Manifold[] => []), taken = parts.map((): TriMesh[] => []), joints: MagnetJoint[] = [];
    const common = (a: Manifold, b: Manifold): number => { const m = a.intersect(b), v = m.volume(); m.delete(); return v; };
    // The pockets of locked parts first, just as they were made (`keptJoints.ts`).
    for (const m of kept) {
      if (m.parts.some((i) => i < 0)) continue;
      for (const { part, at, way, diameterMm, depthMm } of m.pairs.flatMap((p) => p.pockets)) if (part >= 0) {
        const solid = own(roundOf(engine, at, way, sideOf(way), diameterMm / 2, -sizes.flatMm - 0.5, depthMm));
        pockets[part]!.push(solid);
        taken[part]!.push(meshOf(solid));
      }
      joints.push(m);
    }
    // A split laid out before (layout 13 and older) is made again just as it was.
    if (pegs && (layout ?? PEG_LAYOUT) >= BESIDE_FROM) for (const { into, solid } of keptBlocks(engine, own, beside, pegs)) if (into >= 0) {
      blocks[into]!.push(solid);
      taken[into]!.push(meshOf(solid));
    }
    for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
      const ask = closed.includes(a) || closed.includes(b) ? undefined : asks(a, b);
      if (!ask) continue;
      const { magnet } = ask, pair = inOrder(parts, a, b), { customMm: { diameter, thick }, wallMm } = sizes;
      if (!(magnet.diameterMm >= diameter[0] && magnet.diameterMm <= diameter[1] && magnet.thickMm >= thick[0] && magnet.thickMm <= thick[1])) throw new MeshError('bad-pick', `A magnet has to be ${diameter[0]} to ${diameter[1]} mm across and ${thick[0]} to ${thick[1]} mm thick.`);
      const joint = jointOf(parts, pair, trees, taken, sizes, [magnet], pegs), name = magnetName(magnet);
      const none = (why: NoMagnet, text: string, largest?: Magnet): void => { joints.push({ parts: pair, centre: joint?.centre ?? [0, 0, 0], magnet, pairs: [], hold: null, why, text, ...(largest && { largest }) }); };
      if (!joint) { none('apart', 'These two parts do not meet in a cut face, so there is no place for a magnet.'); continue; }
      if (!joint.flatEnough) { none('not-flat', 'These two parts do not meet in a flat face. A magnet needs one.'); continue; }

      if (ask.sharedPairs) {
        const fullWall = (layoutFor?.(a, b) ?? layout ?? PEG_LAYOUT) >= 17;
        const pairs: MagnetPair[] = [];
        const retry: MagnetPair[] = [];
        const fits = (mapped: MagnetPair['pockets'], wall: number, start: number): boolean =>
          mapped.every(({ at, way, part, diameterMm, depthMm }) => {
            const room = own(roundOf(engine, at, way, sideOf(way), diameterMm / 2 + wall, start, depthMm + wall));
            return bodies(part).bodies.reduce((s, q) => s + common(q.solid(), room), 0) >= (fullWall || !wall ? room.volume() - 0.003 : room.volume() * (1 - 1e-4))
              && ![...pockets[part]!, ...blocks[part]!].some((q) => common(q, room) > 1e-6);
          });
        const put = (saved: MagnetPair, mapped: MagnetPair['pockets']): void => {
          for (const { at, way, part, diameterMm, depthMm } of mapped) {
            const solid = own(roundOf(engine, at, way, sideOf(way), diameterMm / 2, -sizes.flatMm - 0.5, depthMm));
            pockets[part]!.push(solid);
            taken[part]!.push(meshOf(solid));
          }
          pairs.push({ ...saved, pockets: mapped });
        };
        for (const saved of ask.sharedPairs) {
          // Part numbers change, but each pocket still points into its own half.
          const mapped = saved.pockets.map((p): Pocket => ({ ...p, part: pair[dot(p.way, joint.way) > 0 ? 1 : 0] })) as MagnetPair['pockets'];
          if (fits(mapped, wallMm, sizes.flatMm + SKIN_MM) && fits(mapped, 0, 0)) put(saved, mapped);
          // Only this child owns the original opening. Never duplicate a pair
          // across a cut or rescue a pocket that was split down the middle.
          else if (fullWall && ask.sharedPairs.length === 2 && fits(mapped, 0, 0)) retry.push({ ...saved, pockets: mapped });
        }
        let moved = false;
        for (const saved of retry) {
          const toward = along(joint.centre, saved.pockets[0].at, -1);
          const across = along(toward, joint.way, -dot(toward, joint.way));
          const distance = Math.hypot(...across);
          for (let n = 1; n <= TRIES && distance > 0; n++) {
            const step = Math.min(1, wallMm * n / TRIES / distance);
            const shifted = saved.pockets.map((p) => ({
              ...p, at: along(p.at, across, step), magnetAt: along(p.magnetAt, across, step),
            })) as MagnetPair['pockets'];
            if (fits(shifted, wallMm, 0)) {
              put(saved, shifted);
              moved = true;
              break;
            }
            if (step === 1) break;
          }
        }
        if (!pairs.length) none('cut-near', 'No original magnet pocket fits on this part.');
        else joints.push({ parts: pair, centre: joint.centre, magnet, pairs, hold: pairs.length === 2 ? 'two' : 'one', why: null, ...(moved && { moved: true }), text: moved ? 'The magnets moved inward to keep the wall intact.' : '' });
        continue;
      }
      /** The exact check: all of the wall is there, in both parts, and no other pocket is in it. */
      const whole = (m: Magnet, p: Place): boolean => {
        const { radius, depth } = pocketOf(m, sizes);
        return pair.every((i, k) => {
          const way = k ? joint.way : along([0, 0, 0], joint.way, -1), at = joint.point(p, k ? p.level[1] : -p.level[0]), r = roundOf(engine, at, way, joint.side, radius + wallMm, Math.min(p.dip[k]!, sizes.flatMm) + SKIN_MM, depth + wallMm);
          const full = r.volume(), inside = bodies(i).bodies.reduce((s, q) => s + common(q.solid(), r), 0), hit = [...pockets[i]!, ...blocks[i]!].some((q) => common(q, r) > 1e-6);
          r.delete();
          return inside >= full * (1 - 1e-4) && !hit;
        });
      };
      /** The first of these places that passes, trying a few. */
      const first = (m: Magnet, list: Place[]): Place | null => {
        let left = list;
        for (let n = 0; n < TRIES && left.length; n++) {
          const p = left[0]!;
          if (whole(m, p)) return p;
          left = left.filter((q) => apartOf(p, q) > 0.25 * m.diameterMm);
        }
        return null;
      };
      const middle = (list: readonly Place[]): Place[] => [...list].sort((p, q) => joint.fromMiddle(p) - joint.fromMiddle(q));
      const two = (m: Magnet, fit: Place[]): [Place, Place] | null => {
        const least = 2 * pocketOf(m, sizes).radius + wallMm;
        let left = fit;
        for (let n = 0; n < TRIES; n++) {
          const far = furthest(left);
          if (!far || apartOf(...far) < least) return null;
          const bad = far.find((p) => !whole(m, p));
          if (!bad) return far;
          left = left.filter((q) => apartOf(bad, q) > 0.25 * m.diameterMm);
        }
        return null;
      };
      const largest = (count: 1 | 2): Magnet | undefined => [...sizes.common].sort((p, q) => volumeOf(q) - volumeOf(p)).find((m) => {
        const { fit } = placesFor(joint, m, sizes);
        return count === 1 ? first(m, middle(fit)) : two(m, fit);
      });

      const { radius, depth } = pocketOf(magnet, sizes), { fit } = placesFor(joint, magnet, sizes), order = ask.hold === 'one' ? ['one'] : ask.hold === 'peg' ? ['peg', 'one'] : ask.hold === 'pin' ? ['pin', 'peg', 'one'] : ['two', 'peg', 'one'];
      let spots: Place[] = [], hold: MagnetJoint['hold'] = null, peg: PegOverride | undefined;
      for (const way of order) {
        if (way === 'two') spots = two(magnet, fit) ?? [];
        else if (way === 'one') { const p = first(magnet, middle(fit)); spots = p ? [p] : []; }
        else if (pegs) for (const { widthMm, wide, deepMm, wall, over, nextMm } of [...((layout ?? PEG_LAYOUT) >= APART_FROM ? [pegs.betweenMm ?? 0] : []), 0].flatMap((nextMm) => besides(way as 'peg' | 'pin', pegs, sizes).map((c) => ({ ...c, nextMm })))) {
          // The magnet as near the middle as a peg still fits beside it: with the room that connectors keep between them, else with a wall.
          const room = joint.fitting(wide, deepMm, wall), beside = radius + wide + Math.max(wall, wallMm, nextMm);
          const p = room.length ? first(magnet, middle(fit).filter((m) => room.some((q) => apartOf(m, q) >= beside))) : null;
          if (!p) continue;
          spots = [p];
          peg = { ...over, widthMm };
          break;
        }
        if (spots.length) { hold = way as 'two' | 'peg' | 'pin' | 'one'; break; }
      }
      if (!hold) {
        const best = largest(1), tip = best ? ` The largest common size that fits is ${magnetName(best)}.` : ' None of the common sizes fits.';
        const can = (upto: Upto, skinOnly = false): boolean => joint.fitting(radius, depth, wallMm, upto, skinOnly).length > 0, wall = `${wallMm} mm of wall`;
        const [why, text]: [NoMagnet, string] = !joint.levelSomewhere(radius) ? ['not-flat', `The face where these parts meet is not flat enough for a magnet of ${name}.`]
          : can('behind', true) ? ['cut-near', `A hole, a seat or another cut is in the way of a magnet of ${name} here.`]
          : !can('mouth') ? ['small-face', `The face where these parts meet is too small for a magnet of ${name}: with ${wall} round it, it needs ${+(2 * (radius + wallMm)).toFixed(1)} mm of flat face each way.`]
          : !can('beside') ? ['thin-beside', `The part is too narrow behind this face for a magnet of ${name}: less than ${wall} would be left beside its pocket.`]
          : ['thin-behind', `The part is too thin for a magnet of ${name}: its pocket is ${+depth.toFixed(2)} mm deep, and less than ${wall} would be left behind it.`];
        none(why, text + tip, best);
        continue;
      }
      // Before the pockets are made, which would be in its own way.
      const better = hold !== 'two' && (ask.hold ?? 'two') === 'two' ? largest(2) : undefined;
      const pairs = spots.map((p, n): MagnetPair => {
        const made = pair.map((part, k): Pocket => {
          const way = k ? joint.way : along([0, 0, 0], joint.way, -1), at = joint.point(p, k ? p.level[1] : -p.level[0]);
          const solid = own(roundOf(engine, at, way, joint.side, radius, -sizes.flatMm - 0.5, depth));
          pockets[part]!.push(solid);
          taken[part]!.push(meshOf(solid));
          // The second pair the other way round: turned by half, the parts push each other off and do not go together wrongly.
          return { part, at, way, diameterMm: 2 * radius, depthMm: depth, magnetAt: along(at, way, sizes.belowMm + magnet.thickMm / 2), mark: k === n % 2 ? 'seen' : 'hidden' };
        }) as [Pocket, Pocket];
        return { magnet, pockets: made, gapMm: dot(along(made[1].at, made[0].at, -1), joint.way) + 2 * sizes.belowMm };
      });
      joints.push({ parts: pair, centre: joint.centre, magnet, pairs, hold, why: null, text: textOf(hold, ask, better), ...(better && { largest: better }), ...(peg && (hold === 'peg' || hold === 'pin') && { peg }) });
    }
    const out = asGiven.map((p, i): Local => {
      if (!pockets[i]!.length) return p;
      const { bodies: list, originalId } = bodies(i), tool = own(engine.Manifold.union(pockets[i]!)), t = tool.boundingBox();
      const made = concat(list.map((b) => {
        const q = boxOf(b.part);
        return [0, 1, 2].every((k) => q[k]! <= t.max[k]! && t.min[k]! <= q[k + 3]!) ? read(own(b.solid().subtract(tool)), originalId) : b.part;
      }));
      const mesh = { ...made, source: made.source.map((s) => (s < 0 ? -1 : p.source[s]!)) };
      if (!checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'The pockets for the magnets did not pass their checks. The parts are unchanged.');
      return mesh;
    });
    return { parts: out, joints };
  });
}

/** What may stand beside a single magnet, the widest first: how far it reaches from its middle, how deep, the wall round it, and what `pegParts` is asked for. */
function besides(kind: 'peg' | 'pin', pegs: PegSizes, sizes: MagnetSizes): { widthMm: number; wide: number; deepMm: number; wall: number; over: PegOverride }[] {
  const L = pegs.loose, R = L?.round;
  if (kind === 'peg') return sizes.peg.widthsMm.map((widthMm) => ({ widthMm, wide: pegAcross(widthMm, pegs), deepMm: sizes.peg.depthMm + pegs.endGapMm, wall: pegs.wallMm, over: { mode: 'on', depthMm: sizes.peg.depthMm } }));
  return !L || !R ? [] : R.ownMm.map((widthMm) => ({ widthMm, wide: nextDrill(widthMm, R) / 2, deepMm: sizes.peg.depthMm + R.endMm, wall: L.wallMm, over: { mode: 'dowel', count: 1, depthMm: sizes.peg.depthMm } }));
}
/** The peg layout from which pockets keep their wall from the connectors of locked parts. */
const BESIDE_FROM = 14;
/** The peg layout from which a magnet and the peg beside it keep `betweenMm` between them where there is room. */
const APART_FROM = 16;
const TURNS = 'A single magnet lets the parts turn on each other.';
function textOf(hold: 'two' | 'peg' | 'pin' | 'one', ask: MagnetAsk, better?: Magnet): string {
  if (hold === 'two') return '';
  const fewer = ask.hold === 'two' || !ask.hold ? 'There is room for one magnet of this size, not for two. ' : '', tip = better ? ` Two of ${magnetName(better)} would fit.` : '';
  return hold === 'peg' || hold === 'pin' ? `${fewer}A ${hold === 'pin' ? 'round pin' : 'peg'} beside it keeps the parts from turning.${tip}` : `${fewer}${TURNS}${tip}`;
}

/**
 * Magnets where they are asked for, and pegs in all other joints. The pockets are made first: a magnet has the size it has, and pegs
 * find their place round them. A joint whose magnet does not fit gets what it would have had without. `pegs` null: no pegs at all.
 */
export function connectParts(engine: Engine, parts: readonly Local[], pegs: PegSizes | null, magnets: MagnetSizes, asks: (a: number, b: number) => MagnetAsk | undefined, seated: readonly number[] = [], options: PegOptions = {}, kept: readonly MagnetJoint[] = []): { parts: Local[]; joints: PegJoint[]; magnets: MagnetJoint[] } {
  const made = magnetParts(engine, parts, magnets, asks, pegs, options.older?.layout ?? options.layout, kept, options.closed, options.kept, (a, b) => (options.older?.is(a, b) ? options.older.layout : options.layout) ?? PEG_LAYOUT);
  if (!pegs) return { parts: made.parts, joints: [], magnets: made.joints };
  const of = <J extends { parts: [number, number] }>(list: readonly J[], a: number, b: number): J | undefined => list.find(({ parts: [x, y] }) => (x === a && y === b) || (x === b && y === a));
  const over = (a: number, b: number): PegOverride | undefined => {
    const j = of(made.joints, a, b);
    const inherited = asks(a, b);
    if (inherited?.sharedPairs) return inherited.shared?.length ? { mode: 'on', shared: inherited.shared } : { mode: 'off' };
    return j?.pairs.length ? j.peg ?? { mode: 'off' } : options.joints?.(a, b);
  };
  const done = pegParts(engine, made.parts, pegs, seated, { ...options, joints: over, pockets: made.joints.flatMap((j) => j.pairs.flatMap((p) => p.pockets)), held: [...(options.held ?? []), ...made.joints.filter((j) => j.pairs.length).map((j) => j.parts)] });
  return {
    ...done,
    // The peg has its own checks: one that would lock the parts, or finds no room after all, is not made.
    magnets: made.joints.map(({ peg, ...j }) => (!peg || of(done.joints, ...j.parts)?.pegs.length ? { ...j, ...(peg && { peg }) } : { ...j, hold: 'one', text: `${TURNS} A ${j.hold === 'pin' ? 'round pin' : 'peg'} beside it could not be made here.` })),
  };
}

/** The magnets of a joint as solids, where they sit in the parts. */
export function magnetMeshes(engine: Engine, { pairs }: MagnetJoint): TriMesh[] {
  return withSolids((own) => pairs.flatMap(({ magnet: { diameterMm, thickMm }, pockets }) => pockets.map(({ magnetAt, way }) => meshOf(own(roundOf(engine, magnetAt, way, sideOf(way), diameterMm / 2, -thickMm / 2, thickMm / 2))))));
}

/** A pen mark on each magnet that has it on the side that is seen in its pocket, in the order of `magnetMeshes`; null for the others. `share`: how wide it is, of the magnet. */
export function magnetMarks(engine: Engine, { pairs }: MagnetJoint, share: number): (TriMesh | null)[] {
  return withSolids((own) => pairs.flatMap(({ magnet: { diameterMm, thickMm }, pockets }) => pockets.map(({ magnetAt, way, mark }) => (mark === 'seen' ? meshOf(own(roundOf(engine, magnetAt, way, sideOf(way), (share * diameterMm) / 2, -thickMm / 2 - MARK_MM, -thickMm / 2))) : null))));
}
/** Thick enough to be told from the magnet in a picture. It is only shown. */
const MARK_MM = 0.05;

/** How many magnets to buy of each size, the largest first. */
export function magnetsToBuy(joints: readonly Pick<MagnetJoint, 'pairs'>[]): { magnet: Magnet; count: number }[] {
  const out = new Map<string, { magnet: Magnet; count: number }>();
  for (const { pairs } of joints) for (const { magnet } of pairs) {
    const had = out.get(magnetName(magnet));
    if (had) had.count += 2;
    else out.set(magnetName(magnet), { magnet, count: 2 });
  }
  return [...out.values()].sort((a, b) => volumeOf(b.magnet) - volumeOf(a.magnet));
}
/** How to know which way round each magnet goes, without a compass. `Pocket.mark` says for each pocket whether the mark is seen. */
export const MAGNET_MARKING: readonly string[] = [
  'Look into every pocket first and take out what the printer may have put there for support: the magnet has to go all the way in.',
  'Let all magnets of one size snap together into one stack.',
  'Mark the top of the stack with a pen, take that magnet off, and mark the next one, always on the same side.',
  'Put each magnet in dry first, with its mark as the picture says: seen, or hidden in the pocket. Hold the parts together: they must pull, not push.',
  'Glue one magnet at a time and let it set before the next one, or they jump together. Do not use hot glue: the heat can spoil the magnets.',
  'Wipe off glue that stands out, so that the parts close.',
];

/**
 * An ESTIMATE of how hard one pair of magnets pulls straight on, in newton: worked out, not measured. Each end of a magnet counts as an
 * even disc of poles, as in D. Vokoun et al., "Magnetostatic interactions and forces between cylindrical permanent magnets", J. Magn.
 * Magn. Mater. 321 (2009) 3758, for two alike on one line. Two magnets `gapMm` apart pull as hard as one that is half as far from a thick
 * iron plate, which is what sellers give. What supermagnete.de gives for four discs of 5 mm is a quarter to a third less than this
 * says for contact, and within 5 % of what it says for 0.1 mm from the plate (a test). Against sliding far less holds.
 */
export function magnetHold({ diameterMm, thickMm }: Magnet, gapMm: number, remanenceT: number): number {
  const r = diameterMm / 2, x = Math.max(0, gapMm) / r, l = thickMm / r, far = 200, step = 0.02;
  let sum = 0;
  for (let q = step / 2; q < far; q += step) sum += ((besselJ1(q) ** 2 * (1 - Math.exp(-q * l)) ** 2) / q) * Math.exp(-q * x) * step;
  // What is beyond `far`: there the square of J1 is 1 / (pi q) on average.
  sum += Math.exp(-far * x) / (Math.PI * far);
  return (Math.PI * (r / 1000) ** 2 * remanenceT ** 2 * sum) / (4e-7 * Math.PI);
}
/** The Bessel function J1, to 1e-7 (Abramowitz and Stegun, Handbook of Mathematical Functions, 9.4.4 and 9.4.6). */
function besselJ1(x: number): number {
  const sum = (t: number, c: readonly number[]): number => c.reduceRight((s, k) => s * t + k, 0);
  if (x <= 3) return x * sum((x / 3) ** 2, [0.5, -0.56249985, 0.21093573, -0.03163866, 0.00443319, -0.00031761, 0.00001109]);
  const t = 3 / x;
  return (sum(t, [0.79788456, 0.00000156, 0.01659667, 0.00017105, -0.00249511, 0.00113653, -0.00020033]) * Math.cos(x + sum(t, [-2.35619449, 0.12499612, 0.0000565, -0.00637879, 0.00074348, 0.00079824, -0.00029166]))) / Math.sqrt(x);
}

/**
 * A small block with a pocket for each room round the magnet, marked with one dot more each time, to find out by printing which fits. It
 * lies with the pockets up. A narrow hole goes on through the bottom, to push the magnet out again.
 */
export function magnetTestPiece(engine: Engine, magnet: Magnet, roomsMm: readonly number[], sizes: MagnetSizes): TriMesh {
  const { depth } = pocketOf(magnet, sizes), floor = 2, high = depth + floor, dots = 2, apart = Math.max(magnet.diameterMm + 2 * Math.max(...roomsMm) + 2 * sizes.wallMm + 1, dots * roomsMm.length + 2), half = magnet.diameterMm / 2 + Math.max(...roomsMm) + 2 * sizes.wallMm, deep = 2 * half + 4;
  return withSolids((own) => {
    const tools = roomsMm.flatMap((room, i) => {
      const x = (i + 0.5) * apart, up: Vec3 = [0, 0, 1], side: Vec3 = [1, 0, 0];
      return [
        own(roundOf(engine, [x, half, 0], up, side, magnet.diameterMm / 2 + room, floor, high + 1)),
        own(roundOf(engine, [x, half, 0], up, side, Math.min(1, magnet.diameterMm / 4), -1, floor + 0.5)),
        ...Array.from({ length: i + 1 }, (_, d) => own(roundOf(engine, [x + (d - i / 2) * dots, deep - 2.5, 0], up, side, 0.6, high - 0.6, high + 1))),
      ];
    });
    return meshOf(own(own(engine.Manifold.cube([apart * roomsMm.length, deep, high])).subtract(own(engine.Manifold.union(tools)))));
  });
}

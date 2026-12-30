/**
 * The connectors of a part that is locked. Pegs, pins, tapers and magnets are not a step of a split: they are found again from the parts each
 * time these change, so a cut in the part beside it would move the hole in a part that is finished, and perhaps printed. So a locked part keeps
 * its connectors as they were made. What is on the other side of each is looked for: whichever part has the material round it now. That
 * way they stay right when the part beside it is cut, joined again, or cut another way.
 */
import type { Manifold } from 'manifold-3d';
import type { EyeJoint, KeptBall } from './ballEye';
import { prepare, type Local } from './cut';
import { withSolids, type Engine } from './engine';
import { roundOf, sideOf, SKIN_MM } from './jointFace';
import type { MagnetJoint, MagnetPair } from './magnets';
import { keptSolids, type PegJoint, type PegSizes } from './pegs';
import { MeshError, type Vec3 } from './types';

/** What a part had when it was locked. In the joints part 0 is that part, and 1 the other one. */
export interface KeptJoints { joints: PegJoint[]; magnets?: MagnetJoint[]; /** Eyes made as balls, or with a rounded edge. */ balls?: KeptBall[] }
/** The same in the numbers of the parts that are there now; -1: what was on the other side is gone, and only the locked part has its half. */
export interface KeptNow { joints: PegJoint[]; magnets: MagnetJoint[]; /** The parts that take nothing else. */ closed: number[] }
/** A connector of a locked part that a cut goes through, or too near to. */
export interface Hurt { part: number; at: Vec3 }

/** At least this much of what has to be round a connector lies in the part that has it. */
const HOLDS = 0.98;
/** Two printed lines have to stay round it, mm, and no more than this share of what was there may be gone. */
const WALL_MM = 0.84, LOST = 1e-3;
/** A cut that takes no more than `LOST` of the wall comes this near to its outside at most, mm. */
const CLEAR_MM = 0.06;
/** Round a ball this much is enough to be the part that has it: a flat eye is a small share of all there is round its ball. */
const BALL_LEAST = 0.02;
/** Two connectors nearer than this are the same one, kept by both of its parts, mm. */
const SAME_MM = 1e-3;

/** What two finished parts have in common, as part `mine` keeps it. */
export function keepJoints(joints: readonly PegJoint[], magnets: readonly MagnetJoint[], mine: number, gapMm: number, eyes: readonly EyeJoint[] = []): KeptJoints {
  const to = (i: number): number => (i === mine ? 0 : 1), of = <T extends { on: number; into: number }>(c: T): T => ({ ...c, on: to(c.on), into: to(c.into) });
  const kept = joints.filter((j) => j.parts.includes(mine) && (j.pegs.length || j.posts || j.pins || j.taper)).map((j): PegJoint => ({
    ...j, parts: [to(j.parts[0]), to(j.parts[1])], gapMm: j.gapMm ?? gapMm, ...(j.posts && { posts: j.posts.map(of) }), ...(j.pins && { pins: j.pins.map(of) }), ...(j.taper && { taper: of(j.taper) }),
  }));
  const held = magnets.filter((m) => m.parts.includes(mine) && m.pairs.length).map((m): MagnetJoint => ({ ...m, parts: [to(m.parts[0]), to(m.parts[1])], pairs: m.pairs.map((p) => ({ ...p, pockets: p.pockets.map((q) => ({ ...q, part: to(q.part) })) as MagnetPair['pockets'] })) }));
  const balls = eyes.flatMap((e) => (e.keep && e.parts.includes(mine) ? [e.keep] : []));
  return { joints: kept, ...(held.length && { magnets: held }), ...(balls.length && { balls }) };
}

/** One connector by itself: two pegs of a joint can end up in two parts when the one beside it is cut between them. */
interface Atom { of: number; joint?: PegJoint; magnet?: MagnetJoint; from: number; at: Vec3 }
function atomsOf(kept: readonly { joints: readonly PegJoint[]; magnets?: readonly MagnetJoint[] }[]): Atom[] {
  let from = 0;
  return kept.flatMap(({ joints, magnets = [] }, of) => [
    ...joints.flatMap((j) => { const { posts, pins, taper, pegs, ...bare } = j, id = from++; return [
      ...(posts ?? []).map((p) => ({ joint: { ...bare, pegs: [], posts: [p] }, at: p.at })), ...(pins ?? []).map((p) => ({ joint: { ...bare, pegs: [], pins: [p] }, at: p.at })),
      ...(taper ? [{ joint: { ...bare, pegs: [], taper }, at: taper.face.at }] : []), ...pegs.map((p) => ({ joint: { ...bare, pegs: [p] }, at: p.at })),
    ].map((a): Atom => ({ of, from: id, ...a })); }),
    ...magnets.flatMap((m) => { const id = from++; return m.pairs.map((p): Atom => ({ of, from: id, magnet: { ...m, pairs: [p] }, at: p.pockets[0].at })); }),
  ]);
}
/** The hole of a round pin keeps its whole wall also after the next bit; one that a part turns on is not drilled wider. */
const wallOf = ({ joint }: Atom, { loose }: PegSizes): number => (loose && joint?.pegs.some((p) => p.drill && !p.pivot) ? loose.wallMm + CLEAR_MM : WALL_MM);
type Own = <T extends Manifold>(m: T) => T;
/** What has to be material round a connector in the part on the other side, in groups that each count by themselves. */
function needs(engine: Engine, own: Own, atom: Atom, sizes: PegSizes, wallMm: number): Manifold[][] {
  const other = (l: readonly { part: number; solid: Manifold }[]): Manifold[] => l.filter((f) => f.part === 1 && f.solid.volume() > 1e-6).map((f) => f.solid);
  if (atom.joint) return keptSolids(engine, own, atom.joint, sizes, wallMm).flatMap((k) => k.round).map(other).filter((l) => l.length);
  return [other(atom.magnet!.pairs.flatMap((p) => p.pockets.map((q) => ({ part: q.part, solid: own(roundOf(engine, q.at, q.way, sideOf(q.way), q.diameterMm / 2 + wallMm, wallMm + SKIN_MM, q.depthMm + wallMm)) }))))];
}
/** The same to find that part by. Where a peg leans so far that nothing beside the face counts, all of its hole on that side does: with nothing to look for no part would be found, and the hole be filled in. */
function findBy(engine: Engine, own: Own, atom: Atom, sizes: PegSizes): Manifold[] {
  const free = atom.joint ? keptSolids(engine, own, atom.joint, sizes, 0).flatMap((k) => k.free).filter((f) => f.part === 1 && f.solid.volume() > 1e-6).map((f) => f.solid) : [], found = free.length ? free : needs(engine, own, atom, sizes, 0)[0] ?? [];
  if (!found.length) throw new MeshError('cut-failed', 'A connector of a locked part could not be found again. Nothing was changed. Unlock the part and lock it again.');
  return found;
}
/** How much of these solids each part has, from 0 to 1. Only parts that reach there are taken apart. */
function sharesIn(engine: Engine, own: Own, parts: readonly Local[]): (solids: readonly Manifold[]) => (i: number) => number {
  const ready = new Map<number, ReturnType<typeof prepare>>(), boxes = parts.map(({ positions: p }) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { const k = i % 3, v = p[i]!; if (v < b[k]!) b[k] = v; if (v > b[k + 3]!) b[k + 3] = v; } return b; });
  return (solids) => {
    const all = solids.reduce((s, m) => s + m.volume(), 0), spans = solids.map((m) => m.boundingBox());
    return (i) => {
      if (!(all > 0) || !spans.some(({ min, max }) => [0, 1, 2].every((k) => boxes[i]![k]! <= max[k]! && min[k]! <= boxes[i]![k + 3]!))) return 0;
      if (!ready.has(i)) ready.set(i, prepare(engine, parts[i]!, own));
      return ready.get(i)!.bodies.reduce((s, b) => s + solids.reduce((t, m) => { const both = b.solid().intersect(m), v = both.volume(); both.delete(); return t + v; }, 0), 0) / all;
    };
  };
}

/** Finds the part on the other side of each connector that is kept. `part`: which of the parts is the locked one. */
export function keptNow(engine: Engine, parts: readonly Local[], sizes: PegSizes, kept: readonly (KeptJoints & { part: number })[]): KeptNow {
  return withSolids((own) => {
    const shares = sharesIn(engine, own, parts), closed = kept.map((k) => k.part), joints = new Map<string, PegJoint>(), magnets = new Map<string, MagnetJoint>(), seen: { at: Vec3; parts: string }[] = [];
    for (const atom of atomsOf(kept)) {
      const mine = closed[atom.of]!, share = shares(findBy(engine, own, atom, sizes));
      let other = -1, most = HOLDS;
      parts.forEach((_, i) => { if (i === mine) return; const s = share(i); if (s >= most) { most = s; other = i; } });
      // Kept by both parts, where both are locked.
      const pair = [mine, other].sort((a, b) => a - b).join('|');
      if (other >= 0 && closed.includes(other) && seen.some((s) => s.parts === pair && Math.hypot(...s.at.map((v, k) => v - atom.at[k]!)) < SAME_MM)) continue;
      seen.push({ at: atom.at, parts: pair });
      const here = (i: number): number => (i === 0 ? mine : other), of = <T extends { on: number; into: number }>(c: T): T => ({ ...c, on: here(c.on), into: here(c.into) }), key = `${atom.from}|${other}`;
      if (atom.magnet) {
        const m = atom.magnet, pairs = m.pairs.map((p) => ({ ...p, pockets: p.pockets.map((q) => ({ ...q, part: here(q.part) })) as MagnetPair['pockets'] })), had = magnets.get(key);
        magnets.set(key, { ...m, parts: [here(m.parts[0]), here(m.parts[1])], pairs: [...(had?.pairs ?? []), ...pairs] });
        continue;
      }
      const j = atom.joint!, had = joints.get(key);
      joints.set(key, {
        ...j, parts: [here(j.parts[0]), here(j.parts[1])], pegs: [...(had?.pegs ?? []), ...j.pegs],
        ...((had?.posts ?? j.posts) && { posts: [...(had?.posts ?? []), ...(j.posts ?? []).map(of)] }), ...((had?.pins ?? j.pins) && { pins: [...(had?.pins ?? []), ...(j.pins ?? []).map(of)] }), ...(j.taper && { taper: of(j.taper) }),
      });
    }
    return { joints: [...joints.values()], magnets: [...magnets.values()], closed };
  });
}

/** Which connectors of locked parts a step would harm: `before` had the material round them, and none of `after` has it any more. */
export function hurtJoints(engine: Engine, before: readonly Local[], after: readonly Local[], sizes: PegSizes, kept: readonly KeptJoints[]): Hurt[] {
  return withSolids((own) => {
    const was = sharesIn(engine, own, before), now = sharesIn(engine, own, after);
    // Without the part on the other side a peg keeps its half (`keptNow`); a ball and its socket are made from both parts.
    const all: { of: number; at: Vec3; least: number; groups: () => Manifold[][] }[] = [
      ...(after.length ? atomsOf(kept) : []).map((atom) => ({ of: atom.of, at: atom.at, least: 0.5, groups: () => needs(engine, own, atom, sizes, wallOf(atom, sizes)) })),
      ...kept.flatMap(({ balls = [] }, of) => balls.map((b) => ({ of, at: b.at, least: BALL_LEAST, groups: () => [b.round.map((q) => own(roundOf(engine, q.at, q.way, sideOf(q.way), q.radiusMm, q.fromMm, q.toMm)))] }))),
    ];
    return all.flatMap((c): Hurt[] => {
      // What was not in any of these is not looked at: the step did not touch the part that has it.
      const groups = c.groups().map((solids) => { const had = was(solids); return { has: now(solids), most: before.reduce((m, _, i) => Math.max(m, had(i)), 0) }; }).filter((g) => g.most >= c.least);
      return !groups.length || after.some((_, i) => groups.every((g) => g.has(i) >= g.most - LOST)) ? [] : [{ part: c.of, at: c.at }];
    });
  });
}

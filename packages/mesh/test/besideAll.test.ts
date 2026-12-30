import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, connectParts, cutAtPlane, holeMeshes, loadEngine, pegParts, type Engine, type MagnetJoint, type PegJoint, type PegOverride, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { roundOf, sideOf } from '../src/jointFace';
import { TriTree } from '../src/tree';

/**
 * Every kind of connector beside the others in one part, upright and leaning (lead, 2026-12-29): four posts close together on one plate, so
 * that their holes in it can come near each other and near its top. Measured on the finished parts.
 */
const sizes = splitterDefaults.pegs, WALL = 1.2, BETWEEN = 2, NEAR = 0.03, WIDE = 11, APART = 0.4;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const middle = (m: TriMesh, k: number): number => { let a = Infinity, b = -Infinity; for (let i = k; i < m.positions.length; i += 3) { a = Math.min(a, m.positions[i]!); b = Math.max(b, m.positions[i]!); } return (a + b) / 2; };
/** The plate first, then the posts: left front, right front, left back, right back. */
const stand = (): Local[] => {
  const C = engine.Manifold.cube, d = (WIDE + APART) / 2, posts = [-d, d].flatMap((y) => [-d, d].map((x) => C([WIDE, WIDE, 20], true).translate([x, y, 9]))), whole = engine.Manifold.union([C([50, 50, 20], true).translate([0, 0, -10]), ...posts]);
  return cutAtPlane(engine, meshOf(whole), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => Math.sign(middle(a, 2) - middle(b, 2)) || Math.round(middle(a, 1) - middle(b, 1)) || middle(a, 0) - middle(b, 0));
};
/** The least wall between what was cut into a part and its skin, mm. Not at the wider mouth, where an upright hole has less too. */
function wall({ positions: p, indices: x, source }: Local): number {
  const skin = new TriTree(p, Uint32Array.from(x.filter((_, i) => source[Math.floor(i / 3)]! !== -1)));
  let least = Infinity;
  source.forEach((s, t) => {
    if (s !== -1) return;
    const c = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!)) as [Vec3, Vec3, Vec3], n = Math.min(40, Math.ceil(Math.max(...[0, 1, 2].map((k) => Math.hypot(...c[k]!.map((v, a) => v - c[(k + 1) % 3]![a]!)))) / 0.3));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
      const q = [0, 1, 2].map((a) => (c[0][a]! * (n - i - j) + c[1][a]! * i + c[2][a]! * j) / n) as Vec3;
      if (Math.abs(q[2]) > 0.8) least = Math.min(least, skin.nearest(q[0], q[1], q[2]));
    }
  });
  return least;
}
const magnet = { diameterMm: 3, thickMm: 2 };
type Kind = PegOverride | 'magnet';
const make = (kinds: readonly Kind[], tiltDeg: number, toward: (post: number) => number): { joints: PegJoint[]; parts: Local[]; magnets: MagnetJoint[] } => {
  const of = (a: number, b: number): Kind | undefined => (a === 0 ? kinds[b - 1] : undefined);
  const { joints, parts, magnets } = connectParts(engine, stand(), sizes, magnetDefaults, (a, b) => (of(a, b) === 'magnet' ? { magnet, hold: 'one' } : undefined), [], { joints: (a, b) => { const k = of(a, b); return !k ? { mode: 'off' } : k === 'magnet' ? undefined : { ...k, tiltDeg, towardDeg: toward(b - 1) }; }, down: () => [0, 0, -1] });
  return { joints, parts: parts as Local[], magnets };
};
/** The holes in one part, by the joint they belong to; those of round pins as wide as the next bit makes them are looked at on their own. */
const holesIn = (part: number, joints: readonly PegJoint[], magnets: readonly MagnetJoint[]): { of: number; solid: Manifold }[] => [
  ...joints.flatMap((j) => holeMeshes(engine, j, sizes).filter((h) => h.into === part).map((h) => ({ of: Math.max(...j.parts), solid: solidOf(h.shape) }))),
  ...magnets.flatMap((m) => m.pairs.flatMap((p) => p.pockets).filter((p) => p.part === part).map((p) => ({ of: Math.max(...m.parts), solid: roundOf(engine, p.at, p.way, sideOf(p.way), p.diameterMm / 2, 0, p.depthMm) }))),
];
const ROUND: PegOverride = { mode: 'on', loose: true, shape: 'round', widthMm: 5, depthMm: 5 }, HALVES: PegOverride = { mode: 'dowel', widthMm: 3, count: 1 }, THIN: PegOverride = { mode: 'filament' }, PIN: PegOverride = { mode: 'pin', count: 1, widthMm: 5, depthMm: 5 };
const deg = (j: PegJoint): number => j.tilt?.deg ?? 0;
/** The post that a joint is about, 0 to 3. */
const post = (j: { parts: [number, number] }): number => Math.max(...j.parts) - 1;
// The way from the middle of the four to each: what leans that way above the plate goes toward the others in it.
const AWAY = [225, 315, 135, 45];

describe('connectors of every kind beside each other in one part', () => {
  it.each<[string, readonly Kind[]]>([['a round peg, a pin of two halves, filament and a magnet', [ROUND, HALVES, THIN, 'magnet']], ['the same in other places', [THIN, ROUND, 'magnet', HALVES]], ['round pins of the part, filament and a round peg', [PIN, 'magnet', THIN, ROUND]]])('keep their walls, upright and leaning: %s', (_, kinds) => {
    let leant = 0;
    for (const [tiltDeg, toward] of [[0, () => 0], [45, (i: number) => AWAY[i]!], [45, (i: number) => AWAY[i]! + 180], [45, () => 0]] as const) {
      const { joints, parts, magnets } = make(kinds, tiltDeg, toward), about = `${tiltDeg} degrees toward ${toward(0)}`;
      // All four are there, each as it was asked for.
      kinds.forEach((k, i) => { const j = joints.find((q) => post(q) === i)!, m = magnets.find((q) => post(q) === i); if (k === 'magnet') expect(m?.pairs, about).toHaveLength(1); else expect([j.why, j.pegs.length + (j.pins?.length ?? 0) > 0], about).toEqual([null, true]); });
      parts.forEach((p) => { expect(checkMesh(engine, p), about).toMatchObject({ ready: true, shells: 1 }); expect(wall(p), about).toBeGreaterThan(WALL - NEAR); });
      const holes = holesIn(0, joints, magnets);
      expect(holes.length).toBeGreaterThan(3);
      holes.forEach((h, i) => holes.slice(i + 1).forEach((q) => expect(h.solid.minGap(q.solid, 5), `${about}: ${h.of} and ${q.of}`).toBeGreaterThan(BETWEEN - NEAR)));
      // Halves go into holes that a bit cleans: these stay upright. The others go as far as the walls allow, and say where that is less.
      for (const j of joints) {
        const k = kinds[post(j)]!;
        if (k === 'magnet' || k === HALVES) expect(deg(j), about).toBe(0);
        else if (tiltDeg) { expect(j.smaller?.tiltDeg, about).toBe(deg(j) < 45 ? 45 : undefined); if (deg(j)) leant++; }
      }
    }
    // The filament has hardly more than its wall upright and cannot lean everywhere.
    expect(leant).toBeGreaterThan(2);
  }, 300_000);
  it('keeps the wall to the top of a wider part that the hole goes under', () => {
    // Made onto the post, near its edge, so that its hole leans out under the top of the plate: a wall of 0.88 to 1.07 mm before.
    for (const [k, at] of [[{ mode: 'on', loose: false, widthMm: 5, depthMm: 5 }, [-4.1, -5.7]], [PIN, [-3.9, -5.7]]] as [PegOverride, [number, number]][]) for (const towardDeg of [180, 270]) {
      const { joints, parts } = make([{ ...k, on: 1, at }], 45, () => towardDeg), j = joints.find((q) => post(q) === 0)!;
      expect(j.posts?.length ?? j.pins?.length).toBe(1);
      expect(j.smaller?.tiltDeg).toBe(45);
      expect(deg(j)).toBeGreaterThan(3);
      expect(wall(parts[0]!), `${k.mode} toward ${towardDeg}`).toBeGreaterThan(WALL - NEAR);
    }
  }, 120_000);
  it('keeps a peg away from a magnet as well when it is made again beside round pins', () => {
    // A block, a plate held on it by pins, a bar just over one of them, a magnet from the side of the plate, and a foot that is joined last and has no magnet.
    const C = engine.Manifold.cube, low = (m: TriMesh, k: number): number => m.positions.reduce((s, v, i) => (i % 3 === k ? Math.min(s, v) : s), Infinity), is = (a: number, b: number, x: number, y: number): boolean => Math.min(a, b) === x && Math.max(a, b) === y;
    const cut = (m: TriMesh | Local, k: 0 | 2, at: number): Local[] => cutAtPlane(engine, m, { normal: k ? [0, 0, 1] : [1, 0, 0], point: [at, 0, at] }).parts.map((p) => p.mesh as Local).sort((a, b) => low(a, k) - low(b, k));
    const joints = (a: number, b: number): PegOverride | undefined => (is(a, b, 0, 1) ? { mode: 'pin', on: 1 } : is(a, b, 1, 2) ? { mode: 'on', on: 2, shape: 'square' } : undefined);
    const two = C([60, 40, 30], true).translate([0, 0, -15]).add(C([60, 40, 11], true).translate([0, 0, 5.5])), [x, y] = pegParts(engine, cut(meshOf(two), 2, 0), sizes, [], { down: () => [0, 0, -1], joints }).joints[0]!.pins![0]!.at;
    const [side, most] = cut(meshOf(two.add(C([18, 18, 31], true).translate([x, y, 25.5])).add(C([10, 20, 11], true).translate([-35, y, 5.5])).add(C([8, 8, 21], true).translate([0, 0, -39.5]))), 0, -30), [foot, up] = cut(most!, 2, -30), [block, rest] = cut(up!, 2, 0), [plate, bar] = cut(rest!, 2, 11);
    const r = connectParts(engine, [block!, plate!, bar!, side!, foot!], sizes, magnetDefaults, (a, b) => (is(a, b, 1, 3) ? { magnet: { diameterMm: 8, thickMm: 5 }, hold: 'one' } : undefined), [], { down: () => [0, 0, -1], joints });
    expect(r.joints.find((j) => is(...j.parts, 0, 1))!.pins).toHaveLength(2);
    const post = r.joints.find((j) => is(...j.parts, 1, 2))!.posts![0]!, pocket = r.magnets[0]!.pairs[0]!.pockets.find((p) => p.part === 1)!;
    // Between the end of the pocket and the hole of the peg: it goes in from the left, the peg from above, with its room all round.
    expect(post.at[0] - post.widthMm / 2 - sizes.gapMm - (-30 + pocket.depthMm)).toBeGreaterThan(BETWEEN - NEAR);
  }, 120_000);
  it('keeps a magnet and what stands beside it apart, where there is room', () => {
    const block = (w: number): Local[] => cutAtPlane(engine, meshOf(engine.Manifold.cube([w, w, 40], true)), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local);
    const gap = (w: number, hold: 'peg' | 'pin', layout?: number): { mm: number; widthMm: number } => {
      const { joints, magnets } = connectParts(engine, block(w), sizes, magnetDefaults, () => ({ magnet, hold }), [], { down: () => [0, 0, -1], layout });
      expect(magnets[0]!.hold).toBe(hold);
      const [a, b] = holesIn(0, joints, magnets);
      return { mm: a!.solid.minGap(b!.solid, 10), widthMm: joints[0]!.pegs[0]!.widthMm };
    };
    for (const hold of ['peg', 'pin'] as const) for (const w of [11, 13, 16, 20]) expect(gap(w, hold).mm, `${hold} ${w}`).toBeGreaterThan(BETWEEN - NEAR);
    // Too small for that: nearer, rather than a pin too thin or none, which would let the part turn. Never less than the wall.
    const small = gap(9, 'pin');
    expect(small.mm).toBeGreaterThan(WALL);
    expect(small.widthMm).toBeGreaterThanOrEqual(2);
    // Kept splits stay as they were.
    expect(gap(16, 'peg', 14)).toMatchObject({ widthMm: 5, mm: expect.closeTo(1.34, 1) as number });
  }, 120_000);
  it('come out as they were in splits kept with layouts 6 to 11', () => {
    // The two parts of a block, mm3, as the version before these layouts made them, leaning by 40 degrees toward 30.
    const block = cutAtPlane(engine, meshOf(engine.Manifold.cube([50, 40, 60], true)), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => middle(a, 2) - middle(b, 2));
    const were: [PegOverride, boolean, number[]][] = [[{ mode: 'on', on: 0, widthMm: 5, depthMm: 5 }, false, [60117.2, 59829.3]], [{ mode: 'on', count: 2, widthMm: 5, depthMm: 5 }, true, [59658.6, 59658.6]], [{ mode: 'on', shape: 'round', widthMm: 4, depthMm: 5 }, true, [59919.6, 59919.6]], [{ mode: 'pin', on: 0, widthMm: 5 }, false, [60222.2, 59728.9]], [{ mode: 'taper', on: 0 }, false, [62653.2, 57024.5]]];
    for (const layout of [6, 7, 8, 9, 10, 11]) for (const [o, loose, volumes] of were) {
      const { parts } = connectParts(engine, block, sizes, magnetDefaults, () => undefined, [], { joints: () => ({ ...o, tiltDeg: 40, towardDeg: 30 }), loose: () => loose, down: () => [0, 0, -1], layout });
      expect(parts.map((p) => +solidOf(p).volume().toFixed(1)), `${o.mode} layout ${layout}`).toEqual(volumes);
    }
  }, 300_000);
});

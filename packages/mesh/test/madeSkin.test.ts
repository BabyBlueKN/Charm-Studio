import { beforeAll, describe, expect, it } from 'vitest';
import { braceDefaults, magnetDefaults, propDefaults, shellWayDefaults, splitterDefaults, standDefaults } from '../../defaults/src/index';
import { connect, connectParts, cutAtPlane, joinFace, loadEngine, madeLike, pegParts, propsFor, uprightWay, type Engine, type TriMesh } from '../src';
import type { Local } from '../src/cut';

/**
 * Skin that a model made ready was given (repainted, simplified, repaired) has a number below -1. It shows, and is no face of a cut: what
 * is made with a part, a brace, props or a connector, has to come out as if the skin had its own numbers.
 */
let engine: Engine;
const made = (m: Local): Local => ({ ...m, source: Int32Array.from(m.source, (s) => (s >= 0 ? madeLike(s) : s)) });
const stand = { ...standDefaults.sizes, ...standDefaults.filaments.PLA }, props = { ...propDefaults.sizes, ...propDefaults.filaments.PLA };
const partOf = (m: InstanceType<Engine['Manifold']>, cut: (x: number, y: number, z: number) => boolean): Local => {
  const g = m.getMesh(), { positions: p, indices: x } = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  const mid = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  return { positions: p, indices: x, source: Int32Array.from({ length: x.length / 3 }, (_, t) => (cut(mid(t, 0), mid(t, 1), mid(t, 2)) ? -1 : t)) };
};
const same = (a: TriMesh, b: TriMesh): void => { expect(a.positions).toEqual(b.positions); expect(a.indices).toEqual(b.indices); };
beforeAll(async () => { engine = await loadEngine(); }, 60_000);

describe('skin that was made like other skin is finished skin', () => {
  it('for the brace of a shell', () => {
    const M = engine.Manifold, ball = (a: number, b: number) => M.sphere(1, 64).scale([a, a, b]);
    const shell = partOf(ball(45, 20).subtract(ball(40, 16).trimByPlane([0, 0, -1], -9)).trimByPlane([0, 0, 1], 0).refineToLength(5), (x, y, z) => z < 0.01 || (z < 9.01 && (x * x + y * y) / 41 ** 2 + (z / 17) ** 2 < 1));
    const [a, b] = [shell, made(shell)].map((p) => uprightWay(engine, p, stand, shellWayDefaults, braceDefaults, props, null));
    expect(a!.made).toBeTruthy();
    expect(b!.look!.down).toEqual(a!.look!.down);
    same(b!.made!.support, a!.made!.support);
    expect(b!.made!.marks).toEqual(a!.made!.marks);
  }, 120_000);

  it('for props', () => {
    // An arm that leans, cut off on its slope.
    const arm = partOf(engine.Manifold.cube([8, 14, 14]).add(engine.Manifold.cube([8, 14, 40]).warp((v) => { v[0]! += 0.9 * v[2]!; })).refineToLength(3), (_x, _y, z) => z > 39.9);
    const [a, b] = [arm, made(arm)].map((p) => propsFor(engine, p, stand, props));
    expect(a).toBeTruthy();
    expect(b!.props.map((p) => p.hidden)).toEqual(a!.props.map((p) => p.hidden));
    same(b!.mesh, a!.mesh);
  }, 120_000);

  it('for a connector and the view of its cut face', () => {
    const block = engine.Manifold.cube([40, 30, 40], true).refineToLength(4).getMesh();
    const parts = cutAtPlane(engine, connect({ positions: Float32Array.from(block.vertProperties), indices: Uint32Array.from(block.triVerts) }), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local) as [Local, Local], mades = parts.map(made) as [Local, Local];
    const [a, b] = [parts, mades].map((p) => joinFace(engine, p[0], p[1], 0.3));
    a!.faces.forEach((f, i) => same(b!.faces[i]!, f));
    const [c, d] = [parts, mades].map((p) => pegParts(engine, p, splitterDefaults.pegs));
    expect(d!.joints).toEqual(c!.joints);
    c!.parts.forEach((p, i) => same(d!.parts[i]!, p));
    const magnets = (p: readonly Local[], layout?: number) => connectParts(engine, p, splitterDefaults.pegs, magnetDefaults, () => ({ magnet: { diameterMm: 5, thickMm: 2 } }), [], layout ? { layout } : {});
    expect(magnets(mades).magnets).toEqual(magnets(parts).magnets);
    // Before peg layout 7 the rim of such skin counted as face. In a split kept then, pegs and magnets stay where they were (numbers from the version before).
    const near = (a: readonly number[], b: readonly number[]): void => a.forEach((v, k) => expect(v).toBeCloseTo(b[k]!, 6));
    const kept = pegParts(engine, mades, splitterDefaults.pegs, [], { layout: 6 });
    near(kept.joints[0]!.posts![0]!.at, [0.0281888533, -0.3737541538, 0]);
    near(pegParts(engine, parts, splitterDefaults.pegs, [], { layout: 6 }).joints[0]!.posts![0]!.at, [0.025789802, -0.3419452897, 0]);
    near(magnets(mades, 6).magnets[0]!.pairs[0]!.pockets[0].at, [-15.9567096074, 9.5739795708, 0]);
    // The skin keeps its own numbers whatever the layout.
    expect(kept.parts.every((p) => p.source.some((s) => s < -1))).toBe(true);
  }, 60_000);
});

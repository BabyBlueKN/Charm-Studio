/** A gap opened by a thin slit (slit.ts), on made-up figures: an arm with its hand on the hip, and a braid sunk into a back along its whole length. */
import { beforeAll, describe, expect, it } from 'vitest';
import { slitDefaults, smallGapDefaults } from '@charm-studio/defaults';
import { connect, crossings, edges, loadEngine, MeshError, neighboursOf, slit, smallGaps, TriTree, volume, type Engine, type TriMesh, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
type Solid = InstanceType<Engine['Manifold']>;

/** A string of balls, each pair of neighbours joined: a limb. */
function limb(points: readonly (readonly [number, number, number, number])[], round = 32): Solid {
  const { Manifold } = engine, balls = points.map(([x, y, z, r]) => Manifold.sphere(r, round).translate([x, y, z]));
  return Manifold.union(balls.slice(1).map((b, i) => Manifold.hull([balls[i]!, b])));
}
/** `thing` joined to `body`: the model, and which of its triangles are the thing's. */
function fused(body: Solid, thing: Solid, fineMm = 0.8) {
  const a = body.refineToLength(fineMm).asOriginal(), b = thing.refineToLength(fineMm).asOriginal(), m = a.add(b).getMesh64(), of = new Int32Array(m.triVerts.length / 3);
  for (let r = 0; r < m.runOriginalID.length; r++) if (m.runOriginalID[r] === b.originalID()) of.fill(1, m.runIndex[r]! / 3, m.runIndex[r + 1]! / 3);
  const c = connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts });
  return { mesh: { positions: c.positions, indices: c.indices } as TriMesh, chosen: Uint8Array.from(c.source, (t) => of[t]!) };
}
const mids = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
/** The body's triangles beside the thing where `here`: there it stays joined. */
function pinned(mesh: TriMesh, chosen: Uint8Array, here: (q: Vec3) => boolean) {
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3);
  return { triangles: chosen.map((yes, t) => Number(!yes && [0, 1, 2].some((k) => chosen[near[3 * t + k]!]) && here(mids(mesh, t)))) };
}

const ARM = () => {
  const m = fused(limb([[0, 0, -14, 9], [0, 0, 14, 7]]), limb([[6, 0, 14, 2.4], [15, 0, 6, 2.2], [9.6, 0, -6, 2.2]]));
  return { ...m, pin: pinned(m.mesh, m.chosen, (q) => q[2] > 5) };
};
const BRAID = () => {
  const m = fused(limb([[0, 0, -20, 12], [0, 0, 14, 9]]), limb([[0, 0, 24, 5], [10, 0, 14, 2.6], [11.2, 1, 4, 2.4], [12, 0, -6, 2.2], [12.6, -1, -15, 1.8]]));
  return { ...m, pin: pinned(m.mesh, m.chosen, (q) => q[2] > 15) };
};

/** A flat braid 18 mm wide on a wall: the middle of the contact is further from its crease than the gap follows the skin that is seen. */
const WIDE = () => {
  const m = fused(engine.Manifold.cube([24, 6, 28]).translate([-12, 0, -8]), limb([[0, 0, 18, 3], [0, 0, 0, 3]]).scale([3, 1, 1]).translate([0, -1.5, 0]), 1.2);
  return { ...m, pin: pinned(m.mesh, m.chosen, (q) => q[2] > 13) };
};

/** The least air between the thing and the rest below `free`, where nothing is to hold it. Where the two hang together it is nothing. */
function air(mesh: TriMesh, side: Uint8Array, free: number): number {
  const { positions: p, indices: x } = mesh, rest: number[] = [];
  for (let i = 0; i < x.length; i++) if (!side[Math.floor(i / 3)]) rest.push(x[i]!);
  const body = new TriTree(p, Uint32Array.from(rest));
  let least = Infinity;
  for (let t = 0; t < side.length; t++) if (side[t]) for (const q of [mids(mesh, t), ...[0, 1, 2].map((k) => Array.from(p.slice(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)) as Vec3)]) if (q[2] < free) least = Math.min(least, body.nearest(...q, least));
  return least;
}

describe('a gap by a slit', () => {
  for (const [name, make, free, gaps] of [['an arm with its hand on the hip', ARM, 3, [0.3, 0.4, 0.8]], ['a braid sunk into the back', BRAID, 12, [0.3, 0.4, 0.8]], ['a braid wider than the gap follows the skin', WIDE, 10, [0.4]]] as const) for (const gapMm of gaps)
    it(`${name}, ${gapMm} mm: both sides closed and apart, and all that is seen stays`, () => {
      const { mesh, chosen, pin } = make(), was = { positions: mesh.positions.slice(), indices: mesh.indices.slice() }, r = slit(engine, mesh, chosen, smallGapDefaults, { ...slitDefaults, gapMm }, pin), e = edges(r.mesh.indices);
      expect(mesh).toEqual(was);
      expect([e.shells, e.open.length, e.nonManifold.length, e.flipped.length]).toEqual([1, 0, 0, 0]);
      expect(crossings(r.mesh.positions, r.mesh.indices).filter((c) => c.depthMm > 1e-3)).toEqual([]);
      expect(r.contacts).toBe(1);
      // The air is the one asked for, also at the slanted rounds of the shape.
      expect(air(r.mesh, r.chosen, free)).toBeGreaterThan(0.97 * gapMm);
      // Little is taken away, and only beside the crease: every old triangle further off is there as it was.
      expect(volume(mesh) - volume(r.mesh)).toBeGreaterThan(0);
      const kept = new Map<number, number>();
      r.mesh.source.forEach((s) => { if (s >= 0) kept.set(s, (kept.get(s) ?? 0) + 1); });
      const near = neighboursOf(mesh.indices, mesh.positions.length / 3), crease: number[] = [];
      chosen.forEach((yes, t) => { if (yes) for (let k = 0; k < 3; k++) if (!chosen[near[3 * t + k]!]) crease.push(mesh.indices[3 * t + k]!, mesh.indices[3 * t + ((k + 1) % 3)]!, mesh.indices[3 * t + k]!); });
      const line = new TriTree(mesh.positions, Uint32Array.from(crease)), now = new TriTree(r.mesh.positions, r.mesh.indices);
      let moved = 0;
      for (let t = 0; t < chosen.length; t++) if (now.nearest(...mids(mesh, t)) > 1e-3) moved = Math.max(moved, line.nearest(...mids(mesh, t)));
      expect(moved).toBeLessThan(3.5);
      // New skin takes its colours from its own side.
      r.mesh.source.forEach((s, t) => { if (s < 0) expect(chosen[-2 - s]).toBe(r.chosen[t]); });
    }, 60_000);

  it('works where the thing cannot be lifted off, as a braid that lies on all of the back', () => {
    const { mesh, chosen, pin } = BRAID();
    expect(() => smallGaps(mesh, chosen, { ...smallGapDefaults, gapMm: 0.8 }, pin)).toThrow(MeshError);
  });
  it('says when the thing would come off, and leaves the model as it was', () => {
    const { mesh, chosen } = ARM(), was = mesh.positions.slice();
    expect(() => slit(engine, mesh, chosen, smallGapDefaults, { ...slitDefaults, gapMm: 0.4 }, { triangles: new Uint8Array(chosen.length) })).toThrow(MeshError);
    expect(mesh.positions).toEqual(was);
  });
  it('stops when it is told to', () => {
    const { mesh, chosen, pin } = ARM();
    let n = 0;
    expect(() => slit(engine, mesh, chosen, smallGapDefaults, { ...slitDefaults, gapMm: 0.4 }, pin, { tick: () => { if (++n > 5) throw new Error('stop'); } })).toThrow('stop');
  });
});

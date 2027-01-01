import type { Manifold } from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { splitterDefaults as S } from '@charm-studio/defaults';
import { checkMesh, connect, edges, loadEngine, makeRoomIn, TriTree, volume, type Engine, type RoomIn, type TriMesh, type Vec3 } from '../src';
import { checkSizes } from '../../../apps/web/src/split/checkSizes';

let engine: Engine, block: Manifold;
beforeAll(async () => { engine = await loadEngine(); block = engine.Manifold.cube([50, 50, 30], true).refineToLength(3); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const room = (part: Manifold, goesIn: Manifold): RoomIn & { before: TriMesh; guest: TriMesh } => { const before = meshOf(part), guest = meshOf(goesIn); return { before, guest, ...makeRoomIn(engine, { ...before, name: 'Block' }, { ...guest, name: 'Thing' }, { room: S.jointRoom, check: checkSizes(), ...S.makeRoom }) }; };
/** How far the walls of the room stand from what goes in, `from` to `to` mm under the top of the block. */
function gaps({ mesh, guest }: ReturnType<typeof room>, from: number, to: number): number[] {
  const tree = new TriTree(guest.positions, guest.indices), { positions: p, indices: x } = mesh, out: number[] = [];
  mesh.source.forEach((s, t) => { if (s >= 0) return; const c = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3; if (15 - c[2] > from && 15 - c[2] < to) out.push(tree.nearest(...c, 2)); });
  return out.sort((a, b) => a - b);
}

it('gives a part room with the gap of every joint: that of the rim at the seam, more where it is hidden, and leaves the skin alone', () => {
  const M = engine.Manifold;
  for (const thing of [M.sphere(20, 96).translate([0, 0, 18]), M.cylinder(20, 8, 8, 64).translate([0, 0, 5]), M.cylinder(20, 6, 8, 64).rotate([0, 20, 0]).translate([0, 0, 6])]) {
    const r = room(block, thing), rim = gaps(r, 0.4, 1), deep = gaps(r, 4, 30);
    expect(r).toMatchObject({ why: null, gap: { rimMm: 0.15 }, thin: false });
    expect(r.way![2]).toBeGreaterThan(0.9);
    expect(Math.abs(rim[Math.floor(rim.length / 2)]! - 0.15)).toBeLessThan(0.03);
    expect(deep[Math.floor(deep.length / 2)]).toBeGreaterThan(0.2);
    expect(deep.at(-1)).toBeLessThan(0.28);
    // Nothing of it is in the way any more, and it is one closed body.
    expect(rim[0]).toBeGreaterThan(0.05);
    expect([checkMesh(engine, r.mesh).ready, edges(r.mesh.indices).shells]).toEqual([true, 1]);
    // Beside the thing all of the skin is there, where it was.
    const made = new TriTree(r.mesh.positions, r.mesh.indices), { positions: p } = r.before;
    for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i]!, p[i + 1]!) > 21) expect(made.nearest(p[i]!, p[i + 1]!, p[i + 2]!, 1)).toBeLessThan(1e-4);
  }
});
it('gives a small one room too, where a joint of a cut would touch all over', () => {
  const r = room(block, engine.Manifold.cylinder(10, 1.5, 1.5, 48).translate([0, 0, 11]));
  expect(r.gap).toMatchObject({ rimMm: 0.15 });
  expect(gaps(r, 2.5, 30)[0]).toBeGreaterThan(0.14);
});
it('says when it cannot be put in any more, as the opening is narrower than it', () => {
  const r = room(block, engine.Manifold.sphere(12, 64).translate([0, 0, 8]));
  expect(r.way).toBeNull();
  expect(volume(r.mesh)).toBeLessThan(volume(r.before));
  expect(checkMesh(engine, r.mesh).ready).toBe(true);
});
it('is refused where the part would fall in two, and where the two do not stand in each other', () => {
  const M = engine.Manifold;
  expect(() => room(M.cube([50, 10, 10], true), M.sphere(12, 64))).toThrow('"Thing" goes right through "Block" and would cut it in two');
  expect(() => room(block, M.sphere(5, 32).translate([0, 0, 40]))).toThrow('nothing to cut out');
});
it('says when they still touch over a good part, as the wall there is too thin for a gap', () => {
  const cup = engine.Manifold.cylinder(30, 8.3, 9.6, 96).translate([0, 0, -15]).refineToLength(2), r = room(cup, engine.Manifold.cylinder(28, 8, 8, 64).translate([0, 0, -13]));
  expect(r).toMatchObject({ why: null, thin: true });
  expect(checkMesh(engine, r.mesh).ready).toBe(true);
});

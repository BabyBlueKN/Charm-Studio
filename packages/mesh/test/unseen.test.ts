import { splitterDefaults as D } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadEngine, type Engine } from '../src/engine';
import { checkMesh, connect, cutPull, seenFrom, triangleArea, withUnseen, type TriMesh } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const SIZES = { ...D.pull, pegGapMm: D.pegs.gapMm };

/** A dress as a disc, a ruffle as a ring under it, and a leg in the middle; and what each triangle is. */
function dress() {
  const { Manifold } = engine, disc = Manifold.cylinder(12, 22, 16, 96).translate([0, 0, 10]), ring = Manifold.cylinder(11, 19, 19, 96).subtract(Manifold.cylinder(30, 15, 15, 96).translate([0, 0, -5])), leg = Manifold.cylinder(11, 2, 2, 32);
  const q = disc.add(ring).add(leg).refineToLength(1).getMesh(), mesh = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), { positions: p, indices: x } = mesh;
  const kind = Array.from({ length: x.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number, number], r = Math.hypot(a, b);
    if (c > 9.99) return 'dress';
    if (r < 3) return 'leg';
    return r > 18.5 && c > 0.01 ? 'outside' : c < 0.01 ? 'bottom' : 'inside';
  });
  return { mesh, kind, on: Uint8Array.from(kind, (k) => Number(k === 'outside')) };
}
const share = (mesh: TriMesh, kind: string[], of: string, on: Uint8Array): number => {
  let all = 0, some = 0;
  kind.forEach((k, t) => { if (k === of) { const a = triangleArea(mesh.positions, mesh.indices, t); all += a; if (on[t]) some += a; } });
  return some / all;
};

describe('a part of which only what shows was chosen', () => {
  it('sees what shows from the height of a table and above', () => {
    const { mesh, kind } = dress(), seen = seenFrom(mesh, D.unseen);
    expect(share(mesh, kind, 'outside', seen)).toBeGreaterThan(0.95);
    expect(share(mesh, kind, 'inside', seen)).toBeLessThan(0.05);
    expect(share(mesh, kind, 'bottom', seen)).toBeLessThan(0.3);
  });
  it('takes its unseen sides along, not the dress nor a leg inside', () => {
    const { mesh, kind, on } = dress(), wide = withUnseen(mesh, on, D.unseen)!;
    expect(share(mesh, kind, 'outside', wide)).toBe(1);
    expect(share(mesh, kind, 'inside', wide)).toBeGreaterThan(0.85);
    expect(share(mesh, kind, 'bottom', wide)).toBeGreaterThan(0.9);
    expect(share(mesh, kind, 'leg', wide)).toBe(0);
    expect(share(mesh, kind, 'dress', wide)).toBeLessThan(0.02);
    expect(withUnseen(mesh, new Uint8Array(on.length), D.unseen)).toBeNull();
  });
  it('leaves what shows below it where it is when that was not chosen by hand', () => {
    // A hem goes on straight below the ruffle: it shows.
    const { Manifold } = engine, hem = Manifold.cylinder(6, 19, 19, 96).subtract(Manifold.cylinder(20, 16, 16, 96).translate([0, 0, -5])).translate([0, 0, -5]);
    const ring = Manifold.cylinder(11, 19, 19, 96).subtract(Manifold.cylinder(30, 15, 15, 96).translate([0, 0, -5])), q = Manifold.cylinder(12, 22, 16, 96).translate([0, 0, 10]).add(ring).add(hem).refineToLength(1).getMesh();
    const mesh = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), { positions: p, indices: x } = mesh;
    const kind = Array.from({ length: x.length / 3 }, (_, t) => {
      const [a, b, c] = [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number, number], r = Math.hypot(a, b);
      return c > 9.99 ? 'dress' : c < -0.01 ? (r > 18.5 && c > -4.99 ? 'hem' : 'under') : r > 18.5 && c > 0.01 ? 'outside' : 'inside';
    });
    const on = Uint8Array.from(kind, (k) => Number(k === 'outside'));
    expect(share(mesh, kind, 'hem', withUnseen(mesh, on, D.unseen)!)).toBeGreaterThan(0.5);
    expect(withUnseen(mesh, on, D.unseen, false)).toBeNull();
    // Without the hem its unseen side goes along, and nothing that shows.
    const plain = dress(), wide = withUnseen(plain.mesh, plain.on, D.unseen, false)!, shows = seenFrom(plain.mesh, D.unseen);
    expect(share(plain.mesh, plain.kind, 'inside', wide)).toBeGreaterThan(0.5);
    expect(wide.some((yes, t) => yes && !plain.on[t] && shows[t])).toBe(false);
  });
  it('comes straight off downwards so, and not as it was chosen', () => {
    const { mesh, on } = dress();
    expect(() => cutPull(engine, mesh, on, SIZES)).toThrow();
    const cut = cutPull(engine, mesh, withUnseen(mesh, on, D.unseen)!, SIZES);
    expect(cut.way[2]).toBeLessThan(-0.9);
    expect(cut.parts).toHaveLength(2);
    for (const q of cut.parts) expect(checkMesh(engine, q.mesh).ready).toBe(true);
  });
});

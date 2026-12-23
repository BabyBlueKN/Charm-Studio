import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { clearRim, connect, CURVE_CUT_SIZES, cutAlongLoop, edgeLoop, loadEngine, wayOf, type Engine, type TriMesh, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const R = 28, BEAD = 6, E = splitterDefaults.edgeCut, WAYS = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay }, SIZES = { ...E.clear, smoothMm: E.smoothMm }, OPENING: Vec3 = [0, 0, -1];
/** How far the rim is out of flat, as the rim of a shell that is a saddle. */
const wave = (x: number, y: number): number => { const f = Math.atan2(y, x), r = Math.hypot(x, y) / R; return 3 * Math.cos(2 * f) * r * r; };
const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
/** A model with the triangles of its piece marked: those `is` says yes to, by their middle, before the rim is waved. */
function marked(solid: Manifold, waved: boolean, is: (x: number, y: number, z: number) => boolean): { mesh: TriMesh; piece: Uint8Array } {
  const mesh = meshOf(solid.refineToLength(3).warp((v) => { if (waved) v[2] += wave(v[0]!, v[1]!); })), { positions: p, indices: x } = mesh;
  const piece = Uint8Array.from({ length: x.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]! - (waved ? wave(p[i]!, p[i + 1]!) : 0)]; }) as [number[], number[], number[]];
    return Number(is((a[0]! + b[0]! + c[0]!) / 3, (a[1]! + b[1]! + c[1]!) / 3, (a[2]! + b[2]! + c[2]!) / 3));
  });
  return { mesh, piece };
}
/** Marks that show on a shell cut off along a line, lying on its opening. */
function marksOf(mesh: TriMesh, points: Vec3[]): number {
  const cut = cutAlongLoop(engine, mesh, points, { ...CURVE_CUT_SIZES, ...splitterDefaults.curveCut }, OPENING, true, E.groove), shell = cut.parts[1].mesh;
  expect(cut.gates.passed).toBe(true);
  return wayOf(shell, OPENING, WAYS, 1, Uint8Array.from(shell.source, (s) => Number(s === -1))).skinTouchedMm2;
}
const BODY = (M: Engine['Manifold']): Manifold => M.sphere(R - 2, 96).scale([1, 1, 0.8]).translate([0, 0, -8]);
/** A domed back with a round bead for its rim, on a ball: the seam of the two is a groove under the bead. */
const turtle = () => {
  const M = engine.Manifold, bead = engine.CrossSection.circle(BEAD, 32).translate([R, 0]).revolve(96);
  return marked(M.union([bead, M.sphere(R, 96).trimByPlane([0, 0, 1], 0), BODY(M)]), true, (x, y, z) => Math.abs(Math.hypot(Math.hypot(x, y) - R, z) - BEAD) < 0.15 || z > 0);
};

describe('the seam of a shell on the line where its rim is widest', () => {
  it('leaves what curls under on the body, so that support keeps off what shows', () => {
    const { mesh, piece } = turtle(), r = clearRim(mesh, piece, OPENING, WAYS, SIZES)!;
    expect(r).not.toBeNull();
    expect(r.beforeMm2).toBeGreaterThan(120);
    expect(r.afterMm2).toBeLessThan(0.1 * r.beforeMm2);
    // Only the underside of the bead, nothing is added.
    r.on.forEach((v, t) => { if (v) expect(piece[t]).toBe(1); });
    expect(r.givenMm2).toBeLessThan(SIZES.mostShare * 8000);
    // The same once it is cut along that line.
    expect(marksOf(mesh, edgeLoop(mesh, r.on, { ...E, outMm: 0 })!.points)).toBeLessThan(40);
  });

  it('does nothing where nothing curls under enough to need support', () => {
    const M = engine.Manifold, { mesh, piece } = marked(M.union([M.sphere(30, 96).translate([0, 0, 8]), M.sphere(30, 96).translate([0, 0, -8])]), false, (_x, _y, z) => z > 0);
    expect(clearRim(mesh, piece, OPENING, WAYS, SIZES)).toBeNull();
  });

  it('does nothing for a lid with a flat back, which lies on that without support', () => {
    // Its underside slants in from the edge, flatter than prints without support.
    const M = engine.Manifold, lid = M.union([M.cylinder(14, R, R, 96), M.cylinder(3, R - 6, R, 96).translate([0, 0, -3]), BODY(M)]);
    const { mesh, piece } = marked(lid, false, (x, y, z) => z > 0 || Math.abs(Math.hypot(x, y) - R - 2 * z) < 0.2);
    expect(clearRim(mesh, piece, OPENING, WAYS, SIZES)).toBeNull();
    // It is the flat back that decides: lying on the opening alone, much of it would be touched.
    expect(wayOf(mesh, OPENING, WAYS).skinTouchedMm2).toBeGreaterThan(SIZES.leastMm2);
  });

  it('leaves a wide underside, as of a hat, on its own part', () => {
    const M = engine.Manifold, { mesh, piece } = marked(M.union([M.sphere(34, 96).trimByPlane([0, 0, 1], 0).subtract(M.cylinder(8, 33, 10, 96)), M.cylinder(50, 10, 10, 64).translate([0, 0, -40])]), false, (x, y, z) => z > 0 && Math.hypot(x, y) > 10.05 || z > 20);
    expect(clearRim(mesh, piece, OPENING, WAYS, SIZES)).toBeNull();
    // It is how far the underside goes in that holds it back: laid low, as a tall part is not, it would win much.
    expect(clearRim(mesh, piece, OPENING, { ...WAYS, perMm: 1000 }, SIZES)).toBeNull();
    expect(clearRim(mesh, piece, OPENING, { ...WAYS, perMm: 1000 }, { ...SIZES, reachMm: 40, mostShare: 1, leastMm2: 50 })).not.toBeNull();
  });
});

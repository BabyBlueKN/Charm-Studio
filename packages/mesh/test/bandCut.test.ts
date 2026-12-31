import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { BAND_CUT_SIZES, checkMesh, connect, cutBand, evenLine, loadEngine, MeshError, volume, type Engine, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (m: Manifold) => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };

/** A dome of radius 15 on a disc of radius 20 and 6 thick: the disc beyond the dome is a band round it, with a crease where the two meet. */
const DOME = 15, DISC = 20, THICK = 6;
function domeOnDisc(tilt = 0) {
  const M = engine.Manifold;
  return meshOf(M.union([M.cylinder(THICK, DISC, DISC, 96), M.sphere(DOME, 96).translate([0, 0, THICK]).trimByPlane([0, 0, 1], 0)]).rotate([tilt, 0, 0]).refineToLength(1.5));
}
const crease = (tilt = 0): Vec3[] => Array.from({ length: 90 }, (_, i): Vec3 => {
  const a = (2 * Math.PI * i) / 90, t = (tilt * Math.PI) / 180, x = DOME * Math.cos(a), y = DOME * Math.sin(a);
  return [x, y * Math.cos(t) - THICK * Math.sin(t), y * Math.sin(t) + THICK * Math.cos(t)];
});
/** How far the corners of a mesh lie from the axis, least and most, for those between two heights. */
function radii({ positions: p }: { positions: Float32Array }, low: number, high: number): [number, number] {
  let least = Infinity, most = 0;
  for (let i = 0; i < p.length; i += 3) if (p[i + 2]! > low && p[i + 2]! < high) { const r = Math.hypot(p[i]!, p[i + 1]!); least = Math.min(least, r); most = Math.max(most, r); }
  return [least, most];
}

describe('a band round a part comes off as a ring', () => {
  it('counts distant points in the largest seam gap even when the cut allows them', () => {
    const model = domeOnDisc(), line = crease();
    const usual = cutBand(engine, model, line, [0, 0, 1]);
    const tight = cutBand(engine, model, line, [0, 0, 1], { ...BAND_CUT_SIZES, nearMm: 0.001, farShare: 1 });
    expect(usual.seamOffMm).toBeGreaterThan(0.001);
    expect(tight.seamOffMm).toBeCloseTo(usual.seamOffMm, 6);
  });

  it('the ring lies outside the line, on a lip of the middle, with the gap all round but under the line', () => {
    const model = domeOnDisc(), all = volume(model), cut = cutBand(engine, model, crease(), [0, 0, 1]);
    const [ring, middle] = cut.parts;
    expect(ring.side).toBe(1);
    expect(middle.side).toBe(-1);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
    expect(cut.gates.passed).toBe(true);
    // As worked out by hand: all outside a wall at 15 for 1.2, in to 13.5 over 1.5, and from there leaning in to where the disc ends.
    const { edgeMm: e, lipMm: s, gapMm: g, leanDeg } = BAND_CUT_SIZES, rest = THICK - e - s, end = DOME - s - rest * Math.tan((leanDeg * Math.PI) / 180), cone = (a: number, b: number): number => (a * a + a * b + b * b) / 3;
    const exact = Math.PI * ((DISC ** 2 - DOME ** 2) * e + (DISC ** 2 - cone(DOME, DOME - s)) * s + (DISC ** 2 - cone(DOME - s, end)) * rest);
    expect(ring.volumeMm3).toBeLessThan(exact);
    expect(ring.volumeMm3).toBeGreaterThan(exact - 2 * Math.PI * DOME * THICK * g * 1.6);
    expect(ring.volumeMm3 + middle.volumeMm3).toBeLessThan(all + 1e-3);
    expect(all - ring.volumeMm3 - middle.volumeMm3).toBeLessThan(2 * Math.PI * DOME * THICK * g * 1.6);
    // The hole of the ring where it ends behind, and the plug in it.
    const low = 0.1;
    expect(radii(ring.mesh, -0.1, low)[0]).toBeCloseTo(end + g / Math.cos((leanDeg * Math.PI) / 180), 1);
    expect(radii(middle.mesh, -0.1, low)[1]).toBeCloseTo(end, 1);
    // The seam on the skin is the line.
    expect(cut.seamOffMm).toBeLessThan(0.8);
    // The dome stays whole on the middle, and the ring has none of it.
    expect(radii(middle.mesh, THICK + 1, 100)[1]).toBeGreaterThan(DOME - 1);
    expect(radii(ring.mesh, THICK + 0.3, 100)[1]).toBe(0);
  });

  it('follows a line that is not across the axes', () => {
    const model = domeOnDisc(30), t = Math.PI / 6, cut = cutBand(engine, model, crease(30), [0, -Math.sin(t), Math.cos(t)]);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
    expect(cut.parts[0].volumeMm3).toBeGreaterThan(3800);
    expect(cut.parts[0].volumeMm3).toBeLessThan(4150);
  });

  it('passes straight over a place where the line runs into a groove', () => {
    const hooked = crease().map((q, i): Vec3 => (i >= 20 && i <= 22 ? [q[0] * 0.8, q[1] * 0.8, q[2]] : q)), line = evenLine(hooked, 1, 480, 12, 0.6);
    for (const q of line) expect(Math.hypot(q[0], q[1])).toBeGreaterThan(DOME - 1.5);
    // And no step is left where the place was, which would go down the whole wall: the line turns by a few degrees at each point.
    const turn = (i: number): number => {
      const [p, q, r] = [line[(i + line.length - 1) % line.length]!, line[i]!, line[(i + 1) % line.length]!], u = q.map((v, k) => v - p[k]!), w = r.map((v, k) => v - q[k]!);
      return (Math.acos(Math.min(1, u.reduce((s, v, k) => s + v * w[k]!, 0) / Math.hypot(...u) / Math.hypot(...w))) * 180) / Math.PI;
    };
    expect(Math.max(...line.map((_, i) => turn(i)))).toBeLessThan(12);
    // A line without such a place stays as it is.
    for (const q of evenLine(crease(), 1, 480, 12, 0.6)) expect(Math.hypot(q[0], q[1])).toBeGreaterThan(DOME - 0.05);
  });

  it('refuses a line with nothing of the part outside it', () => {
    const model = domeOnDisc(), wide = crease().map((q): Vec3 => [q[0] * 2, q[1] * 2, q[2]]);
    expect(() => cutBand(engine, model, wide, [0, 0, 1])).toThrow(MeshError);
    expect(() => cutBand(engine, model, crease().slice(0, 3), [0, 0, 1])).toThrow(MeshError);
  });
});

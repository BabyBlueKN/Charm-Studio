/** An eye with a rounded plug behind it (cleanup 6, CX-43). */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutInlay, loadEngine, pegParts, plugsIn, triangleArea, volume, wayOf, type Engine, type TriMesh, type Vec3 } from '../src';
import { TriTree } from '../src/tree';

const D = splitterDefaults, sizes = { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm }, P = D.inlayPlug;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const pick = (part: ReturnType<typeof partOf>, on: (x: number, z: number, y: number) => boolean): Uint8Array => Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => {
  const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + part.positions[3 * part.indices[3 * t + q]! + k]! / 3, 0));
  return Number(c[1]! > 0 && on(c[0]!, c[2]!, c[1]!));
});
const ball = (r = 20) => partOf(engine.Manifold.sphere(r, 96).refineToLength(1));

describe('an eye with a plug', () => {
  it('narrows from its outline to a plug with a flat end, and prints face up on it without support, in every size', () => {
    const part = ball(), shapes: [string, (x: number, z: number) => boolean][] = [
      ['3 mm', (x, z) => Math.hypot(x, z) < 3], ['5 mm', (x, z) => Math.hypot(x, z) < 5], ['7 mm', (x, z) => Math.hypot(x, z) < 7], ['9 mm', (x, z) => Math.hypot(x, z) < 9],
      ['oval', (x, z) => Math.hypot(x / 5, z / 8) < 1], ['corner', (x, z) => Math.abs(x) < 6 && Math.abs(z) < 5],
    ];
    for (const [name, on] of shapes) {
      const chosen = pick(part, on), cut = cutInlay(engine, part, chosen, sizes, P), [eye, body] = cut.parts;
      expect(cut.plugMm, name).toBe(P.deepsMm[0]);
      for (const p of cut.parts) expect(checkMesh(engine, p.mesh), name).toMatchObject({ ready: true, shells: 1 });
      expect(solidOf(eye!.mesh).intersect(solidOf(body!.mesh)).volume(), name).toBeLessThan(1e-3);
      const up = wayOf(eye!.mesh, [0, -1, 0], D.wayUp);
      expect(up.supportMm3, name).toBeLessThan(1);
      expect(up.contactMm2, name).toBeGreaterThan(0.9 * cut.areaMm2);
      // About 70 % as wide, so about half the area.
      expect(cut.share, name).toBeGreaterThan(0.35);
      expect(cut.share, name).toBeLessThan(0.7);
      // The app tells the pegs which parts are seated: it stays in place without one.
      const { joints } = pegParts(engine, cut.parts.map((p) => p.mesh), D.pegs, [0]);
      expect(joints, name).toHaveLength(1);
      expect(joints[0], name).toMatchObject({ pegs: [], why: 'seated' });
      // Straight out, nothing is in its way.
      for (const d of [0.5, 2, 6]) expect(solidOf(eye!.mesh).translate([0, d, 0]).intersect(solidOf(body!.mesh)).volume(), name).toBeLessThan(0.01);
    }
  });

  it('sits in a hole that is deeper and wider than it, and touches only along the edge at the surface', () => {
    const part = ball(), cut = cutInlay(engine, part, pick(part, (x, z) => Math.hypot(x / 6, z / 8) < 1), sizes, P), [eye, body] = cut.parts, { positions: p, indices: x, source } = eye!.mesh, tree = new TriTree(body!.mesh.positions, body!.mesh.indices);
    const back = p.reduce((l, y, i) => (i % 3 === 1 ? Math.min(l, y) : l), Infinity), least = { back: Infinity, slope: Infinity, plug: Infinity }, count = { back: 0, slope: 0, plug: 0 };
    let floor = Infinity;
    body!.mesh.source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) floor = Math.min(floor, body!.mesh.positions[3 * body!.mesh.indices[3 * t + k]! + 1]!); });
    expect(back - floor).toBeCloseTo(sizes.endGapMm, 2);
    for (let t = 0; t < source.length; t++) {
      const size = triangleArea(p, x, t);
      if (source[t]! >= 0 || size < 1e-6) continue;
      const q = [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }) as [Vec3, Vec3, Vec3];
      const faces = ((q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2])) / (2 * size), c = [0, 1, 2].map((k) => (q[0][k]! + q[1][k]! + q[2][k]!) / 3) as Vec3;
      const kind = faces < -0.99 ? 'back' : c[1] < back + P.deepsMm[0]! - 0.01 ? 'plug' : 'slope';
      // Never flatter than 45 degrees: nothing hangs over.
      if (kind === 'slope') expect(faces).toBeGreaterThan(-0.72);
      const far = tree.nearest(...c);
      // Right under the edge, where the two touch, the room only begins.
      if (kind === 'slope' && Math.hypot(c[0] / 6, c[2] / 8) > 0.94) continue;
      least[kind] = Math.min(least[kind], far);
      count[kind]++;
    }
    // No film of the body stays in the hole: a slice through the middle of the slope is one ring, all of it the gap outside the plug.
    const level = back + P.deepsMm[0]! + 1, ring = solidOf(body!.mesh).rotate([90, 0, 0]).slice(level), inside = solidOf(eye!.mesh).rotate([90, 0, 0]).slice(level);
    expect(ring.numContour()).toBe(2);
    expect(ring.intersect(inside.offset(sizes.gapMm, 'Round')).area()).toBeLessThan(0.02);
    expect(Math.min(count.back, count.slope, count.plug)).toBeGreaterThan(10);
    expect(least.back).toBeGreaterThan(sizes.gapMm);
    expect(least.plug).toBeGreaterThan(sizes.gapMm - 0.005);
    expect(least.slope).toBeGreaterThan(sizes.gapMm - 0.02);
  });

  it('has a shorter plug, then the slanted edge, where the body is thin, and is never cut through', () => {
    const plate = (mm: number) => partOf(engine.Manifold.cube([40, mm, 40], true).translate([0, -mm / 2, 0]).refineToLength(1)), eyeOn = (mm: number) => { const part = plate(mm); return cutInlay(engine, part, Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => { const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + part.positions[3 * part.indices[3 * t + q]! + k]! / 3, 0)); return Number(c[1]! > -0.01 && Math.hypot(c[0]!, c[2]!) < 7); }), sizes, P); };
    const thick = eyeOn(8), thin = eyeOn(3.5);
    expect(thick.plugMm).toBe(1.5);
    expect(eyeOn(5).plugMm).toBe(1);
    expect(thin.plugMm).toBeUndefined();
    expect(checkMesh(engine, thick.parts[1]!.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(checkMesh(engine, thin.parts[1]!.mesh).ready).toBe(true);
    // Without a plug asked for (a split kept before), exactly as it was.
    const part = ball(), chosen = pick(part, (x, z) => Math.hypot(x, z) < 7), before = cutInlay(engine, part, chosen, sizes);
    expect(before.plugMm).toBeUndefined();
    expect(before.depthMm).toBe(3);
    expect(volume(before.parts[0]!.mesh)).not.toBeCloseTo(volume(cutInlay(engine, part, chosen, sizes, P).parts[0]!.mesh), 0);
    expect([4, 5, 6, undefined].map(plugsIn)).toEqual([false, false, true, true]);
  });
});

// The eyes of real models (2026-12-22): on each of two, one eye had a tooth of a few points in its outline, and got no plug for it.
it('gives an eye with a small tooth in its outline its plug too', () => {
  const g = engine.Manifold.sphere(20, 128).refineToLength(0.6).getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), part = { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) };
  const on = Uint8Array.from({ length: part.source.length }, (_, t) => {
    const m = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + part.positions[3 * part.indices[3 * t + q]! + k]! / 3, 0));
    return Number(m[1]! > 0 && (Math.hypot(m[0]! / 6, m[2]! / 8) < 1 || (m[0]! > 5 && m[0]! < 7.2 && Math.abs(m[2]! - 0.4 * (m[0]! - 5)) < 0.5)));
  });
  const cut = cutInlay(engine, part, on, { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm }, D.inlayPlug);
  expect(cut.plugMm).toBe(D.inlayPlug.deepsMm[0]);
  for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
});

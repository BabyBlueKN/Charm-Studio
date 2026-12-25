/** Cuts that leave nothing too thin to print (cleanup 14, CX-65): the rim of an eye with a groove round it, and the groove of a shell. */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAlongLoop, CURVE_CUT_SIZES, cutInlay, loadEngine, volume, type Engine, type GrooveSizes, type TriMesh, type Vec3 } from '../src';
import { clearest } from '../src/curveCut';
import { TriTree } from '../src/tree';

const D = splitterDefaults;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** How much of the surface of a part has its other side nearer than `mm`, mm2, where `at` (its middle) is asked for. */
function thin({ positions: p, indices: x }: TriMesh, mm: number, at: (c: Vec3) => boolean = () => true): number {
  const tree = new TriTree(p, x);
  let sum = 0;
  for (let t = 0; t < x.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => p[3 * x[3 * t + k]! + i]!)) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n), mid = a.map((v, k) => (v + b[k]! + c[k]!) / 3) as Vec3;
    if (!(l > 1e-12) || !at(mid)) continue;
    let least = Infinity;
    tree.ray(mid.map((v, k) => v - (1e-4 * n[k]!) / l), n.map((v) => -v / l), (o, d) => { if (o !== t) least = Math.min(least, d); }, mm + 0.01);
    if (least < mm) sum += l / 2;
  }
  return sum;
}

describe('an eye whose edge lies on the far side of a groove round it', () => {
  /** A ball with a round groove 0.9 deep at 6 mm round an eye; the eye goes to 6.8, high on the steep outer side of the groove. */
  const eyed = () => {
    const groove = engine.CrossSection.circle(0.9, 32).translate([6, 0]).revolve(128).rotate([-90, 0, 0]).translate([0, Math.sqrt(400 - 36), 0]);
    const part = partOf(engine.Manifold.sphere(20, 128).subtract(groove).refineToLength(0.6));
    const chosen = Uint8Array.from({ length: part.indices.length / 3 }, (_, t) => { const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + part.positions[3 * part.indices[3 * t + q]! + k]! / 3, 0)); return Number(c[1]! > 0 && Math.hypot(c[0]!, c[2]!) < 6.8); });
    return { part, chosen };
  };
  const sizes = { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm };
  /** Under the groove, not at the edge itself, where every edge ends. */
  const inGroove = (c: Vec3): boolean => { const r = Math.hypot(c[0], c[2]); return r > 5.5 && r < 6.6; };

  it('has a printed line of material left under the groove, where its slope came through before', () => {
    const { part, chosen } = eyed(), before = cutInlay(engine, part, chosen, sizes, D.inlayPlug), after = cutInlay(engine, part, chosen, sizes, { ...D.inlayPlug, skinMm: D.inlaySkinMm });
    expect(thin(before.parts[0]!.mesh, 0.2, inGroove)).toBeGreaterThan(10);
    // Straight down it is a line of 0.42; square to a skin as steep as this one it is less, and nowhere under 0.2.
    expect(thin(after.parts[0]!.mesh, 0.2, inGroove)).toBeLessThan(0.05);
    expect(thin(after.parts[0]!.mesh, 0.3, inGroove)).toBeLessThan(0.1 * thin(before.parts[0]!.mesh, 0.3, inGroove));
    for (const cut of [before, after]) for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(after.plugMm).toBe(before.plugMm);
    // The same skin on the same part: the seam did not move.
    const skin = (cut: typeof after): string => [...new Set(cut.parts[0]!.mesh.source)].sort((a, b) => a - b).join();
    expect(skin(after)).toBe(skin(before));
  });

  it('comes straight out, and has its room beside the straight wall as well', () => {
    const { part, chosen } = eyed(), [eye, body] = cutInlay(engine, part, chosen, sizes, { ...D.inlayPlug, skinMm: D.inlaySkinMm }).parts, e = solidOf(eye!.mesh), b = solidOf(body!.mesh);
    for (const d of [0, 0.5, 2, 6]) expect(e.translate([0, d, 0]).intersect(b).volume()).toBeLessThan(0.01);
    // The upright wall of the eye, asked for all the way down: from where the slope of the room under the edge ends, nothing is nearer than the gap.
    const { positions: p, indices: x, source } = eye!.mesh, tree = new TriTree(body!.mesh.positions, body!.mesh.indices), top = Math.sqrt(400 - 6.8 ** 2) - 0.45;
    const seen: number[][] = [];
    for (let t = 0; t < source.length; t++) if (source[t]! < 0) {
      const q = [0, 1, 2].map((k) => [0, 1, 2].map((i) => p[3 * x[3 * t + k]! + i]!)), ys = q.map((c) => c[1]!);
      if (!q.every((c) => Math.hypot(c[0]!, c[2]!) > 6.6) || Math.max(...ys) - Math.min(...ys) < 0.1) continue;
      for (const [a, b, c] of [[0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], [0.05, 0.05, 0.9], [0.05, 0.9, 0.05], [0.9, 0.05, 0.05]]) { const m = [0, 1, 2].map((k) => a! * q[0]![k]! + b! * q[1]![k]! + c! * q[2]![k]!) as Vec3; seen.push([top - m[1], tree.nearest(...m)]); }
    }
    const lower = seen.filter(([d]) => d! > 0.2).map(([, mm]) => mm!);
    expect(lower.length).toBeGreaterThan(500);
    expect(Math.min(...lower)).toBeGreaterThan(sizes.gapMm - 0.001);
  });
});

describe('the cut through the groove of a shell', () => {
  /** A body (+z) and a shell under it whose rim is a round bead, a groove between them. The line lies on the bead, a little out of the bottom of the groove. */
  const shelled = () => {
    const body = engine.Manifold.cylinder(24, 24, 26, 128).translate([0, 0, 0.6]), bead = engine.CrossSection.circle(5, 48).translate([24, -4]).revolve(128), dome = engine.Manifold.sphere(24, 96).scale([1, 1, 0.6]).trimByPlane([0, 0, -1], 1).translate([0, 0, -1]);
    const part = partOf(engine.Manifold.union([body, bead, dome, engine.Manifold.cylinder(4, 23, 23, 128).translate([0, 0, -2])]).refineToLength(1.5));
    // On the bead, 0.5 out of the bottom of the groove, which is where the wall of the body stands on the bead.
    const loop = Array.from({ length: 200 }, (_, i): Vec3 => { const a = (2 * Math.PI * i) / 200, r = 24.55; return [r * Math.cos(a), r * Math.sin(a), -4 + Math.sqrt(25 - (r - 24) ** 2)]; });
    return { part, loop };
  };
  const sizes = { ...CURVE_CUT_SIZES, ...D.curveCut, madeIsSkin: true, beadMm: D.seamBeadMm }, old: GrooveSizes = D.edgeCut.groove, clean: GrooveSizes = { ...old, ...D.edgeCut.clean };
  const cut = (groove: GrooveSizes) => { const { part, loop } = shelled(); return { part, r: cutAlongLoop(engine, part, loop, sizes, [0, 0, 1], true, groove) }; };

  it('leaves nothing of the rim on the body: no flake, no thread along the line', () => {
    const before = cut(old), after = cut(clean), onBead = (c: Vec3): boolean => Math.hypot(Math.hypot(c[0], c[1]) - 24, c[2] + 4) < 5.02 && Math.hypot(c[0], c[1]) > 24.1;
    expect(thin(before.r.parts[0].mesh, 0.1, onBead)).toBeGreaterThan(5);
    expect(thin(after.r.parts[0].mesh, 0.1, onBead)).toBeLessThan(0.5);
    for (const { part, r } of [before, after]) {
      expect(r.gates.passed).toBe(true);
      for (const p of r.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
      // Nothing appears, and only the room goes.
      const room = volume(part) - volume(r.parts[0].mesh) - volume(r.parts[1].mesh);
      expect(room).toBeGreaterThan(0);
      expect(solidOf(r.parts[0].mesh).intersect(solidOf(r.parts[1].mesh)).volume()).toBeLessThan(1e-3);
    }
  });

  it('goes the way that is clear, turning little, and near the way the groove opens where several are', () => {
    const ways = [-40, -20, 0, 20, 40, 60, 80].map((d) => (d * Math.PI) / 180), n = 40, deg = (list: number[]): number[] => list.map((w) => Math.round((w * 180) / Math.PI));
    const met = Array.from({ length: n }, (_, i) => ways.map((_, k) => (i >= 10 && i < 20 ? (k === 5 ? 0 : 3) : k >= 1 ? 0 : 3))), sizesOf = D.edgeCut.clean.clear;
    const line = deg(clearest(met, ways, met.map(() => 0), sizesOf));
    for (let i = 11; i < 19; i++) expect(line[i]).toBe(60);
    expect(line[30]).toBe(0);
    for (let i = 0; i < n; i++) expect(Math.abs(line[i]! - line[(i + 1) % n]!)).toBeLessThanOrEqual(40);
    // Closed: it is the same line wherever it begins.
    const turned = met.map((_, i) => met[(i + 13) % n]!);
    expect(deg(clearest(turned, ways, met.map(() => 0), sizesOf))).toEqual(line.map((_, i) => line[(i + 13) % n]!));
  });
});

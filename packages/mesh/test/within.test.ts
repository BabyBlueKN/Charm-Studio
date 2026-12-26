/** Colours on a ribbon 1.2 mm wide on a plate, painted with a ragged edge (owner, 2026-12-25: no colour tool worked on the crosses of a lacing). */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { brushWithin, checkMesh, connect, fill, finer, fitted, groovesOf, heal, healFind, healPaint, likeOf, loadEngine, onShape, platesOf, staying, triangleArea, type Engine, type HealMark, type HealPaint, type Plates, type Vec3 } from '@charm-studio/mesh';
import type { Local } from '../src/cut';

const PINK = [250, 190, 205], PURPLE = [180, 110, 200], F = D.fill, T = D.thinShapes, LEAST = F.depthsMm[F.usual]!, R = 0.6;
let engine: Engine, mesh: Local, rgb: Uint8Array, paint: HealPaint, sizes: Parameters<typeof heal>[3];
const known = new Map<string, Plates>(), plates = (least: number, fine = 1): Plates => { const k = `${least}/${fine}`; if (!known.has(k)) known.set(k, platesOf(groovesOf(mesh, finer(F, fine)), least, F)); return known.get(k)!; };
const middle = (m: Local, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
/** On the ribbon: it lies along x on the plate, whose top is at 0. */
const ribbon = ([x, y, z]: Vec3): boolean => z > 0.02 && Math.abs(y) < R + 0.01 && Math.abs(x) < 6.01;
const pink = (m: Local, t: number): boolean => { const s = Math.max(m.source[t]!, likeOf(m.source[t]!)); return Math.abs(rgb[3 * s + 1]! - PINK[1]!) < 12; };
/** The share of the ribbon between two places that is not pink, and how much of the plate is. */
function wrong(m: Local, from = -5, to = 5): { ribbon: number; plate: number } {
  let all = 0, not = 0, plate = 0;
  for (let t = 0; t < m.source.length; t++) { const q = middle(m, t), a = triangleArea(m.positions, m.indices, t); if (q[2] < -0.5) continue; if (ribbon(q)) { if (q[0] > from && q[0] < to) { all += a; if (!pink(m, t)) not += a; } } else if (pink(m, t)) plate += a; }
  return { ribbon: not / all, plate };
}
beforeAll(async () => {
  engine = await loadEngine();
  const { Manifold } = engine, plate = Manifold.cube([40, 40, 3], true).translate([0, 0, -1.5]), rod = Manifold.cylinder(12, R, R, 24, true).rotate([0, 90, 0]).translate([0, 0, 0.1]), g = Manifold.union([plate, rod]).refineToLength(0.35).getMesh();
  mesh = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }) as Local;
  const n = mesh.source.length;
  rgb = new Uint8Array(3 * n);
  // The colour runs over the edge in bites, on both sides of the foot.
  for (let t = 0; t < n; t++) { const q = middle(mesh, t), edge = 0.42 + 0.2 * Math.sin(5 * q[0]) * Math.sign(q[1]); rgb.set(q[2] > -0.5 && Math.abs(q[0]) < 6 && Math.abs(q[1]) < edge ? PINK : PURPLE, 3 * t); }
  sizes = { ...D.heal, lines: D.colourLines, picture: D.alongPicture, mostColours: D.filaments.most };
  paint = healPaint(mesh, { rgb, mixed: null }, sizes);
});
const colour = (of: number[]): number => paint.colours.find((c) => Math.abs(c.rgb[1]! - of[1]!) < 12)!.triangle;
const foot: Vec3 = [2.2, 0.55, 0.3];

describe('a ribbon with a ragged colour edge', () => {
  it('starts wrong', () => { expect(wrong(mesh).ribbon).toBeGreaterThan(0.15); });
  it('Patch: a bite that runs into the plate takes the colour of the ribbon, up to its foot', () => {
    const click: HealMark = { lines: [[foot]] };
    expect(healFind(mesh, paint, click, sizes)).toEqual({ ok: false, why: 'large' });
    const mark = onShape(mesh, paint, click, LEAST, plates, F, T, D.heal.mostMm2)!;
    expect(mark).toMatchObject({ fine: T.fine });
    const now = fill(mesh, paint, mark, plates(mark.fill!, mark.fine), finer(F, mark.fine), D.colourLines);
    if (!now.ok) throw new Error(now.why);
    expect(wrong(now.mesh).ribbon).toBeLessThan(0.04);
    expect(wrong(now.mesh).plate).toBeLessThan(1.5);
    expect(checkMesh(engine, now.mesh).issues).toEqual([]);
    // A colour chosen for the bite is not for the whole ribbon.
    expect(onShape(mesh, paint, { ...click, to: colour(PURPLE) }, LEAST, plates, F, T, D.heal.mostMm2)).toBeNull();
    expect(onShape(mesh, paint, { ...click, to: colour(PINK) }, LEAST, plates, F, T, D.heal.mostMm2)).toMatchObject({ to: colour(PINK) });
    // Right skin is no bite: the plate itself is too large to be one.
    expect(onShape(mesh, paint, { lines: [[[0, 6, 0]]] }, LEAST, plates, F, T, D.heal.mostMm2)).toBeNull();
  });
  it('Stripe: looks finer on it, and as before on the wide plate', () => {
    const mark = fitted(mesh, { lines: [[[0, 0, 0.7]]], fill: LEAST, to: colour(PINK) }, plates, F, T), wide: HealMark = { lines: [[[0, 8, 0]]], fill: LEAST };
    expect(mark.fine).toBe(T.fine);
    expect(fitted(mesh, wide, plates, F, T)).toEqual(wide);
    const now = fill(mesh, paint, mark, plates(mark.fill!, mark.fine), finer(F, mark.fine), D.colourLines);
    if (!now.ok) throw new Error(now.why);
    expect(wrong(now.mesh).ribbon).toBeLessThan(0.04);
  });
  it('Brush: three times as wide as the ribbon it paints that only, and only as far as the stroke goes', () => {
    const line = Array.from({ length: 13 }, (_, i): Vec3 => [-3 + i / 2, 0, 0.7]), stroke: HealMark = { lines: [line], radiusMm: 1.8, eye: [0, 0, 100], to: colour(PINK) };
    const mark = staying(mesh, stroke, LEAST, plates, F, T, D.heal.mostMm2)!, now = brushWithin(mesh, paint, mark, plates(mark.fill!, mark.fine), finer(F, mark.fine), D.colourLines, D.alongPicture.stepMm, D.heal.mostMm2);
    if (!now.ok) throw new Error(now.why);
    expect(wrong(now.mesh, -4, 4).ribbon).toBeLessThan(0.04);
    expect(wrong(now.mesh).plate).toBeLessThan(1.5);
    expect(checkMesh(engine, now.mesh).issues).toEqual([]);
    let beyond = 0;
    now.mesh.source.forEach((s, t) => { if (s < -1 && Math.abs(middle(now.mesh, t)[0]) > 5) beyond++; });
    expect(beyond).toBe(0);
    // Without: as wide as it is, over the plate beside it.
    const plain = heal(mesh, paint, { ...stroke, lines: [line.map(([x]): Vec3 => [x, 1.4, 0])] }, sizes);
    if (!plain.ok) throw new Error(plain.why);
    expect(wrong(plain.mesh).plate).toBeGreaterThan(8);
  });
  it('Brush: a stroke that comes in over the plate stays on the ribbon as well', () => {
    const stroke: HealMark = { lines: [[[-4, -2.7, 0], [-4, 0, 0.7], [4, 0, 0.7]]], radiusMm: 1.8, eye: [0, 0, 100], to: colour(PINK) }, mark = staying(mesh, stroke, LEAST, plates, F, T, D.heal.mostMm2)!;
    expect(mark).not.toBeNull();
    const now = brushWithin(mesh, paint, mark, plates(mark.fill!, mark.fine), finer(F, mark.fine), D.colourLines, D.alongPicture.stepMm, D.heal.mostMm2);
    if (!now.ok) throw new Error(now.why);
    expect(wrong(now.mesh).plate).toBeLessThan(1.5);
  });
  it('Brush: where the shape has no edge near, it paints as wide as it is', () => {
    expect(staying(mesh, { lines: [[[-3, 7, 0], [3, 7, 0]]], radiusMm: 1, eye: [0, 0, 100] }, LEAST, plates, F, T, D.heal.mostMm2)).toBeNull();
  });
});

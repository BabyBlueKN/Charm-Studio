/** Colours on a ribbon 1.2 mm wide on a plate, painted with a ragged edge (owner, 2026-12-25: no colour tool worked on the crosses of a lacing). */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { brushWithin, checkMesh, connect, fill, finer, fitted, groovesOf, heal, healFind, healPaint, inPattern, likeOf, loadEngine, onShape, platesOf, platesOn, shapesOf, sizesFor, staying, triangleArea, type Engine, type HealMark, type HealPaint, type Plates, type Vec3 } from '@charm-studio/mesh';
import type { Local } from '../src/cut';

const PINK = [250, 190, 205], PURPLE = [180, 110, 200], F = D.fill, T = D.thinShapes, LEAST = F.depthsMm[F.usual]!, R = 0.6;
let engine: Engine, mesh: Local, rgb: Uint8Array, paint: HealPaint, sizes: Parameters<typeof heal>[3];
const known = new Map<string, Plates>(), plates = (least: number, fine = 1, raised = false): Plates => { const k = `${least}/${fine}/${raised}`; if (!known.has(k)) { const g = groovesOf(mesh, finer(F, fine)); known.set(k, raised ? shapesOf(g, least) : platesOf(g, least, F)); } return known.get(k)!; };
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
    const now = fill(mesh, paint, mark, platesOn(mark, plates), sizesFor(F, mark), D.colourLines);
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
    const now = fill(mesh, paint, mark, platesOn(mark, plates), sizesFor(F, mark), D.colourLines);
    if (!now.ok) throw new Error(now.why);
    expect(wrong(now.mesh).ribbon).toBeLessThan(0.04);
  });
  it('Brush: three times as wide as the ribbon it paints that only, and only as far as the stroke goes', () => {
    const line = Array.from({ length: 13 }, (_, i): Vec3 => [-3 + i / 2, 0, 0.7]), stroke: HealMark = { lines: [line], radiusMm: 1.8, eye: [0, 0, 100], to: colour(PINK) };
    const mark = staying(mesh, stroke, LEAST, plates, F, T, D.heal.mostMm2)!, now = brushWithin(mesh, paint, mark, platesOn(mark, plates), sizesFor(F, mark), D.colourLines, D.alongPicture.stepMm, D.heal.mostMm2);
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
    const now = brushWithin(mesh, paint, mark, platesOn(mark, plates), sizesFor(F, mark), D.colourLines, D.alongPicture.stepMm, D.heal.mostMm2);
    if (!now.ok) throw new Error(now.why);
    expect(wrong(now.mesh).plate).toBeLessThan(1.5);
  });
  it('Brush: where the shape has no edge near, it paints as wide as it is', () => {
    expect(staying(mesh, { lines: [[[-3, 7, 0], [3, 7, 0]]], radiusMm: 1, eye: [0, 0, 100] }, LEAST, plates, F, T, D.heal.mostMm2)).toBeNull();
  });
});

/** A sheet of even triangles, as made models have them, as high as told and closed below. */
function sheetOf(height: (x: number, y: number) => number, step: number, n = 90): Local {
  const half = (n * step) / 2;
  const p: number[] = [], x: number[] = [], id = (i: number, j: number, low: number): number => low * (n + 1) ** 2 + i * (n + 1) + j;
  for (const low of [0, 1]) for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const a = i * step - half, b = j * step - half; p.push(a, b, low ? -3 : height(a, b)); }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const [a, b, c, d] = [id(i, j, 0), id(i + 1, j, 0), id(i + 1, j + 1, 0), id(i, j + 1, 0)], u = (n + 1) ** 2; x.push(...((i + j) % 2 ? [a, b, c, a, c, d] : [a, b, d, b, c, d]), ...[a, c, b, a, d, c].map((v) => v + u)); }
  for (let i = 0; i < n; i++) for (const [a, b] of [[id(i, 0, 0), id(i + 1, 0, 0)], [id(i + 1, n, 0), id(i, n, 0)], [id(0, i + 1, 0), id(0, i, 0)], [id(n, i, 0), id(n, i + 1, 0)]] as const) { const u = (n + 1) ** 2; x.push(a, a + u, b, b, a + u, b + u); }
  return connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) }) as Local;
}

describe('crossed ribbons painted beside where they are (CX-83)', () => {
  // One of 1.1 mm goes over another, both in a shallow bed, and the paint of both lies 0.35 mm too high.
  const A = 0.55, turn = Math.PI / 5, along = (s: number): [number, number] => [Math.cos(s * turn), Math.sin(s * turn)], off = (s: number, x: number, y: number): number => Math.abs(-along(s)[1] * x + along(s)[0] * y), far = (s: number, x: number, y: number): number => Math.abs(along(s)[0] * x + along(s)[1] * y);
  let lace: Local, dots: Uint8Array, its: HealPaint;
  const kept = new Map<string, Plates>(), by = (least: number, fine = 1, raised = false): Plates => { const k = `${least}/${fine}/${raised}`; if (!kept.has(k)) { const g = groovesOf(lace, finer(F, fine)); kept.set(k, raised ? shapesOf(g, least) : platesOf(g, least, F)); } return kept.get(k)!; };
  const isPink = (m: Local, t: number): boolean => { const s = Math.max(m.source[t]!, likeOf(m.source[t]!)); return Math.abs(dots[3 * s + 1]! - PINK[1]!) < 12; };
  /** Which it is on: the ribbon over (1), under it to the right (2) or left (3), or none (0), clear of the edges by 0.12 mm; -1 near those. */
  const where = ([x, y, z]: Vec3): number => { if (z < -0.5) return -1; for (const s of [1, -1]) if (off(s, x, y) < A - 0.12 && far(s, x, y) < 3.4 && z > 0.1) return s > 0 ? 1 : off(1, x, y) < A + 0.3 ? -1 : x > 0 ? 2 : 3; return [1, -1].some((s) => off(s, x, y) < A + 0.15 && far(s, x, y) < 4.3) ? -1 : 0; };
  const count = (m: Local): { pink: number; all: number }[] => { const out = [0, 1, 2, 3].map(() => ({ pink: 0, all: 0 })); for (let t = 0; t < m.source.length; t++) { const w = where(middle(m, t)); if (w < 0) continue; const a = triangleArea(m.positions, m.indices, t); out[w]!.all += a; if (isPink(m, t)) out[w]!.pink += a; } return out; };
  const over: Vec3 = [0, 0, 0.95], right: Vec3 = [2.2 * Math.cos(turn), -2.2 * Math.sin(turn), 0.55];
  const own = (m: Local, mark: HealMark): Local => { const r = mark.radiusMm ? brushWithin(m, its, mark, platesOn(mark, by), sizesFor(F, mark), D.colourLines, D.alongPicture.stepMm, D.heal.mostMm2) : fill(m, its, mark, platesOn(mark, by), sizesFor(F, mark), D.colourLines); if (!r.ok) throw new Error(r.why); return r.mesh; };
  beforeAll(() => {
    // A sheet with the ribbons on it.
    const height = (x: number, y: number): number => Math.max(0, ...[1, -1].map((s) => (off(s, x, y) < A && far(s, x, y) < 3.6 ? Math.sqrt(A * A - off(s, x, y) ** 2) + (s > 0 ? 0.4 : 0) : 0)));
    lace = sheetOf(height, 0.16);
    dots = new Uint8Array(3 * lace.source.length);
    for (let t = 0; t < lace.source.length; t++) { const [x, y, z] = middle(lace, t); dots.set(z > -0.5 && [1, -1].some((s) => off(s, x, y - 0.35) < A && far(s, x, y - 0.35) < 3.5) ? PINK : PURPLE, 3 * t); }
    its = healPaint(lace, { rgb: dots, mixed: null }, sizes);
  });
  it('starts wrong', () => { for (const w of [1, 2, 3]) { const c = count(lace)[w]!; expect(c.pink / c.all).toBeLessThan(0.85); } });
  it('Stripe: the ribbon that goes under takes its own colour, and does not run out over its end', () => {
    const mark = fitted(lace, { lines: [[right]], fill: LEAST }, by, F, T), now = own(lace, mark), c = count(now), was = count(lace);
    expect(mark.raised).toEqual(T.raised);
    expect(c[2]!.pink / c[2]!.all).toBeGreaterThan(0.99);
    for (const w of [0, 1, 3]) expect(Math.abs(c[w]!.pink - was[w]!.pink)).toBeLessThan(0.1);
    expect(checkMesh(engine, now).issues).toEqual([]);
  });
  it('Patch: a click on a ribbon cleans it, and the lacing stays', () => {
    const click: HealMark = { lines: [[over]] }, r = healFind(lace, its, click, sizes);
    if (!r.ok) throw new Error(r.why);
    const mark = inPattern(lace, its, click, r, LEAST, by, F, T)!, c = count(own(lace, mark));
    expect(c[1]!.pink / c[1]!.all).toBeGreaterThan(0.99);
    expect(c[2]!.pink).toBeCloseTo(count(lace)[2]!.pink, 1);
    // With a colour chosen it is the patch that is meant.
    expect(inPattern(lace, its, { ...click, to: 0 }, r, LEAST, by, F, T)).toBeNull();
    // A patch that is no larger than the shape it is on is a spot, and goes as before.
    expect(inPattern(lace, its, click, { ...r, mm2: 3 }, LEAST, by, F, T)).toBeNull();
  });
  it('Patch: a ribbon beside others that were cleaned before is cleaned as well, and the lacing stays', () => {
    let m = lace;
    for (const spot of [right, [-right[0], -right[1], right[2]] as Vec3, over]) {
      const click: HealMark = { lines: [[spot]] }, r = healFind(m, its, click, sizes), mark = r.ok ? inPattern(m, its, click, r, LEAST, by, F, T) : onShape(m, its, click, LEAST, by, F, T, D.heal.mostMm2);
      expect(mark).toMatchObject({ raised: T.raised });
      m = own(m, mark!);
    }
    const c = count(m);
    for (const w of [1, 2, 3]) expect(c[w]!.pink / c[w]!.all).toBeGreaterThan(0.98);
  });
  it('Brush: a stroke along the middle paints the ribbon to its edge', () => {
    const line = [-3, -1.5, 0, 1.5, 3].map((d): Vec3 => [d * along(1)[0], d * along(1)[1], 0.95]), pink = its.colours.find((c) => Math.abs(c.rgb[1]! - PINK[1]!) < 12)!.triangle;
    const mark = staying(lace, { lines: [line], radiusMm: 0.7, eye: [0, 0, 100], to: pink }, LEAST, by, F, T, D.heal.mostMm2)!, c = count(own(lace, mark));
    expect(mark.raised).toEqual(T.raised);
    expect(c[1]!.pink / c[1]!.all).toBeGreaterThan(0.99);
    expect(c[0]!.pink).toBeCloseTo(count(lace)[0]!.pink, 1);
  });
});

describe('a smudge over short strands (review of CX-83)', () => {
  const YELLOW = [240, 200, 60], BROWN = [90, 50, 30], W = 1.6;
  it.each([[4, 2.14, 0, 1], [4, 1.8, 0.12, 1], [6, 3.2, 0, 1], [6, 2.6, 0.15, 1], [10, 3.2, 0, 1], [30, 2.6, 0, 1], [6, 2, 0, 2]])('strands of %f mm, a smudge of %f mm: Patch takes it off and fills no strand', (long, r, ragged, tall) => {
    const height = (x: number, y: number): number => { const v = y - Math.round(y / W) * W, end = 1 - Math.min(1, (long / 2 - Math.abs(x - Math.round(x / long) * long)) / 0.4); return Math.sqrt(Math.max(0, (W / 2) ** 2 - v * v)) * Math.sqrt(Math.max(0, 1 - end * end)); };
    const m = sheetOf(height, 0.2), c = new Uint8Array(3 * m.source.length), yellow = (n: Local): number => { let mm2 = 0; n.source.forEach((s, t) => { if (c[3 * Math.max(s, likeOf(s)) + 1]! > 150) mm2 += triangleArea(n.positions, n.indices, t); }); return mm2; };
    m.source.forEach((_, t) => { const [x, y, z] = middle(m, t); c.set(z > -0.5 && Math.hypot(x * Math.sqrt(tall), y / Math.sqrt(tall)) < r * (1 + ragged * Math.sin(5 * Math.atan2(y, x))) ? YELLOW : BROWN, 3 * t); });
    const p = healPaint(m, { rgb: c, mixed: null }, sizes), by = new Map<string, Plates>(), of = (least: number, fine = 1, raised = false): Plates => { const k = `${least}/${fine}/${raised}`; if (!by.has(k)) { const g = groovesOf(m, finer(F, fine)); by.set(k, raised ? shapesOf(g, least) : platesOf(g, least, F)); } return by.get(k)!; };
    const click: HealMark = { lines: [[[0, 0, height(0, 0)]]] }, found = healFind(m, p, click, sizes);
    if (!found.ok) throw new Error(found.why);
    expect(inPattern(m, p, click, found, LEAST, of, F, T)).toBeNull();
    const now = heal(m, p, click, sizes);
    if (!now.ok) throw new Error(now.why);
    expect(yellow(m)).toBeGreaterThan(9);
    expect(yellow(now.mesh)).toBeLessThan(0.02 * yellow(m));
  });
});

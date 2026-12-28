import { crossings } from '../src/crossings';
import { plugPores } from '../src/pores';
import type { Manifold } from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { smallGapDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, neighboursOf, loadEngine, smallGaps, TriTree, likeOf, MeshError, type TriMesh, type Engine } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

function fixture(solid: Manifold, limit = Infinity) {
  const raw = solid.getMesh();
  const mesh = connect({ positions: Float32Array.from(raw.vertProperties), indices: raw.triVerts });
  const chosen = Uint8Array.from(mesh.source, (_, t) => Number([0, 1, 2].every(k => Math.abs(mesh.positions[3 * mesh.indices[3 * t + k]! + 1]!) < limit) && [0, 1, 2].some(k => mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! > 0)));
  const stays = chosen.map((yes, t) => Number(yes && [0, 1, 2].every(k => mesh.positions[3 * mesh.indices[3 * t + k]!]! < 0)));
  return { mesh, chosen, stays };
}

function arm(height = 4, foldY = 4) {
  const box = engine.Manifold.cube;
  const body = box([40, 30, 8], true).translate([0, 0, -4]);
  const limb = box([20, 4, height], true).translate([0, 0, height / 2]);
  const fold = box([26, 1, 3], true).translate([0, foldY, 1.5]);
  return fixture(body.add(limb).add(fold).add(fold.translate([0, 1.5, 0])), 2.1);
}

it('opens air under the arm while keeping the sleeve end attached', () => {
  const { mesh, chosen, stays } = arm();
  const result = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays });
  expect(checkMesh(engine, result.mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
  expect(air(mesh)(0, 0).roof).toBe(Infinity);
  expect(air(result.mesh)(0, 0).roof).toBeCloseTo(smallGapDefaults.gapMm + smallGapDefaults.marginMm, 2);
});

// A vertical section through a closed solid. Consecutive exit and entry heights
// are an independent measure of air, including places between mesh vertices.
function air(mesh: TriMesh) {
  const tree = new TriTree(mesh.positions, mesh.indices);
  return (x: number, y: number) => {
    let floor = Infinity, roof = Infinity;
    tree.ray([x, y, -12], [0, 0, 1], (_, d, sign) => {
      if (sign > 0) floor = Math.min(floor, d - 12);
      else if (d > 11) roof = Math.min(roof, d - 12);
    });
    return { floor, roof };
  };
}

/** The code of the refusal, or `none`. */
const refusal = (run: () => unknown): string => { try { run(); } catch (e) { return e instanceof MeshError ? e.code : String(e); } return 'none'; };

/** One closed solid; the body keeps its points and every colour stays on its own side. Below a flat thing the air is even away from the joint. */
function verify(input: ReturnType<typeof fixture>, result: ReturnType<typeof smallGaps>, gap: number) {
  const { mesh: before, chosen } = input, { mesh } = result, p = mesh.positions;
  expect(checkMesh(engine, mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
  chosen.forEach((yes, t) => { if (!yes) for (const v of before.indices.slice(3 * t, 3 * t + 3)) expect(p.slice(3 * v, 3 * v + 3)).toEqual(before.positions.slice(3 * v, 3 * v + 3)); });
  const joint = new TriTree(p, Uint32Array.from(result.attachment.flatMap(([a, b]) => [a, b, b]))), measure = air(mesh);
  let samples = 0;
  mesh.source.forEach((from, t) => {
    const donor = from < 0 ? likeOf(from) : before.source!.indexOf(from);
    expect(chosen[donor]).toBe(result.chosen[t]);
    if (before.shown) expect(mesh.shown![t]! < 0 ? likeOf(mesh.shown![t]!) : mesh.shown![t]).toBe(before.shown[donor]);
    if (from >= 0 || result.chosen[t]) return;
    const mid = [0, 1, 2].map(k => [0, 1, 2].reduce((sum, c) => sum + p[3 * mesh.indices[3 * t + c]! + k]! / 3, 0)) as [number, number, number];
    expect(mid[2]).toBeCloseTo(0, 4);
    if (joint.nearest(...mid, 9) < smallGapDefaults.jointMm) return;
    const { floor, roof } = measure(mid[0], mid[1]);
    expect(roof - floor).toBeGreaterThanOrEqual(gap);
    expect(roof - floor).toBeLessThanOrEqual(gap + 2 * smallGapDefaults.marginMm);
    samples++;
  });
  expect(samples).toBeGreaterThan(0);
}

it('preserves both narrow folds and all old paint', () => {
  const input = arm();
  const mesh = { ...input.mesh, shown: input.mesh.source.map(i => i + 1000) };
  const before = structuredClone(mesh);
  expect(air(mesh)(0, 0).roof).toBe(Infinity);
  const result = smallGaps(mesh, input.chosen, smallGapDefaults, { triangles: input.stays });
  verify({ ...input, mesh }, result, smallGapDefaults.gapMm);
  expect(mesh).toEqual(before);
  expect(air(result.mesh)(0, 4.75).floor).toBeCloseTo(0);
});

it('opens under a round ball at a chosen edge, with a different gap', () => {
  const body = engine.Manifold.cube([30, 30, 8], true).translate([0, 0, -4]);
  const input = fixture(body.add(engine.Manifold.sphere(5, 16).translate([0, 0, 3])));
  const { mesh, chosen } = input;
  const guess = smallGaps(mesh, chosen, smallGapDefaults);
  expect(guess.confidence).toBe('low');
  const edge = guess.attachment[0]!;
  const result = smallGaps(mesh, chosen, { ...smallGapDefaults, gapMm: 0.75 }, { edge });
  expect(result.attachment).toContainEqual(edge);
  verify(input, result, 0.75);
});

function braid() {
  const box = engine.Manifold.cube;
  const body = box([40, 20, 8], true).translate([0, 0, -4]);
  const strand = box([26, 5, 3], true).translate([0, 0, 5.5]);
  const join = box([5, 5, 4], true).translate([-10.5, 0, 2]);
  const touch = box([2, 2, 4], true).translate([0, 0, 2]);
  return fixture(body.add(strand).add(join).add(touch).add(touch.translate([10, 0, 0])));
}

it('finds the broad root and opens two separate contacts under a braid', () => {
  const input = braid();
  const result = smallGaps(input.mesh, input.chosen, smallGapDefaults);
  expect(result).toMatchObject({ confidence: 'medium', contacts: 2 });
  verify(input, result, smallGapDefaults.gapMm);
  for (const [i] of result.attachment) {
    expect(input.mesh.positions[3 * i]).toBeLessThan(0);
    expect(result.mesh.positions.slice(3 * i, 3 * i + 3)).toEqual(input.mesh.positions.slice(3 * i, 3 * i + 3));
  }
  expect(air(result.mesh)(-10, 0).roof).toBe(Infinity);
});

it('refuses thin material, a missing joint or a whole-model choice without editing the input', () => {
  const { mesh, chosen, stays } = arm(0.2);
  const before = structuredClone(mesh);
  expect(() => smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays })).toThrow(/thin/);
  expect(() => smallGaps(mesh, chosen, smallGapDefaults, { edge: [0, 0] })).toThrow(/attachment/);
  expect(() => smallGaps(mesh, chosen.map(() => 1), smallGapDefaults)).toThrow(/attachment/);
  expect(mesh).toEqual(before);
});

it('leaves the whole input alone when a fold blocks the opening', () => {
  const { mesh, chosen, stays } = arm(4, 2.8);
  const before = structuredClone(mesh);
  expect(() => smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays })).toThrow(/no room|too far/);
  expect(mesh).toEqual(before);
});

it('continues a curved shoulder across the hidden skin and keeps a band at a short edge', () => {
  const cylinder = engine.Manifold.cylinder;
  const body = cylinder(6, 12, 12, 64).translate([0, 0, -6]);
  const { mesh, chosen } = fixture(body.add(cylinder(4, 4, 4, 64)));
  // Give the surrounding annulus a uniform slope towards its inner rim.
  for (let i = 0; i < mesh.positions.length; i += 3) {
    if (mesh.positions[i + 2] === 0 && Math.hypot(mesh.positions[i]!, mesh.positions[i + 1]!) > 8) mesh.positions[i + 2] = -1;
  }
  const result = smallGaps(mesh, chosen, smallGapDefaults);
  expect(result.attachment.length).toBeGreaterThan(1);
  expect(checkMesh(engine, result.mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
  const measure = air(result.mesh);
  for (const x of [0.01, 1, 2, 3]) {
    const { floor, roof } = measure(x, 0.03);
    // The fill bulges on with the slope beside it, at least half as far as the full curve.
    expect(floor).toBeGreaterThan((16 - x * x) / 128 - 0.01);
    expect(floor).toBeLessThan((16 - x * x) / 64 + 0.05);
    expect(roof - floor).toBeGreaterThanOrEqual(smallGapDefaults.gapMm);
    expect(roof - floor).toBeLessThanOrEqual(smallGapDefaults.gapMm + 3 * smallGapDefaults.marginMm);
  }
});

it.each([[0.4, 1], [0.55, 2]] as const)('frees a winding strip at %s mm over folds of frequency %s', (gapMm, frequency) => {
  const box = engine.Manifold.cube;
  const body = box([38, 6, 2], true).translate([0, 0, -1]);
  const strip = box([36, 4, 3], true).translate([0, 0, 1.5]);
  const { mesh, chosen } = fixture(body.add(strip).refineToLength(0.24));
  const stays = chosen.map((yes, t) => Number(yes && [0, 1, 2].every(k => mesh.positions[3 * mesh.indices[3 * t + k]!]! < -17)));
  const { positions: p } = mesh;
  let rim = 0;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!;
    if (!p[i + 2] && ((Math.abs(y) === 2 && Math.abs(x) <= 18) || (Math.abs(x) === 18 && Math.abs(y) <= 2))) rim++;
    p[i + 1] = y + 2.5 * Math.sin(x / 4);
    p[i + 2]! += Math.sin(x / 3) + (frequency === 1 ? 0.5 : 0.35) * Math.cos(frequency * y);
  }
  expect(rim).toBeGreaterThanOrEqual(300);
  const result = smallGaps(mesh, chosen, { ...smallGapDefaults, gapMm }, { triangles: stays });
  expect(checkMesh(engine, result.mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
  const tree = new TriTree(result.mesh.positions, result.mesh.indices);
  for (let x = -13; x <= 17; x += 1.5) for (const y of [-1.2, 0, 1.2]) {
    const heights: number[] = [];
    tree.ray([x, y + 2.5 * Math.sin(x / 4), -12], [0, 0, 1], (_, d) => heights.push(d));
    heights.sort((a, b) => a - b);
    expect(heights).toHaveLength(4);
    expect(heights[2]! - heights[1]!).toBeGreaterThanOrEqual(gapMm);
  }
  if (frequency === 1) return;
  const out = result.mesh, near = neighboursOf(out.indices, out.positions.length / 3);
  const normal = (m: TriMesh, t: number) => {
    const [a, b, c] = Array.from(m.indices.slice(3 * t, 3 * t + 3), v => 3 * v) as [number, number, number];
    const u = [0, 1, 2].map(k => m.positions[b + k]! - m.positions[a + k]!);
    const v = [0, 1, 2].map(k => m.positions[c + k]! - m.positions[a + k]!);
    const n = u.map((_, k) => u[(k + 1) % 3]! * v[(k + 2) % 3]! - u[(k + 2) % 3]! * v[(k + 1) % 3]!);
    return n.map(x => x / Math.hypot(...n));
  };
  const cosine = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i]!, 0);
  let worst = 1, checked = 0;
  for (let i = 0; i < near.length; i++) {
    const t = Math.floor(i / 3), u = near[i]!, v = 3 * out.indices[i]!;
    if (result.chosen[t] || result.chosen[u] || out.source[t]! < 0 || out.source[u]! < 0) continue;
    const x = p[v]!, y = p[v + 1]! - 2.5 * Math.sin(x / 4);
    if (Math.abs(x) > 18 || Math.abs(y) > 2.6 || p[v + 2]! < -2) continue;
    if (cosine(normal(mesh, out.source[t]!), normal(mesh, out.source[u]!)) < Math.cos(10 * Math.PI / 180)) continue;
    checked++;
    worst = Math.min(worst, cosine(normal(out, t), normal(out, u)));
  }
  expect(checked).toBeGreaterThan(300);
  expect(Math.acos(worst) * 180 / Math.PI).toBeLessThanOrEqual(35);
});

it('refuses a plate that is thin once the detail is off, without changing the model', () => {
  const box = engine.Manifold.cube;
  const base = box([16, 12, 0.6], true).translate([0, 0, -0.3]);
  const detail = box([12, 4, 3], true).translate([0, 0, 1.5]);
  const { mesh, chosen } = fixture(base.add(detail).refineToLength(0.35));
  const stays = chosen.map((yes, t) => Number(yes && [0, 1, 2].every(k => mesh.positions[3 * mesh.indices[3 * t + k]!]! < -4)));
  const before = structuredClone(mesh), sizes = { ...smallGapDefaults, gapMm: 0.4 };
  expect(() => smallGaps(mesh, chosen, sizes, { triangles: stays })).toThrow(/thin/);
  expect(mesh).toEqual(before);
});
it('keeps the height of a raised rib to within 0.6 mm of the contact', () => {
  const box = engine.Manifold.cube;
  const base = box([14, 7, 2], true).translate([0, 0, -1]);
  const detail = box([12, 4, 3], true).translate([0, 0, 1.5]);
  const { mesh, chosen } = fixture(base.add(detail).refineToLength(0.22));
  const stays = chosen.map((yes, t) => Number(yes && [0, 1, 2].every(k => mesh.positions[3 * mesh.indices[3 * t + k]!]! < -4)));
  const p = mesh.positions, rib: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 2]! < 0) continue;
    const h = 0.5 * Math.max(0, 1 - Math.abs(p[i]!) / 0.8);
    if (h && p[i + 1]! >= 2.6 && p[i + 1]! < 2.9) rib.push(i);
    p[i + 2]! += h;
  }
  expect(rib.length).toBeGreaterThan(0);
  const before = p.slice();
  const result = smallGaps(mesh, chosen, { ...smallGapDefaults, gapMm: 0.4 }, { triangles: stays });
  for (const i of rib) expect(result.mesh.positions.slice(i, i + 3)).toEqual(before.slice(i, i + 3));
});

it('allows a crossing between untouched folds and leaves the same pair in place', () => {
  const { mesh, chosen, stays } = arm();
  const p = mesh.positions;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 2] === 3 && p[i + 1]! > 4.5) p[i + 1]! -= 1.2;
  }
  const before = crossings(p, mesh.indices);
  expect(before.length).toBeGreaterThan(0);
  const result = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays });
  expect(crossings(result.mesh.positions, result.mesh.indices).map(c => c.depthMm)).toEqual(before.map(c => c.depthMm));
});

it('keeps both an end and a held object joined and opens only the remaining contact', () => {
  const { mesh, chosen } = braid();
  const pins = chosen.map((yes, t) => Number(yes && [0, 1, 2].some(k => {
    const v = 3 * mesh.indices[3 * t + k]!;
    return mesh.positions[v + 2] === 0 && Math.abs(mesh.positions[v]!) > 5;
  })));
  const result = smallGaps(mesh, chosen, smallGapDefaults, { triangles: pins });
  expect(result.contacts).toBe(1);
  const measure = air(result.mesh);
  expect(measure(-10, 0).roof).toBe(Infinity);
  expect(measure(10, 0).roof).toBe(Infinity);
  expect(measure(0, 0).roof).toBeCloseTo(smallGapDefaults.gapMm + smallGapDefaults.marginMm, 2);
});

it('refuses two loose triangles that share one corner without changing the input', () => {
  const { mesh, chosen } = arm();
  const before = structuredClone(mesh);
  const first = mesh.indices.slice(0, 3);
  const other = chosen.findIndex((_, t) => mesh.indices.slice(3 * t, 3 * t + 3).filter(v => first.includes(v)).length === 1);
  expect(other).toBeGreaterThan(0);
  chosen.fill(0);
  chosen[0] = chosen[other] = 1;
  expect(refusal(() => smallGaps(mesh, chosen, smallGapDefaults))).toBe('falls-apart');
  expect(mesh).toEqual(before);
});

/** A bar on a plate in fine triangles, joined at its left end. */
function bar(wide = 4, reach = 0) {
  const box = engine.Manifold.cube;
  const { mesh, chosen } = fixture(box([24, 14, 5], true).translate([0, 0, -2.5]).add(box([18, wide, 4], true).translate([0, 0, 2])).refineToLength(0.35));
  const p = mesh.positions, high = (t: number, k: 0 | 1 | 2) => [0, 1, 2].map(c => p[3 * mesh.indices[3 * t + c]! + k]!);
  const stays = chosen.map((yes, t) => Number(yes && high(t, 0).every(x => x < -8.9)));
  // The body's colour runs up the walls.
  if (reach) chosen.forEach((yes, t) => { if (yes && !stays[t] && high(t, 2).every(z => z <= reach) && high(t, 0).some(x => x > -6)) chosen[t] = 0; });
  return { mesh, chosen, stays };
}

it('leaves no strip of the thing standing where the colour of the body runs up its wall', () => {
  const { mesh, chosen, stays } = bar(4, 0.8);
  const result = smallGaps(mesh, chosen, { ...smallGapDefaults, gapMm: 0.4 }, { triangles: stays });
  expect(checkMesh(engine, result.mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
  const measure = air(result.mesh);
  for (const x of [-2, 1, 4, 7]) for (const y of [-2.3, -1.9, 0, 1.9, 2.3]) {
    const { floor, roof } = measure(x, y);
    expect(floor).toBeLessThan(0.15);
    expect(roof - floor).toBeGreaterThanOrEqual(0.4);
  }
});

it('opens a contact whose outline passes one corner twice', () => {
  const { mesh, chosen, stays } = bar();
  const p = mesh.positions, x = mesh.indices, front = (v: number) => p[3 * v + 1] === -2 && p[3 * v + 2] === 0 && Math.abs(p[3 * v]!) < 6;
  // One triangle of the plate that touches the outline with a single corner takes the colour of the bar.
  const extra = chosen.findIndex((yes, t) => !yes && [0, 1, 2].filter(k => front(x[3 * t + k]!)).length === 1 && [0, 1, 2].every(k => p[3 * x[3 * t + k]! + 2] === 0));
  expect(extra).toBeGreaterThanOrEqual(0);
  chosen[extra] = 1;
  const result = smallGaps(mesh, chosen, { ...smallGapDefaults, gapMm: 0.4 }, { triangles: stays });
  expect(checkMesh(engine, result.mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
  expect(air(result.mesh)(0, 0).roof).toBeGreaterThanOrEqual(0.4);
});

it('refuses a shift of more than 1.2 mm in plain words', () => {
  const { mesh, chosen, stays } = bar();
  const before = structuredClone(mesh);
  expect(() => smallGaps(mesh, chosen, { ...smallGapDefaults, gapMm: 1.4 }, { triangles: stays })).toThrow(/too far/);
  expect(mesh).toEqual(before);
});

/** A plate under z = 0 with a thing on it; the thing stays joined where every corner of a triangle passes `stay`. */
function pinned(solid: Manifold, stay: (x: number, y: number, z: number) => boolean) {
  const { mesh, chosen } = fixture(solid), p = mesh.positions;
  return { mesh, chosen, stays: chosen.map((yes, t) => Number(yes && [0, 1, 2].every(k => stay(...(Array.from(p.slice(3 * mesh.indices[3 * t + k]!, 3 * mesh.indices[3 * t + k]! + 3)) as [number, number, number]))))) };
}

it('measures the plate behind a contact that is narrower than the least wall', () => {
  const box = engine.Manifold.cube;
  const place = (high: number) => pinned(box([30, 12, high], true).translate([0, 0, -high / 2]).add(box([20, 3, 3], true).translate([0, 0, 4]))
    .add(box([4, 3, 5], true).translate([-8, 0, 2.5])).add(box([1, 1, 5], true).translate([5, 0, 2.5])), x => x < -5);
  const thin = place(0.3), thick = place(3);
  expect(refusal(() => smallGaps(thin.mesh, thin.chosen, smallGapDefaults, { triangles: thin.stays }))).toBe('too-deep');
  expect(smallGaps(thick.mesh, thick.chosen, smallGapDefaults, { triangles: thick.stays }).contacts).toBe(1);
});

/** A coarse bar of 12 mm, held at one of its short ends. */
function shortEnd(wide = 1, fine = Infinity) {
  const box = engine.Manifold.cube, solid = box([24, 12, 4], true).translate([0, 0, -2]).add(box([12, wide, 4], true).translate([0, 0, 2]));
  return pinned(fine < 99 ? solid.refineToLength(fine) : solid, x => x < -5.9);
}

it.each([0.4, 0.6])('frees a coarse bar along its whole length when only its short end is held, at %s mm', (gapMm) => {
  const { mesh, chosen, stays } = shortEnd();
  const result = smallGaps(mesh, chosen, { ...smallGapDefaults, gapMm }, { triangles: stays }), measure = air(result.mesh);
  expect(checkMesh(engine, result.mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
  for (const x of [-2, 0, 2, 5]) expect(measure(x, 0).roof).toBeGreaterThanOrEqual(gapMm);
  for (const [a, b] of result.attachment) for (const v of [a, b]) expect(result.mesh.positions[3 * v]).toBeLessThan(-4);
});

it('refuses a contact that lies wholly beside what stays joined, instead of calling it opened', () => {
  const box = engine.Manifold.cube;
  const { mesh, chosen, stays } = pinned(box([24, 12, 4], true).translate([0, 0, -2]).add(box([1.2, 3, 4], true).translate([0, 0, 2])).refineToLength(0.4), x => x < -0.5);
  expect(refusal(() => smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }))).toBe('falls-apart');
});

it.each([[0.1, 3.02], [0.25, 3.1]])('looks at the far part of a large triangle that begins near the joint: a beam %s mm beside it, %s mm along', (near, along) => {
  const box = engine.Manifold.cube, x = -7 + along + 0.05, sizes = { ...smallGapDefaults, coarseMm: 2.5 };
  const place = (beam: boolean) => {
    const plain = box([24, 12, 4], true).translate([0, 0, -2]).add(box([14, 3, 4], true).translate([0, 0, 2])).add(box([1, 1, 5], true).translate([x, 4.4, 2.4]));
    const { mesh, chosen } = fixture(beam ? plain.add(box([0.1, 2.5 - near, 0.1], true).translate([x, (5.5 + near) / 2, 1.5])) : plain, 1.55), p = mesh.positions;
    const stays = chosen.map((yes, t) => Number(yes && [0, 1, 2].every(k => p[3 * mesh.indices[3 * t + k]!]! < -6.9)));
    return refusal(() => smallGaps(mesh, chosen, sizes, { triangles: stays }));
  };
  expect(place(false)).toBe('none');
  expect(place(true)).toBe('held');
});

it('turns no edge between two colours and keeps each colour line where it was', () => {
  const { mesh, chosen, stays } = bar(), p = mesh.positions, x = mesh.indices;
  // Stripes across the bar.
  const stripe = chosen.map((_, t) => Math.floor(((p[3 * x[3 * t]!]! + p[3 * x[3 * t + 1]!]! + p[3 * x[3 * t + 2]!]!) / 3 + 20) / 0.7) % 3), colours = Uint8Array.from({ length: 3 * chosen.length }, (_, i) => 200 * Number(i % 3 === stripe[Math.floor(i / 3)]));
  const round = (m: TriMesh, of: ArrayLike<number>) => { const list: Set<number>[] = []; m.indices.forEach((v, i) => { const s = of[Math.floor(i / 3)]!; (list[v] ??= new Set()).add(stripe[s < 0 ? likeOf(s) : s]!); }); return list; };
  const was = round(mesh, mesh.source);
  for (const options of [{}, { colours }]) {
    const { mesh: out } = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }, options), now = round(out, out.shown ?? out.source);
    // A point with one colour round it keeps that one, and only that one.
    expect(was.every((s, v) => s.size !== 1 || p[3 * v + 2]! <= 0 || now[v]!.size === 1 && now[v]!.has([...s][0]!))).toBe(true);
  }
});

it('takes the colour of skin that changes sides from its own contact, not from one that lies nearer', () => {
  // Two bars close together, each with the body's colour up its wall on the inside.
  const box = engine.Manifold.cube, one = box([18, 4, 4], true);
  const { mesh, chosen } = fixture(box([24, 16, 5], true).translate([0, 0, -2.5]).add(one.translate([0, -2.35, 2])).add(one.translate([0, 2.35, 2])).refineToLength(0.35)), p = mesh.positions, x = mesh.indices;
  const high = (t: number, k: 0 | 1 | 2) => [0, 1, 2].map(c => p[3 * x[3 * t + c]! + k]!), middle = (t: number) => high(t, 1).reduce((a, b) => a + b) / 3;
  const stays = chosen.map((yes, t) => Number(yes && high(t, 0).every(v => v < -8.9)));
  chosen.forEach((yes, t) => { if (yes && !stays[t] && high(t, 2).every(z => z <= 0.8) && high(t, 0).some(v => v > -6) && Math.abs(middle(t)) < 1) chosen[t] = 0; });
  const { mesh: out, chosen: side } = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays });
  let changed = 0;
  side.forEach((yes, t) => {
    if (out.source[t]! < 0 || chosen[out.source[t]!] === yes) return;
    changed++;
    const donor = likeOf(out.shown![t]!);
    expect(chosen[donor]).toBe(yes);
    expect(Math.sign(middle(donor))).toBe(Math.sign(middle(out.source[t]!)));
  });
  expect(changed).toBeGreaterThan(50);
});

it.each([[4, 4, 0.5], [6, 1.5, Infinity], [2, 1.5, 0.4]])('leaves no triangle folded onto its neighbour and no hollow under a bar %s mm wide and %s mm high', (wide, high, fine) => {
  const box = engine.Manifold.cube, solid = box([24, 14, 5], true).translate([0, 0, -2.5]).add(box([18, wide, high], true).translate([0, 0, high / 2]));
  const { mesh, chosen, stays } = pinned(fine < 9 ? solid.refineToLength(fine) : solid, x => x < -8.95), { mesh: out } = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays });
  const { positions: p, indices: x } = out, way = (t: number) => {
    const [a, b, c] = [0, 1, 2].map(k => 3 * x[3 * t + k]!) as [number, number, number], u = [0, 1, 2].map(k => p[b + k]! - p[a + k]!), v = [0, 1, 2].map(k => p[c + k]! - p[a + k]!);
    const n = u.map((_, k) => u[(k + 1) % 3]! * v[(k + 2) % 3]! - u[(k + 2) % 3]! * v[(k + 1) % 3]!);
    return n.map(q => q / Math.hypot(...n));
  };
  const ways = Array.from({ length: x.length / 3 }, (_, t) => way(t));
  expect(Math.min(...ways.flat())).toBeGreaterThanOrEqual(-1);
  let least = 1;
  neighboursOf(x, p.length / 3).forEach((u, i) => { least = Math.min(least, ways[u]!.reduce((s, v, k) => s + v * ways[Math.floor(i / 3)]![k]!, 0)); });
  expect(least).toBeGreaterThan(-0.98);
  const measure = air(out);
  for (const at of [-3, 0, 4]) for (const y of [-0.25, 0, 0.25]) expect(measure(at + 0.013, y * wide + 0.007).roof).toBeLessThan(0.65);
});

it('refuses a broken model and lists of the wrong length by name', () => {
  const { mesh, chosen, stays } = shortEnd(4), run = (m: TriMesh, on = chosen, pin = stays) => refusal(() => smallGaps(m, on, smallGapDefaults, { triangles: pin }));
  const p = mesh.positions.slice();
  p[4] = NaN;
  expect(run({ ...mesh, positions: p })).toBe('bad-pick');
  expect(run({ ...mesh, indices: mesh.indices.map((v, i) => i ? v : 9999) })).toBe('bad-pick');
  expect(run(mesh, chosen.slice(1))).toBe('bad-pick');
  expect(run(mesh, chosen, stays.slice(1))).toBe('falls-apart');
  expect(run({ positions: mesh.positions, indices: mesh.indices.slice(3) }, chosen.slice(1), stays.slice(1))).toBe('not-closed');
  expect(run({ positions: mesh.positions, indices: mesh.indices.map((_, i) => mesh.indices[i - i % 3 + (3 - i % 3) % 3]!) })).toBe('not-closed');
});

it('says how far any point moved, at least as far as every old one, and stays within that', () => {
  const { mesh, chosen, stays } = shortEnd(4, 0.35), result = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays });
  let most = 0;
  for (let i = 0; i < mesh.positions.length; i += 3) most = Math.max(most, Math.hypot(...[0, 1, 2].map(k => result.mesh.positions[i + k]! - mesh.positions[i + k]!)));
  expect(result.movedMm).toBeGreaterThanOrEqual(most);
  expect(result.movedMm).toBeLessThan(most + 0.3);
  expect(result.movedMm).toBeGreaterThanOrEqual(result.liftMm);
  expect(refusal(() => smallGaps(mesh, chosen, { ...smallGapDefaults, bendMm: 0.5 }, { triangles: stays }))).toBe('held');
});

it('works the same far from the origin, and names the precision where that runs out', () => {
  const { mesh, chosen, stays } = shortEnd(4), far = (by: number) => ({ ...mesh, positions: mesh.positions.map((v, i) => i % 3 ? v : v + by) });
  expect(smallGaps(far(2200), chosen, smallGapDefaults, { triangles: stays }).liftMm).toBeCloseTo(smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }).liftMm, 2);
  expect(() => smallGaps(far(2 ** 21), chosen, smallGapDefaults, { triangles: stays })).toThrow(/far from the origin/);
});

it('guesses the same joint whatever the order of the triangles', () => {
  const { mesh, chosen } = shortEnd(4), n = chosen.length, places = new Set<string>();
  for (const order of [(t: number) => t, (t: number) => n - 1 - t, (t: number) => (t + 7) % n]) {
    const indices = mesh.indices.map((_, i) => mesh.indices[3 * order(Math.floor(i / 3)) + i % 3]!), result = smallGaps({ positions: mesh.positions, indices }, chosen.map((_, t) => chosen[order(t)]!), smallGapDefaults);
    expect(result.confidence).toBe('low');
    places.add(result.attachment.map(([a]) => result.mesh.positions[3 * a]!.toFixed(3) + ',' + result.mesh.positions[3 * a + 1]!.toFixed(3)).sort().join(' '));
  }
  expect(places.size).toBe(1);
});

it('refuses settings that make no sense, each in its own units', () => {
  const { mesh, chosen, stays } = shortEnd(4);
  for (const wrong of [{ turns: 2.5 }, { turns: 0 }, { gapMm: NaN }, { wallMm: -1 }, { flat: 2 }]) expect(refusal(() => smallGaps(mesh, chosen, { ...smallGapDefaults, ...wrong }, { triangles: stays }))).toBe('bad-pick');
});

it('refuses a model that would become too large, before it does, and stops when asked', () => {
  const { mesh, chosen, stays } = shortEnd(4);
  expect(() => smallGaps(mesh, chosen, { ...smallGapDefaults, mostTriangles: 1000, coarseMm: 0.1, fineMm: 0.1 }, { triangles: stays })).toThrow(/too many triangles/);
  let calls = 0;
  expect(() => smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }, { tick: () => { if (++calls > 3) throw new Error('stopped'); } })).toThrow('stopped');
});

it.each([0, 0.07, 0.16])('finds a pit of 0.1 mm behind a wide contact that leaves 0.3 mm, %s mm along', (by) => {
  const box = engine.Manifold.cube, bar = box([12, 4, 4], true).translate([0, 0, 2]), plate = box([24, 14, 3], true).translate([0, 0, -1.5]);
  const place = (pit: boolean) => pinned((pit ? plate.subtract(box([0.1, 0.1, 4], true).translate([1 + by, 0.3 + by, -2.3])) : plate).add(bar).refineToLength(0.5), x => x < -5.9);
  const run = ({ mesh, chosen, stays }: ReturnType<typeof pinned>) => refusal(() => smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }));
  expect(run(place(true))).toBe('too-deep');
  expect(run(place(false))).toBe('none');
});

it('sees a needle beside the skin just beyond the joint, also between the corners of the smallest pieces', () => {
  const box = engine.Manifold.cube, long = Math.sqrt(9 - 1.5 ** 2), plain = box([24, 12, 4], true).translate([0, 0, -2]).add(box([14, 3, 4], true).translate([0, 0, 2]));
  for (const along of [0.004, 0.012, 0.02, 0.028, 0.036, 0.044]) {
    const needle = box([0.001, 2, 0.001], true).translate([-7 + long + along, 1.5 + 0.3985 + 1, 1.5]), post = box([1, 1, 5], true).translate([-7 + long + along, 4, 2.4]);
    const { mesh, chosen } = fixture(plain.add(post).add(needle), 1.55), p = mesh.positions, stays = chosen.map((yes, t) => Number(yes && [0, 1, 2].every(k => p[3 * mesh.indices[3 * t + k]!]! < -6.9)));
    expect(refusal(() => smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }))).toBe('held');
  }
});

it('counts the points of the new edge in what it says moved', () => {
  const { mesh, chosen, stays } = shortEnd(8, 0.35), result = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }), out = result.mesh;
  const corner = (m: TriMesh, i: number) => [0, 1, 2].map(k => m.positions[3 * m.indices[i]! + k]!), times = new Map<number, number>();
  for (const s of out.source) times.set(s, (times.get(s) ?? 0) + 1);
  // Each old triangle that was not divided against itself, whichever corner comes first.
  let most = 0;
  out.source.forEach((s, t) => {
    if (s < 0 || times.get(s)! > 1) return;
    most = Math.max(most, Math.min(...[0, 1, 2].map(turn => Math.max(...[0, 1, 2].map(k => Math.hypot(...corner(out, 3 * t + k).map((v, c) => v - corner(mesh, 3 * s + (k + turn) % 3)[c]!)))))));
  });
  expect(most).toBeGreaterThan(result.liftMm);
  expect(result.movedMm).toBeGreaterThanOrEqual(most - 1e-5);
  expect(refusal(() => smallGaps(mesh, chosen, { ...smallGapDefaults, bendMm: most * 0.99 }, { triangles: stays }))).toBe('held');
});

it('gives the very same points whatever the order of the triangles and points', () => {
  const { mesh, chosen, stays } = shortEnd(1, 0.35), n = chosen.length, m = mesh.positions.length / 3, shapes = new Set<string>();
  for (const flip of [false, true]) {
    const tri = (t: number) => flip ? n - 1 - t : t, point = (v: number) => flip ? m - 1 - v : v;
    const input = { positions: mesh.positions.map((_, i) => mesh.positions[3 * point(Math.floor(i / 3)) + i % 3]!), indices: mesh.indices.map((_, i) => point(mesh.indices[3 * tri(Math.floor(i / 3)) + (i + Number(flip)) % 3]!)) };
    const { mesh: out, chosen: side, attachment } = smallGaps(input, chosen.map((_, t) => chosen[tri(t)]!), smallGapDefaults, { triangles: stays.map((_, t) => stays[tri(t)]!) });
    expect(attachment.every(([a]) => a < m && out.positions[3 * a] === input.positions[3 * a])).toBe(true);
    out.source.forEach((s, t) => { if (s >= 0) expect(side[t]).toBe(chosen[tri(s)]); });
    shapes.add(Array.from({ length: side.length }, (_, t) => { const c = [0, 1, 2].map(k => out.positions.slice(3 * out.indices[3 * t + k]!, 3 * out.indices[3 * t + k]! + 3).join()); const k = c.indexOf([...c].sort()[0]!); return [c[k], c[(k + 1) % 3], c[(k + 2) % 3], side[t]].join(' '); }).sort().join('|'));
  }
  expect(shapes.size).toBe(1);
});

it('refuses to push a crossing the thing already has further in, between the same two triangles', () => {
  // A second bar over the first hangs on the joint alone and stays while the first rises; a needle of it ends in the first.
  const box = engine.Manifold.cube, sizes = { ...smallGapDefaults, coarseMm: 2 };
  const place = (needle: boolean) => {
    const plain = box([26, 14, 4], true).translate([0, 0, -2]).add(box([18, 4, 2], true).translate([0, 0, 1])).add(box([1, 4, 6], true).translate([-8.5, 0, 3])).add(box([18, 4, 1.5], true).translate([0, 0, 5.25]));
    const { mesh, chosen, stays } = pinned(needle ? plain.add(box([0.2, 0.2, 2], true).translate([6.3, 0, 3.7])) : plain, x => x < -8.4), p = mesh.positions;
    for (let i = 2; i < p.length; i += 3) if (p[i]! > 2.6 && p[i]! < 2.8) p[i] = 1.98;
    return { depth: Math.max(0, ...crossings(p, mesh.indices).map(c => c.depthMm)), code: refusal(() => smallGaps(mesh, chosen, sizes, { triangles: stays })) };
  };
  expect(place(false)).toEqual({ depth: 0, code: 'none' });
  const { depth, code } = place(true);
  expect(depth).toBeCloseTo(0.02, 3);
  expect(code).toBe('held');
});

it('refuses a model in which two tips share one point where the skin moves', () => {
  const { mesh, chosen, stays } = bar(), p = mesh.positions, top = (x: number) => { let best = -1, d = Infinity; for (let v = 0; v < p.length / 3; v++) if (p[3 * v + 2] === 4) { const e = Math.hypot(p[3 * v]! - x, p[3 * v + 1]!); if (e < d) { d = e; best = v; } } return best; };
  const a = top(3), b = top(5);
  p.set([4, 0, 6], 3 * a);
  const indices = mesh.indices.map(v => v === b ? a : v), broken = { ...mesh, indices };
  expect(refusal(() => smallGaps(broken, chosen, smallGapDefaults, { triangles: stays }))).toBe('bad-pick');
});

it('asks for room before a fill grows, and can be stopped while it is made', () => {
  const { mesh, chosen, stays } = shortEnd(4, 0.5), run = (more: object, tick?: () => void) => () => smallGaps(mesh, chosen, { ...smallGapDefaults, ...more }, { triangles: stays }, { tick });
  expect(run({ mostPatch: 40 })).toThrow(/too many triangles/);
  // Counted to the last triangle.
  const all = run({})().chosen.length;
  expect(run({ mostTriangles: all })().chosen.length).toBe(all);
  expect(run({ mostTriangles: all - 1 })).toThrow(/too many triangles/);
  let calls = 0, filled = 0;
  run({}, () => { calls++; if (/at disc /.test(new Error().stack!)) filled++; })();
  expect(filled).toBeGreaterThan(20);
  expect(calls).toBeGreaterThan(filled);
});

it.each([0.7, 0.3, 0.06])('finds a pit of 0.1 mm that leaves 0.3 mm, %s mm inside the edge of the contact', (inside) => {
  const box = engine.Manifold.cube, plate = box([24, 14, 3], true).translate([0, 0, -1.5]), pit = box([0.1, 0.1, 4], true).translate([1, 2 - inside, -2.3]);
  const { mesh, chosen, stays } = pinned(plate.subtract(pit).add(box([12, 4, 4], true).translate([0, 0, 2])).refineToLength(0.5), x => x < -5.9);
  let error: unknown;
  try { smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }); } catch (e) { error = e; }
  expect(error).toMatchObject({ code: 'too-deep' });
  // It says where.
  const { at } = error as MeshError;
  expect(Math.hypot(at![0] - 1, at![1] - 2 + inside)).toBeLessThan(1);
});

it('refuses a model with two fans at one point, wherever it lies', () => {
  const { mesh, chosen, stays } = bar(), p = mesh.positions, under = (x: number) => { let best = -1, d = Infinity; for (let v = 0; v < p.length / 3; v++) if (p[3 * v + 2] === -5) { const e = Math.hypot(p[3 * v]! - x, p[3 * v + 1]!); if (e < d) { d = e; best = v; } } return best; };
  const a = under(3), b = under(5);
  p.set([4, 0, -6], 3 * a);
  expect(refusal(() => smallGaps({ ...mesh, indices: mesh.indices.map(v => v === b ? a : v) }, chosen, smallGapDefaults, { triangles: stays }))).toBe('bad-pick');
});

it('can be stopped while the edge of a contact is prepared', () => {
  const { mesh, chosen, stays } = shortEnd(4, 0.5);
  let seen = 0;
  smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays }, { tick: () => { if (/at narrowest /.test(new Error().stack!)) seen++; } });
  expect(seen).toBeGreaterThan(2);
});

it('stops up a tunnel finer than a printed line that runs right behind the contact', () => {
  const box = engine.Manifold.cube, at = (size: [number, number, number], y: number, z: number) => box(size, true).translate([1, y, z]);
  const pore = at([0.16, 4.6, 0.16], 0, -0.25).add(at([0.16, 0.16, 1], 2.22, 0.17)).add(at([0.16, 0.16, 1], -2.22, 0.17));
  const solid = box([16, 9, 3], true).translate([0, 0, -1.5]).subtract(pore).add(box([12, 4, 4], true).translate([0, 0, 2])).refineToLength(0.2);
  const { mesh, chosen, stays } = pinned(solid, x => x < -5.9), holes = (m: TriMesh) => 1 - (new Set(m.indices).size - m.indices.length / 6) / 2;
  expect(holes(mesh)).toBe(1);
  const { mesh: out, chosen: side } = smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays });
  expect(holes(out)).toBe(0);
  expect(checkMesh(engine, out)).toMatchObject({ ready: true, shells: 1 });
  expect(side.length).toBe(out.indices.length / 3);
}, 120_000);

it.each([0.2, 0.3, 0.5, 1])('stops up a tunnel of %s mm whose mouths lie close to each other', (long) => {
  const box = engine.Manifold.cube, ridge = box([6, 6, 2], true).translate([0, 0, -1]).add(box([long, 4, 1.5], true).translate([0, 0, 0.7])).subtract(box([3, 0.16, 0.16], true).translate([0, 0, 0.5])).refineToLength(0.1).getMesh();
  const mesh = connect({ positions: Float32Array.from(ridge.vertProperties), indices: ridge.triVerts }), near = new TriTree(Float32Array.of(0, 0, 0.7), Uint32Array.of(0, 0, 0)), holes = (m: { indices: Uint32Array }) => 1 - (new Set(m.indices).size - m.indices.length / 6) / 2;
  expect(holes(mesh)).toBe(1);
  const out = plugPores(mesh, new Uint8Array(mesh.indices.length / 3), near, smallGapDefaults, () => {})!;
  expect(holes(out)).toBe(0);
  expect(checkMesh(engine, out)).toMatchObject({ ready: true, shells: 1 });
});

it('does not take a thin strut for a tunnel', () => {
  const box = engine.Manifold.cube, arch = box([0.2, 2, 2], true).subtract(box([1, 1.6, 1.6], true)).translate([0, 0, 0.9]).add(box([6, 6, 2], true).translate([0, 0, -1])).refineToLength(0.2).getMesh();
  const mesh = connect({ positions: Float32Array.from(arch.vertProperties), indices: arch.triVerts }), near = new TriTree(Float32Array.of(0, 0, 1.8), Uint32Array.of(0, 0, 0));
  expect(plugPores(mesh, new Uint8Array(mesh.indices.length / 3), near, smallGapDefaults, () => {})).toBeUndefined();
});

it('refuses an outline that is too long before the way across it is looked for', () => {
  const { mesh, chosen, stays } = shortEnd(4, 0.5);
  let seen = 0;
  expect(refusal(() => smallGaps(mesh, chosen, { ...smallGapDefaults, mostPatch: 20 }, { triangles: stays }, { tick: () => { if (/at narrowest /.test(new Error().stack!)) seen++; } }))).toBe('bad-pick');
  expect(seen).toBe(0);
});

it('answers a choice of 150,000 separate triangles', () => {
  const raw = engine.Manifold.cube([200, 200, 2], true).refineToLength(0.4).getMesh(), mesh = connect({ positions: Float32Array.from(raw.vertProperties), indices: raw.triVerts });
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), chosen = new Uint8Array(mesh.indices.length / 3);
  let many = 0;
  for (let t = 0; t < chosen.length && many < 150_000; t++) if (![0, 1, 2].some(k => chosen[near[3 * t + k]!])) { chosen[t] = 1; many++; }
  expect(many).toBe(150_000);
  expect(refusal(() => smallGaps(mesh, chosen, smallGapDefaults))).toMatch(/^(bad-pick|falls-apart|held|too-deep)$/);
}, 120_000);

import { crossings } from '../src/crossings';
import type { Manifold } from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { smallGapDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, neighboursOf, loadEngine, smallGaps, TriTree, likeOf, type TriMesh, type Engine } from '../src';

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
  const { roof, floor } = air(result.mesh)(0, 0);
  expect(roof - floor).toBeGreaterThanOrEqual(gapMm);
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
  expect(() => smallGaps(mesh, chosen, smallGapDefaults)).toThrow();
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

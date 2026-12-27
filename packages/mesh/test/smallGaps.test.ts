import { crossings } from '../src/crossings';
import type { Manifold } from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { smallGapDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, neighboursOf, loadEngine, smallGaps, volume, TriTree, likeOf, type TriMesh, type Engine } from '../src';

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
  expect(air(result.mesh)(0, 0).roof).toBeCloseTo(smallGapDefaults.gapMm, 5);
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

function verify(input: ReturnType<typeof fixture>, result: ReturnType<typeof smallGaps>, gap: number) {
  const { mesh: before, chosen } = input, { mesh } = result;
  expect(checkMesh(engine, mesh)).toMatchObject({ ready: true, shells: 1, issues: [] });
  expect(mesh.source.slice(0, chosen.length)).toEqual(before.source);
  if (before.shown) expect(mesh.shown!.slice(0, chosen.length)).toEqual(before.shown);
  const old = mesh.indices.slice(0, before.indices.length);
  for (let i = 0; i < old.length; i++) if (!chosen[Math.floor(i / 3)]) {
    const v = old[i]!;
    expect(v).toBe(before.indices[i]);
    expect(mesh.positions.slice(3 * v, 3 * v + 3)).toEqual(before.positions.slice(3 * v, 3 * v + 3));
  }
  let samples = 0;
  const measure = air(mesh);
  for (let t = chosen.length; t < mesh.source.length; t++) {
    const donor = likeOf(mesh.source[t]!);
    expect(chosen[donor]).toBe(result.chosen[t]);
    if (before.shown) expect(likeOf(mesh.shown![t]!)).toBe(before.shown[donor]);
    if (result.chosen[t]) continue;
    const a = 3 * mesh.indices[3 * t]!, b = 3 * mesh.indices[3 * t + 1]!, c = 3 * mesh.indices[3 * t + 2]!;
    const p = mesh.positions;
    // The two triangles are affine. Matching all three opposing corners
    // establishes the same translation at every barycentric coordinate.
    for (const [i, v] of [a, b, c].entries()) {
      const w = 3 * mesh.indices[3 * (t + 1) + 2 - i]!;
      expect(p[v + 2]).toBeCloseTo(0, 5);
      expect(p[w]).toBe(p[v]);
      expect(p[w + 1]).toBe(p[v + 1]);
      expect(p[w + 2]).toBeCloseTo(gap, 5);
    }
    for (let i = 1; i < 6; i++) for (let j = 1; j < 7 - i; j++) {
      const coord = (k: number) => (i * p[a + k]! + j * p[b + k]! + (7 - i - j) * p[c + k]!) / 7;
      const { floor, roof } = measure(coord(0), coord(1));
      expect(floor).toBeCloseTo(0, 5);
      expect(roof - floor).toBeCloseTo(gap, 5);
      samples++;
    }
  }
  expect(samples).toBeGreaterThan(0);
}

it('preserves both narrow folds, all old paint and the volume outside the new sleeve bridge', () => {
  const input = arm();
  const mesh = { ...input.mesh, shown: input.mesh.source.map(i => i + 1000) };
  const before = structuredClone(mesh);
  expect(air(mesh)(0, 0).roof).toBe(Infinity);
  const result = smallGaps(mesh, input.chosen, smallGapDefaults, { triangles: input.stays });
  verify({ ...input, mesh }, result, smallGapDefaults.gapMm);
  expect(mesh).toEqual(before);
  expect(air(result.mesh)(0, 4.75).floor).toBeCloseTo(0);
  const depth = smallGapDefaults.wallMm;
  expect(volume(result.mesh) - volume(mesh)).toBeCloseTo(depth * (4 + 4 * (1 - depth / 10)) / 2 * smallGapDefaults.gapMm, 4);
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
  expect(volume(result.mesh) - volume(input.mesh)).toBeCloseTo(5 * 5 * smallGapDefaults.gapMm, 4);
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
  expect(() => smallGaps(mesh, chosen, smallGapDefaults, { triangles: stays })).toThrow(/no room/);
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
    expect(floor).toBeCloseTo((16 - x * x) / 64, 1);
    expect(roof - floor).toBeGreaterThanOrEqual(smallGapDefaults.gapMm);
    expect(roof - floor).toBeLessThanOrEqual(smallGapDefaults.gapMm + smallGapDefaults.variationMm);
  }
});

it.each([[0.4, 1], [0.55, 1], [0.4, 2], [0.55, 2]] as const)('frees a winding strip at %s mm over folds of frequency %s', (gapMm, frequency) => {
  const box = engine.Manifold.cube;
  const body = box([44, 20, 5], true).translate([0, 0, -2.5]);
  const strip = box([36, 4, 4], true).translate([0, 0, 2]);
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

it('refuses a newly thin fair fill without changing the model', () => {
  const box = engine.Manifold.cube;
  const base = box([16, 12, 4], true).translate([0, 0, -2]);
  const detail = box([12, 4, 2], true).translate([0, 0, 1]);
  const { mesh, chosen } = fixture(base.add(detail).refineToLength(0.35));
  const stays = chosen.map((yes, t) => Number(yes && [0, 1, 2].every(k => mesh.positions[3 * mesh.indices[3 * t + k]!]! < -4)));
  const before = structuredClone(mesh), sizes = { ...smallGapDefaults, wallMm: 3, gapMm: 0.4 };
  expect(() => smallGaps(mesh, chosen, sizes, { triangles: stays })).toThrow(/thin/);
  expect(mesh).toEqual(before);
});
it('keeps the height of a raised rib to within 0.6 mm of the contact', () => {
  const box = engine.Manifold.cube;
  const base = box([16, 12, 4], true).translate([0, 0, -2]);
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
  expect(crossings(result.mesh.positions, result.mesh.indices)).toEqual(before);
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
  expect(measure(0, 0).roof).toBeCloseTo(smallGapDefaults.gapMm);
});

it('explains a branching outline without changing the input', () => {
  const { mesh, chosen } = arm();
  const before = structuredClone(mesh);
  const first = mesh.indices.slice(0, 3);
  const other = chosen.findIndex((_, t) => mesh.indices.slice(3 * t, 3 * t + 3).filter(v => first.includes(v)).length === 1);
  expect(other).toBeGreaterThan(0);
  chosen.fill(0);
  chosen[0] = chosen[other] = 1;
  expect(() => smallGaps(mesh, chosen, smallGapDefaults)).toThrow(/outline branches at one point/);
  expect(mesh).toEqual(before);
});

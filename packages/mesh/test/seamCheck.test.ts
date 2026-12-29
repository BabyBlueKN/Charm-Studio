import { describe, expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { cutAtPlane } from '../src/cut';
import { loadEngine } from '../src/engine';
import { paletteOf } from '../src/palette';
import { checkSeams as steps } from '../src/seamCheck';
import { checkParts } from '../src/partsCheck';
import type { TriMesh } from '../src/types';

const sizes = D.partsCheck.seam;
/** The findings, without the pauses between them. */
const checkSeams = (...ask: Parameters<typeof steps>) => [...steps(...ask)].filter(f => f !== undefined);
type Point = [number, number];
/** Closed prism. Only the bottom cap came from the cut. */
function prism(ring: Point[], rows = 1): TriMesh {
  const n = ring.length, p = new Float32Array(3 * ((rows + 1) * n + 2)), x = new Uint32Array(6 * (rows + 1) * n);
  const source = new Int32Array(x.length / 3);
  const top = (rows + 1) * n;
  p[3 * top + 2] = rows;
  for (let r = 0; r <= rows; r++) for (let i = 0; i < n; i++) {
    const a = r * n + i, b = r * n + (i + 1) % n;
    p.set([...ring[i]!, r], 3 * a);
    if (r < rows) x.set([a, b, b + n, a, b + n, a + n], 6 * a);
    else {
      x.set([a, b, top, b % n, i, top + 1], 6 * a);
      source[2 * a + 1] = -1;
    }
  }
  return { positions: p, indices: x, source };
}
const round = (n: number, wave = 0) => Array.from({ length: n }, (_, i): Point => {
  const a = 2 * Math.PI * i / n, r = 12 + wave * Math.cos(32 * a);
  return [r * Math.cos(a), r * Math.sin(a)];
});
const side = (edge: Point[]): Point[] => [[-12, -8], ...edge, [12, -8], [12, 8], [-12, 8]];
const rough = side([[-3, -8], [-2, -9], [-1.6, -7.5], [-1, -8.9], [0, -7.2], [0.5, -8.4], [1, -8]]);
const find = (ring: Point[], span = 100) => [...checkSeams(prism(ring), undefined, sizes, span, D.project.nozzleMm)];

describe('cut edges', () => {
  it('finds the rough edge on both sides after a plane cut', async () => {
    const engine = await loadEngine();
    const solid = engine.Manifold.extrude([[-20, -10], [-1.2, -10], [-0.8, -10.4], [-0.64, -9.8], [-0.4, -10.36], [0, -9.68], [0.2, -10.16], [0.4, -10], [20, -10], [20, 10], [-20, 10]], 40);
    const m = solid.getMesh();
    const input = { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) };
    solid.delete();
    const cut = cutAtPlane(engine, input, { point: [0, 0, 20], normal: [0, 0, 1] });
    expect(cut.parts).toHaveLength(2);
    for (const { mesh } of cut.parts) {
      const result = [...checkSeams(mesh, undefined, sizes, 40, 0.4)];
      expect(result.map(f => f.kind)).toEqual(['ragged']);
      expect(result[0]).toMatchObject({ flat: true });
      expect(result[0]!.centre[2]).toBeCloseTo(20);
    }
  });
  it('does not take a crooked line for a flat cut, on a round wall or on a flat one', () => {
    // On a round wall the line leaves every plane.
    const mesh = prism(rough);
    expect(find(rough)[0]).toMatchObject({ flat: true });
    for (let i = 0; i < rough.length; i++) mesh.positions[3 * i + 2] = 0.1 * mesh.positions[3 * i]! ** 2;
    const bent = checkSeams(mesh, undefined, sizes, 100, D.project.nozzleMm);
    expect(bent.map(f => f.kind)).toContain('ragged');
    expect(bent.some(f => 'flat' in f)).toBe(false);
    // On a flat wall it lies in one plane, but so does the skin beside it: here the bottom is the skin and the sides are the cut.
    const wall = prism(rough);
    wall.source!.forEach((s, t) => { wall.source![t] = s === -1 ? 0 : -1; });
    const drawn = checkSeams(wall, undefined, sizes, 100, D.project.nozzleMm).filter(f => f.centre[2] < 0.5);
    expect(drawn.map(f => f.kind)).toContain('ragged');
    expect(drawn.some(f => 'flat' in f)).toBe(false);
  });
  it('leaves a straight run alone however unevenly divided', () => {
    expect(find(side([[-11.99, -8], [0, -8], [0.01, -8], [5, -8]]))).toEqual([]);
  });
  it('leaves a round seam alone', () => { expect(find(round(240))).toEqual([]); });
  it('leaves corners and a single sharp tip alone', () => {
    expect(find(side([]))).toEqual([]);
    expect(find(side([[-0.5, -8], [0, -10], [0.5, -8]]))).toEqual([]);
  });
  it('leaves evenly repeated scallops alone', () => {
    expect(find(round(1024, 0.8))).toEqual([]);
    const teeth = Array.from({ length: 17 }, (_, i): Point => [i - 8, -8 - (i % 2)]);
    expect(find(side(teeth))).toEqual([]);
  });
  it('marks the ragged stretch even across the start of the loop and scales with the figure', () => {
    for (const ring of [rough, rough.slice(4).concat(rough.slice(0, 4))]) {
      const result = find(ring);
      expect(result).toHaveLength(1);
      const f = result[0]!;
      expect(f.kind).toBe('ragged');
      expect(f.mm).toBeGreaterThan(sizes.deviationMm);
      expect(Math.abs(f.centre[0])).toBeLessThan(3);
      expect(f.face.indices.length).toBeGreaterThan(0);
      expect(f.face.positions.every((z, i) => i % 3 !== 2 || z <= sizes.deviationMm)).toBe(true);
    }
    expect(find(rough, 500)).toEqual([]);
  });
  it('names a seam that is too long to look at closely, or at all', () => {
    // 100 points are 0.75 mm apart here; 10 are further apart than the window is wide.
    for (const sampleLimit of [100, 10]) {
      const found = checkSeams(prism(round(240)), undefined, { ...sizes, sampleLimit }, 100, 0.4);
      expect(found.map(f => f.kind)).toEqual(['long-seam']);
      expect(found[0]!.mm).toBeCloseTo(24 * Math.PI, 1);
      expect(found[0]!.face.indices.length).toBeGreaterThan(0);
    }
    expect(checkSeams(prism(round(240)), undefined, { ...sizes, sampleLimit: 1000 }, 100, 0.4)).toEqual([]);
  });
});

/** Waves of uneven length and depth, one after the other round a circle of 60 mm. The same ones in every run. */
function waves(shape: (u: number) => number, long: Point, deep: Point, seed: number): Point[] {
  let state = seed + 1;
  const pick = ([a, b]: Point) => a + (b - a) * (state = state * 48271 % 2147483647) / 2147483647;
  const about = 60 * Math.PI, lengths: number[] = [];
  let sum = 0;
  while (sum < about) { lengths.push(pick(long)); sum += lengths.at(-1)!; }
  // Finely and coarsely divided models.
  const step = [0.05, 0.1, 0.2, 0.3][seed % 4]!;
  let turn = 0;
  return lengths.flatMap(l => {
    const width = 2 * Math.PI * l / sum, d = pick(deep), n = 10 * Math.max(1, Math.round(l / step / 10)), from = turn;
    turn += width;
    return Array.from({ length: n }, (_, i): Point => {
      const a = from + width * i / n, r = 30 + d * shape(i / n);
      return [r * Math.cos(a), r * Math.sin(a)];
    });
  });
}
const lock = (u: number) => (1 - Math.cos(2 * Math.PI * u)) / 2, arch = (u: number) => Math.sqrt(1 - (2 * u - 1) ** 2);
const pointed = (u: number) => (1 - Math.abs(2 * u - 1)) ** 1.6, tooth = (u: number) => 1 - Math.abs(2 * u - 1), saw = (u: number) => u < 0.8 ? u / 0.8 : 5 * (1 - u);
const marked = (shape: (u: number) => number, long: Point, deep: Point) =>
  Array.from({ length: 25 }, (_, seed) => find(waves(shape, long, deep, seed)).length > 0).filter(Boolean).length;

describe('waves that belong to the figure', () => {
  it.each<[string, (u: number) => number, Point, Point]>([
    ['long round locks', lock, [6, 18], [0.5, 1.5]], ['long deep round locks', lock, [6, 18], [1.5, 4]],
    ['long pointed locks', pointed, [6, 18], [0.5, 1.5]], ['long deep pointed locks', pointed, [6, 18], [1.5, 4]],
    ['scallops that differ a little', arch, [4.75, 5.25], [1.4, 1.6]],
    ['round locks', lock, [4, 7], [0.5, 1.5]], ['fine round locks', lock, [3, 4.5], [0.5, 1.5]], ['pointed locks', pointed, [4, 7], [0.5, 1.5]],
    ['a lace hem', arch, [3, 4.5], [0.5, 1.5]],
  ])('leaves %s alone', (_, shape, long, deep) => { expect(marked(shape, long, deep)).toBe(0); });
  it.each<[string, (u: number) => number, Point, Point]>([
    ['fine teeth', tooth, [0.6, 1.5], [0.6, 1.5]], ['teeth', tooth, [1, 3], [0.8, 2]], ['large teeth', tooth, [2, 4], [1.2, 2.5]], ['a saw', saw, [1, 3], [0.8, 2]],
  ])('still finds %s', (_, shape, long, deep) => { expect(marked(shape, long, deep)).toBe(25); });
});

/** Two skin triangles across the short edge of a tetrahedron. */
function chip(width: number, height = 1): TriMesh {
  return { positions: Float32Array.of(0, 0, 0, width, 0, 0, 0, height, 0, 0, 0, 30),
    indices: Uint32Array.of(0, 1, 2, 1, 0, 3, 2, 1, 3, 0, 2, 3), source: Int32Array.of(0, 1, -1, -1) };
}
const palette = Uint8Array.of(1, 2);
const pieces = (m: TriMesh, nozzle = 0.4) => [...checkSeams(m, palette, sizes, 100, nozzle)].filter(f => f.kind === 'leftover');

describe('skin left beside a cut', () => {
  it('returns the patch and its location through the parts check', () => {
    const g = checkParts([{ mesh: chip(0.25), ways: [], palette }], [], { ...D.partsCheck, thinMm: 0.4, thinReachMm: 1 });
    let r = g.next();
    while (!r.done) r = g.next();
    const f = r.value.find(v => v.kind === 'leftover');
    expect(f).toMatchObject({ part: 0, on: 0, mm: 0.25, areaMm2: 0.125, centre: [0.25 / 3, 1 / 3, 0] });
    expect(f?.face.indices).toHaveLength(3);
  });
  it('requires contrast, a cut, a small area and a neck strictly below the nozzle width', () => {
    const mesh = chip(0.25);
    expect(pieces(mesh, 0.25)).toEqual([]);
    expect(pieces(chip(0.5))).toEqual([]);
    expect(pieces(chip(0.25, 17))).toEqual([]);
    // Too small to print or to see; a crumb of 1 mm is not.
    expect(pieces(chip(0.2, 0.2))).toEqual([]);
    expect(pieces(chip(0.25, 0.7))).toEqual([]);
    expect(pieces(chip(0.39, 1))).toHaveLength(1);
    expect(pieces(chip(0.25, 16))).toHaveLength(1);
    expect(pieces({ ...mesh, shown: Int32Array.of(1, 1, -1, -1) })).toEqual([]);
    expect(pieces({ ...mesh, source: Int32Array.of(0, 1, 1, 1) })).toEqual([]);
    expect([...checkSeams(mesh, undefined, sizes, 100, 0.4)]).toEqual([]);
  });
  it('counts the full attachment across multiple short edges', () => {
    const mesh = chip(0.5);
    mesh.positions = Float32Array.from([...mesh.positions, 0.25, 0, 0]);
    mesh.indices = Uint32Array.of(0, 4, 2, 4, 1, 2, 1, 4, 3, 4, 0, 3, 2, 1, 3, 0, 2, 3);
    mesh.source = Int32Array.of(0, 0, 1, 1, -1, -1);
    expect(pieces(mesh)).toEqual([]);
    expect(pieces(mesh, 0.6)).toHaveLength(1);
  });
  it('requires contrasting skin nearby for a completely detached patch', () => {
    const mesh = chip(0.25);
    mesh.source = Int32Array.of(0, -1, -1, -1);
    expect(pieces(mesh)).toEqual([]);
    const body = chip(1);
    mesh.positions = Float32Array.from([...mesh.positions, ...body.positions.map((v, i) => i % 3 === 0 ? v + 1 : v)]);
    mesh.indices = Uint32Array.from([...mesh.indices, ...body.indices.map(v => v + 4)]);
    mesh.source = Int32Array.of(0, -1, -1, -1, 1, 1, 1, 1);
    expect(pieces(mesh)).toHaveLength(1);
    mesh.source.fill(0, 4);
    expect(pieces(mesh)).toEqual([]);
  });
});

it('checks a synthetic 300,000-triangle part within two seconds', () => {
  const mesh = prism(round(500), 299);
  expect(mesh.indices.length / 3).toBe(300_000);
  const rgb = new Uint8Array(mesh.indices.length);
  rgb.fill(255, rgb.length / 2);
  const start = performance.now();
  const { of } = paletteOf(mesh, rgb, D.filaments.most, undefined, D.filaments.paint.whites, D.filaments.paint.details);
  const findings = [...checkSeams(mesh, of, sizes, 299, 0.4)];
  const elapsed = performance.now() - start;
  console.info(`300,000 triangles, seam checks ${elapsed.toFixed(1)} ms`);
  expect(findings).toEqual([]);
  expect(elapsed).toBeLessThan(2000);
});

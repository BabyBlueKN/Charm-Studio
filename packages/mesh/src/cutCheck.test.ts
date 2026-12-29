import { expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { box, join } from '../test/shapes';
import { cutCheck } from './cutCheck';

const limits = splitterDefaults.cutCheck;
function sheet(cols: number, rows: number, width = 1) {
  const positions = new Float32Array(3 * (cols + 1) * (rows + 1)), indices = new Uint32Array(6 * cols * rows);
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) {
    const a = y * (cols + 1) + x, b = a + cols + 1;
    positions[3 * a] = x;
    positions[3 * a + 1] = y * width;
    if (x < cols && y < rows) indices.set([a, a + 1, b, b, a + 1, b + 1], 6 * (y * cols + x));
  }
  const source = Int32Array.from({ length: indices.length / 3 }, (_, i) => i);
  return { positions, indices, source };
}
function row(cols: number, width: number) {
  const m = sheet(cols, 3, width), colors = m.source.map((t) => Number(t >= cols * 2));
  const part = (group: number, a: number, b: number) => ({ group, mesh: { ...m, indices: m.indices.slice(a * 3, b * 3), source: m.source.slice(a, b) } });
  return cutCheck(m, [part(0, 0, 4 * cols), part(1, 4 * cols, 6 * cols)], { colors }, limits);
}
it('counts the first row by width, even when its centre is inside the tolerance', () => {
  expect(row(12, 0.4).patches[0]?.mm2).toBeCloseTo(4.8);
  expect(row(12, 0.2).patches).toHaveLength(0);
});
it('locates six square millimetres left on the other part', () => {
  const r = row(6, 1);
  expect(r.patches).toMatchObject([{ from: 1, to: 0, mm2: 6, widthMm: 1, part: 0 }]);
  expect(r.missingMm2).toBe(0);
});
it('counts only the fraction beyond a drawn line through the first row', () => {
  const m = sheet(6, 2, 2);
  const parts = [0, 1].map((group) => ({ group, mesh: { ...m, source: m.source.map((s) => Number(s >= 12) === group ? s : -1) } }));
  const r = cutCheck(m, parts, { line: [[0, 1, 0], [6, 1, 0]], open: true }, limits);
  expect(r.patches).toMatchObject([{ from: 1, to: 0, mm2: 6, widthMm: 1 }]);
});
it('keeps separate patches in both directions and finds skin on neither part', () => {
  const m = sheet(6, 4), colors = m.source.map((s) => Number(s >= 24));
  const parts = [0, 1].map((group) => ({ group, mesh: { ...m, source: m.source.map((s) => s < 2 || Number(s < 12 || s >= 36) !== group ? -1 : s) } }));
  const r = cutCheck(m, parts, { colors }, limits);
  expect(r.missingMm2).toBe(1);
  expect(r.patches).toEqual(expect.arrayContaining([expect.objectContaining({ from: 1, to: 0 }), expect.objectContaining({ from: 0, to: 1 })]));
});
it('locates a detached sliver by volume, including when it shares a mesh with the main part', () => {
  const m = join(box(10, 10, 10), box(0.5, 0.5, 2, 12)), mesh = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) };
  const report = cutCheck(mesh, [{ mesh, group: 1 }], {}, limits);
  expect(report.slivers).toHaveLength(1);
  expect(report.slivers[0]?.mm3).toBeCloseTo(0.5);
  expect(report.slivers[0]?.centre[0]).toBeGreaterThan(11);
});
it('keeps a 3 mm jump over five percent of seam length despite uneven triangulation', () => {
  const m = sheet(2, 2);
  m.positions.forEach((v, i) => { if (i % 3 === 0 && v === 2) m.positions[i] = 20; });
  const source = m.source.map((v) => v < 4 ? v : -1);
  const r = cutCheck(m, [{ mesh: { ...m, source }, group: 0 }], { line: [[0, 4, 0], [1, 4, 0], [1, 1, 0], [20, 1, 0]], open: true }, limits);
  expect(r.max?.mm).toBeCloseTo(1);
  const jump = sheet(2, 2);
  jump.positions.forEach((v, i) => { if (i % 3 === 0) jump.positions[i] = v === 2 ? 100 : v * 5; });
  const j = cutCheck(jump, [{ mesh: { ...jump, source }, group: 0 }], { line: [[0, 4, 0], [5, 4, 0], [5, 1, 0], [100, 1, 0]], open: true }, limits);
  expect(j.max?.mm).toBe(3);
  expect(j.max?.centre[0]).toBeLessThanOrEqual(2);
  expect(j.p95?.mm).toBeLessThan(0.11);
});
it('measures a clean split of 600,000 triangles with an indexed color border', () => {
  const m = sheet(600, 500, 0.2), half = 300000, colors = m.source.map((t) => Number(t >= half));
  const parts = [0, 1].map((group) => {
    const a = half * group, b = a + half;
    const source = new Int32Array(half + 1200).fill(-1), indices = new Uint32Array(3 * source.length);
    source.set(m.source.subarray(a, b));
    indices.set(m.indices.subarray(3 * a, 3 * b));
    indices.set(m.indices.subarray(3 * (group ? half - 1200 : half), 3 * (group ? half : half + 1200)), 3 * half);
    return { group, mesh: { ...m, indices, source } };
  });
  const start = performance.now(), r = cutCheck(m, parts, { colors }, limits);
  console.log('600k cut check, ms', performance.now() - start);
  expect(r.max?.mm).toBeCloseTo(0);
  expect(r).toMatchObject({ missingMm2: 0, patches: [], slivers: [], fallbacks: [] });
}, 30000);

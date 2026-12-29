/** A straight cut whose seam was moved at one side: the face stays flat but for the way to the new line. */
import { beforeAll, expect, it } from 'vitest';
import { checkMesh, cutAtPlane, loadEngine, type Engine, type TriMesh, type Vec3 } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

/** A post of radius `r`, 40 mm high, coloured by nothing: `n` sides, in rows of 1 mm. */
function post(r: number, n = 96): TriMesh {
  const positions: number[] = [], indices: number[] = [], rows = 40;
  for (let k = 0; k <= rows; k++) for (let i = 0; i < n; i++) positions.push(r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), k);
  for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + ((i + 1) % n); indices.push(a, b, b + n, a, b + n, a + n); }
  const low = positions.length / 3;
  positions.push(0, 0, 0, 0, 0, rows);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(low, j, i, low + 1, rows * n + i, rows * n + j); }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
/** The seam round it at 20.3 mm, raised by `mm` over 40 degrees to each side of the front. */
const seam = (r: number, mm: number): Vec3[] => Array.from({ length: 360 }, (_, d): Vec3 => { const a = d > 180 ? d - 360 : d, w = Math.abs(a) < 40 ? Math.cos((a * Math.PI) / 80) ** 2 : 0; return [r * Math.cos((d * Math.PI) / 180), r * Math.sin((d * Math.PI) / 180), 20.3 + mm * w]; });

for (const [name, r, mm] of [['2 mm up on a post of 20 mm', 10, 2], ['2 mm down', 10, -2], ['3 mm on a neck of 8 mm', 4, 3]] as const) {
  it(`goes through the moved line and stays flat elsewhere: ${name}`, () => {
    const mesh = post(r), line = seam(r, mm), cut = cutAtPlane(engine, mesh, { normal: [0, 0, 1], point: [0, 0, 20.3] }, undefined, { line, stepMm: 0.4, slope: 2.5, leastMm: 4 });
    expect(cut.parts).toHaveLength(2);
    expect(cut.places).toHaveLength(1);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
    const low = cut.parts.find((p) => p.side === -1)!.mesh as TriMesh & { source: Int32Array }, corners: Vec3[] = [];
    low.source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) { const v = 3 * low.indices[3 * t + k]!; corners.push([low.positions[v]!, low.positions[v + 1]!, low.positions[v + 2]!]); } });
    // The edge of the face, on the skin, is the line; on the other side it is where it was.
    const rim = corners.filter((q) => Math.hypot(q[0], q[1]) > r * 0.998);
    for (const q of rim) { const d = Math.round((Math.atan2(q[1], q[0]) * 180) / Math.PI + 360) % 360; expect(Math.abs(q[2] - line[d]![2]), `${d} degrees`).toBeLessThan(0.12); }
    expect(rim.some((q) => Math.abs(q[2] - 20.3 - mm) < 0.05)).toBe(true);
    // The back half of the face is flat, at the height of the cut.
    const back = corners.filter((q) => q[0] < -0.2 * r);
    expect(back.length).toBeGreaterThan(5);
    for (const q of back) expect(Math.abs(q[2] - 20.3)).toBeLessThan(r > 5 ? 0.02 : 0.2);
  });
}
it('is the straight cut to the last corner when the line lies on the plane', () => {
  const mesh = post(10), plane = { normal: [0, 0, 1] as Vec3, point: [0, 0, 20.3] as Vec3 }, flat = cutAtPlane(engine, mesh, plane), same = cutAtPlane(engine, mesh, plane, undefined, { line: seam(10, 0), stepMm: 0.4, slope: 2.5, leastMm: 4 });
  expect(same.parts.map((p) => [...p.mesh.positions])).toEqual(flat.parts.map((p) => [...p.mesh.positions]));
});

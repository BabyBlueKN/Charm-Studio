import { beforeAll, expect, it } from 'vitest';
import { connect, cutAtPlane, loadEngine, partPicture, place, type Engine, type TriMesh } from '../src/index';
import { box, soup, sphere } from './shapes';

let engine: Engine;
beforeAll(async () => {
  engine = await loadEngine();
});
type Part = TriMesh & { source: Int32Array };

it('places a model: sized, standing on 0, centred, tipped by quarter turns', () => {
  const m = box(1, 2, 3, 7, 8, 9).positions, size = (p: Float32Array) => [0, 1, 2].map((k) => {
    const v = [...p].filter((_, i) => i % 3 === k);
    return [Math.min(...v), Math.max(...v)];
  });
  expect(size(place(m, { scale: 10, turns: 0 }))).toEqual([[-5, 5], [-10, 10], [0, 30]]);
  expect(size(place(m, { scale: 10, turns: 1 }))).toEqual([[-5, 5], [-15, 15], [0, 20]]);
  expect([...place(m, { scale: 1, turns: 5 })]).toEqual([...place(m, { scale: 1, turns: 1 })]);
  // What was up (y, in GLB files) is up (z) after one turn.
  expect(place(new Float32Array([0, 0, 0, 0, 1, 0]), { scale: 1, turns: 1 })[5]).toBe(1);
});

it('shows a part in the colours of the model, also along the cut', () => {
  const m = sphere(10, 32), rgb = Uint8Array.from({ length: m.positions.length }, (_, i) => (i % 3 ? 0 : Math.round(12.75 * (m.positions[i - (i % 3) + 2]! + 10))));
  const { parts } = cutAtPlane(engine, m, { normal: [0.1, 0, 1], point: [0, 0, 2.3] });
  for (const { mesh } of parts) {
    const pic = partPicture(mesh as Part, m, { colours: rgb });
    expect(pic.indices.length + pic.cut.indices.length).toBe(mesh.indices.length);
    for (let i = 0; i < pic.positions.length; i += 3) {
      expect(Math.abs(pic.colours![i]! - 12.75 * (pic.positions[i + 2]! + 10))).toBeLessThan(2);
      expect(Math.hypot(pic.normals[i]!, pic.normals[i + 1]!, pic.normals[i + 2]!)).toBeCloseTo(1, 4);
    }
  }
});

it('keeps the edge between two colours sharp', () => {
  // Every triangle with points of its own: the top is red, the rest blue.
  const m = soup(box(10, 10, 10)), rgb = new Uint8Array(m.positions.length);
  for (let t = 0; t < 12; t++) {
    const top = [0, 1, 2].every((k) => m.positions[9 * t + 3 * k + 2] === 10);
    for (let k = 0; k < 3; k++) rgb.set(top ? [255, 0, 0] : [0, 0, 255], 9 * t + 3 * k);
  }
  const pic = partPicture(connect(m), m, { colours: rgb });
  for (let t = 0; t < 12; t++) expect(new Set([0, 1, 2].map((k) => pic.colours![3 * pic.indices[3 * t + k]!])).size).toBe(1);
  expect(pic.positions.length / 3).toBe(12); // 8 corners, and the 4 on top twice
});

it('keeps the place in the picture, also along the cut and at a seam', () => {
  // u follows x and v follows z, except on the bottom, which has another piece of the picture.
  const m = soup(box(10, 10, 10)), uv = new Float32Array((m.positions.length / 3) * 2);
  for (let t = 0; t < 12; t++) {
    const bottom = [0, 1, 2].every((k) => m.positions[9 * t + 3 * k + 2] === 0);
    for (let k = 0; k < 3; k++) uv.set(bottom ? [0.9, 0.9] : [m.positions[9 * t + 3 * k]! / 20, m.positions[9 * t + 3 * k + 2]! / 20], 6 * t + 2 * k);
  }
  const { parts } = cutAtPlane(engine, connect(m), { normal: [0, 0, 1], point: [0, 0, 4] });
  for (const { mesh } of parts) {
    const pic = partPicture(mesh as Part, m, { uv });
    expect(pic.colours).toBeUndefined();
    for (let t = 0; t < pic.indices.length; t += 3) {
      const at = [...pic.indices.subarray(t, t + 3)], bottom = at.every((i) => pic.positions[3 * i + 2] === 0);
      for (const i of at) {
        expect(pic.uv![2 * i]).toBeCloseTo(bottom ? 0.9 : pic.positions[3 * i]! / 20, 5);
        expect(pic.uv![2 * i + 1]).toBeCloseTo(bottom ? 0.9 : pic.positions[3 * i + 2]! / 20, 5);
      }
    }
  }
});

it('shows skin in a colour lent to it evenly, in that of the middle of the triangle that lends it', () => {
  // Two triangles side by side; the first is white with one black corner, right where the second begins.
  const model: TriMesh = { positions: new Float32Array([0, 0, 0, 3, 0, 0, 0, 3, 0, 4, 0, 0, 3, 1, 0]), indices: new Uint32Array([0, 1, 2, 1, 3, 4]) }, W = 240, B = 0, R = 90;
  const colours = Uint8Array.from([W, W, W, B, B, B, W, W, W, R, 0, 0, R, 0, 0]), at = (source: number[]): number[][] => { const pic = partPicture({ ...model, source: Int32Array.from(source) }, model, { colours }); return Array.from(pic.indices, (i) => [...pic.colours!.subarray(3 * i, 3 * i + 3)]); };
  // On its own triangle every corner has its own colour, as before.
  expect(at([0, 1]).slice(0, 3)).toEqual([[W, W, W], [B, B, B], [W, W, W]]);
  // Shown as the first one, the second is all over what that is in its middle: not black.
  expect(at([0, 0]).slice(3)).toEqual([[160, 160, 160], [160, 160, 160], [160, 160, 160]]);
});

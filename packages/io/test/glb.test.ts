import { expect, it } from 'vitest';
import { readModel, writeGlb } from '../src';

const positions = Float32Array.from([0, 0, 0, 20, 0, 0, 0, 30, 0, 0, 0, 40]), indices = Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]);

it('is read back with the same triangles in the same order, and each its own colour', () => {
  const rgb = Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 10, 128, 200]), m = readModel('a.glb', writeGlb([{ positions, indices, rgb }]));
  expect([m.up, m.unitMm, m.coloured, m.indices.length]).toEqual(['y', 1000, true, 12]);
  indices.forEach((v, i) => {
    const q = 3 * m.indices[i]!, [x, y, z] = [m.positions[q]! * 1000, -m.positions[q + 2]! * 1000, m.positions[q + 1]! * 1000];
    [x, y, z].forEach((w, k) => expect(w).toBeCloseTo(positions[3 * v + k]!, 4));
    for (let k = 0; k < 3; k++) {
      const c = m.colours![q + k]!, seen = 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
      expect(seen).toBeCloseTo(rgb[3 * Math.floor(i / 3) + k]!, 0);
    }
  });
});
it('writes several bodies, with and without colours, and refuses nothing at all', () => {
  const m = readModel('a.glb', writeGlb([{ positions, indices }, { positions, indices, rgb: new Uint8Array(12) }]));
  expect([m.coloured, m.indices.length]).toEqual([true, 24]);
  expect(readModel('a.glb', writeGlb([{ positions, indices }])).coloured).toBe(false);
  expect(() => writeGlb([])).toThrow();
});

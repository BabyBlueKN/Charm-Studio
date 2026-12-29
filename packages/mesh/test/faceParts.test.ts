import { expect, it } from 'vitest';
import { faceParts, neighboursOf } from '../src';
import { splitterDefaults as D } from '@charm-studio/defaults';

/** Flat patches in the xz plane, each `w` by `h` mm from its corner, in `k` by `k` cells of two triangles. */
function patches(list: { x: number; z: number; w: number; h: number; k: number }[]) {
  const positions: number[] = [], indices: number[] = [], of: number[] = [];
  list.forEach(({ x, z, w, h, k }, id) => {
    const at = positions.length / 3;
    for (let j = 0; j <= k; j++) for (let i = 0; i <= k; i++) positions.push(x + (w * i) / k, 0, z + (h * j) / k);
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const a = at + j * (k + 1) + i; indices.push(a, a + 1, a + k + 2, a, a + k + 2, a + k + 1); of.push(id, id); }
  });
  return { mesh: { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }, of };
}

// Review of the plan by shape and colour, point 3: a list of so many triangles does not fit in the arguments of a function.
it('takes lashes of more than 200,000 triangles', () => {
  const SKIN = [250, 205, 180] as const, DARK = [15, 12, 12] as const;
  const { mesh, of } = patches([{ x: 8, z: 0, w: 8, h: 8, k: 20 }, { x: -16, z: 0, w: 8, h: 8, k: 20 }, { x: -20, z: -30, w: 40, h: 20, k: 400 }, { x: 16.1, z: 2, w: 4, h: 4, k: 330 }]);
  const list = (id: number): number[] => of.flatMap((v, t) => (v === id ? [t] : [])), face = Uint8Array.from(of, (v) => (v > 1 ? 1 : 0)), near = Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3));
  const found = faceParts(mesh, near, face, [list(0), list(1)], (t) => (of[t] === 3 ? DARK : SKIN), [1, 0, 0], D.shapeParts.face);
  expect(found.lashes[0]).toHaveLength(2 * 330 * 330);
  expect(found.lashes[1]).toHaveLength(0);
}, 60_000);

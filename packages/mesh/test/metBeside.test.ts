import { describe, expect, it } from 'vitest';
import { knownOf, metBeside } from '../src/metBeside';
import type { TriMesh } from '../src/index';

/** Two triangles over a needle: a roof whose ridge goes over its tip, or, divided the other way, a valley that it goes through. */
const over = (valley: boolean): TriMesh => ({
  positions: Float32Array.from([-2, 0, 1, 0, -2, 0, 2, 0, 1, 0, 2, 0, 0, 0, 0.6, 0.1, 0, -1, -0.1, 0.1, -1, -0.1, -0.1, -1]),
  indices: Uint32Array.from([...(valley ? [0, 1, 3, 1, 2, 3] : [0, 1, 2, 0, 2, 3]), 4, 6, 5, 4, 7, 6, 4, 5, 7]),
});
describe('where a change made a surface pass through itself', () => {
  it('is found between points that were all there before', () => {
    expect(metBeside(over(false), knownOf(over(false)))).toEqual([]);
    const met = metBeside(over(true), knownOf(over(false)));
    expect(met.length).toBeGreaterThan(0);
    for (const q of met) expect(Math.hypot(q[0], q[1])).toBeLessThan(1);
  });
  it('is not told of where it was so before, in whatever order its triangles are', () => {
    const was = over(true), i = was.indices, turned: TriMesh = { positions: was.positions, indices: Uint32Array.from({ length: i.length }, (_, k) => { const t = i.length / 3 - 1 - Math.floor(k / 3); return i[3 * t + ((k + 1) % 3)]!; }) };
    expect(metBeside(turned, knownOf(was))).toEqual([]);
  });
});

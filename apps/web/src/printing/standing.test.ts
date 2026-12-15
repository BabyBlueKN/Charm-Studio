import { describe, expect, it } from 'vitest';
import type { PartFootprint } from '@charm-studio/catalog';
import { around, piles, pilesBefore, together } from './standing';

const part = (id: string, x: number, z: number, w = 10, h = 5): PartFootprint => ({ id, min: [x, 0, z], max: [x + w, 10, z + h], extruders: [1] });

describe('parts that stand on each other', () => {
  it('piles what touches, also through another part, and nothing that is apart', () => {
    const g = piles([part('box', 0, 0), part('top', 2, 10), part('far', 40, 0), part('middle', 1, 5), part('side', 10, 2)]);
    expect(g.map((p) => p.map((q) => q.id).sort())).toEqual([['far'], ['box', 'middle', 'side', 'top']]);
    expect(piles([part('a', 0, 0), part('b', 10.5, 0)])).toHaveLength(2);
  });

  it('goes by where the parts were before the edit, with the sizes they have now', () => {
    const was = new Map([['box', part('box', 0, 0)], ['beside', part('beside', 30, 0)]]);
    const g = pilesBefore([part('box', 0, 0, 40), part('beside', 30, 0)], (id) => was.get(id));
    expect(g).toHaveLength(2);
    expect(g[0]![0]!.max[0]).toBe(40);
  });

  it('moves a pile as one', () => {
    const g = [[part('box', 0, 0), part('top', 5, 5)]];
    expect(around(g[0]!)).toMatchObject({ id: 'box', min: [0, 0, 0], max: [15, 10, 10] });
    expect(together([{ id: 'box', dx: 3, dy: 0 }], g)).toEqual([{ id: 'box', dx: 3, dy: 0 }, { id: 'top', dx: 3, dy: 0 }]);
  });
});

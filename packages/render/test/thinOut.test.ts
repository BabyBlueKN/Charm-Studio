import { expect, it } from 'vitest';
import { thinOut } from '../src/partsView';

it('keeps at most so many points of a drawn line, both ends among them', () => {
  for (const n of [2, 1999, 2000, 2001, 3999, 4000]) {
    const line = Array.from({ length: n }, (_, i) => i), kept = thinOut(line, 2000);
    expect(kept.length).toBe(Math.min(n, 2000));
    expect(kept[0]).toBe(0);
    expect(kept.at(-1)).toBe(n - 1);
    expect(kept.every((v, i) => !i || v > kept[i - 1]!)).toBe(true);
  }
});

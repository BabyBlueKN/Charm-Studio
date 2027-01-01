import { describe, expect, it } from 'vitest';
import { toolChangeDefaults as T } from '@charm-studio/defaults';
import { toolTower } from '../src/toolTower';

describe('the prime tower of a printer with one nozzle and with two', () => {
  it('lays as much on a layer as Bambu Studio does, with a change and without', () => {
    const pla = { primeMm3: 30, flow: 21, kind: 'PLA' }, mm3 = (by: typeof T.one | typeof T.two, h: number, into: number[]): number => toolTower(Array.from({ length: 100 }, () => ({ h, uses: [1, 2] })), [pla, pla], 1.5, 0.28, by)(50, into, 1).laid.reduce((n, [, v]) => n + v, 0);
    // Two PLA filaments, 30 mm3 for a change in the profile; read from sliced files: X2D with layers of 0.2 and 0.12 mm, A1 with 0.2 mm.
    for (const [is, was] of [[mm3(T.two, 0.2, [2]), 53.9], [mm3(T.two, 0.2, []), 19.4], [mm3(T.two, 0.12, [2]), 51.7], [mm3(T.two, 0.12, []), 16.5], [mm3(T.one, 0.2, [2]), 38.9], [mm3(T.one, 0.2, []), 16.7]] as const) { expect(is / was).toBeGreaterThan(0.85); expect(is / was).toBeLessThan(1.15); }
  });
});

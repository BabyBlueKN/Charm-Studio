import { describe, expect, it } from 'vitest';
import { purgeAmountDefaults as D } from '@charm-studio/defaults';
import { purgeAmounts } from '../src/purgeAmounts';

const pla = (...hex: string[]) => hex.map((h) => ({ hex: h, type: 'PLA' }));
/** What Bambu Studio 02.09.02.65 worked out itself, by its command line, for plates with one nozzle and with two (2026-12-28), from each colour to each. */
const REAL: [nozzles: number, hex: string[], amounts: number[]][] = [
  [2, ['#F7D959', '#F55A74', '#C12E1F', '#61C680'], [0, 243, 221, 269, 416, 0, 150, 375, 492, 180, 0, 480, 397, 302, 279, 0]],
  [1, ['#A3D8E1', '#00B1B7', '#0078BF', '#FFFFFF'], [0, 171, 186, 270, 358, 0, 113, 503, 430, 219, 0, 565, 114, 236, 250, 0]],
  [2, ['#6F5034', '#C12E1F', '#000000', '#F55A74'], [0, 240, 180, 240, 210, 0, 150, 180, 384, 600, 0, 900, 180, 150, 90, 0]],
  [1, ['#56B7E6', '#F55A74'], [0, 267, 365, 0]],
  [2, ['#FFFFFF', '#56B7E6', '#AE96D4'], [0, 239, 166, 457, 0, 229, 396, 209, 0]],
];

describe('the purge amounts in a print file', () => {
  it('has one for every change on every nozzle, none of them 0, which Bambu Studio warns about', () => {
    for (const nozzles of [1, 2]) {
      const list = purgeAmounts(pla('#FFFFFF', '#FFFFFF', '#000000'), nozzles).map(Number);
      expect(list).toHaveLength(9 * nozzles);
      list.forEach((v, i) => { const k = i % 9; if (Math.floor(k / 3) === k % 3) expect(v).toBe(0); else expect(v).toBeGreaterThan(50); });
    }
  });
  it('comes to what Bambu Studio works out, or a little under it at most, and never to much more', () => {
    for (const [nozzles, hex, real] of REAL) {
      const mine = purgeAmounts(pla(...hex), nozzles).map(Number);
      real.forEach((r, i) => {
        for (let nozzle = 1; nozzle < nozzles; nozzle++) expect(mine[nozzle * real.length + i]).toBe(mine[i]);
        if (!r) return expect(mine[i]).toBe(0);
        expect(mine[i]!, `${hex[Math.floor(i / hex.length)]} to ${hex[i % hex.length]}`).toBeGreaterThanOrEqual(0.9 * r);
        // Black to a colour close to it takes little; there the room to spare counts most.
        expect(mine[i]!).toBeLessThanOrEqual(Math.max(1.75 * r, r + 200));
      });
    }
  });
  it('takes most after black, and between two materials', () => {
    const [, toPink, fromPink] = purgeAmounts(pla('#000000', '#F55A74'), 1).map(Number) as [number, number, number];
    expect(toPink).toBeGreaterThan(2 * fromPink);
    const [, there, back] = purgeAmounts([{ hex: '#FFFFFF', type: 'PLA' }, { hex: '#FFFFFF', type: 'PETG' }], 2).map(Number) as [number, number, number];
    expect(Math.min(there, back)).toBeGreaterThanOrEqual(D.otherMaterial);
  });
  it('takes as much between a part and the filament that has to come off it, whatever its type says', () => {
    const white = { hex: '#FFFFFF', type: 'PLA' }, [, there, back] = purgeAmounts([white, { ...white, support: true }], 1).map(Number) as [number, number, number];
    expect(Math.min(there, back)).toBeGreaterThanOrEqual(D.otherMaterial);
  });
});

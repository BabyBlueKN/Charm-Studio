import { describe, expect, it } from 'vitest';
import type { Risk } from '@charm-studio/bambu3mf';
import { markOnly, stopsSave, worstFirst } from './standWords';

const risk = (why: Risk['why'], heightMm: number, footHelps = false, failed = false): { risk: Risk } => ({ risk: { why, heightMm, footMm2: 10, ...(footHelps && { footHelps: true as const }), ...(failed && { failed: true as const }) } });
describe('what stops Save', () => {
  it('is a tip as small as those that fell in print, also where a joined foot would do; other tips, a neck and a part that is only tall for its foot are said, and the last has only a mark', () => {
    expect([risk('tip', 90, false, true), risk('tip', 12, true, true), risk('tip', 67), risk('tip', 12, true), risk('neck', 60), risk('top', 40), risk('top', 16, true)].map((p) => [stopsSave(p), markOnly(p)]))
      .toEqual([[true, false], [true, false], [false, false], [false, false], [false, false], [false, false], [false, true]]);
    expect(worstFirst([risk('top', 50), risk('neck', 20), risk('tip', 10), risk('tip', 30)]).map((p) => p.risk.heightMm)).toEqual([30, 10, 20, 50]);
  });
});

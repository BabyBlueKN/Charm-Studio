import { describe, expect, it } from 'vitest';
import { MM_PER_INCH } from '../state/units';
import { rulerScale, rulerTicks } from './rulerScale';

describe('rulers of the 2D view (W-12)', () => {
  it('keeps lines and numbers apart at every zoom, on round numbers', () => {
    for (const unit of ['mm', 'in'] as const) for (let s = 0.5; s <= 400; s *= 1.07) {
      const r = rulerScale(s, unit);
      if (s > 0.6) expect(r.step * s).toBeGreaterThanOrEqual(8.99);
      expect(r.step * r.label * s).toBeGreaterThanOrEqual(41.9);
      const shown = (r.step * r.label) / (unit === 'in' ? MM_PER_INCH : 1);
      if (unit === 'mm') expect(String(Number(shown.toPrecision(6)))).toMatch(/^0?\.?[125]0*$/);
      else expect(Math.log2(shown) % 1).toBeCloseTo(0, 9);
      // The strong lines are whole steps of the fine ones.
      expect(Number.isInteger(r.every)).toBe(true);
    }
  });

  it('zero stands at the centre, with the same numbers on both sides', () => {
    const r = rulerScale(6, 'mm');
    expect(r).toEqual({ step: 5, every: 2, label: 2 });
    const t = rulerTicks(-21, 21, r);
    expect(t.map((x) => x.mm)).toEqual([-20, -15, -10, -5, 0, 5, 10, 15, 20]);
    expect(t.filter((x) => x.label).map((x) => x.mm)).toEqual([-20, -10, 0, 10, 20]);
  });

  it('inches get fractions of an inch', () => {
    const r = rulerScale(6, 'in');
    expect(r.step).toBeCloseTo(25.4 / 16, 9);
    expect(r.step * r.label).toBeCloseTo(25.4 / 2, 9);
  });
});

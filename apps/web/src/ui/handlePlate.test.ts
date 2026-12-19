import { describe, expect, it } from 'vitest';
import { plateGeometry } from '@charm-studio/catalog';
import { handlePlateDefaults, handleSizes } from '@charm-studio/defaults';
import { newRow, planHandles, plateWords, readRows, type HandleRow } from './handlePlate';

const g = plateGeometry(null, { width: 256, depth: 256, height: 256 }, 0.2);
const row = (p: Partial<HandleRow>): HandleRow => ({ ...newRow(), ...p });
const apart = (rows: HandleRow[], p: NonNullable<ReturnType<typeof planHandles>>) => {
  for (const [i, a] of p.placed.entries()) for (const b of p.placed.slice(i + 1)) {
    if (a.plate !== b.plate) continue;
    const need = (rows[a.row]!.sizeMm + rows[b.row]!.sizeMm) / 2 + handlePlateDefaults.gapMm - 1e-6;
    expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(need);
  }
};

describe('a plate of handles', () => {
  it('holds one, ten, or as many as fit, apart from each other and on the plate', () => {
    for (const count of [1, 10]) expect(planHandles(g, [row({ count })])).toMatchObject({ counts: [count], plates: 1 });
    const rows = [row({ fill: true })], full = planHandles(g, rows)!;
    expect(full.counts).toEqual([169]);
    expect(full.plates).toBe(1);
    apart(rows, full);
    for (const h of full.placed) expect(Math.max(Math.abs(h.x), Math.abs(h.y)) + 7.5).toBeLessThanOrEqual(126.001);
  });

  it('mixes designs and sizes, and fills what the other rows leave', () => {
    const rows = [row({ count: 10 }), row({ type: 'flat', sizeMm: 20, count: 5 }), row({ sizeMm: 18, fill: true })];
    const p = planHandles(g, rows)!;
    expect(p.counts.slice(0, 2)).toEqual([10, 5]);
    expect(p.counts[2]).toBeGreaterThan(80);
    expect(p.plates).toBe(1);
    apart(rows, p);
    // One more does not fit: filling is the most there is.
    expect(planHandles(g, rows.map((r, i) => (i === 2 ? { ...r, fill: false, count: p.counts[2]! + 1 } : r)))!.plates).toBe(2);
  });

  it('takes another plate when one is full, and fills every size within the limit', () => {
    expect(planHandles(g, [row({ count: 170 })])!.plates).toBe(2);
    expect(planHandles(g, [row({ count: handlePlateDefaults.maxCount }), row({ count: 1 })])).toBeNull();
    for (let sizeMm = handleSizes.min; sizeMm <= handleSizes.max; sizeMm += 1) expect(planHandles(g, [row({ sizeMm, fill: true })])!.counts[0]).toBeGreaterThan(40);
  });

  it('says what it makes', () => {
    const rows = [row({}), row({ type: 'flat', sizeMm: 18 })];
    expect(plateWords([row({})], [1])).toBe('1 handle');
    expect(plateWords([row({}), row({}), row({ type: 'flat' })], [10, 4, 2])).toBe('14 handles and 2 flat handles');
    expect(plateWords(rows, [10, 5])).toBe('10 handles and 5 flat handles 18 mm');
  });

  it('remembers good rows only', () => {
    const rows = [row({ count: 3 }), row({ type: 'flat', sizeMm: 22, fill: true })];
    expect(readRows(JSON.stringify(rows))).toEqual(rows);
    for (const bad of [null, 'x', '{}', '[null]', '[{"type":"pin","sizeMm":15,"count":1}]', '[{"type":"twist","sizeMm":15.5,"count":1}]', '[{"type":"twist","sizeMm":15,"count":9999}]']) expect(readRows(bad)).toEqual([newRow()]);
    expect(readRows(JSON.stringify([row({ fill: true }), row({ fill: true })])).map((r) => r.fill)).toEqual([true, false]);
  });
});

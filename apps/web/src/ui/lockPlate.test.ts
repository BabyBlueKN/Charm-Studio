import { describe, expect, it } from 'vitest';
import { plateGeometry } from '@charm-studio/catalog';
import { lockParts } from '@charm-studio/defaults';
import { lockCounts, lockWords, planLocks } from './lockPlate';

const g = plateGeometry(null, { width: 256, depth: 256, height: 256 }, 0.2);

describe('a plate of locks', () => {
  it('has the parts of each stamp: two levers, two holders, four pin halves and two clips', () => {
    const p = planLocks(g, 3)!;
    expect(p.plates).toBe(1);
    for (const part of lockParts) expect(p.placed.filter((x) => x.part === part.id)).toHaveLength(3 * part.count);
    expect(lockCounts(1)).toEqual(['2 levers', '2 lock holders', '4 pin halves', '2 clips']);
    expect(lockWords(1)).toBe('locks for 1 stamp');
  });
  it('keeps the parts apart, and fills one plate at most', () => {
    const p = planLocks(g, 'fill')!;
    expect(p.plates).toBe(1);
    expect(p.sets).toBeGreaterThan(5);
    const box = p.placed.map((x) => { const s = lockParts.find((q) => q.id === x.part)!; return [x.x - s.widthMm / 2, x.y - s.depthMm / 2, x.x + s.widthMm / 2, x.y + s.depthMm / 2] as const; });
    box.forEach((a, i) => box.slice(i + 1).forEach((b) => expect(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]).toBe(true)));
  });
  it('refuses none and too many', () => {
    expect(planLocks(g, 0)).toBeNull();
    expect(planLocks(g, 1000)).toBeNull();
  });
});

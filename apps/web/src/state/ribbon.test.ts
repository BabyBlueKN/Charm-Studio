import { describe, expect, it } from 'vitest';
import { parseRibbon, resetRibbon, RIBBON_GROUPS, setRibbon, useRibbon } from './ribbon';

const all = RIBBON_GROUPS.map((g) => g.id);

describe('ribbon groups', () => {
  it('shows every group in order by default and for broken values', () => {
    for (const raw of [null, '{', '7', '{"order":3}']) expect(parseRibbon(raw)).toEqual({ order: all, hidden: [] });
  });
  it('keeps a stored order, drops unknown and repeated groups, and adds missing ones at the end', () => {
    const r = parseRibbon(JSON.stringify({ order: ['view', 'x', 'view', 'shapes'], hidden: ['edges', 'x'] }));
    expect(r.order.slice(0, 2)).toEqual(['view', 'shapes']);
    expect([...r.order].sort()).toEqual([...all].sort());
    expect(r.hidden).toEqual(['edges']);
  });
  it('resets', () => {
    setRibbon({ order: [...all].reverse(), hidden: ['view'] });
    resetRibbon();
    expect(useRibbon.getState()).toEqual({ order: all, hidden: [] });
  });
});

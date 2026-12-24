import { describe, expect, it } from 'vitest';
import { parseRibbon, resetRibbon, RIBBON_GROUPS, setRibbon, useRibbon } from './ribbon';

const all = RIBBON_GROUPS.map((g) => g.id);

describe('ribbon groups', () => {
  it('shows every group in order by default and for broken values', () => {
    for (const raw of [null, '{', '7', '{"order":3}']) expect(parseRibbon(raw)).toEqual({ order: all, hidden: [], folded: [], names: false });
  });
  it('keeps a stored order, drops unknown and repeated groups, and adds missing ones at the end', () => {
    const r = parseRibbon(JSON.stringify({ order: ['measure', 'x', 'measure', 'shapes'], hidden: ['edges', 'x'] }));
    expect(r.order.slice(0, 2)).toEqual(['measure', 'shapes']);
    expect([...r.order].sort()).toEqual([...all].sort());
    expect(r.hidden).toEqual(['edges']);
    // Stored before there was a choice: the groups stay as they were, in the slim column.
    expect(r.names).toBe(false);
    expect(parseRibbon('{"names":true,"folded":["edges"]}')).toEqual({ order: all, hidden: [], folded: ['edges'], names: true });
  });
  it('resets', () => {
    setRibbon({ order: [...all].reverse(), hidden: ['edges'], folded: ['copies'], names: true });
    resetRibbon();
    expect(useRibbon.getState()).toEqual({ order: all, hidden: [], folded: [], names: false });
  });
});

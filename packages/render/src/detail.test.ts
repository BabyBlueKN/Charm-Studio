import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DETAIL_LEVEL,
  DETAIL_ITEMS,
  DETAIL_LEVELS,
  defaultDetail,
  detailLevelOf,
  everythingDetail,
  nearestDetailLevel,
  parseDetail,
} from './detail';
import { dimensionGap, dimensionLines } from './dimensions';

describe('detail levels', () => {
  it('each level shows everything the level below shows', () => {
    for (let i = 1; i < DETAIL_LEVELS.length; i++) {
      for (const { key } of DETAIL_ITEMS) {
        if (DETAIL_LEVELS[i - 1]!.flags[key]) expect(DETAIL_LEVELS[i]!.flags[key]).toBe(true);
      }
    }
  });

  it('starts at Standard, which keeps the overlays the viewport always had', () => {
    const d = defaultDetail();
    expect(detailLevelOf(d)).toBe(DEFAULT_DETAIL_LEVEL);
    expect(DETAIL_LEVELS[DEFAULT_DETAIL_LEVEL]!.name).toBe('Standard');
    for (const k of ['edges', 'handles', 'grid', 'plateLabels'] as const) expect(d[k]).toBe(true);
    expect(d.dimensions).toBe(false);
    expect(d.axes).toBe(false);
  });

  it('Everything turns every overlay on and Model only turns them all off', () => {
    expect(Object.values(everythingDetail()).every(Boolean)).toBe(true);
    expect(Object.values(DETAIL_LEVELS[0]!.flags).some(Boolean)).toBe(false);
  });

  it('names a custom mix as no level and places the slider at the highest level fully shown', () => {
    const f = { ...defaultDetail(), dimensions: true };
    expect(detailLevelOf(f)).toBeNull();
    expect(nearestDetailLevel(f)).toBe(2);
    expect(nearestDetailLevel({ ...defaultDetail(), edges: false })).toBe(0);
    expect(nearestDetailLevel(everythingDetail())).toBe(DETAIL_LEVELS.length - 1);
  });

  it('reads stored flags and falls back per overlay on bad data', () => {
    expect(parseDetail(null)).toEqual(defaultDetail());
    expect(parseDetail('not json')).toEqual(defaultDetail());
    expect(parseDetail('[true]')).toEqual(defaultDetail());
    const f = parseDetail(JSON.stringify({ dimensions: true, grid: false, edges: 'yes', unknown: true }));
    expect(f.dimensions).toBe(true);
    expect(f.grid).toBe(false);
    expect(f.edges).toBe(true); // non-boolean ignored
    expect(Object.keys(f).sort()).toEqual(DETAIL_ITEMS.map((i) => i.key).sort());
  });
});

describe('dimension lines', () => {
  const box = { min: [-10, 5, 2] as [number, number, number], max: [30, 20, 14.5] as [number, number, number] };

  it('labels width, depth and height with the exact box sizes', () => {
    const d = dimensionLines(box);
    expect(d.labels.map((l) => l.axis)).toEqual([0, 1, 2]);
    expect(d.labels[0]!.value).toBeCloseTo(40, 12);
    expect(d.labels[1]!.value).toBeCloseTo(15, 12);
    expect(d.labels[2]!.value).toBeCloseTo(12.5, 12);
  });

  it('draws each dimension outside the box, offset by the gap, with its label in the middle', () => {
    const gap = 6;
    const d = dimensionLines(box, gap);
    const [w, dep, h] = d.labels;
    expect(w!.at).toEqual([10, 5 - gap, 2]);
    expect(dep!.at).toEqual([30 + gap, 12.5, 2]);
    expect(h!.at).toEqual([30 + gap, 5, 8.25]);
    // Three dimension lines and five extension lines (the height shares the depth's bottom one).
    expect(d.segments.length).toBe(8 * 6);
    // Every segment ends on or outside the box footprint in X or Y, never inside it.
    for (let i = 0; i < d.segments.length; i += 3) {
      const [x, y] = [d.segments[i]!, d.segments[i + 1]!];
      const inside = x > box.min[0] && x < box.max[0] && y > box.min[1] && y < box.max[1];
      expect(inside).toBe(false);
    }
  });

  it('leaves out an axis with no extent and keeps the height extension it shared', () => {
    const flat = dimensionLines({ min: [0, 0, 0], max: [10, 0, 5] }, 4);
    expect(flat.labels.map((l) => l.axis)).toEqual([0, 2]);
    expect(flat.segments.length).toBe(6 * 6);
    expect(dimensionLines({ min: [1, 1, 1], max: [1, 1, 1] }).labels).toEqual([]);
  });

  it('scales the gap with the part within readable limits', () => {
    expect(dimensionGap([0, 0, 0], [1, 1, 1])).toBe(3);
    expect(dimensionGap([0, 0, 0], [100, 0, 0])).toBeCloseTo(10, 12);
    expect(dimensionGap([0, 0, 0], [1000, 1000, 1000])).toBe(25);
  });
});

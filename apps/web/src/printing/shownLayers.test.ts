import { describe, expect, it } from 'vitest';
import { LAYER_LIMITS, readLayers } from '@charm-studio/bambu3mf/layers';
import { sampleCode } from './layersSample';
import { buffersOf, LINE_GROUPS, showPlate } from './shownLayers';

const plate = (o: Parameters<typeof sampleCode>[0] = {}) => readLayers(new TextEncoder().encode(sampleCode(o)), LAYER_LIMITS, o.piece ? [{ x0: 95, y0: 95, x1: 125, y1: 125 }] : []);

describe('what the page draws of a plate', () => {
  it('puts height, size, group and filament beside each line', () => {
    const p = plate({ layers: 3 }), s = showPlate(p), group = (i: number) => LINE_GROUPS[s.lines.look[4 * i]!];
    expect([s.count, s.layers.length, s.outside]).toEqual([p.count, 3, null]);
    expect([group(0), s.lines.look[1], [...s.lines.size.slice(0, 2)], s.lines.z[0]]).toEqual(['outside', 0, [420, 200], expect.closeTo(0.2)]);
    expect(s.lines.z[s.layers[2]!.from]).toBeCloseTo(0.6);
    expect(s.groups).toEqual(['outside', 'filling', 'support', 'tower']);
    expect([s.box.min.slice(0, 2), s.box.max[2]]).toEqual([[52, 50], expect.closeTo(0.6)]);
    expect(buffersOf(s)).toHaveLength(4);
  });
  it("shares out the slicer's own total", () => {
    const p = plate({ layers: 4 }), s = showPlate(p), ours = p.filaments.reduce((n, f) => n + f.grams, 0), scale = p.slicerGrams / ours;
    expect(s.grams).toBe(p.slicerGrams);
    expect(s.filaments.reduce((n, f) => n + f.grams, 0)).toBeCloseTo(s.grams, 6);
    expect(s.thrown.flushed).toBeCloseTo(scale * p.layers.reduce((n, l) => n + l.flushedGrams, 0), 8);
    expect(s.thrown.flushed).toBeGreaterThan(0);
    expect(s.thrown.support).toBeGreaterThan(0);
    expect([s.thrown.piece, s.thrown.brim, s.changes, s.inTurn]).toEqual([0, 0, 4, false]);
  });
  it('knows a purge piece, and parts that are printed one after another', () => {
    const s = showPlate(plate({ layers: 3, turns: 2, piece: true }));
    expect(s.inTurn).toBe(true);
    expect(s.layers.map((l) => Math.round(l.z * 10))).toEqual([2, 4, 6, 2, 4, 6]);
    expect(s.groups).toContain('piece');
    expect(s.thrown.piece).toBeGreaterThan(0);
  });
  it('keeps what is seen from outside apart on a large plate', () => {
    const s = showPlate(plate({ layers: 3 }), 5), { lines, to } = s.outside!, n = to.at(-1)!;
    expect([lines.xy.length, lines.z.length, lines.size.length, lines.look.length]).toEqual([4 * n, n, 2 * n, 4 * n]);
    const hidden = Array.from({ length: s.count }, (_, i) => LINE_GROUPS[s.lines.look[4 * i]!]).filter((g) => g === 'filling' || g === 'inside').length;
    expect(n).toBe(s.count - hidden);
    expect(Array.from({ length: n }, (_, i) => lines.look[4 * i]!)).not.toContain(LINE_GROUPS.indexOf('filling'));
    expect([...to]).toEqual([...to].sort((a, b) => a - b));
    expect(buffersOf(s)).toHaveLength(9);
  });
});

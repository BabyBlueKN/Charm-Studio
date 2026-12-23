/** The ready-made shapes of the drawing page are those of the shape library (W-63, slice 6). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bounds, cookieShape, cookieShapeBox, type CookieShape, type Ring } from '@charm-studio/contours';
import { addReadyShape, addRectangle, emptySketch, moveLines, READY_SHAPES, resizeShape, sampleSegment, sketchExtent, sketchProfile, solveSketch } from '../src';

const distToRing = (p: readonly number[], r: Ring): number => Math.min(...r.map((a, i) => {
  const b = r[(i + 1) % r.length]!, dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0]! - a[0]) * dx + (p[1]! - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + k * dx - p[0]!, a[1] + k * dy - p[1]!);
}));
/** The outline of the flower in the picture library, scaled and centred as the others are. */
function flower(size: number): Ring {
  const svg = readFileSync(new URL('../../../apps/web/public/library/flower.svg', import.meta.url), 'utf8');
  const rings = [...svg.matchAll(/M([^MZ]+)Z/g)].map((m) => m[1]!.split('L').map((p) => p.trim().split(/\s+/).map(Number) as [number, number]));
  const span = (r: Ring) => { const b = bounds([{ outer: r, holes: [] }])!; return Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]); };
  const outer = rings.reduce((a, b) => (span(b) > span(a) ? b : a)), b = bounds([{ outer, holes: [] }])!, k = size / span(outer);
  return outer.map(([x, y]) => [(x - (b.min[0] + b.max[0]) / 2) * k, -(y - (b.min[1] + b.max[1]) / 2) * k]);
}
const centred = (r: Ring): Ring => { const b = bounds([{ outer: r, holes: [] }])!; return r.map(([x, y]) => [x - (b.min[0] + b.max[0]) / 2, y - (b.min[1] + b.max[1]) / 2]); };

describe('ready-made shapes', () => {
  it.each(READY_SHAPES.map((r) => r.id))('%s is closed, solved, and within 0.1 mm of the original at 65 mm', (id) => {
    const made = addReadyShape(emptySketch(), id, 0, 0, 65)!.sketch;
    expect(solveSketch(made)).toMatchObject({ status: 'ok' });
    expect(made.entities.length).toBeLessThanOrEqual(36);
    const p = sketchProfile(made);
    expect([p.regions.length, p.regions[0]!.holes.length, p.issues, p.chains.length]).toEqual([1, 0, [], 0]);
    const mine = p.regions[0]!.outer.segments.flatMap((g) => sampleSegment(g, 0.002)), its = id === 'flower' ? flower(65) : centred(cookieShape(id as CookieShape, ...cookieShapeBox(id as CookieShape, 65))[0]!.outer);
    expect(Math.max(...mine.map((q) => distToRing(q, its)))).toBeLessThan(0.1);
    expect(Math.max(...its.map((q) => distToRing(q, mine)))).toBeLessThan(0.1);
  });

  it('goes where it is put, at its size, beside what is there, and can be changed like a drawn one', () => {
    const first = addRectangle(emptySketch(), 0, 0, 30, 20), r = addReadyShape(first, 'heart', 80, 10, 20)!;
    expect(r.sketch.entities.slice(0, 4)).toEqual(first.entities);
    expect(r.ids).toHaveLength(16);
    const e = sketchExtent(r.sketch, new Set(r.ids))!;
    expect(Math.max(e.max[0] - e.min[0], e.max[1] - e.min[1])).toBeCloseTo(20, 1);
    expect((e.min[0] + e.max[0]) / 2).toBeCloseTo(80, 1);
    const wide = resizeShape(r.sketch, 'wide', 40, true, new Set(r.ids));
    expect(wide.ok && solveSketch(wide.sketch).status).toBe('ok');
    expect(moveLines(r.sketch, new Set(r.ids), 5, 5, true)).not.toBeNull();
    expect(addReadyShape(first, 'dragon', 0, 0, 20)).toBeNull();
  });
});

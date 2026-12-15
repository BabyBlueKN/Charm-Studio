import { describe, expect, it } from 'vitest';
import { measureLineArt, spotWords } from '../src/index';
import type { Raster } from '../src/types';

/** White canvas with black rectangles [x0, y0, x1, y1] (inclusive pixels). */
function canvas(w: number, h: number, rects: [number, number, number, number][]): Raster {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [a, b, c, d] of rects) for (let y = b; y <= d; y++) for (let x = a; x <= c; x++) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
  return { width: w, height: h, data };
}
const std = { minFeatureWidthMm: 0.5, minGapMm: 0.6 };

describe('measureLineArt', () => {
  // Two 8 px bars, 300 px long (= 60 mm, so 0.2 mm per px): 2 px apart = 0.4 mm, or 10 px = 2 mm.
  it('finds two lines closer than the minimum gap, and where', () => {
    const m = measureLineArt(canvas(340, 80, [[20, 20, 319, 27], [20, 30, 319, 37]]), { angleDeg: 0, longestMm: 60, ...std });
    expect(m.longestMm).toBeCloseTo(60, 1);
    expect(m.gaps).toHaveLength(1);
    expect(m.gaps[0]!.widthMm).toBeGreaterThan(0.2);
    expect(m.gaps[0]!.widthMm).toBeLessThan(0.6);
    expect(spotWords(m.gaps[0]!)).toBe('centre');
    expect(m.thin).toHaveLength(0);
  });

  it('passes lines that keep the gap, and reports thin lines separately', () => {
    expect(measureLineArt(canvas(340, 80, [[20, 20, 319, 27], [20, 38, 319, 45]]), { angleDeg: 0, longestMm: 60, ...std }).gaps).toHaveLength(0);
    const thin = measureLineArt(canvas(340, 80, [[20, 20, 319, 21], [20, 40, 319, 47]]), { angleDeg: 0, longestMm: 60, ...std });
    expect(thin.thin.length).toBeGreaterThan(0);
  });

  it('measures at the size after the rotation', () => {
    // A 300 x 300 px square turned 45° is about 424 px across: at 60 mm, each px is smaller.
    const sq = canvas(340, 340, [[20, 20, 319, 319]]);
    expect(measureLineArt(sq, { angleDeg: 45, longestMm: 60, ...std }).longestMm).toBeCloseTo(60 / Math.SQRT2, 0);
  });

  it('tells line ends and sharp junctions apart from separate pieces and small loops', () => {
    // A 0.8 mm line end stopping 2 px (0.4 mm) short of a crossing line: a near-join.
    const end = measureLineArt(canvas(340, 340, [[20, 160, 319, 163], [160, 20, 163, 157]]), { angleDeg: 0, longestMm: 60, ...std });
    expect(end.gaps).toHaveLength(0);
    expect(end.nearJoins.length).toBeGreaterThan(0);
    // A V of one piece (two bars joined at the bottom, 3 px apart for 100 px): one piece, so not a problem.
    const v = measureLineArt(canvas(340, 200, [[20, 20, 27, 150], [31, 20, 38, 150], [20, 150, 38, 157]]), { angleDeg: 0, longestMm: 60, ...std });
    expect(v.gaps).toHaveLength(0);
    // A small ring whose inside is 2 px (0.4 mm) across, beside a long bar: the loop fills in.
    const ring = measureLineArt(canvas(340, 80, [[20, 60, 319, 67], [150, 20, 159, 21], [150, 24, 159, 25], [150, 20, 151, 25], [158, 20, 159, 25]]), { angleDeg: 0, longestMm: 60, ...std });
    expect(ring.gaps).toHaveLength(1);
  });

  it('names spots in plain words', () => {
    expect(spotWords({ x: 0.1, y: 0.1 })).toBe('upper left');
    expect(spotWords({ x: 0.9, y: 0.5 })).toBe('middle right');
    expect(spotWords({ x: 0.5, y: 0.9 })).toBe('lower middle');
  });
});

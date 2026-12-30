import { describe, expect, it } from 'vitest';
import { analyzeWidths, countHoles, difference, narrowGaps, normalize, rect, offset, strokePolylines, thicken, thinLines, thinParts, totalArea, union, validateRegions, type Region } from '../src/index';
import { contourDefaults } from '@charm-studio/defaults';
import { withoutFolds } from '../src/thicken';

const W = 1.0; // default minimum feature width
const G = 0.6; // default minimum gap
const opts = { minFeatureWidthMm: W, minGapMm: G, stepMm: 0.05 };

/** A ring (annulus) as one region, approximated by a 256-gon. */
function annulus(cx: number, cy: number, r0: number, r1: number): Region {
  const n = 256;
  const c = (r: number, dir: 1 | -1) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((dir * 2 * Math.PI * i) / n), cy + r * Math.sin((dir * 2 * Math.PI * i) / n)] as [number, number]);
  return { outer: c(r1, 1), holes: [c(r0, -1)] };
}
const area = totalArea;

describe('feature-width analysis', () => {
  it('a 10 mm square has no thin parts: its corners are not mistaken for thin strokes', () => {
    expect(thinParts([rect(0, 0, 10, 10)], W)).toHaveLength(0);
  });

  it('a 1.0 mm bar meets a 1.0 mm minimum exactly; a 0.99 mm bar does not', () => {
    expect(thinParts([rect(0, 0, 20, 1.0)], W)).toHaveLength(0);
    expect(thinParts([rect(0, 0, 20, 0.99)], W)).toHaveLength(1);
  });

  it('finds only the thin spur on a thick block and measures it to 0.01 mm', () => {
    const shape = normalize([rect(0, 0, 10, 10), rect(10, 4.8, 18, 5.2)]); // 0.4 mm spur, 8 mm long
    const a = analyzeWidths(shape, { minFeatureWidthMm: W, minGapMm: G });
    expect(a.thin).toHaveLength(1);
    expect(a.minWidthMm!).toBeGreaterThan(0.37); // 2·area/perimeter of an 8 × 0.4 strip is 0.38
    expect(a.minWidthMm!).toBeLessThan(0.41);
    // The reported thin part is the spur, not the block.
    expect(area(a.thin)).toBeGreaterThan(0.4 * 7);
    expect(area(a.thin)).toBeLessThan(0.4 * 8 + 0.2);
  });

  it('finds a 0.3 mm gap between two bars, and a too-small counter, and measures them', () => {
    const bars = [rect(0, 0, 10, 3), rect(0, 3.3, 10, 6)];
    const g = analyzeWidths(bars, { minFeatureWidthMm: W, minGapMm: G });
    expect(g.narrowGaps).toHaveLength(1);
    expect(g.minGapMm!).toBeGreaterThan(0.27);
    expect(g.minGapMm!).toBeLessThan(0.31);
    // A ring whose hole is only 0.5 mm across: the counter is a narrow gap.
    expect(narrowGaps([annulus(0, 0, 0.25, 3)], G)).toHaveLength(1);
    expect(narrowGaps([annulus(0, 0, 1, 3)], G)).toHaveLength(0);
  });

  it('a right-angle inner corner is not a narrow gap', () => {
    const L = normalize([rect(0, 0, 10, 2), rect(0, 0, 2, 10)]);
    expect(narrowGaps(L, G)).toHaveLength(0);
  });

  it('flags features narrower than two nozzle lines', () => {
    const a = analyzeWidths([rect(0, 0, 20, 0.35)], { minFeatureWidthMm: W, minGapMm: G, nozzleMm: 0.2 });
    expect(a.issues.map((i) => i.code)).toContain('nozzle');
  });
});

describe('intelligent thickening', () => {
  it('thickens a lone 0.4 mm stroke to at least the 1 mm minimum and keeps the original inside', () => {
    const a = [rect(0, 0, 20, 0.4)];
    const r = thicken(a, opts);
    expect(thinParts(r.regions, W)).toHaveLength(0);
    expect(area(difference(a, r.regions))).toBeLessThan(1e-6); // nothing of the original was removed
    expect(r.remainingThin).toHaveLength(0);
    expect(r.alternatives).toHaveLength(0);
    // Local, not uniform: grown by about 0.3 mm per side, not more.
    expect(area(r.regions)).toBeLessThan(21.2 * 1.2);
  });

  it('leaves parts that are already wide enough exactly as drawn', () => {
    const shape = normalize([rect(0, 0, 10, 10), rect(10, 4.8, 18, 5.2)]);
    const r = thicken(shape, opts);
    // The block's far edges did not move.
    const far = difference([rect(-1, -1, 4, 11)], r.regions);
    expect(area(far)).toBeCloseTo(5 * 12 - 4 * 10, 6); // the window holds 4 × 10 mm of the block
    expect(thinParts(r.regions, W)).toHaveLength(0);
  });

  it('never merges two details: a thin stroke 0.8 mm from a block keeps at least the minimum gap', () => {
    const a = [rect(0, 0, 10, 10), rect(-5, 10.8, 15, 11.2)]; // 0.4 mm stroke, 0.8 mm above the block
    const r = thicken(a, opts);
    expect(r.regions).toHaveLength(2); // still two separate details
    expect(narrowGaps(r.regions, G - 0.01)).toHaveLength(0); // no gap below 0.6 mm
    expect(area(difference(a, r.regions))).toBeLessThan(1e-6);
    // It grew away from the block instead: the stroke now meets the minimum.
    expect(thinParts(r.regions, W)).toHaveLength(0);
  });

  it('preserves letter counters: a thin "O" keeps its hole open', () => {
    const o = [annulus(0, 0, 2.0, 2.4)]; // 0.4 mm stroke, 4 mm counter
    const r = thicken(o, opts);
    expect(countHoles(r.regions)).toBe(1);
    expect(thinParts(r.regions, W)).toHaveLength(0);
    expect(narrowGaps(r.regions, G - 0.01)).toHaveLength(0);
  });

  it('reports a conflict with alternatives instead of forcing it: two thin strokes 0.3 mm apart', () => {
    const a = [rect(0, 0, 20, 0.4), rect(0, 0.7, 20, 1.1)];
    const r = thicken(a, { ...opts, longestMm: 65 });
    // The gap that was already narrow is not reduced further and the strokes do not merge.
    expect(r.regions).toHaveLength(2);
    expect(area(difference(a, r.regions))).toBeLessThan(1e-6);
    expect(r.issues.map((i) => i.code)).toContain('thicken-conflict');
    expect(r.alternatives.map((x) => x.code)).toEqual(['enlarge', 'reduce-minimum', 'adjust-spacing', 'remove-thin']);
    const enlarge = r.alternatives[0]!;
    expect(enlarge.longestMm!).toBeGreaterThan(65);
  });

  it('manual extra thickness grows every outline but still never closes a gap', () => {
    const a = [rect(0, 0, 10, 3), rect(0, 4, 10, 7)]; // 1 mm gap
    const r = thicken(a, { ...opts, minFeatureWidthMm: 0, extraOutlineMm: 0.5 });
    expect(r.regions).toHaveLength(2);
    expect(narrowGaps(r.regions, G - 0.01)).toHaveLength(0);
    expect(area(r.regions)).toBeGreaterThan(area(a) + 10); // grew on the outside
  });

  it('results are valid geometry for the solid modeller', () => {
    const a = [annulus(0, 0, 2.0, 2.4), rect(3, -0.2, 12, 0.2)];
    const r = thicken(a, opts);
    expect(validateRegions(r.regions).crossings).toBe(0);
  });

  it('keeps the counter of an island that sits inside another counter (review finding)', () => {
    // Outer frame with a counter; inside it, an island frame with its own counter; a thin stroke
    // on the outside makes thickening run. Both counters must survive.
    const frame = (lo: number, hi: number, t: number) => difference([rect(lo, lo, hi, hi)], [rect(lo + t, lo + t, hi - t, hi - t)]);
    const outer = normalize([...frame(0, 40, 5), rect(40, 19.8, 46, 20.2)]);
    const island = frame(10, 30, 2);
    // Both region orders: the hole-ownership bug depended on which counter was listed first.
    for (const a of [[...outer, ...island], [...island, ...outer]]) {
      expect(a.reduce((k, g) => k + g.holes.length, 0)).toBe(2);
      const r = thicken(a, opts);
      expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
      expect(r.regions.reduce((k, g) => k + g.holes.length, 0)).toBe(2);
      expect(r.addedAreaMm2).toBeGreaterThan(0.5); // the stroke was thickened, not reverted
    }
  });

  it('a loop with a small opening, as in the O and the 0 of a script font, is closed but never filled', () => {
    // 0.3 mm lines, 8 mm across inside; the opening is 0.5 mm, less than the least gap.
    const loop = difference([annulus(0, 0, 4, 4.3)], [rect(3.5, -0.25, 5, 0.25)]);
    expect(countHoles(loop)).toBe(0);
    const r = thicken(loop, opts);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    // The bridge over the opening is as wide as every other line.
    expect(thinLines(r.regions, opts.minFeatureWidthMm)).toEqual([]);
    // The room inside stays: a circle of 7 mm at least is free of material.
    expect(area(difference([{ outer: annulus(0, 0, 1, 3.5).outer, holes: [] }], r.regions))).toBeCloseTo(area([{ outer: annulus(0, 0, 1, 3.5).outer, holes: [] }]), 3);
  });

  it('a face inside a loop with a small opening stays: fine lines in it never fill the loop', () => {
    const loop = difference([annulus(0, 0, 10, 10.3)], [rect(9, -0.25, 13, 0.25)]), eyes = [-3, 3].map((x): Region => ({ outer: annulus(x, 3, 0.5, 1).outer, holes: [] }));
    const lines = [-4, -3.4, -2.8].map((y) => rect(-3, y, 3, y + 0.3)), face = normalize([...loop, ...eyes, ...lines]);
    const r = thicken(face, opts);
    expect(r.regions).toHaveLength(6);
    expect(countHoles(r.regions)).toBe(1);
    // Filled it would be 358 mm2.
    expect(totalArea(r.regions)).toBeLessThan(100);
  });

  it('a pocket narrower than the least gap is still filled', () => {
    // The same loop, 0.7 mm across inside: grown lines leave less than 0.6 mm.
    const loop = difference([annulus(0, 0, 0.35, 0.65)], [rect(0, -0.05, 1, 0.05)]);
    const r = thicken(loop, opts);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(countHoles(r.regions)).toBe(0);
  });

  it('a pin hole is filled also when the least gap was set to 0', () => {
    const loop = difference([annulus(0, 0, 0.3, 0.5)], [rect(0, -0.05, 1, 0.05)]);
    expect(countHoles(thicken(loop, { minFeatureWidthMm: 0.5, minGapMm: 0, stepMm: 0.05 }).regions)).toBe(0);
  });

  it('reports when growth at the outer edge makes the design larger than drawn (review finding)', () => {
    const a = [rect(0, 0, 10, 0.4)]; // a 0.4 mm strip: its width is the design's outer dimension
    const r = thicken(a, opts);
    const size = r.issues.find((i) => i.code === 'thicken-size');
    expect(size?.message).toMatch(/drawn at 10 × 0\.4 mm/);
  });
});

describe('centre-line thickening (1.1.3: thickened pictures had stepped, lumpy edges)', () => {
  // A tapered smile: a crescent 0.8 mm wide in the middle, narrowing to 0.15 mm at the ends.
  const arc = (r: number, t: number) => [r * Math.cos(t), -r * Math.sin(t)] as [number, number];
  const n = 200, a0 = 0.35, a1 = Math.PI - 0.35;
  const half = (i: number) => 0.075 + 0.325 * Math.sin((Math.PI * i) / n);
  const outer = Array.from({ length: n + 1 }, (_, i) => arc(8 + half(i), a0 + ((a1 - a0) * i) / n));
  const inner = Array.from({ length: n + 1 }, (_, i) => arc(8 - half(n - i), a1 - ((a1 - a0) * i) / n));
  const smile: Region[] = normalize([{ outer: [...outer, ...inner], holes: [] }]);
  // The ideal result: the drawing plus an even 1 mm stroke along its centre line with round ends.
  const centre = Array.from({ length: n + 1 }, (_, i) => arc(8, a0 + ((a1 - a0) * i) / n));
  const ideal = union(smile, strokePolylines([centre], W + contourDefaults.thickenCentreLineMarginMm, [false], 'round', 'round'));

  it('widens a tapered stroke evenly, close to the ideal round-ended stroke', () => {
    const r = thicken(smile, opts);
    expect(r.issues.filter((i) => i.severity !== 'info')).toEqual([]);
    expect(r.remainingThin).toEqual([]);
    expect(area(difference(smile, r.regions))).toBeLessThan(1e-4); // the drawing is kept
    // Within 0.04 mm of the ideal everywhere (both ways): no ledges, no lumps.
    const within = (x: Region[], y: Region[], d: number) => area(difference(x, offset(y, d)));
    const dev = within(r.regions, ideal, 0.04) + within(ideal, r.regions, 0.04);
    // Measured 0.004 mm² (the round ends of the taper's tips); step growth alone: 0.41 mm².
    expect(dev).toBeLessThan(0.01);
    // Step growth alone (before 1.1.3) leaves ledges that this check finds.
    const stepOnly = thicken(smile, { ...opts, stepMm: 0.1, centreLine: false });
    const devStep = within(stepOnly.regions, ideal, 0.04) + within(ideal, stepOnly.regions, 0.04);
    expect(devStep).toBeGreaterThan(5 * dev);
  });

  it('joins a tapering line to the frame it runs into, and keeps every counter', () => {
    // A 0.6 mm frame with a counter, and a 0.4 mm line that tapers into it at an angle.
    const frame = difference([rect(0, 0, 20, 12)], [rect(0.6, 0.6, 19.4, 11.4)]);
    const line: Region = { outer: [[3, 0.6], [9, 7], [9, 7.4], [3, 0.601]], holes: [] };
    const a = normalize([...frame, line]);
    const holes = countHoles(a);
    const r = thicken(a, opts);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(countHoles(r.regions)).toBe(holes);
    expect(area(difference(a, r.regions))).toBeLessThan(1e-4);
    // Only the line's tip inside the drawing's own narrow wedge may stay thin.
    expect(area(r.remainingThin)).toBeLessThan(0.2);
    // No space narrower than the minimum that the drawing did not have.
    const fresh = difference(narrowGaps(r.regions, G), offset(narrowGaps(a, G), 0.02)).filter((g) => area([g]) > 1e-3);
    expect(fresh).toEqual([]);
  });
});

describe('folds in an outline', () => {
  it('an edge that runs back over itself goes straight on, and nothing else changes', () => {
    // Along the bottom to 6, back to 4, on to 10; the same in the hole, and a real tip that stays.
    const g: Region = { outer: [[0, 0], [6, 0], [4, 0.0002], [10, 0], [10, 10], [5.1, 10], [5, 14], [4.9, 10], [0, 10]], holes: [[[3, 3], [3, 6], [3, 5], [3, 7], [7, 7], [7, 3]]] };
    const [r] = withoutFolds([g]);
    expect(r!.outer).toHaveLength(8);
    expect(r!.outer).toContainEqual([5, 14]);
    expect(r!.holes[0]).toHaveLength(5);
    expect(totalArea(difference([g], [r!])) + totalArea(difference([r!], [g]))).toBeLessThan(2e-3);
  });
  it('a fold that reaches back past a round corner leaves no spike there', () => {
    // The corner at the left bends down from (0, 0); the bottom runs to 6, back to -1 in the air, and on to 10.
    const g: Region = { outer: [[-2, 5], [-1.5, 1.5], [0, 0.02], [0.2, 0.0002], [6, 0], [-1, 0], [10, 0], [10, 10], [-2, 10]], holes: [] };
    const [r] = withoutFolds([g]);
    expect(r!.outer.every(([x, y]) => x !== -1 || y !== 0)).toBe(true);
    expect(Math.min(...r!.outer.filter(([, y]) => y < 0.01).map(([x]) => x))).toBeCloseTo(0.2, 1);
    expect(validateRegions([r!]).valid).toBe(true);
  });
  it('a shape without folds is handed back as it is', () => {
    const g = annulus(0, 0, 3, 5);
    expect(withoutFolds([g])[0]).toBe(g);
  });
});

/** Crossing detection and drafting of artwork that touches itself (1.1.1: a thickened picture took minutes). */
import { describe, expect, it } from 'vitest';
import { boundaryGrid, crossingPoints, draftProfile, draftRegion } from '../src/index';
import type { Region } from '../src/types';

describe('crossingPoints', () => {
  it('finds crossings and touches, ignores neighbouring segments and separate collinear segments', () => {
    // A bow tie: segments 0 (0,0)-(2,2) and 2 (2,0)-(0,2) cross.
    const bow: [number, number][] = [[0, 0], [2, 2], [2, 0], [0, 2]];
    expect([...crossingPoints([bow])].sort()).toEqual(['0:0', '0:1', '0:2', '0:3']);
    // A plain square: no crossings.
    expect(crossingPoints([[[0, 0], [1, 0], [1, 1], [0, 1]]]).size).toBe(0);
    // Two rings touching at a corner count.
    expect(crossingPoints([[[0, 0], [1, 0], [1, 1], [0, 1]], [[1, 1], [2, 1], [2, 2], [1, 2]]]).size).toBeGreaterThan(0);
    // Collinear but apart: not a crossing.
    expect(crossingPoints([[[0, 0], [1, 0], [1, -1]], [[3, 0], [4, 0], [4, 1]]]).size).toBe(0);
  });

  it('matches a brute-force check on many random segments', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 10;
    const rings: [number, number][][] = [];
    for (let r = 0; r < 6; r++) rings.push(Array.from({ length: 40 }, () => [rnd(), rnd()] as [number, number]));
    const fast = crossingPoints(rings);
    const brute = new Set<string>();
    const segs = rings.flatMap((ring, r) => ring.map((p, i) => ({ r, i, p, q: ring[(i + 1) % ring.length]! })));
    for (let a = 0; a < segs.length; a++)
      for (let b = a + 1; b < segs.length; b++) {
        const A = segs[a]!, B = segs[b]!;
        if (A.r === B.r) {
          const n = rings[A.r]!.length;
          if ((A.i + 1) % n === B.i || (B.i + 1) % n === A.i) continue;
        }
        const d1 = [A.q[0] - A.p[0], A.q[1] - A.p[1]], d2 = [B.q[0] - B.p[0], B.q[1] - B.p[1]];
        const den = d1[0]! * d2[1]! - d1[1]! * d2[0]!;
        if (Math.abs(den) < 1e-18) continue;
        const w = [B.p[0] - A.p[0], B.p[1] - A.p[1]];
        const t = (w[0]! * d2[1]! - w[1]! * d2[0]!) / den, u = (w[0]! * d1[1]! - w[1]! * d1[0]!) / den;
        if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9)
          for (const s of [A, B]) {
            brute.add(`${s.r}:${s.i}`);
            brute.add(`${s.r}:${(s.i + 1) % rings[s.r]!.length}`);
          }
      }
    expect([...fast].sort()).toEqual([...brute].sort());
  });
});

describe('drafting artwork whose outline touches itself', () => {
  it('stops repairing once nothing can change', () => {
    // Two wavy lobes joined at one point: the outline passes through the origin twice, a crossing
    // at zero flare that no amount of flare reduction removes (as in thickened, traced pictures).
    // Before 1.1.1 every such region ran all 40 repair rounds (2.4 s here; 6 s per goat region).
    const lobe = (sx: number, n: number): [number, number][] =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * 2 * Math.PI + Math.PI;
        const r = 10 + 0.2 * Math.sin(a * 40);
        return [sx * (r + r * Math.cos(a)), sx * -r * Math.sin(a)] as [number, number];
      });
    const region: Region = { outer: [...lobe(1, 6000), ...lobe(-1, 6000)], holes: [] };
    const d = draftRegion(region, draftProfile(3, 3, 0.6, 0.02), { grid: boundaryGrid([region]), index: 0 }, { fanTolMm: 0.005, gapMarginMm: 0.05 });
    expect(d.repairRounds).toBeLessThanOrEqual(20);
    expect(d.walls.length).toBeGreaterThan(0);
    // 0.616 with the old repair loop; 0.475 since 1.1.3, because flare now returns gradually
    // around the points held at zero instead of jumping back (no notches in the wall's foot).
    expect(d.draftScale).toBeGreaterThan(0.45);
  });

  it('the wall foot has no notches: flare changes gradually along the outline (1.1.3)', () => {
    // A ring whose two halves pass close together: the clamp and repair must cut flare there.
    // Every base point's distance to the artwork may change by at most the flare slope (0.5) times
    // the distance to its neighbour, plus the facet tolerance: a notch would jump by ~0.7 mm.
    const lobe = (sx: number, n: number): [number, number][] =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * 2 * Math.PI + Math.PI;
        const r = 10 + 0.2 * Math.sin(a * 40);
        return [sx * (r + r * Math.cos(a)), sx * -r * Math.sin(a)] as [number, number];
      });
    const region: Region = { outer: [...lobe(1, 3000), ...lobe(-1, 3000)], holes: [] };
    const d = draftRegion(region, draftProfile(3, 3, 0.6, 0.02), { grid: boundaryGrid([region]), index: 0 }, { fanTolMm: 0.005, gapMarginMm: 0.05 });
    const ring = region.outer;
    const toArt = (p: [number, number]) => {
      let best = Infinity;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
      }
      return best;
    };
    const base = d.base.outer;
    const flare = base.map((p) => toArt(p as [number, number]));
    let worst = 0;
    for (let i = 0; i < base.length; i++) {
      const j = (i + 1) % base.length;
      const step = Math.hypot(base[j]![0] - base[i]![0], base[j]![1] - base[i]![1]);
      worst = Math.max(worst, Math.abs(flare[j]! - flare[i]!) - 0.5 * step);
    }
    expect(worst).toBeLessThan(0.05);
  });
});

describe('1.1.4 default draft (5°, owner decision)', () => {
  it('a 0.5 mm top over 3 mm reaches at least 1.0 mm at the wall foot; embossing keeps 3°', async () => {
    const { stampDefaults } = await import('@charm-studio/defaults');
    const d = stampDefaults.debossing;
    expect(d.draftDeg).toBe(5);
    expect(stampDefaults.embossing.draftDeg).toBe(3);
    // No fillet: the last level is the wall foot, one side's outward offset.
    const p = draftProfile(d.detailHeightMm, d.draftDeg, 0);
    const foot = d.minTopWidthMm + 2 * p.at(-1)!.s;
    expect(foot).toBeCloseTo(0.5 + 6 * Math.tan((5 * Math.PI) / 180), 9); // 1.02496 mm
    expect(foot).toBeGreaterThanOrEqual(1.0);
  });
});

// Regression (2026-12-11, owner report: "Kayden" in Bút Lụa never finished): the last redraft rounds
// asked for a 1e6 mm margin, and every flare point then scanned millions of grid cells.
describe('drafting with no room at all', () => {
  it('an infinite margin gives straight walls at once', () => {
    const region: Region = { outer: [[0, 0], [10, 0], [10, 4], [0, 4]], holes: [] };
    const other: Region = { outer: [[10.2, 0], [20, 0], [20, 4], [10.2, 4]], holes: [] };
    const levels = draftProfile(3, 5, 0.6, 0.02);
    const grid = boundaryGrid([region, other]);
    const t0 = performance.now();
    const d = draftRegion(region, levels, { grid, index: 0 }, { fanTolMm: 0.005, gapMarginMm: Infinity });
    expect(performance.now() - t0).toBeLessThan(200);
    expect(d.maxFlareMm).toBe(0);
    expect(d.draftScale).toBe(0);
  });
});

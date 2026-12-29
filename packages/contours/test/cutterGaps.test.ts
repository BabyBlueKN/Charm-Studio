import { cutterDefaults, cutterTightLengthMm } from '@charm-studio/defaults';
import { defaultCutterSettings } from '@charm-studio/document';
import { expect, it } from 'vitest';
import { crowdedGaps, cutterContours, difference, normalize, opening, rect, silhouetteCutter, thinLines, type PolyFace, type Region, type Vec2 } from '../src';

const settings = defaultCutterSettings(), { clearanceMm } = settings, edge = settings.cuttingEdgeMm;
const longest = (g: Region) => Math.max(...g.outer.flatMap((p) => g.outer.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))));
/** Pieces long enough to matter, without hairlines of the search. */
const long = (rs: Region[]) => opening(rs, 0.02, 0.005).filter((g) => longest(g) > cutterTightLengthMm);
/** Two blocks joined at one end, `gapMm` of free cookie between them. */
const bay = (gapMm: number) => difference([rect(-20, -20, 20, 20)], [rect(-gapMm / 2, -8, gapMm / 2, 21)]);
/** A curled up tail whose turns lie `gapMm` apart. */
const curl = (gapMm: number): Region[] => {
  const w = 6, turns = 1.7, at = (i: number, side: number): Vec2 => {
    const a = (2 * Math.PI * turns * i) / 160, r = 8 + ((2 * w + gapMm) * a) / (2 * Math.PI) + side * w;
    return [r * Math.cos(a), r * Math.sin(a)];
  };
  const steps = Array.from({ length: 161 }, (_, i) => i);
  return normalize([{ outer: [...steps.map((i) => at(i, 1)), ...steps.reverse().map((i) => at(i, -1))], holes: [] }]);
};
/** Every edge is used once each way: no opening in the solid. */
const closed = (faces: PolyFace[]) => {
  const open = new Map<string, number>(), key = (p: readonly number[]) => p.map((v) => Math.round(v * 1e5)).join(',');
  for (const f of faces) for (const ring of [f.outer, ...f.holes]) ring.forEach((p, i) => {
    const a = key(p), b = key(ring[(i + 1) % ring.length]!);
    if (a === b) return;
    const one = `${a}|${b}`, other = `${b}|${a}`;
    if (open.get(other)) open.set(other, open.get(other)! - 1); else open.set(one, (open.get(one) ?? 0) + 1);
  });
  return [...open.values()].every((n) => n === 0);
};

// The free space from touching blades to room for two whole walls and the lips.
const wall = (mm: number) => mm + 2 * clearanceMm;
const cases = [
  ...[0.1, 0.25, 0.45, 0.55, 0.9, 1.05, 1.2, 1.45, 1.6, 3, 4.1, 4.4, 4.6, 8, 12.1, 12.4, 12.7].map((mm) => ['a straight bay', mm, bay(wall(mm))] as const),
  ...[0.2, 0.45, 1.2, 1.45, 4.3, 12.3].map((mm) => ['a curl', mm, curl(wall(mm))] as const),
];

it.each(cases)('%s with %f mm between its two bores gets no thin wall and no narrow slot', (_, mm, stamp) => {
  const plan = cutterContours(stamp, settings), r = silhouetteCutter(stamp, settings);
  expect(long(thinLines(difference(plan.edge, plan.inner), edge - 0.02))).toEqual([]);
  for (const outline of [plan.inner, plan.edge, plan.walls, plan.lip]) expect(long(crowdedGaps(outline, cutterDefaults.minBladeGapMm - 0.02))).toEqual([]);
  expect(r.solids).toHaveLength(1);
  expect(closed(r.solids[0]!.faces)).toBe(true);
  expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(clearanceMm);
  expect(r.clearanceMeasuredMm).toBeLessThan(clearanceMm + 0.01);
  expect(r.issues.some((i) => i.code === 'cutter-gap-joined')).toBe(mm < edge);
  // The stamp still goes through, and nothing but the crowded place is closed.
  expect(difference(stamp.map((g) => ({ outer: g.outer, holes: [] })), r.inner)).toEqual([]);
}, 60000);

it('leaves cutters of an older standard as they were', () => {
  const old = { ...settings, standard: 'R23.3-P1' as const }, plan = cutterContours(bay(wall(0.25)), old);
  expect(plan.joined).toBe(false);
  expect(long(thinLines(difference(plan.edge, plan.inner), edge - 0.02))).toHaveLength(1);
});

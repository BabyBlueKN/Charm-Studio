import { readFileSync } from 'node:fs';
import { cutterDefaults, cutterSlopeLimitMm, cutterTightLengthMm } from '@charm-studio/defaults';
import { defaultCutterSettings } from '@charm-studio/document';
import { expect, it } from 'vitest';
import { boundaryGrid } from '../src/draft';
import { crowdedGaps, cutterBore, cutterContours, defaultContourOptions, difference, importSvgArtwork, normalize, offset, opening, rect, silhouetteCutter, thinLines, type PolyFace, type Region, type Vec2 } from '../src';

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
  expect(r.issues.some((i) => /^cutter-(gap-joined|space-closed)$/.test(i.code))).toBe(mm < edge);
  // The stamp still goes through, and nothing but the crowded place is closed.
  expect(difference(stamp.map((g) => ({ outer: g.outer, holes: [] })), r.inner)).toEqual([]);
}, 60000);

it('leaves cutters of an older standard as they were', () => {
  const old = { ...settings, standard: 'R23.3-P1' as const }, plan = cutterContours(bay(wall(0.25)), old);
  expect(plan.joined).toBe(false);
  expect(long(thinLines(difference(plan.edge, plan.inner), edge - 0.02))).toHaveLength(1);
  // The same for its cookie alone: the preview and the shape it is widened from.
  expect(cutterBore(bay(wall(0.25)), old)).toMatchObject({ joined: false, filled: false, behindMm2: 0 });
  expect(cutterBore(bay(wall(0.25)), settings).joined).toBe(true);
});

/** A cookie like the letter C: a round open space of 24 mm behind a neck. */
const letterC = (neckMm: number): Region[] => {
  const disk = (r: number): Region => ({ outer: Array.from({ length: 180 }, (_, i): Vec2 => [r * Math.cos((Math.PI * i) / 90), r * Math.sin((Math.PI * i) / 90)]), holes: [] });
  return difference([disk(32)], normalize([disk(12), rect(0, -neckMm / 2, 40, neckMm / 2)]));
};
it.each([0.1, 0.3, 0.45])('says that the open space behind a closed neck of %f mm is not cut out', (mm) => {
  const stamp = letterC(wall(mm)), bore = cutterBore(stamp, settings), { issues } = silhouetteCutter(stamp, settings);
  expect(bore).toMatchObject({ joined: true, filled: true });
  expect(bore.behindMm2).toBeGreaterThan(400);
  const said = issues.filter((i) => /joined|closed|filled/.test(i.code));
  expect(said).toMatchObject([{ severity: 'warning', code: 'cutter-space-closed' }]);
  expect(said[0]!.message).toContain('The open space behind it is not cut out.');
});
it.each([1, 1.45])('a neck of %f mm, open in the outline but solid at the cutting edge, gets a warning of its own', (mm) => {
  const stamp = letterC(wall(mm)), plan = cutterContours(stamp, settings);
  expect(plan.behindMm2).toBe(0);
  expect(plan.pressedMm2).toBeGreaterThan(300);
  expect(silhouetteCutter(stamp, settings).issues.filter((i) => /joined|closed|filled|pressed/.test(i.code))).toMatchObject([{ severity: 'warning', code: 'cutter-space-pressed' }]);
  // Room for two walls and the gap between them: the space is open at the cutting edge.
  const wide = letterC(wall(1.7));
  expect(cutterContours(wide, settings).pressedMm2).toBe(0);
  expect(silhouetteCutter(wide, settings).issues.some((i) => i.severity === 'warning')).toBe(false);
});
it('a neck that the clearance closes says the same as one with no room for a wall', () => {
  const stamp = letterC(2 * clearanceMm - 0.1);
  expect(cutterBore(stamp, settings).behindMm2).toBeGreaterThan(400);
  expect(silhouetteCutter(stamp, settings).issues.filter((i) => /joined|closed|pressed/.test(i.code))).toMatchObject([{ severity: 'warning', code: 'cutter-space-closed' }]);
});
it('cuts the open space out as soon as a wall fits in the neck', () => {
  const { issues, inner } = silhouetteCutter(letterC(wall(0.55)), settings);
  expect(issues.some((i) => /gap-joined|space-closed/.test(i.code))).toBe(false);
  expect(crowdedGaps(inner, 0.5)).toEqual([]);
  expect(cutterBore(letterC(wall(0.55)), settings)).toMatchObject({ joined: false, behindMm2: 0 });
});

it('a slope that does not settle lies at most the set limit beside the true one', () => {
  // 2.8 turns with 12.9 mm between them: more points than allowed at the usual closeness.
  const turns = 2.8, w = 4, n = 160, at = (i: number, side: number): Vec2 => {
    const a = (2 * Math.PI * turns * i) / n, r = 9 + ((2 * w + 12.9) * a) / (2 * Math.PI) + side * w;
    return [r * Math.cos(a), r * Math.sin(a)];
  }, steps = Array.from({ length: n + 1 }, (_, i) => i);
  const stamp = normalize([{ outer: [...steps.map((i) => at(i, 1)), ...steps.reverse().map((i) => at(i, -1))], holes: [] }]);
  const { solids } = silhouetteCutter(stamp, settings), plan = cutterContours(stamp, settings);
  // In the middle of every edge of the blade's slope and the lip's, by its distance to the bore.
  const { baseWallMm, cuttingEdgeMm, lipExtensionMm, heightMm, lipHeightMm, lipFlangeMm } = settings, bore = boundaryGrid(plan.inner, baseWallMm);
  const farthest = (low: number, high: number, wide: number, narrow: number) => {
    let worst = 0;
    for (const f of solids[0]!.faces) {
      if (f.outer.length !== 3 || f.outer.some((p) => p[2] < low - 1e-6 || p[2] > high + 1e-6) || f.outer.every((p) => p[2] === f.outer[0]![2])) continue;
      f.outer.forEach((p, i) => {
        const q = f.outer[(i + 1) % 3]!, z = (p[2] + q[2]) / 2, far = Math.max(narrow, bore.nearestOther([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], -1, wide));
        worst = Math.max(worst, Math.abs(far - (wide - ((wide - narrow) * (z - low)) / (high - low))));
      });
    }
    return worst;
  };
  const worst = Math.max(farthest(lipHeightMm, heightMm, baseWallMm, cuttingEdgeMm), farthest(lipFlangeMm, lipHeightMm, baseWallMm + lipExtensionMm, baseWallMm));
  // It needed more than the usual 0.006 mm.
  expect(worst).toBeGreaterThan(0.007);
  expect(worst).toBeLessThan(cutterSlopeLimitMm + 0.004);
}, 60000);

/** Two ready-made shapes with narrow inside corners. The search for gaps as narrow as a hair must leave them alone: counted before it was there. */
it.each([['tulip', 45, 420, 2260.28612], ['whale', 100, 523, 6399.35547]] as const)('the bore of the %s at %i mm keeps every point', (name, size, points, area) => {
  const { silhouette } = importSvgArtwork(readFileSync(new URL(`../../../apps/web/public/library/${name}.svg`, import.meta.url), 'utf8'), defaultContourOptions());
  const xs = silhouette.flatMap((g) => g.outer.map((p) => p[0])), k = size / (Math.max(...xs) - Math.min(...xs));
  const scaled = silhouette.map((g) => ({ outer: g.outer.map(([x, y]): Vec2 => [x * k, y * k]), holes: [] }));
  const { inner } = silhouetteCutter(offset(scaled, 1.2, 0.01), settings);
  expect(inner).toHaveLength(1);
  expect(inner[0]!.outer).toHaveLength(points);
  const twice = inner[0]!.outer.reduce((sum, [x, y], i, ring) => { const q = ring[(i + 1) % ring.length]!; return sum + x * q[1] - y * q[0]; }, 0);
  expect(Math.abs(twice) / 2).toBeCloseTo(area, 3);
});

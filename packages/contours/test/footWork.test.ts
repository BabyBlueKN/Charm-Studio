/** The band around the artwork that makes a level of its foot: the same shape as its pieces joined, at a fraction of the work. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { boundaryGrid, difference, draftProfile, draftRegion, offset, totalArea, union, type Region, type Ring, type Vec2 } from '../src';
import { sweptBand } from '../src/evenFoot';
import { work } from '../src/sweep';

const disc = (c: Vec2, r: number): Ring => Array.from({ length: 180 }, (_, i): Vec2 => [c[0] + r * Math.cos((i * Math.PI) / 90), c[1] + r * Math.sin((i * Math.PI) / 90)]);
/** Two discs and what lies between them, as many discs in a row. */
const piece = (a: Vec2, ra: number, b: Vec2, rb: number): Region[] => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), f = Math.acos(Math.max(-1, Math.min(1, (ra - rb) / d))), t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const at = (c: Vec2, r: number, u: number): Vec2 => [c[0] + r * Math.cos(u), c[1] + r * Math.sin(u)];
  return union([{ outer: disc(a, ra), holes: [] }, { outer: disc(b, rb), holes: [] }], Math.abs(ra - rb) < d ? [{ outer: [at(a, ra, t - f), at(b, rb, t - f), at(b, rb, t + f), at(a, ra, t + f)], holes: [] }] : []);
};
/** Numbers that look like chance and are always the same. */
const dice = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const cases: [string, Vec2[], number[], boolean][] = [];
for (let k = 1; k <= 12; k++) {
  const next = dice(k * 7919), at: Vec2[] = [[0, 0]], r = [0.1 + 0.4 * next()];
  let way = 0;
  // Long and short steps, gentle bends and sharp ones to both sides.
  for (let i = 0; i < 30; i++) {
    way += (next() - 0.5) * (next() < 0.2 ? 5 : 0.8);
    const l = 0.03 + next() * (next() < 0.3 ? 2 : 0.2), p = at[i]!;
    at.push([p[0] + l * Math.cos(way), p[1] + l * Math.sin(way)]);
    // Every few steps the width changes by more than the step is long: one disc then lies in the other.
    r.push(Math.max(0, Math.min(0.6, r[i]! + (next() - 0.5) * (next() < 0.2 ? 3 : 0.8) * l)));
  }
  cases.push([`open line ${k}`, at, r, false], [`closed line ${k}`, at, r, true]);
}
it.each(cases)('the band is what the pieces cover together: %s', (_, at, r, closed) => {
  const n = closed ? at.length : at.length - 1, pieces = Array.from({ length: n }, (_, i) => piece(at[i]!, r[i]!, at[(i + 1) % at.length]!, r[(i + 1) % at.length]!)).flat();
  // Every round is drawn fine here, also those that lie inside the artwork.
  const band = union([{ outer: sweptBand(at, r, Math.PI / 12, closed, [Math.PI * 2, Math.PI * 2]), holes: [] }], []), all = union(pieces, []);
  // Inside the line its round is drawn in few pieces: there the band may stay back by a few hundredths, never stand out.
  expect(totalArea(difference(band, offset(all, 0.002)))).toBeLessThan(1e-6);
  expect(totalArea(difference(all, offset(band, 0.06)))).toBeLessThan(1e-6);
  const right = at.slice(0, n).flatMap((a, i): Region[] => {
    const b = at[(i + 1) % at.length]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return Math.abs(r[i]! - r[(i + 1) % at.length]!) < d ? [{ outer: [a, [a[0] + r[i]! * Math.sin(t) * 0.99, a[1] - r[i]! * Math.cos(t) * 0.99], [b[0] + r[(i + 1) % at.length]! * Math.sin(t) * 0.99, b[1] - r[(i + 1) % at.length]! * Math.cos(t) * 0.99], b], holes: [] }] : [];
  });
  expect(totalArea(difference(right, offset(band, 0.004)))).toBeLessThan(1e-6);
});

it('the foot of a whole drawing takes no more work than it did', () => {
  const stored = (JSON.parse(readFileSync(new URL('./outlines-2026-12-24.json', import.meta.url), 'utf8')) as Record<string, string[][]>).jumpsuit!;
  const ring = (s: string): Ring => { let x = 0, y = 0; return s.split(' ').map((p) => { const [a, b] = p.split(','); return [(x += parseInt(a!, 36)) / 1e4, (y += parseInt(b!, 36)) / 1e4]; }); };
  const rs = stored.map((g): Region => ({ outer: ring(g[0]!), holes: g.slice(1).map(ring) })), grid = boundaryGrid(rs), levels = draftProfile(3, 5, 0.4, 0.008);
  Object.assign(work, { runs: 0, points: 0, steps: 0, edges: 0 });
  const made = rs.map((g, index) => draftRegion(g, levels, { grid, index }, { fanTolMm: 0.005, gapMarginMm: 0.05, evenFoot: true, roundFoot: true }));
  expect(made.every((d) => d.walls.length > 0)).toBe(true);
  // 24 December 2026. With each piece of the edge joined to the next it took six times as many runs and twice the points.
  expect(work.runs).toBeLessThan(590);
  expect(work.points).toBeLessThan(512_000);
});

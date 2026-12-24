/** The foot of raised lines runs evenly through corners, tight curves and round line ends (W-64). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { boundaryGrid, cookieShape, defaultContourOptions, difference, draftProfile, draftRegion, intersection, offset, strokePolylines, thicken, totalArea, traceRaster, union, validateRegions, type Region, type Vec2 } from '../src/index';
import { decodePng } from './png';

const levels = draftProfile(6, 3, 0.6, 0.008);
const draft = (rs: Region[], evenFoot: boolean) => rs.map((g, index) => draftRegion(g, levels, { grid: boundaryGrid(rs), index }, { fanTolMm: 0.005, gapMarginMm: 0.05, evenFoot }));
const rings = (g: Region) => [g.outer, ...g.holes];
/** Short pieces (under 0.15 mm) of a foot between two turns of more than 25°: what a torn foot is made of. */
const torn = (g: Region) => rings(g).reduce((sum, r) => {
  const t = r.map((b, i) => { const a = r.at(i - 1)!, c = r[(i + 1) % r.length]!, u: Vec2 = [b[0] - a[0], b[1] - a[1]], v: Vec2 = [c[0] - b[0], c[1] - b[1]]; return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); });
  return sum + r.filter((b, i) => { const c = r[(i + 1) % r.length]!; return t[i]! > 0.436 && t[(i + 1) % r.length]! > 0.436 && Math.hypot(c[0] - b[0], c[1] - b[1]) < 0.15; }).length;
}, 0);
/** Every edge of the walls is shared by two faces, apart from the artwork's edge above and the foot's below. */
const openEdges = (g: Region, d: ReturnType<typeof draftRegion>) => {
  const open = new Map<string, number>(), key = (a: readonly number[], b: readonly number[]) => [a.join(), b.join()].sort().join('/');
  const count = (a: readonly number[], b: readonly number[]) => open.set(key(a, b), (open.get(key(a, b)) ?? 0) + 1);
  for (const f of d.walls) f.forEach((p, i) => count(p, f[(i + 1) % f.length]!));
  for (const [x, z] of [[g, levels[0]!.z], [d.base, 0]] as const) for (const r of rings(x)) r.forEach((p, i) => count([...p, z], [...r[(i + 1) % r.length]!, z]));
  return [...open.values()].filter((n) => n !== 2).length;
};

describe('even foot', () => {
  const line = (pts: Vec2[], w = 1.2) => strokePolylines([pts], w, [false], 'round', 'round');
  const hook = Array.from({ length: 24 }, (_, i): Vec2 => [3 + 1.3 * Math.cos(Math.PI + i * 0.19), 1.3 * Math.sin(Math.PI + i * 0.19)]);
  const shapes: [string, Region[]][] = [
    ['a line with a sharp bend', line([[0, 0], [8, 0], [1, 5]])],
    ['a curl', line([[1.7, 8], ...hook])],
    ['two lines side by side', [...line([[0, 0], [10, 0]]), ...line([[0, 2], [10, 2]])]],
    ['a ring with a small hole', union(cookieShape('circle', 4, 4), []).map((g) => difference([g], cookieShape('circle', 2.4, 2.4))[0]!)],
  ];
  for (const [name, rs] of shapes) it(`${name}: closed, never torn, wider from level to level`, () => {
    draft(rs, true).forEach((d, i) => {
      expect(torn(d.base)).toBe(0);
      expect(validateRegions([d.base]).valid).toBe(true);
      expect(openEdges(rs[i]!, d)).toBe(0);
      expect(totalArea(difference([rs[i]!], [d.base]))).toBeLessThan(1e-6);
      expect(d.base.holes).toHaveLength(rs[i]!.holes.length);
      // Never beyond the full flare.
      expect(totalArea(difference([d.base], offset([rs[i]!], levels.at(-1)!.s + 0.01, 0.002)))).toBeLessThan(1e-4);
    });
  });

  it('two lines side by side keep their feet apart', () => {
    const [a, b] = draft(shapes[2]![1], true);
    expect(totalArea(intersection([a!.base], [b!.base]))).toBe(0);
  });

  it('a straight line has the whole flare, on every side', () => {
    const [d] = draft(line([[0, 0], [10, 0]]), true), s = levels.at(-1)!.s;
    expect(Math.max(...d!.base.outer.map((p) => p[1]))).toBeCloseTo(0.6 + s, 2);
    expect(Math.max(...d!.base.outer.map((p) => p[0]))).toBeCloseTo(10.6 + s, 2);
  });

  describe('the goat', () => {
    let lines: Region[];
    beforeAll(() => {
      const a = traceRaster(decodePng(readFileSync(fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url)))), { ...defaultContourOptions(), size: { mode: 'fit', longestMm: 65 } });
      lines = thicken(a.detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: 0.1, longestMm: 65, fair: a.fair }).regions;
    }, 60_000);

    it('has a clean foot, which it had not before', () => {
      const before = draft(lines, false).reduce((n, d) => n + torn(d.base), 0), now = draft(lines, true);
      expect(before).toBeGreaterThan(100);
      expect(now.reduce((n, d) => n + torn(d.base), 0)).toBeLessThan(12);
      now.forEach((d, i) => expect(openEdges(lines[i]!, d)).toBe(0));
    });

    it('has no two corners a hair apart on its walls', () => {
      const close = lines.flatMap(rings).flatMap((r) => r.filter((b, i) => {
        const a = r.at(i - 1)!, c = r[(i + 1) % r.length]!, e = r[(i + 2) % r.length]!;
        const turn = (p: Vec2, q: Vec2, s: Vec2) => Math.abs(Math.atan2((q[0] - p[0]) * (s[1] - q[1]) - (q[1] - p[1]) * (s[0] - q[0]), (q[0] - p[0]) * (s[0] - q[0]) + (q[1] - p[1]) * (s[1] - q[1])));
        return Math.hypot(c[0] - b[0], c[1] - b[1]) < 0.3 && turn(a, b, c) > 0.436 && turn(b, c, e) > 0.436;
      }));
      expect(close).toEqual([]);
    });
  });
});

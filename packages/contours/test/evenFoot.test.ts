/** The foot of raised lines runs evenly through corners, tight curves and round line ends (W-64). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { boundaryGrid, cookieShape, defaultContourOptions, difference, draftProfile, draftRegion, importSvgArtwork, intersection, offset, strokePolylines, thicken, totalArea, traceRaster, union, validateRegions, type Region, type Ring, type Vec2 } from '../src/index';
import { strip } from '../src/evenFoot';
import type { P3 } from '../src/stamp';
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
const openEdges = (g: Region, d: ReturnType<typeof draftRegion>, height = levels[0]!.z) => {
  const open = new Map<string, number>(), key = (a: readonly number[], b: readonly number[]) => [a.join(), b.join()].sort().join('/');
  const count = (a: readonly number[], b: readonly number[]) => open.set(key(a, b), (open.get(key(a, b)) ?? 0) + 1);
  for (const f of d.walls) f.forEach((p, i) => count(p, f[(i + 1) % f.length]!));
  for (const [x, z] of [[g, height], [d.base, 0]] as const) for (const r of rings(x)) r.forEach((p, i) => count([...p, z], [...r[(i + 1) % r.length]!, z]));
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

  describe('a foot that fits the room there is (roundFoot)', () => {
    const profile = draftProfile(3, 5, 0.6, 0.008), H = profile[0]!.z;
    const made = (rs: Region[], roundFoot: boolean) => rs.map((g, index) => draftRegion(g, profile, { grid: boundaryGrid(rs), index }, { fanTolMm: 0.005, gapMarginMm: 0.05, evenFoot: true, roundFoot }));
    type P3 = readonly [number, number, number];
    const normal = (f: readonly P3[]) => {
      let n = [0, 0, 0];
      f.forEach((a, k) => { const b = f[(k + 1) % f.length]!; n = [n[0]! + (a[1] - b[1]) * (a[2] + b[2]), n[1]! + (a[2] - b[2]) * (a[0] + b[0]), n[2]! + (a[0] - b[0]) * (a[1] + b[1])]; });
      const l = Math.hypot(...n) || 1;
      return n.map((x) => x / l);
    };
    /** Millimetres of foot where the wall stands on the floor steeper than 45°: the dark stroke of a rounding cut off. */
    const cut = (ds: ReturnType<typeof made>) => ds.reduce((sum, d) => sum + d.walls.reduce((s, f) => {
      const low = f.filter((q) => q[2] === 0);
      return low.length === 2 && Math.abs(normal(f as P3[])[2]!) < 0.7 ? s + Math.hypot(low[0]![0] - low[1]![0], low[0]![1] - low[1]![1]) : s;
    }, 0), 0);
    /** Millimetres of edge below the artwork's where the wall turns by more than 25°: what the view draws as a line. `tall`: only edges that rise this much. */
    const drawn = (ds: ReturnType<typeof made>, tall = 0) => ds.reduce((sum, d) => {
      const at = new Map<string, { n: number[]; l: number }>();
      let mm = 0;
      for (const f of d.walls) {
        const n = normal(f as P3[]);
        f.forEach((a, k) => {
          const b = f[(k + 1) % f.length]!, name = [a.join(), b.join()].sort().join('/'), other = at.get(name);
          if (other && Math.min(a[2], b[2]) < H - 0.01 && Math.abs(a[2] - b[2]) >= tall && n.reduce((q, x, j) => q + x * other.n[j]!, 0) < Math.cos((25 * Math.PI) / 180)) mm += other.l;
          at.set(name, { n, l: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) });
        });
      }
      return sum + mm;
    }, 0);
    const sound = (rs: Region[], ds: ReturnType<typeof made>) => ds.forEach((d, k) => {
      expect(openEdges(rs[k]!, d, H)).toBe(0);
      expect(validateRegions([d.base]).valid).toBe(true);
      expect(d.base.holes).toHaveLength(rs[k]!.holes.length);
      expect(totalArea(difference([rs[k]!], [d.base]))).toBeLessThan(1e-6);
    });

    it('two line ends 0.1 to 0.6 mm apart: each foot runs out on the floor, and they stay apart', () => {
      for (const gap of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
        const rs = [...line([[-6, 0], [-0.6 - gap / 2, 0]]), ...line([[0.6 + gap / 2, 0], [6, 0]])], before = made(rs, false), now = made(rs, true);
        expect(cut(before)).toBeGreaterThan(0.5);
        expect(cut(now)).toBe(0);
        sound(rs, now);
        expect(totalArea(intersection([now[0]!.base], [now[1]!.base]))).toBe(0);
      }
    });

    it('a small button between lines: no fold from top to bottom where the room for its foot grows and shrinks again', () => {
      for (const [radius, gap] of [[1, 0.02], [0.75, 0.15], [1.1, 0.3]] as const) {
        const round = (r: number) => cookieShape('circle', 2 * r, 2 * r), x = radius + gap + 0.6;
        const rs = [...difference(round(radius), round(radius - 0.5)), ...line([[-x, -4], [-x, 4]]), ...line([[x, -4], [x, 4]])], now = made(rs, true);
        expect(drawn(now, H / 2)).toBe(0);
        sound(rs, now);
      }
    });

    it('a real corner that clipping left in two points is a corner, not a tight curve', () => {
      const square = (c: Ring): Region => ({ outer: [[-9, -9], [9, -9], [9, 9], [-9, 9]], holes: [c] });
      // Holes run clockwise.
      const one = square([[-6, -6], [-6, 6], [6, 6], [6, -6]]), two = square([[-6, -5.999], [-6, 6], [6, 6], [6, -6], [-5.999, -6]]);
      expect(made([one], true)[0]!.draftScale).toBe(1);
      expect(made([two], true)[0]!.draftScale).toBeGreaterThan(0.999);
    });

    it('a very tight round corner: no folds in the wall inside it', () => {
      for (const radius of [0.1, 0.2, 0.25, 0.35]) {
        // The hollow of a V whose inside is rounded with this radius.
        const [sharp] = line([[-4, 5], [0, 0], [4, 5]]), rs = offset(offset([sharp!], radius, 0.001), -radius, 0.001), before = made(rs, false), now = made(rs, true);
        expect(drawn(before)).toBeGreaterThan(0.5);
        expect(drawn(now)).toBeLessThan(0.1 * drawn(before));
        sound(rs, now);
      }
    });

    it('two details a few hundredths apart do not take the slope from all the walls', () => {
      const rs = [...line([[-6, 0], [6, 0]]), ...line([[0, 1.226], [0, 5]])];
      const now = made(rs, true), s = profile.at(-1)!.s;
      sound(rs, now);
      expect(Math.min(...now[0]!.base.outer.map((q) => q[1]))).toBeCloseTo(-0.6 - s, 2);
    });

    it('a ready-made drawing gets no steps in the walls of its gentle curves', () => {
      // Their curves are straight pieces of 0.5 to 1.5 mm that go on almost alike.
      for (const [name, mm] of [['bell', 91.3], ['rainbow', 59.4], ['butterfly', 68.5]] as const) {
        const svg = readFileSync(fileURLToPath(new URL(`../../../apps/web/public/library/${name}.svg`, import.meta.url)), 'utf8');
        const a = importSvgArtwork(svg, { ...defaultContourOptions(), size: { mode: 'fit', longestMm: mm } });
        const rs = thicken(a.detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: 0.1, longestMm: mm, fair: a.fair }).regions;
        const before = made(rs, false), now = made(rs, true);
        expect(drawn(now), name).toBeLessThan(drawn(before) + 2);
        now.forEach((d, k) => expect(openEdges(rs[k]!, d, H)).toBe(0));
      }
    }, 60_000);

    it('where there is room nothing changes', () => {
      const rs = line([[0, 0], [10, 0]]), [before] = made(rs, false), [now] = made(rs, true);
      expect(now).toMatchObject({ maxFlareMm: before!.maxFlareMm, clampedFraction: 0, draftScale: 1 });
      // To the grid the outlines are joined on.
      expect(totalArea(difference([now!.base], offset([before!.base], 0.002)))).toBe(0);
      expect(totalArea(difference([before!.base], offset([now!.base], 0.002)))).toBe(0);
    });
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

it('a triangle folded back by a hair goes with the ones beside it', () => {
  // Cut out of a made-up drawing: the last two points of the outline lie 0.0016 mm apart, the second one a little back.
  const outer: P3[] = [[-33.8635, -14.2145, 0.02263610526978303], [-18.62862250838098, 31.007331325014075, 0.10257745646697514], [-3.6045744813791196, -21.95911840683939, 0.10257745646697514], [-3.603665789184657, -21.957858626650257, 0.10257745646697514]];
  const inner: P3[] = [[-27.328, 0.1912, 0.02621714642217876], [-27.7618, 1.4097, 0.02621714642217876], [-28.1448, 2.6658, 0.02621714642217876]];
  const sides = strip(outer, [inner], true, -Infinity)!.flatMap((f) => f.map((p, i) => [p, f[(i + 1) % f.length]!].join(' to ')));
  expect(new Set(sides).size).toBe(sides.length);
});

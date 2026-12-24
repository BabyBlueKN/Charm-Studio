/** Ungroup for a line drawing (W-68): which lines come out, and that together they are the drawing as it was. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contourDefaults as c } from '@charm-studio/defaults';
import { boundaryGrid, bounds, breakLines, cookieShape, defaultContourOptions, difference, draftProfile, draftRegion, intersection, mergeOverlaps, offset, opening, pocketProfile, regionArea, strokePolylines, totalArea, traceRaster, union, usualFair, widen, type Region, type Vec2 } from '../src';
import { decodePng } from '../src/pngNode';

const circle = (x: number, y: number, r: number): Vec2[] => Array.from({ length: 96 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 48), y + r * Math.sin((i * Math.PI) / 48)]);
const lines = (ls: Vec2[][], closed: boolean[] = ls.map(() => false), w = 1, cap: 'round' | 'butt' = 'round') => strokePolylines(ls, w, closed, cap, 'round');
const one = (g: Region[]) => { expect(g).toHaveLength(1); return g[0]!; };
const box = (g: Region) => { const b = bounds([g])!; return [b.max[0] - b.min[0], b.max[1] - b.min[1]].map((v) => Math.round(v * 10) / 10); };
/** How far apart two outlines are at most: nothing of either lies outside the other grown by `by`. */
const within = (a: Region[], b: Region[], by: number) => totalArea(difference(a, offset(b, by))) < 1e-9 && totalArea(difference(b, offset(a, by))) < 1e-9;

/** Joined as a stamp joins them, the pieces are the shape to the point: a tiny step in the edge would change the walls all round it. */
function same(shape: Region, pieces: Region[], by = 5e-4) {
  const all = mergeOverlaps(pieces);
  expect(all).toHaveLength(1);
  expect(all[0]!.holes).toHaveLength(shape.holes.length);
  expect(within(all, [shape], by)).toBe(true);
  expect(Math.abs(regionArea(all[0]!) - regionArea(shape))).toBeLessThan(1e-4 + 1e-5 * regionArea(shape));
}
/** Every piece is one part, and as thick everywhere as the thinnest line of the drawing. */
function whole(pieces: Region[], thin: number) {
  for (const g of pieces) {
    const core = offset([g], -0.45 * thin);
    expect(core).toHaveLength(1);
    // Nothing sticks out that is much thinner than a line: a barb, or a flat slanted cut with a sharp corner.
    expect(totalArea(difference([g], offset(opening([g], 0.45 * thin), 0.12 * thin)))).toBeLessThan(0.01);
  }
}

describe('breaking a drawing into its lines', () => {
  it('two crossing lines are two lines', () => {
    const g = one(lines([[[-5, 0], [5, 0]], [[0, -5], [0, 5]]])), p = breakLines(g);
    expect(p.map(box).sort()).toEqual([[1, 11], [11, 1]]);
    same(g, p);
    whole(p, 1);
  });
  it('also when they cross at a slant and share a stretch', () => {
    const g = one(lines([[[-5, -1.5], [5, 1.5]], [[-5, 1.5], [5, -1.5]]])), p = breakLines(g);
    expect(p.map(box)).toEqual([[11, 4], [11, 4]]);
    same(g, p);
  });
  it('a T is the bar and the leg, and the leg has a round end in the bar', () => {
    const g = one(lines([[[-5, 3], [5, 3]], [[0, 3], [0, -5]]], undefined, 1, 'butt')), p = breakLines(g);
    expect(p).toHaveLength(2);
    expect(box(p[0]!)).toEqual([10, 1]);
    same(g, p);
    const leg = bounds([p[1]!])!;
    // It reaches into the bar, not through it, and is round there: narrower near its very end.
    expect(leg.max[1]).toBeGreaterThan(2.7);
    expect(leg.max[1]).toBeLessThan(3.5);
    const tip = bounds(intersection([p[1]!], [{ outer: [[-2, leg.max[1] - 0.05], [2, leg.max[1] - 0.05], [2, 5], [-2, 5]], holes: [] }]))!;
    expect(tip.max[0] - tip.min[0]).toBeLessThan(0.7);
  });
  it('a Y is three lines', () => {
    const g = one(lines([[[0, 0], [0, -5]], [[0, 0], [4.3, 2.5]], [[0, 0], [-4.3, 2.5]]])), p = breakLines(g);
    expect(p).toHaveLength(3);
    same(g, p);
    whole(p, 1);
  });
  it('a ring crossed by a line is a ring and a line', () => {
    const g = one(lines([circle(0, 0, 4), [[-7, 1], [7, 1]]], [true, false])), p = breakLines(g);
    expect(p.map((x) => x.holes.length).sort()).toEqual([0, 1]);
    expect(p.map(box).sort()).toEqual([[15, 1], [9, 9]]);
    same(g, p);
  });
  it('two rings that touch are two rings', () => {
    const g = one(lines([circle(-3.45, 0, 3), circle(3.45, 0, 3)], [true, true])), p = breakLines(g);
    expect(p.map((x) => x.holes.length)).toEqual([1, 1]);
    same(g, p);
  });
  it('the letter A is its two legs in one line, and the bar', () => {
    const g = one(lines([[[-3, -4], [0, 4], [3, -4]], [[-2, -1.4], [2, -1.4]]], undefined, 1.2, 'butt')), p = breakLines(g);
    expect(p).toHaveLength(2);
    expect(box(p[0]!)[1]).toBeGreaterThan(8);
    expect(box(p[1]!)[1]).toBeLessThan(2);
    same(g, p);
  });
  it('a dot at the end of a line is a piece, and a stub is not', () => {
    const dot = one(union(lines([[[-6, 0], [0, 0]]]), [{ outer: circle(1.5, 0, 2), holes: [] }])), p = breakLines(dot);
    expect(p).toHaveLength(2);
    same(dot, p);
    const stub = one(lines([[[-6, 0], [6, 0]], [[0, 0], [0, 0.8]]], undefined, 0.6));
    expect(breakLines(stub)).toEqual([stub]);
  });
  it('gives a shape with nothing to break back as it is', () => {
    for (const g of [one(lines([[[-5, 0], [0, 3], [5, 0]]])), one(lines([circle(0, 0, 4)], [true])), { outer: circle(0, 0, 2), holes: [] }, one(cookieShape('heart', 12, 12)), one(cookieShape('star', 12, 12))]) {
      const p = breakLines(g);
      expect(p).toHaveLength(1);
      expect(p[0]).toBe(g);
    }
  });
});

const art = (file: string, mm?: number) => {
  const o = { ...defaultContourOptions(), ...(mm ? { size: { mode: 'fit' as const, longestMm: mm } } : {}) }, a = traceRaster(decodePng(readFileSync(fileURLToPath(new URL(`../../../fixtures/artwork/${file}.png`, import.meta.url)))), o);
  return widen(a.detail, { minFeatureWidthMm: c.minFeatureWidthMm, minGapMm: c.minGapMm, stepMm: c.thickenStepMm, fair: a.fair ?? usualFair(o), longestMm: Math.max(a.widthMm, a.heightMm) }).regions;
};

/** The deepest dent of an outline: the sharpest turn inwards, in degrees. A plain bar, a ring or a round end has none. */
const dent = (g: Region) => Math.max(...[g.outer, ...g.holes].flatMap((r) => r.map((p, i) => {
  const a = r[(i + r.length - 1) % r.length]!, b = r[(i + 1) % r.length]!, u = [p[0] - a[0], p[1] - a[1]] as const, v = [b[0] - p[0], b[1] - p[1]] as const;
  return (-Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180) / Math.PI;
})));
/** Threads thinner than 0.024 mm: the torn bits a line taken away used to leave on a wall. */
const threads = (g: Region) => difference([g], offset(opening([g], 0.012, 0.001), 0.008, 0.001)).filter((x) => { const b = bounds([x])!; return Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]) > 0.02; });

describe('what stays when a piece is moved or deleted looks as if nothing had been attached', () => {
  // Turned, so that no cut falls on round numbers.
  const cases = [0, 1, 2].flatMap((lean) => [0, 0.3, 1.1].map((by) => [lean, by] as const));
  const turned = (ls: Vec2[][], by: number) => ls.map((l) => l.map(([x, y]): Vec2 => [x * Math.cos(by) - y * Math.sin(by), x * Math.sin(by) + y * Math.cos(by)]));
  it.each(cases)('the bar of a T is a plain bar, and the leg ends evenly round (lean %d, turned %d)', (lean, by) => {
    const g = one(lines(turned([[[-6, 3.013], [6, 3.013]], [[0, 3.013], [1.35 * lean, -5]]], by), undefined, 1, 'butt')), p = breakLines(g);
    expect(p).toHaveLength(2);
    same(g, p);
    for (const x of p) { expect(dent(x)).toBeLessThan(3); expect(threads(x)).toEqual([]); }
    // The bar is the bar: 12 by 1.
    expect(regionArea(p[0]!)).toBeCloseTo(12, 2);
  });
  it.each(cases)('a stub in a corner (lean %d, turned %d)', (lean, by) => {
    const g = one(lines(turned([[[-6, 0], [0, 0], [0, 6]], [[0, 0], [2.7 + lean / 3, -2.9]]], by), undefined, 1, 'butt')), p = breakLines(g);
    expect(p.length).toBeGreaterThan(1);
    same(g, p);
    // The two walls of the corner may stay one piece, bent as it is drawn.
    for (const x of p) { expect(dent(x)).toBeLessThan(50); expect(threads(x)).toEqual([]); }
  });
  it.each(cases)('a ring stays round where a line was taken off (lean %d, turned %d)', (lean, by) => {
    const g = one(lines(turned([circle(0, 0, 4), [[2.9, 2.8], [7, 5.1 + lean]]], by), [true, false], 1, 'butt')), p = breakLines(g);
    expect(p).toHaveLength(2);
    same(g, p);
    // The inside of the ring turns by 360/96 degrees at each of its points.
    for (const x of p) { expect(dent(x)).toBeLessThan(5); expect(threads(x)).toEqual([]); }
    const ring = p.find((x) => x.holes.length)!;
    for (const q of ring.outer) expect(Math.abs(Math.hypot(q[0], q[1]) - 4.5)).toBeLessThan(0.03);
  });
});

describe('real drawings', () => {
  it.each([['goat', 40, 60], ['jumpsuit-decoded', 38, 60]] as const)('%s: natural lines, and the same picture together', (file, least, most) => {
    const shapes = art(file), pieces = shapes.map(breakLines), all = pieces.flat();
    expect(all.length).toBeGreaterThanOrEqual(least);
    expect(all.length).toBeLessThanOrEqual(most);
    shapes.forEach((g, k) => { if (pieces[k]!.length > 1) same(g, pieces[k]!); });
    // Moved away, no piece takes a strip of its neighbour's wall along.
    if (file === 'goat') expect(all.flatMap(threads).filter((x) => { const b = bounds([x])!; return Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]) > 0.1; })).toEqual([]);
    // The walls of a stamp, raised and engraved, as before.
    const joined = mergeOverlaps(all);
    for (const [levels, o] of [[draftProfile(3, 5, 0.4, 0.008), { fanTolMm: 0.005, gapMarginMm: 0.05, evenFoot: true }], [pocketProfile(3, 3, 0.4, 0.02), { fanTolMm: 0.005, gapMarginMm: 0.6 }]] as const) {
      const foot = (rs: Region[]) => { const grid = boundaryGrid(rs); return totalArea(rs.map((g, index) => draftRegion(g, [...levels], { grid, index }, o).base)); };
      expect(Math.abs(foot(joined) / foot(shapes) - 1)).toBeLessThan(1e-3);
    }
    // No crumbs and no thin places that the drawing does not have: each is a line somebody could want to choose.
    shapes.forEach((g, k) => { if (pieces[k]!.length > 1 && offset([g], -0.15).length === 1) for (const x of pieces[k]!) expect(offset([x], -0.15)).toHaveLength(1); });
    // Taken apart once more nothing much is left to do.
    expect(all.filter((g) => breakLines(g).length > 1).length).toBeLessThanOrEqual(3);
  });
  /** How long something is, corner to corner. */
  const long = (x: Region) => { const b = bounds([x])!; return Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1]); };
  // At 80 mm folds in the outline came out as torn dots, at 90 mm a hair of 0.22 mm stood out of a corner.
  it.each([80, 90])('the jumpsuit at %d mm: clean corners, and the walls to the point', (mm) => {
    const shapes = art('jumpsuit-decoded', mm), pieces = shapes.map(breakLines), all = pieces.flat();
    shapes.forEach((g, k) => { if (pieces[k]!.length > 1) same(g, pieces[k]!); });
    // The sharp tips the drawing itself has are no hairs.
    const tips = offset(shapes.flatMap(threads), 0.03);
    expect(all.flatMap(threads).filter((x) => long(x) > 0.1 && !intersection([x], tips).length)).toEqual([]);
    const joined = mergeOverlaps(all), foot = (rs: Region[]) => { const grid = boundaryGrid(rs); return totalArea(rs.map((g, index) => draftRegion(g, draftProfile(3, 5, 0.4, 0.008), { grid, index }, { fanTolMm: 0.005, gapMarginMm: 0.05, evenFoot: true }).base)); };
    expect(Math.abs(foot(joined) / foot(shapes) - 1)).toBeLessThan(1e-5);
  });
  it('a goat without one of its lines keeps clean ends there', () => {
    const body = art('goat').sort((a, b) => regionArea(b) - regionArea(a))[0]!, p = breakLines(body);
    for (let k = 0; k < p.length; k++) {
      const rest = union(p.filter((_, i) => i !== k), []);
      // What is left has no barbs where the line was: next to nothing thinner than 0.1 mm sticks out (a dot of 0.2 mm is 0.03 mm²).
      for (const g of difference(rest, offset(opening(rest, 0.05), 0.03))) expect(regionArea(g)).toBeLessThan(0.02);
    }
  });
});

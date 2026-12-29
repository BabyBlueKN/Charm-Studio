/** The cutter's sloping wall was made quicker (2026-12-24); its faces must stay the ones it had before. */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { cookieShape, silhouetteCutter, type P3, type PolyFace, type Region } from '../src/index';
import { normalize } from '../src/clip';
import { boundaryGrid } from '../src/draft';
import { edgesOf, raiseFlat, slopingRim } from '../src/rim';
import { cutterSlopeLimitMm } from '@charm-studio/defaults';
import type { Ring } from '../src/types';
import { defaultCutterSettings } from '@charm-studio/document';

const wavy = (r: number, n: number, waves: number, deep: number): Region[] => [{
  outer: Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n, d = r * (1 + deep * Math.sin(waves * a)); return [d * Math.cos(a), d * Math.sin(a)] as [number, number]; }),
  holes: [],
}];

/** Number of faces and a short name of them all, in their order, to a millionth of a millimetre; made with the code of before. */
const before: [string, Region[], number, string][] = [
  ['star', cookieShape('star', 60, 58), 1008, '3b1d675650ab13bb'],
  ['heart', cookieShape('heart', 60, 58), 4170, '2c5804410451e014'],
  ['round bays', wavy(28, 240, 5, 0.25), 7219, '190d06f9780a2538'],
  ['narrow bays', wavy(26, 420, 9, 0.3), 36008, 'd19a8567670104ae'],
  ['few points', wavy(30, 23, 4, 0.35), 1066, '302358e9685e8cfb'],
];

it.each(before)('a cutter around a %s has the faces it had before', (_, outline, count, name) => {
  const { solids } = silhouetteCutter(outline, defaultCutterSettings()), faces = solids.flatMap((s) => s.faces);
  const text = JSON.stringify(faces, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) + 0 : v));
  expect([faces.length, createHash('sha256').update(text).digest('hex').slice(0, 16)]).toEqual([count, name]);
});

function bay(size: number, width: number, angle: number): Region[] {
  const h = width / 2, a = angle * Math.PI / 180;
  const ring: Region['outer'] = [[-30,-20],[-20,-30],[20,-30],[30,-20],[30,20],[20,30],[10,30],[h,16],[8,2],[6,-8],[-5,-10],[-8,3],[-h,16],[-12,30],[-20,30],[-30,20]];
  return [{ outer: ring.map(([x,y]) => [(x*Math.cos(a)-y*Math.sin(a))*size/60,(y*Math.cos(a)+x*Math.sin(a))*size/60]), holes: [] }];
}

/** Every edge has exactly one mate, traversed in the opposite direction. */
function closed(faces: PolyFace[]) {
  const edges = new Set<string>();
  for (const face of faces) for (const ring of [face.outer, ...face.holes]) {
    let a = ring.at(-1)!.join(',');
    for (const point of ring) {
      const b = point.join(','), key = a + '|' + b;
      if (a === b || edges.has(key)) return false;
      edges.add(key);
      a = b;
    }
  }
  for (const key of edges) {
    const [a, b] = key.split('|');
    if (!edges.has(b + '|' + a)) return false;
  }
  return true;
}

it.each([50, 65, 75, 80])('builds a closed cutter with a narrow bay at %i mm', (size) => {
  const settings = defaultCutterSettings();
  for (const width of [0.6, 1.5, 2, 3, 4, 5, 7, 10, 12]) for (const angle of [0, 17, 63]) {
    const context = [size, width, angle].join(', ');
    const r = silhouetteCutter(bay(size, width, angle), settings);
    expect(r.solids, context).toHaveLength(1);
    expect(closed(r.solids[0]!.faces), context).toBe(true);
    expect(r.clearanceMeasuredMm, context).toBeGreaterThanOrEqual(settings.clearanceMm);
    expect(r.clearanceMeasuredMm, context).toBeLessThan(settings.clearanceMm + 0.01);
    for (const contour of [r.inner, r.edge, r.lip]) expect(contour[0]!.holes, context).toHaveLength(0);
  }
}, 120000);

/** A round cookie with a big pocket behind a neck `half` mm wide on each side. */
function pocket(size: number, half: number, wide: number, deep: number, wave: number, waves: number, phase: number, angle: number): Region[] {
  const round = (n: number, gap: number, f: (t: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(Math.PI / 2 + gap + ((2 * Math.PI - 2 * gap) * i) / (n - 1)));
  const middle = size - deep - 5, neck = middle + deep;
  const wall = round(120, 0.12, (t) => { const l = 1 + wave * Math.sin(waves * t + phase); return [wide * l * Math.cos(t), middle + deep * l * Math.sin(t)]; });
  const body = round(160, 0.15, (t) => [size * Math.cos(t), size * Math.sin(t)]);
  const ring: [number, number][] = [...body, [half, size * 0.98], [half, neck], ...wall.reverse(), [-half, neck], [-half, size * 0.98]];
  return normalize([{ outer: ring.map(([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), y * Math.cos(angle) + x * Math.sin(angle)]), holes: [] }]);
}

it.each([
  [25.73, 1.6, 13.33, 8.78, 0.104, 3, 1.38, 4.51],
  [25.99, 2.14, 10.62, 7.58, 0.092, 5, 6.05, 4.04],
  [25.42, 1.78, 9.91, 13.67, 0.166, 2, 4.26, 0.65],
  [25.06, 1.79, 13.63, 10.67, 0.146, 4, 8.75, 5.44],
  [25.5, 1.43, 7.12, 14.71, 0.225, 6, 0.54, 3.88],
  [25.68, 2.16, 8.99, 14.53, 0.211, 3, 4.84, 5.97],
  [26.08, 1.8, 14.76, 11.88, 0.114, 3, 6.97, 5.04],
  [25.25, 2.11, 7.37, 12.43, 0.102, 4, 2.46, 1.14],
  [25.25, 2.05, 15.13, 10.75, 0.123, 4, 5.1, 0.78],
  [24.88, 2.18, 15.47, 12.62, 0.037, 6, 5.66, 0.09],
  [24.49, 1.92, 11.76, 13.33, 0.238, 2, 8.66, 0.09],
  [25.85, 1.8, 8.0, 13.58, 0.239, 2, 4.91, 2.66],
  [25.92, 1.61, 12.97, 8.05, 0.12, 2, 8.82, 4.5],
  [24.87, 1.96, 11.36, 6.0, 0.2, 3, 6.64, 1.85],
])('the slope around a pocket behind a narrow neck settles: %s', (...a) => {
  const settings = defaultCutterSettings(), r = silhouetteCutter(pocket(...(a as Parameters<typeof pocket>)), settings), { faces } = r.solids[0]!;
  expect(r.solids).toHaveLength(1);
  expect(closed(faces)).toBe(true);
  expect(r.clearanceMeasuredMm).toBeGreaterThanOrEqual(settings.clearanceMm);
  expect(r.clearanceMeasuredMm).toBeLessThan(settings.clearanceMm + 0.01);
  // The middle of every sloping face lies on the slope that belongs to its distance from the bore.
  const bore = boundaryGrid(r.inner, settings.baseWallMm), lipWall = settings.baseWallMm + settings.lipExtensionMm;
  let off = 0;
  for (const { outer } of faces) {
    if (outer.length !== 3 || new Set(outer.map((q) => q[2])).size < 2) continue;
    const [x, y, z] = [0, 1, 2].map((i) => outer.reduce((sum, q) => sum + q[i]!, 0) / 3) as [number, number, number];
    const blade = Math.min(...outer.map((q) => q[2])) >= settings.lipHeightMm;
    const [narrow, wide, low, high] = blade ? [settings.cuttingEdgeMm, settings.baseWallMm, settings.lipHeightMm, settings.heightMm] : [settings.baseWallMm, lipWall, settings.lipFlangeMm, settings.lipHeightMm];
    const d = Math.min(wide, Math.max(narrow, bore.nearestOther([x, y], -1, wide)));
    off = Math.max(off, Math.abs(d - (wide - ((wide - narrow) * (z - low)) / (high - low))));
  }
  expect(off).toBeLessThan(0.01);
}, 60000);

it.each([0, 1e-12, 1e-9])('a triangle %f mm high takes its height from the one behind its long edge', (height) => {
  const points: P3[] = [[0, 0, 0], [8, 0, 0], [4, height, 1], [4, -3, 0], [4, 3, 0]], tri = [0, 1, 2, 1, 0, 3, 2, 1, 4, 0, 2, 4];
  const areas = () => [0, 3, 6, 9].map((i) => { const [a, b, c] = [0, 1, 2].map((k) => points[tri[i + k]!]!) as [P3, P3, P3]; return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); });
  const before = areas();
  expect(before[0]).toBeLessThan(1e-7);
  raiseFlat(points, tri, edgesOf(tri, points.length)!);
  for (const a of areas()) expect(a).toBeGreaterThan(5);
  expect(areas().reduce((a, b) => a + b)).toBeCloseTo(before.reduce((a, b) => a + b), 6);
  // The four outer edges are still there, and every other edge has its mate.
  expect(edgesOf(tri, points.length)!.twin.filter((j) => j < 0)).toHaveLength(4);
});

it('never lies farther beside the slope than the set limit: an outline that would need more is refused', () => {
  // A distance that jumps by 0.04 mm from place to place follows no slope, however many points there are.
  const square = (r: number): Ring => [[-r, -r], [r, -r], [r, r], [-r, r]];
  const rough = (byMm: number) => ({ nearestOther: ([x, y]: readonly [number, number]) => 2 - (5 - Math.max(Math.abs(x), Math.abs(y))) * 1.5 + byMm * (Math.sin(x * 9173.3 + y * 5641.7) > 0 ? 1 : -1) });
  const make = (byMm: number) => slopingRim(square(5), [square(4)], 0, 13, rough(byMm), 2, 0.5);
  expect(make(cutterSlopeLimitMm * 0.4).length).toBeGreaterThan(0);
  expect(() => make(cutterSlopeLimitMm * 2)).toThrow('too complex');
}, 60000);

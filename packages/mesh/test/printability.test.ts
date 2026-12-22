import { describe, expect, it } from 'vitest';
import earcut from 'earcut';
import { printCheckDefaults } from '@charm-studio/defaults';
import { MeshError, printCheck, TRI_CLASS, type PrintCheck, type PrintCheckSizes, type TriMesh, type Vec3 } from '../src';
import { coveredCells } from '../src/printability';
import { box, cells, invert, join, ring, soup, sphere, table, turn } from './shapes';

const SIZES: PrintCheckSizes = printCheckDefaults, DOWN: Vec3 = [0, 0, -1];

/** A profile in x and z, counter-clockwise, stretched along y from 0 to `depth`: one closed shell. */
function prism(profile: readonly (readonly [number, number])[], depth = 10): TriMesh {
  const n = profile.length, flat = profile.flatMap(([a, b]) => [a, b]), positions: number[] = [], indices: number[] = [];
  for (const y of [0, depth]) for (const [a, b] of profile) positions.push(a, y, b);
  const caps = earcut(flat);
  for (let t = 0; t < caps.length; t += 3) {
    const a = caps[t]!, b = caps[t + 1]!, c = caps[t + 2]!, turns = (flat[2 * b]! - flat[2 * a]!) * (flat[2 * c + 1]! - flat[2 * a + 1]!) - (flat[2 * c]! - flat[2 * a]!) * (flat[2 * b + 1]! - flat[2 * a + 1]!);
    // Counter-clockwise in x and z faces -y, the front.
    if (turns > 0) indices.push(a, b, c, n + a, n + c, n + b);
    else indices.push(a, c, b, n + a, n + b, n + c);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, n + j, j, i, n + i, n + j);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** Two pillars 5 wide and 10 high, `gap` apart, under a beam 5 thick: a bridge of `gap` at 10 mm. */
const arch = (gap: number): TriMesh => prism([[0, 0], [5, 0], [5, 10], [5 + gap, 10], [5 + gap, 0], [10 + gap, 0], [10 + gap, 15], [0, 15]]);
/** A block 10 wide and 20 high, with a ledge 5 out at the top on a 45° chamfer from 10 to 15 high. */
const ledge = prism([[0, 0], [10, 0], [10, 10], [15, 15], [15, 20], [0, 20]]);
/** A stem of 10 x 10, 20 high, under a top of 30 x 30 x 10: one closed shell. */
const tee = cells([[1, 1, 0], [1, 1, 1], ...[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => [i, j, 2] as const))]);

const count = (r: PrintCheck, c: number): number => r.classes.filter((k) => k === c).length;
const middleZ = (m: TriMesh, t: number): number => (m.positions[3 * m.indices[3 * t]! + 2]! + m.positions[3 * m.indices[3 * t + 1]! + 2]! + m.positions[3 * m.indices[3 * t + 2]! + 2]!) / 3;
const kinds = (r: PrintCheck): string[][] => r.issues.map((i) => [i.kind, i.severity]);

describe('printCheck', () => {
  it('starts from the lead defaults', () => {
    expect(printCheckDefaults).toEqual({ overhangDeg: 45, flatDeg: 80, layerMm: 0.2, bridgeWarnMm: 10, bridgeMaxMm: 25, minIslandMm2: 0.5, onPlateMm: 0.15 });
  });

  it('finds nothing wrong with a box on the plate', () => {
    const m = box(20, 20, 20), r = printCheck(m, DOWN, SIZES);
    expect(r.classes.length).toBe(m.indices.length / 3);
    expect(r).toMatchObject({ issues: [], ok: true, islands: 0, overhangMm2: 0, bridgeMm2: 0 });
    expect(count(r, TRI_CLASS.onPlate)).toBe(2);
    // On its own, a box up in the air stands on the plate too: the plate is where its lowest point is.
    expect(printCheck(box(20, 20, 20, 5, 5, 30), DOWN, SIZES).issues).toEqual([]);
  });

  it('finds an island where a part starts in mid-air', () => {
    const m = join(box(10, 10, 10), box(10, 10, 10, 30, 0, 15)), r = printCheck(m, DOWN, SIZES);
    expect(r.classes.length).toBe(24);
    expect(r).toMatchObject({ ok: false, islands: 1 });
    expect(kinds(r)).toEqual([['island', 'fail']]);
    const island = r.issues[0]!;
    expect(island.zMm).toBeCloseTo(15, 4);
    expect(island.areaMm2).toBeCloseTo(100, 3);
    expect(island.centre.map((q) => Math.round(q * 1000) / 1000)).toEqual([35, 5, 15]);
    // Its bottom is where it starts; it is not counted as an overhang as well.
    expect([...island.triangles].sort((a, b) => a - b)).toEqual([12, 13]);
    expect(count(r, TRI_CLASS.island)).toBe(2);
    expect(r.overhangMm2).toBe(0);
  });

  it('finds an island that hangs from a ceiling of the same shell, and none in a cup', () => {
    // Legs at both ends under a beam, and a block hanging from the middle of the beam, 10 mm above the plate.
    const drop = cells([[0, 0, 0], [0, 0, 1], [4, 0, 0], [4, 0, 1], [2, 0, 1], ...[0, 1, 2, 3, 4].map((i) => [i, 0, 2] as const)]), r = printCheck(drop, DOWN, SIZES);
    expect(kinds(r)).toEqual([['island', 'fail']]);
    expect(r.issues[0]!.zMm).toBeCloseTo(10, 4);
    expect(r.issues[0]!.areaMm2).toBeCloseTo(100, 3);
    expect(r.issues[0]!.triangles).toHaveLength(2);
    // Between the legs and the block, the beam is a bridge of 10 mm on each side: no more than may be bridged.
    expect(r.bridgeMm2).toBeCloseTo(200, 3);
    // A pillar that rises from the floor of a cup stands on the floor, though nothing of the surface joins it to the slice below.
    const cup = cells([...[0, 1, 2, 3, 4].flatMap((i) => [0, 1, 2, 3, 4].map((j) => [i, j, 0] as const)), ...[0, 1, 2, 3, 4].flatMap((i) => [0, 1, 2, 3, 4].filter((j) => i % 4 === 0 || j % 4 === 0).map((j) => [i, j, 1] as const)), [2, 2, 1]]);
    expect(printCheck(cup, DOWN, SIZES)).toMatchObject({ issues: [], islands: 0, ok: true });
  });

  it('judges a bridge the same on a coarse and a fine model', () => {
    // A ring standing up: the top of its hole is a short bridge, the slopes beside it overhang, and its bottom fails.
    for (const [n, m] of [[96, 48], [300, 72]] as const) {
      const r = printCheck(ring(30, 6, n, m), DOWN, SIZES);
      expect(kinds(r)).toEqual([['overhang', 'fail'], ['overhang', 'warn']]);
      expect(r.bridgeMm2).toBeGreaterThan(10);
      expect(r.issues[1]!.zMm).toBeGreaterThan(50);
    }
  });

  it('finds the overhang under the arms of a T, and none with its top on the plate', () => {
    const r = printCheck(tee, DOWN, SIZES);
    expect(r.classes.length).toBe(tee.indices.length / 3);
    expect(kinds(r)).toEqual([['overhang', 'fail']]);
    const arms = r.issues[0]!;
    expect(arms.areaMm2).toBeCloseTo(800, 3);
    expect(arms.zMm).toBeCloseTo(20, 4);
    expect(arms.triangles).toHaveLength(16);
    expect(arms.centre.map((q) => Math.round(q * 1000) / 1000)).toEqual([15, 15, 20]);
    expect(r.overhangMm2).toBeCloseTo(800, 3);
    expect(r.islands).toBe(0);
    // The other way up: the top of the T lies on the plate and the underside of the arms faces up.
    const over = printCheck(tee, [0, 0, 2], SIZES);
    expect(over).toMatchObject({ issues: [], ok: true, overhangMm2: 0 });
    expect(count(over, TRI_CLASS.onPlate)).toBe(18);
    expect([...arms.triangles].every((t) => over.classes[t] === TRI_CLASS.fine)).toBe(true);
    // Corners of their own, as from STL: joined first, the same answer.
    expect(printCheck(soup(tee), DOWN, SIZES).classes).toEqual(r.classes);
  });

  it('lets a short bridge be, warns about a longer one and fails a long one', () => {
    const short = printCheck(arch(8), DOWN, SIZES);
    expect(short).toMatchObject({ issues: [], ok: true });
    expect(count(short, TRI_CLASS.bridge)).toBe(2);
    expect(short.bridgeMm2).toBeCloseTo(80, 3);
    const long = printCheck(arch(30), DOWN, SIZES);
    expect(kinds(long)).toEqual([['bridge', 'fail']]);
    expect(long.issues[0]!.spanMm).toBeCloseTo(30, 3);
    expect(long.issues[0]!.zMm).toBeCloseTo(10, 4);
    expect(long.ok).toBe(false);
    // The table of the test shapes stands on two legs 20 mm apart.
    const legs = printCheck(table(), DOWN, SIZES);
    expect(kinds(legs)).toEqual([['bridge', 'warn']]);
    expect(legs.issues[0]!.spanMm).toBeCloseTo(20, 3);
    expect(legs.ok).toBe(true);
    // Turned on the plate, the narrowest way across is still found.
    const askew = printCheck(turn(arch(15), 0.5, 0), DOWN, SIZES);
    expect(kinds(askew)).toEqual([['bridge', 'warn']]);
    expect(askew.issues[0]!.spanMm).toBeCloseTo(15, 2);
  });

  it('lets a 45° chamfer hold itself at 45°, but not at 40°', () => {
    const at45 = printCheck(ledge, DOWN, SIZES);
    expect(at45).toMatchObject({ issues: [], ok: true, overhangMm2: 0 });
    const at40 = printCheck(ledge, DOWN, { ...SIZES, overhangDeg: 40 });
    expect(kinds(at40)).toEqual([['overhang', 'warn']]);
    expect(at40.issues[0]!.areaMm2).toBeCloseTo(50 * Math.SQRT2, 3);
    expect(at40.issues[0]!.zMm).toBeCloseTo(10, 4);
    expect(at40.ok).toBe(true);
    // Counted as nearly flat, the chamfer is held along one side only: it fails.
    expect(kinds(printCheck(ledge, DOWN, { ...SIZES, overhangDeg: 40, flatDeg: 44 }))).toEqual([['overhang', 'fail']]);
  });

  it('finds the overhang of a ball only on its lower part', () => {
    const ball = sphere(10, 32, [0, 0, 10]), r = printCheck(ball, DOWN, SIZES), line = 10 - 10 * Math.sin((40 * Math.PI) / 180), all = [...r.classes.keys()];
    expect(r.classes.length).toBe(ball.indices.length / 3);
    expect(r.issues.map((i) => i.kind)).toEqual(['overhang']);
    expect(r.islands).toBe(0);
    expect(count(r, TRI_CLASS.overhang)).toBeGreaterThan(100);
    expect(count(r, TRI_CLASS.onPlate)).toBeGreaterThan(0);
    expect(all.filter((t) => r.classes[t] === TRI_CLASS.overhang && middleZ(ball, t) >= line)).toEqual([]);
    expect(all.filter((t) => middleZ(ball, t) > line && r.classes[t] !== TRI_CLASS.fine)).toEqual([]);
    // Turned over, the overhang moves to the other half.
    const over = printCheck(ball, [0, 0, 1], SIZES);
    expect(all.filter((t) => over.classes[t] === TRI_CLASS.overhang && middleZ(ball, t) <= 20 - line)).toEqual([]);
    expect(count(over, TRI_CLASS.overhang)).toBe(count(r, TRI_CLASS.overhang));
  });

  it('sees the ceiling of a closed room inside as a bridge that support could not reach, and no island', () => {
    const r = printCheck(join(box(30, 30, 30), invert(box(20, 20, 20, 5, 5, 5))), DOWN, SIZES);
    expect(r.islands).toBe(0);
    expect(kinds(r)).toEqual([['bridge', 'warn']]);
    expect(r.issues[0]).toMatchObject({ inside: true, note: expect.stringMatching(/closed room/) });
    expect(r.issues[0]!.spanMm).toBeCloseTo(20, 3);
    expect(r.issues[0]!.zMm).toBeCloseTo(25, 4);
  });

  it('lets a part rest on another, or in it, but not hang beside it', () => {
    expect(printCheck(join(box(20, 20, 10), box(10, 10, 10, 5, 5, 10)), DOWN, SIZES).issues).toEqual([]);
    expect(printCheck(join(box(20, 20, 10), box(10, 10, 10, 5, 5, 9)), DOWN, SIZES).issues).toEqual([]);
    const two = printCheck(join(box(10, 10, 20, 10, 10, 0), box(30, 30, 10, 0, 0, 20)), DOWN, SIZES);
    expect(kinds(two)).toEqual([['overhang', 'fail']]);
    expect(two.islands).toBe(0);
  });

  it('uses the sizes it is given, not its defaults', () => {
    const bridge = arch(15);
    expect(kinds(printCheck(bridge, DOWN, SIZES))).toEqual([['bridge', 'warn']]);
    expect(printCheck(bridge, DOWN, { ...SIZES, bridgeWarnMm: 16 }).issues).toEqual([]);
    expect(kinds(printCheck(bridge, DOWN, { ...SIZES, bridgeWarnMm: 5, bridgeMaxMm: 12 }))).toEqual([['bridge', 'fail']]);
    // A speck in the air is listed only when it is large enough to count.
    const speck = join(box(10, 10, 10), box(0.5, 0.5, 0.5, 30, 0, 15));
    expect(printCheck(speck, DOWN, SIZES).issues).toEqual([]);
    const seen = printCheck(speck, DOWN, { ...SIZES, minIslandMm2: 0.2 });
    expect(kinds(seen)).toEqual([['island', 'fail']]);
    expect(seen.issues[0]!.areaMm2).toBeCloseTo(0.25, 4);
    // A part 0.1 mm above the lowest point lies on the plate, unless the plate is taken to be nearer than that.
    const near = join(box(10, 10, 10), box(10, 10, 10, 20, 0, 0.1)), plate = printCheck(near, DOWN, SIZES);
    expect(plate.issues).toEqual([]);
    expect(count(plate, TRI_CLASS.onPlate)).toBe(4);
    const off = printCheck(near, DOWN, { ...SIZES, onPlateMm: 0.05 });
    expect(kinds(off)).toEqual([['island', 'fail']]);
    expect(off.issues[0]!.zMm).toBeCloseTo(0.1, 4);
    // Slices 0.2 mm apart see a gap of 0.25 mm between two blocks; slices 0.6 mm apart pass over it.
    const gap = join(box(10, 10, 10), box(10, 10, 10, 0, 0, 10.25));
    expect(printCheck(gap, DOWN, SIZES).islands).toBe(1);
    expect(printCheck(gap, DOWN, { ...SIZES, layerMm: 0.6 }).islands).toBe(0);
  });

  it('refuses what it cannot check', () => {
    expect(() => printCheck({ positions: new Float32Array(), indices: new Uint32Array() }, DOWN, SIZES)).toThrow(MeshError);
    expect(() => printCheck(box(1, 1, 1), [0, 0, 0], SIZES)).toThrow(MeshError);
    expect(() => printCheck(box(1, 1, 1), DOWN, { ...SIZES, layerMm: 0 })).toThrow(MeshError);
  });

  it('checks a part of 100,000 triangles in well under 5 s', () => {
    const ball = sphere(20, 160, [0, 0, 20]), start = performance.now(), r = printCheck(ball, DOWN, SIZES), ms = performance.now() - start;
    expect(ball.indices.length / 3).toBeGreaterThan(100000);
    expect(r.classes.length).toBe(ball.indices.length / 3);
    expect(r.islands).toBe(0);
    expect(r.issues.map((i) => i.kind)).toEqual(['overhang']);
    expect(ms).toBeLessThan(5000);
  });
  it('sees a fine ball sunk into a slab as held, not as an island', () => {
    // Before the fix every sampled step of the ball's first outline was too short to step inside from, so it seemed to start
    // in mid-air: an island of 1256 mm² at 96 and 320 steps around.
    for (const n of [96, 320]) {
      const r = printCheck(join(box(150, 150, 5, -75, -75, 0), sphere(20, n, [0, 0, 24.1])), DOWN, SIZES);
      expect(r.islands).toBe(0);
      expect(kinds(r)).toEqual([['overhang', 'warn']]);
    }
  });

  it('bins a long slanted triangle only into the cells it covers', () => {
    const grid = { u0: 0, v0: 0, cell: 1, cols: 200, rows: 200 }, seen = (pu: number[], pv: number[]): number[] => {
      const out: number[] = [];
      coveredCells(grid, pu, pv, (c) => out.push(c));
      return out;
    };
    // A sliver from corner to corner: its box is the whole grid, but it covers a band of 2 or 3 cells a row.
    const band = seen([0.5, 199.5, 0.52], [0.5, 199.5, 0.48]);
    expect(band.length).toBeLessThanOrEqual(3 * 200);
    expect(new Set(band).size).toBe(band.length);
    // Every point of a triangle lies in a cell it was put in.
    for (const [pu, pv] of [[[3.2, 17.9, 9.1], [4.7, 2.2, 15.5]], [[0.5, 199.5, 0.52], [0.5, 199.5, 0.48]], [[10, 10, 30], [5, 25, 5]], [[-5, 40, 205], [-3, 60, 190]]] as const) {
      const cells = new Set(seen([...pu], [...pv]));
      for (let i = 0; i <= 40; i++) for (let j = 0; i + j <= 40; j++) {
        const pu1 = pu[0] + (i / 40) * (pu[1] - pu[0]) + (j / 40) * (pu[2] - pu[0]), pv1 = pv[0] + (i / 40) * (pv[1] - pv[0]) + (j / 40) * (pv[2] - pv[0]);
        const k = Math.min(199, Math.max(0, Math.floor(pu1))), r = Math.min(199, Math.max(0, Math.floor(pv1)));
        expect(cells.has(r * 200 + k)).toBe(true);
      }
    }
  });

  it('checks a sheet of 50,000 long slanted slivers beside a block in well under 20 s', () => {
    // Binned by their boxes, this took 20 s and 2.2 GB alone; binned by the cells they cover, about 1 s.
    const N = 25000, positions: number[] = [], indices: number[] = [], w = 100 / N;
    for (let i = 0; i <= N; i++) positions.push(i * w, -i * w, 0, i * w + 100, 100 - i * w, 20);
    for (let i = 0; i < N; i++) indices.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    const m = join({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }, box(5, 5, 5, -20, 0, 0));
    const start = performance.now(), r = printCheck(m, DOWN, SIZES), ms = performance.now() - start;
    expect(kinds(r)).toEqual([['overhang', 'fail']]);
    expect(r.issues[0]!.areaMm2).toBeCloseTo(20199, -1);
    expect(ms).toBeLessThan(20000);
  }, 60000);
});

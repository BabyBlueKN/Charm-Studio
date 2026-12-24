/** Parts that would fall over while they print (CX-51), on shapes made here: what is chosen, where it lies, and what is said of it. */
import { describe, expect, it } from 'vitest';
import { connect, laid, loadEngine, type Vec3 } from '@charm-studio/mesh';
import { steadyPart, type Steady } from './holding';
import { standsWords, takeOffWords } from './holdWords';
import { laidAnew } from './recipe';

const engine = await loadEngine(), M = engine.Manifold;
type Solid = InstanceType<typeof M>;
/** `cut`: from the middle of a triangle whether it is hidden. */
const partOf = (m: Solid, cut: (at: number[], up: number) => boolean) => {
  const g = m.getMesh(), { positions: p, indices: x } = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  const source = Int32Array.from({ length: x.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => [...p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)]) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
    return cut(a.map((v, k) => (v + b[k]! + c[k]!) / 3), u[0]! * w[1]! - u[1]! * w[0]!) ? -1 : t;
  });
  return { positions: p, indices: x, source };
};
const at = (x0: number, x1: number, z: number): Vec3[] => [[x0, 0, z], [x1, 0, z], [x1, 14, z], [x0, 14, z]];
const arm = partOf(M.union([M.hull([...at(0, 7, 0), ...at(0, 17, 10)]), M.hull([...at(0, 17, 10), ...at(22, 36, 60)])]), ([, , z], up) => z! < 10 && up < 0);
const low = (p: Float32Array): number => p.reduce((n, v, i) => (i % 3 === 2 ? Math.min(n, v) : n), Infinity);
const TURNS: Record<string, [Vec3, Vec3, Vec3]> = { 'as it is': [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 'from another side': [[1, 0, 0], [0, 0, -1], [0, 1, 0]] };

describe('what keeps a part from falling over', () => {
  it.each(Object.keys(TURNS))('props that stand on the plate beside a part which is not to be turned (%s)', (name) => {
    // The same arm, kept lying another way: `lay` brings it back.
    const turn = TURNS[name]!, back = turn[0].map((_, k) => turn.map((row) => row[k]!)) as [Vec3, Vec3, Vec3], kept = { ...arm, positions: laid(arm.positions, { turn: back, move: [0, 0, 0] }) }, lay = { turn, move: [5, -3, 0] as Vec3, size: [36, 14, 60] as Vec3 };
    const { data, mesh } = steadyPart(engine, kept, null, lay, false);
    expect(data).toMatchObject({ what: 'prop' });
    expect(data.now.verdict).not.toBe('stands');
    expect(data.props).toBeGreaterThan(0);
    expect(data.grams).toBeGreaterThan(0);
    // The mesh to print has the part and its props, all on the plate; what is drawn is laid with the part.
    expect(low(mesh!.positions)).toBeCloseTo(0, 3);
    expect(low(laid(kept.positions, data.lay!))).toBeCloseTo(0, 3);
    expect(low(laid(data.support!.positions, data.lay!))).toBeCloseTo(0, 3);
    data.lay!.turn[2].forEach((v, k) => expect(v).toBeCloseTo(turn[2][k]!, 5));
  });
  it('leaves alone what stands', () => {
    const cube = partOf(M.cube([20, 20, 20]), () => false), lay = { turn: TURNS['as it is']!, move: [0, 0, 0] as Vec3, size: [20, 20, 20] as Vec3 };
    const { data, mesh } = steadyPart(engine, cube, null, lay, true);
    expect(mesh).toBeNull();
    expect(data).toMatchObject({ what: 'nothing', props: 0, brimMm: 0, grams: 0 });
    expect(data.lay).toBeUndefined();
  });
  it('turns what stands better on another side, and lays it on the plate there', () => {
    const t = partOf(M.union([M.cube([5, 5, 40]).translate([-2.5, -2.5, 0]), M.cube([50, 12, 5]).translate([-25, -6, 40])]), () => false);
    const { data, mesh } = steadyPart(engine, t, null, { turn: TURNS['as it is']!, move: [0, 0, 0], size: [50, 12, 45] }, true);
    expect([data.what, mesh]).toEqual(['turn', null]);
    expect(low(laid(t.positions, data.lay!))).toBeCloseTo(0, 3);
    expect(data.lay!.turn[2][2]).toBeCloseTo(-1, 3);
  });
});

describe('the words', () => {
  const len = (mm: number): string => `${Math.round(mm)} mm`, of = (more: Partial<Steady>): Steady => ({ what: 'prop', now: { verdict: 'falls', why: 'weight', atMm: 60 }, props: 2, seen: 0, grams: 2.4, brimMm: 0, ...more });
  it('are a plain verdict', () => {
    expect(standsWords(of({ what: 'nothing' }), true, len)).toBe('Stands by itself while it prints.');
    expect(standsWords(of({}), false, len)).toBe('Could fall over from 60 mm up.');
    expect(standsWords(of({}), true, len)).toBe('Gets two small props (about 2 g of filament): without them, it could fall over from 60 mm up. Break them off by hand after printing. They hold a face that is hidden when the parts are together.');
    expect(standsWords(of({ props: 1, seen: 1, brimMm: 5, now: { verdict: 'wobbly', why: null, atMm: 41 } }), true, len)).toMatch(/^Gets one small prop .* and a brim of 5 mm, .*could wobble from 41 mm up\. Break it off by hand after printing\. It leaves a small mark on what shows\.$/);
    expect(standsWords(of({ what: 'none' }), true, len)).toContain('leave the supports of your printing program on');
  });
  it('name on the sheet what is to be broken off', () => {
    expect(takeOffWords('tilt', null)).toBe('its whole support, downward');
    expect(takeOffWords('brace', null)).toBe('the thin brace at its back');
    expect(takeOffWords(null, of({ brimMm: 5 }))).toBe('two small props and the thin brim round its foot');
    expect(takeOffWords(null, of({ props: 0 }))).toBeNull();
  });
});
it('holds parts that are laid anew, unless that was switched off', () => {
  expect(laidAnew({ on: false, stay: [] })).toEqual({ on: true, stay: [], props: true });
  expect(laidAnew({ on: false, stay: ['0.1'], props: false })).toEqual({ on: true, stay: ['0.1'], props: false });
});

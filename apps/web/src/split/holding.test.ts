/** Parts that would fall over while they print (CX-51), on shapes made here: what is chosen, where it lies, and what is said of it. */
import { describe, expect, it } from 'vitest';
import { checkMesh, connect, laid, layDown, loadEngine, mirrored, type Vec3 } from '@charm-studio/mesh';
import { goalWayDefaults } from '@charm-studio/defaults';
import { goalParts, leanPart, lyingFlat, steadyPart, type GoalLaid, type Steady, type ToLay } from './holding';
import { standsWords, takeOffWords } from './holdWords';
import { FLAT_NOW, laidAnew, laidFlat, layOpen, readRecipe } from './recipe';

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
  it('says why an arm was turned, also when it was laid on that side before', () => {
    // The arm of own-support.spec.ts above its cut: it leans out from a small foot. The block below it stands on any side.
    const lean = partOf(M.union([M.hull([...at(0, 7.1, 0), ...at(0, 17, 10)]), M.hull([...at(0, 17, 10), ...at(55, 74, 60)])]), ([, , z], up) => z! < 10 && up < 0), mm = (v: number): string => `${Math.round(v)} mm`;
    const as = (part: typeof lean, down: Vec3) => { const { data, mesh } = steadyPart(engine, part, null, layDown(part.positions, down), true); return { data, mesh, words: standsWords(data, true, mm), off: standsWords(data, false, mm) }; };
    const first = as(lean, [0, 0, -1]), down = first.data.down!, before = as(lean, down);
    expect(first.data.what).toBe('turn');
    expect(before.data).toMatchObject({ what: 'nothing', now: { verdict: 'stands' } });
    expect(before.mesh).toBeNull();
    expect(before.words).toMatch(/^Turned on another side, where it stands by itself\. As it lay, it could (wobble|fall over) from \d+ mm up\.$/);
    // The same words whichever way it came to lie there, also without support of ours: it lies there either way.
    expect([before.words, before.off]).toEqual([first.words, first.words]);
    const block = partOf(M.cube([40, 30, 60]), () => false);
    for (const way of [[0, 0, -1], [0, -1, 0]] as Vec3[]) expect(as(block, way).words).toBe('Stands by itself while it prints.');
  });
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

describe('a part that leans to look best', () => {
  /** An eye: a lens with its cut face at the back, looking forward and a little to its side. */
  const eye = (side: 1 | -1, k = 1) => { const m = M.sphere(1, 96).scale([12 * k, 14 * k, 8 * k]).trimByPlane([0, 0, 1], 0).refineToLength(1.4 * k).rotate([90, 0, 0]).rotate([0, 0, -20 * side]).translate([22 * side, 0, 60]), turn = (20 * side * Math.PI) / 180, back: Vec3 = [Math.sin(turn), Math.cos(turn), 0], at = 22 * side * back[0]; return partOf(m, ([x, y]) => Math.abs(x! * back[0] + y! * back[1] - at) < 0.01); };
  const DOWN = (part: ReturnType<typeof eye>): Vec3 => { const { positions: p, indices: x, source } = part, sum = [0, 0, 0]; source.forEach((v, t) => { if (v !== -1) return; const [a, b, c] = [0, 1, 2].map((k) => [...p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3)]) as [number[], number[], number[]], u = b.map((q, k) => q - a[k]!), w = c.map((q, k) => q - a[k]!); [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!].forEach((q, k) => { sum[k]! += q; }); }); const l = Math.hypot(...sum); return sum.map((v) => v / l) as Vec3; };
  const lay = (part: ReturnType<typeof eye>, dome: ToLay['dome'] = null): ToLay => { const down = DOWN(part); return { part, plain: null, usual: { down, lay: layDown(part.positions, down) }, dome }; };
  const left = eye(-1), right = eye(1), across = mirrored(left, right)!;

  it('gets a support of our own that is only tried at first, and both of a pair the same, mirrored', () => {
    const got = goalParts(engine, [lay(left), lay(right)], across, 0).map(({ data }) => data), [a, b] = got.map(({ laid: { looks } }) => looks!) as [GoalLaid, GoalLaid];
    for (const { usual, laid: { looks, simple } } of got) {
      expect(simple).toBeNull(); // flat on its back
      expect(looks).toMatchObject({ what: 'own', rough: true });
      expect(looks!.support).toBeUndefined();
      expect(looks!.cost.stepsMm2).toBeLessThan((1 - goalWayDefaults.leanShare) * usual.stepsMm2);
    }
    const d = a.lies.down, on = d.reduce((n, v, k) => n + v * across[k]!, 0);
    b.lies.down.forEach((v, k) => expect(v).toBeCloseTo(d[k]! - 2 * on * across[k]!, 5));
    expect(a.cost.stepsMm2 / b.cost.stepsMm2).toBeCloseTo(1, 0);
    // Then exactly: closed, on the plate, and in the part's own place.
    const made = leanPart(engine, left, null, a, 0)!;
    expect(made.data).toMatchObject({ what: 'own', now: { verdict: 'stands' } });
    expect(made.data.rough).toBeUndefined();
    expect(made.data.cost.grams).toBeCloseTo(made.data.grams, 5);
    expect(checkMesh(engine, made.mesh)).toMatchObject({ ready: true });
    expect(low(made.mesh.positions)).toBeCloseTo(0, 2);
    expect(low(laid(made.data.support!.positions, made.data.lay!))).toBeCloseTo(0, 2);
  }, 60_000);
  it('does not lean when its brace looks better, and a pair gets a brace only when that is better for both', () => {
    const dome = { grams: 0.1, marksMm2: 0, underMm2: 0, stepsMm2: 0, heightMm: 5 }, [one, two] = [eye(-1, 1.7), eye(1, 1.7)] as const;
    expect(goalParts(engine, [lay(one, dome)], null, 0)[0]!.data).toMatchObject({ dome: true, laid: { looks: null } });
    for (const { data } of goalParts(engine, [lay(one, dome), lay(two)], mirrored(one, two), 0)) expect(data).toMatchObject({ dome: false, laid: { looks: { what: 'own' } } });
  }, 60_000);
  // What `goalParts` tries last, for a part that nothing holds: one that nothing else would hold is hard to make up, so only the sides it tries are tested.
  it('is tried flat on both its sides, as a ring, on the hidden one first', () => {
    const turn = ([x, y, z]: Vec3): Vec3 => { const c = Math.cos(0.7), s = Math.sin(0.7); return [c * x + s * z, y, c * z - s * x]; };
    for (const hidden of [-1, 1]) {
      const flat = partOf(M.revolve([[[34, 0], [46, 6], [44, 14], [38, 14]]], 96), (_, up) => Math.sign(up) === hidden), positions = Float32Array.from(flat.positions);
      for (let i = 0; i < positions.length; i += 3) positions.set(turn([positions[i]!, positions[i + 1]!, positions[i + 2]!]), i);
      const [first, second] = lyingFlat({ ...flat, positions }) as [Vec3, Vec3];
      turn([0, 0, hidden]).forEach((v, k) => { expect(first[k]).toBeCloseTo(v, 4); expect(second[k]).toBeCloseTo(-v, 4); });
    }
  });
  it('is never laid so that nothing holds it', () => {
    for (const part of [arm, left]) for (const goal of Object.values(goalParts(engine, [{ part, plain: null, usual: { down: [0, 0, -1], lay: layDown(part.positions, [0, 0, -1]) } }], null, 0)[0]!.data.laid)) if (goal) expect(goal.what).not.toBe('none');
  }, 60_000);
});

describe('the words', () => {
  const len = (mm: number): string => `${Math.round(mm)} mm`, of = (more: Partial<Steady>): Steady => ({ what: 'prop', now: { verdict: 'falls', why: 'weight', atMm: 60 }, props: 2, seen: 0, grams: 2.4, brimMm: 0, ...more });
  it('are a plain verdict', () => {
    expect(standsWords(of({ what: 'nothing' }), true, len)).toBe('Stands by itself while it prints.');
    expect(standsWords(of({}), false, len)).toBe('Could fall over from 60 mm up. Leave the supports of your printing program on.');
    expect(standsWords(of({}), true, len)).toBe('Gets two small props (about 2 g of filament): without them, it could fall over from 60 mm up. Break them off by hand after printing. They hold a face that is hidden when the parts are together.');
    expect(standsWords(of({ props: 1, seen: 1, brimMm: 5, now: { verdict: 'wobbly', why: null, atMm: 41 } }), true, len)).toMatch(/^Gets one small prop .* and a brim of 5 mm, .*could wobble from 41 mm up\. Break it off by hand after printing\. It leaves a small mark on what shows\.$/);
    expect(standsWords(of({ what: 'none' }), true, len)).toContain('leave the supports of your printing program on');
    // A part that leans says what holds it, and when that is not a hidden face.
    expect(standsWords(of({ what: 'own', grams: 8 }), true, len)).toMatch(/^Leans on a support of its own \(about 8 g of filament\).* faces that are hidden .* Break it off by hand after printing\.$/);
    expect(standsWords(of({ what: 'own', under: true }), true, len)).toContain('also holds the underside the figure stands on');
  });
  it('name on the sheet what is to be broken off', () => {
    expect(takeOffWords('tilt', null)).toBe('its whole support, downward');
    expect(takeOffWords('brace', null)).toBe('the thin brace at its back');
    expect(takeOffWords(null, of({ brimMm: 5 }))).toBe('two small props and the thin brim round its foot');
    expect(takeOffWords(null, of({ props: 0 }))).toBeNull();
    expect(takeOffWords(null, of({ what: 'own', props: 0 }))).toBe('the support it leans on');
  });
});
it('holds parts that are laid anew, unless that was switched off', () => {
  expect(laidAnew({ on: false, stay: [] })).toEqual({ on: true, stay: [], props: 'steady' });
  // What an older design has stays.
  expect(laidAnew({ on: true, stay: [], props: true })).toEqual({ on: true, stay: [], props: true });
  expect(laidAnew({ on: false, stay: ['0.1'], props: false })).toEqual({ on: true, stay: ['0.1'], props: false });
});
it('lays the parts of a new split flat and without holders of our own, and leaves one that was laid before as it was', () => {
  expect(laidFlat({ on: false, stay: [] })).toEqual({ on: true, stay: [], flat: FLAT_NOW });
  expect(laidFlat({ on: true, stay: [], props: true })).toEqual({ on: true, stay: [], props: true });
  expect([layOpen({ on: true, stay: [] }), layOpen({ on: false, stay: ['0.1'] }), layOpen({ on: false, stay: [], props: false })]).toEqual([true, false, false]);
});
it('keeps by which rule the parts of a saved split lie', () => {
  const was = { version: 2, tallMm: 100, turns: 0, cuts: [], names: {} }, read = (flat: unknown): unknown => readRecipe({ ...was, lay: { on: true, stay: [], flat } })?.lay;
  expect(readRecipe(was)).not.toBeNull();
  // Saved on 2026-12-28 by the first rule, and by the one of today.
  expect([read(true), read(FLAT_NOW)]).toEqual([{ on: true, stay: [], flat: true }, { on: true, stay: [], flat: 2 }]);
  // A saved one that is laid again by the page keeps its rule.
  expect(laidFlat({ on: true, stay: [], flat: true })).toEqual({ on: true, stay: [], flat: true });
  expect(read(3)).toBeUndefined();
});

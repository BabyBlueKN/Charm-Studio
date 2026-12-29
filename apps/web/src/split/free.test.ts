import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { slitDefaults, smallGapDefaults, splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, crossings, loadEngine, MeshError, packChoice, TriTree, unpackChoice, type Engine, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { cleanColours } from './freeColours';
import { freeJob, refused, TouchFinder, worse } from './freeJob';
import { PickJob } from './pickJob';
import { cameFree, freeSizes, readRecipe, uncutSteps, type FreeSizes, type FreeThing } from './recipe';

vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
/** What the engine gives, made worse on purpose. */
const spoil = vi.hoisted(() => ({ by: null as null | ((m: { positions: Float32Array }) => void) }));
vi.mock('@charm-studio/mesh', async (real) => { const m = await real<typeof import('@charm-studio/mesh')>(); return { ...m, smallGaps: (...a: Parameters<typeof m.smallGaps>) => { const r = m.smallGaps(...a); spoil.by?.(r.mesh); return r; } }; });

type Mesh = TriMesh & { source: Int32Array };
let engine: Engine, mesh: Mesh, colours: Uint8Array, finder: TouchFinder;
/** Two bars of their own colour that lie on a grey plate, one to the front and one behind it, and a painted patch in the plate that lies against nothing. */
beforeAll(async () => {
  engine = await loadEngine();
  const box = engine.Manifold.cube, bar = (y: number): Manifold => box([12, 4, 4], true).translate([0, y, 2]);
  const raw = box([18, 27, 4], true).translate([0, 4.5, -2]).add(bar(-5)).add(bar(5)).refineToLength(0.5).getMesh();
  mesh = connect({ positions: Float32Array.from(raw.vertProperties), indices: raw.triVerts });
  const { positions: p, indices: x } = mesh;
  colours = new Uint8Array(x.length);
  mesh.source.forEach((_, t) => {
    const q = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + p[3 * x[3 * t + c]! + k]! / 3, 0)), high = [0, 1, 2].some((c) => p[3 * x[3 * t + c]! + 2]! > 1e-6);
    colours.set(high ? (q[1]! < 0 ? [220, 40, 40] : [40, 80, 220]) : q[2]! > -1e-6 && Math.abs(q[0]!) < 5 && Math.abs(q[1]! - 13) < 3 ? [240, 220, 60] : [150, 150, 150], 3 * t);
  });
  finder = new TouchFinder(new PickJob(mesh, colours));
}, 60_000);
const down: Vec3 = [0, 0, -1];
/** The air between a bar and the plate half way along it. */
function air(m: TriMesh, x: number, y: number): number {
  const at: { d: number; out: boolean }[] = [];
  new TriTree(m.positions, m.indices).ray([x, y, 20], down, (_, d, sign) => { at.push({ d, out: sign > 0 }); }, 60);
  const ds = at.map((q) => q.d).sort((a, b) => a - b);
  return ds.length > 2 ? ds[2]! - ds[1]! : 0;
}
const thing = (y: number, x = -5.9): FreeThing => {
  const t = finder.click([0, y, 20], down)!, j = finder.joinAt(t.object, [x, y, 20], down)!;
  return { name: t.name, object: t.object, joined: j.joined };
};

describe('what touches', () => {
  it('finds what lies against something else, and not what is only painted on', () => {
    const all = finder.all();
    expect(all).toHaveLength(2);
    for (const t of all) expect(t.touchMm).toBeGreaterThan(20);
    // Nothing says where a bar on a plate hangs on, so it is not ticked by itself.
    expect(all.map((t) => t.sure)).toEqual([false, false]);
  });
  it('takes what is clicked, and knows a painted patch lies against nothing', () => {
    expect(finder.click([0, -5, 20], down)!.touchMm).toBeGreaterThan(20);
    expect(finder.click([0, 13, 20], down)?.touchMm ?? 0).toBeLessThan(splitterDefaults.free.leastTouchMm);
    expect(finder.click([100, 100, 20], down)).toBeNull();
  });
  it('puts the place where it stays joined on its edge, however far inside the click was', () => {
    const t = finder.click([0, -5, 20], down)!, j = finder.joinAt(t.object, [-5.2, -5, 20], down)!;
    expect(j.at[2]).toBeCloseTo(0, 3);
    expect(j.at[0]).toBeCloseTo(-6, 3);
    expect(unpackChoice(mesh, j.joined).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe('freeing', () => {
  it('frees two things one after the other, with the gap that was asked for, and leaves the model it was given', async () => {
    const before = structuredClone(mesh), seen: number[] = [], gap = 0.5, r = await freeJob(mesh, [thing(-5), thing(5)], freeSizes(gap), colours, (i) => seen.push(i));
    expect(r.results).toEqual([null, null]);
    expect(seen).toEqual([0, 1]);
    expect(mesh).toEqual(before);
    expect(checkMesh(engine, r.mesh!)).toMatchObject({ ready: true, shells: 1 });
    for (const y of [-5, 5]) { expect(air(mesh, 2, y)).toBe(0); expect(air(r.mesh!, 2, y)).toBeGreaterThanOrEqual(gap); }
    // Each triangle still knows which one of the file it looks like.
    expect(r.mesh!.source.every((s) => s !== -1 && s < mesh.source.length)).toBe(true);
  }, 60_000);
  it('goes on with the others when one is refused, and says why', async () => {
    const lost: FreeThing = { ...thing(5), joined: null, object: 'AA' }, r = await freeJob(mesh, [lost, thing(-5)], freeSizes(0.4), colours);
    expect(r.results[0]).toMatch(/joined|surface/);
    expect(r.results[1]).toBeNull();
    expect(air(r.mesh!, 2, -5)).toBeGreaterThanOrEqual(0.4);
    expect(air(r.mesh!, 2, 5)).toBe(0);
  }, 60_000);
  it('makes nothing when nothing came free', async () => {
    expect(await freeJob(mesh, [{ name: 'x', object: 'AA', joined: null }], freeSizes(0.4), colours)).toMatchObject({ mesh: null, health: null });
  });
  it('comes out the same each time, so that a saved model opens as it was', async () => {
    const things = [thing(-5)], a = await freeJob(mesh, things, freeSizes(0.4), colours), b = await freeJob(mesh, things, freeSizes(0.4), colours);
    expect(b.mesh).toEqual(a.mesh);
  }, 60_000);
});

describe('faults of the surface', () => {
  /** Pulls a point of the plate, far from the bars, down through its underside: closed as before, but it goes through itself. */
  const spike = ({ positions: p }: { positions: Float32Array }): void => { let v = 0; for (let i = 0; i < p.length / 3; i++) if (Math.hypot(p[3 * i]!, p[3 * i + 1]! - 13, p[3 * i + 2]!) < Math.hypot(p[3 * v]!, p[3 * v + 1]! - 13, p[3 * v + 2]!)) v = i; p[3 * v + 2] = -6; };
  const through = (h: { issues: { kind: string; count: number }[] } | null): number => h?.issues.find((i) => i.kind === 'self-intersecting')?.count ?? 0;
  it('that were there before are allowed, and told', async () => {
    const old = { ...mesh, positions: mesh.positions.slice() };
    spike(old);
    const r = await freeJob(old, [thing(-5)], freeSizes(0.4), colours);
    expect(through(checkMesh(engine, old))).toBeGreaterThan(0);
    expect(r.results).toEqual([null]);
    expect(through(r.health)).toBe(through(checkMesh(engine, old)));
  }, 60_000);
  it('are told apart by the two that meet: a new one between two that each had one is refused', () => {
    // Four loose triangles: A meets B and C meets D; after it A meets C as well.
    const tri = (x: number, up: boolean): number[] => (up ? [x - 1, x / 25, -2, x + 1, x / 25, -2, x, x / 25, 3] : [x - 1, -2, 0.1, x + 1, -2, 0.1, x, 3, 0.1]);
    const of = (...t: number[][]) => ({ positions: Float32Array.from(t.flat()), indices: Uint32Array.from({ length: 3 * t.length }, (_, i) => i) });
    const was = of(tri(0, true), tri(0, false), tri(10, false), tri(10, true)), wide = [-10, 0, -2, 20, 0, -2, 5, 0, 6], now = of(wide, tri(0, false), tri(10, false), tri(10, true)), own = Int32Array.from([0, 1, 2, 3]);
    const health = { ready: true, shells: 1, triangles: 4, volumeMm3: 0, issues: [{ kind: 'self-intersecting', count: 3, at: [] }] } as unknown as Parameters<typeof worse>[3];
    const pairs = (m: typeof was) => crossings(m.positions, m.indices).map((c) => [c.a, c.b].sort().join('-')).sort();
    expect(pairs(was)).toEqual(['0-1', '2-3']);
    expect(pairs(now)).toEqual(['0-1', '0-2', '2-3']);
    expect(worse(was, was, own, health, 1)).toBe(false);
    expect(worse(was, now, own, health, 1)).toBe(true);
  });
  it('that freeing brings, also far from the gap, are refused, and the model stays', async () => {
    spoil.by = spike;
    try {
      const r = await freeJob(mesh, [thing(-5)], freeSizes(0.4), colours);
      expect(r.results[0]).toMatch(/damage/);
      expect(r.mesh).toBeNull();
    } finally { spoil.by = null; }
  }, 60_000);
});

describe('a thing that cannot be lifted off', () => {
  it('gets its gap cut into what it lies on, and comes out the same when the model is opened again', async () => {
    const things = [thing(-5), thing(5)], sizes = freeSizes(0.4);
    // Lifting only the first fails.
    let turn = 0;
    spoil.by = () => { if (!turn++) throw new MeshError('too-deep', 'too thin'); };
    const r = await freeJob(mesh, things, sizes, colours, undefined, slitDefaults).finally(() => { spoil.by = null; });
    expect(r.results).toEqual([null, null]);
    // The place where it stays joined is small, and that is told.
    expect(r.slits[0]!.leftMm).toBeGreaterThan(0.3);
    expect(r.slits[0]!.leftMm).toBeLessThan(smallGapDefaults.wallMm);
    expect(r.slits[1]).toBeNull();
    expect(checkMesh(engine, r.mesh!)).toMatchObject({ ready: true, shells: 1 });
    for (const y of [-5, 5]) expect(air(r.mesh!, 2, y)).toBeGreaterThanOrEqual(0.4);
    // The bar stays as high as it was: nothing that is seen moved.
    const top = (y: number): number => { let d = Infinity; new TriTree(r.mesh!.positions, r.mesh!.indices).ray([2, y, 20], down, (_, far) => { d = Math.min(d, far); }, 60); return 20 - d; };
    expect(top(-5)).toBeCloseTo(4, 5);
    expect(top(5)).toBeGreaterThan(4.3);
    const kept = cameFree({ things, sizes, slit: slitDefaults }, r.results, r.slits);
    expect(kept.things.map((t) => t.slit)).toEqual([true, undefined]);
    const again = await freeJob(mesh, kept.things, kept.sizes, colours, undefined, kept.slit);
    expect(again.mesh).toEqual(r.mesh);
  }, 120_000);
  it('keeps the sizes of that only where it was done', () => {
    const step = { things: [{ name: 'Arms', object: 'AA', joined: null }, { name: 'Braid', object: 'AB', joined: null }], sizes: freeSizes(0.4), slit: slitDefaults };
    expect(cameFree(step, [null, 'no'], [null, null])).toEqual({ things: [step.things[0]], sizes: step.sizes });
    expect(cameFree(step, ['no', null], [null, { leftMm: 2 }])).toEqual({ things: [{ ...step.things[1], slit: true }], sizes: step.sizes, slit: slitDefaults });
  });
});

it('says why something is refused in the words of the engine', () => {
  for (const [code, words] of [['bad-pick', 'This would become too many triangles to work on here. Simplify the model or choose a smaller piece.'], ['falls-apart', 'The place that stays joined takes up a whole contact, so nothing would come free there. Mark a smaller one.']] as const) expect(refused(new MeshError(code, words))).toBe(words);
});

describe('where it stays joined, when nothing says it', () => {
  it('is a guess to look at: the highest place at an end, and what it would keep is what is shown', () => {
    const t = finder.click([0, -5, 20], down)!;
    expect(t.sure).toBe(false);
    expect(Math.abs(t.guess!.at[0])).toBeCloseTo(6, 3);
    expect(t.guess!.shape.indices.length).toBeGreaterThan(0);
    const kept = unpackChoice(mesh, t.guess!.joined);
    expect(kept.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    kept.forEach((yes, i) => { if (yes) expect(Math.min(...[0, 1, 2].map((k) => { const v = 3 * mesh.indices[3 * i + k]!; return Math.hypot(...[0, 1, 2].map((c) => mesh.positions[v + c]! - t.guess!.at[c]!)); }))).toBeLessThan(splitterDefaults.free.joinMm + 0.01); });
  });
});

describe('skin that is face and arms in one', () => {
  it('opens only where a hand lies on the dress: not at the neck, and not where the arm comes out of the sleeve', () => {
    // A thick neck and a hand on the dress, joined by an arm, which grows wider into a sleeve at its other end.
    const { cube, cylinder } = engine.Manifold, box = (size: Vec3, to: Vec3): Manifold => cube(size, true).translate(to);
    const skin = box([6, 6, 8], [-9, 0, 4]).add(box([18, 2, 2], [-1, 0, 7])).add(cylinder(6.5, 1, 2, 24).translate([4, 0, 0])).add(cylinder(3, 1, 3, 24).rotate([0, 90, 0]).translate([8, 0, 7]));
    const raw = box([34, 14, 3], [0, 0, -1.5]).add(box([4, 8, 12], [13, 0, 6])).add(skin).refineToLength(0.4).getMesh(), m = connect({ positions: Float32Array.from(raw.vertProperties), indices: raw.triVerts }) as Mesh;
    const paint = new Uint8Array(m.indices.length), mid = (t: number, k: number): number => [0, 1, 2].reduce((n, c) => n + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0), isSkin = (t: number): boolean => mid(t, 2) > 1e-3 && mid(t, 0) < 10.99;
    m.source.forEach((_, t) => paint.set(isSkin(t) ? [240, 200, 170] : [70, 90, 200], 3 * t));
    const job = new PickJob(m, paint), { things } = job.model.inner!, skinned = new TouchFinder(job), first = skinned.click([-9, 0, 20], down)!;
    // The names a figure would give.
    const on = unpackChoice(m, first.object), { at: smallest } = job.model.inner!;
    on.forEach((yes, t) => { const k = smallest[t]!; if (k >= 0) things[k]!.name = yes ? 'Face and arms' : 'Body'; });
    const arms = skinned.click([-9, 0, 20], down)!, joined = unpackChoice(m, arms.joined!), near: Record<string, number> = { neck: 0, hand: 0, sleeve: 0 }, stays = { ...near };
    const beside = (t: number): string => (mid(t, 0) > 10 ? 'sleeve' : mid(t, 0) > 0 ? 'hand' : 'neck'), corners = new Set<number>();
    on.forEach((yes, t) => { if (yes) for (let k = 0; k < 3; k++) corners.add(m.indices[3 * t + k]!); });
    on.forEach((yes, t) => { if (!yes && [0, 1, 2].filter((k) => corners.has(m.indices[3 * t + k]!)).length > 1) { near[beside(t)]!++; stays[beside(t)]! += joined[t]!; } });
    expect(arms).toMatchObject({ name: 'Arms', sure: true });
    expect(near.hand).toBeGreaterThan(8);
    expect(stays).toEqual({ ...near, hand: 0 });
  }, 60_000);
});

describe('colours where it came free', () => {
  it('takes the clean colour of its own side where the two ran into each other, and leaves other colours and the shape', async () => {
    // The grey of the plate within 0.6 mm of the red bar is half red, as in a picture that bleeds; a green dot further out is meant.
    const { positions: p, indices: x } = mesh, bled = Uint8Array.from(colours), mid = (m: TriMesh, t: number): number[] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0));
    for (let t = 0; t < x.length / 3; t++) {
      const [a, b, c] = mid({ positions: p, indices: x }, t) as Vec3, out = Math.max(Math.abs(a) - 6, Math.abs(b + 5) - 2);
      if (c > -1e-6 && c < 1e-6 && out > 0 && out < 0.6) bled.set([185, 95, 95], 3 * t);
      if (c > -1e-6 && c < 1e-6 && Math.abs(a) < 1 && Math.abs(b + 0.5) < 1) bled.set([40, 180, 60], 3 * t);
    }
    // With every colour as good as the same, nothing is cleaned.
    const [plain, clean] = [await freeJob(mesh, [thing(-5)], { ...freeSizes(0.4), sameColour: 1e6 }, bled), await freeJob(mesh, [thing(-5)], freeSizes(0.4), bled)], paintOf = (m: Mesh, t: number): string => { const s = m.source[t]!; return bled.subarray(3 * (s < 0 ? -2 - s : s), 3 * (s < 0 ? -2 - s : s) + 3).join(); };
    expect(clean.mesh!.positions).toEqual(plain.mesh!.positions);
    // Beside the joint nothing opened, so nothing there changes.
    const count = (m: Mesh, paint: string): number => m.source.reduce((n, _, t) => n + Number(paintOf(m, t) === paint && mid(m, t)[0]! > -4), 0);
    expect(count(plain.mesh!, '185,95,95')).toBeGreaterThan(1000);
    expect(count(clean.mesh!, '185,95,95')).toBeLessThan(10);
    expect(count(clean.mesh!, '40,180,60')).toBe(count(plain.mesh!, '40,180,60'));
  }, 60_000);
  it('gives the new skin the usual shade of the dress, not that of a shadow painted beside it', () => {
    // Rows of squares: new skin, skin near it, and clean skin that is dark in a fold of 1.5 mm.
    const w = 40, h = 40, mm = 0.25, p = new Float32Array(3 * (w + 1) * (h + 1)), x: number[] = [], paint: number[] = [], made: number[] = [], light = [187, 120, 197], dark = [150, 86, 160];
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) p.set([i * mm, j * mm, 0], 3 * (j * (w + 1) + i));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = j * (w + 1) + i, b = a + w + 1; x.push(a, a + 1, b, a + 1, b + 1, b); for (let k = 0; k < 2; k++) { made.push(Number(j < 6)); paint.push(...(j < 6 && i < 10 ? [250, 200, 180] : i >= 18 && i < 24 ? dark : light)); } }
    const like = cleanColours({ positions: p, indices: Uint32Array.from(x) }, Uint8Array.from(made), new Uint8Array(made.length), Uint8Array.from(paint), freeSizes(0.4));
    made.forEach((m, t) => { if (m) expect(paint.slice(3 * (like[t]! < 0 ? t : like[t]!)).slice(0, 3)).toEqual(light); });
    // The painted fold itself stays.
    expect(like.every((d, t) => made[t] || d < 0)).toBe(true);
  });
  it('keeps up with an edge of tens of thousands of triangles', () => {
    // Three rows of narrow triangles: new skin, skin near it, and clean skin, whose triangles all lie within reach of each other.
    const n = 30_000, long = 2.5, p = new Float32Array(3 * 4 * (n + 1)), x: number[] = [];
    for (let r = 0; r < 4; r++) for (let i = 0; i <= n; i++) p.set([(long * i) / n, [0, 0.1, 2, 2.2][r]!, 0], 3 * (r * (n + 1) + i));
    for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) { const a = r * (n + 1) + i, b = a + n + 1; x.push(a, a + 1, b, a + 1, b + 1, b); }
    const t = x.length / 3, made = Uint8Array.from({ length: t }, (_, i) => Number(i < 2 * n)), paint = Uint8Array.from({ length: 3 * t }, (_, i) => (i < 6 * n ? [200, 60, 60] : [60, 60, 200])[i % 3]!);
    const like = cleanColours({ positions: p, indices: Uint32Array.from(x) }, made, new Uint8Array(t), paint, freeSizes(0.4));
    expect(like.subarray(0, 2 * n).every((d) => d >= 2 * n)).toBe(true);
  }, 60_000);
  it('leaves a painted lace that ends there, though its colour lies between the two', async () => {
    const { positions: p, indices: x } = mesh, laced = Uint8Array.from(colours), lace = new Uint8Array(x.length / 3);
    for (let t = 0; t < lace.length; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + p[3 * x[3 * t + q]! + k]! / 3, 0)) as Vec3;
      if (Math.abs(c) < 1e-6 && Math.abs(a - 2) < 0.5 && b > -3) { laced.set([185, 95, 95], 3 * t); lace[t] = 1; }
    }
    const kept = async (sizes: FreeSizes): Promise<number> => (await freeJob(mesh, [thing(-5)], sizes, laced)).mesh!.source.reduce((n, s) => n + Number(s >= 0 && lace[s]!), 0);
    const [all, now, before] = [await kept({ ...freeSizes(0.4), sameColour: 1e6 }), await kept(freeSizes(0.4)), await kept({ ...freeSizes(0.4), ownMm2: 1e6 })];
    expect(now).toBe(all);
    expect(before).toBeLessThan(all);
  }, 60_000);
  it('gives a strip that ran over the edge back to what it lies on, in the colour of that', async () => {
    // Away from the joint the red of the bar runs 0.7 mm out over the plate, and was chosen with the bar (wider, the end of the strip leaves the bar a lip that is too thin, and that is refused).
    const { positions: p, indices: x } = mesh, ran = Uint8Array.from(colours), on = unpackChoice(mesh, thing(-5).object);
    const mid = (m: TriMesh, t: number): number[] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0));
    for (let t = 0; t < on.length; t++) {
      const [a, b, c] = mid({ positions: p, indices: x }, t) as Vec3;
      if (Math.abs(c) < 1e-6 && a > -2 && Math.max(a - 6, Math.abs(b + 5) - 2) < 0.7) { ran.set([220, 40, 40], 3 * t); on[t] = 1; }
    }
    const object = packChoice(mesh, on), { joined } = finder.joinAt(object, [-5.9, -5, 20], down)!, r = await freeJob(mesh, [{ name: 'Bar', object, joined }], freeSizes(0.4), ran);
    expect(r.results).toEqual([null]);
    const { source } = r.mesh!, red = [...source.keys()].filter((t) => { const [a, , c] = mid(r.mesh!, t) as Vec3, s = source[t]!; return ran[3 * (s < 0 ? -2 - s : s)] === 220 && Math.abs(c) < 0.01 && a > -3; });
    expect(red).toHaveLength(0);
  }, 60_000);
});

describe('the step that is kept', () => {
  const step = (change: object = {}, sizes: object = {}) => ({ version: 1, checked: 1, tallMm: 100, turns: 1, names: {}, cuts: [{ part: '0', made: [1000], free: { things: [{ name: 'Arms', object: 'AA', joined: null }], sizes: { ...freeSizes(0.4), ...sizes }, ...change } }] });
  it('is read back as it was, and the model still counts as whole', () => {
    const r = readRecipe(step());
    expect(r?.cuts).toEqual(step().cuts);
    expect(uncutSteps(r!.cuts)).toBe(true);
  });
  it('is refused when it is damaged', () => {
    for (const bad of [step({ things: [] }), step({ things: [{ name: 'Arms', object: 5, joined: null }] }), step({}, { gapMm: -1 }), step({}, { gapMm: 50 }), step({}, { turns: 'many' })]) expect(readRecipe(bad)).toBeNull();
  });
  it('may name the sizes a gap was cut with, all of them', () => {
    const cut = step({ things: [{ name: 'Arms', object: 'AA', joined: null, slit: true }], slit: { ...slitDefaults } });
    expect(readRecipe(cut)?.cuts).toEqual(cut.cuts);
    for (const bad of [step({ things: [{ name: 'Arms', object: 'AA', joined: null, slit: true }] }), step({ slit: { ...slitDefaults, stepMm: 0 } }), step({ slit: {} }), step({ slit: null })]) expect(readRecipe(bad)).toBeNull();
  });
  it('looks for run colours as far as the size of the model says, and keeps what the printer needs', () => {
    const [large, small] = [freeSizes(0.4, 150), freeSizes(0.4, 75)];
    expect(small).toEqual({ ...large, bleedMm: large.bleedMm / 2, sharedMm: large.sharedMm / 2, ownMm2: large.ownMm2 / 4 });
  });
  it('begins with a gap of 0.4 mm, within the range of the slider', () => {
    const { gapMm, gapRangeMm: [least, most] } = splitterDefaults.free;
    expect(gapMm).toBe(0.4);
    expect(gapMm).toBeGreaterThanOrEqual(least);
    expect(most).toBeLessThan(smallGapDefaults.mostMm);
  });
});

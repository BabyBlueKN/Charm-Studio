/** Get your model ready (CX-62): faults put right, loose bits, and the jobs in their order. */
import { splitterDefaults } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, likeOf, loadEngine, lookOver, looseBits, makeReady, mend, READY_JOBS, readyPlan, standsFlat, volume, withoutBits, type Engine, type ReadyJob, type ReadyLook, type ReadySizes, type TriMesh } from '../src/index';
import { box, invert, join, sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const { ready: D, enhance, colourLines, lighten, filaments } = splitterDefaults;
const SIZES: ReadySizes = { ...D, enhance, colourLines, mostColours: filaments.most, simplify: lighten };
const without = (m: TriMesh, ...gone: number[]): Local => connect({ positions: m.positions, indices: m.indices.filter((_, i) => !gone.includes(Math.floor(i / 3))) });
const facing = (m: TriMesh, axis: number, at: number): number[] => Array.from({ length: m.indices.length / 3 }, (_, t) => t).filter((t) => [0, 1, 2].every((k) => Math.abs(m.positions[3 * m.indices[3 * t + k]! + axis]! - at) < 1e-6));
const mended = (m: Local): NonNullable<ReturnType<typeof mend>> => { const r = mend(engine, m, D.mend)!; expect(r).not.toBeNull(); expect(checkMesh(engine, r.mesh).ready).toBe(true); return r; };

describe('faults put right', () => {
  it('leaves a sound model as it is', () => {
    const m = connect(box(10, 10, 10));
    expect(mended(m)).toMatchObject({ mesh: m, holes: 0, doubled: 0, turned: 0, joined: 0, places: [] });
  });
  it('fills a hole flat, in the colour beside it', () => {
    const b = box(10, 10, 10), r = mended(without(b, ...facing(b, 2, 10)));
    expect(r).toMatchObject({ holes: 1, doubled: 0, turned: 0, joined: 0 });
    expect(r.places).toHaveLength(1);
    expect(volume(r.mesh)).toBeCloseTo(1000, 3);
    expect([...r.mesh.source].filter((s) => s < 0).every((s) => likeOf(s) >= 0)).toBe(true);
  });
  it('fills holes in a round surface, and closes a crack', () => {
    const s = sphere(10, 32), two = without(s, 200, 201, 900);
    expect(mended(two).holes).toBe(2);
    // One corner moved a hair away on one of its triangles only.
    const crack = connect(s), p = [...crack.positions], x = Uint32Array.from(crack.indices);
    p.push(p[3 * x[600]!]! + 0.004, p[3 * x[600]! + 1]!, p[3 * x[600]! + 2]!);
    x[600] = p.length / 3 - 1;
    expect(mended({ positions: Float32Array.from(p), indices: x, source: crack.source })).toMatchObject({ holes: 0 });
  });
  it('fills the open end of a tube as a ring, and keeps the way through', () => {
    // A tall box with a square way through it, open at the top between its inner and outer wall.
    const outer = box(20, 20, 30), inner = invert(box(10, 10, 30, 5, 5, 0)), walls = join(outer, inner), open = without(walls, ...facing(walls, 2, 0), ...facing(walls, 2, 30));
    const r = mended(open);
    expect(volume(r.mesh)).toBeCloseTo((400 - 100) * 30, 2);
  });
  it('takes away skin that is there twice', () => {
    const b = connect(box(10, 10, 10)), twice: Local = { ...b, indices: Uint32Array.from([...b.indices, ...b.indices.subarray(0, 6)]), source: Int32Array.from([...b.source, 0, 1]) };
    expect(checkMesh(engine, twice).ready).toBe(false);
    const r = mended(twice);
    expect(r.doubled).toBe(2);
    expect(volume(r.mesh)).toBeCloseTo(1000, 3);
  });
  it('turns what faces the wrong way', () => {
    const b = connect(box(10, 10, 10)), x = Uint32Array.from(b.indices);
    [x[1], x[2]] = [x[2]!, x[1]!];
    expect(mended({ ...b, indices: x }).turned).toBe(1);
    const r = mended(connect(invert(box(10, 10, 10))));
    expect(volume(r.mesh)).toBeCloseTo(1000, 3);
  });
  it('makes one body of two that share space, each triangle still the one it was', () => {
    const r = mended(connect(join(box(10, 10, 10), box(10, 10, 10, 5, 3, 2))));
    expect(r.joined).toBe(1);
    expect(volume(r.mesh)).toBeCloseTo(2000 - 5 * 7 * 8, 1);
    expect(new Set(r.mesh.source).size).toBeGreaterThan(12);
  });
  it('divides two bodies that share one edge', () => {
    const r = mended(connect(join(box(10, 10, 10), box(10, 10, 10, 10, 10, 0))));
    expect(volume(r.mesh)).toBeCloseTo(2000, 2);
  });
  it('says so when it cannot', () => {
    expect(mend(engine, connect({ positions: Float32Array.from([0, 0, 0, 10, 0, 0, 0, 10, 0]), indices: Uint32Array.from([0, 1, 2]) }), D.mend)).toBeNull();
  });
});

describe('loose bits', () => {
  const body = box(40, 40, 40), crumb = box(1, 1, 1, 50, 0, 0), hollow = invert(box(2, 2, 2, 0, 0, 20)), room = invert(box(25, 25, 25, 0, 0, 5)), part = box(8, 8, 8, 0, 60, 0);
  it('finds a crumb and a small closed hollow, and nothing that was made on purpose', () => {
    const m = connect(join(body, crumb, hollow, part)), bits = looseBits(m, D.loose);
    expect(bits.map((b) => b.hidden).sort()).toEqual([false, true]);
    expect(bits.find((b) => !b.hidden)!.centre[0]).toBeGreaterThan(45);
    const clean = withoutBits(m, bits);
    expect(volume(clean)).toBeCloseTo(64000 + 512, 0);
    expect(checkMesh(engine, clean).ready).toBe(true);
    expect(looseBits(clean, D.loose)).toEqual([]);
    expect(looseBits(connect(join(body, room)), D.loose)).toEqual([]);
    expect(looseBits(connect(crumb), D.loose)).toEqual([]);
  });
});

it('tells whether a model stands by itself', () => {
  expect(standsFlat(box(10, 10, 40), D.touchMm)).toBe(true);
  for (const n of [32, 72, 200]) expect(standsFlat(sphere(20, n), D.touchMm)).toBe(false);
  // On two feet, and on one with the body beside it.
  expect(standsFlat(join(box(4, 8, 5, -8, 0, 0), box(4, 8, 5, 8, 0, 0), box(30, 10, 20, 0, 0, 5)), D.touchMm)).toBe(true);
  expect(standsFlat(join(box(4, 8, 5, -12, 0, 0), box(30, 10, 20, 0, 0, 5)), D.touchMm)).toBe(false);
});

describe('the jobs a model needs', () => {
  const look = (over: Partial<ReadyLook> = {}): ReadyLook => ({ sound: true, mendable: true, places: {}, faces: [], ...over });
  it('are done in one order, only where needed, and not twice', () => {
    const all = look({ sound: false, simplify: { triangles: 1 }, colours: { lines: 1, specks: 0 }, smooth: { places: 1, facets: false }, loose: { crumbs: 1, hollows: 0 }, repair: { holes: 1, doubled: 0, turned: 0, joined: 0 } });
    expect(readyPlan(all)).toEqual(['repair', 'loose', 'smooth', 'colours', 'simplify']);
    expect(readyPlan(look({ colours: { lines: 2, specks: 0 } }))).toEqual(['colours']);
    expect(readyPlan(look())).toEqual([]);
    expect(readyPlan(all, ['colours', 'simplify'])).toEqual(['repair', 'loose', 'smooth']);
    expect(readyPlan({ ...all, mendable: false })).toEqual([]);
  });
  it('needs nothing on a good plain model', () => {
    const l = lookOver(engine, connect(box(40, 40, 40)), null, SIZES);
    expect(l).toEqual(look());
    expect(lookOver(engine, connect(sphere(20, 72)), null, SIZES)).toEqual(look());
  });
  it('makes a bad model ready in one go, says what it did, and has nothing to do the second time', () => {
    const ball = sphere(20, 72), m = connect(join({ ...ball, indices: ball.indices.filter((_, i) => i < 3000 || i >= 3006) }, box(1, 1, 1, 40, 0, 0)));
    // One half of the colours is all teeth, as the border runs across the rows of the ball.
    const rgb = new Uint8Array(3 * m.source.length);
    for (let t = 0; t < m.source.length; t++) { const v = 3 * m.indices[3 * t]!; rgb.set(0.6 * m.positions[v]! + 0.64 * m.positions[v + 1]! + 0.48 * m.positions[v + 2]! > 8 ? [15, 15, 18] : [220, 110, 40], 3 * t); }
    const paint = { rgb, mixed: null }, l = lookOver(engine, m, paint, SIZES), plan = readyPlan(l), stages: ReadyJob[] = [];
    expect(plan).toEqual(['repair', 'loose', 'colours']);
    const r = makeReady(engine, m, paint, plan, SIZES, { onStage: (j) => stages.push(j) });
    expect(stages).toEqual(plan);
    expect(r.health.ready).toBe(true);
    expect(r.done).toMatchObject({ repair: { holes: 1 }, loose: { crumbs: 1, hollows: 0 }, colours: { lines: 1 } });
    expect(r.done.left).toBeUndefined();
    expect(readyPlan(lookOver(engine, r.mesh!, paint, SIZES), READY_JOBS.filter((j) => r.done[j]))).toEqual([]);
    // Made again from what was kept: the very same.
    const again = makeReady(engine, m, paint, plan, SIZES, { again: r.done });
    expect(again.mesh!.indices).toEqual(r.mesh!.indices);
    expect(again.mesh!.positions).toEqual(r.mesh!.positions);
  });
  it('makes facets smooth only where they show', () => {
    const coarse = connect(sphere(20, 18));
    expect(lookOver(engine, coarse, null, SIZES).smooth).toEqual({ places: 0, facets: true });
    const r = makeReady(engine, coarse, null, ['smooth'], SIZES);
    expect(r.done.smooth!.levels).toBeGreaterThan(0);
    expect(r.health.ready).toBe(true);
    expect(lookOver(engine, r.mesh!, null, SIZES).smooth).toBeUndefined();
    expect(makeReady(engine, connect(box(40, 40, 40)), null, ['smooth'], SIZES)).toMatchObject({ mesh: null, done: {} });
  });
  it('simplifies last, keeps the way back to the same result, and does not when told another model', () => {
    const fine = connect(sphere(20, 200)), r = makeReady(engine, fine, null, ['simplify'], SIZES), s = r.done.simplify!;
    expect(s.after).toBeLessThan(0.9 * s.before);
    expect(s.movedMm).toBeLessThanOrEqual(lighten.moveMm);
    expect(makeReady(engine, fine, null, ['simplify'], SIZES, { again: r.done }).mesh!.indices).toEqual(r.mesh!.indices);
    expect(makeReady(engine, connect(sphere(20, 180)), null, ['simplify'], SIZES, { again: r.done })).toMatchObject({ mesh: null, other: true });
  });
  it('cannot be done on something that is no solid at all, and leaves it alone', () => {
    const sheet = connect({ positions: Float32Array.from([0, 0, 0, 10, 0, 0, 0, 10, 0]), indices: Uint32Array.from([0, 1, 2]) }), l = lookOver(engine, sheet, null, SIZES);
    expect(l).toMatchObject({ sound: false, mendable: false });
    expect(makeReady(engine, sheet, null, READY_JOBS, SIZES)).toMatchObject({ mesh: null, done: { left: ['repair'] } });
  });
});

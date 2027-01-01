/** Numbers of their own for repainted triangles: a part of a plan is kept by them, so what shares one goes to one part, wherever it lies. */
import { splitterDefaults } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { carryChoice, connect, labOf, liesOn, likeOf, loadEngine, madeLike, makeReady, numbersBack, ownNumbers, packChoice, unpackChoice, type Engine, type ReadySizes, type TriMesh, type Vec3 } from '../src/index';
import { box, join, sphere } from './shapes';

type Local = TriMesh & { source: Int32Array };
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const middle = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
const RED = [200, 30, 40], BLUE = [30, 60, 190];
/** A ball, red above and blue below, with `made` repainted like one single triangle of its color. */
function ball(made: (at: Vec3, t: number) => boolean, colour: (at: Vec3, t: number) => number[] = ([, , z]) => (z > 0 ? RED : BLUE)): { mesh: Local; rgb: Uint8Array; plain: Local } {
  const plain = connect(sphere(20, 48)), n = plain.source.length, rgb = Uint8Array.from(Array.from({ length: n }, (_, t) => colour(middle(plain, t), t)).flat()), first = new Map<string, number>();
  const like = (t: number): number => { const c = rgb.subarray(3 * t, 3 * t + 3).join(); return first.get(c) ?? (first.set(c, t), t); };
  return { plain, rgb, mesh: { ...plain, source: Int32Array.from(plain.source, (_, t) => (made(middle(plain, t), t) ? madeLike(like(t)) : t)) } };
}
const shows = (rgb: Uint8Array, s: number): string => { const q = Math.max(s, likeOf(s)); return rgb.subarray(3 * q, 3 * q + 3).join(); };
const sharing = (source: Int32Array): number => { const n = new Map<number, number>(); for (const s of source) if (s < -1) n.set(s, (n.get(s) ?? 0) + 1); return [...n.values()].reduce((a, b) => Math.max(a, b), 0); };

describe('numbers of their own', () => {
  it('let a small bit go to another part and stay there, which one number for all does not', () => {
    const { mesh, rgb } = ball((_, t) => t % 2 === 0), { source } = ownNumbers(mesh, mesh.source.length, rgb)!, own = { ...mesh, source };
    // A bit of the red half that is to go with the rest of the figure.
    const bit = Uint8Array.from(mesh.source, (_, t) => { const [x, , z] = middle(mesh, t); return z > 0 && x > 15 ? 1 : 0; }), red = Uint8Array.from(mesh.source, (_, t) => (middle(mesh, t)[2] > 0 && !bit[t] ? 1 : 0));
    expect(bit.filter(Boolean).length).toBeGreaterThan(20);
    expect(unpackChoice(own, packChoice(own, red))).toEqual(red);
    expect(unpackChoice(own, packChoice(own, bit))).toEqual(bit);
    expect(unpackChoice(mesh, packChoice(mesh, red))).not.toEqual(red);
  });
  it('change neither the colors nor what is of the file', () => {
    const { mesh, rgb } = ball((_, t) => t % 2 === 0), { source, lent } = ownNumbers(mesh, mesh.source.length, rgb)!;
    expect(sharing(mesh.source)).toBeGreaterThan(400);
    expect(sharing(source)).toBe(1);
    source.forEach((s, t) => {
      expect(shows(rgb, s)).toBe(shows(rgb, mesh.source[t]!));
      if (mesh.source[t]! >= 0) expect(s).toBe(mesh.source[t]);
      else expect(lent.get(likeOf(s))).toBe(likeOf(mesh.source[t]!));
    });
    // Worked out again: the very same, as a kept step is made again.
    expect(ownNumbers(mesh, mesh.source.length, rgb)!.source).toEqual(source);
    // And nothing more to do.
    expect(ownNumbers({ ...mesh, source }, mesh.source.length, rgb)).toBeNull();
  });
  it('are shared by neighbors where the file has too few triangles of a color', () => {
    // 60 triangles of the file are green, and all of the upper half is painted so.
    const green = [20, 160, 60], { mesh, rgb } = ball(() => false, (_, t) => (t < 60 ? green : BLUE)), up = (t: number): boolean => middle(mesh, t)[2] > 0, source = mesh.source.map((s, t) => (up(t) ? madeLike(0) : s)), r = ownNumbers({ ...mesh, source }, source.length, rgb)!, at = new Map<number, Vec3[]>();
    r.source.forEach((s, t) => { if (s < -1) { expect(shows(rgb, s)).toBe(green.join()); (at.get(s) ?? at.set(s, []).get(s)!).push(middle(mesh, t)); } });
    expect(at.size).toBe(60);
    // Evenly dealt out, and near each other: far less than the half ball they were spread over.
    const most = Math.max(...[...at.values()].map((l) => l.length)), least = Math.min(...[...at.values()].map((l) => l.length)), wide = [...at.values()].map((l) => Math.max(...l.flatMap((a) => l.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])))));
    expect(most - least).toBeLessThanOrEqual(1);
    expect(wide.sort((a, b) => a - b)[30]).toBeLessThan(15);
  });
  it('are taken from colors that look the same when each triangle of the file has a shade of its own', () => {
    const { mesh, rgb } = ball((_, t) => t % 2 === 0, ([, , z], t) => (z > 0 ? [200 + (t % 3), 30, 40 + (t % 2)] : BLUE)), all = mesh.source.map((s, t) => (s < -1 && middle(mesh, t)[2] > 0 ? madeLike(mesh.source.length - 1 - [...mesh.source].reverse().findIndex((_, i) => middle(mesh, mesh.source.length - 1 - i)[2] > 0)) : s));
    const { source } = ownNumbers({ ...mesh, source: all }, all.length, rgb)!, lab = labOf(rgb), far = (a: number, b: number): number => Math.hypot(...[0, 1, 2].map((k) => lab[3 * a + k]! - lab[3 * b + k]!));
    expect(sharing(all)).toBeGreaterThan(sharing(source));
    source.forEach((s, t) => { if (s < -1) expect(far(likeOf(s), likeOf(all[t]!))).toBeLessThanOrEqual(2); });
  });
  it('are not given to what is protected, nor in place of a number that a step names', () => {
    const { mesh, rgb } = ball((_, t) => t % 2 === 0), named = likeOf(mesh.source.find((s) => s < -1)!), other = mesh.source.findIndex((s) => s < -1 && likeOf(s) !== named);
    const r = ownNumbers(mesh, mesh.source.length, rgb, null, [named])!;
    mesh.source.forEach((s, t) => { if (likeOf(s) === named) expect(r.source[t]).toBe(s); else if (s < -1) expect(likeOf(r.source[t]!)).not.toBe(named); });
    expect(ownNumbers(mesh, mesh.source.length, rgb, Uint8Array.from(mesh.source, (_, t) => (t === other ? 1 : 0)), [named])).toBeNull();
  });
  it('are given out on a very large model in one flat color, far more than one call takes', () => {
    // Half of it made, all like the first triangle: 300,000 that want a number.
    const n = 600_000, mesh: Local = { positions: new Float32Array(9), indices: new Uint32Array(3 * n), source: Int32Array.from({ length: n }, (_, t) => (t % 2 ? madeLike(0) : t)) };
    for (const rgb of [null, Uint8Array.from({ length: 3 * n }, (_, i) => RED[i % 3]!)]) expect(sharing(ownNumbers(mesh, n, rgb)!.source)).toBeLessThanOrEqual(2);
    // And taken from a color beside it that no eye can tell from it.
    const shades = Uint8Array.from({ length: 3 * n }, (_, i) => RED[i % 3]! + (i >= 3 && i % 3 === 0 ? 1 : 0)), made = { ...mesh, source: Int32Array.from({ length: n }, (_, t) => (t < 300_000 ? madeLike(0) : -1)) };
    expect(sharing(ownNumbers(made, n, shades)!.source)).toBe(1);
  });
  it('do not change what a plan chooses: skin goes with what it has its color from', () => {
    const { mesh, rgb, plain } = ball(([, , z], t) => t % 2 === 0 || Math.abs(z) < 2), chosen = Uint8Array.from(plain.source, (_, t) => (middle(plain, t)[2] > 0 ? 1 : 0)), r = ownNumbers(mesh, mesh.source.length, rgb)!, on = liesOn(mesh, plain);
    expect(carryChoice(plain, chosen, { ...mesh, source: r.source }, on, 3, r.lent)).toEqual(carryChoice(plain, chosen, mesh, on, 3));
  });
});

describe('Prepare', () => {
  const { ready: D, enhance, colourLines, lighten, filaments } = splitterDefaults, OLD: ReadySizes = { ...D, enhance, colourLines, mostColours: filaments.most, simplify: lighten }, NEW: ReadySizes = { ...OLD, numbers: 1 };
  const model = connect(join(sphere(20, 96), box(1, 1, 1, 40, 0, 0))), rgb = new Uint8Array(3 * model.source.length);
  // Two halves with a border that is all teeth.
  for (let t = 0; t < model.source.length; t++) { const v = 3 * model.indices[3 * t]!; rgb.set(0.6 * model.positions[v]! + 0.64 * model.positions[v + 1]! + 0.48 * model.positions[v + 2]! > 8 ? RED : BLUE, 3 * t); }
  const paint = { rgb, mixed: null }, JOBS = ['loose', 'colours', 'simplify'] as const;
  it('gives the same model in the same colors, with a number for each triangle, and the same again from what was kept', () => {
    const old = makeReady(engine, model, paint, JOBS, OLD), now = makeReady(engine, model, paint, JOBS, NEW);
    expect(now.mesh!.positions).toEqual(old.mesh!.positions);
    expect(now.mesh!.indices).toEqual(old.mesh!.indices);
    expect(now.done).toEqual(old.done);
    expect(old.lent).toBeUndefined();
    now.mesh!.source.forEach((s, t) => expect(shows(rgb, s)).toBe(shows(rgb, old.mesh!.source[t]!)));
    expect(sharing(old.mesh!.source)).toBeGreaterThan(1);
    expect(sharing(now.mesh!.source)).toBe(1);
    expect(makeReady(engine, model, paint, JOBS, NEW, { again: now.done }).mesh!.source).toEqual(now.mesh!.source);
    // A step from before has no word of it: the numbers are those it was cut with.
    expect(makeReady(engine, model, paint, JOBS, OLD, { again: old.done }).mesh!.source).toEqual(old.mesh!.source);
  });
  describe('in two presses', () => {
    // The border is all teeth, just where the part is chosen: many triangles there get another color, and then there are fewer of them.
    const few = { simplifyFrom: 1000 }, up = (m: TriMesh, t: number): boolean => { const [x, y, z] = middle(m, t); return 0.6 * x + 0.64 * y + 0.48 * z > 8; };
    const two = (sizes: ReadySizes, then: readonly ('loose' | 'simplify')[]) => {
      const one = makeReady(engine, model, paint, ['colours'], { ...sizes, ...few }), next = makeReady(engine, one.lent ? numbersBack(one.mesh!, one.lent) : one.mesh!, paint, then, { ...sizes, ...few });
      return { one, next, from: (next.before ?? model) as Local };
    };
    const carried = ({ next, from }: ReturnType<typeof two>, lent = next.lent): Uint8Array => carryChoice(from, Uint8Array.from(from.source, (_, t) => (up(from, t) ? 1 : 0)), next.mesh!, liesOn(next.mesh!, from), splitterDefaults.carriedMm, lent);
    it.each([['colors, then fewer triangles', ['simplify']], ['colors, then what lies loose and fewer triangles', ['loose', 'simplify']]] as const)('%s: skin lies where it lay with the old numbers, and has one of its own', (_, then) => {
      const old = two(OLD, then), now = two(NEW, then);
      expect(now.next.mesh!.positions).toEqual(old.next.mesh!.positions);
      expect(now.from.source).toEqual(old.from.source);
      expect(carried(now)).toEqual(carried(old));
      expect(sharing(old.next.mesh!.source)).toBeGreaterThan(1);
      expect(sharing(now.next.mesh!.source)).toBe(1);
      // With what the first press lent forgotten it does not.
      expect(carried(now, new Map())).not.toEqual(carried(old));
    }, 120_000);
  });
  it('leaves a model that needs nothing as it came', () => {
    const plain = connect(sphere(20, 48));
    expect(makeReady(engine, plain, null, ['loose'], NEW)).toEqual(makeReady(engine, plain, null, ['loose'], OLD));
  });
});

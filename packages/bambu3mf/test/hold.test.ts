import { describe, expect, it } from 'vitest';
import { holdDefaults as R, smallBrimDefaults } from '@charm-studio/defaults';
import { brimRound, footOut, holdOf, joinedFoot, notOnPlate, holdBy, weakestOf, type Hold } from '../src';
import { smallBrim, smallFoot } from '../src/smallBrim';

type M = { positions: number[]; indices: number[]; filament: number };
/** Boxes: from, to. */
const boxes = (...all: [number[], number[]][]): M => ({
  filament: 1,
  positions: all.flatMap(([[x, y, z], [u, v, w]]) => [x, y, z, u, y, z, u, v, z, x, v, z, x, y, w, u, y, w, u, v, w, x, v, w] as number[]),
  indices: all.flatMap((_, b) => [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7].map((i) => i + 8 * b)),
});
/** Every edge is used once each way, and it is not inside out. */
function closed({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }): number {
  const edges = new Map<string, number>();
  let v = 0;
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [t[q]!, t[q + 1]!, t[q + 2]!];
    for (const [i, j] of [[a, b], [b, c], [c, a]]) edges.set(`${i} ${j}`, (edges.get(`${i} ${j}`) ?? 0) + 1);
    const at = (i: number): [number, number, number] => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!], [A, B, C] = [at(a), at(b), at(c)];
    v += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
  }
  for (const [e, n] of edges) { expect(n, e).toBe(1); expect(edges.has(e.split(' ').reverse().join(' ')), e).toBe(true); }
  return v;
}
/** Whether a flat shape lies over this point. */
const covers = ({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }, x: number, y: number): boolean => Array.from({ length: t.length / 3 }, (_, q) => [0, 1, 2].map((k) => 3 * t[3 * q + k]!)).some((c) => {
  const s = c.map((a, k) => { const b = c[(k + 1) % 3]!; return (p[b]! - p[a]!) * (y - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (x - p[a]!); });
  return Math.max(...s) < 0 || Math.min(...s) > 0;
});
const none = { brimMm: 0, foot: false };

describe('will it hold on the plate', () => {
  it('measures the first layer, shapes that overlap once, and says in how many places it stands', () => {
    expect(holdOf([boxes([[0, 0, 0], [10, 10, 10]], [[5, 0, 0], [15, 10, 10]])], none, R).areaMm2).toBeCloseTo(150, -1);
    const two = holdOf([boxes([[0, 0, 3], [5, 10, 24]], [[20, 0, 3], [25, 10, 24]])], none, R);
    expect(two.areaMm2 / 100).toBeCloseTo(1, 1);
    expect([two.heightMm, two.places]).toEqual([21, 2]);
  });
  it('asks for a joined foot where a real print came off, for a brim where it is close, and for nothing under a compact or a wide part', () => {
    // 21 mm tall on 104 mm², without a brim: this came off.
    const fell = (has = none) => holdOf([boxes([[0, 0, 0], [5.2, 10, 21]], [[20, 0, 0], [25.2, 10, 21]])], has, R);
    expect([fell().need, fell().fine]).toEqual(['foot', false]);
    expect(fell({ brimMm: 6, foot: false }).fine).toBe(false);
    expect(fell({ brimMm: 6, foot: true }).fine).toBe(true);
    const near = (has = none) => holdOf([boxes([[0, 0, 0], [8, 8, 21]])], has, R);
    expect([near().need, near().fine, near({ brimMm: 5, foot: false }).fine]).toEqual(['brim', false, true]);
    expect(holdOf([boxes([[0, 0, 0], [40, 40, 21]])], none, R)).toMatchObject({ need: 'ok', fine: true });
    // A sturdy block, though it has little on the plate for its height; and a small low one.
    expect(holdOf([boxes([[0, 0, 0], [10, 12, 20]])], none, R)).toMatchObject({ need: 'ok', fine: true });
    expect(holdOf([boxes([[0, 0, 0], [4, 4, 6]])], none, R).need).toBe('ok');
    // Low, so there is little to pull on: a brim is enough, however thin it is.
    expect(holdOf([boxes([[0, 0, 0], [1, 4, 6]])], none, R).need).toBe('brim');
  });
  it('looks at where the weight is, not only at how much stands on the plate', () => {
    // The same foot: upright, and with all of its weight out to one side.
    expect(holdOf([boxes([[0, 0, 0], [12, 12, 20]])], none, R).need).toBe('ok');
    const out = boxes([[0, 0, 0], [12, 12, 10]], [[0, 0, 9], [40, 12, 20]]);
    expect(holdOf([out], none, R).need).toBe('foot');
    // Bambu's own support carries that side.
    expect(holdOf([out], none, R, true).need).toBe('ok');
  });
  it('takes two arms that meet only at the top for two thin parts until then', () => {
    const apart = holdOf([boxes([[0, 0, 0], [6, 6, 19]], [[30, 0, 0], [36, 6, 19]], [[0, 0, 18], [36, 6, 21]])], none, R), joined = holdOf([boxes([[0, 0, 0], [6, 6, 19]], [[30, 0, 0], [36, 6, 19]], [[0, 0, 0], [36, 6, 21]])], none, R);
    expect(apart.lever).toBeGreaterThan(R.lever.footFrom);
    expect(apart.lever).toBeCloseTo(19 / 6, 0);
    // One wall of 6 mm all along is as easily tipped the narrow way, at its full height.
    expect(joined.lever).toBeCloseTo(21 / 6, 0);
  });
  it('does not take the part for loose because of a sliver that stands alone for a while', () => {
    expect(holdOf([boxes([[0, 0, 0], [30, 30, 12]], [[40, 14, 0], [40.8, 16, 12]], [[0, 0, 11], [41, 30, 20]])], none, R).need).toBe('ok');
  });
});
describe('a part whose first layer is next to nothing', () => {
  // A real part, 2027-01-01: one point of its rim lay 0.35 mm lower than the flat face beside it. It was called fine, and got no brim; Bambu Studio printed 2.7 mm² of it in the first layer.
  const spiked = (size: number, high: number): M => {
    const b = boxes([[0, 0, 0.35], [size, size, high]]), [x, y] = [0.31, 0.31], n = b.positions.length / 3;
    return { ...b, positions: [...b.positions, x, y, 0, x - 0.1, y - 0.1, 0.5, x + 0.1, y - 0.1, 0.5, x, y + 0.1, 0.5], indices: [...b.indices, ...[0, 2, 1, 0, 3, 2, 0, 1, 3, 1, 2, 3].map((i) => i + n)] };
  };
  it('is never called fine: it stands on a point, and may get its brim', () => {
    const h = holdOf([spiked(5, 12)], none, R);
    expect(h).toMatchObject({ areaMm2: 0, need: 'foot', fine: false });
    expect(smallFoot(h, smallBrimDefaults)).toBe(true);
    expect(smallBrim(spiked(5, 12), undefined, h, smallBrimDefaults, R)).toEqual({ mm: smallBrimDefaults.mostMm, side: 'outside' });
    // A low one holds with a brim; one flatter than that needs nothing else said.
    expect(holdOf([spiked(5, 6)], none, R).need).toBe('brim');
    expect(holdOf([boxes([[0, 0, 0], [5, 5, 12]])], none, R).need).toBe('ok');
  });
  it('nor is one whose little spot on the plate does not go straight up into the rest', () => {
    // 1 mm² on the plate, and the part begins beside it: nothing that stands was found, and that was read as nothing that tips.
    const beside = holdOf([boxes([[0, 0, 0], [1, 1, 0.4]], [[3, 0, 0.3], [9, 6, 12]])], none, R);
    expect(beside.areaMm2).toBeGreaterThan(0.5);
    expect(beside).toMatchObject({ need: 'foot', fine: false });
  });
  it('can have a joined foot, which takes hold of the face just above the plate', () => {
    const part = spiked(5, 12), foot = joinedFoot(part, R)!;
    expect(foot).not.toBeNull();
    closed(foot.part.mesh);
    expect(holdOf([part, foot.part.mesh], { brimMm: 6, foot: true }, R)).toMatchObject({ fine: true });
    // It goes in under the face, and round it.
    expect([[0.3, 2.5], [-2, 2.5], [7, 2.5]].map(([x, y]) => covers(foot.part.mesh, x! + 0.01, y! + 0.02))).toEqual([true, true, true]);
  });
});
describe('the joined foot', () => {
  it('is one closed sheet round both places, and holds by the rule', () => {
    const part = boxes([[0, 0, 0], [5.2, 10, 21]], [[30, 0, 0], [35.2, 10, 21]]), foot = joinedFoot(part, R)!;
    const v = closed(foot.part.mesh);
    expect(v).toBeCloseTo(foot.areaMm2 * R.foot.thickMm, 1);
    expect([foot.x0, foot.y0, foot.x1, foot.y1].map((n) => Math.round(n))).toEqual([-5, -5, 40, 15]);
    const both = holdOf([part, foot.part.mesh], { brimMm: 6, foot: true }, R);
    expect(both.places).toBe(1);
    expect(both.need).toBe('ok');
  });
  it('reaches further out, and is thicker, under a part that is tall on little, up to a limit', () => {
    // Drawn in squares of 0.3 mm, so a little less far than asked.
    const out = (high: number, wide = 6.3): [number, number] => { const foot = joinedFoot(boxes([[0, 0, 0], [wide, wide, high]]), R)!, p = Array.from(foot.part.mesh.positions); closed(foot.part.mesh); return [-foot.x0, Math.max(...p.filter((_, i) => i % 3 === 2))]; };
    const [usual, thin] = out(30), [far, thick] = out(70), [most] = out(200);
    expect([usual, thin]).toEqual([expect.closeTo(5, 0), R.foot.thickMm]);
    expect(far - usual).toBeGreaterThan(1.5);
    expect(thick / thin).toBeCloseTo(6.9 / 5, 1);
    expect(most).toBeGreaterThanOrEqual(far);
    expect(most).toBeLessThanOrEqual(R.foot.tall.mostMm);
    // Broad enough by itself.
    expect(out(70, 20)).toEqual([usual, thin]);
    expect([footOut({ heightMm: 30, footMm2: 40 }, R.foot), footOut({ heightMm: 70, footMm2: 40 }, R.foot)]).toEqual([5, expect.closeTo(6.9, 1)]);
  });
  it('stays clear of what leans out just above it', () => {
    // A foot 10 mm wide with a plate over it that begins 0.5 mm up on one side.
    const part = boxes([[0, 0, 0], [10, 10, 10]], [[9, 0, 0.5], [30, 10, 10]]), foot = joinedFoot(part, R)!, p = foot.part.mesh.positions;
    closed(foot.part.mesh);
    for (let i = 0; i < p.length; i += 3) if (p[i + 1]! > 0.5 && p[i + 1]! < 9.5) expect(p[i]!).toBeLessThan(10.01);
  });
  it('touches a round part that lies on its side, and is still clear of something else beside it', () => {
    // A column 12 mm thick and 40 mm long: what stands on the plate is about 2 mm wide, and it curves up on both sides.
    const N = 48, ring = (x: number): number[] => Array.from({ length: N }, (_, k) => [x, 6 * Math.sin((2 * Math.PI * k) / N), 6 - 6 * Math.cos((2 * Math.PI * k) / N)]).flat(), to = (k: number): number => (k + 1) % N;
    const part: M = { filament: 1, positions: [...ring(0), ...ring(40)], indices: Array.from({ length: N }, (_, k) => [k, N + k, N + to(k), k, N + to(k), to(k), ...(k > 0 && k < N - 1 ? [0, k, k + 1, N, N + k + 1, N + k] : [])]).flat() };
    const along = (m: M, avoid?: M): number[] => { const { mesh } = joinedFoot(m, R, undefined, avoid)!.part; closed(mesh); return [-4, -2.5, -1.4, 1.4, 2.5, 4].map((y) => Number(covers(mesh, 20.13, y + 0.01))); };
    expect(along(part)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(along(part, boxes([[0, 2, 0.5], [40, 9, 4]]))).toEqual([1, 1, 1, 1, 0, 0]);
  });
  it('leaves a name that is pressed into the bottom free', () => {
    // A block of 22 x 20 mm with five grooves 2 mm wide and 0.6 mm deep, closed all round: there is more edge at the grooves than outside.
    const block = boxes([[0, 0, 0], [22, 1, 3]], [[0, 19, 0], [22, 20, 3]], [[0, 0, 0.6], [22, 20, 30]], ...Array.from({ length: 6 }, (_, k): [number[], number[]] => [[4 * k, 0, 0], [4 * k + 2, 20, 3]])), { mesh } = joinedFoot(block, R)!.part;
    closed(mesh);
    expect([3, 7, 11, 15, 19].map((x) => [1.5, 10, 18.5].map((y) => covers(mesh, x + 0.01, y + 0.02)))).toEqual(Array(5).fill([false, false, false]));
    expect([[-2, 10], [24, 10], [11, -2], [11, 22], [0.3, 10]].map(([x, y]) => covers(mesh, x! + 0.01, y! + 0.02))).toEqual(Array(5).fill(true));
  });
  it('is printed in the color of the bottom', () => {
    const part = { ...boxes([[0, 0, 0], [5, 5, 30]]), paint: [2, 2, ...Array<number>(10).fill(0)] };
    expect(joinedFoot(part, R)!.part.filament).toBe(2);
  });
});
describe('standing on the plate', () => {
  const size = { widthMm: 256, depthMm: 256 }, box = (z: number, x = 100): { name: string; positions: number[] } => ({ name: 'Box', positions: boxes([[x, 100, z], [x + 10, 110, z + 10]]).positions });
  const check = (...pieces: { name: string; positions: number[] }[]) => notOnPlate([{ name: 'Part', plate: 1, at: [0, 0, 0], pieces }], size).map((s) => s.why);
  it('finds pieces under the plate, cut by it, over the edge, and objects in the air', () => {
    expect(check(box(0))).toEqual([]);
    expect(check(box(0), box(-10))).toEqual(['under']);
    expect(check(box(0), box(-3))).toEqual(['cut']);
    expect(check(box(0, 250))).toEqual(['edge']);
    expect(check(box(2))).toEqual(['air']);
    // A part held up by its support, which stands on the plate.
    expect(check(box(2), box(0))).toEqual([]);
  });
});

describe('the brim in the sliced file', () => {
  it('counts how much of the ring is there', () => {
    const part = boxes([[0, 0, 0], [10, 10, 10]]), ring = (sides: number): [number, number, number, number, number][] => [0.25, 0.75, 1.25, 1.75, 2.25].flatMap((d) => ([[-d, -d, 10 + d, -d], [10 + d, -d, 10 + d, 10 + d], [10 + d, 10 + d, -d, 10 + d], [-d, 10 + d, -d, -d]] as const).slice(0, sides).map(([a, b, c, e]): [number, number, number, number, number] => [a + 50, b + 60, c + 50, e + 60, 0.5]));
    expect(brimRound(part, [50, 60, 0], 6, ring(4), R)).toBeGreaterThan(0.95);
    expect(brimRound(part, [50, 60, 0], 6, ring(2), R)).toBeCloseTo(0.5, 1);
    expect(brimRound(part, [50, 60, 0], 6, [], R)).toBe(0);
  });
});

describe('for learning how prints hold', () => {
  const of = (lever: number, brimMm: number, over: Partial<Hold> = {}): Hold => holdBy({ areaMm2: 100, heightMm: 20, places: 1, lever, need: 'ok', has: { brimMm, foot: false }, fine: true, ...over }, R.lever, R.lowMm), weakest = (...h: Hold[]) => weakestOf(h, R.lever, R.lowMm);
  it('judges a part by stricter limits, and says the same as before by the usual ones', () => {
    expect([of(2.4, 0).need, of(2.6, 0).need, of(3, 0).need, of(3, 0, { heightMm: 8 }).need]).toEqual(['ok', 'brim', 'foot', 'brim']);
    const strict = { brimFrom: 2.2, footFrom: 2.9 };
    expect(holdBy(of(2.4, 0), strict, R.lowMm)).toMatchObject({ need: 'brim', fine: false });
    expect(holdBy(of(2.4, 6), strict, R.lowMm)).toMatchObject({ need: 'brim', fine: true });
    expect(holdBy(of(2.6, 6), { brimFrom: 2.5, footFrom: 2.4 }, R.lowMm)).toMatchObject({ need: 'foot', fine: false });
  });
  it('keeps the part nearest to its own limit, with or without a brim, and none that a foot holds', () => {
    expect(weakest()).toBeNull();
    // 2.4 of 2.5 is nearer than 2.6 of 2.9.
    expect(weakest(of(2.4, 0), of(2.6, 6))).toEqual({ lever: 2.4, heightMm: 20, brim: false, warned: false });
    expect(weakest(of(1, 0), of(2.6, 6), of(5, 6, { has: { brimMm: 6, foot: true } }))).toEqual({ lever: 2.6, heightMm: 20, brim: true, warned: false });
    expect(weakest(of(3, 0), of(1, 0))).toMatchObject({ lever: 3, warned: true });
    expect(weakest(of(4, 6, { heightMm: 6 }))).toEqual({ warned: false });
  });
});

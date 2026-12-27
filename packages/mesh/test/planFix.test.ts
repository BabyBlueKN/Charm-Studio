/** Corrections to a plan of parts, on a ball: a cap with a spot in it as hair with an eye, and the body under them. */
import { describe, expect, it } from 'vitest';
import { connect, neighboursOf, TriTree, type Vec3 } from '../src/index';
import { bitsOf, brushed, edgesOfArea, fromEdge, giveTo, insideLine, lookAt, ownersOf, patchAt, planBits, seen, settle, takeFrom } from '../src/planFix';
import { regionTree } from '../src/regions';
import { sphere } from './shapes';

const R = 20, ball = connect(sphere(R, 80)), n = ball.indices.length / 3, near = neighboursOf(ball.indices, ball.positions.length / 3), tree = new TriTree(ball.positions, ball.indices);
const middle = (t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + ball.positions[3 * ball.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
const where = (is: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: n }, (_, t) => (is(middle(t)) ? 1 : 0));
const count = (m: ArrayLike<number>): number => Array.from(m).filter((v) => v === 1).length;
const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => a.length === b.length && Array.from(a).every((v, i) => v === b[i]);
const about = (q: Vec3, r: number) => (c: Vec3): boolean => Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]) < r;
const FRONT: Vec3 = [0, -R * Math.cos(0.9), R * Math.sin(0.9)], eye = where(about(FRONT, 4)), cap = where((c) => c[2] > 8), foot = where((c) => c[2] < -12);
const SIZES = { leastMm2: 1, mostShare: 0.2, besideShare: 0.3 };

const LINE = { bandMm: 1, stepMm: 0.25 };
describe('whose skin it is', () => {
  it('goes to the first part it is in: the eye before the cap round it', () => {
    const owner = ownersOf([eye, cap, null], n);
    expect(count(eye)).toBeGreaterThan(20);
    for (let t = 0; t < n; t++) expect(owner[t]).toBe(eye[t] ? 0 : cap[t] ? 1 : -1);
  });
  it('changes only the area given, and never the lists handed in', () => {
    const area = where(about(FRONT, 6)), before = [eye.slice(), cap.slice()], out = giveTo(near, [eye, cap], area, 1), owner = ownersOf(out, n);
    for (let t = 0; t < n; t++) expect(owner[t]).toBe(cap[t] || area[t] ? 1 : -1);
    expect(same(eye, before[0]!) && same(cap, before[1]!)).toBe(true);
  });
  it('gives to the body, and to an eye without a hole in the skin under it', () => {
    const area = where(about([0, 0, R], 5)), body = ownersOf(giveTo(near, [eye, cap], area, -1), n), out = giveTo(near, [eye, cap], area, 0);
    for (let t = 0; t < n; t++) if (area[t]) { expect(body[t]).toBe(-1); expect(out[1]![t]).toBe(cap[t]); }
    expect(ownersOf(out, n).filter((v) => v === 0)).toHaveLength(count(Uint8Array.from(eye, (v, t) => v | area[t]!)));
  });
});

it('leaves the old part where the area reaches a third one', () => {
  // The eye goes down over the edge of the cap: what it takes of the cap is no longer cap.
  const area = where((c) => c[2] > 5 && c[2] < 16 && c[1] < 0 && Math.abs(c[0]) < 3), out = giveTo(near, [eye, cap], area, 0);
  for (let t = 0; t < n; t++) if (area[t] && !eye[t]) expect(out[1]![t]).toBe(0);
});

describe('taking skin off a part', () => {
  it('gives each bit to what it lies against', () => {
    // One bit on the lower edge of the cap, one all round the edge of the eye.
    const low = where((c) => c[2] > 8 && c[2] < 11 && c[0] > 15), out = takeFrom(ball, near, [eye, cap], low, 1), owner = ownersOf(out, n);
    expect(count(low)).toBeGreaterThan(5);
    for (let t = 0; t < n; t++) if (low[t]) expect(owner[t]).toBe(-1);
    const gone = ownersOf(takeFrom(ball, near, [eye, cap], eye, 0), n);
    for (let t = 0; t < n; t++) if (eye[t]) expect(gone[t]).toBe(1);
  });
  it('gives what lies in the middle of the part to the body', () => {
    const spot = where(about([0, 0, R], 3)), owner = ownersOf(takeFrom(ball, near, [eye, cap], spot, 1), n);
    for (let t = 0; t < n; t++) expect(owner[t]).toBe(spot[t] ? -1 : eye[t] ? 0 : cap[t] ? 1 : -1);
  });
  it('leaves what other parts have', () => {
    const out = takeFrom(ball, near, [eye, cap], new Uint8Array(n).fill(1), 0);
    expect(same(out[1]!, cap)).toBe(true);
  });
});

describe('the brush', () => {
  const from: Vec3 = [0, -100, 0];
  it('goes over the skin within its radius on this side only', () => {
    const on = brushed(ball, near, tree, from, [[0, 1, 0]], 5);
    for (let t = 0; t < n; t++) if (on[t]) expect(Math.hypot(middle(t)[0], middle(t)[1] + R, middle(t)[2])).toBeLessThan(5.6);
    expect(count(on)).toBeGreaterThan(0.85 * count(where(about([0, -R, 0], 5))));
  });
  it('draws a stroke without gaps, and nothing beside the model', () => {
    const ways = Array.from({ length: 21 }, (_, i) => [(i - 10) / 100, 1, 0] as Vec3), on = brushed(ball, near, tree, from, ways, 2);
    expect(bitsOf(near, on)).toHaveLength(1);
    expect(count(brushed(ball, near, tree, from, [[1, 0, 0]], 2))).toBe(0);
  });
  it('meets the near side first', () => {
    expect(middle(seen(tree, from, [0, 1, 0.01]))[1]).toBeLessThan(-19);
    expect(seen(tree, from, [0, -1, 0])).toBe(-1);
  });
});

describe('growing and shrinking', () => {
  const height = (z: number): number => R * Math.asin(z / R);
  it.each([[1, false], [3, false], [1, true], [3, true]])('moves the edge by %d mm (inside: %s)', (mm, inside) => {
    const d = fromEdge(ball, near, cap, 5, inside);
    // The edge of the cap runs along triangles, so it is as uneven as they are large.
    for (let t = 0; t < n; t++) {
      const over = (inside ? 1 : -1) * (height(middle(t)[2]) - height(8));
      if (over > mm + 0.9) expect(d[t]).toBeGreaterThan(mm);
      if (over > 0 && over < mm - 0.9) expect(d[t]).toBeLessThan(mm);
      if (!!cap[t] !== inside) expect(d[t]).toBe(Infinity);
    }
  });
});

describe('a line on the skin', () => {
  const ring = (z: number, turned = 1): Vec3[] => Array.from({ length: 60 }, (_, i) => { const a = (turned * i * Math.PI) / 30, r = Math.sqrt(R * R - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
  const upTo = (on: Uint8Array, z: number): void => { for (let t = 0; t < n; t++) if (Math.abs(middle(t)[2] - z) > 0.3) expect(on[t]).toBe(middle(t)[2] > z ? 1 : 0); };
  it.each([1, -1])('is where the edge of an area goes to, whichever way it was drawn (%d)', (turned) => {
    upTo(insideLine(ball, near, tree, ring(5, turned), cap, LINE)!, 5);
    upTo(insideLine(ball, near, tree, ring(11, turned), cap, LINE)!, 11);
  });
  it('leaves another edge of the area alone', () => {
    const holed = Uint8Array.from(cap, (v, t) => (v && !eye[t] ? 1 : 0)), on = insideLine(ball, near, tree, ring(5), holed, LINE)!;
    for (let t = 0; t < n; t++) if (eye[t]) expect(on[t]).toBe(0);
    upTo(Uint8Array.from(on, (v, t) => v | eye[t]!), 5);
  });
  it('has the smaller side as a part of its own, and nothing for a line of two points', () => {
    upTo(insideLine(ball, near, tree, ring(11), null, LINE)!, 11);
    expect(insideLine(ball, near, tree, ring(11).slice(0, 2), null, LINE)).toBeNull();
  });
  it('finds the edges of an area, the longest first', () => {
    const [outer, hole, more] = edgesOfArea(ball, near, Uint8Array.from(cap, (v, t) => (v && !eye[t] ? 1 : 0)));
    expect(Math.max(...outer!.map((q) => Math.abs(q[2] - 8)))).toBeLessThan(1);
    expect(hole!.every((q) => about(FRONT, 5)(q))).toBe(true);
    expect(more).toBeUndefined();
  });
});

describe('bits that seem to belong next door', () => {
  const paint = Uint8Array.from({ length: n }, (_, t) => (cap[t] ? 1 : foot[t] ? 2 : 0));
  it('says nothing about a clean plan', () => {
    expect(planBits(ball, near, [cap, foot], paint, SIZES)).toEqual([]);
  });
  it('names skin of the colour beside it, and gives the part it goes to', () => {
    // The part goes 1 mm over its colour on one side.
    const wide = where((c) => c[2] > 8 || (c[2] > 6 && c[0] > 12)), [bit, more] = planBits(ball, near, [wide, foot], paint, SIZES);
    expect(bit).toMatchObject({ from: 0, to: -1, why: 'colour' });
    expect(more).toBeUndefined();
    const area = new Uint8Array(n);
    for (const t of bit!.triangles) area[t] = 1;
    expect(same(giveTo(near, [wide, foot], area, -1)[0]!, cap)).toBe(true);
  });
  it('names a scrap that hangs on nothing', () => {
    const scrap = where(about([R, 0, 0], 3)), [bit] = planBits(ball, near, [Uint8Array.from(cap, (v, t) => v | scrap[t]!), foot], null, SIZES);
    expect(bit).toMatchObject({ from: 0, to: -1, why: 'loose' });
    expect(bit!.triangles).toHaveLength(count(scrap));
  });
  it('leaves a colour that is no part beside it, a mouth in a face', () => {
    expect(planBits(ball, near, [cap, foot], Uint8Array.from(paint, (v, t) => (eye[t] ? 3 : v)), SIZES)).toEqual([]);
  });
});

it('takes the skin of one colour round a click, not past the part', () => {
  const owner = ownersOf([eye, cap], n), at = owner.indexOf(1);
  expect(count(patchAt(near, owner, null, at))).toBe(count(cap) - count(eye));
  expect(count(patchAt(near, owner, Uint8Array.from({ length: n }, (_, t) => (middle(t)[0] > 0 ? 1 : 0)), at))).toBeLessThan(0.7 * count(cap));
});
it('looks at a part from the side it faces', () => {
  const { at, way, radiusMm } = lookAt(ball, eye)!;
  expect(Math.hypot(...at.map((v, k) => v - FRONT[k]!))).toBeLessThan(1);
  expect((way[0] * FRONT[0] + way[1] * FRONT[1] + way[2] * FRONT[2]) / R).toBeGreaterThan(0.99);
  expect(radiusMm).toBeLessThan(5);
  expect(lookAt(ball, new Uint8Array(n))).toBeNull();
});

describe('an edge that settles', () => {
  // A groove all round the ball at 30 degrees up, and paint above it; as a sleeve on an arm, or hair on a head.
  const grooved = connect((() => { const m = sphere(R, 120), p = m.positions; for (let i = 0; i < p.length; i += 3) { const up = Math.asin(Math.max(-1, Math.min(1, p[i + 2]! / R))), in0 = 1 - 0.03 * Math.exp(-(((up - 0.52) * R) ** 2) / 0.18); for (let k = 0; k < 3; k++) p[i + k]! *= in0; } return m; })());
  const count2 = grooved.indices.length / 3, tree2 = new TriTree(grooved.positions, grooved.indices), middle2 = (t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + grooved.positions[3 * grooved.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
  const up = (t: number): number => { const c = middle2(t); return Math.asin(c[2] / Math.hypot(...c)) * R; }, area2 = (is: (t: number) => boolean): Uint8Array => Uint8Array.from({ length: count2 }, (_, t) => (is(t) ? 1 : 0));
  const LINE = 0.52 * R, eyeAt: Vec3 = [0, -R * Math.cos(0.75), R * Math.sin(0.75)], isEye = (t: number): boolean => Math.hypot(...middle2(t).map((v, k) => v - eyeAt[k]!)) < 1.25;
  const paint = Uint8Array.from({ length: 3 * count2 }, (_, i) => { const t = Math.floor(i / 3); return (isEye(t) ? [20, 20, 20] : up(t) > LINE ? [120, 60, 30] : [240, 200, 170])[i % 3]!; });
  const regions = regionTree(grooved, paint), SETTLE = { slipMm: 2.25, widthShare: 0.25, keepShare: 0.5 };
  const mm2 = (is: (t: number) => boolean): number => { let s = 0; for (let t = 0; t < count2; t++) if (is(t)) s += regions.triangleMm2[t]!; return s; };
  it.each([0.7, 1.5])('goes to the groove from %d mm beside it, on both sides', (off) => {
    for (const side of [-1, 1]) {
      // Painted too far, or not far enough, over the front; the part had its right edge elsewhere.
      const front = (t: number): boolean => middle2(t)[1] < 0, was = area2((t) => up(t) > LINE + (front(t) ? side * off : 0)), stroke = area2((t) => front(t) && Math.abs(up(t) - LINE) < 3);
      const wrong = (on: Uint8Array): number => mm2((t) => (on[t] === 1) !== up(t) > LINE), out = settle(grooved, regions, [was], stroke, 0, SETTLE)[0]!;
      expect(wrong(out)).toBeLessThan(wrong(was) / 3);
      for (let t = 0; t < count2; t++) if (middle2(t)[1] > 4) expect(out[t]).toBe(was[t]);
    }
  });
  it('never takes an eye away that lies beside the stroke', () => {
    const spot = area2(isEye), hair = area2((t) => up(t) > LINE), stroke = area2((t) => Math.hypot(...middle2(t).map((v, k) => v - eyeAt[k]!)) < 3), size = mm2((t) => spot[t] === 1);
    for (const part of [0, 1]) { const owner = ownersOf(settle(grooved, regions, [spot, hair], stroke, part, SETTLE), count2); expect(mm2((t) => owner[t] === 0)).toBeGreaterThan(size / 2); }
  });
  it('leaves a locked part as it is', () => {
    const was = area2((t) => up(t) > LINE + 1.5), low = area2((t) => up(t) <= LINE + 1.5), stroke = area2((t) => Math.abs(up(t) - LINE) < 3), out = settle(grooved, regions, [was, low], stroke, 0, SETTLE, [1]);
    expect(ownersOf(out, count2).every((o, t) => (o === 1) === (low[t] === 1))).toBe(true);
  });
  it('takes a stroke of the brush on it', () => {
    expect(brushed(grooved, regions.neighbours, tree2, [0, -100, 0], [[0, 1, 0]], 2).includes(1)).toBe(true);
  });
});

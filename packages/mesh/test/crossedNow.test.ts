/** Which crossings a brush may leave: those that were there, between the same two pieces of skin, and none in exchange for one of them. */
import { expect, it } from 'vitest';
import { crossesNow } from '../src/crossedNow';
import { TriTree } from '../src/tree';
import type { Vec3 } from '../src/types';

/** A long flat triangle, and three small ones standing on it: one goes through it, one at its other end is above it, one beside the first. */
const flat = [-10, -3, 0, 10, -3, 0, 0, 6, 0], small = (x: number, z: number): number[] => [x, -1, z + 1, x + 1, -1, z + 1, x + 0.5, -1, z - 1];
const own = [...flat, ...small(-5, 0), ...small(5, 2)];
/** `lift`: how far each of the two small ones goes up. `fan`: triangles far off that all hang on one point and come before the others. */
function after(lift: [number, number], fan = 0): boolean {
  const n = fan ? fan + 2 : 0, rest = Float32Array.from([...Array.from({ length: n }, (_, i) => (i ? [50 + Math.cos(i / 9), Math.sin(i / 9), 0] : [50, 0, 0])).flat(), ...own]);
  const indices = Uint32Array.from([...Array.from({ length: fan }, (_, i) => [0, i + 1, i + 2]).flat(), ...Array.from({ length: 9 }, (_, i) => n + i)]), positions = rest.slice(), was = new Map<number, Vec3>(), moved = new Set<number>();
  const lists = Array.from({ length: rest.length / 3 }, (_, v) => [...indices.keys()].filter((c) => indices[c] === v)), start: number[] = [], end: number[] = [], at: number[] = [];
  for (const l of lists) { start.push(at.length); at.push(...l); end.push(at.length); }
  lift.forEach((by, i) => { if (by) { moved.add(fan + i + 1); for (let v = n + 3 * i + 3; v < n + 3 * i + 6; v++) { was.set(v, [rest[3 * v]!, rest[3 * v + 1]!, rest[3 * v + 2]!]); positions[3 * v + 2]! += by; } } });
  return crossesNow({ positions, indices, was, moved, tree: new TriTree(rest, indices), net: { start, end, at }, leastMm: 1e-5 });
}

it('one that was there may stay, change or go', () => {
  expect(after([0.3, 0])).toBe(false);
  expect(after([3, 0])).toBe(false);
  expect(after([0, 1])).toBe(false);
});
it('a new one is refused, also at a triangle that was crossed before and when the old one goes at the same time', () => {
  expect(after([0, -2])).toBe(true);
  expect(after([3, -2])).toBe(true);
});
it('says the same whatever other triangles the model has before those', () => {
  // The numbers of the triangles are others then, and nothing else.
  for (const fan of [1, 2, 3, 6]) {
    expect([[0.3, 0], [3, 0], [0, 1]].map((l) => after(l as [number, number], fan)), `${fan} before`).toEqual([false, false, false]);
    expect([[0, -2], [3, -2]].map((l) => after(l as [number, number], fan)), `${fan} before`).toEqual([true, true]);
  }
});

/** 1: the side p-q goes through the triangle; 0: not; NaN: too near to its rim to say. By shares of the triangle, so another way than `crossings` has. */
function pierces(p: Vec3, q: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const less = (u: Vec3, v: Vec3): Vec3 => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], cross = (u: Vec3, v: Vec3): Vec3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], dot = (u: Vec3, v: Vec3): number => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const d = less(q, p), e = less(b, a), f = less(c, a), h = cross(d, f), det = dot(e, h);
  if (Math.abs(det) < 1e-6) return NaN;
  const s = less(p, a), u = dot(s, h) / det, g = cross(s, e), v = dot(d, g) / det, t = dot(f, g) / det, least = Math.min(u, v, 1 - u - v, t, 1 - t);
  return Math.abs(least) < 0.02 ? NaN : least > 0 ? 1 : 0;
}
it('agrees with looking at every pair of triangles, on 2,000 small models brushed at random', () => {
  let seed = 11;
  const random = (): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; }, jig = (by: number): number => by * (2 * random() - 1);
  const count = { yes: 0, no: 0, unclear: 0 };
  for (let round = 0; round < 2000; round++) {
    // Two uneven sheets of 18 triangles over each other, some of which cross to begin with. Their triangles in any order.
    const p: number[] = [], faces: number[][] = [];
    for (const z of [0, 0.5]) { const n = p.length / 3; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) p.push(i + jig(0.2), j + jig(0.2), z + jig(0.3)); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const o = n + 4 * j + i; faces.push([o, o + 1, o + 5], [o, o + 5, o + 4]); } }
    for (let i = faces.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [faces[i], faces[k]] = [faces[k]!, faces[i]!]; }
    const indices = Uint32Array.from(faces.flat()), first = Float32Array.from(p), tree = new TriTree(first, indices), lists = Array.from({ length: 32 }, (_, v) => [...indices.keys()].filter((c) => indices[c] === v)), start: number[] = [], end: number[] = [], at: number[] = [];
    for (const l of lists) { start.push(at.length); at.push(...l); end.push(at.length); }
    // One stroke before, so that the tree is no longer right, and then the one that is looked at.
    const moved = new Set<number>(), positions = first.slice(), stroke = (): Map<number, Vec3> => {
      const was = new Map<number, Vec3>(), c = Math.floor(32 * random()), by = [jig(0.4), jig(0.4), jig(0.7)], [x, y, z] = [positions[3 * c]!, positions[3 * c + 1]!, positions[3 * c + 2]!];
      for (let v = 0; v < 32; v++) if (Math.hypot(positions[3 * v]! - x, positions[3 * v + 1]! - y, positions[3 * v + 2]! - z) < 1.1 && Math.floor(v / 16) === Math.floor(c / 16)) { was.set(v, [positions[3 * v]!, positions[3 * v + 1]!, positions[3 * v + 2]!]); for (let k = 0; k < 3; k++) positions[3 * v + k]! += by[k]!; for (const q of lists[v]!) moved.add(Math.floor(q / 3)); }
      return was;
    };
    stroke();
    const then = positions.slice(), was = stroke(), of = (q: Float32Array, v: number): Vec3 => [q[3 * v]!, q[3 * v + 1]!, q[3 * v + 2]!];
    let unclear = false;
    const pairs = (q: Float32Array): [number, number][] => {
      const out: [number, number][] = [];
      for (let a = 0; a < faces.length; a++) for (let b = a + 1; b < faces.length; b++) {
        let met = false;
        for (const [s, t] of [[a, b], [b, a]] as const) for (let k = 0; k < 3; k++) {
          const [u, v] = [faces[s]![k]!, faces[s]![(k + 1) % 3]!];
          if (faces[t]!.includes(u) || faces[t]!.includes(v)) continue;
          const [d, e, f] = faces[t]!.map((w) => of(q, w)) as [Vec3, Vec3, Vec3], got = pierces(of(q, u), of(q, v), d, e, f);
          if (Number.isNaN(got)) unclear = true; else if (got) met = true;
        }
        if (met) out.push([a, b]);
      }
      return out;
    }, before = pairs(then), now = pairs(positions), touch = (a: number, b: number): boolean => faces[a]!.some((v) => faces[b]!.includes(v)), own = (t: number): boolean => faces[t]!.some((v) => was.has(v)), mine = ([a, b]: [number, number]): boolean => own(a) || own(b);
    if (unclear) { count.unclear++; continue; }
    const new1 = now.filter(mine), old1 = before.filter(mine), expected = new1.length > old1.length || new1.some(([a, b]) => !old1.some(([c, d]) => (touch(a, c) && touch(b, d)) || (touch(a, d) && touch(b, c))));
    count[expected ? 'yes' : 'no']++;
    expect(crossesNow({ positions, indices, was, moved, tree, net: { start, end, at }, leastMm: 1e-5 }), `model ${round}`).toBe(expected);
  }
  // Enough of both, or it says nothing.
  expect(Math.min(count.yes, count.no)).toBeGreaterThan(50);
}, 60_000);

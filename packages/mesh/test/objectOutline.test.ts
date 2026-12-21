import { beforeAll, describe, expect, it } from 'vitest';
import { connect, cutObject, loadEngine, type Engine, type TriMesh } from '../src/index';
import { triangleArea } from '../src/topology';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

/** The ball, and the middle of the cap that is cut off it: not along the rows of its triangles, so the edge of the cap is a staircase. */
const R = 20, AXIS = [0.3, 0.2, 0.933].map((v) => v / Math.hypot(0.3, 0.2, 0.933)), E1 = [AXIS[1]!, -AXIS[0]!, 0];
const E2 = [AXIS[1]! * E1[2]! - AXIS[2]! * E1[1]!, AXIS[2]! * E1[0]! - AXIS[0]! * E1[2]!, AXIS[0]! * E1[1]! - AXIS[1]! * E1[0]!];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const middle = (m: TriMesh, t: number): number[] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0));
const pick = (m: TriMesh, yes: (c: number[]) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes(middle(m, t))));

interface Line { lengthMm: number; /** Of a circle around the middle of the cap that fits the line best. */ circleMm: number; /** How far from that circle, over the surface: at most, and root mean square. */ mostMm: number; rmsMm: number }
/** The line around the triangles for which `inside` holds, where it lies on the side of the cap. */
function lineAround(m: TriMesh, inside: (t: number) => boolean): Line {
  const { positions: p, indices: x } = m, key = (a: number, b: number): number => a * (p.length / 3) + b, other = new Set<number>(), edges: [number, number][] = [];
  for (let t = 0; t < x.length / 3; t++) if (!inside(t)) for (let k = 0; k < 3; k++) other.add(key(x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!));
  for (let t = 0; t < x.length / 3; t++) if (inside(t)) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!;
    if (other.has(key(b, a)) && p[3 * a]! * AXIS[0]! + p[3 * a + 1]! * AXIS[1]! + p[3 * a + 2]! * AXIS[2]! > 0) edges.push([a, b]);
  }
  // How far a point is from the middle of the cap, over the surface of the ball.
  const out = (v: number): number => { const q = [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]; return R * Math.acos(dot(q, AXIS) / Math.hypot(...q)); };
  const long = edges.map(([a, b]) => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!)), lengthMm = long.reduce((s, l) => s + l, 0);
  const mean = edges.reduce((s, [a, b], i) => s + (long[i]! * (out(a) + out(b))) / 2, 0) / lengthMm;
  let mostMm = 0, square = 0;
  edges.forEach(([a, b], i) => {
    mostMm = Math.max(mostMm, Math.abs(out(a) - mean), Math.abs(out(b) - mean));
    square += (long[i]! * ((out(a) - mean) ** 2 + (out(b) - mean) ** 2)) / 2;
  });
  return { lengthMm, circleMm: 2 * Math.PI * R * Math.sin(mean / R), mostMm, rmsMm: Math.sqrt(square / lengthMm) };
}
const areaWhere = (m: TriMesh, yes: (t: number) => boolean): number => { let sum = 0; for (let t = 0; t < m.indices.length / 3; t++) if (yes(t)) sum += triangleArea(m.positions, m.indices, t); return sum; };

describe('the edge of an object that is cut off', () => {
  // Triangles of 0.7 mm. A second, small patch: with it the edge of the cap used to stay a staircase of triangles.
  const ball = (): TriMesh => connect(sphere(R, 90));
  const cap = (teeth: (c: number[]) => number) => (c: number[]): boolean => dot(c, AXIS) > 12 + teeth(c) || dot(c, AXIS) < -19.9;
  const cases: [string, (c: number[]) => number][] = [
    ['along the triangles as they come', () => 0],
    ['with teeth of one triangle', (c) => 0.25 * Math.sign(Math.sin(100 * Math.atan2(dot(c, E2), dot(c, E1))))],
  ];
  for (const [name, teeth] of cases) it(`is a smooth line where it was chosen ${name}`, () => {
    const m = ball(), chosen = pick(m, cap(teeth)), top = (t: number): boolean => dot(middle(m, t), AXIS) > 0;
    const r = cutObject(engine, m, chosen);
    expect(r.gates.failed).toEqual([]);
    expect(r.gates.passed).toBe(true);
    expect(r.parts.map((p) => p.chosen)).toEqual([true, true, false]);
    const before = lineAround(m, (t) => chosen[t] === 1), piece = r.parts[0]!.mesh, after = lineAround(piece, (t) => piece.source[t]! >= 0);
    const rest = r.parts[2]!.mesh, seat = lineAround(rest, (t) => rest.source[t]! >= 0);
    // As it was chosen the line is a staircase: far longer than the circle it follows.
    expect(before.lengthMm).toBeGreaterThan(1.3 * before.circleMm);
    expect(before.rmsMm).toBeGreaterThan(0.15);
    // Cut, it is as long as that circle, and stays close to it.
    expect(after.lengthMm).toBeLessThan(1.01 * after.circleMm);
    expect(after.rmsMm).toBeLessThan(0.08);
    expect(after.rmsMm).toBeLessThan(0.4 * before.rmsMm);
    expect(after.mostMm).toBeLessThan(0.25);
    // The rim of the seat on the rest is the same line.
    expect(seat.lengthMm).toBeCloseTo(after.lengthMm, 3);
    expect(seat.mostMm).toBeLessThan(0.25);
    // What was chosen is what came off: the same area, and the circle is where it was.
    const wanted = areaWhere(m, (t) => chosen[t] === 1 && top(t)), got = areaWhere(piece, (t) => piece.source[t]! >= 0);
    expect(Math.abs(got / wanted - 1)).toBeLessThan(0.02);
    expect(Math.abs(after.circleMm / before.circleMm - 1)).toBeLessThan(0.01);
    // Every triangle of its skin still knows the triangle of the model it lies on, so the colours follow.
    expect(areaWhere(piece, (t) => piece.source[t]! >= 0 && chosen[piece.source[t]!] === 1) / got).toBeGreaterThan(0.97);
  });

  it('keeps nearly all of a small long patch, whose corners smoothing would round off', () => {
    // A rectangle 3 by 7 mm on triangles of about 1 mm: smoothed alone, it lost about an eighth.
    const e = Math.hypot(...E1), m = connect(sphere(R, 64)), chosen = pick(m, (c) => dot(c, AXIS) > 19 && Math.abs(dot(c, E1)) < 1.5 * e && Math.abs(dot(c, E2)) < 3.5 * e), r = cutObject(engine, m, chosen), piece = r.parts[0]!.mesh;
    expect(r.gates.failed).toEqual([]);
    const wanted = areaWhere(m, (t) => chosen[t] === 1), got = areaWhere(piece, (t) => piece.source[t]! >= 0);
    expect(got / wanted).toBeGreaterThan(0.9);
  });
  it('keeps a small round patch, and its size', () => {
    const m = ball(), chosen = pick(m, (c) => dot(c, AXIS) > 19.8), r = cutObject(engine, m, chosen), piece = r.parts[0]!.mesh;
    expect(r.gates.failed).toEqual([]);
    expect(r.parts.map((p) => p.chosen)).toEqual([true, false]);
    const wanted = areaWhere(m, (t) => chosen[t] === 1), got = areaWhere(piece, (t) => piece.source[t]! >= 0), after = lineAround(piece, (t) => piece.source[t]! >= 0);
    expect(Math.abs(got / wanted - 1)).toBeLessThan(0.1);
    expect(after.lengthMm).toBeLessThan(1.02 * after.circleMm);
  });
});

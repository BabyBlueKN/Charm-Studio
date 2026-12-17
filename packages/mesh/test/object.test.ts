import { beforeAll, describe, expect, it } from 'vitest';
import { connect, cutObject, loadEngine, type Engine, type TriMesh } from '../src/index';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const join = (...l: TriMesh[]): TriMesh => {
  const positions: number[] = [], indices: number[] = [];
  for (const m of l) {
    const at = positions.length / 3;
    positions.push(...m.positions);
    indices.push(...Array.from(m.indices, (i) => i + at));
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
};
const moved = (m: TriMesh, by: [number, number, number]): TriMesh => ({ positions: m.positions.map((v, i) => v + by[i % 3]!), indices: m.indices });
const turned = (m: TriMesh): TriMesh => ({ positions: m.positions, indices: m.indices.map((_, i) => m.indices[i - (i % 3) + [0, 2, 1][i % 3]!]!) });
/** A ball of radius 12 on one of 50, as one closed surface. */
function ballOnBall(): TriMesh {
  const m = sphere(1, 70), p = m.positions;
  for (let i = 0; i < p.length; i += 3) {
    const to = p[i + 2]!, inside = 55 * 55 * (to * to - 1) + 144, far = inside > 0 && to > 0 ? Math.max(50, 55 * to + Math.sqrt(inside)) : 50;
    for (let k = 0; k < 3; k++) p[i + k]! *= far;
  }
  return connect(m);
}
const pick = (m: TriMesh, yes: (c: [number, number, number]) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) =>
  Number(yes([0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as [number, number, number])));
const sum = (r: { parts: { volumeMm3: number }[] }): number => r.parts.reduce((s, p) => s + p.volumeMm3, 0);

describe('cutObject', () => {
  it('takes a ball off a ball, and the cut reaches the skin only at the edge between them', () => {
    const m = ballOnBall(), chosen = pick(m, (c) => Math.hypot(...c) > 50.05), r = cutObject(engine, m, chosen);
    expect(r.gates.failed).toEqual([]);
    expect(r.parts.map((p) => p.chosen)).toEqual([true, false]);
    // Between a cut straight across where they meet and the whole small ball.
    expect(r.parts[0]!.volumeMm3).toBeGreaterThan(4000);
    expect(r.parts[0]!.volumeMm3).toBeLessThan(7240);
    // The skin of the part is what was chosen, but for the triangles at the edge.
    const own = r.parts[0]!.mesh.source.filter((s) => s >= 0), strange = own.filter((s) => !chosen[s]).length;
    expect(strange / own.length).toBeLessThan(0.15);
  });
  it('takes out something painted on, and several places at once', () => {
    const m = connect(sphere(50, 80)), r = cutObject(engine, m, pick(m, (c) => Math.abs(c[2]) > 42));
    expect(r.gates.failed).toEqual([]);
    expect(r.parts.map((p) => p.chosen)).toEqual([true, true, false]);
    expect(Math.abs(r.parts[0]!.volumeMm3 / r.parts[1]!.volumeMm3 - 1)).toBeLessThan(0.05);
  });
  it('gives the same parts every time', () => {
    const m = ballOnBall(), chosen = pick(m, (c) => Math.hypot(...c) > 50.05), [a, b] = [cutObject(engine, m, chosen), cutObject(engine, m, chosen)];
    expect(a.parts.map((p) => [...p.mesh.positions])).toEqual(b.parts.map((p) => [...p.mesh.positions]));
  });
  it('keeps a hollow space in the part around it, and loose bodies whole', () => {
    const m = connect(join(sphere(50, 60), turned(sphere(15, 24)), moved(sphere(8, 24), [80, 0, 0]))), r = cutObject(engine, m, pick(m, (c) => c[2] > 42 && c[0] < 60));
    expect(r.gates.failed).toEqual([]);
    expect(r.parts).toHaveLength(2);
    const before = cutObject(engine, m, pick(m, (c) => c[0] > 60));
    expect(before.parts[0]!.volumeMm3).toBeGreaterThan(2000);
    expect(before.parts[0]!.volumeMm3).toBeLessThan(2145);
    expect(sum(r)).toBeCloseTo(sum(before), 0);
  });
  it('says so when nothing or everything is chosen', () => {
    const m = connect(sphere(50, 20));
    expect(() => cutObject(engine, m, new Uint8Array(m.indices.length / 3))).toThrow('Choose something');
    expect(() => cutObject(engine, m, new Uint8Array(m.indices.length / 3).fill(1))).toThrow('Everything is chosen');
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { choiceShape, chosenSkin, connect, cutObject, inRegion, loadEngine, madeLike, packChoice, rayHit, regionTree, unpackChoice, wayOut, type Engine, type TriMesh } from '../src/index';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const midZ = (m: TriMesh, t: number): number => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + 2]! / 3, 0);
const above = (m: TriMesh, z: number): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(midZ(m, t) > z));

it('finds the triangle a ray meets first, from outside only', () => {
  const m = connect(sphere(50, 40)), t = rayHit(m, [3, 2, 200], [0, 0, -1]);
  expect(midZ(m, t)).toBeGreaterThan(48);
  expect(rayHit(m, [3, 2, 0], [0, 0, 1])).toBe(-1);
  expect(rayHit(m, [80, 0, 200], [0, 0, -1])).toBe(-1);
});

it('shows a choice with a closed line around it', () => {
  const m = connect(sphere(50, 40)), tree = regionTree(m), on = above(m, 30), shape = choiceShape(m, tree.neighbours, on);
  expect(shape.indices).toHaveLength(3 * on.reduce((s, v) => s + v, 0));
  const ends = new Map<string, number>();
  for (let i = 0; i < shape.edge.length; i += 3) ends.set([...shape.edge.subarray(i, i + 3)].join(), (ends.get([...shape.edge.subarray(i, i + 3)].join()) ?? 0) + 1);
  expect(ends.size).toBeGreaterThan(10);
  expect([...ends.values()].every((n) => n === 2)).toBe(true);
});

describe('a kept choice', () => {
  it('comes back as it was, at the first and the last triangle too', () => {
    const m = connect(sphere(50, 40)), n = m.indices.length / 3;
    for (const on of [above(m, 30), above(m, 30).map((v) => 1 - v), new Uint8Array(n).fill(1), new Uint8Array(n), Uint8Array.from({ length: n }, (_, t) => t % 2)]) expect(unpackChoice(m, packChoice(m, on))).toEqual(on);
    expect(() => unpackChoice(m, '!!')).toThrow('cannot be read');
  });
  it('keeps the triangles that were repainted or simplified, and reads a text kept without them as before', () => {
    const m = connect(sphere(50, 40)), on = above(m, 30), plain = packChoice(m, on);
    // All of the cap was made: nothing in the file tells where it is.
    const made = { ...m, source: Int32Array.from(m.source, (s, t) => (on[t] ? madeLike(s) : s)) }, text = packChoice(made, on);
    expect(plain).not.toContain('~');
    expect(text).toContain('~');
    expect(unpackChoice(made, text)).toEqual(on);
    expect(unpackChoice(made, text.split('~')[0]!)).toEqual(new Uint8Array(on.length));
    expect(unpackChoice(m, plain)).toEqual(on);
    expect(packChoice(made, new Uint8Array(on.length))).toBe('');
  });

  it('is measured with the faces that a repair made, and without those of a cut', () => {
    const ball = connect(sphere(10, 16)), on = above(ball, 0), { chosen, all } = chosenSkin(ball, on);
    expect(chosen / all).toBeCloseTo(0.5, 1);
    const mended = { ...ball, source: ball.source.map((s, t) => (on[t] ? madeLike(s) : s)) };
    expect(chosenSkin(mended, on)).toEqual({ chosen, all });
    expect(chosenSkin({ ...ball, source: ball.source.map((s, t) => (on[t] ? s : -1)) }, on)).toEqual({ chosen, all: chosen });
  });
  it('means the same on a part that was cut before, and takes a cut face along', () => {
    const m = connect(sphere(50, 60)), cap = cutObject(engine, m, above(m, 30)), part = cap.parts[0]!.mesh;
    // All of the skin is chosen, so the cut face goes with it.
    expect(unpackChoice(part, packChoice(part, Uint8Array.from(part.source, (s) => Number(s >= 0)))).every((v) => v === 1)).toBe(true);
    const text = packChoice(part, above(part, 42)), on = unpackChoice(part, text);
    expect(packChoice(part, on)).toBe(text);
    const [a, b] = [cutObject(engine, part, on), cutObject(engine, part, unpackChoice(part, text))];
    expect(a.gates.failed).toEqual([]);
    expect(a.parts.map((p) => p.volumeMm3)).toEqual(b.parts.map((p) => p.volumeMm3));
  });
});

it('knows which way an object comes out, and that a whole ball has no such way', () => {
  const m = connect(sphere(50, 60)), cap = cutObject(engine, m, above(m, 30)).parts[0]!.mesh;
  expect(wayOut(cap)![2]).toBeGreaterThan(0.99);
  expect(wayOut(m)).toBeNull();
  expect(inRegion(regionTree(m), 0).length).toBe(m.source.length);
});

it('tells what it is doing', () => {
  const m = connect(sphere(50, 40)), stages: string[] = [];
  cutObject(engine, m, above(m, 30), (stage, attempt) => stages.push(`${stage} ${attempt}`));
  expect(stages).toEqual(['shaping 1', 'cutting 1', 'checking 1']);
});

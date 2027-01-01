/** The scoring of a split, on a small figure taken apart by hand: a block with a knob on top and one in front. */
import { beforeAll, expect, it } from 'vitest';
import { loadEngine, type Engine } from '../src/index';
import type { TriMesh, Vec3 } from '../src/types';
import { ball, block, meshOfBits, rod, type Made } from './solids';
import { flatSide, kindOfCut, openEdges, scoreSplit, type GotPart } from './splitScore';

let engine: Engine, made: Made;
const none = { positions: new Float32Array(0), indices: new Uint32Array(0) };
beforeAll(async () => {
  engine = await loadEngine();
  made = meshOfBits(engine, [{ name: 'body', rgb: [90, 90, 200], solid: block([0, 0, 10], [15, 10, 10]) }, { name: 'post', rgb: [200, 40, 40], solid: rod([0, 0, 15], [0, 0, 34], 5) }, { name: 'nose', rgb: [240, 200, 40], solid: ball([0, -10, 10], [4, 3, 4]) }], { edgeMm: 1, raggedMm: 0 });
});
/** The skin of some of the things as a part, not closed. */
const skinOf = (name: string, ...of: string[]): GotPart => ({ name, skin: { positions: made.mesh.positions, indices: made.mesh.indices.filter((_, i) => of.includes(made.names[made.truth[Math.floor(i / 3)]!]!)) }, cut: none, supportMm3: 0 });
const parts = [{ name: 'Post', of: ['post'], seam: 'at its foot', flat: true as const }, { name: 'Nose', of: ['nose'], seam: 'round it' }];

it('counts what is right, missing and too many', () => {
  const all = scoreSplit({ parts }, made, [skinOf('Part 1', 'body'), skinOf('Red', 'post'), skinOf('Yellow', 'nose')]);
  expect([all.right, all.wanted, all.parts.map((p) => [p.want, p.got]), all.body!.got]).toEqual([2, 2, [['Post', 'Red'], ['Nose', 'Yellow']], 'Part 1']);
  expect(all.parts.every((p) => p.alike > 0.98 && p.seamMm! < 0.01)).toBe(true);
  expect(all.lost).toBeLessThan(0.01);
  const fewer = scoreSplit({ parts }, made, [skinOf('Part 1', 'body', 'nose'), skinOf('Red', 'post')]);
  expect([fewer.right, fewer.parts.map((p) => [p.want, p.got])]).toEqual([1, [['Post', 'Red'], ['Nose', null]]]);
  const more = scoreSplit({ parts: parts.slice(0, 1) }, made, [skinOf('Part 1', 'body'), skinOf('Red', 'post'), skinOf('Yellow', 'nose')]);
  expect(more.parts.map((p) => [p.want, p.got])).toEqual([['Post', 'Red'], [null, 'Yellow']]);
  const may = scoreSplit({ parts: parts.slice(0, 1), either: parts.slice(1) }, made, [skinOf('Part 1', 'body'), skinOf('Red', 'post'), skinOf('Yellow', 'nose')]);
  expect([may.parts.length, may.also.map((p) => p.got)]).toEqual([1, ['Yellow']]);
});

it('measures how far a seam lies off', () => {
  // The post with what is above 23 only: its seam lies 3 mm higher than where it stands on the block.
  const { positions: p, indices: x } = made.mesh, high = (t: number): boolean => [0, 1, 2].every((k) => p[3 * x[3 * t + k]! + 2]! > 23), half = (up: boolean): GotPart => ({ name: up ? 'top' : 'rest', skin: { positions: p, indices: x.filter((_, i) => high(Math.floor(i / 3)) === up) }, cut: none, supportMm3: 0 });
  const r = scoreSplit({ parts: parts.slice(0, 1) }, made, [half(false), half(true)]);
  // So much of it is gone that it is not the post any more.
  expect([r.right, r.parts.map((q) => q.want)]).toEqual([0, ['Post', null]]);
  const near = scoreSplit({ parts: [{ name: 'Top', of: ['post'], seam: '' }] }, { ...made, truth: made.truth.map((t, i) => (t === 1 && p[3 * x[3 * i]! + 2]! < 25 ? 0 : t)) }, [half(false), half(true)]);
  expect(near.right).toBe(1);
  expect(near.parts[0]!.seamMm).toBeGreaterThan(0.8);
  expect(near.parts[0]!.seamMm).toBeLessThan(3.2);
});

it('tells a tapered cut from a flat one, one straight down and one without a floor', () => {
  /** The underside of a plug: walls from a rim of 10 mm down to a floor as wide as `low`; the whole of it as a closed part. */
  const plug = (low: number, high = 4): TriMesh => { const g = engine.Manifold.cylinder(high, low, 10, 48).getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
  const under = (m: TriMesh, keep: (z: Vec3) => boolean): TriMesh => ({ ...m, indices: m.indices.filter((_, i) => keep([0, 1, 2].map((k) => m.positions[3 * m.indices[i - (i % 3) + k]! + 2]!) as Vec3)) });
  const notTop = (z: Vec3): boolean => z.some((v) => v < 3.9), top = (z: Vec3): boolean => !notTop(z);
  expect(kindOfCut(under(plug(8), notTop))).toBe('taper');
  expect(kindOfCut(under(plug(10), notTop))).toBe('straight');
  expect(kindOfCut(under(plug(8), (z) => z.every((v) => v < 0.1)))).toBe('flat');
  const g = engine.Manifold.sphere(10, 64).getMesh(), bowl: TriMesh = { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) };
  expect(kindOfCut(under(bowl, (z) => z.every((v) => v < 0.1)))).toBe('follows');
  expect(kindOfCut(none)).toBeNull();
  const part = { skin: under(plug(8), top), cut: under(plug(8), notTop) };
  expect(openEdges(part)).toBe(0);
  expect(openEdges({ ...part, cut: none })).toBe(48);
  expect(flatSide(part).mm2).toBeGreaterThan(190);
  expect(flatSide({ skin: bowl, cut: none }).mm2).toBeLessThan(5);
});

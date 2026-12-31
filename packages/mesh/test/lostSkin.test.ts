import { beforeAll, expect, it } from 'vitest';
import { loadEngine, type Engine } from '../src/engine';
import { lostSkin, lostSkinMost, wentWhole, wrongSkin, type TriMesh } from '../src/index';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const cube = (): TriMesh & { source: Int32Array } => { const solid = engine.Manifold.cube([10, 10, 10]), q = solid.getMesh(); solid.delete(); return { positions: Float32Array.from(q.vertProperties), indices: Uint32Array.from(q.triVerts), source: Int32Array.from({ length: q.triVerts.length / 3 }, (_, t) => t) }; };
const only = (m: ReturnType<typeof cube>, keep: (t: number) => boolean) => { const at = [...m.source.keys()].filter(keep); return { mesh: { positions: m.positions, indices: Uint32Array.from(at.flatMap((t) => [...m.indices.subarray(3 * t, 3 * t + 3)])), source: Int32Array.from(at, (t) => m.source[t]!) } }; };

it('counts what is on none of the parts', () => {
  const m = cube();
  expect(lostSkin(m, [only(m, (t) => t < 6), only(m, (t) => t >= 6)])).toBe(0);
  // Two of twelve halves of a side of 100 mm2 are nowhere.
  expect(lostSkin(m, [only(m, (t) => t < 5), only(m, (t) => t > 6)])).toBeCloseTo(100, 4);
});
it('leaves out what nobody sees', () => {
  const m = cube();
  expect(lostSkin(m, [only(m, (t) => t > 1)], Uint8Array.from(m.source, (t) => Number(t !== 0)))).toBeCloseTo(50, 4);
});
it('counts what is missing of a triangle that an earlier line divided, also where a hidden piece of it is still there', () => {
  const m = cube();
  // The first two, 50 mm2 each, are pieces of the same one.
  m.source[1] = 0;
  const hidden = Uint8Array.from(m.source, (_, t) => Number(t !== 1));
  const without = { mesh: { positions: m.positions, indices: m.indices.slice(3), source: m.source.slice(1) } };
  expect(lostSkin(m, [without], hidden)).toBeCloseTo(50, 4);
  expect(lostSkin(m, [without])).toBeCloseTo(50, 4);
  expect(lostSkin(m, [{ mesh: m }], hidden)).toBe(0);
});

it('allows more lost skin on a larger model, by the square of its size', () => {
  const m = cube(), twice = Float32Array.from(m.positions, (v) => 2 * v);
  expect(lostSkinMost(m.positions, 40, 10)).toBeCloseTo(40, 6);
  expect(lostSkinMost(twice, 40, 10)).toBeCloseTo(160, 6);
  expect(lostSkinMost(Float32Array.from(m.positions, (v, i) => (i % 3 === 2 ? 3 * v : v)), 40, 10)).toBeCloseTo(360, 6);
});

it('counts skin on the wrong side: what was chosen and lies on the rest, what was not and lies on the part, and what is on neither', () => {
  const m = cube(), on = Uint8Array.from(m.source, (_, t) => Number(t < 6)), part = (chosen: boolean, keep: (t: number) => boolean) => ({ chosen, ...only(m, keep) });
  // Each side of the cube is 100 mm2, two triangles of 50.
  expect(wrongSkin(m, on, [part(true, (t) => t < 6), part(false, (t) => t >= 6)])).toBe(0);
  expect(wrongSkin(m, on, [part(true, (t) => t < 5), part(false, (t) => t >= 5)])).toBeCloseTo(50, 6);
  expect(wrongSkin(m, on, [part(true, (t) => t < 7), part(false, (t) => t >= 7)])).toBeCloseTo(50, 6);
  expect(wrongSkin(m, on, [part(true, (t) => t < 5), part(false, (t) => t >= 7)])).toBeCloseTo(100, 6);
  // Skin that is there twice makes up for none that is missing.
  expect(wrongSkin(m, on, [part(true, (t) => t < 6), part(true, (t) => t < 2), part(false, (t) => t >= 6)])).toBe(0);
  // Skin that nobody sees is on the wrong side for nobody: two triangles of each side wrong, one of each seen.
  const seen = Uint8Array.from(m.source, (_, t) => Number(t !== 4 && t !== 7));
  expect(wrongSkin(m, on, [part(true, (t) => t < 4), part(false, (t) => t >= 8)], seen)).toBeCloseTo(100, 6);
  expect(wrongSkin(m, on, [part(true, (t) => t < 4), part(false, (t) => t >= 8)])).toBeCloseTo(200, 6);
});

it('counts skin that shows and lies on the other part, also where a hidden piece of the same triangle of the file stayed', () => {
  const m = cube(), on = Uint8Array.from(m.source, (_, t) => Number(t < 6)), part = (chosen: boolean, keep: (t: number) => boolean) => ({ chosen, ...only(m, keep) });
  // The first two, 50 mm2 each, are pieces of the same one, both chosen; the second is seen by nobody.
  m.source[1] = 0;
  const seen = Uint8Array.from(m.source, (_, t) => Number(t !== 1));
  // The piece that shows went to the rest, the hidden one stayed: all of what shows is on the wrong side, and the hidden piece makes up for none of it.
  expect(wrongSkin(m, on, [part(true, (t) => t >= 1 && t < 6), part(false, (t) => t === 0 || t >= 6)], seen)).toBeCloseTo(50, 6);
  // Both where they belong, or both seen by nobody: nothing.
  expect(wrongSkin(m, on, [part(true, (t) => t < 6), part(false, (t) => t >= 6)], seen)).toBe(0);
  expect(wrongSkin(m, on, [part(true, (t) => t >= 2 && t < 6), part(false, (t) => t < 2 || t >= 6)], Uint8Array.from(m.source, (_, t) => Number(t > 1)))).toBe(0);
  // One divided by the line itself, a piece on each side: each side counts its own piece.
  const cut = Uint8Array.from(m.source, (_, t) => Number(t >= 1 && t < 6));
  expect(wrongSkin(m, cut, [part(true, (t) => t >= 1 && t < 6), part(false, (t) => t === 0 || t >= 6)])).toBe(0);
  expect(wrongSkin(m, cut, [part(true, (t) => t < 6), part(false, (t) => t >= 6)])).toBeCloseTo(50, 6);
});

it('leaves out skin that went with the part as asked, when it is told which', () => {
  const m = cube(), on = Uint8Array.from(m.source, (_, t) => Number(t < 6)), part = (chosen: boolean, keep: (t: number) => boolean) => ({ chosen, ...only(m, keep) });
  // Two triangles of the rest lie on the part, 100 mm2: a loose piece that the cut sent along.
  const parts = [part(true, (t) => t < 8), part(false, (t) => t >= 8)];
  expect(wrongSkin(m, on, parts)).toBeCloseTo(100, 6);
  expect(wrongSkin(m, on, parts, null, [6])).toBeCloseTo(50, 6);
  expect(wrongSkin(m, on, parts, null, [6, 7])).toBe(0);
});

it('finds an island of the rest that went with the part whole, as a bow on hair, and not a strip torn off the rest', () => {
  const m = cube(), all = [...m.source.keys()];
  // Which side of the cube a triangle is of: the one all three of its points lie in.
  const sideOf = (t: number): number => { for (let k = 0; k < 3; k++) { const v = [0, 1, 2].map((c) => m.positions[3 * m.indices[3 * t + c]! + k]!); if (v[0] === v[1] && v[1] === v[2]) return 2 * k + Number(v[0]! > 5); } return -1; };
  // One side is not chosen and all round it is: an island of 100 mm2. The one part has all of the cube.
  const top = all.filter((t) => sideOf(t) === 5), on = Uint8Array.from(all, (t) => Number(!top.includes(t))), whole = [{ chosen: true, ...only(m, () => true) }];
  expect(top).toHaveLength(2);
  expect(wentWhole(m, on, whole, 0.9).sort((a, b) => a - b)).toEqual(top);
  expect(wrongSkin(m, on, whole)).toBeCloseTo(100, 6);
  expect(wrongSkin(m, on, whole, null, wentWhole(m, on, whole, 0.9))).toBe(0);
  // Half of it on the part is torn off it, and counts.
  const half = [{ chosen: true, ...only(m, (t) => t !== top[0]) }, { chosen: false, ...only(m, (t) => t === top[0]) }];
  expect(wentWhole(m, on, half, 0.9)).toEqual([]);
  expect(wentWhole(m, on, half, 0.4).sort((a, b) => a - b)).toEqual(top);
  // Two sides that lie opposite are an island each: one went whole, the other stayed.
  const two = all.filter((t) => sideOf(t) === 4 || sideOf(t) === 5), ends = Uint8Array.from(all, (t) => Number(!two.includes(t)));
  expect(wentWhole(m, ends, [{ chosen: true, ...only(m, (t) => sideOf(t) !== 4) }, { chosen: false, ...only(m, (t) => sideOf(t) === 4) }], 0.9).sort((a, b) => a - b)).toEqual(top);
  // A mesh in which every triangle has points of its own: islands go by where the points are.
  const apart = { positions: Float32Array.from(all.flatMap((t) => [0, 1, 2].flatMap((c) => [...m.positions.subarray(3 * m.indices[3 * t + c]!, 3 * m.indices[3 * t + c]! + 3)]))), indices: Uint32Array.from({ length: 3 * all.length }, (_, i) => i), source: m.source };
  expect(wentWhole(apart, on, whole, 0.9).sort((a, b) => a - b)).toEqual(top);
  // A triangle of the large rest on the part is no island that went along: the rest is where it was.
  const one = Uint8Array.from(all, (t) => Number(top.includes(t)));
  expect(wentWhole(m, one, [{ chosen: true, ...only(m, (t) => top.includes(t) || t === all.find((o) => !top.includes(o))) }, { chosen: false, ...only(m, (t) => !top.includes(t)) }], 0.9)).toEqual([]);
});

it('tells a piece of a divided triangle that went over from another that came back, where it is told by where the skin lies', () => {
  const m = cube(), part = (chosen: boolean, keep: (t: number) => boolean) => ({ chosen, ...only(m, keep) });
  // The two triangles of one side are pieces of the same one of the file, a piece on each side of the line, 50 mm2 each.
  const all = [...m.source.keys()], facing = (t: number): number => { for (let k = 0; k < 3; k++) { const v = [0, 1, 2].map((c) => m.positions[3 * m.indices[3 * t + c]! + k]!); if (v[0] === v[1] && v[1] === v[2]) return 2 * k + Number(v[0]! > 5); } return -1; };
  const [a, b] = all.filter((t) => facing(t) === 5) as [number, number];
  m.source[b] = a;
  const on = Uint8Array.from(all, (t) => Number(t === a));
  const right = [part(true, (t) => t === a), part(false, (t) => t !== a)], crossed = [part(true, (t) => t === b), part(false, (t) => t !== b)];
  expect(wrongSkin(m, on, right, null, undefined, true)).toBeCloseTo(0, 6);
  // Each lies on the other's part: 100 mm2 wrong in sight. Added up by the triangle of the file, nothing is.
  expect(wrongSkin(m, on, crossed)).toBeCloseTo(0, 6);
  expect(wrongSkin(m, on, crossed, null, undefined, true)).toBeCloseTo(100, 4);
  // Only what is seen counts, each piece by itself, and what went along as asked is left out.
  expect(wrongSkin(m, on, crossed, Uint8Array.from(all, (t) => Number(t !== b)), undefined, true)).toBeCloseTo(50, 4);
  expect(wrongSkin(m, on, crossed, null, [a], true)).toBe(0);
  // A part whose skin is divided otherwise covers just what it covers: the middle of the side is on the chosen part, half of it from each piece.
  const top = m.positions[3 * m.indices[3 * a]! + 2]!, mid = { positions: Float32Array.of(2, 2, top, 8, 2, top, 8, 8, top, 2, 8, top), indices: Uint32Array.of(0, 1, 2, 0, 2, 3), source: Int32Array.of(a, a) };
  expect(wrongSkin(m, on, [{ chosen: true, mesh: mid }, part(false, (t) => t !== a && t !== b)], null, undefined, true)).toBeCloseTo(32 + 50, 3);
});

it('counts a triangle that no line divided the same either way', () => {
  const m = cube(), on = Uint8Array.from(m.source, (_, t) => Number(t < 6)), parts = [{ chosen: true, ...only(m, (t) => t < 5) }, { chosen: false, ...only(m, (t) => t >= 7) }];
  expect(wrongSkin(m, on, parts, null, undefined, true)).toBe(wrongSkin(m, on, parts));
});

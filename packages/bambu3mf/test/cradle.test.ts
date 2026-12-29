import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { describe, expect, it } from 'vitest';
import { cradleDefaults as R, holdDefaults as H } from '@charm-studio/defaults';
import { buildFigureProject, cradleFor, hangingHidden, liesFlat, holdOf, TOUCHES } from '../src';

type M = { positions: number[]; indices: number[]; filament: number; hidden: number[] };
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
/** Boxes; `hide`: which of their sides are hidden (0 below, 1 above, 2 front, 3 right, 4 back, 5 left). */
const boxes = (...all: { from: number[]; to: number[]; hide: number[] }[]): M => ({
  filament: 1,
  positions: all.flatMap(({ from: [x, y, z], to: [u, v, w] }) => [x, y, z, u, y, z, u, v, z, x, v, z, x, y, w, u, y, w, u, v, w, x, v, w] as number[]),
  indices: all.flatMap((_, b) => quads.flatMap(([a, c, d, e]) => [a!, c!, d!, a!, d!, e!].map((i) => i + 8 * b))),
  hidden: all.flatMap(({ hide }) => quads.flatMap((_, k) => [Number(hide.includes(k)), Number(hide.includes(k))])),
});
/** What goes round each edge one way goes round it the other way as often. */
function closed({ positions: p, indices: t }: { positions: ArrayLike<number>; indices: ArrayLike<number> }): number {
  const edges = new Map<string, number>();
  let v = 0;
  for (let q = 0; q < t.length; q += 3) {
    const at = [t[q]!, t[q + 1]!, t[q + 2]!], c = at.map((i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!] as const);
    at.forEach((a, k) => { const b = at[(k + 1) % 3]!, key = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1)); });
    v += (c[0]![0] * (c[1]![1] * c[2]![2] - c[1]![2] * c[2]![1]) - c[0]![1] * (c[1]![0] * c[2]![2] - c[1]![2] * c[2]![0]) + c[0]![2] * (c[1]![0] * c[2]![1] - c[1]![1] * c[2]![0])) / 6;
  }
  expect([...edges.values()].every((n) => n === 0)).toBe(true);
  return v;
}
/** The least distance of a point from a box. */
const off = (x: number, y: number, z: number, from: number[], to: number[]): number => Math.hypot(...[x, y, z].map((v, k) => Math.max(from[k]! - v, 0, v - to[k]!)));

describe('a cradle of our own', () => {
  // A slab 21 mm above the plate, hidden below, on a leg that stands.
  const slab = boxes({ from: [0, 0, 0], to: [6, 16, 24], hide: [0] }, { from: [6, 0, 18], to: [26, 16, 24], hide: [0] });
  it('is asked for only where hidden faces hang', () => {
    expect(hangingHidden(slab, slab.hidden, R)).toBeCloseTo(320, 0);
    expect(hangingHidden(slab, slab.hidden.map(() => 0), R)).toBe(0);
    // Nothing hidden, and it stands: no reason to touch what shows.
    const cube = boxes({ from: [0, 0, 0], to: [20, 16, 24], hide: [] }, { from: [20, 0, 18], to: [26, 16, 24], hide: [] });
    expect(cradleFor(cube, cube.hidden, { lift: false }, R, H)).toBeNull();
  });
  it('fills what is under them from the plate up, ends a gap below, holds on by necks, and stays clear of what shows', () => {
    const c = cradleFor(slab, slab.hidden, { lift: false }, R, H)!, p = c.parts[0]!.mesh.positions;
    expect(closed(c.parts[0]!.mesh)).toBeGreaterThan(0.7 * 320 * 18);
    closed(c.foot.part.mesh);
    expect(c.liftMm).toBe(0);
    expect(c.necks).toBeGreaterThanOrEqual(R.neck.least);
    expect(c.leftMm2).toBeLessThan(0.15 * 320);
    expect(c.clearMm).toBeGreaterThanOrEqual(R.clearMm);
    let tops = 0;
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
      expect(z).toBeGreaterThanOrEqual(0);
      // The leg shows on its side.
      expect(off(x, y, z, [0, 0, 0], [6, 16, 24])).toBeGreaterThan(R.clearMm);
      // The necks end at the face, and go nowhere into it.
      if (z > 18 - R.gapMm + 1e-6) { expect(z).toBeCloseTo(18, 5); tops++; } else expect(z).toBeLessThanOrEqual(18 - R.gapMm + 1e-6);
    }
    expect(tops).toBe(4 * c.necks);
  });
  // With necks rooted in the part, as they were until 2026-12-28.
  const rooted = { ...R, neck: { ...R.neck, intoMm: 0.25 } };
  it('does not lift a part that nothing is joined to: it would begin on a few loose dots', () => {
    // A foot of 5 by 5 mm under a body of 20 by 20 mm, 45 mm high.
    const post = boxes({ from: [7.5, 7.5, 0], to: [12.5, 12.5, 10], hide: [0] }, { from: [0, 0, 10], to: [20, 20, 45], hide: [0] });
    expect(cradleFor(post, post.hidden, { lift: true }, R, H)).toBeNull();
    expect(cradleFor(post, post.hidden, { lift: true }, rooted, H)!.liftMm).toBe(R.liftMm);
    const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(cat.filaments[0]!, cat.filaments[0]!.colours[0]!)], parts: [{ name: 'A', ...post, hidden: Uint8Array.from(post.hidden), own: { own_cradle: '1' } }], layoutOnly: true });
    if (!r.ok) throw new Error(r.issues[0]!.message);
    // It stands on the plate, with its support beside it.
    expect(r.cradles![0]!.made).toMatchObject({ liftMm: 0, necks: R.neck.most });
  });
  it('lifts a part that would hold badly, on one wide foot that passes the rule', () => {
    // Two thin parts of 21 mm, hidden below, as in the print that came off.
    const arms = boxes({ from: [0, 0, 0], to: [5.2, 10, 21], hide: [0] }, { from: [20, 0, 0], to: [25.2, 10, 21], hide: [0] }), c = cradleFor(arms, arms.hidden, { lift: true }, rooted, H)!;
    expect(c.liftMm).toBe(R.liftMm);
    expect(closed(c.foot.part.mesh)).toBeGreaterThan(400 * R.footMm);
    const mesh = [arms, c.parts[0]!.mesh, c.foot.part.mesh], h = holdOf(mesh, { brimMm: H.brimMm, foot: true }, H);
    expect(h.places).toBe(1);
    expect(h.need).toBe('ok');
  });
  it('does not lift what the necks could not carry', () => {
    // The hidden face lies at one end of a long arm.
    const long = boxes({ from: [0, 0, 0], to: [8, 8, 8], hide: [0] }, { from: [8, 0, 4], to: [80, 8, 8], hide: [] });
    expect(cradleFor(long, long.hidden, { lift: true }, rooted, H)).toBeNull();
  });
  it('leans in from beside the part where skin that shows lies below', () => {
    // A rim, hidden below, 20 mm over a base that shows on top.
    const rim = boxes({ from: [-12, -12, 0], to: [12, 12, 10], hide: [0] }, { from: [-4, -4, 10], to: [4, 4, 34], hide: [] }, { from: [4, -4, 34], to: [10, 4, 38], hide: [0] }, { from: [-10, -4, 34], to: [-4, 4, 38], hide: [0] }), c = cradleFor(rim, rim.hidden, { lift: false }, R, H)!, m = c.parts[0]!.mesh, p = m.positions;
    expect(c.buttresses).toBeGreaterThan(0);
    closed(m);
    expect(c.clearMm).toBeGreaterThanOrEqual(R.clearMm);
    for (let i = 0; i < p.length; i += 3) { expect(off(p[i]!, p[i + 1]!, p[i + 2]!, [-12, -12, 0], [12, 12, 10])).toBeGreaterThan(R.clearMm); expect(off(p[i]!, p[i + 1]!, p[i + 2]!, [-4, -4, 10], [4, 4, 34])).toBeGreaterThan(R.clearMm); }
    expect(p[2]).toBeGreaterThanOrEqual(0);
  });
  it('touches what shows only when the part would tip over, with tips of their own that end at the face, and does not count on them', () => {
    // A foot at one end of a long arm; nothing is hidden but the sole.
    const arm = boxes({ from: [0, 0, 0], to: [6, 8, 20], hide: [0] }, { from: [6, 0, 15], to: [50, 8, 20], hide: [] }), c = cradleFor(arm, arm.hidden, { lift: false, weak: true }, R, H)!, tip = c.parts[1]!;
    expect(c.touches).toBeGreaterThan(0);
    expect(c.touches).toBeLessThanOrEqual(R.seen.most);
    expect(c.necks).toBe(0);
    expect(c.sure).toBe(false);
    expect(tip.settings).toEqual(TOUCHES);
    closed(tip.mesh);
    const z = Array.from(tip.mesh.positions).filter((_, i) => i % 3 === 2);
    expect(Math.max(...z)).toBeCloseTo(15, 5);
    // The post below ends the short way under it.
    expect(Math.max(...Array.from(c.parts[0]!.mesh.positions).filter((_, i) => i % 3 === 2))).toBeCloseTo(15 - R.seen.offMm, 5);
    // One foot for the part and its posts.
    expect(holdOf([arm, c.parts[0]!.mesh, c.foot.part.mesh], { brimMm: H.brimMm, foot: true }, H).places).toBe(1);
  });
  it('keeps those off the line between two colours, and gives up where there is no other place', () => {
    const arm = boxes({ from: [0, 0, 0], to: [6, 8, 20], hide: [0] }, { from: [6, 0, 15], to: [50, 8, 20], hide: [] });
    expect(cradleFor({ ...arm, paint: Uint8Array.from(arm.hidden, (_, t) => (t < 12 ? 1 : 2)) } as never, arm.hidden, { lift: false }, { ...R, seen: { ...R.seen, borderMm: 60 } }, H)).toBeNull();
    expect(cradleFor({ ...arm, paint: Uint8Array.from(arm.hidden, (_, t) => (t < 12 ? 1 : 2)) } as never, arm.hidden, { lift: false }, R, H)).not.toBeNull();
  });
});

describe('a small piece that can lie flat', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  // As a flower standing on its edge, 9 mm wide and 3 mm thick: hidden at its back.
  const plate = boxes({ from: [0, 0, 0], to: [9, 3, 9], hide: [4] }), c = Math.SQRT1_2;
  const turned = { ...plate, positions: plate.positions.map((v, i) => { const y = plate.positions[i - (i % 3) + 1]!, z = plate.positions[i - (i % 3) + 2]!; return [v, c * (y - z), c * (y + z)][i % 3]!; }) };
  it('needs no support, however it stands now', () => {
    expect(liesFlat(plate, R.flat)).toBe(true);
    expect(liesFlat(turned, R.flat)).toBe(true);
  });
  it('is told apart in the project: flat ones get none, small ones without a flat side are named, large ones as before', () => {
    const said = (m: M, own: { own_cradle?: string } = { own_cradle: '1' }) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts: [{ name: 'A', ...m, hidden: Uint8Array.from(m.hidden), own }], layoutOnly: true }); if (!r.ok) throw new Error(r.issues[0]!.message); return r.cradles![0]!; };
    expect(said(turned)).toEqual({ can: false, asked: false, made: null, flat: true });
    // Three bars that cross: arms that hang, and no side to lie on.
    const cross = boxes({ from: [4, 4, 0], to: [5, 5, 9], hide: [] }, { from: [0, 4, 4], to: [9, 5, 5], hide: [0] }, { from: [4, 0, 4], to: [5, 9, 5], hide: [0] });
    expect(said(cross)).toMatchObject({ can: true, asked: true, small: true });
    // Tall on little, but hidden only on top: ours has nothing to hold it by, so it is not offered.
    expect(said({ ...boxes({ from: [0, 0, 0], to: [3, 3, 30], hide: [1] }), filament: 1 }, {}).can).toBe(false);
    // Nor where only its soles are hidden, as nothing is lifted: where it was chosen it gets a wide foot instead. One that would tip over is held by posts.
    const soles = boxes({ from: [0, 0, 0], to: [3, 3, 30], hide: [0] }, { from: [15, 0, 0], to: [18, 3, 30], hide: [0] }), arm = boxes({ from: [0, 0, 0], to: [6, 8, 20], hide: [0] }, { from: [6, 0, 15], to: [50, 8, 20], hide: [] });
    expect(said(soles, {}).can).toBe(false);
    expect(said(soles)).toMatchObject({ asked: true, made: null, idle: 'foot' });
    expect(said(arm, {}).can).toBe(true);
    expect(said(arm).made!.touches).toBeGreaterThan(0);
    // Up to 15 mm wide it is not offered, as it could not be taken off cleanly; where it was chosen it stays.
    const narrow = boxes({ from: [0, 0, 0], to: [3, 3, 30], hide: [0] }, { from: [12, 0, 0], to: [15, 3, 30], hide: [0] }, { from: [3, 0, 20], to: [12, 3, 30], hide: [0] });
    expect(said(narrow, {})).toMatchObject({ can: false, asked: false, small: true });
    expect(said(narrow)).toMatchObject({ can: true, asked: true, small: true });
    expect(said(boxes({ from: [0, 0, 0], to: [6, 16, 24], hide: [0] }, { from: [6, 0, 18], to: [26, 16, 24], hide: [0] })).small).toBeUndefined();
  });
  it('is not one that is wide, or round all over', () => {
    expect(liesFlat(boxes({ from: [0, 0, 0], to: [20, 3, 20], hide: [] }), R.flat)).toBe(false);
    const positions = [0, 0, -4, 0, 0, 4], indices: number[] = [], n = 16, at = (i: number, k: number): number => 2 + (i - 1) * n + (k % n);
    for (let i = 1; i < n; i++) for (let k = 0; k < n; k++) { const a = (Math.PI * i) / n, b = (2 * Math.PI * k) / n; positions.push(4 * Math.sin(a) * Math.cos(b), 4 * Math.sin(a) * Math.sin(b), -4 * Math.cos(a)); }
    for (let k = 0; k < n; k++) { indices.push(0, at(1, k + 1), at(1, k), 1, at(n - 1, k), at(n - 1, k + 1)); for (let i = 1; i < n - 1; i++) indices.push(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i, k), at(i + 1, k + 1), at(i + 1, k)); }
    expect(liesFlat({ positions, indices }, R.flat)).toBe(false);
  });
});

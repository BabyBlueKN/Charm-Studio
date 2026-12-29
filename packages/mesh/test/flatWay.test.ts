import { describe, expect, it } from 'vitest';
import { splitterDefaults, standDefaults } from '@charm-studio/defaults';
import { bandBack, flatWayUp, hollowSide, wayOf } from '../src/wayUp';
import type { TriMesh, Vec3 } from '../src/types';

const SIZES = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay }, F = { ...splitterDefaults.flatWay, stand: { ...standDefaults.sizes, ...standDefaults.filaments.PLA } };
interface Part { mesh: TriMesh; hidden: Uint8Array }
/** Points turned so that what was below looks along `down`. */
function turned(m: TriMesh, down: Vec3): TriMesh {
  const up = down.map((v) => -v) as Vec3, k = Math.abs(up[0]) < 0.6 ? 0 : 1, e: Vec3 = k ? [0, 1, 0] : [1, 0, 0], u = e.map((v, i) => v - up[k]! * up[i]!), l = Math.hypot(...u), a = u.map((v) => v / l), b = [up[1] * a[2]! - up[2] * a[1]!, up[2] * a[0]! - up[0] * a[2]!, up[0] * a[1]! - up[1] * a[0]!];
  const p = new Float32Array(m.positions.length);
  for (let i = 0; i < p.length; i += 3) for (let c = 0; c < 3; c++) p[i + c] = m.positions[i]! * a[c]! + m.positions[i + 1]! * b[c]! + m.positions[i + 2]! * up[c]!;
  return { ...m, positions: p };
}
/** A bowl standing on its rim: a half ball outside, a smaller one inside, whose faces are hidden. */
function bowl(outer: number, inner: number): Part {
  const p: number[] = [], x: number[] = [], hidden: number[] = [], N = 48, M = 12, at = (s: number, i: number, j: number): number => s * (M + 1) * N + i * N + (j % N);
  for (const r of [outer, inner]) for (let i = 0; i <= M; i++) for (let j = 0; j < N; j++) { const a = (i / M) * Math.PI / 2, b = (2 * Math.PI * j) / N, q = Math.max(1e-3, Math.sin(a)); p.push(r * q * Math.cos(b), r * q * Math.sin(b), r * Math.cos(a)); }
  const quad = (a: number, b: number, c: number, d: number, h: number): void => { x.push(a, b, c, a, c, d); hidden.push(h, h); };
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { quad(at(0, i, j), at(0, i + 1, j), at(0, i + 1, j + 1), at(0, i, j + 1), 0); quad(at(1, i, j), at(1, i, j + 1), at(1, i + 1, j + 1), at(1, i + 1, j), 1); }
  for (let j = 0; j < N; j++) quad(at(0, M, j), at(1, M, j), at(1, M, j + 1), at(0, M, j + 1), 0);
  return { mesh: { positions: Float32Array.from(p), indices: Uint32Array.from(x) } as TriMesh, hidden: Uint8Array.from(hidden) };
}
/** Half a ring as a hair band is worn: over the head from ear to ear, `wide` from front (-y) to back. */
function halfRing(outer: number, inner: number, wide: number): { mesh: TriMesh; hidden: Uint8Array } {
  const p: number[] = [], x: number[] = [], hidden: number[] = [], N = 48, quad = (a: number, b: number, c: number, d: number, h = 0): void => { x.push(a, b, c, a, c, d); hidden.push(h, h); };
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI; for (const r of [outer, inner]) for (const y of [0, wide]) p.push(r * Math.cos(a), y, r * Math.sin(a)); }
  // Of each step: outside front, outside back, inside front, inside back. The inside lies on the head.
  for (let i = 0; i < N; i++) { const o = 4 * i, n = o + 4; quad(o + 1, n + 1, n, o); quad(o + 2, n + 2, n + 3, o + 3, 1); quad(o, n, n + 2, o + 2); quad(o + 3, n + 3, n + 1, o + 1); }
  quad(0, 2, 3, 1); quad(4 * N + 1, 4 * N + 3, 4 * N + 2, 4 * N);
  return { mesh: { positions: Float32Array.from(p), indices: Uint32Array.from(x) } as TriMesh, hidden: Uint8Array.from(hidden) };
}
/** A ball cut flat at the back and, smaller, at the neck: every point beyond a cut is moved onto it. */
function head(r: number, back: number, neck: number): { mesh: TriMesh; hidden: Uint8Array } {
  const N = 64, p: number[] = [], x: number[] = [], at = (i: number, j: number): number => i * N + (j % N);
  for (let i = 0; i <= N / 2; i++) for (let j = 0; j < N; j++) { const a = (2 * Math.PI * i) / N, b = (2 * Math.PI * j) / N, q = Math.max(1e-3, Math.sin(a)); p.push(r * q * Math.cos(b), Math.min(back, r * q * Math.sin(b)), Math.max(-neck, r * Math.cos(a))); }
  for (let i = 0; i < N / 2; i++) for (let j = 0; j < N; j++) x.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  const hidden = Uint8Array.from({ length: x.length / 3 }, (_, t) => Number([0, 1, 2].every((k) => p[3 * x[3 * t + k]! + 1]! >= back - 1e-3)));
  return { mesh: { positions: Float32Array.from(p), indices: Uint32Array.from(x) } as TriMesh, hidden };
}
/** Turned on a lathe, open below: from the top down along the outside, and the same along the inside, whose faces are hidden. Radius and height. */
function lathe(outer: readonly [number, number][], inner: readonly [number, number][]): Part {
  const N = 64, line = [...outer, ...[...inner].reverse()], p: number[] = [], x: number[] = [], hidden: number[] = [];
  for (const [r, z] of line) for (let j = 0; j < N; j++) { const b = (2 * Math.PI * j) / N; p.push(Math.max(1e-3, r) * Math.cos(b), Math.max(1e-3, r) * Math.sin(b), z); }
  for (let i = 0; i + 1 < line.length; i++) for (let j = 0; j < N; j++) { const a = i * N + j, b = i * N + (j + 1) % N; x.push(a, a + N, b + N, a, b + N, b); hidden.push(...Array<number>(2).fill(Number(i >= outer.length))); }
  return { mesh: { positions: Float32Array.from(p), indices: Uint32Array.from(x) } as TriMesh, hidden: Uint8Array.from(hidden) };
}
/** A ball down to its middle, from the height `top` on, which is flat when it was cut there. */
const ball = (r: number, top: number): [number, number][] => [...(top < r ? [[0, top] as [number, number]] : []), ...Array.from({ length: 25 }, (_, i): [number, number] => { const a = Math.acos(top / r) + (i / 24) * (Math.PI / 2 - Math.acos(top / r)); return [r * Math.sin(a), r * Math.cos(a)]; })];
/** Two pieces that go into each other. */
const both = (a: Part, b: Part): Part => ({ mesh: { positions: Float32Array.from([...a.mesh.positions, ...b.mesh.positions]), indices: Uint32Array.from([...a.mesh.indices, ...[...b.mesh.indices].map((i) => i + a.mesh.positions.length / 3)]) } as TriMesh, hidden: Uint8Array.from([...a.hidden, ...b.hidden]) });
/** A solid piece of a lathe, moved. */
const piece = (line: readonly [number, number][], by: Vec3): Part => { const { mesh, hidden } = lathe(line, []); return { mesh: { ...mesh, positions: mesh.positions.map((v, i) => v + by[i % 3]!) }, hidden }; };
/** A cap with a flat top of 28 mm and a brim of 48 mm round its middle, which hangs in the air upside down. */
const BRIM: [number, number][] = [...ball(20, 14).filter(([, z]) => z > 8.5), [18.3, 8], [24, 8], [24, 7], [18.8, 7], ...ball(20, 14).filter(([, z]) => z < 6.5)];
const UP: Vec3 = [0, 0, 1];
const dot = (a: Vec3, b: Vec3): number => a.reduce((s, v, k) => s + v * b[k]!, 0);

describe('how parts lie for printing without help', () => {
  it('puts a flat side down, also when the part stands askew', () => {
    const box = (w: number, d: number, h: number): TriMesh => ({ positions: Float32Array.from([0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h]), indices: Uint32Array.from([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) }) as TriMesh;
    const askew: Vec3 = [0.36, 0.48, -0.8], w = flatWayUp(turned(box(30, 20, 5), askew), SIZES, F);
    expect(Math.abs(dot(w.down, askew))).toBeGreaterThan(0.999);
    expect([w.contactMm2 > 500, w.heightMm < 5.5]).toEqual([true, true]);
  });
  it('finds where a big part is hollow, not a small one', () => {
    const big = bowl(20, 16), small = bowl(8, 6);
    expect(dot(hollowSide(big.mesh, big.hidden, F)!, [0, 0, -1])).toBeGreaterThan(0.99);
    expect([hollowSide(small.mesh, small.hidden, F), hollowSide(big.mesh, null, F)]).toEqual([null, null]);
  });
  it('lays a bowl whose top was cut flat upside down: that needs no support', () => {
    const { mesh, hidden } = lathe(ball(20, 14), ball(17, 11)), w = flatWayUp(mesh, SIZES, F, hidden);
    expect(dot(hollowSide(mesh, hidden, F)!, [0, 0, -1])).toBeGreaterThan(0.99);
    expect(dot(w.down, UP)).toBeGreaterThan(0.999);
    expect([w.supportMm3, w.touchedMm2, w.contactMm2 > 400]).toEqual([0, 0, true]);
    // Where nobody can say whether it stands, it is not turned over.
    expect(dot(flatWayUp(mesh, SIZES, splitterDefaults.flatWay, hidden).down, [0, 0, -1])).toBeGreaterThanOrEqual(F.hollowDown - 1e-6);
  });
  it('keeps the hollow side down when an overhang outside would need support upside down', () => {
    // A brim round the middle: turned over it hangs in the air. The rim is too thin to count as a flat side, so the top is the only one.
    const wide: [number, number][] = [...ball(20, 14).filter(([, z]) => z > 8.5), [18.3, 8], [27, 8], [27, 7], [18.8, 7], ...ball(20, 14).filter(([, z]) => z < 6.5)], { mesh, hidden } = lathe(wide, ball(19.4, 13.4)), w = flatWayUp(mesh, SIZES, F, hidden);
    expect(wayOf(mesh, UP, SIZES, 1, hidden).supportMm3).toBeGreaterThan(1000);
    expect(dot(w.down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('leaves one that is open above, such as a dress, standing on its flat foot', () => {
    // The same shape the other way up is how it stands in the figure: a little support is no reason to tip it over.
    const wide: [number, number][] = [...ball(20, 14).filter(([, z]) => z > 8.5), [18.3, 8], [27, 8], [27, 7], [18.8, 7], ...ball(20, 14).filter(([, z]) => z < 6.5)], { mesh, hidden } = lathe(wide, ball(19.4, 13.4)), dress = turned(mesh, UP), w = flatWayUp(dress, SIZES, F, hidden);
    expect(dot(hollowSide(dress, hidden, F)!, UP)).toBeGreaterThan(0.9);
    expect([dot(w.down, [0, 0, -1]) > 0.999, w.supportMm3 > 1000]).toEqual([true, true]);
  });
  it('lays a solid block with a pin on its side, so that the pin lies: a flat cut face is no hollow', () => {
    // 30 x 20 x 25 mm, cut on top, a pin of 5 mm standing 6 mm out of the cut face. And the other half, with the hole.
    for (const out of [6, -6]) {
      const N = 24, p = [0, 0, 0, 30, 0, 0, 30, 20, 0, 0, 20, 0, 0, 0, 25, 30, 0, 25, 30, 20, 25, 0, 20, 25], x = [0, 2, 1, 0, 3, 2, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], hidden = Array<number>(10).fill(0), ring = (z: number): number => { const at = p.length / 3; for (let j = 0; j < N; j++) { const b = (2 * Math.PI * j) / N; p.push(15 + 2.5 * Math.cos(b), 10 + 2.5 * Math.sin(b), z); } return at; };
      const low = ring(25), top = ring(25 + out), tip = p.push(15, 10, 25 + out) / 3 - 1, corner = [6, 7, 4, 5];
      for (let j = 0; j < N; j++) { const k = (j + 1) % N, q = Math.floor(j / (N / 4)); x.push(corner[q]!, low + k, low + j, low + j, low + k, top + k, low + j, top + k, top + j, top + j, top + k, tip); hidden.push(1, 1, 1, 1); if (k % (N / 4) === 0) { x.push(corner[q]!, corner[(q + 1) % 4]!, low + k); hidden.push(1); } }
      const block = { positions: Float32Array.from(p), indices: Uint32Array.from(x) } as TriMesh, w = flatWayUp(block, SIZES, F, Uint8Array.from(hidden));
      expect(Math.abs(w.down[2]), `pin ${out}`).toBeLessThan(0.01);
      expect(w.contactMm2).toBeGreaterThan(400);
    }
  });
  it('takes a flat hidden face behind a rim for a hollow, as in hair that was cut flat inside', () => {
    // Under the flat top with a rim that hangs in the air upside down; the face inside is flat, 6 mm deep.
    const wide: [number, number][] = [...ball(20, 14).filter(([, z]) => z > 8.5), [18.3, 8], [27, 8], [27, 7], [18.8, 7], ...ball(20, 14).filter(([, z]) => z < 6.5)], { mesh, hidden } = lathe(wide, [[0, 6], [18.5, 6], [19.4, 0]]), w = flatWayUp(mesh, SIZES, F, hidden);
    expect(dot(w.down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('takes a hollow with a rim for no solid cut, however shallow', () => {
    // 0.8 mm deep: it went upside down with thousands of mm3 of support under the brim.
    const { mesh, hidden } = lathe(BRIM, [[0, 0.8], [19.5, 0.8], [19.6, 0]]), w = flatWayUp(mesh, SIZES, F, hidden);
    expect(wayOf(mesh, UP, SIZES, 1, hidden).supportMm3).toBeGreaterThan(4000);
    expect(dot(w.down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('tilts a hollow part whose flat rim would need support on what shows, where a tilt needs none there', () => {
    const { mesh, hidden } = lathe(BRIM, [[0, 6], [14, 6], [14.5, 0]]), side = hollowSide(mesh, hidden, F)!, w = flatWayUp(mesh, SIZES, F, hidden), onRim = wayOf(mesh, [0, 0, -1], SIZES, 1, hidden);
    expect([onRim.contactMm2 > 500, onRim.skinTouchedMm2 > 500]).toEqual([true, true]);
    expect(wayOf(mesh, w.down, SIZES, 3, hidden).skinTouchedMm2).toBe(0);
    expect(dot(w.down, side)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('turns a bowl over only where it needs no support at all, not a little', () => {
    // A knob of 0.8 mm2 that stands out of the wall 1 mm over the plate.
    const cut = lathe(ball(20, 14), ball(17, 11)), { mesh, hidden } = both(cut, piece([[0, 2], [0.45, 2], [0.45, 0], [0, 0]], [16.9, 0, 11])), over = wayOf(mesh, UP, SIZES, 1, hidden);
    expect([over.supportMm3 > 0, over.supportMm3 < F.doubtMm3]).toEqual([true, true]);
    expect(dot(flatWayUp(mesh, SIZES, F, hidden).down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('sees that a pointed lock beside the flat top would begin in the air', () => {
    const cut = lathe(ball(20, 14), ball(17, 11)), way = (h: number): number => { const { mesh, hidden } = both(cut, piece([[0, h], [1.6, 0], [0, 0]], [19, 0, 2])); expect(wayOf(mesh, UP, SIZES, 1, hidden).supportMm3).toBe(0); return flatWayUp(mesh, SIZES, F, hidden).down[2]; };
    // Its tip 4 mm and 1 mm over the plate; and right on it, where it needs nothing.
    expect([way(8), way(11)].map((z) => z < 0)).toEqual([true, true]);
    expect(way(12)).toBeGreaterThan(0.99);
    // The same as one skin with the bowl: a point of it pulled out, steep on every side.
    const { mesh, hidden } = lathe(ball(20, 14), ball(17, 11)), p = mesh.positions.slice(), at = 3 * (64 * 12);
    p[at] = 21; p[at + 2] = 12.5;
    const pulled = { ...mesh, positions: p };
    expect(flatWayUp(pulled, SIZES, F, hidden).down[2]).toBeLessThan(0);
  });
  it('does not take a slightly curved top for flat', () => {
    // It rises 0.08 mm over a radius of 14 mm.
    const { mesh, hidden } = lathe([[0, 14.08], ...ball(20, 14).slice(1)], ball(17, 11)), over = wayOf(mesh, UP, SIZES, 1, hidden);
    expect([over.contactMm2 > 600, over.supportMm3]).toEqual([true, 0]);
    expect(dot(flatWayUp(mesh, SIZES, F, hidden).down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('lays a part of a split that was saved before as it lay then', () => {
    // By the first rule a flat side counted whatever it needed.
    const { mesh, hidden } = lathe(BRIM, ball(19.4, 13.4));
    expect(flatWayUp(mesh, SIZES, F, hidden, 1).down[2]).toBeGreaterThan(0.99);
    expect(flatWayUp(mesh, SIZES, F, hidden).down[2]).toBeLessThan(0);
  });
  it('keeps the hollow side down when the top is round', () => {
    const { mesh, hidden } = lathe(ball(20, 20), ball(17, 17)), w = flatWayUp(mesh, SIZES, F, hidden);
    expect(dot(w.down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('does not turn a tall one over onto a small flat top', () => {
    // A steep cone, open below, cut near its tip: no support, but it would fall.
    const { mesh, hidden } = lathe([[0, 90], [3, 90], [20, 0]], [[0, 86], [1.5, 86], [18.5, 0]]), w = flatWayUp(mesh, SIZES, F, hidden), over = wayOf(mesh, UP, SIZES, 1, hidden);
    expect([over.supportMm3 === 0, over.contactMm2 >= F.flatMm2]).toEqual([true, true]);
    expect(dot(w.down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
    // With enough of the plate under it, and only standing firmly in question.
    const tall = (r: number): Vec3 => { const { mesh, hidden } = lathe([[0, 150], [r, 150], [20, 0]], [[0, 146], [r - 1.4, 146], [18.5, 0]]), { contactMm2 } = wayOf(mesh, UP, SIZES, 1, hidden); expect(contactMm2).toBeGreaterThan(F.flatShare * Math.PI * 400); return flatWayUp(mesh, SIZES, F, hidden).down; };
    expect([tall(7.4)[2] < 0, tall(9)[2] > 0.99]).toEqual([true, true]);
  });
  it('keeps a thin bowl with a small flat top off that top when it would need support there', () => {
    const { mesh, hidden } = bowl(20, 19.6), p = mesh.positions, half = p.length / 2;
    for (let i = 2; i < p.length; i += 3) p[i] = Math.min(p[i]!, i < half ? 18 : 17.6);
    expect(wayOf(mesh, UP, SIZES, 1, hidden).supportMm3).toBeGreaterThan(30);
    expect(dot(flatWayUp(mesh, SIZES, F, hidden).down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('takes a bowl that was pressed flat for a bowl, not for a band', () => {
    const { mesh, hidden } = bowl(20, 19.6);
    for (let i = 1; i < mesh.positions.length; i += 3) mesh.positions[i]! *= 0.25;
    const w = flatWayUp(mesh, SIZES, F, hidden);
    expect(bandBack(mesh, F)).toBeNull();
    expect(dot(w.down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
    expect(w.supportMm3).toBeLessThan(1000);
  });
  it('lays a hollow part without a flat side with its hollow side down', () => {
    // Its rim is too narrow to count as a flat side.
    const { mesh, hidden } = bowl(20, 19.6), w = flatWayUp(mesh, SIZES, { ...F, flatShare: 2 }, hidden);
    expect(w.down[2]).toBeLessThanOrEqual(F.over);
    expect(dot(w.down, hollowSide(mesh, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
  it('lays a hair band on the side that faces the back of the head, not on its two ends', () => {
    const { mesh, hidden } = halfRing(15, 12.5, 8);
    for (const h of [hidden, null]) {
      const w = flatWayUp(mesh, SIZES, F, h);
      expect(w.down[1]).toBeGreaterThan(0.99);
      expect(w.heightMm).toBeCloseTo(8, 0);
    }
    // Worn leaning, the back side still.
    const lean: Vec3 = [0, 0.4, -Math.sqrt(1 - 0.16)], leaning = turned(mesh, lean), back = bandBack(leaning, F)!;
    expect(back[1]).toBeGreaterThan(0.5);
    expect(flatWayUp(leaning, SIZES, F, hidden).heightMm).toBeCloseTo(8, 0);
  });
  it('leaves a band of a split that was saved with the first rule as it lay', () => {
    const { mesh, hidden } = halfRing(30, 27.5, 8), back = bandBack(mesh, F)!, on = (rule: 1 | 2): number => flatWayUp(mesh, SIZES, F, hidden, rule).down.reduce((s, v, k) => s + v * back[k]!, 0);
    expect(on(2)).toBeGreaterThan(0.95);
    expect(on(1)).toBeLessThan(0.95);
  });
  it('takes a collar, a bowl or a box for no band', () => {
    // Lying round a neck its narrow sides look up and down.
    expect(bandBack(turned(halfRing(15, 12.5, 8).mesh, [0, 1, 0]), F)).toBeNull();
    expect(bandBack(bowl(20, 16).mesh, F)).toBeNull();
    expect(bandBack(halfRing(15, 12.5, 30).mesh, F)).toBeNull();
    expect(bandBack(halfRing(15, 1, 8).mesh, F)).toBeNull();
  });
  it('lays a head on the flat face it was cut at, and hair whose flat face lies deeper than its locks with its hollow side down', () => {
    const ball = head(20, 8, 17), w = flatWayUp(ball.mesh, SIZES, F, ball.hidden);
    expect(w.down[1]).toBeGreaterThan(0.999);
    // The flat face is in the hollow, 6 mm above the rim.
    const { mesh, hidden } = bowl(20, 19.6), deep = { ...mesh, positions: mesh.positions.map((v, i) => (i % 3 === 2 && i >= mesh.positions.length / 2 ? Math.min(6, v) : v)) } as TriMesh, hair = flatWayUp(deep, SIZES, { ...F, flatShare: 2 }, hidden);
    expect(hair.down[2]).toBeLessThanOrEqual(F.over);
    expect(dot(hair.down, hollowSide(deep, hidden, F)!)).toBeGreaterThanOrEqual(F.hollowDown);
  });
});

/** The last small faults along a seam (cleanup 13), on models made here: a corner of a large seat, blur beside a seam, a part of one colour, and points that fall on one place when a part is laid down. */
import { splitterDefaults as D } from '@charm-studio/defaults';
import { beforeAll, describe, expect, it } from 'vitest';
import { asSaved, checkMesh, connect, cornersOf, cutLargeSeat, cutObject, evenSeam, loadEngine, oneColour, ownColours, sealed, tidyIn, triangleArea, volume, type Engine, type TriMesh, type Vec3 } from '../src/index';
import { outlineOf } from '../src/inlay';
import { box, sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const AXIS: Vec3 = [Math.sqrt(1 - 0.36 - 0.25), 0.6, 0.5], turnOf = (c: Vec3): number => Math.acos((c[0] * AXIS[0] + c[1] * AXIS[1] + c[2] * AXIS[2]) / Math.hypot(...c));
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const pick = (m: TriMesh, on: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(on(middle(m, t))));

it('came with cleanup 13', () => { expect([12, 13, undefined].map(tidyIn)).toEqual([false, true, true]); });

describe('the corner of a large seat', () => {
  it('is found where a line turns, once for each turn, and not on a round one', () => {
    const square = [0, 1, 2, 3].flatMap((s) => Array.from({ length: 40 }, (_, i): Vec3 => { const a = -5 + i / 4; return s === 0 ? [a, -5, 0] : s === 1 ? [5, a, 0] : s === 2 ? [-a, 5, 0] : [-5, -a, 0]; }));
    expect(cornersOf(square, D.seatCorner)).toEqual([0, 40, 80, 120]);
    expect(cornersOf(Array.from({ length: 200 }, (_, i): Vec3 => [8 * Math.cos((i * Math.PI) / 100), 8 * Math.sin((i * Math.PI) / 100), 0]), D.seatCorner)).toEqual([]);
  });
  it('is where the seam goes through: nothing of either colour is cut off there', () => {
    // A round patch that ends at a plane, as a belly does where the strip under the tail goes on: two corners.
    const mesh = connect(sphere(20, 72)), even = evenSeam(mesh, pick(mesh, (c) => turnOf(c) < 0.8 && c[2] > 9), D.evenSeam)!, line = outlineOf(even.mesh, even.on)!, corners = cornersOf(line, D.seatCorner).map((i) => line[i]!);
    expect(corners).toHaveLength(2);
    /** How far the seam of the piece passes from the corner it misses most, mm. */
    const missed = (corner?: { deg: number; mm: number }): number => {
      const { parts } = cutLargeSeat(engine, even.mesh, even.on, { ...D.curveCut, ...D.largeSeat, ...(corner && { corner }) }), { positions: p, indices: x, source } = connect(parts[0]!.mesh) as Local, kinds = new Map<number, number>();
      for (const q of parts) expect(checkMesh(engine, q.mesh).ready).toBe(true);
      source.forEach((v, t) => { for (let k = 0; k < 3; k++) { const o = x[3 * t + k]!; kinds.set(o, (kinds.get(o) ?? 0) | (v === -1 ? 2 : 1)); } });
      const seam = [...kinds].flatMap(([o, kind]) => (kind === 3 ? [3 * o] : []));
      return Math.max(...corners.map((c) => Math.min(...seam.map((o) => Math.hypot(p[o]! - c[0], p[o + 1]! - c[1], p[o + 2]! - c[2])))));
    };
    expect(missed()).toBeGreaterThan(0.15);
    expect(missed(D.seatCorner)).toBeLessThan(0.01);
  }, 60_000);
});

describe('blur beside a seam', () => {
  const RED: Vec3 = [200, 40, 40], CREAM: Vec3 = [230, 220, 160], BLACK: Vec3 = [8, 8, 8];
  /** Between the two colours, and in the crease darker than either: on neither side of the line between them. */
  const SOFT = CREAM.map((v, k) => Math.round(0.68 * (0.8 * v + 0.2 * RED[k]!))) as Vec3;
  const SIZES = { ...D.seamColour, blur: D.seamBlur };
  const look = (colour: (c: Vec3) => Vec3) => {
    const mesh = connect(sphere(20, 120)), parts = cutObject(engine, mesh, pick(mesh, (c) => turnOf(c) < 0.7)).parts, colours = Array.from({ length: mesh.indices.length / 3 }, (_, t) => colour(middle(mesh, t)));
    const piece = parts.find((p) => p.chosen)!.mesh as Local, list = [piece, parts.find((p) => !p.chosen)!.mesh as Local], rgb = (s: number): Vec3 | null => colours[s] ?? null;
    const shown = (source: Int32Array, is: Vec3): number => source.reduce((s, v, t) => (v >= 0 && colours[v] === is ? s + triangleArea(piece.positions, piece.indices, t) : s), 0);
    return { list, rgb, piece, shown };
  };
  it('goes, and takes the colour of its own side', () => {
    const { list, rgb, piece, shown } = look((c) => (turnOf(c) >= 0.7 ? RED : turnOf(c) > 0.655 ? SOFT : CREAM)), was = shown(piece.source, SOFT);
    expect(was).toBeGreaterThan(20);
    // As it was before, all of it stays.
    expect(shown(ownColours(list, rgb, null, D.seamColour).sources[0]!, SOFT)).toBeGreaterThan(0.95 * was);
    expect(shown(ownColours(list, rgb, null, SIZES).sources[0]!, SOFT)).toBeLessThan(0.02 * was);
  });
  it('is not the black rim of an eye, nor anything on a side that has several colours', () => {
    const rim = look((c) => (turnOf(c) >= 0.7 ? RED : turnOf(c) > 0.655 ? BLACK : CREAM));
    expect(rim.shown(ownColours(rim.list, rim.rgb, null, SIZES).sources[0]!, BLACK)).toBeGreaterThan(0.99 * rim.shown(rim.piece.source, BLACK));
    const eye = look((c) => (turnOf(c) >= 0.7 ? RED : turnOf(c) > 0.655 ? SOFT : c[2] > 10 ? CREAM : BLACK));
    expect(ownColours(eye.list, eye.rgb, null, SIZES).sources[0]).toEqual(ownColours(eye.list, eye.rgb, null, D.seamColour).sources[0]);
  });
});

it('gives a part of one colour that colour: its blurred edge from the nearest skin, the strip all in one tint, its cut faces not', () => {
  const m = connect(sphere(10, 24)), mesh: Local = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => (middle(m, t)[2] < -7 ? -1 : t)) }, up = (t: number): boolean => middle(m, t)[2] > 0;
  // Of the skin that was chosen a little has the other colour, blur at its edge: it lends nothing, and goes as well.
  const chosen = (t: number): boolean => middle(m, t)[2] > -1.5, colour = (s: number): Vec3 => (up(s) ? [230, 230, 230] : [200, 90, 40]), made = oneColour(mesh, chosen, colour, D.seamColour.leastDiffers);
  const strip = new Set<number>();
  made.forEach((s, t) => { if (mesh.source[t] === -1 || up(t)) expect(s).toBe(mesh.source[t]); else if (chosen(t)) expect(up(s) && middle(m, s)[2] < 3).toBe(true); else strip.add(s); });
  // Lent by the nearest skin, each large triangle of the strip showed another shade of the model.
  expect(strip.size).toBe(1);
  expect(up([...strip][0]!)).toBe(true);
  expect(oneColour(mesh, () => false, colour, 40)).toBe(mesh.source);
});

it('leaves a part closed when laying it down makes two points one', () => {
  // A box with a slit in one edge, a few millionths of a millimetre wide, far from there two points and near there one.
  const b = connect(box(10, 10, 10, -5, -5, -5)), p = [...b.positions], x: number[] = [], [i, j] = [b.indices[0]!, b.indices[1]!], at = (i2: number): Vec3 => [p[3 * i2]!, p[3 * i2 + 1]!, p[3 * i2 + 2]!];
  const [u, v] = [at(i), at(j)], long = Math.hypot(...u.map((q, k) => q - v[k]!)), n = p.length / 3, step = 2e-7;
  for (const s of [0.5, 0.5 + step / long]) p.push(...u.map((q, k) => q + s * (v[k]! - q)));
  for (let t = 0; t < b.indices.length; t += 3) {
    const c = [...b.indices.slice(t, t + 3)], k = c.findIndex((q, e) => (q === i && c[(e + 1) % 3] === j) || (q === j && c[(e + 1) % 3] === i));
    if (k < 0) { x.push(...c); continue; }
    const [a, d, far] = [c[k]!, c[(k + 1) % 3]!, c[(k + 2) % 3]!], [first, second] = a === i ? [n, n + 1] : [n + 1, n];
    x.push(a, first, far, first, second, far, second, d, far);
  }
  const mesh = (by: number): Local => ({ positions: Float32Array.from(p, (q) => q + by), indices: Uint32Array.from(x), source: Int32Array.from({ length: x.length / 3 }, (_, t) => t) }), laid = mesh(200);
  expect(sealed(laid)).toBe(false);
  const saved = asSaved(laid);
  expect(sealed(saved)).toBe(true);
  expect(saved.indices.length).toBe(laid.indices.length - 6);
  expect(volume(saved)).toBeCloseTo(1000, 1);
  // One that is closed as it is stays the same mesh.
  expect(asSaved(saved)).toBe(saved);
});

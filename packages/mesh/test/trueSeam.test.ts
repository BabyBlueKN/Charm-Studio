// The seam of a finished part made even after the cut (`trueSeam`): its teeth pressed into the line, the part still closed, its skin still on the skin.
import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, crossings, cutPull, loadEngine, roundingOf, sealed, trueSeam, trueSeams, type TriMesh } from '../src/index';
import { sphere } from './shapes';

const sizes = { stepMm: 0.1, evenMm: 1, mostMm: 0.35, cornerDeg: 50, cornerMm: 1.5, bandMm: 1 };
const nx = 60, ny = 12, dx = 0.1, dy = 0.25, far = ny * dy;
/** A flat sheet of skin. */
const sheet: TriMesh = { positions: Float32Array.of(-1, -1, 0, 8, -1, 0, 8, 5, 0, -1, 5, 0), indices: Uint32Array.of(0, 1, 2, 0, 2, 3) };
/**
 * A slab 6 by 3 by 1 mm cut out of that sheet: its top is skin, its sides and its bottom are faces of the cut. Along one long side the
 * cutter left teeth, `tooth` mm to each side of the line and 0.4 mm from one to the next.
 */
function slab(tooth: number): { positions: Float32Array; indices: Uint32Array; source: Int32Array } {
  const positions: number[] = [], indices: number[] = [], source: number[] = [], at = (i: number, j: number, low: boolean): number => (low ? (nx + 1) * (ny + 1) : 0) + j * (nx + 1) + i;
  for (const z of [0, -1]) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) positions.push(i * dx, j * dy + (j === ny && i > 0 && i < nx ? (Math.floor(i / 2) % 2 ? tooth : -tooth) : 0), z);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    indices.push(at(i, j, false), at(i + 1, j, false), at(i + 1, j + 1, false), at(i, j, false), at(i + 1, j + 1, false), at(i, j + 1, false));
    indices.push(at(i, j, true), at(i + 1, j + 1, true), at(i + 1, j, true), at(i, j, true), at(i, j + 1, true), at(i + 1, j + 1, true));
    source.push(0, 0, -1, -1);
  }
  const wall = (a: [number, number], b: [number, number]): void => { indices.push(at(...a, false), at(...a, true), at(...b, true), at(...a, false), at(...b, true), at(...b, false)); source.push(-1, -1); };
  for (let i = 0; i < nx; i++) { wall([i, 0], [i + 1, 0]); wall([i + 1, ny], [i, ny]); }
  for (let j = 0; j < ny; j++) { wall([nx, j], [nx, j + 1]); wall([0, j + 1], [0, j]); }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from(source) };
}
/** How far the toothed side of the top lies from its line, away from the corners of the slab, which stay corners: the most, mm. */
const teeth = (p: ArrayLike<number>): number => Math.max(...Array.from({ length: nx + 1 }, (_, i) => i).filter((i) => i * dx > 2.2 && i * dx < 3.8).map((i) => Math.abs(p[3 * (ny * (nx + 1) + i) + 1]! - far)));
const volume = ({ positions: p, indices: x }: TriMesh): number => {
  let sum = 0;
  for (let t = 0; t < x.length; t += 3) { const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!]; sum += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!); }
  return sum / 6;
};

describe('the seam of a part made even after the cut', () => {
  it('stays as it was cut round a place that is given, and is made even everywhere else', () => {
    const part = slab(0.12), plain = trueSeams([{ mesh: part }], sheet, sizes)[0]!.mesh.positions, at = [1, far, 0] as const, reachMm = 0.5;
    const held = trueSeams([{ mesh: part }], sheet, sizes, { at: [[...at]], reachMm })[0]!.mesh, p = part.positions, h = held.positions;
    // Every point within reach of the place is where the cut left it, teeth and all.
    let near = 0, tooth = 0;
    for (let v = 0; v < p.length / 3; v++) if (Math.hypot(p[3 * v]! - at[0], p[3 * v + 1]! - at[1], p[3 * v + 2]! - at[2]) <= reachMm) {
      near++;
      expect([h[3 * v], h[3 * v + 1], h[3 * v + 2]]).toEqual([p[3 * v], p[3 * v + 1], p[3 * v + 2]]);
      if (v >= ny * (nx + 1) && v <= ny * (nx + 1) + nx) tooth = Math.max(tooth, Math.abs(h[3 * v + 1]! - far));
    }
    expect(near).toBeGreaterThan(10);
    expect(tooth).toBeCloseTo(0.12, 5);
    // Further along the seam is as without the place: on this short slab from a little over 2 mm past what was held, and what lies between is made even less.
    const side = (q: ArrayLike<number>, i: number): number => q[3 * (ny * (nx + 1) + i) + 1]!;
    for (let i = 37; i <= nx; i++) expect(Math.abs(side(h, i) - side(plain, i))).toBeLessThan(0.005);
    expect(Array.from({ length: nx + 1 }, (_, i) => i).some((i) => Math.abs(side(plain, i) - side(p, i)) > 0.1)).toBe(true);
    expect(sealed(held)).toBe(true);
    // No place, or one that is nowhere near the part: the same as without, to the last bit.
    expect(trueSeams([{ mesh: part }], sheet, sizes, { at: [], reachMm })[0]!.mesh.positions).toEqual(plain);
    expect(trueSeams([{ mesh: part }], sheet, sizes, { at: [[50, 50, 50]], reachMm })[0]!.mesh.positions).toEqual(plain);
  });
  it('presses the teeth a cutter left into the line, and the part stays closed and as large', () => {
    const part = slab(0.12), { mesh, movedMm, points } = trueSeam(part, sheet, sizes);
    expect(teeth(part.positions)).toBeCloseTo(0.12, 5);
    expect(teeth(mesh.positions)).toBeLessThan(0.03);
    expect(points).toBeGreaterThan(40);
    expect(movedMm).toBeLessThanOrEqual(sizes.mostMm + 1e-6);
    expect(sealed(mesh)).toBe(true);
    expect(volume(mesh)).toBeCloseTo(volume(part), 1);
    expect(mesh.indices).toBe(part.indices);
    expect(mesh.source).toBe(part.source);
  });
  it('carries no wall through what stands beside it: the seam there goes less far, and the teeth are still pressed in', () => {
    // A small closed box in one notch of the toothed side, under the skin and clear of the slab. Pressed into the line, the wall of that notch
    // would go through the box (second reader, 2026-12-30: no pair of triangles through each other as cut, ten after the step, 0.024 mm deep).
    const part = slab(0.12), n = part.positions.length / 3, lo = [2.41, 2.92, -0.7], hi = [2.49, 2.97, -0.04];
    const corners = Array.from({ length: 8 }, (_, i) => [(i & 1 ? hi : lo)[0]!, (i & 2 ? hi : lo)[1]!, (i & 4 ? hi : lo)[2]!]).flat();
    const faces = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
    const boxed = { positions: Float32Array.of(...part.positions, ...corners), indices: Uint32Array.of(...part.indices, ...faces.map((v) => n + v)), source: Int32Array.of(...part.source, ...faces.slice(0, 12).map(() => -1)) };
    expect(sealed(boxed)).toBe(true);
    expect(through(boxed)).toBe(0);
    const { mesh, points } = trueSeam(boxed, sheet, sizes);
    expect(through(mesh)).toBe(0);
    expect(sealed(mesh)).toBe(true);
    expect(mesh.source).toBe(boxed.source);
    // The box is where it was, and so is the volume.
    expect([...mesh.positions.subarray(3 * n)]).toEqual([...boxed.positions.subarray(3 * n)]);
    expect(volume(mesh)).toBeCloseTo(volume(boxed), 1);
    // The seam still moved at most of its points: no tooth is larger than it was, but for a hundredth of a mm, and on the whole they are pressed in by a third or more.
    // Not as far as on the slab alone: beside a place that is held the seam goes less far too, so that no point comes to stand out.
    const off = (p: ArrayLike<number>): number[] => Array.from({ length: nx - 1 }, (_, i) => Math.abs(p[3 * (ny * (nx + 1) + i + 1) + 1]! - far)), mean = (list: number[]): number => list.reduce((sum, v) => sum + v, 0) / list.length;
    expect(Math.max(...off(mesh.positions))).toBeLessThan(0.13);
    expect(mean(off(mesh.positions))).toBeLessThan((2 / 3) * mean(off(boxed.positions)));
    expect(points).toBeGreaterThan(40);
  });
  it('keeps the skin on the skin, and leaves alone what lies further from the seam than the band', () => {
    const part = slab(0.12), { mesh } = trueSeam(part, sheet, sizes), top = (nx + 1) * (ny + 1);
    for (let v = 0; v < top; v++) expect(Math.abs(mesh.positions[3 * v + 2]!)).toBeLessThan(1e-6);
    // The bottom is 1 mm from the seam, and the middle of the top more.
    for (let v = top; v < 2 * top; v++) expect([...mesh.positions.subarray(3 * v, 3 * v + 3)]).toEqual([...part.positions.subarray(3 * v, 3 * v + 3)]);
    const mid = 3 * ((ny / 2) * (nx + 1) + nx / 2);
    expect([...mesh.positions.subarray(mid, mid + 3)]).toEqual([...part.positions.subarray(mid, mid + 3)]);
  });
  it('moves no point further than it may', () => {
    const part = slab(0.2), { mesh, movedMm } = trueSeam(part, sheet, { ...sizes, mostMm: 0.08 });
    expect(movedMm).toBeLessThanOrEqual(0.08 + 1e-6);
    expect(movedMm).toBeGreaterThan(0.05);
    expect(teeth(mesh.positions)).toBeLessThan(0.16);
    expect(teeth(mesh.positions)).toBeGreaterThan(0.1);
    expect(sealed(mesh)).toBe(true);
  });
  it('turns no triangle over where the teeth are as high as the skin beside them is wide: one pressed flat has no size left', () => {
    const part = slab(0.24), { mesh } = trueSeam(part, sheet, sizes), up = (p: ArrayLike<number>, t: number): number => { const [a, b, c] = [3 * part.indices[3 * t]!, 3 * part.indices[3 * t + 1]!, 3 * part.indices[3 * t + 2]!]; return (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!); };
    part.source.forEach((s, t) => { if (s >= 0) expect(up(mesh.positions, t)).toBeGreaterThan(-0.05 * up(part.positions, t)); });
    expect(teeth(mesh.positions)).toBeLessThan(teeth(part.positions));
    expect(sealed(mesh)).toBe(true);
  });
  it('lets no two points come to lie at one place, where the part would touch itself: there the seam stays', () => {
    // The skin ends 0.2 mm inside the seam, and between 2.8 and 3.2 mm along in shallow corners, one behind each point of the seam. Laid
    // back onto the skin, a point of the seam and the point of the top behind it would both land on their corner, at one place: a triangle
    // without size and an edge between two places that are one, where the part lies on itself.
    const edge = far - 0.2, p = [-1, -1, 0, 8, -1, 0, 8, edge - 0.01, 0, -1, edge - 0.01, 0], x = [0, 1, 2, 0, 2, 3];
    for (let i = 28; i <= 32; i++) { const v = p.length / 3; p.push(i * dx - dx / 2, edge - 0.01, 0, i * dx + dx / 2, edge - 0.01, 0, i * dx, edge, 0); x.push(v, v + 1, v + 2); }
    const part = slab(0.12), { mesh, points } = trueSeam(part, { positions: Float32Array.from(p), indices: Uint32Array.from(x) }, sizes);
    const places = (q: ArrayLike<number>): number => new Set(Array.from({ length: q.length / 3 }, (_, v) => `${q[3 * v]},${q[3 * v + 1]},${q[3 * v + 2]}`)).size;
    expect(places(mesh.positions)).toBe(places(part.positions));
    expect(sealed(mesh)).toBe(true);
    // Away from there the teeth are still pressed in.
    const tooth = (q: ArrayLike<number>): number => { const ys = [14, 15, 16, 17].map((i) => q[3 * (ny * (nx + 1) + i) + 1]!); return Math.max(...ys) - Math.min(...ys); };
    expect(points).toBeGreaterThan(0);
    expect(tooth(mesh.positions)).toBeLessThan(0.5 * tooth(part.positions));
  });
  it('leaves the face of a cut made before as it is, with its edge', () => {
    const part = slab(0.12), { mesh, points } = trueSeam(part, sheet, sizes, undefined, (t) => part.source[t]! < 0);
    expect(points).toBe(0);
    expect(mesh).toBe(part);
  });
  it('leaves a seam alone that is even', () => {
    const part = slab(0);
    expect(trueSeam(part, sheet, sizes).mesh).toBe(part);
  });
  it('for all parts of a cut: the toothed face of a cut made before stays on each, a new one is made even', () => {
    // The same slab twice: once its toothed side is a face that an earlier cut left on the model, once the cut that made the slab did.
    const part = slab(0.12), walls = 4 * nx * ny, toothed = Array.from({ length: nx }, (_, i) => [walls + 4 * i + 2, walls + 4 * i + 3]).flat(), n = sheet.positions.length / 3;
    const model = {
      positions: Float32Array.of(...sheet.positions, ...part.positions),
      indices: Uint32Array.of(...sheet.indices, ...toothed.flatMap((t) => [...part.indices.subarray(3 * t, 3 * t + 3)].map((v) => v + n))),
      source: Int32Array.of(0, 1, ...toothed.map(() => -1)),
    };
    const kept = trueSeams([{ mesh: part, name: 'a' }], model, sizes), made = trueSeams([{ mesh: part, name: 'a' }], { ...sheet, source: Int32Array.of(0, 1) }, sizes);
    expect(kept[0]!.mesh).toBe(part);
    expect(made[0]!.name).toBe('a');
    expect(teeth(made[0]!.mesh.positions)).toBeLessThan(0.03);
  });
});

/** How long the seam of a part is: the edges between its skin and the faces of the cut, mm. Teeth make it longer than its line. */
function seamLong({ positions: p, indices: x, source }: { positions: Float32Array; indices: Uint32Array; source: Int32Array }): number {
  const edges = new Map<string, [number, number, number, number]>(), key = (v: number): string => `${p[3 * v]},${p[3 * v + 1]},${p[3 * v + 2]}`;
  for (let t = 0; t < x.length / 3; t++) for (let k = 0; k < 3; k++) {
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, ka = key(a), kb = key(b), name = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`, e = edges.get(name) ?? [0, 0, a, b];
    e[source[t] === -1 ? 1 : 0]++;
    edges.set(name, e);
  }
  let long = 0;
  for (const [skin, cut, a, b] of edges.values()) if (skin && cut) long += Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  return long;
}

/** How many pairs of triangles pass through each other, counted as the mesh check counts them: points at one place are one, and what rounding alone makes is none. */
function through(mesh: TriMesh): number {
  const { positions, indices } = connect(mesh), least = 4 * roundingOf(positions);
  return crossings(positions, indices).filter((c) => c.depthMm > least).length;
}

// Lead, 2026-12-28: a plain ball with a cap whose edge goes up and down, cut straight off, has a row of small teeth along the skin edge,
// about one per triangle of the ball. Here the ball is smaller so that the cut takes less than a minute.
describe('a cap cut straight off a ball, with a flat face behind it', () => {
  it('has the teeth along its edge pressed in on both parts, which stay closed and get no triangles that pass through each other', async () => {
    const engine = await loadEngine(), ball = connect(sphere(15, 48)), middle = (t: number, k: number): number => [0, 1, 2].reduce((s, c) => s + ball.positions[3 * ball.indices[3 * t + c]! + k]! / 3, 0);
    const cap = Uint8Array.from({ length: ball.indices.length / 3 }, (_, t) => Number(middle(t, 2) > 3 + 2 * Math.sin(3 * Math.atan2(middle(t, 1), middle(t, 0)))));
    const { parts } = cutPull(engine, ball, cap, { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm, flat: splitterDefaults.pullFlat }), even = trueSeams(parts, ball, splitterDefaults.byHand.seamAfter);
    expect(parts).toHaveLength(2);
    // Teeth make a seam longer than its line: 98.5 mm on both parts as cut, 95.3 mm with them pressed in.
    parts.forEach((part, k) => {
      const before = seamLong(part.mesh), after = seamLong(even[k]!.mesh);
      expect(before).toBeGreaterThan(97);
      expect(before - after).toBeGreaterThan(2);
      expect(sealed(even[k]!.mesh)).toBe(true);
      // The cut leaves splinters a hundredth of a mm wide along the seam, cut face under skin. Carried sideways with the seam while the skin
      // beside them is laid back onto the ball, they came to stand through it by a hair: 119 and 130 pairs here, none as cut.
      expect(through(part.mesh)).toBe(0);
      expect(through(even[k]!.mesh)).toBe(0);
    });
  }, 300_000);
});

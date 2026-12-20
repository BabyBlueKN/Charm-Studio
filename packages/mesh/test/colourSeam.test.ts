/** The seam of a cut along a painted edge: a round patch on a ball, painted triangle by triangle, so that its edge is a line of steps. */
import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, cutColours, cutObject, loadEngine, packChoice, triangleArea, volume, type Engine, type ObjectPart, type TriMesh } from '../src/index';
import { sphere } from './shapes';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const R = 20, unit = (a: readonly number[]): number[] => a.map((v) => v / Math.hypot(...a)), AXIS = unit([1, 0.3, 0.2]);
/** How far round the ball from an axis a point lies, as an angle. */
const from = (c: readonly number[], axis: readonly number[]): number => Math.acos(Math.max(-1, Math.min(1, (c[0]! * axis[0]! + c[1]! * axis[1]! + c[2]! * axis[2]!) / Math.hypot(...c))));
const middle = ({ positions: p, indices: x }: TriMesh, t: number): number[] => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3);
/** The triangles whose middle lies within `angle` of the axis. */
const patch = (m: TriMesh, angle: number, axis = AXIS): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(from(middle(m, t), axis) < angle));
const point = (m: TriMesh, i: number): number[] => [m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!];

/** The seam as it shows on the outside of a part: the edges between its skin and the face made by the cut. */
function seamOf(part: Local): [number[], number[]][] {
  const kinds = new Map<string, number>(), ends = new Map<string, [number[], number[]]>();
  part.source.forEach((s, t) => {
    for (let k = 0; k < 3; k++) {
      const a = point(part, part.indices[3 * t + k]!), b = point(part, part.indices[3 * t + ((k + 1) % 3)]!), key = [a.join(), b.join()].sort().join('|');
      kinds.set(key, (kinds.get(key) ?? 0) | (s === -1 ? 2 : 1));
      ends.set(key, [a, b]);
    }
  });
  return [...kinds].flatMap(([key, kind]) => (kind === 3 ? [ends.get(key)!] : []));
}
/** How rough a seam is against the circle that was meant: its length, and how far its points lie from the circle, weighted by length. */
function roughness(part: Local, angle: number): { lengthMm: number; maxMm: number; rmsMm: number } {
  let lengthMm = 0, maxMm = 0, squares = 0;
  for (const [a, b] of seamOf(part)) {
    const l = Math.hypot(...a.map((v, k) => v - b[k]!));
    lengthMm += l;
    for (const q of [a, b]) {
      const off = Math.abs(R * (from(q, AXIS) - angle));
      maxMm = Math.max(maxMm, off);
      squares += (off * off * l) / 2;
    }
  }
  return { lengthMm, maxMm, rmsMm: Math.sqrt(squares / lengthMm) };
}
/** The edge of the choice on the model, and the longest side of a triangle at it. */
function edgeOf(m: TriMesh, on: Uint8Array): { lines: [number[], number[]][]; longestMm: number } {
  const first = new Map<string, number>(), lines: [number[], number[]][] = [];
  let longestMm = 0;
  on.forEach((yes, t) => {
    for (let k = 0; k < 3; k++) {
      const a = point(m, m.indices[3 * t + k]!), b = point(m, m.indices[3 * t + ((k + 1) % 3)]!), key = [a.join(), b.join()].sort().join('|'), other = first.get(key);
      if (other === undefined) first.set(key, t);
      else if (on[other] !== yes) lines.push([a, b]);
    }
  });
  on.forEach((_, t) => {
    const c = [0, 1, 2].map((k) => point(m, m.indices[3 * t + k]!));
    if (!c.some((q) => lines.some(([a, b]) => a.join() === q.join() || b.join() === q.join()))) return;
    for (let k = 0; k < 3; k++) longestMm = Math.max(longestMm, Math.hypot(...c[k]!.map((v, i) => v - c[(k + 1) % 3]![i]!)));
  });
  return { lines, longestMm };
}
const toLine = (q: number[], [a, b]: [number[], number[]]): number => {
  const d = b.map((v, k) => v - a[k]!), w = q.map((v, k) => v - a[k]!), s = Math.max(0, Math.min(1, (w[0]! * d[0]! + w[1]! * d[1]! + w[2]! * d[2]!) / (d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2)));
  return Math.hypot(...w.map((v, k) => v - s * d[k]!));
};
/** Skin on the wrong part: of the patch on the rest, and of the rest on the patch, mm2. */
function slivers(parts: readonly ObjectPart[], on: Uint8Array): number {
  let area = 0;
  for (const { mesh, chosen } of parts) mesh.source.forEach((s, t) => { if (s >= 0 && (on[s] === 1) !== chosen) area += triangleArea(mesh.positions, mesh.indices, t); });
  return area;
}
const solid = (m: TriMesh) => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** Closed parts that make up the model again and do not run into each other. */
function expectSound(m: Local, parts: readonly ObjectPart[]): void {
  for (const p of parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
  expect(Math.abs(parts.reduce((sum, p) => sum + p.volumeMm3, 0) - volume(m))).toBeLessThan(1e-3 * volume(m));
  const solids = parts.map((p) => solid(p.mesh));
  for (let i = 0; i < solids.length; i++) for (let k = i + 1; k < solids.length; k++) {
    const both = solids[i]!.intersect(solids[k]!);
    expect(both.volume()).toBeLessThan(0.05);
    both.delete();
  }
  for (const s of solids) s.delete();
}

describe('a smooth seam', () => {
  // 2,208 triangles with sides of about 2.6 mm; the patch has 137 of them. Then 5,040 triangles, and a patch of 53: small enough that the edge was never smoothed before.
  it.each([[24, 0.6], [36, 0.25]] as const)('follows the round edge of a patch on a ball of %i rows, not the steps of its triangles', (rows, angle) => {
    const m = connect(sphere(R, rows)), on = patch(m, angle), round = 2 * Math.PI * R * Math.sin(angle);
    const steps = cutObject(engine, m, on).parts, tries: number[] = [], smooth = cutObject(engine, m, on, (stage, attempt) => { if (stage === 'shaping') tries.push(attempt); }, null, true).parts;
    const before = roughness(steps[0]!.mesh, angle), after = roughness(smooth[0]!.mesh, angle);
    // The steps make the seam a quarter longer than the circle and more; smooth it is as long as the circle.
    expect(before.lengthMm).toBeGreaterThan(1.25 * round);
    expect(after.lengthMm).toBeGreaterThan(0.97 * round);
    expect(after.lengthMm).toBeLessThan(1.04 * round);
    expect(after.rmsMm).toBeLessThan(0.6 * before.rmsMm);
    expect(after.maxMm).toBeLessThan(0.6 * before.maxMm);
    // It was cut that way at the first try, not as a way out.
    expect(tries).toEqual([1]);
    expect(smooth).toHaveLength(2);
    expectSound(m, smooth);
    // Never more than a triangle from the edge that was chosen.
    const { lines, longestMm } = edgeOf(m, on);
    for (const [a, b] of seamOf(smooth[0]!.mesh)) for (const q of [a, b]) expect(Math.min(...lines.map((l) => toLine(q, l)))).toBeLessThan(longestMm);
    // Triangles keep the colour they had, so where the line cuts a step off, a sliver of the other colour stays: a little of the patch in all.
    const all = on.reduce((sum, yes, t) => sum + (yes ? triangleArea(m.positions, m.indices, t) : 0), 0);
    expect(slivers(smooth, on)).toBeLessThan(0.15 * all);
    expect(smooth.every((p) => p.mesh.source.every((s) => s >= -1 && s < on.length))).toBe(true);
  });

  it('gives the same parts every time', () => {
    const m = connect(sphere(R, 24)), on = patch(m, 0.6), a = cutObject(engine, m, on, undefined, null, true).parts, b = cutObject(engine, m, on, undefined, null, true).parts;
    expect(b.map((p) => [...p.mesh.positions])).toEqual(a.map((p) => [...p.mesh.positions]));
    expect(b.map((p) => [...p.mesh.indices])).toEqual(a.map((p) => [...p.mesh.indices]));
  });

  it('leaves a seam that was smooth already where it was', () => {
    // A cap whose edge runs along a row of the ball: there are no steps to take out.
    const m = connect(sphere(R, 24)), on = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(middle(m, t)[2]! > 12));
    const steps = cutObject(engine, m, on).parts, smooth = cutObject(engine, m, on, undefined, null, true).parts;
    const heights = (parts: readonly ObjectPart[]): number[] => seamOf(parts[0]!.mesh).flatMap(([a, b]) => [a[2]!, b[2]!]), length = (parts: readonly ObjectPart[]): number => seamOf(parts[0]!.mesh).reduce((sum, [a, b]) => sum + Math.hypot(...a.map((v, k) => v - b[k]!)), 0);
    const row = heights(steps), now = heights(smooth);
    // As level as it was: the cut itself is worked out to about a tenth of a millimetre.
    expect(Math.abs(Math.max(...now) - Math.max(...row))).toBeLessThan(0.02);
    expect(Math.abs(Math.min(...now) - Math.min(...row))).toBeLessThan(0.02);
    expect(Math.abs(length(smooth) - length(steps))).toBeLessThan(0.005 * length(steps));
    expectSound(m, smooth);
  });

  it('cuts as before where a smooth line would change what was chosen', () => {
    // One triangle wide: a quarter of one row around the ball, and a patch of ten triangles.
    const m = connect(sphere(R, 24)), row = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => { const c = middle(m, t); return Number(c[2]! > 2.7 && c[2]! < 5 && c[0]! > 0 && c[1]! > 0); });
    for (const on of [row, patch(connect(sphere(R, 36)), 0.1)]) {
      const of = on === row ? m : connect(sphere(R, 36)), steps = cutObject(engine, of, on).parts, smooth = cutObject(engine, of, on, undefined, null, true).parts;
      expect(smooth.map((p) => [...p.mesh.positions])).toEqual(steps.map((p) => [...p.mesh.positions]));
      expectSound(of, smooth);
    }
  });

  it('splits three colours along smooth seams', () => {
    const m = connect(sphere(R, 36)), second = unit([-1, 0.5, 0.4]), masks = [patch(m, 0.5), patch(m, 0.3, second)];
    const parts = cutColours(engine, m, masks.map((on) => packChoice(m, on)), undefined, undefined, true);
    expect(parts).toHaveLength(3);
    expectSound(m, parts);
    expect(roughness(parts[1]!.mesh, 0.5).lengthMm).toBeLessThan(1.04 * 2 * Math.PI * R * Math.sin(0.5));
  });

  it('takes no longer on 400,000 triangles in three colours', () => {
    const m = connect(sphere(R, 316)), masks = [patch(m, 0.7), patch(m, 0.5, unit([-1, 0.5, 0.4]))].map((on) => packChoice(m, on));
    const timed = (smooth: boolean): [number, ObjectPart[]] => { const start = performance.now(), parts = cutColours(engine, m, masks, undefined, undefined, smooth); return [performance.now() - start, parts]; };
    const [before] = timed(false), [after, parts] = timed(true);
    expect(m.indices.length / 3).toBeGreaterThan(390000);
    expect(parts).toHaveLength(3);
    for (const p of parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
    expect(after).toBeLessThan(1.25 * before);
  }, 240000);
});

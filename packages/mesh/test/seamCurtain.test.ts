// The even line laid on skin with relief: by a curtain that hangs from the line (`curtainMm`), not by every point's own facing.
import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { evenSeam } from '../src/index';

type Skin = Parameters<typeof evenSeam>[0];

/** A sheet of skin with strands 1.2 mm apart and 0.5 mm high, as hair has them, and a round patch chosen on it by whole triangles. */
function strands(): { mesh: Skin; on: Uint8Array } {
  const n = 80, step = 0.2, positions: number[] = [], indices: number[] = [], high = (x: number): number => 0.25 * Math.sin((2 * Math.PI * x) / 1.2);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i - n / 2) * step, y = (j - n / 2) * step; positions.push(x, y, high(x)); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; indices.push(a, b, d, a, d, c); }
  const p = Float32Array.from(positions), x = Uint32Array.from(indices), on = Uint8Array.from({ length: x.length / 3 }, (_, t) => Number(Math.hypot(...[0, 1].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3)) < 4.5));
  return { mesh: { positions: p, indices: x, source: Int32Array.from({ length: x.length / 3 }, (_, t) => t) }, on };
}
/** How far the edge of the choice lies beside the ring it was laid on, seen from above: the middles of its edges, mm. */
function beside(mesh: Pick<Skin, 'positions' | 'indices'>, on: Uint8Array, line: readonly (readonly number[])[]): number[] {
  const { positions: p, indices: x } = mesh, sides = new Map<number, number>(), points = p.length / 3, off: number[] = [];
  for (let t = 0; t < on.length; t++) for (let k = 0; k < 3; k++) { const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, key = Math.min(a, b) * points + Math.max(a, b); sides.set(key, (sides.get(key) ?? 0) | (on[t] ? 1 : 2)); }
  for (const [key, both] of sides) {
    if (both !== 3) continue;
    const a = Math.floor(key / points), b = key % points, q = [(p[3 * a]! + p[3 * b]!) / 2, (p[3 * a + 1]! + p[3 * b + 1]!) / 2];
    let least = Infinity;
    for (let i = 0; i < line.length; i++) { const u = line[i]!, v = line[(i + 1) % line.length]!, d = [v[0]! - u[0]!, v[1]! - u[1]!], f = Math.max(0, Math.min(1, ((q[0]! - u[0]!) * d[0]! + (q[1]! - u[1]!) * d[1]!) / (d[0]! ** 2 + d[1]! ** 2 || 1))); least = Math.min(least, Math.hypot(q[0]! - u[0]! - f * d[0]!, q[1]! - u[1]! - f * d[1]!)); }
    off.push(least);
  }
  return off.sort((a, b) => a - b);
}

describe('the even line on skin with strands', () => {
  it('is laid where a curtain hung from it meets the skin: the edge lies on the line as seen from outside, not beside it by the strands', () => {
    const { mesh, on } = strands(), plain = evenSeam(mesh, on, splitterDefaults.evenSeam)!, hung = evenSeam(mesh, on, { ...splitterDefaults.evenSeam, ...splitterDefaults.byHand.line })!;
    expect(plain && hung).toBeTruthy();
    const before = beside(plain.mesh, plain.on, plain.lines[0]!.points), after = beside(hung.mesh, hung.on, hung.lines[0]!.points);
    // By every point's own facing the strands push the edge off the line.
    expect(before.at(-1)!).toBeGreaterThan(0.1);
    expect(after.at(-1)!).toBeLessThan(0.05);
    // The line itself is the same: only where it is laid on the skin changes.
    expect(hung.lines[0]!.points).toEqual(plain.lines[0]!.points);
  });
  it('and without the size nothing changes', () => {
    const { mesh, on } = strands(), a = evenSeam(mesh, on, splitterDefaults.evenSeam)!, b = evenSeam(mesh, on, { ...splitterDefaults.evenSeam, curtainMm: 0 })!;
    expect(b.mesh.positions).toEqual(a.mesh.positions);
    expect(b.on).toEqual(a.on);
  });
});

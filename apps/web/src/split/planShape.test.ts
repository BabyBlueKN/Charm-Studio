// Lead review of CX-37, finding 5: every click while a planned part is changed shows the plan again. Timed here at the size of the owner's models.
import { describe, expect, it } from 'vitest';
import { packChoice, triangleArea } from '@charm-studio/mesh';
import { PLAN_TINTS, planShape } from './planShape';

/** A sheet of `n` by `n` squares, two triangles each, with each triangle its own triangle of the file. */
function sheet(n: number) {
  const positions = new Float32Array(3 * (n + 1) * (n + 1)), indices = new Uint32Array(6 * n * n);
  for (let j = 0, v = 0; j <= n; j++) for (let i = 0; i <= n; i++, v += 3) positions.set([i * 0.5, j * 0.5, 0], v);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 6) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    indices.set([a, b, d, a, d, c], k);
  }
  return { positions, indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => t) };
}

describe('the plan as it is shown', () => {
  it('shows the whole of a part that is pointed at, also what an earlier part has', () => {
    const mesh = sheet(4), count = mesh.indices.length / 3, half = (n: number): string => packChoice(mesh, Uint8Array.from({ length: count }, (_, t) => Number(t < n)));
    const objects = [half(8), half(16)], red = PLAN_TINTS[1]!.map((v) => (v / 255) ** 2.2), own = (q: { tint: Float32Array }): number => { let n = 0; for (let i = 0; i < q.tint.length; i += 9) if (red.every((v, k) => Math.abs(v - q.tint[i + k]!) < 1e-4)) n++; return n; };
    expect(own(planShape(mesh, objects, PLAN_TINTS, 1))).toBe(8);
    expect(own(planShape(mesh, objects, PLAN_TINTS, 1, true))).toBe(16);
  });

  it('shows a part that ends at a drawn line smooth there, with no skin lost, and all else as it is', () => {
    const n = 60, mesh = sheet(n), count = mesh.indices.length / 3, middle = (t: number, a: number): number => [0, 1, 2].reduce((s, k) => s + mesh.positions[3 * mesh.indices[3 * t + k]! + a]!, 0) / 3;
    const pack = (is: (x: number, y: number) => boolean): string => packChoice(mesh, Uint8Array.from({ length: count }, (_, t) => Number(is(middle(t, 0), middle(t, 1)))));
    // A slanted line between two parts, and a third part, a round spot, that lies on it and is cut first.
    const slope = 0.37, above = (x: number, y: number): boolean => y > 8 + slope * x, objects = [pack((x, y) => Math.hypot(x - 24, y - 17) < 2), pack((x, y) => above(x, y) && y < 25), pack((x, y) => !above(x, y))];
    const most = (q: Float32Array): number => { let m = 0; for (let i = 0; i < q.length; i += 3) if (q[i]! > 3 && q[i]! < 18 && q[i + 1]! > 1 && q[i + 1]! < 20) m = Math.max(m, Math.abs(q[i + 1]! - 8 - slope * q[i]!) / Math.hypot(1, slope)); return m; };
    const size = (q: { positions: Float32Array; tint: Float32Array }): number[] => {
      const by = new Map<string, number>();
      for (let t = 0; t < q.positions.length / 9; t++) { const c = q.tint.slice(9 * t, 9 * t + 3).join(); by.set(c, (by.get(c) ?? 0) + triangleArea(q.positions, Uint32Array.of(0, 1, 2).map((k) => 3 * t + k), 0)); }
      return [...by.values()];
    }, sum = (l: number[]): number => l.reduce((a, v) => a + v, 0);
    for (const lit of [undefined, 1, [1, 2], [2, -1]]) {
      const was = planShape(mesh, objects, PLAN_TINTS, lit), now = planShape(mesh, objects, PLAN_TINTS, lit, false, [1]);
      expect(most(was.edge)).toBeGreaterThan(0.2);
      expect(most(now.edge)).toBeLessThan(0.1);
      expect(sum(size(now))).toBeCloseTo(sum(size(was)), 2);
      size(was).sort((a, b) => a - b).forEach((v, i) => expect(Math.abs(size(now).sort((a, b) => a - b)[i]! - v)).toBeLessThan(4));
      expect(now.tint.length).toBe(now.positions.length);
      expect(now.indices.length * 3).toBe(now.positions.length);
    }
    // The whole of one pointed at: the spot that lies on it is there too, as without the line.
    const whole = (lined: number[]): number => Math.max(...size(planShape(mesh, objects.map((o, i) => (i ? o : pack((x, y) => Math.hypot(x - 10, y - 20) < 2))), PLAN_TINTS, 1, true, lined)));
    expect(Math.abs(whole([1]) - whole([]))).toBeLessThan(4);
    // A blank one has no line, and without one all is as before.
    expect(planShape(mesh, ['', objects[2]!], PLAN_TINTS, undefined, false, [0])).toEqual(planShape(mesh, ['', objects[2]!]));
  });

  it('shows the plan of a model of 400 000 triangles in well under a second a click, with the edge of the part being changed', () => {
    const n = 448, mesh = sheet(n), count = mesh.indices.length / 3;
    expect(count).toBe(401408);
    // Ten parts, bands across the sheet; the first and second overlap, and the third is blank.
    const objects = Array.from({ length: 10 }, (_, i) => (i === 2 ? '' : packChoice(mesh, Uint8Array.from({ length: count }, (_, t) => Number(Math.floor(t / (2 * n)) % 40 >= 4 * i && Math.floor(t / (2 * n)) % 40 < 4 * i + (i ? 4 : 6))))));
    const first = performance.now(), all = planShape(mesh, objects, PLAN_TINTS), firstMs = performance.now() - first;
    const times: number[] = [];
    let one = all;
    for (let k = 0; k < 5; k++) {
      const start = performance.now();
      one = planShape(mesh, objects, PLAN_TINTS, 1);
      times.push(performance.now() - start);
    }
    const clickMs = Math.min(...times);
    console.log(`plan shown, 401,408 triangles, 9 parts: first ${Math.round(firstMs)} ms, then ${Math.round(clickMs)} ms a click`);
    // Every triangle in a part shown once, with its colour: those of the second part where the first has them already go with the first.
    const band = (t: number): number => Math.floor(t / (2 * n)) % 40, inAny = Array.from({ length: count }, (_, t) => t).filter((t) => band(t) < 8 || band(t) >= 12).length;
    expect(all.positions.length / 9).toBe(inAny);
    expect(one.positions.length / 9).toBe(inAny);
    expect(all.tint.length).toBe(all.positions.length);
    expect(one.edge.length).toBeGreaterThan(0);
    expect(one.edge.length).toBeLessThan(all.edge.length);
    expect(clickMs).toBeLessThan(750);
  }, 60000);
});

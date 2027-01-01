/** The seam of a cut along a painted edge: a round patch on a ball, painted triangle by triangle, so that its edge is a line of steps. */
import { beforeAll, describe, expect, it } from 'vitest';
import { checkCut, checkMesh, findPlaces, cleanSplit, clearKeeps, connect, cutColours, cutObject, loadEngine, packChoice, painted, triangleArea, volume, type CleanSizes, type Engine, type ObjectPart, type TriMesh } from '../src/index';
import { box, sphere } from './shapes';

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
  for (const { mesh, chosen } of parts) painted(mesh).source.forEach((s, t) => { if (s >= 0 && (on[s] === 1) !== chosen) area += triangleArea(mesh.positions, mesh.indices, t); });
  return area;
}
/** Skin on all parts that shows as chosen (1) or as the rest (0), mm2. */
function shown(parts: readonly ObjectPart[], on: Uint8Array, yes: number): number {
  let area = 0;
  for (const { mesh } of parts) painted(mesh).source.forEach((s, t) => { if (s >= 0 && on[s] === yes) area += triangleArea(mesh.positions, mesh.indices, t); });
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
    // The skin on each side of the seam shows the colour of its part: no sliver of the other colour between the steps and the line. Along
    // the steps, as before, the cut leaves some.
    expect(slivers(steps, on)).toBeGreaterThan(0.3);
    expect(slivers(smooth, on)).toBe(0);
    expect(smooth.every((p) => painted(p.mesh).source.every((s) => s >= -1 && s < on.length))).toBe(true);
    // What a piece of skin is shown as is the triangle it lies on, or one beside it, no further than two triangles away.
    for (const { mesh } of smooth) painted(mesh).source.forEach((s, t) => {
      if (s >= 0) expect(Math.hypot(...middle(mesh, t).map((v, k) => v - middle(m, s)[k]!))).toBeLessThan(2 * longestMm);
    });
    // And all of the skin is still there, each colour with the area that was painted, but for what the line moved.
    const inColour = (yes: number): number => on.reduce((sum, v, t) => sum + (v === yes ? triangleArea(m.positions, m.indices, t) : 0), 0);
    expect(Math.abs(shown(smooth, on, 1) - inColour(1))).toBeLessThan(0.02 * inColour(1));
    expect(Math.abs(shown(smooth, on, 0) - inColour(0))).toBeLessThan(0.02 * inColour(1));
  });

  it('gives the same parts every time', () => {
    const m = connect(sphere(R, 24)), on = patch(m, 0.6), a = cutObject(engine, m, on, undefined, null, true).parts, b = cutObject(engine, m, on, undefined, null, true).parts;
    expect(b.map((p) => [...p.mesh.positions])).toEqual(a.map((p) => [...p.mesh.positions]));
    expect(b.map((p) => [...p.mesh.indices])).toEqual(a.map((p) => [...p.mesh.indices]));
    // With the same colours: a split made again from what was kept shows as it did.
    expect(b.map((p) => [...p.mesh.source])).toEqual(a.map((p) => [...p.mesh.source]));
    expect(a.some((p) => p.mesh.shown)).toBe(true);
    expect(b.map((p) => [...painted(p.mesh).source])).toEqual(a.map((p) => [...painted(p.mesh).source]));
  });

  // CX-35e review 1, finding 7: what a piece is shown as is kept apart from where it lies, so the checks of the cut still hold for
  // the parts as they are handed back.
  it('hands back parts that pass the checks of the cut again, with what they are shown as beside where they lie', () => {
    const m = connect(sphere(R, 24)), on = patch(m, 0.6), smooth = cutObject(engine, m, on, undefined, null, true).parts;
    const again = checkCut(m, smooth.map((p) => p.mesh), null, false);
    expect(again.failed).toEqual([]);
    expect(again.passed).toBe(true);
    // Where each piece lies is the triangle it was cut from: its middle lies on it.
    const x = m.indices, dot = (q: number[], r: number[]): number => q[0]! * r[0]! + q[1]! * r[1]! + q[2]! * r[2]!;
    let moved = 0;
    for (const { mesh } of smooth) {
      expect(mesh.shown).toHaveLength(mesh.source.length);
      mesh.source.forEach((s, t) => {
        if (s < 0) return expect(mesh.shown![t]).toBe(-1);
        const c = middle(mesh, t), a = point(m, x[3 * s]!), u = point(m, x[3 * s + 1]!).map((v, k) => v - a[k]!), w = point(m, x[3 * s + 2]!).map((v, k) => v - a[k]!), d = c.map((v, k) => v - a[k]!);
        const det = dot(u, u) * dot(w, w) - dot(u, w) ** 2, g = (dot(d, u) * dot(w, w) - dot(d, w) * dot(u, w)) / det, h = (dot(d, w) * dot(u, u) - dot(d, u) * dot(u, w)) / det;
        expect(Math.min(g, h, 1 - g - h)).toBeGreaterThan(-1e-3);
        if (mesh.shown![t] !== s) moved++;
      });
    }
    // And some are shown as another triangle: the colours of before, by `painted`.
    expect(moved).toBeGreaterThan(50);
    expect(slivers(smooth, on)).toBe(0);
    // Without a smooth seam nothing is shown otherwise, and nothing says so.
    expect(cutObject(engine, m, on).parts.every((p) => p.mesh.shown === undefined)).toBe(true);
  });

  it('shows nothing otherwise when the seam is not asked to be smooth', () => {
    // Every piece of skin is still shown as the triangle it was cut from: it lies on it.
    const m = connect(sphere(R, 24)), on = patch(m, 0.6), x = m.indices;
    for (const { mesh } of cutObject(engine, m, on).parts) mesh.source.forEach((s, t) => {
      if (s < 0) return;
      const c = middle(mesh, t), a = point(m, x[3 * s]!), u = point(m, x[3 * s + 1]!).map((v, k) => v - a[k]!), w = point(m, x[3 * s + 2]!).map((v, k) => v - a[k]!), d = c.map((v, k) => v - a[k]!);
      const dot = (q: number[], r: number[]): number => q[0]! * r[0]! + q[1]! * r[1]! + q[2]! * r[2]!, det = dot(u, u) * dot(w, w) - dot(u, w) ** 2, g = (dot(d, u) * dot(w, w) - dot(d, w) * dot(u, w)) / det, h = (dot(d, w) * dot(u, u) - dot(d, u) * dot(u, w)) / det;
      expect(Math.min(g, h, 1 - g - h)).toBeGreaterThan(-1e-3);
    });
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
      // CX-35e review 1, finding 8: the same triangles too, and each shown as the same: nothing is shown otherwise where the steps stay.
      expect(smooth.map((p) => [...p.mesh.indices])).toEqual(steps.map((p) => [...p.mesh.indices]));
      expect(smooth.map((p) => [...p.mesh.source])).toEqual(steps.map((p) => [...p.mesh.source]));
      expect(smooth.map((p) => [...painted(p.mesh).source])).toEqual(steps.map((p) => [...p.mesh.source]));
      expectSound(of, smooth);
    }
  });

  // CX-35e review 1, finding 8: one large patch whose seam is made smooth and one small one that keeps its steps, chosen together.
  it('shows the skin around a small patch that keeps its steps as without a smooth seam, beside a large one that is made smooth', () => {
    const m = connect(sphere(R, 36)), far = unit([-1, -0.4, 0.3]), large = patch(m, 0.5), small = patch(m, 0.1, far), on = Uint8Array.from(large, (v, t) => v | small[t]!);
    expect(small.reduce((n, v) => n + v, 0)).toBeLessThan(20);
    const steps = cutObject(engine, m, on).parts, smooth = cutObject(engine, m, on, undefined, null, true).parts;
    expectSound(m, smooth);
    // Around the small patch (within 4 mm of its rim): every triangle of every part, by the part it is on, what it lies on and what it
    // is shown as: how many there are of each and their area. And the points: the same places. The cutter is worked out for the whole
    // choice at once, so the numbers differ a little: points by less than 0.001 mm.
    const near = (mesh: TriMesh, t: number): boolean => from(middle(mesh, t), far) < 0.1 + 4 / R;
    const around = (parts: readonly ObjectPart[]): Map<string, [number, number]> => {
      const all = new Map<string, [number, number]>();
      for (const { mesh, chosen } of parts) {
        const as = painted(mesh).source;
        mesh.source.forEach((lies, t) => {
          if (!near(mesh, t)) return;
          const key = `${chosen} lies ${lies} shown ${as[t]}`, sum = all.get(key) ?? [0, 0];
          all.set(key, [sum[0] + 1, sum[1] + triangleArea(mesh.positions, mesh.indices, t)]);
        });
      }
      return all;
    };
    const corners = (parts: readonly ObjectPart[]): number[][] => parts.flatMap(({ mesh }) => [...mesh.source.keys()].filter((t) => near(mesh, t)).flatMap((t) => [0, 1, 2].map((k) => point(mesh, mesh.indices[3 * t + k]!))));
    const plain = around(steps), now = around(smooth), were = corners(steps);
    expect(plain.size).toBeGreaterThan(40);
    expect([...now.keys()].sort()).toEqual([...plain.keys()].sort());
    for (const [key, [count, area]] of plain) {
      expect(now.get(key)![0]).toBe(count);
      expect(Math.abs(now.get(key)![1] - area)).toBeLessThan(2e-3);
    }
    // Skin shown as a triangle of the other side is there, as the steps leave it: nothing was moved to its own side here.
    expect([...plain.keys()].some((key) => { const [, chosen, lies, shown] = /^(\w+) lies (-?\d+) shown (-?\d+)$/.exec(key)!; return lies === shown && +lies! >= 0 && (on[+lies!] === 1) !== (chosen === 'true'); })).toBe(true);
    for (const q of corners(smooth)) expect(Math.min(...were.map((w) => Math.hypot(q[0]! - w[0]!, q[1]! - w[1]!, q[2]! - w[2]!)))).toBeLessThan(1e-3);
    // The large patch is made smooth all the same, and shows no skin of the other colour; the small one has what the steps leave.
    expect(roughness({ ...smooth[0]!.mesh, indices: smooth[0]!.mesh.indices.filter((_, i) => from(middle(smooth[0]!.mesh, Math.floor(i / 3)), AXIS) < 1), source: smooth[0]!.mesh.source.filter((_, t) => from(middle(smooth[0]!.mesh, t), AXIS) < 1) }, 0.5).lengthMm).toBeLessThan(1.04 * 2 * Math.PI * R * Math.sin(0.5));
    const nearLarge = (parts: readonly ObjectPart[]): number => parts.reduce((sum, { mesh, chosen }) => sum + painted(mesh).source.reduce((n, s, t) => n + (s >= 0 && (on[s] === 1) !== chosen && from(middle(mesh, t), AXIS) < 1 ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0), 0);
    expect(nearLarge(steps)).toBeGreaterThan(0.1);
    expect(nearLarge(smooth)).toBe(0);
  });

  it('splits three colors along smooth seams', () => {
    const m = connect(sphere(R, 36)), second = unit([-1, 0.5, 0.4]), masks = [patch(m, 0.5), patch(m, 0.3, second)];
    const parts = cutColours(engine, m, masks.map((on) => packChoice(m, on)), undefined, undefined, true);
    expect(parts).toHaveLength(3);
    expectSound(m, parts);
    expect(roughness(parts[1]!.mesh, 0.5).lengthMm).toBeLessThan(1.04 * 2 * Math.PI * R * Math.sin(0.5));
    // Each part shows its own colour and no other: the rest first, then the colours as they were asked for.
    parts.forEach(({ mesh }, i) => painted(mesh).source.forEach((s, t) => {
      if (s >= 0 && masks.findIndex((on) => on[s]) + 1 !== i) throw new Error(`part ${i} shows triangle ${t} in the color of part ${masks.findIndex((on) => on[s]) + 1}`);
    }));
  });

  // CX-35e review 1, finding 3: the distance to a triangle was measured to the wrong points, so a piece could be shown as a triangle
  // millimetres away while one of its own side lay beside it.
  it('shows a piece of skin the seam moved as the nearest triangle of its own side, of all there are', () => {
    const sub = (a: number[], b: number[]): number[] => a.map((v, k) => v - b[k]!), dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    /** From a point to a triangle of the model, worked out here on its own: the nearest of its face, its three sides and its corners. */
    const far = (m: TriMesh, t: number, q: number[]): number => {
      const [a, b, c] = [0, 1, 2].map((k) => point(m, m.indices[3 * t + k]!)) as [number[], number[], number[]], u = sub(b, a), w = sub(c, a), d = sub(q, a);
      const det = dot(u, u) * dot(w, w) - dot(u, w) ** 2, g = (dot(d, u) * dot(w, w) - dot(d, w) * dot(u, w)) / det, h = (dot(d, w) * dot(u, u) - dot(d, u) * dot(u, w)) / det;
      if (g >= 0 && h >= 0 && g + h <= 1) return Math.hypot(...sub(d, u.map((v, k) => g * v + h * w[k]!)));
      return Math.min(toLine(q, [a, b]), toLine(q, [b, c]), toLine(q, [c, a]));
    };
    // The last one (CX-35e review 2): a patch beside the pole of the ball, where many thin triangles meet at one point, so that the
    // nearest triangle is not among the first that are reached from one triangle to the next.
    for (const [rows, angle, axis] of [[24, 0.6, AXIS], [36, 0.25, AXIS], [36, 0.3, unit([0.3, 0.1, 1])]] as const) {
      const m = connect(sphere(R, rows)), on = patch(m, angle, axis), smooth = cutObject(engine, m, on, undefined, null, true).parts, all = [...on.keys()];
      let moved = 0, worst = 0;
      for (const { mesh, chosen } of smooth) painted(mesh).source.forEach((s, t) => {
        if (s < 0) return;
        const c = middle(mesh, t), own = far(m, s, c);
        // Shown as the triangle it lies on: nothing was changed for it.
        if (own < 1e-3) return;
        moved++;
        expect((on[s] === 1) === chosen).toBe(true);
        const least = Math.min(...all.filter((o) => (on[o] === 1) === chosen).map((o) => far(m, o, c)));
        worst = Math.max(worst, own - least);
      });
      // Some skin was moved to the other side by the line, and each such piece is shown as the nearest there is, to a hundredth of a millimetre.
      expect(moved).toBeGreaterThan(50);
      expect(worst).toBeLessThan(0.01);
    }
  });

  // CX-35e review 1, finding 4: a face made by an earlier cut has no colour, and a later smooth seam beside it may not give it one.
  it('leaves the face of an earlier cut a cut face, where a later seam runs beside it', () => {
    // First the lower half of the ball, then a round patch on the upper half that reaches down to the face between the halves.
    const m = connect(sphere(R, 24)), lower = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(middle(m, t)[2]! < 0)), axis = unit([1, 0.2, 0.45]);
    const round = Uint8Array.from(patch(m, 0.6, axis), (v, t) => (lower[t] ? 0 : v)), masks = [lower, round].map((on) => packChoice(m, on));
    /** Skin shown as painted that lies on the flat face between the halves, away from its rim, mm2 and triangles. */
    const onFace = (parts: readonly ObjectPart[]): [number, number] => {
      let area = 0, count = 0;
      for (const { mesh } of parts) painted(mesh).source.forEach((s, t) => {
        const corners = [0, 1, 2].map((k) => point(mesh, mesh.indices[3 * t + k]!));
        if (s < 0 || !corners.every((q) => Math.abs(q[2]!) < 1e-3) || Math.hypot(...middle(mesh, t)) > R - 0.5) return;
        area += triangleArea(mesh.positions, mesh.indices, t);
        count++;
      });
      return [area, count];
    };
    const steps = cutColours(engine, m, masks), smooth = cutColours(engine, m, masks, undefined, undefined, true);
    expect(smooth).toHaveLength(3);
    // The patch does reach the face: its part has a piece of it.
    const flat = (p: ObjectPart): number => p.mesh.source.reduce((sum, s, t) => sum + (s < 0 && [0, 1, 2].every((k) => Math.abs(point(p.mesh, p.mesh.indices[3 * t + k]!)[2]!) < 1e-3) ? triangleArea(p.mesh.positions, p.mesh.indices, t) : 0), 0);
    expect(flat(smooth[2]!)).toBeGreaterThan(5);
    expect(onFace(steps)).toEqual([0, 0]);
    expect(onFace(smooth)).toEqual([0, 0]);
    expectSound(m, smooth);
  });

  const checkSpeed = (runs: [number, number][]) => {
    const ratio = Math.min(...runs.map(([, after]) => after)) / Math.min(...runs.map(([before]) => before));
    expect(ratio).toBeLessThan(1.25);
  };

  it('compares the best runs when two smooth cuts are noisy', () => {
    checkSpeed([[100, 126], [101, 128], [102, 120]]);
    expect(() => checkSpeed([[100, 125], [110, 130], [120, 135]])).toThrow();
  });

  it('takes no longer on 400,000 triangles in three colors', () => {
    const m = connect(sphere(R, 316)), masks = [patch(m, 0.7), patch(m, 0.5, unit([-1, 0.5, 0.4]))].map((on) => packChoice(m, on));
    // Alternate the order and use the fastest CPU time for each path.
    const timed = (smooth: boolean): [number, ObjectPart[]] => {
      const start = process.threadCpuUsage();
      const parts = cutColours(engine, m, masks, undefined, undefined, smooth);
      const { user, system } = process.threadCpuUsage(start);
      return [user + system, parts];
    };
    const pairs: [number, number][] = [];
    let parts: ObjectPart[] = [];
    for (let round = 0; round < 3; round++) {
      const smoothFirst = round % 2 === 1;
      const first = timed(smoothFirst), second = timed(!smoothFirst);
      const [plain, smooth] = smoothFirst ? [second, first] : [first, second];
      pairs.push([plain[0], smooth[0]]);
      parts = smooth[1];
    }
    expect(m.indices.length / 3).toBeGreaterThan(390000);
    expect(parts).toHaveLength(3);
    for (const p of parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
    checkSpeed(pairs);
    expect(() => checkSpeed(pairs.map(([before]) => [before, before * 1.4]))).toThrow();
  }, 240000);
});

describe('filling and connecting after a cut', () => {
  const SIZES: CleanSizes = { fill: true, kind: 'auto', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5] };
  /** A body with a strip on its belly that stands out a little: so wide, so long and so high, of triangles with sides so long. */
  const strip = (wide: number, long: number, high: number, edge: number): Local => {
    const body = engine.Manifold.sphere(1, 96).scale([18, 18, 30]), q = body.add(body.intersect(engine.Manifold.cube([40, wide, long], true).translate([20, 0, 0])).translate([high, 0, 0])).refineToLength(edge).getMesh();
    return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  };
  // Along the foot of the strip the seam runs a hair beside the crease, onto the skin of the body. Each of these left something without
  // thickness there before: the strip a film of skin, the rest a crack along the old seam, or a wall between two pieces of the slant. Then
  // nothing was filled and the strip got no connector. The first three with a smooth seam, the last without.
  it.each([[5, 30, 1.2, 1.5, true], [8, 36, 1.5, 1.5, true], [5, 30, 1.5, 1.5, true], [5, 30, 0.8, 1.2, false]] as const)('fills under a raised strip %i wide, %i long, %f high and connects it', (wide, long, high, edge, smooth) => {
    const m = strip(wide, long, high, edge), on = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => { const c = middle(m, t); return Number((c[0]! / 18) ** 2 + (c[1]! / 18) ** 2 + (c[2]! / 30) ** 2 > 1.004 && c[0]! > 0); });
    const cut = cutObject(engine, m, on, undefined, null, smooth).parts, clean = cleanSplit(engine, m, cut, SIZES);
    expect(clean.failed).toBeNull();
    expect(clean.parts.map((p) => p.filled)).toEqual([true, true]);
    expect(clean.parts[0]!.why).toBeNull();
    expect(clean.parts[0]!.connectors.map((c) => c.kind)).toEqual(['bars']);
    for (const p of clean.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
    // Together they are the model again, but for the gap around the connector, and do not run into each other.
    const solids = clean.parts.map((p) => solid(p.mesh)), both = solids[0]!.intersect(solids[1]!);
    expect(both.volume()).toBeLessThan(0.5);
    expect(clean.parts.reduce((sum, p) => sum + p.volumeMm3, 0)).toBeGreaterThan(volume(m) - 0.01 * volume(m));
    expect(clean.parts.reduce((sum, p) => sum + p.volumeMm3, 0)).toBeLessThan(volume(m) + 0.5);
    for (const q of [...solids, both]) q.delete();
  }, 60000);

  // CX-35e review 2, finding 3: what the rest gains under the strip reaches the skin along the seam, and came with the colour the
  // model had there: that of the strip, which the smooth seam had just taken off the rest.
  it('shows no skin of the other color after filling and connecting along a smooth seam, and the same when made again', () => {
    const m = strip(5, 30, 1.2, 1.5), on = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => { const c = middle(m, t); return Number((c[0]! / 18) ** 2 + (c[1]! / 18) ** 2 + (c[2]! / 30) ** 2 > 1.004 && c[0]! > 0); });
    const cut = cutObject(engine, m, on, undefined, null, true).parts;
    expect(slivers(cut, on)).toBe(0);
    /** Skin of each part that is shown as a triangle of the other side: how many triangles, and mm2. */
    const other = (parts: readonly ObjectPart[]): [number, number][] => parts.map(({ mesh, chosen }) => painted(mesh).source.reduce<[number, number]>(([n, a], s, t) => (s >= 0 && (on[s] === 1) !== chosen ? [n + 1, a + triangleArea(mesh.positions, mesh.indices, t)] : [n, a]), [0, 0]));
    const clean = cleanSplit(engine, m, cut, SIZES), again = cleanSplit(engine, m, cutObject(engine, m, on, undefined, null, true).parts, SIZES);
    expect(clean.parts.map((p) => p.filled)).toEqual([true, true]);
    expect(other(clean.parts)).toEqual([[0, 0], [0, 0]]);
    // Each part still has skin to show, in its own colour.
    for (const p of clean.parts) expect(p.mesh.source.filter((s) => s >= 0).length).toBeGreaterThan(100);
    expect(again.parts.map((p) => [...p.mesh.source])).toEqual(clean.parts.map((p) => [...p.mesh.source]));
    expect(again.parts.map((p) => [...p.mesh.positions])).toEqual(clean.parts.map((p) => [...p.mesh.positions]));
    // A split kept with cleanup 1 is made again as it was, with that skin.
    expect(other(cleanSplit(engine, m, cutObject(engine, m, on).parts, { ...SIZES, cleanup: 1 }).parts)[1]![0]).toBeGreaterThan(0);
  }, 90000);

  // CX-35e review 1, finding 1 (put right in CX-36, kept here as the reviewer found it): a connector standing apart from a thin part
  // was larger than the part, and was kept in its place.
  it('never hands on a connector in place of a thin part: three bands of a square rod', () => {
    const wide = 1.65, levels = [0, 10, 10.025, 10.275], positions = levels.flatMap((z) => [[0, 0], [wide, 0], [wide, wide], [0, wide]].flatMap(([x, y]) => [x!, y!, z])), indices = [0, 2, 1, 0, 3, 2, 12, 13, 14, 12, 14, 15];
    for (let l = 0; l < 3; l++) for (let k = 0; k < 4; k++) {
      const a = 4 * l + k, b = 4 * l + ((k + 1) % 4);
      indices.push(a, b, b + 4, a, b + 4, a + 4);
    }
    const m = connect({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }), band = (from: number, to: number): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(middle(m, t)[2]! > from && middle(m, t)[2]! >= 10 && middle(m, t)[2]! <= to));
    expect(checkMesh(engine, m).ready).toBe(true);
    const top = band(10.025, 11), masks = [top, band(9.99, 10.025)].map((on) => packChoice(m, on)), cut = cutColours(engine, m, masks);
    // The masks of the review's report.
    expect(masks).toEqual(['AgIQCA==', 'DAg=']);
    expect(cut).toHaveLength(3);
    // CX-35e review 2, finding 4: a split kept before these checks came out otherwise then (the connector in place of the top band:
    // 1.94 mm3, where the band has 0.68). Made again with cleanup 1 it is the band, and that it was held back by a newer check is said,
    // so that what was done to its parts afterwards is not done to other parts than it was made for.
    const again = cleanSplit(engine, m, cut, { ...SIZES, cleanup: 1 });
    expect(again.safer).toBe(true);
    expect(again.parts[1]!.volumeMm3).toBeCloseTo(0.680625, 3);
    // The step after it in the review's recipe, a straight cut 9 mm up, went through the connector that stood in for the band. The band
    // itself lies above it: there is nothing to cut there, which is why the steps after such a split are held back.
    expect(() => findPlaces(engine, again.parts[1]!.mesh, { normal: [0, 0, 1], point: [0, 0, 9] })).toThrow(/does not pass through/);
    expect(Math.min(...again.parts[1]!.mesh.positions.filter((_, i) => i % 3 === 2))).toBeGreaterThan(10);
    expect(cleanSplit(engine, m, cut, SIZES).safer).toBe(true);
    for (const fill of [true, false]) {
      const clean = cleanSplit(engine, m, cut, { ...SIZES, fill });
      // Whatever it did with them, each part is still where it was cut: nearly all of it lies in the part as cut.
      clean.parts.forEach((p, i) => {
        const was = solid(cut[i]!.mesh), now = solid(p.mesh), both = was.intersect(now);
        expect(both.volume()).toBeGreaterThan(0.9 * cut[i]!.volumeMm3);
        for (const q of [was, now, both]) q.delete();
        expect(checkMesh(engine, p.mesh).ready).toBe(true);
      });
    }
  }, 60000);

  // CX-35e review 1, finding 2: taking out triangles without size joined the two sides of a hollow thinner than a ten-thousandth of a
  // millimetre, anywhere in the part, and the hollow went. A hollow with more than 0.001 mm3 of space is meant to stay.
  it('keeps a hollow in the rest that is thinner than the triangles it takes out', () => {
    const outside = strip(8, 36, 1.5, 1.5), thin = 0.00006, room = box(10, 10, thin, -5, -5, -thin / 2), from = outside.positions.length / 3;
    // Turned inward: a closed space of 0.006 mm3 in the middle of the body.
    const inward = Array.from({ length: room.indices.length / 3 }, (_, t) => [room.indices[3 * t]!, room.indices[3 * t + 2]!, room.indices[3 * t + 1]!]).flat();
    const m = connect({ positions: Float32Array.from([...outside.positions, ...room.positions]), indices: Uint32Array.from([...outside.indices, ...inward.map((i) => i + from)]) });
    const on = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => { const c = middle(m, t); return Number((c[0]! / 18) ** 2 + (c[1]! / 18) ** 2 + (c[2]! / 30) ** 2 > 1.004 && c[0]! > 0); });
    /** The triangles of the hollow in a part, and the space they close (below zero: turned inward), mm3. */
    const hollow = (p: TriMesh): [number, number] => {
      let count = 0, space = 0;
      for (let t = 0; t < p.indices.length / 3; t++) {
        const [a, b, c] = [0, 1, 2].map((k) => point(p, p.indices[3 * t + k]!)) as [number[], number[], number[]];
        if (![a, b, c].every((q) => Math.abs(q[0]!) < 5.01 && Math.abs(q[1]!) < 5.01 && Math.abs(q[2]!) < 0.01)) continue;
        count++;
        space += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
      }
      return [count, space];
    };
    const cut = cutObject(engine, m, on, undefined, null, true).parts, rest = cut.find((p) => !p.chosen)!;
    expect(hollow(rest.mesh)[0]).toBe(12);
    const clean = cleanSplit(engine, m, cut, SIZES), [count, space] = hollow(clean.parts.find((p) => !p.chosen)!.mesh);
    expect(clean.failed).toBeNull();
    expect(count).toBe(12);
    expect(space).toBeLessThan(-0.0059);
    for (const p of clean.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
  }, 60000);

  // CX-35e review 1, finding 5: a split kept before the cleanup of 2026-12-20 is made again as it was then, so that the steps after it
  // land on the same triangles. This strip was left as cut then (measured on the code of before, by the reviewer and here).
  it('makes a split of before again as it was: cleanup 1 changes nothing that it did not change then', () => {
    const m = strip(5, 30, 0.8, 1.2), on = Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => { const c = middle(m, t); return Number((c[0]! / 18) ** 2 + (c[1]! / 18) ** 2 + (c[2]! / 30) ** 2 > 1.004 && c[0]! > 0); });
    const cut = cutObject(engine, m, on).parts, old = cleanSplit(engine, m, cut, { ...SIZES, cleanup: 1 }), now = cleanSplit(engine, m, cut, { ...SIZES, cleanup: 2 }), usual = cleanSplit(engine, m, cut, SIZES);
    // No newer check held anything back here: it is as it was.
    expect([old.safer, now.safer]).toEqual([false, false]);
    expect(old.parts.map((p) => p.filled)).toEqual([false, false]);
    expect(old.parts[0]!.connectors).toEqual([]);
    expect(old.parts[0]!.why).toBe('unsafe');
    expect(old.parts[0]!.volumeMm3).toBeCloseTo(232.547, 2);
    expect(old.parts[0]!.mesh.indices.length / 3).toBe(7430);
    // As cut: the very same triangles.
    expect(old.parts.map((p) => [...p.mesh.positions])).toEqual(cut.map((p) => [...p.mesh.positions]));
    expect(old.parts.map((p) => [...p.mesh.indices])).toEqual(cut.map((p) => [...p.mesh.indices]));
    // Made new, with or without saying so, it is filled and connected.
    for (const made of [now, usual]) {
      expect(made.parts.map((p) => p.filled)).toEqual([true, true]);
      expect(made.parts[0]!.connectors.map((c) => c.kind)).toEqual(['bars']);
    }
    expect(usual.parts.map((p) => [...p.mesh.positions])).toEqual(now.parts.map((p) => [...p.mesh.positions]));
  }, 90000);

  // CX-35e review 1, finding 6: an object cut clear of the rest made whole has to keep what any object must, not only nearly as much
  // as the one it stands in for.
  it('never takes an object cut clear of the rest that keeps less than half, or loses more than rounding', () => {
    // Half of 100 is kept: on the line it may stand in, a hair below it may not, though it is within 1 % of the other.
    expect(clearKeeps(100, [50], [50])).toBe(true);
    expect(clearKeeps(100, [50], [49.99])).toBe(false);
    expect(clearKeeps(100, [50], [49.6])).toBe(false);
    // Smaller by 1 % at most.
    expect(clearKeeps(100, [80], [79.2])).toBe(true);
    expect(clearKeeps(100, [80], [79.19])).toBe(false);
    // What breaks off it and stays with the rest counts too: no more of that than before, but for rounding.
    expect(clearKeeps(100, [80, 2], [80, 2.8])).toBe(true);
    expect(clearKeeps(100, [80, 2], [80, 1.5, 1.31])).toBe(false);
    expect(clearKeeps(100, [80], [])).toBe(false);
  });
});

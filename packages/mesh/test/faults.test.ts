/** Places whose colour looks wrong, and what puts them right (CX-81), on balls painted here by the triangle. */
import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { connect, faultMark, findFaults, healPaint, paintOnly, triangleArea, type HealSizes, type TriMesh, type Vec3 } from '../src/index';
import { sphere } from './shapes';

type Local = TriMesh & { source: Int32Array };
type Rgb = readonly [number, number, number];
const D = splitterDefaults, SIZES: HealSizes = { ...D.heal, lines: D.colourLines, picture: D.alongPicture, mostColours: D.filaments.most }, R = 20, DEEP = 0.03;
const BROWN: Rgb = [92, 45, 32], YELLOW: Rgb = [245, 205, 90], SHADE: Rgb = [60, 29, 21], SKIN: Rgb = [250, 202, 188], BLACK: Rgb = [15, 14, 18], WHITE: Rgb = [250, 250, 250];
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
const spot = (turn: number, up: number): Vec3 => [R * Math.cos(up) * Math.cos(turn), R * Math.cos(up) * Math.sin(turn), R * Math.sin(up)];
const from = (c: Vec3, q: Vec3): number => R * Math.acos(Math.min(1, (c[0] * q[0] + c[1] * q[1] + c[2] * q[2]) / (Math.hypot(...c) * Math.hypot(...q))));
const A = spot(1, 0.6), round = (q: Vec3, r: number, rgb: Rgb) => (c: Vec3): Rgb | null => (from(c, q) < r ? rgb : null);

/** Brown above, yellow below. `on` paints more, by the direction from the middle of the ball. */
function look(on: (c: Vec3) => Rgb | null, mesh: Local = connect(sphere(R, 80))) {
  const n = mesh.source.length, rgb = new Uint8Array(3 * n);
  for (let t = 0; t < n; t++) { const c = middle(mesh, t); rgb.set(on(c) ?? (c[2] < -5 ? YELLOW : BROWN), 3 * t); }
  const paint = healPaint({ positions: mesh.positions, indices: mesh.indices }, { rgb, mixed: null }, SIZES);
  return { mesh, paint, rgb, found: findFaults(mesh, paint, D.faults, DEEP) };
}
/** A ball with a groove round it at this height, mm. */
function grooved(high: number): Local {
  const ball = connect(sphere(R, 110)), p = ball.positions.slice();
  for (let v = 0; v < p.length; v += 3) { const s = 1 - (0.6 / R) * Math.exp(-(((p[v + 2]! - high) / 0.5) ** 2)); for (let k = 0; k < 3; k++) p[v + k]! *= s; }
  return { ...ball, positions: p };
}

describe('places whose colour looks wrong', () => {
  it('names a patch, from where it is seen, and no longer once it is put right', () => {
    const { mesh, paint, found } = look(round(A, 2.5, YELLOW));
    expect(found.map((f) => f.kind)).toEqual(['patch']);
    const f = found[0]!;
    expect(from(f.at, A)).toBeLessThan(2.6);
    expect((f.way[0] * f.at[0] + f.way[1] * f.at[1] + f.way[2] * f.at[2]) / R).toBeGreaterThan(0.8);
    const r = paintOnly(mesh, faultMark(mesh, f));
    if (!r.ok) throw new Error(r.why);
    expect(findFaults(r.mesh, paint, D.faults, DEEP)).toEqual([]);
  });
  it('takes the soft edge of a patch along, in the shade of the skin right beside it', () => {
    // Yellow that fades into a brown that gets darker toward the top.
    const brown = (c: Vec3): Rgb => { const w = c[2] / R; return [92 + 20 * w, 45 + 10 * w, 32 + 6 * w]; }, on = (c: Vec3): Rgb => { const w = Math.max(0, Math.min(1, (from(c, A) - 2.3) / 0.8)), b = brown(c); return c[2] < -5 ? YELLOW : ([0, 1, 2].map((k) => YELLOW[k]! + w * (b[k]! - YELLOW[k]!)) as unknown as Rgb); };
    const { mesh, rgb, found } = look(on, connect(sphere(R, 140))), f = found[0]!, r = paintOnly(mesh, faultMark(mesh, f));
    if (!r.ok) throw new Error(r.why);
    expect(found).toHaveLength(1);
    const off = (m: Local): number => Math.max(...[...m.source.keys()].filter((t) => from(middle(m, t), A) < 5).map((t) => { const s = m.source[t]!, o = 3 * (s < -1 ? -2 - s : s), b = brown(middle(m, t)); return Math.hypot(...[0, 1, 2].map((k) => rgb[o + k]! - b[k]!)); }));
    expect(off(mesh)).toBeGreaterThan(200);
    expect(off(r.mesh)).toBeLessThan(40);
    expect([...rgb.subarray(3 * f.like, 3 * f.like + 3)]).toEqual(f.to);
  });
  it('names no pattern: several alike are meant, three smudges are not many', () => {
    const drops = (count: number) => (c: Vec3): Rgb | null => { for (let i = 0; i < count; i++) { const q = round(spot(1.1 * i, i % 2 ? 0.2 : 0.75), 2 + 0.15 * (i % 3), YELLOW)(c); if (q) return q; } return null; };
    expect(look(drops(5)).found).toEqual([]);
    expect(look((c) => round(A, 1.2, YELLOW)(c) ?? round(spot(3, 0.1), 2.2, YELLOW)(c) ?? round(spot(5, 1.1), 3, YELLOW)(c)).found).toHaveLength(3);
  });
  it('names no part of a drop of a pattern that a groove goes through', () => {
    // Drops of yellow on brown, each in a groove of its own; the colour of the first runs over its groove on one side.
    const at = (i: number): Vec3 => spot(1.2 * i, 0.6), ball = connect(sphere(R, 110)), p = ball.positions.slice();
    for (let v = 0; v < p.length; v += 3) { const d = Math.min(...[0, 1, 2, 3, 4].map((i) => from([p[v]!, p[v + 1]!, p[v + 2]!], at(i)))), s = 1 - (0.6 / R) * Math.exp(-(((d - 3.5) / 0.5) ** 2)); for (let k = 0; k < 3; k++) p[v + k]! *= s; }
    const over = (count: number) => look((c) => { for (let i = 0; i < count; i++) if (from(c, at(i)) < (i || c[2] < at(0)[2] || Math.abs(c[1]) > 1.3 ? 3.5 : 6.5)) return YELLOW; return null; }, { ...ball, positions: p }).found.filter((q) => q.kind === 'over');
    expect(over(1).length).toBeGreaterThan(0);
    expect(over(5)).toEqual([]);
  });
  it('names the worse one first', () => {
    const { found } = look((c) => round(A, 1.3, YELLOW)(c) ?? round(spot(3, 0.3), 3, YELLOW)(c));
    expect(found).toHaveLength(2);
    expect(found[0]!.mm2).toBeGreaterThan(found[1]!.mm2);
  });
  it('names what runs over a groove, and just that is taken off', () => {
    // Yellow up to the groove, and in one place over it.
    const { mesh, rgb, found } = look((c) => (c[2] < 4 ? YELLOW : c[2] < 7 && Math.abs(Math.atan2(c[1], c[0]) - 1) < 0.2 ? YELLOW : BROWN), grooved(4));
    expect(found.map((f) => f.kind)).toEqual(['over']);
    const r = paintOnly(mesh, faultMark(mesh, found[0]!)), named = new Set(found[0]!.triangles);
    if (!r.ok) throw new Error(r.why);
    const yellow = (m: Local, test: (c: Vec3) => boolean): number => m.source.reduce((n, s, t) => { const o = s < -1 ? -2 - s : s; return n + (rgb[3 * o]! > 200 && test(middle(m, t)) ? 1 : 0); }, 0);
    expect(yellow(r.mesh, (c) => c[2] > 5)).toBeLessThan(0.1 * yellow(mesh, (c) => c[2] > 5));
    expect(yellow(r.mesh, (c) => c[2] < 3)).toBe(yellow(mesh, (c) => c[2] < 3));
    // The triangles that are shown, all of them and none beside them, in the colour that is shown.
    r.mesh.source.forEach((q, t) => expect(q).toBe(named.has(t) ? -2 - found[0]!.like : mesh.source[t]));
    expect([...rgb.subarray(3 * found[0]!.like, 3 * found[0]!.like + 3)]).toEqual(found[0]!.to);
    expect(r.mm2).toBeCloseTo(found[0]!.triangles.reduce((n, t) => n + triangleArea(mesh.positions, mesh.indices, t), 0), 6);
    expect(r.mesh.positions).toBe(mesh.positions);
    // Made once more, as from a kept design: the very same.
    expect(paintOnly(mesh, JSON.parse(JSON.stringify(faultMark(mesh, found[0]!))) as never)).toEqual(r);
  });
  it('does not name what runs over a groove when it is thinner than a printed line', () => {
    const { mesh, paint } = look((c) => (c[2] < 4 || (c[2] < 6 && Math.abs(Math.atan2(c[1], c[0]) - 1) < 0.2) ? YELLOW : BROWN), grooved(4)), named = (lineMm: number): number => findFaults(mesh, paint, { ...D.faults, lineMm }, DEEP).length;
    expect([named(D.faults.lineMm), named(3)]).toEqual([1, 0]);
  });
  it('takes a wide soft edge along as well, and leaves no ring of it', () => {
    const fade = (c: Vec3): Rgb => { const w = Math.max(0, Math.min(1, (from(c, A) - 2) / 1.8)); return c[2] < -5 ? YELLOW : ([0, 1, 2].map((k) => YELLOW[k]! + w * (BROWN[k]! - YELLOW[k]!)) as unknown as Rgb); }, { mesh, rgb, paint } = look(fade, connect(sphere(R, 140)));
    const ring = (fix: object): number => {
      const [f, ...more] = findFaults(mesh, paint, { ...D.faults, fix: { ...D.faults.fix, ...fix } }, DEEP), named = new Set(f!.triangles);
      expect(more).toEqual([]);
      return Math.max(...[...mesh.source.keys()].filter((t) => !named.has(t) && from(middle(mesh, t), A) < 6).map((t) => Math.hypot(...BROWN.map((v, k) => rgb[3 * t + k]! - v))));
    };
    expect(ring({ rimMm: 0.5, tint: 0.15, aside: 40 })).toBeGreaterThan(30);
    expect(ring({})).toBeLessThan(15);
  });
  it.each([['orange', [230, 140, 50]], ['beige', [205, 170, 130]]] as [string, Rgb][])('takes nothing of a third colour beside the place, such as an %s ribbon', (_, ribbon) => {
    const on = (c: Vec3): boolean => c[2] > 2 && c[2] < 6.5, { mesh, found } = look((c) => (on(c) ? ribbon : round(spot(1, 0.42), 2.6, YELLOW)(c)), connect(sphere(R, 140)));
    expect(found.map((f) => f.kind)).toEqual(['patch']);
    expect(found[0]!.triangles.filter((t) => on(middle(mesh, t)))).toEqual([]);
  });
  it.each([
    ['a shade of the same colour', round(A, 2.5, SHADE)],
    ['two alike at one height, as brows and buttons', (c: Vec3) => round(A, 2.5, YELLOW)(c) ?? round(spot(2.2, 0.6), 2.5, YELLOW)(c)],
    ['a large area', round(A, 9, YELLOW)],
    ['a dark pupil in the white of an eye', (c: Vec3) => round(A, 1.5, BLACK)(c) ?? round(A, 3.5, WHITE)(c) ?? (c[2] > -5 ? SKIN : null)],
  ])('does not name %s', (_, on) => expect(look(on).found).toEqual([]));
  it('does not name a button, whose edge lies in a groove', () => {
    const ball = connect(sphere(R, 110)), p = ball.positions.slice();
    for (let v = 0; v < p.length; v += 3) { const c: Vec3 = [p[v]!, p[v + 1]!, p[v + 2]!], s = 1 - (0.6 / R) * Math.exp(-(((from(c, A) - 2.5) / 0.5) ** 2)); p.set(c.map((q) => q * s), v); }
    expect(look(round(A, 2.5, YELLOW), { ...ball, positions: p }).found).toEqual([]);
  });
  it.each([['names the black of a lash on the hair beside an eye, most of it in the hairline', spot(1, 0.75), 1], ['does not name such black far from the eyes', spot(3.6, 0.6), 0]] as const)('%s', (_, at, count) => {
    // Hair above, skin below with an eye; most of the edge of the black lies in a groove.
    const E = spot(1, 0.15), ball = connect(sphere(R, 110)), p = ball.positions.slice();
    for (let v = 0; v < p.length; v += 3) { const c: Vec3 = [p[v]!, p[v + 1]!, p[v + 2]!], up = c[2] - at[2] < -0.4, s = 1 - (up ? 0.6 / R : 0) * Math.exp(-(((from(c, at) - 1.8) / 0.5) ** 2)); p.set(c.map((q) => q * s), v); }
    const { found } = look((c) => round(at, 1.8, BLACK)(c) ?? round(E, 1.5, BLACK)(c) ?? round(E, 3, WHITE)(c) ?? (c[2] > 7 ? YELLOW : SKIN), { ...ball, positions: p });
    expect(found).toHaveLength(count);
    if (count) expect(found[0]!.to).toEqual(YELLOW);
  });
  it('does not name what nobody can see: the skin of a hollow inside', () => {
    const ball = connect(sphere(R, 80)), inner = connect(sphere(R / 2, 60)), v = ball.positions.length / 3, positions = new Float32Array([...ball.positions, ...inner.positions]), flipped = inner.indices.slice();
    for (let i = 0; i < flipped.length; i += 3) [flipped[i + 1], flipped[i + 2]] = [flipped[i + 2]!, flipped[i + 1]!];
    const indices = new Uint32Array([...ball.indices, ...flipped.map((i) => i + v)]), mesh: Local = { positions, indices, source: Int32Array.from({ length: indices.length / 3 }, (_, t) => t) };
    expect(look((c) => (Math.hypot(...c) < 0.7 * R && from(c, A) < 5 ? YELLOW : null), mesh).found).toEqual([]);
  });
});

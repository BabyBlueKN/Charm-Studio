/** Patches that look out of place (CX-66), on balls painted here by the triangle. */
import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { connect, heal, healPaint, strayPatches, type HealSizes, type Stray, type TriMesh, type Vec3 } from '../src/index';
import { sphere } from './shapes';

type Local = TriMesh & { source: Int32Array };
type Rgb = readonly [number, number, number];
const D = splitterDefaults, SIZES: HealSizes = { ...D.heal, lines: D.colourLines, picture: D.alongPicture, mostColours: D.filaments.most }, R = 20;
const BROWN: Rgb = [92, 45, 32], YELLOW: Rgb = [245, 205, 90], BLUE: Rgb = [40, 90, 200], DARK: Rgb = [60, 29, 21];
const middle = ({ positions: p, indices: x }: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
/** At this turn round the upright, and so high, both in rad. */
const spot = (turn: number, up: number): Vec3 => [R * Math.cos(up) * Math.cos(turn), R * Math.cos(up) * Math.sin(turn), R * Math.sin(up)];
const from = (c: Vec3, q: Vec3): number => R * Math.acos(Math.min(1, (c[0] * q[0] + c[1] * q[1] + c[2] * q[2]) / (Math.hypot(...c) * Math.hypot(...q))));

/** Brown, yellow below, as hair over a dress; `on` paints more on the brown. */
function look(on: (c: Vec3) => Rgb | null, mesh: Local = connect(sphere(R, 80))) {
  const n = mesh.source.length, rgb = new Uint8Array(3 * n);
  for (let t = 0; t < n; t++) { const c = middle(mesh, t); rgb.set(on(c) ?? (c[2] < -5 ? YELLOW : BROWN), 3 * t); }
  const paint = healPaint({ positions: mesh.positions, indices: mesh.indices }, { rgb, mixed: null }, SIZES);
  return { mesh, paint, found: strayPatches(mesh, paint, D.strays) };
}
const A = spot(1, 0.6), round = (q: Vec3, r: number, rgb: Rgb) => (c: Vec3): Rgb | null => (from(c, q) < r ? rgb : null);

describe('patches that look out of place', () => {
  it('leaves a low dome, the round centre of a flower: it has more skin than a flat patch with the same edge', () => {
    // Rises softly over 3 mm, so that no crease gives it away.
    const dome = (high: number): Local => { const ball = connect(sphere(R, 110)), p = ball.positions.slice(); for (let v = 0; v < p.length; v += 3) { const d = from([p[v]!, p[v + 1]!, p[v + 2]!], A), s = 1 + (d < 3 ? (high / R) * Math.cos((Math.PI / 2) * (d / 3)) ** 2 : 0); for (let k = 0; k < 3; k++) p[v + k]! *= s; } return { ...ball, positions: p }; };
    const sizes = { ...D.strays, bendDeg: 60 }, named = (high: number, of = sizes): number => { const { mesh, paint } = look(round(A, 3, YELLOW), dome(high)); return strayPatches(mesh, paint, of).length; };
    expect(named(0)).toBe(1);
    expect(named(4)).toBe(0);
  });
  it('names yellow spilled on the brown, says where it is, and no longer once it is healed', () => {
    const { mesh, paint, found } = look(round(A, 2.5, YELLOW));
    expect(found).toHaveLength(1);
    const { at, way, mm2 } = found[0] as Stray;
    expect(from(at, A)).toBeLessThan(1);
    expect((way[0] * A[0] + way[1] * A[1] + way[2] * A[2]) / (Math.hypot(...way) * R)).toBeGreaterThan(0.99);
    expect(mm2).toBeGreaterThan(17);
    expect(mm2).toBeLessThan(22);
    const r = heal(mesh, paint, { lines: [[at]] }, SIZES);
    if (!r.ok) throw new Error(r.why);
    expect(strayPatches(r.mesh, paint, D.strays)).toEqual([]);
  });
  it('names it with its smudge as one patch', () => {
    const { found } = look((c) => { const d = from(c, A); return d < 2 ? YELLOW : d < 3 ? [138, 93, 49] : null; });
    expect(found).toHaveLength(1);
    expect(found[0]!.mm2).toBeGreaterThan(22);
  });
  it.each([
    ['a colour that is nowhere else, as an eye has', round(A, 2.5, BLUE)],
    ['painted shade of the same hue', round(A, 2.5, DARK)],
    ['a pattern of several alike', (c: Vec3): Rgb | null => { for (let i = 0; i < 5; i++) { const q = round(spot(1.1 * i, i % 2 ? 0.2 : 0.75), 2 + 0.15 * (i % 3), YELLOW)(c); if (q) return q; } return null; }],
    ['two alike at one height, as buttons and brows are', (c: Vec3) => round(A, 2.5, YELLOW)(c) ?? round(spot(2.2, 0.6), 2.5, YELLOW)(c)],
    ['a line', (c: Vec3): Rgb | null => (Math.abs(c[2] - A[2]) < 0.5 && from(c, A) < 7 ? YELLOW : null)],
    ['a large area, or what is left of it', round(A, 7, YELLOW)],
  ])('does not name %s', (_, on) => expect(look(on).found).toEqual([]));
  it('does not name a jewel, which stands out of the skin', () => {
    const ball = connect(sphere(R, 80)), p = ball.positions.slice();
    for (let v = 0; v < p.length; v += 3) { const c: Vec3 = [p[v]!, p[v + 1]!, p[v + 2]!], s = from(c, A) < 2.5 ? 1 + 1.2 / R : 1; p.set(c.map((q) => q * s), v); }
    expect(look(round(A, 2.7, YELLOW), { ...ball, positions: p }).found).toEqual([]);
  });
});

/** Wide surfaces made even (CX-82), on balls with waves, grooves and a nose made here. */
import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { connect, evened, evenWide, faceOf, healPaint, type HealSizes, type TriMesh, type Vec3 } from '../src/index';
import { sphere } from './shapes';

type Local = TriMesh & { source: Int32Array };
const D = splitterDefaults, R = 30, { eyeMm, inMm2, ...SIZES } = D.evenWide;
/** A ball whose surface goes out by `out` mm, by the direction. */
function ball(out: (d: Vec3) => number, n = 110): Local {
  const mesh = connect(sphere(R, n)), p = mesh.positions.slice();
  for (let v = 0; v < p.length; v += 3) { const l = Math.hypot(p[v]!, p[v + 1]!, p[v + 2]!), d: Vec3 = [p[v]! / l, p[v + 1]! / l, p[v + 2]! / l], r = R + out(d); for (let k = 0; k < 3; k++) p[v + k] = r * d[k]!; }
  return { ...mesh, positions: p };
}
const mmFrom = (d: Vec3, c: Vec3): number => R * Math.acos(Math.max(-1, Math.min(1, d[0] * c[0] + d[1] * c[1] + d[2] * c[2])));
const radii = (p: Float32Array): number[] => Array.from({ length: p.length / 3 }, (_, v) => Math.hypot(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!));
const dirs = (p: Float32Array): Vec3[] => radii(p).map((r, v) => [p[3 * v]! / r, p[3 * v + 1]! / r, p[3 * v + 2]! / r]);
/** Waves about 6 mm long round the middle, as on an uneven skirt. */
const waves = (d: Vec3): number => (Math.abs(d[2]) < 0.4 ? 0.06 * Math.sin((2 * Math.PI * R * d[2]) / 6) : 0);
const spread = (r: number[], on: (v: number) => boolean): number => Math.sqrt(r.reduce((s, x, v) => s + (on(v) ? (x - R) ** 2 : 0), 0) / r.filter((_, v) => on(v)).length);
const far = (by: Float32Array, v: number): number => Math.hypot(by[3 * v]!, by[3 * v + 1]!, by[3 * v + 2]!);

describe('wide surfaces made even', () => {
  it('takes waves out of a wide surface, in part when only a share is asked for', () => {
    const mesh = ball(waves), way = evenWide(mesh, SIZES, D.folds)!, d = dirs(mesh.positions), on = (v: number): boolean => Math.abs(d[v]![2]) < 0.3, was = spread(radii(mesh.positions), on);
    expect(way.furthestMm).toBeLessThanOrEqual(SIZES.mostMm);
    const all = spread(radii(evened(mesh.positions, way.by, 1)), on), half = spread(radii(evened(mesh.positions, way.by, 0.5)), on);
    expect(all).toBeLessThan(0.35 * was);
    expect(half).toBeGreaterThan(all);
    expect(half).toBeLessThan(was);
    expect(evened(mesh.positions, way.by, 0)).toEqual(mesh.positions);
  });
  it('leaves a groove and a nose where they are, to 0.05 mm', () => {
    const nose: Vec3 = [1, 0, 0], groove = (d: Vec3): number => Math.abs(R * Math.atan2(d[1], -d[0]));
    const mesh = ball((d) => (mmFrom(d, nose) < 6 ? 0 : waves(d)) + 1.5 * Math.exp(-((mmFrom(d, nose) / 2) ** 2)) - (d[0] < 0 && Math.abs(d[2]) < 0.8 ? 0.8 * Math.exp(-((groove(d) / 0.5) ** 2)) : 0)), way = evenWide(mesh, SIZES, D.folds)!, d = dirs(mesh.positions);
    const most = (on: (d: Vec3) => boolean): number => Math.max(...d.map((q, v) => (on(q) ? far(way.by, v) : 0)));
    expect(way.mm2).toBeGreaterThan(200);
    expect(most((q) => mmFrom(q, nose) < 3)).toBeLessThan(0.05);
    expect(most((q) => q[0] < 0 && Math.abs(q[2]) < 0.7 && groove(q) < 0.6)).toBeLessThan(0.05);
  });
  it('leaves what is protected, thin things, and a colour that is mostly folds', () => {
    const mesh = ball(waves), d = dirs(mesh.positions), still = Uint8Array.from(d, (q) => (q[0] > 0 ? 1 : 0)), way = evenWide(mesh, SIZES, D.folds, still)!;
    expect(Math.max(...d.map((_, v) => (still[v] ? far(way.by, v) : 0)))).toBe(0);
    // A strand of 3 mm across with the same waves in it.
    const thin = ball(waves), small: Local = { ...thin, positions: thin.positions.map((v) => v / 20) };
    expect(evenWide(small, SIZES, D.folds)).toBeNull();
    // Hair: strands side by side, 5 mm wide, on one half.
    const hair = ball((q) => waves(q) - (q[0] > 0 ? 0.6 * Math.exp(-(((((((R * Math.atan2(q[1], q[0])) % 5) + 7.5) % 5) - 2.5) / 0.45) ** 2)) : 0), 160), h = dirs(hair.positions), x = hair.indices, kinds = Uint8Array.from(hair.source, (_, t) => (h[x[3 * t]!]![0] > 0 ? 1 : 0)), by = evenWide(hair, SIZES, D.folds, null, kinds)!.by;
    expect(Math.max(...h.map((q, v) => (q[0] > 0.05 ? far(by, v) : 0)))).toBe(0);
    expect(Math.max(...h.map((q, v) => (q[0] < -0.2 ? far(by, v) : 0)))).toBeGreaterThan(0.02);
  });
  it('finds nothing to do on an even surface, and the same twice', () => {
    expect(evenWide(ball(() => 0), SIZES, D.folds)).toBeNull();
    const mesh = ball(waves);
    expect(evenWide(mesh, SIZES, D.folds)).toEqual(evenWide(mesh, SIZES, D.folds));
  });
  it('knows a face by its eyes, with the mouth in it and the dress outside', () => {
    const mesh = ball(() => 0), at = (a: number, up: number): Vec3 => [Math.cos(up) * Math.cos(a), Math.cos(up) * Math.sin(a), Math.sin(up)], EYE = at(0.35, 0.5), MOUTH = at(0, 0.15), rgb = new Uint8Array(3 * mesh.source.length), x = mesh.indices, d = dirs(mesh.positions);
    const colour = (q: Vec3): Vec3 => (mmFrom(q, EYE) < 1.5 ? [15, 14, 18] : mmFrom(q, EYE) < 4 ? [250, 250, 250] : mmFrom(q, MOUTH) < 2 ? [190, 60, 70] : q[2] > -0.1 ? [250, 202, 188] : [70, 120, 200]);
    for (let t = 0; t < mesh.source.length; t++) rgb.set(colour(d[x[3 * t]!]!), 3 * t);
    const paint = healPaint({ positions: mesh.positions, indices: x }, { rgb, mixed: null }, { ...D.heal, lines: D.colourLines, picture: D.alongPicture, mostColours: D.filaments.most } as HealSizes), face = faceOf(mesh, paint, eyeMm, inMm2), of = (c: Vec3): number => face[mesh.source.findIndex((_, t) => mmFrom(d[x[3 * t]!]!, c) < 0.6)]!;
    expect([of(EYE), of(MOUTH), of(at(1, 0.4)), of(at(0, -0.6))]).toEqual([1, 1, 1, 0]);
  });
});

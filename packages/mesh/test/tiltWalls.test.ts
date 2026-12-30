import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, holeMeshes, loadEngine, pegParts, type Engine, type PegJoint, type PegOptions, type PegOverride, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { TriTree } from '../src/tree';

/** A hole that leans keeps its wall: to the skin that shows, and to the next connector (found by a second reader, 2026-12-29). Measured on the finished parts. */
const sizes = splitterDefaults.pegs, WALL = 1.2, BETWEEN = 2, NEAR = 0.03;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const low = (m: TriMesh): number => m.positions.reduce((s, v, i) => (i % 3 === 2 ? Math.min(s, v) : s), Infinity);
const box = (x: number, y: number, z = 60): Local[] => cutAtPlane(engine, meshOf(engine.Manifold.cube([x, y, z], true)), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => low(a) - low(b));
const make = (raw: Local[], o: PegOverride, more: PegOptions = {}): { joint: PegJoint; parts: Local[] } => { const { joints, parts } = pegParts(engine, raw, sizes, [], { joints: () => o, down: () => [0, 0, -1], ...more }); return { joint: joints[0]!, parts: parts as Local[] }; };
const LOOSE: PegOptions = { loose: () => true };
/** The least wall between what was cut into a part and its skin, mm. Not at the wider mouth, where an upright hole has less too. */
function wall({ positions: p, indices: x, source }: Local): number {
  const skin = new TriTree(p, Uint32Array.from(x.filter((_, i) => source[Math.floor(i / 3)]! !== -1)));
  let least = Infinity;
  source.forEach((s, t) => {
    if (s !== -1) return;
    const c = [0, 1, 2].map((k) => [0, 1, 2].map((a) => p[3 * x[3 * t + k]! + a]!)) as [Vec3, Vec3, Vec3], n = Math.min(40, Math.ceil(Math.max(...[0, 1, 2].map((k) => Math.hypot(...c[k]!.map((v, a) => v - c[(k + 1) % 3]![a]!)))) / 0.3));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
      const q = [0, 1, 2].map((a) => (c[0][a]! * (n - i - j) + c[1][a]! * i + c[2][a]! * j) / n) as Vec3;
      if (Math.abs(q[2]) > 0.8) least = Math.min(least, skin.nearest(q[0], q[1], q[2]));
    }
  });
  return least;
}
/** The least room between the holes of a joint in one part, mm. */
const between = (joint: PegJoint, part: number): number => {
  const all = holeMeshes(engine, joint, sizes).filter((h) => h.into === part).map((h) => solidOf(h.shape));
  return Math.min(...all.flatMap((a, i) => all.slice(i + 1).map((b) => a.minGap(b, 30))));
};

const deg = (j: PegJoint): number => j.tilt?.deg ?? 0;
describe('a connector that leans', () => {
  it('keeps the wall to the skin: a loose peg near an outside edge, leaning toward it', () => {
    const asked: PegOverride = { mode: 'on', widthMm: 10, depthMm: 6, at: [22.5, 0], tiltDeg: 45, towardDeg: 0 }, { joint, parts } = make(box(60, 60), asked, LOOSE);
    expect(joint.pegs).toHaveLength(1);
    expect(deg(joint)).toBeLessThan(45);
    expect(joint.smaller).toMatchObject({ tiltDeg: 45 });
    parts.forEach((p) => { expect(wall(p)).toBeGreaterThan(WALL - NEAR); expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 }); });
    // As it was made before: through the skin.
    expect(Math.min(...make(box(60, 60), asked, { ...LOOSE, layout: 11 }).parts.map(wall))).toBeLessThan(0.01);
  });
  it('keeps the wall to the next one: two round pins, leaning along the line between them', () => {
    const asked: PegOverride = { mode: 'pin', count: 2, widthMm: 10, depthMm: 5, betweenMm: 13.5, on: 0, tiltDeg: 45, towardDeg: 0 }, { joint } = make(box(100, 60), asked);
    expect(joint.pins).toHaveLength(2);
    expect(deg(joint)).toBeLessThan(45);
    expect(joint.smaller).toMatchObject({ tiltDeg: 45 });
    expect(between(joint, 1)).toBeGreaterThan(BETWEEN - NEAR);
    expect(between(make(box(100, 60), asked, { layout: 11 }).joint, 1)).toBe(0);
  });
  it('keeps both walls for every kind, any way it leans, and goes as far as they allow', () => {
    const raw = box(50, 40), kinds: [string, PegOverride, PegOptions][] = [
      ['one loose peg', { mode: 'on', widthMm: 8, depthMm: 6, at: [14, 9] }, LOOSE], ['two loose pegs', { mode: 'on', count: 2, widthMm: 6, depthMm: 5 }, LOOSE], ['a loose round peg', { mode: 'on', shape: 'round', widthMm: 4, depthMm: 8, at: [18, 13] }, LOOSE],
      ['a peg', { mode: 'on', on: 0, widthMm: 8, depthMm: 8, at: [14, 9] }, {}], ['one pin', { mode: 'pin', on: 0, count: 1, widthMm: 6, depthMm: 6, at: [17, 12] }, {}], ['two pins', { mode: 'pin', on: 0, count: 2, widthMm: 6, depthMm: 6, betweenMm: 12 }, {}]];
    let stopped = 0;
    for (const [name, o, more] of kinds) {
      const upright = make(raw, o, more), least = Math.min(WALL, ...upright.parts.map(wall)), gap = [0, 1].map((i) => Math.min(BETWEEN, between(upright.joint, i)));
      for (const towardDeg of [0, 45, 200]) {
        const { joint, parts } = make(raw, { ...o, tiltDeg: 45, towardDeg }, more), about = `${name} toward ${towardDeg}: ${deg(joint)} degrees`, walls = parts.map(wall), room = [0, 1].map((i) => between(joint, i));
        expect(joint.why, about).toBeNull();
        parts.forEach((p) => expect(checkMesh(engine, p), about).toMatchObject({ ready: true, shells: 1 }));
        expect(Math.min(...walls), about).toBeGreaterThan(least - NEAR);
        room.forEach((v, i) => expect(v, about).toBeGreaterThan(gap[i]! - NEAR));
        // Said, and only where it is so; and then one of the two walls is about as thin as it may be.
        expect(joint.smaller?.tiltDeg, about).toBe(deg(joint) < 45 ? 45 : undefined);
        if (deg(joint) < 45) { stopped++; expect(Math.min(Math.min(...walls) - least, ...room.map((v, i) => v - gap[i]!)), about).toBeLessThan(0.35); }
      }
    }
    expect(stopped).toBeGreaterThan(4);
  }, 300_000);
  it('keeps the wall to a pocket for a magnet in the same part', () => {
    const o: PegOverride = { mode: 'on', on: 0, widthMm: 6, depthMm: 8, at: [0, 0], tiltDeg: 45, towardDeg: 0 }, raw = box(60, 60), pocket = { part: 1, at: [9.5, 0, 0] as Vec3, way: [0, 0, 1] as Vec3, diameterMm: 6, depthMm: 5 };
    expect(deg(make(raw, o).joint)).toBe(45);
    const { joint } = make(raw, o, { pockets: [pocket] }), hole = solidOf(holeMeshes(engine, joint, sizes).find((h) => h.into === 1)!.shape), room = hole.minGap(engine.Manifold.cylinder(5, 3, 3, 64).translate([9.5, 0, 0]), 10);
    expect(joint.smaller).toMatchObject({ tiltDeg: 45 });
    expect(room).toBeGreaterThan(BETWEEN - NEAR);
    expect(room).toBeLessThan(BETWEEN + 0.35);
  });
  it('is made again just as it was in a split from before', () => {
    const was = (o: PegOverride, more?: PegOptions) => { const { joint, parts } = make(box(50, 40), { ...o, tiltDeg: 45, towardDeg: 0 }, { ...more, layout: 11 }); return [deg(joint), ...parts.map((p) => +solidOf(p).volume().toFixed(2))]; };
    // Measured before the change.
    expect([was({ mode: 'on', on: 0, widthMm: 8, depthMm: 8, at: [14, 9] }), was({ mode: 'on', count: 2, widthMm: 6, depthMm: 5 }, LOOSE), was({ mode: 'pin', on: 0, count: 2, widthMm: 6, depthMm: 6, betweenMm: 12 })]).toEqual(BEFORE);
  });
});
const BEFORE = [[31, 60480.19, 59352.58], [12, 59505.53, 59505.53], [45, 60322.8, 59614.83]];

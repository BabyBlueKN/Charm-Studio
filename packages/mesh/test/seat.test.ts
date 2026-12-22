/** The tapered seat of a part that lies in the surface, on figures made here: a round patch of colour in the skin of a ball. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, CLEANUP, cleanSplit, connect, seatsIn, cutObject, loadEngine, wayOf, type CleanSizes, type CleanSplit, type Engine, type TriMesh } from '../src/index';
import { triangleArea } from '../src/topology';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
type Part = CleanSplit['parts'][0];
const SEAT = splitterDefaults.clean.sizes.seat;
const SIZES: CleanSizes = { fill: true, kind: 'auto', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5], seat: SEAT };
const meshOf = (s: Manifold, edge = 1): Local => {
  const q = s.refineToLength(edge).getMesh();
  return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
};
const middle = (m: TriMesh, t: number): [number, number, number] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as [number, number, number];
const pick = (m: TriMesh, yes: (c: [number, number, number]) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes(middle(m, t))));
const sound = (m: TriMesh): boolean => { const h = checkMesh(engine, m); return h.ready && h.issues.every((i) => i.kind === 'self-intersecting' && i.count <= 6); };
const solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const skinOf = (m: Local): number => m.source.reduce((n, s, t) => n + (s >= 0 ? triangleArea(m.positions, m.indices, t) : 0), 0);
/** The outward side of triangle `t`, and its area. */
const facing = (m: TriMesh, t: number): { n: [number, number, number]; area: number } => {
  const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => m.positions[3 * m.indices[3 * t + k]! + j]!));
  const u = [0, 1, 2].map((j) => b![j]! - a![j]!), v = [0, 1, 2].map((j) => c![j]! - a![j]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n) || 1;
  return { n: n.map((q) => q / l) as [number, number, number], area: l / 2 };
};
/** A ball with a round patch chosen on it, towards +x; `wallMm`: hollow, with a wall this thick. */
const ball = (wallMm = 0): Local => meshOf(wallMm ? engine.Manifold.sphere(25, 128).subtract(engine.Manifold.sphere(25 - wallMm, 128)) : engine.Manifold.sphere(25, 128));
const patch = (r: number) => (c: [number, number, number]): boolean => Math.hypot(c[1], c[2]) < r && c[0] > 0 && Math.hypot(...c) > 24;
function split(m: Local, chosen: Uint8Array, sizes: Partial<CleanSizes> = {}): { cut: ReturnType<typeof cutObject>['parts']; clean: CleanSplit } {
  const cut = cutObject(engine, m, chosen).parts;
  return { cut, clean: cleanSplit(engine, m, cut, { ...SIZES, ...sizes }) };
}

describe('a tapered seat', () => {
  it('makes a patch in the surface thick, with walls at 45 degrees from its edge, a plug and a flat end to stand on', () => {
    const m = ball(), { cut, clean } = split(m, pick(m, patch(6))), [eye, body] = clean.parts as [Part, Part];
    expect(clean.failed).toBeNull();
    for (const p of clean.parts) expect(sound(p.mesh)).toBe(true);
    // It is no longer as it was cut, and it is said so.
    expect(clean.unfilled).toBe(0);
    expect(eye.connectors.map((c) => c.kind)).toEqual(['seat']);
    const c = eye.connectors[0]!, w = c.down.map((q) => -q) as [number, number, number];
    expect(w[0]).toBeGreaterThan(0.999);
    expect(c.depthMm).toBeCloseTo(SEAT.taperMm + SIZES.deepMm, 6);
    expect(c.holeMm).toBeCloseTo(c.depthMm + SIZES.endGapMm, 6);
    // As cut it was a skin; now it is as thick as its seat is deep, and more in the middle.
    const high = (q: TriMesh): number[] => Array.from({ length: q.positions.length / 3 }, (_, i) => q.positions[3 * i]!);
    expect(Math.max(...high(cut[0]!.mesh)) - Math.min(...high(cut[0]!.mesh))).toBeLessThan(2);
    expect(Math.max(...high(eye.mesh)) - Math.min(...high(eye.mesh))).toBeGreaterThan(c.depthMm);
    expect(eye.volumeMm3).toBeGreaterThan(1.8 * cut[0]!.volumeMm3);
    // Its face is the skin that was chosen: the edge that shows is where it was.
    expect(skinOf(eye.mesh) / skinOf(cut[0]!.mesh)).toBeGreaterThan(0.98);
    expect(skinOf(eye.mesh) / skinOf(cut[0]!.mesh)).toBeLessThan(1.001);
    // What was made on it: the flat end it stands on, the plug straight up from there, and walls that lean 45 degrees. Nothing else.
    let flat = 0, straight = 0, slanted = 0, other = 0;
    eye.mesh.source.forEach((s, t) => {
      if (s >= 0) return;
      const { n, area } = facing(eye.mesh, t), up = n[0] * w[0] + n[1] * w[1] + n[2] * w[2];
      if (up < -0.999) flat += area;
      else if (Math.abs(up) < 0.02) straight += area;
      else if (up < -Math.sin(((SEAT.wallDeg + 5) * Math.PI) / 180)) other += area; // leans over more than it may
      else if (up < -Math.sin(((SEAT.wallDeg - 15) * Math.PI) / 180)) slanted += area;
      else other += area;
    });
    expect(flat).toBeCloseTo(c.areaMm2, 0);
    expect(c.share).toBeGreaterThan(SEAT.endShare);
    expect(straight).toBeGreaterThan(0.8 * 2 * Math.sqrt(Math.PI * flat) * SIZES.deepMm);
    expect(slanted).toBeGreaterThan(0.8 * Math.PI * (36 - flat / Math.PI) * Math.SQRT2);
    expect(other).toBeLessThan(0.01 * slanted);
    // Face up on its flat end it needs no support, and nothing touches its face.
    const way = wayOf(eye.mesh, c.down, SIZES);
    expect(eye.supportMm3).toBe(0);
    expect(way.supportMm3).toBe(0);
    expect(way.skinTouchedMm2).toBe(0);
    expect(way.contactMm2).toBeGreaterThan(0.8 * c.areaMm2);
    // The body has the hole for it: together nothing lies in anything else, and only the room around the seat is missing.
    const a = solid(eye.mesh), b = solid(body.mesh), whole = solid(m);
    expect(a.intersect(b).volume()).toBeLessThan(1e-3);
    const missing = whole.subtract(engine.Manifold.union([a, b])).volume(), room = slanted * SIZES.gapMm + straight * SIZES.gapMm + flat * SIZES.endGapMm;
    expect(missing).toBeGreaterThan(0.5 * room);
    expect(missing).toBeLessThan(1.5 * room);
    expect(body.volumeMm3).toBeLessThan(cut[1]!.volumeMm3 - 0.9 * (eye.volumeMm3 - cut[0]!.volumeMm3));
    // It goes in and out straight, and the hole does not show beside it: the skin of the model is all there.
    for (const d of [0.3, 1, 5]) expect(a.translate(w.map((q) => d * q) as [number, number, number]).intersect(b).volume()).toBeLessThan(1e-3);
    expect((skinOf(eye.mesh) + skinOf(body.mesh)) / skinOf(m)).toBeGreaterThan(0.999);
    // Beside the walls there is the gap: moved sideways by less it meets next to nothing, by more it does.
    const moved = (by: number): number => Math.max(...[[0, by, 0], [0, -by, 0], [0, 0, by], [0, 0, -by]].map((q) => a.translate(q as [number, number, number]).intersect(b).volume()));
    expect(moved(0.5 * SIZES.gapMm)).toBeLessThan(0.3);
    expect(moved(3 * SIZES.gapMm)).toBeGreaterThan(1);
  });

  it('ends flat without a plug where the body is thin behind it, with shorter walls where it is thinner, and not at all where there is no room', () => {
    const made = (wallMm: number, kind: CleanSizes['kind'] = 'auto'): CleanSplit => { const m = ball(wallMm); return split(m, pick(m, patch(6)), { kind }).clean; };
    for (const [wallMm, depthMm] of [[4.6, SEAT.taperMm], [3.2, SEAT.leastMm]] as const) {
      const clean = made(wallMm), [eye, body] = clean.parts as [Part, Part];
      expect(clean.failed).toBeNull();
      for (const p of clean.parts) expect(sound(p.mesh)).toBe(true);
      expect(eye.connectors.map((c) => [c.kind, c.depthMm])).toEqual([['seat', depthMm]]);
      expect(eye.supportMm3).toBe(0);
      expect(solid(eye.mesh).intersect(solid(body.mesh)).volume()).toBeLessThan(1e-3);
      // The hole does not come out inside: the hollow of the body is as it was.
      let innermost = Infinity;
      body.mesh.source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) innermost = Math.min(innermost, Math.hypot(...body.mesh.positions.subarray(3 * body.mesh.indices[3 * t + k]!, 3 * body.mesh.indices[3 * t + k]! + 3))); });
      expect(innermost).toBeGreaterThan(25 - wallMm + 0.9 * SIZES.behindMm);
      expect(innermost).toBeLessThan(25 - depthMm);
    }
    const none = made(2.2, 'seat');
    expect(none.failed).toBeNull();
    expect(none.parts[0]!.connectors).toEqual([]);
    expect(none.parts[0]!.why).toBe('no-room');
  });

  it('gives a patch that follows the curve of the body steeper walls where its edge lies higher, so that it still stands flat', () => {
    // A band a quarter of the way around the ball: its ends lie 9 mm lower than its middle.
    const m = ball(), band = (c: [number, number, number]): boolean => Math.abs(c[2]) < 5 && c[0] > 0 && Math.abs(Math.atan2(c[1], c[0])) < (50 * Math.PI) / 180 && Math.hypot(...c) > 24;
    const { cut, clean } = split(m, pick(m, band)), [strip, body] = clean.parts as [Part, Part], c = strip.connectors[0]!;
    expect(clean.failed).toBeNull();
    for (const p of clean.parts) expect(sound(p.mesh)).toBe(true);
    expect([c.kind, c.depthMm]).toEqual(['seat', SEAT.taperMm + SIZES.deepMm]);
    // One flat end under all of it, and no wall that leans over more than it may.
    let flat = 0, over = 0, walls = 0;
    strip.mesh.source.forEach((s, t) => {
      if (s >= 0) return;
      const { n, area } = facing(strip.mesh, t), up = -(n[0] * c.down[0] + n[1] * c.down[1] + n[2] * c.down[2]);
      if (up < -0.999) flat += area;
      else if (up < -Math.sin(((SEAT.wallDeg + 5) * Math.PI) / 180)) over += area;
      else walls += area;
    });
    expect(flat).toBeGreaterThan(0.5 * skinOf(cut[0]!.mesh) * 0.8);
    expect(over).toBeLessThan(0.01 * walls);
    const way = wayOf(strip.mesh, c.down, SIZES);
    expect([strip.supportMm3, way.supportMm3, way.skinTouchedMm2]).toEqual([0, 0, 0]);
    // In the middle it is as thick as the curve is high, and its seat more.
    const high = Array.from({ length: strip.mesh.positions.length / 3 }, (_, i) => strip.mesh.positions[3 * i]!);
    expect(Math.max(...high) - Math.min(...high)).toBeGreaterThan(25 * (1 - Math.cos((50 * Math.PI) / 180)) + c.depthMm - 0.5);
    const a = solid(strip.mesh), b = solid(body.mesh);
    expect(a.intersect(b).volume()).toBeLessThan(1e-3);
    for (const d of [0.3, 2, 10]) expect(a.translate([d, 0, 0]).intersect(b).volume()).toBeLessThan(1e-3);
    expect((skinOf(strip.mesh) + skinOf(body.mesh)) / skinOf(m)).toBeGreaterThan(0.999);
  });

  it('is what Automatic chooses only for what lies in the surface, and the other connectors stay as they were', () => {
    // A dome that stands out keeps its plug.
    const d = meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28])), 1.5), dome = split(d, pick(d, (c) => Math.hypot(...c) > 25.03)).clean;
    expect(dome.failed).toBeNull();
    expect(dome.parts[0]!.connectors.map((c) => c.kind)).toEqual(['plug']);
    // Asked for by name on the patch, each of the others is made as before; and no seat without its sizes.
    const m = ball(), chosen = pick(m, patch(6)), cut = cutObject(engine, m, chosen).parts;
    expect(cleanSplit(engine, m, cut, { ...SIZES, kind: 'plug' }).parts[0]!.connectors.map((c) => c.kind)).toEqual(['plug']);
    expect(cleanSplit(engine, m, cut, { ...SIZES, kind: 'seat' }).parts[0]!.connectors.map((c) => c.kind)).toEqual(['seat']);
    const { seat: _, ...old } = SIZES;
    expect(cleanSplit(engine, m, cut, old).parts[0]!.connectors.map((c) => c.kind)).toEqual(['plug']);
    expect(cleanSplit(engine, m, cut, { ...old, kind: 'seat' }).parts[0]!.why).toBe('off');
    expect(cleanSplit(engine, m, cut, { ...SIZES, kind: 'none' }).parts[0]!.connectors).toEqual([]);
  });

  // Lead review of CX-37, finding 1: Automatic gave seats at the cleanup that was there before, so a split kept with it came out
  // otherwise when it was made again, and the steps after it were not made.
  it('is made again without a seat for a split kept with cleanup 2, as it was made then', () => {
    expect(CLEANUP).toBe(3);
    expect([seatsIn(1), seatsIn(2), seatsIn(3), seatsIn(undefined)]).toEqual([false, false, true, true]);
    const m = ball(), cut = cutObject(engine, m, pick(m, patch(6))).parts;
    const then = cleanSplit(engine, m, cut, { ...SIZES, cleanup: 2 }), now = cleanSplit(engine, m, cut, { ...SIZES, cleanup: 3 });
    expect(then.failed).toBeNull();
    expect(then.parts[0]!.connectors.map((c) => c.kind)).toEqual(['plug']);
    expect(now.parts[0]!.connectors.map((c) => c.kind)).toEqual(['seat']);
    // The same split made twice with cleanup 2 gives the same parts: it is made again exactly so.
    const again = cleanSplit(engine, m, cut, { ...SIZES, cleanup: 2 });
    expect(again.parts.map((p) => p.mesh.indices.length)).toEqual(then.parts.map((p) => p.mesh.indices.length));
  });

  it('follows the sizes it is given: a steeper wall, a deeper taper, a wider gap', () => {
    const m = ball(), cut = cutObject(engine, m, pick(m, patch(7))).parts;
    const clean = cleanSplit(engine, m, cut, { ...SIZES, gapMm: 0.3, deepMm: 1, seat: { ...SEAT, wallDeg: 30, taperMm: 3 } }), [eye, body] = clean.parts as [Part, Part], c = eye.connectors[0]!;
    expect(clean.failed).toBeNull();
    for (const p of clean.parts) expect(sound(p.mesh)).toBe(true);
    expect([c.kind, c.depthMm]).toEqual(['seat', 4]);
    // Its walls lean 30 degrees: none leans further.
    let slanted = 0, over = 0;
    eye.mesh.source.forEach((s, t) => {
      if (s >= 0) return;
      const { n, area } = facing(eye.mesh, t), up = -(n[0] * c.down[0] + n[1] * c.down[1] + n[2] * c.down[2]);
      if (up < -0.999 || Math.abs(up) < 0.02) return;
      if (up < -Math.sin((35 * Math.PI) / 180)) over += area;
      else if (up < -Math.sin((20 * Math.PI) / 180)) slanted += area;
    });
    expect(slanted).toBeGreaterThan(50);
    expect(over).toBeLessThan(0.01 * slanted);
    expect(eye.supportMm3).toBe(0);
    const a = solid(eye.mesh), b = solid(body.mesh);
    expect(a.intersect(b).volume()).toBeLessThan(1e-3);
    // Moved sideways by half the gap it meets the body only along the edge, where the two touch on purpose.
    const moved = (by: number): number => Math.max(...[[0, by, 0], [0, 0, by]].map((q) => a.translate(q as [number, number, number]).intersect(b).volume()));
    expect(moved(0.15)).toBeLessThan(2 * Math.PI * 7 * SIZES.ledgeMm * 0.15 + 0.3);
    expect(moved(0.9)).toBeGreaterThan(10 * moved(0.15));
  });
});

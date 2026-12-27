/** What is protected stays exactly as it is, whichever tool works beside it or over it (`Protection`). */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, foldsOf, fromStretches, loadEngine, makeReady, netOf, fittedTo, LookPlaces, partPicture, Protection, rebuildArea, soundAs, spotAround, samePaint, Sculptor, smoothArea, smoothSpots, stretches, madeFine, type Engine, type ReadyJob, type ReadySizes, type TriMesh, type Vec3 } from '../src';
import { noise, slab } from './brushShapes';
import { box } from './shapes';
import { TriTree } from '../src/tree';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const m = slab((x, y) => 0.25 * noise(Math.round(9 * x), Math.round(9 * y), 3) * (Math.hypot(x, y) < 6 ? 1 : 0)), part = { positions: m.positions, indices: m.indices, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) };
const x = (t: number): number => m.positions[3 * m.indices[3 * t]!]!, faces = Uint8Array.from(part.source, (t) => (m.indices[3 * t]! < m.top && x(t) > 0.5 ? 1 : 0)), guard = new Protection(part, faces);
const ring = (r: number): { eye: Vec3; ways: Vec3[] } => ({ eye: [0, 0, 60], ways: Array.from({ length: 24 }, (_, i) => { const a = (i * Math.PI) / 12; return [r * Math.cos(a), r * Math.sin(a), -60] as Vec3; }) });
const area = (mesh: TriMesh, on: ArrayLike<number>): number => { let a = 0; for (let t = 0; t < mesh.indices.length / 3; t++) if (on[t]) { const [p, q, r] = [0, 1, 2].map((k) => { const v = 3 * mesh.indices[3 * t + k]!; return [mesh.positions[v]!, mesh.positions[v + 1]!, mesh.positions[v + 2]!] as Vec3; }) as [Vec3, Vec3, Vec3], u = q.map((v, k) => v - p[k]!), w = r.map((v, k) => v - p[k]!); a += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2; } return a; };
/** All of the protected place is still there: every point of it, and as much surface. */
function same(mesh: TriMesh): void {
  const has = new Set<string>();
  for (let v = 0; v < mesh.positions.length; v += 3) has.add(mesh.positions.slice(v, v + 3).join());
  const lost = guard.points(part).reduce((n, on, v) => n + (on && !has.has(m.positions.slice(3 * v, 3 * v + 3).join()) ? 1 : 0), 0);
  expect(lost).toBe(0);
  expect(area(mesh, guard.faces(mesh))).toBeCloseTo(area(part, faces), 2);
}

it('is found again on the model it was made on, and on one of finer triangles', () => {
  expect(guard.faces(part)).toEqual(faces);
  same(madeFine(part, 0.2));
  expect(fromStretches(stretches(faces), faces.length)).toEqual(faces);
});
it('holds when a spot, an area or a whole place under it is made new', () => {
  const at = part.source.findIndex((t) => m.indices[3 * t]! < m.top && Math.hypot(x(t), m.positions[3 * m.indices[3 * t]! + 1]!) < 0.4), stay = guard.faces(part), kept = (p: TriMesh) => guard.faces(p);
  for (const { mesh } of [
    smoothSpots(engine, part, { spots: [{ triangle: at, radiusMm: 3 }], keepColours: false, stay }),
    smoothArea(engine, part, { loop: ring(3), keepColours: false, stay }),
    rebuildArea(engine, part, { sizes: splitterDefaults.rebuild, loop: ring(3), stay, kept }),
  ]) {
    same(mesh);
    expect(mesh.source.some((s) => s < -1)).toBe(true);
    expect(checkMesh(engine, mesh).ready).toBe(true);
  }
  expect(() => rebuildArea(engine, part, { sizes: splitterDefaults.rebuild, loop: { ...ring(1), ways: ring(1).ways.map(([a, b, c]) => [a + 4, b, c] as Vec3) }, stay, kept })).toThrow('All of this place is protected.');
});
it('holds under a brush that began with it', () => {
  const net = netOf(part), hand = new Sculptor(part, net, foldsOf(part, net, splitterDefaults.folds), splitterDefaults.brush.sizes, guard.points(part));
  hand.stroke({ kind: 'puff', radiusMm: 3, strength: 1, free: true, dabs: [[part.source.findIndex((t) => m.indices[3 * t]! < m.top && Math.abs(x(t) + 0.6) < 0.3 && Math.abs(m.positions[3 * m.indices[3 * t]! + 1]!) < 0.3), 1 / 3, 1 / 3, 1 / 3]] });
  same({ positions: hand.positions, indices: part.indices });
  expect(hand.positions).not.toEqual(part.positions);
});
it('keeps its colours, and says when nothing else was painted', () => {
  const all = { ...part, source: part.source.map(() => 7) }, back = guard.coloursBack(all);
  back.source.forEach((s, t) => expect(s).toBe(faces[t] ? t : 7));
  expect(samePaint(part, back)).toBe(false);
  expect(samePaint(part, guard.coloursBack({ ...part, source: part.source.map((s, t) => (faces[t] ? 7 : s)) }))).toBe(true);
});
describe('a place of which only a part of a large triangle is protected', () => {
  const large: TriMesh & { source: Int32Array } = { positions: Float32Array.from([0, 0, 0, 20, 0, 0, 0, 20, 0, 0, 0, 20]), indices: Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]), source: Int32Array.from([0, 1, 2, 3]) };
  it('holds on the finer model, and bars the large triangle it lies on', () => {
    const fine = madeFine(large, 0.8), some = Uint8Array.from(fine.source, (s, t) => (s === 3 && fine.positions[3 * fine.indices[3 * t]! + 2]! > 12 ? 1 : 0)), g = new Protection(fine, some);
    expect(g.faces(fine)).toEqual(some);
    expect([...g.faces(large)]).toEqual([0, 0, 0, 1]);
    expect(g.heldBy(large)).toBe(true);
    expect(g.heldBy({ ...large, positions: large.positions.map((v, i) => (i === 11 ? v + 0.05 : v)) })).toBe(false);
    expect(g.heldBy({ ...large, source: Int32Array.from([0, 1, 2, 0]) })).toBe(false);
  });
});
describe('the jobs for the whole model', () => {
  const D = splitterDefaults, { ready: { mend, through, loose, facets, simplifyFrom }, enhance: { creaseDeg, smoothDeg, maxLevels, fits, maxTriangles }, lighten: { moveMm, colour, mostLeft } } = D;
  const sizes: ReadySizes = { mend, through, loose, facets, enhance: { creaseDeg, smoothDeg, maxLevels, fits, maxTriangles }, colourLines: D.colourLines, picture: D.alongPicture, mostColours: D.filaments.most, simplify: { moveMm, colour, mostLeft }, simplifyFrom };
  // Two halves in two colours with specks of the other in each, a rough place on the line, and a triangle thrown out of place far off.
  const rgb = Uint8Array.from([...part.source].flatMap((t) => ((x(t) > 0) !== (noise(t, 2, 9) > 0.93) ? [200, 40, 40] : [40, 60, 200]))), paint = { rgb, mixed: null };
  it.each([['smooth'], ['colours'], ['simplify'], ['smooth', 'colours', 'simplify']] as ReadyJob[][])('leave it as it is: %s %s %s', (...jobs) => {
    const list = jobs.filter(Boolean), free = makeReady(engine, part, paint, list, sizes), kept = makeReady(engine, part, paint, list, sizes, { guard });
    // It would have been changed, or this says nothing.
    expect(guard.heldBy(free.mesh!)).toBe(false);
    expect(guard.heldBy(kept.mesh!)).toBe(true);
    same(kept.mesh!);
    expect(checkMesh(engine, kept.mesh!).ready).toBe(true);
    const again = makeReady(engine, part, paint, list, sizes, { guard, again: kept.done });
    expect(again.mesh!.positions).toEqual(kept.mesh!.positions);
  }, 120_000);
});
describe('a small place on a large flat face', () => {
  const wall: TriMesh & { source: Int32Array } = { ...box(40, 40, 10, -20, -20, -10), source: Int32Array.from({ length: 12 }, (_, t) => t) }, { sizes } = splitterDefaults.brush, D = splitterDefaults.folds;
  const face = wall.source.find((t) => spotAround(wall, { triangle: t, radiusMm: 0.1 }).centre[2] === 0 && spotAround(wall, { triangle: t, radiusMm: 0.1 }).centre[0] > 0)!, c = spotAround(wall, { triangle: face, radiusMm: 0.1 }).centre;
  /** Brushed with Protect there. */
  const hand = (): Sculptor => { const net = netOf(wall), s = new Sculptor(wall, net, foldsOf(wall, net, D), sizes); s.stroke({ kind: 'protect', radiusMm: 2, strength: 1, dabs: [[face, ...c]] }); return s; };
  const live = (s: Sculptor) => ({ positions: s.positions.slice(), indices: s.indices.slice(), source: s.skin.of.slice(0, s.skin.triangles) }), keptOf = (s: Sculptor): Uint8Array => Uint8Array.from({ length: s.skin.triangles }, (_, t) => (s.kept[s.indices[3 * t]!] && s.kept[s.indices[3 * t + 1]!] && s.kept[s.indices[3 * t + 2]!] ? 1 : 0));
  it('is protected as far as the brush goes, and no further', () => {
    const s = hand(), mesh = live(s), on = keptOf(s), mm2 = area(mesh, on);
    expect(mm2).toBeGreaterThan(0.75 * Math.PI * 4);
    expect(mm2).toBeLessThan(Math.PI * 4);
    for (let v = 0; v < s.kept.length; v++) if (s.kept[v]) expect(Math.hypot(...c.map((q, k) => mesh.positions[3 * v + k]! - q))).toBeLessThan(2);
    // Its inside is left in large triangles: only the rim is divided.
    expect(mesh.source.length).toBeLessThan(2500);
  });
  it('is saved by its places, and comes out the same on the model as it was', () => {
    const s = hand(), mesh = live(s), g = new Protection(mesh, keptOf(s)), pieces = JSON.parse(JSON.stringify(g.pieces(wall))) as NonNullable<ReturnType<typeof g.pieces>>, again = new Protection(wall, new Uint8Array(12), pieces), fine = fittedTo(wall, again, sizes.sideMm);
    expect(g.pieces(mesh)).toBeNull();
    // The very triangles that the brush made there: what is protected does not grow each time.
    expect(area(fine, again.faces(fine))).toBeCloseTo(area(mesh, keptOf(s)), 3);
    expect(again.allOn(fine)).toBe(true);
    expect(fine.source.length).toBeLessThanOrEqual(mesh.source.length);
    expect(fittedTo(fine, again, sizes.sideMm)).toBe(fine);
    expect(area(fine, new Uint8Array(fine.source.length).fill(1))).toBeCloseTo(area(wall, new Uint8Array(12).fill(1)), 2);
  });
  it('leaves the rest of the face free for a spot to be made smooth, and is not moved by it', () => {
    // A bump on the face, 9 mm from what is protected.
    const lift = hand(), at: Vec3 = [c[0] - 9, c[1], 0], net = netOf(wall), bump = new Sculptor(wall, net, foldsOf(wall, net, D), sizes);
    bump.stroke({ kind: 'puff', radiusMm: 1.5, strength: 1, free: true, dabs: Array.from({ length: 1 }, () => [face, ...at] as [number, number, number, number]) });
    for (let i = 0; i < 8; i++) { const t = new TriTree(bump.positions, bump.indices).nearestTriangle(at[0], at[1], 1, 5), q = spotAround({ positions: bump.positions, indices: bump.indices }, { triangle: t, radiusMm: 0.1 }).centre; bump.stroke({ kind: 'puff', radiusMm: 1.5, strength: 1, free: true, dabs: [[t, ...q]] }); }
    const g = new Protection(live(lift), keptOf(lift)), before = live(bump), spot = Array.from(before.source.keys()).reduce((b, t) => { const d = Math.hypot(...spotAround(before, { triangle: t, radiusMm: 0.1 }).centre.map((q, k) => q - at[k]!)); return d < b[0]! ? [d, t] : b; }, [Infinity, -1])[1]!;
    const { mesh } = smoothSpots(engine, before, { spots: [{ triangle: spot, radiusMm: 3 }], keepColours: true, stay: g.within(before).map((t) => (t >= 0 ? 1 : 0)), kept: (m) => g.faces(m) });
    const high = (m: TriMesh): number => m.positions.reduce((h, v, i) => (i % 3 === 2 ? Math.max(h, v) : h), -Infinity);
    expect(high(before)).toBeGreaterThan(0.2);
    expect(high(mesh)).toBeLessThan(0.3 * high(before));
    expect(g.heldBy(mesh)).toBe(true);
    // Right over it, what is protected stays and the rest is made new.
    const over = smoothSpots(engine, wall, { spots: [{ triangle: face, radiusMm: 5 }], keepColours: true, stay: new Uint8Array(12), kept: (m) => g.faces(m) });
    expect(g.heldBy(over.mesh)).toBe(true);
  });
});
describe('colours of skin that was brushed', () => {
  const m: TriMesh & { source: Int32Array } = { ...slab(() => 0, 4, 1, 0), source: new Int32Array() };
  m.source = Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t);
  // Its place in the picture is where it lies, x and y.
  const uv = Float32Array.from({ length: (2 * m.positions.length) / 3 }, (_, i) => (m.positions[3 * (i >> 1) + (i % 2)]! + 4) / 8);
  it('stay with it, also when it is brushed again and on a part that is divided after', () => {
    const shift = (from: Float32Array, by: number): Float32Array => from.map((v, i) => (i % 3 === 0 && Math.hypot(from[i]!, from[i + 1]!) < 2.5 && from[i + 2]! > -1 ? v + by : v));
    const fine = madeFine(m, 0.5) as typeof m, one = { ...fine, positions: shift(fine.positions, 0.2) }, places = new LookPlaces(one, fine.positions), two = { ...one, positions: shift(one.positions, 0.15) }, both = new LookPlaces(two, one.positions, places), last = madeFine(two, 0.3) as typeof m;
    const seen = (mesh: typeof m, its?: LookPlaces) => { const { positions, uv: at } = partPicture(mesh, m, { uv }, its); return Array.from({ length: positions.length / 3 }, (_, v) => ({ at: [positions[3 * v]!, positions[3 * v + 1]!, positions[3 * v + 2]!] as Vec3, uv: [at![2 * v]!, at![2 * v + 1]!] })).filter((q) => q.at[2] === 0); };
    // Each point of the finest one lies between points of `two`, whose own places are known.
    for (const [mesh, its] of [[one, places], [two, both], [last, both]] as const) {
      let off = 0;
      for (const q of seen(mesh, its)) if (Math.hypot(q.at[0], q.at[1]) < 1.5) off = Math.max(off, Math.abs(q.uv[0]! - (q.at[0] - (mesh === one ? 0.2 : 0.35) + 4) / 8));
      expect(off).toBeLessThan(1e-4);
    }
    // Looked up from where it lies now it is that much off.
    expect(Math.max(...seen(two).filter((q) => Math.hypot(q.at[0], q.at[1]) < 1).map((q) => Math.abs(q.uv[0]! - (q.at[0] - 0.35 + 4) / 8)))).toBeGreaterThan(0.02);
  });
});
it('a model that was changed is as sound as before, or it is said', () => {
  const two = (x: number, size = 2): TriMesh => { const a = box(10, 10, 10), b = box(size, size, size, x, 4, 4); return { positions: Float32Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...[...b.indices].map((i) => i + a.positions.length / 3)]) }; };
  expect(soundAs(engine, two(20), two(15))).toBe(true);
  // All of the small one inside the large one: no triangles cross.
  expect(soundAs(engine, two(4), two(15))).toBe(false);
  expect(soundAs(engine, two(9), two(15))).toBe(false);
});

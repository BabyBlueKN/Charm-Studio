/** What is protected stays exactly as it is, whichever tool works beside it or over it (`Protection`). */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, foldsOf, fromStretches, loadEngine, makeReady, netOf, Protection, rebuildArea, samePaint, Sculptor, smoothArea, smoothSpots, stretches, madeFine, type Engine, type ReadyJob, type ReadySizes, type TriMesh, type Vec3 } from '../src';
import { noise, slab } from './brushShapes';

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

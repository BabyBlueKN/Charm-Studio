import { expect, it } from 'vitest';
import { checkMesh, connect, insideLoop, loadEngine, placesAround, smoothArea, type Vec3 } from '../src/index';

it('chooses what is seen inside a loop drawn around a rough crease, and makes only that smooth', async () => {
  const engine = await loadEngine(), q = engine.Manifold.sphere(20, 160).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  const p = m.positions, rough = (x: number, y: number, z: number): boolean => y < 0 && Math.abs(z - 6) < 2 && Math.abs(x) < 9;
  // A long rough crease on the front: points pushed in and out, as an AI model leaves them.
  for (let i = 0; i < p.length; i += 3) if (rough(p[i]!, p[i + 1]!, p[i + 2]!)) { const s = 1 + 0.04 * Math.sin(37 * i); p[i]! *= s; p[i + 1]! *= s; p[i + 2]! *= s; }
  const eye: Vec3 = [0, -120, 6], corners: Vec3[] = [[-11, -18, 2.5], [11, -18, 2.5], [11, -18, 9.5], [-11, -18, 9.5]];
  const ways = corners.map((c) => { const d = c.map((v, k) => v - eye[k]!), l = Math.hypot(...d); return d.map((v) => v / l) as Vec3; });
  const chosen = insideLoop(m, eye, ways), mid = (t: number) => [0, 1, 2].map((k) => (p[3 * m.indices[3 * t]! + k]! + p[3 * m.indices[3 * t + 1]! + k]! + p[3 * m.indices[3 * t + 2]! + k]!) / 3);
  let front = 0, back = 0, crease = 0, missed = 0;
  for (let t = 0; t < chosen.length; t++) {
    const [x, y, z] = mid(t);
    if (chosen[t]) (y! < 1 ? front++ : back++);
    if (rough(x!, y!, z!) && Math.abs(x!) < 8) (chosen[t] ? crease++ : missed++);
  }
  expect(back).toBe(0);
  expect(front).toBeGreaterThan(0);
  expect(missed).toBe(0);
  expect(crease).toBeGreaterThan(20);

  const bumpy = (mesh: typeof m, on: (c: number[]) => boolean): number => {
    // How far points sit from the ball of 20: the crease pushed them up to 0.8 mm.
    let most = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) { const c = [mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!]; if (on(c)) most = Math.max(most, Math.abs(Math.hypot(...c) - 20)); }
    return most;
  };
  const inCrease = (c: number[]) => rough(c[0]!, c[1]!, c[2]!) && Math.abs(c[0]!) < 7, far = (c: number[]) => c[1]! > 5;
  const before = bumpy(m, inCrease), r = smoothArea(engine, m, { chosen, keepColours: true });
  expect(checkMesh(engine, r.mesh).ready).toBe(true);
  expect(before).toBeGreaterThan(0.5);
  expect(bumpy(r.mesh, inCrease)).toBeLessThan(0.35 * before);
  // The back of the ball is as it was.
  expect(bumpy(r.mesh, far)).toBeLessThan(0.02);
});

it('chooses nothing hidden behind the part, nor what is turned away', async () => {
  const engine = await loadEngine(), q = engine.Manifold.sphere(20, 64).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  const eye: Vec3 = [0, -100, 0], ways = ([[-30, 0, -30], [30, 0, -30], [30, 0, 30], [-30, 0, 30]] as Vec3[]).map((c) => { const d = c.map((v, k) => v - eye[k]!), l = Math.hypot(...d); return d.map((v) => v / l) as Vec3; });
  const chosen = insideLoop(m, eye, ways);
  m.indices.forEach((_, i) => { if (i % 3 === 0 && chosen[i / 3]) expect(m.positions[3 * m.indices[i]! + 1]!).toBeLessThan(2); });
  expect(chosen.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.3 * chosen.length);
});

it('shows the surface around the points a check found, near points as one place', async () => {
  const engine = await loadEngine(), q = engine.Manifold.cube([40, 40, 20]).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  // Two points on one edge of the top 3 mm apart, one far away on a corner of the bottom.
  const places = placesAround(m, [[10, 0, 20], [13, 0, 20], [40, 40, 0]], 1.5);
  expect(places).toHaveLength(2);
  // A big box has big triangles: what is near the point is chosen though its middle is far.
  for (const list of places) expect(list.length).toBeGreaterThan(0);
  expect(placesAround(m, [], 1.5)).toEqual([]);
  expect(placesAround(m, [[20, 20, 60]], 1.5)).toEqual([]);
});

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
  const inCrease = (c: number[]) => rough(c[0]!, c[1]!, c[2]!) && Math.abs(c[0]!) < 7;
  // The loop on the ball is about 22 by 7 mm; with its strip of at most 5 mm and the triangles at its border, nothing further out may move.
  const nearLoop = (c: number[]) => c[1]! < 0 && Math.abs(c[0]!) < 11 + 6.5 && Math.abs(c[2]! - 6) < 3.5 + 6.5;
  const before = bumpy(m, inCrease);
  for (const how of [{ chosen, keepColours: true }, { loop: { eye, ways }, keepColours: true }]) {
    const r = smoothArea(engine, m, how);
    expect(checkMesh(engine, r.mesh).ready).toBe(true);
    expect(before).toBeGreaterThan(0.5);
    expect(bumpy(r.mesh, inCrease)).toBeLessThan(0.35 * before);
    // Everything away from the loop is where it was, to the last bit: each point that was there still is, and no point is new.
    const name = (q: Float32Array, i: number) => `${q[i]},${q[i + 1]},${q[i + 2]}`, was = new Set<string>(), now = new Set<string>();
    for (let i = 0; i < p.length; i += 3) was.add(name(p, i));
    for (let i = 0; i < r.mesh.positions.length; i += 3) now.add(name(r.mesh.positions, i));
    let kept = 0;
    for (let i = 0; i < p.length; i += 3) if (!nearLoop([p[i]!, p[i + 1]!, p[i + 2]!])) { kept++; expect(now.has(name(p, i))).toBe(true); }
    expect(kept).toBeGreaterThan(0.8 * (p.length / 3));
    for (let i = 0; i < r.mesh.positions.length; i += 3) if (!was.has(name(r.mesh.positions, i))) expect(nearLoop([r.mesh.positions[i]!, r.mesh.positions[i + 1]!, r.mesh.positions[i + 2]!])).toBe(true);
  }
});

it('makes only what lies in a small loop new on a box of large triangles', async () => {
  const engine = await loadEngine(), q = engine.Manifold.cube([40, 40, 40]).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  const eye: Vec3 = [20, -200, 20];
  // A loop of 2 by 2 mm on the front, once around the middle of a triangle and once away from the middles of both.
  for (const [cx, cz] of [[40 / 3, 80 / 3], [29, 9], [20.4, 19.6]] as const) {
    const ways = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => { const d = [cx + i - eye[0], 0 - eye[1], cz + j - eye[2]], l = Math.hypot(...d); return d.map((v) => v / l) as Vec3; });
    // The whole triangles: all that could be chosen before they are divided. Far too much, or nothing.
    const whole = insideLoop(m, eye, ways).reduce((a, b) => a + b, 0);
    expect(whole).toBeLessThan(2);
    const r = smoothArea(engine, m, { loop: { eye, ways }, keepColours: false }), o = r.mesh.positions;
    expect(checkMesh(engine, r.mesh).ready).toBe(true);
    expect(r.newTriangles).toBeGreaterThan(10);
    // Flat stays flat: the box is as large as it was.
    expect(Math.abs(r.addedMm3)).toBeLessThan(0.01);
    // The loop reaches 1.42 mm from its middle to its corners, the strip around 4 mm2 is 0.61 mm, and the triangles there are up to 0.31 mm.
    const reach = Math.SQRT2 + 0.61 + 0.35, onBox = (c: number[]) => c.every((v) => v > -0.01 && v < 40.01) && c.some((v) => Math.abs(v) < 0.01 || Math.abs(v - 40) < 0.01);
    let moved = 0, most = 0;
    for (let i = 0; i < o.length; i += 3) {
      const c = [o[i]!, o[i + 1]!, o[i + 2]!], from = Math.hypot(c[0]! - cx, c[1]!, c[2]! - cz);
      // Every point is still on the skin of the box, the eight corners among them.
      expect(onBox(c)).toBe(true);
      if (from < reach) moved++;
      // Points away from the loop are corners of the box, or lie where a side of a triangle was halved; none is made by the new skin.
      else most = Math.max(most, from);
    }
    expect(moved).toBeGreaterThan(20);
    expect(most).toBeGreaterThan(25);
    for (const corner of [[0, 0, 0], [40, 0, 0], [0, 40, 0], [40, 40, 0], [0, 0, 40], [40, 0, 40], [0, 40, 40], [40, 40, 40]]) {
      let near = Infinity;
      for (let i = 0; i < o.length; i += 3) near = Math.min(near, Math.hypot(o[i]! - corner[0]!, o[i + 1]! - corner[1]!, o[i + 2]! - corner[2]!));
      expect(near).toBeLessThan(0.01);
    }
    // The new skin is only in and around the loop: every triangle made new has its middle within reach of the loop.
    const x = r.mesh.indices;
    r.mesh.source.forEach((s, t) => {
      if (s >= 0 || s === -1) return;
      const mid = [0, 1, 2].map((k) => (o[3 * x[3 * t]! + k]! + o[3 * x[3 * t + 1]! + k]! + o[3 * x[3 * t + 2]! + k]!) / 3);
      expect(Math.hypot(mid[0]! - cx, mid[1]!, mid[2]! - cz)).toBeLessThan(reach);
    });
  }
});

it('takes a bump away under a small loop on a box, and leaves the box around it', async () => {
  // A box with a low bump on its front, in triangles as large as the modeller left them.
  const engine = await loadEngine(), bump = engine.Manifold.sphere(1.2, 24).scale([1, 0.4, 1]).translate([13, 0, 27]), q = engine.Manifold.cube([40, 40, 40]).add(bump).getMesh();
  const m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), eye: Vec3 = [13, -200, 27];
  const ways = Array.from({ length: 24 }, (_, i) => { const d = [1.6 * Math.cos(i / 24 * 2 * Math.PI), 200, 1.6 * Math.sin(i / 24 * 2 * Math.PI)], l = Math.hypot(...d); return d.map((v) => v / l) as Vec3; });
  const r = smoothArea(engine, m, { loop: { eye, ways }, keepColours: false }), o = r.mesh.positions;
  expect(checkMesh(engine, r.mesh).ready).toBe(true);
  // The bump stood 0.48 mm out; it is all but gone, and the box did not get a dent for it.
  let out = 0, dent = 0;
  for (let i = 0; i < o.length; i += 3) { out = Math.max(out, -o[i + 1]!); dent = Math.max(dent, Math.hypot(o[i]! - 13, o[i + 2]! - 27) < 5 && o[i + 1]! < 1 ? o[i + 1]! : 0); }
  expect(out).toBeLessThan(0.05);
  expect(dent).toBeLessThan(0.05);
  expect(r.addedMm3).toBeLessThan(0);
  expect(r.addedMm3).toBeGreaterThan(-3);
});

it('takes in a shallow pit that hides behind its rim, and no deep hole', async () => {
  const engine = await loadEngine(), q = engine.Manifold.sphere(20, 160).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  const p = m.positions, x = m.indices, eye: Vec3 = [0, -120, 60];
  // Two points on the front pushed in: one by 2.5 mm, one by 4 mm. Seen from above, the upper sides of both pits hide behind the rim.
  const nearest = (c: Vec3): number => { let best = 0, least = Infinity; for (let i = 0; i < p.length; i += 3) { const d = Math.hypot(p[i]! - c[0], p[i + 1]! - c[1], p[i + 2]! - c[2]); if (d < least) [best, least] = [i / 3, d]; } return best; };
  const shallow = nearest([-6, -19, 2]), deep = nearest([6, -19, 2]);
  for (const [v, by] of [[shallow, 2.5], [deep, 4]] as const) for (let k = 0; k < 3; k++) p[3 * v + k]! *= 1 - by / 20;
  const ways = ([[-11, -19, -6], [11, -19, -6], [11, -19, 10], [-11, -19, 10]] as Vec3[]).map((c) => { const d = c.map((v, k) => v - eye[k]!), l = Math.hypot(...d); return d.map((v) => v / l) as Vec3; });
  const at = (v: number): number[] => { const all: number[] = []; for (let t = 0; t < x.length / 3; t++) if (x[3 * t] === v || x[3 * t + 1] === v || x[3 * t + 2] === v) all.push(t); return all; };
  const of = (v: number, sizes?: Parameters<typeof insideLoop>[4]): number[] => { const c = insideLoop(m, eye, ways, undefined, sizes); return at(v).filter((t) => c[t]); };
  // Some of each pit is seen, and some is not.
  for (const v of [shallow, deep]) {
    expect(of(v, { pitRounds: 0 }).length).toBeGreaterThan(0);
    expect(of(v, { pitRounds: 0 }).length).toBeLessThan(at(v).length);
  }
  // The shallow one is taken whole, and it is the limit on depth that lets it in.
  expect(of(shallow)).toEqual(at(shallow));
  expect(of(shallow, { pitMm: 0.05 })).toEqual(of(shallow, { pitRounds: 0 }));
  // The deep one is left as it is seen, and it is the limit on depth that keeps it out.
  expect(of(deep)).toEqual(of(deep, { pitRounds: 0 }));
  expect(of(deep, { pitMm: 50, pitOfLoop: 9 })).toEqual(at(deep));
});

it('chooses only the sides of a solid that face the eye', async () => {
  const engine = await loadEngine(), q = engine.Manifold.tetrahedron().scale(10).getMesh(), m = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  const eye: Vec3 = [0, -100, 0], ways = ([[-30, 0, -30], [30, 0, -30], [30, 0, 30], [-30, 0, 30]] as Vec3[]).map((c) => { const d = c.map((v, k) => v - eye[k]!), l = Math.hypot(...d); return d.map((v) => v / l) as Vec3; });
  const p = m.positions, x = m.indices, facing = (t: number): boolean => {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => p[3 * x[3 * t + k]! + i]!)) as [number[], number[], number[]];
    const u = b.map((v, i) => v - a[i]!), w = c.map((v, i) => v - a[i]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    return n[0]! * (eye[0] - a[0]!) + n[1]! * (eye[1] - a[1]!) + n[2]! * (eye[2] - a[2]!) > 0;
  };
  const chosen = insideLoop(m, eye, ways);
  expect(chosen).toHaveLength(4);
  expect([0, 1, 2, 3].filter(facing)).toHaveLength(2);
  expect([0, 1, 2, 3].filter((t) => chosen[t])).toEqual([0, 1, 2, 3].filter(facing));
  // The same when it is in small triangles: nothing creeps around its edges to the back.
  const fine = engine.Manifold.tetrahedron().scale(10).refine(24).getMesh(), f = connect({ positions: Float32Array.from(fine.vertProperties), indices: fine.triVerts });
  const all = insideLoop(f, eye, ways);
  let front = 0, back = 0, missed = 0;
  for (let t = 0; t < all.length; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => f.positions[3 * f.indices[3 * t + k]! + i]!)) as [number[], number[], number[]];
    const u = b.map((v, i) => v - a[i]!), w = c.map((v, i) => v - a[i]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const faces = n[0]! * (eye[0] - a[0]!) + n[1]! * (eye[1] - a[1]!) + n[2]! * (eye[2] - a[2]!) > 0;
    if (all[t]) (faces ? front++ : back++);
    else if (faces) missed++;
  }
  expect(back).toBe(0);
  expect(missed).toBe(0);
  expect(front).toBeGreaterThan(1000);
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

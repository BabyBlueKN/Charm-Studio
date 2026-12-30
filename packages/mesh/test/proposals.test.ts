import { expect, it } from 'vitest';
import { checkMesh, colourGroups, connect, cutColours, inRegion, jointPicks, loadEngine, madeLike, packChoice, regionsAt, regionTree, shownGroups, triangleArea, unpackChoice, type GroupNotes } from '../src/index';
import { sphere } from './shapes';

function figure(n: number) {
  // Sweep two spherical profiles joined by a cylindrical neck of radius 4.
  const m = sphere(1, n);
  for (let i = 0; i < m.positions.length; i += 3) {
    const z = 32 * m.positions[i + 2]! + 12;
    const r = Math.sqrt(Math.max(0, 400 - z * z, 100 - (z - 34) ** 2, z > 0 && z < 34 ? 16 : 0));
    const scale = r / (Math.hypot(m.positions[i]!, m.positions[i + 1]!) || 1);
    m.positions[i]! *= scale;
    m.positions[i + 1]! *= scale;
    m.positions[i + 2] = z;
  }
  return connect(m);
}

it('estimates the head on a narrow neck and leaves a plain ball alone', () => {
  const m = figure(100), ball = connect(sphere(20));
  expect(jointPicks(m, regionTree(m), 2)).toHaveLength(1);
  expect(jointPicks(ball, regionTree(ball), 2)).toHaveLength(0);
});

/**
 * A turtle: a low, wide shell, four legs out to the corners, and a flat, wide head sunk into the front of the shell with no neck. Only a
 * low dome of the head shows: 44 mm wide, much less long. 41,000 triangles.
 */
async function turtle() {
  const M = (await loadEngine()).Manifold;
  let all = M.sphere(1, 96).scale([40, 50, 16]).add(M.sphere(1, 64).scale([22, 16, 8]).translate([0, -43, 4]));
  for (const [x, y] of [[30, 30], [-30, 30], [30, -30], [-30, -30]] as const) {
    all = all.add(M.cylinder(28, 6, 5, 32).rotate([0, 90, 0]).rotate([0, 0, (Math.atan2(y, x) * 180) / Math.PI]).translate([0.8 * x, 0.8 * y, -2]));
  }
  const g = all.refineToLength(1.5).getMesh();
  return connect({ positions: Float32Array.from(g.vertProperties), indices: g.triVerts });
}

it('offers the four legs of a turtle, but not the top of its head, which is wider than long (CX-35g)', async () => {
  const m = await turtle(), tree = regionTree(m), picks = jointPicks(m, tree, 8);
  // Where each pick lies: the middle of its piece.
  const middles = picks.map((p) => {
    const sum = [0, 0, 0];
    let n = 0;
    inRegion(tree, regionsAt(tree, p.triangle).regions[p.step]!).forEach((yes, t) => {
      if (!yes) return;
      for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) sum[j]! += m.positions[3 * m.indices[3 * t + k]! + j]!;
      n += 3;
    });
    return sum.map((v) => v / n);
  });
  expect(middles).toHaveLength(4);
  for (const [x, y] of middles as [number, number][]) {
    expect(Math.abs(x)).toBeGreaterThan(30);
    expect(Math.abs(y)).toBeGreaterThan(30);
  }
});

it.each([2, 3])('makes %i closed parts from coloured bands', async (count) => {
  const engine = await loadEngine(), mesh = connect(sphere(20, 36));
  const rgb = new Uint8Array(mesh.indices.length);
  mesh.source.forEach((_, t) => {
    const z = [0, 1, 2].reduce((v, k) => v + mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! / 3, 0);
    rgb.set(z > 10 ? [255, 0, 0] : count === 3 && z < -10 ? [0, 255, 0] : [0, 0, 255], 3 * t);
  });
  const groups = colourGroups(mesh, rgb, 6, 2, 0.4);
  expect(groups).toHaveLength(count);
  expect(colourGroups(mesh, rgb, 2, 2, 0.4)).toHaveLength(2);
  const parts = cutColours(engine, mesh, groups.slice(1).map((g) => g.object));
  expect(parts).toHaveLength(count);
  for (const { mesh: part } of parts) {
    expect(checkMesh(engine, part).issues).toEqual([]);
    expect(part.source.includes(-1)).toBe(true);
    let error = 0;
    part.indices.forEach((v, i) => {
      if (part.source[Math.floor(i / 3)] === -1) error = Math.max(error, Math.abs(Math.abs(part.positions[3 * v + 2]!) - 10));
    });
    expect(error).toBeLessThan(0.07);
  }
});

it('keeps a thin stripe with its surroundings even when it has a large area', () => {
  const mesh = connect(sphere(10, 100)), rgb = new Uint8Array(mesh.indices.length);
  mesh.source.forEach((_, t) => {
    const z = [0, 1, 2].reduce((v, k) => v + mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! / 3, 0);
    rgb.set(z > 0 && z < 0.32 ? [255, 0, 0] : [0, 0, 255], 3 * t);
  });
  expect(colourGroups(mesh, rgb, 6, 2, 0.2)).toHaveLength(2);
  expect(colourGroups(mesh, rgb, 6, 2, 0.4)).toHaveLength(1);
});

it('still makes the other colours when one cannot be cut out, and says which', async () => {
  const engine = await loadEngine(), mesh = connect(sphere(20, 36));
  const top = Uint8Array.from(mesh.source, (_, t) => Number([0, 1, 2].reduce((v, k) => v + mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! / 3, 0) > 10));
  // One triangle alone is nothing that can be cut out.
  const speck = Uint8Array.from(mesh.source, (_, t) => Number(t === top.indexOf(0)));
  const skipped: { index: number; why: string }[] = [];
  const parts = cutColours(engine, mesh, [packChoice(mesh, speck), packChoice(mesh, top)], undefined, skipped);
  expect(parts.map((p) => p.chosen)).toEqual([false, true]);
  expect(skipped.map((s) => s.index)).toEqual([0]);
  expect(skipped[0]!.why.length).toBeGreaterThan(10);
  for (const { mesh: part } of parts) expect(checkMesh(engine, part).issues).toEqual([]);
  // As before for a caller that does not ask: the reason is thrown. And when nothing can be cut, also for one that does.
  expect(() => cutColours(engine, mesh, [packChoice(mesh, speck), packChoice(mesh, top)])).toThrow();
  expect(() => cutColours(engine, mesh, [packChoice(mesh, speck)], undefined, [])).toThrow();
});

it('takes a small eye of several colours off whole, keeps a large one as one part of its colour, and lets a speck go with the colour around it', async () => {
  const mesh = connect(sphere(20, 96)), rgb = new Uint8Array(mesh.indices.length);
  const at = (t: number) => [0, 1, 2].map((k) => [0, 1, 2].reduce((v, c) => v + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0));
  mesh.source.forEach((_, t) => {
    const [x, y, z] = at(t), eye = Math.hypot(x! - 8, z! - 6), cheek = Math.hypot(x! + 9, z! + 4), speck = Math.hypot(x! - 2, z! + 14);
    const front = y! < 0;
    rgb.set(front && eye < 1.2 ? [255, 255, 255] : front && eye < 3 ? [10, 10, 10] : front && eye < 6 ? [250, 250, 250] : front && cheek < 5 ? [220, 40, 40] : front && speck < 1.6 ? [220, 40, 40] : [40, 90, 220], 3 * t);
  });
  const plain = colourGroups(mesh, rgb, 6, 2, 0.4), notes = { nested: 0, merged: 0, whole: 0 }, small = { nested: 0, merged: 0, whole: 0 };
  // The eye is about 110 mm2: below 400 it is not split by its colours and comes off whole, last; below 50 it is a part of its colour.
  const whole = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 }, small);
  expect(whole).toHaveLength(3);
  expect(small.whole).toBe(1);
  expect(whole.at(-1)!.whole).toBe(true);
  const inWhole = unpackChoice(mesh, whole.at(-1)!.object);
  mesh.source.forEach((_, t) => { const [x, y, z] = at(t); if (y! < 0 && Math.hypot(x! - 8, z! - 6) < 5.5) expect(inWhole[t]).toBe(1); });
  const made = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 50 }, notes);
  // As colours: blue, white, black and red. As parts: blue (the rest), the eye (white, with its pupil and light), the cheek.
  expect(plain).toHaveLength(4);
  expect(made).toHaveLength(3);
  expect(notes.nested).toBeGreaterThanOrEqual(2);
  expect(notes.merged).toBeGreaterThanOrEqual(1);
  const eye = made.find((g) => g.rgb[0]! > 200 && g.rgb[2]! > 200)!, red = made.find((g) => g.rgb[0]! > 200 && g.rgb[2]! < 100)!;
  const inEye = unpackChoice(mesh, eye.object), inRed = unpackChoice(mesh, red.object);
  mesh.source.forEach((_, t) => {
    const [x, y, z] = at(t);
    if (y! < 0 && Math.hypot(x! - 8, z! - 6) < 5.5) expect(inEye[t]).toBe(1);
    if (y! < 0 && Math.hypot(x! - 2, z! + 14) < 1) expect(inRed[t]).toBe(0);
  });
});

it('joins two small patches side by side once, rather than letting them swap colours', () => {
  // A big blue ball, and apart from it a small ball painted half red, half green: both halves are too small to be parts.
  const big = sphere(20, 64), little = sphere(1.3, 32), n = big.positions.length / 3;
  const mesh = connect({ positions: Float32Array.from([...big.positions, ...Array.from(little.positions, (v, i) => (i % 3 === 0 ? v + 40 : v))]), indices: Uint32Array.from([...big.indices, ...Array.from(little.indices, (v) => v + n)]) });
  const rgb = new Uint8Array(mesh.indices.length);
  mesh.source.forEach((_, t) => {
    const x = [0, 1, 2].reduce((v, c) => v + mesh.positions[3 * mesh.indices[3 * t + c]!]! / 3, 0), y = [0, 1, 2].reduce((v, c) => v + mesh.positions[3 * mesh.indices[3 * t + c]! + 1]! / 3, 0);
    rgb.set(x < 30 ? [40, 90, 220] : y < 0 ? [220, 40, 40] : [40, 200, 60], 3 * t);
  });
  const notes = { nested: 0, merged: 0, whole: 0 }, made = colourGroups(mesh, rgb, 6, 0.1, 0.1, { leastMm2: 25, widthMm: 2, clusterMm2: 400 }, notes);
  // The small ball is one colour now, as one part: it touches nothing else, so it cannot go with the rest.
  expect(notes.merged).toBe(1);
  expect(made).toHaveLength(2);
  const ball = unpackChoice(mesh, made[1]!.object);
  mesh.source.forEach((_, t) => expect(ball[t]).toBe(t >= big.indices.length / 3 ? 1 : 0));
});

/** A painted ball for the tests below: `paint` gives the colour of the triangle around a point; `cut`: triangles that are faces of a cut. */
function painted(n: number, paint: (x: number, y: number, z: number, t: number) => number[], cut?: (x: number, y: number, z: number) => boolean) {
  const mesh = connect(sphere(20, n)), rgb = new Uint8Array(mesh.indices.length);
  const at = (t: number) => [0, 1, 2].map((k) => [0, 1, 2].reduce((v, c) => v + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0)) as [number, number, number];
  mesh.source.forEach((_, t) => {
    const [x, y, z] = at(t);
    rgb.set(paint(x, y, z, t), 3 * t);
    if (cut?.(x, y, z)) mesh.source[t] = -1;
  });
  return { mesh, rgb, at };
}
const BLUE = [40, 90, 220], RED = [220, 40, 40], GREEN = [40, 200, 60];

it('puts the colour that covers the most once the specks are gone first, as the rest', () => {
  // Red covers a little more than blue, but blue is full of green specks that go with it: then blue covers the most.
  const { mesh, rgb } = painted(96, (_x, _y, z, t) => (z > 0.4 ? RED : t % 7 === 0 ? GREEN : BLUE));
  const groups = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 });
  expect(groups.map((g) => g.rgb)).toEqual([BLUE, RED]);
});

it('keeps two small patches that together are large enough as one part, instead of letting both go', () => {
  // A red disc, too small alone, with a green one half on its edge: together they are large enough to be a part.
  const { mesh, rgb, at } = painted(192, (x, y, z) => (y < 0 && Math.hypot(x - 0.8, z) < 2 ? GREEN : y < 0 && Math.hypot(x + 1, z) < 3 ? RED : BLUE));
  const notes = { nested: 0, merged: 0, whole: 0 }, groups = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 1 }, notes);
  expect(groups).toHaveLength(2);
  const part = unpackChoice(mesh, groups[1]!.object);
  mesh.source.forEach((_, t) => { const [x, y, z] = at(t); if (y < 0 && Math.hypot(x + 1, z) < 2.4) expect(part[t]).toBe(1); });
});

it('still finds an eye on a part that was cut, where faces of the cut touch its pupil', () => {
  const eye = (x: number, z: number) => Math.hypot(x - 8, z - 6);
  const { mesh, rgb, at } = painted(96, (x, y, z) => (y < 0 && eye(x, z) < 3 ? [10, 10, 10] : y < 0 && eye(x, z) < 6 ? [250, 250, 250] : BLUE), (x, y, z) => y < 0 && x > 8 && Math.abs(z - 6) < 0.5);
  const notes = { nested: 0, merged: 0, whole: 0 }, groups = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 }, notes);
  expect(notes.nested).toBeGreaterThanOrEqual(1);
  expect(notes.whole).toBe(1);
  expect(groups).toHaveLength(2);
  const inEye = unpackChoice(mesh, groups[1]!.object);
  mesh.source.forEach((s, t) => { const [x, y, z] = at(t); if (s >= 0 && y < 0 && eye(x, z) < 5.5) expect(inEye[t]).toBe(1); });
});

it('takes two eyes off together as one part, each with all its colours, apart from a large patch of the same white', () => {
  const eye = (x: number, z: number, cx: number) => Math.hypot(x - cx, z - 8);
  // Two eyes (white, black pupil) on the front, and a large white band on the back: the band is a part of its own, not with the eyes.
  const { mesh, rgb, at } = painted(160, (x, y, z) => {
    const e = y < 0 ? Math.min(eye(x, z, -6), eye(x, z, 6)) : 99;
    return e < 1.8 ? [10, 10, 10] : e < 4 ? [250, 250, 250] : y > 8 ? [250, 250, 250] : BLUE;
  });
  const notes = { nested: 0, merged: 0, whole: 0 }, groups = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 }, notes);
  expect(notes.whole).toBe(2);
  expect(groups.map((g) => !!g.whole)).toEqual([false, false, true]);
  const eyes = unpackChoice(mesh, groups[2]!.object), band = unpackChoice(mesh, groups[1]!.object);
  mesh.source.forEach((_, t) => {
    const [x, y, z] = at(t), e = Math.min(eye(x, z, -6), eye(x, z, 6));
    if (y < 0 && e < 3.5) expect(eyes[t]).toBe(1);
    if (y > 9) { expect(band[t]).toBe(1); expect(eyes[t]).toBe(0); }
  });
});

it('refuses colours that would be cut otherwise than shown, as one mostly on places repaired since the model was opened', () => {
  // Red on top covers the most, but it is all on repaired places that look like one triangle, and so does more of the green and blue:
  // read again, one of them would take the other. A small repaired place inside the blue is no matter.
  const { mesh, rgb } = painted(96, (x, _y, z) => (z > 4 ? RED : x > 0 ? GREEN : BLUE));
  const repaired = (t: number) => [0, 1, 2].reduce((v, c) => v + mesh.positions[3 * mesh.indices[3 * t + c]! + 2]! / 3, 0) > 4;
  const height = (t: number) => [0, 1, 2].reduce((v, c) => v + mesh.positions[3 * mesh.indices[3 * t + c]! + 2]! / 3, 0);
  const top = { ...mesh, source: mesh.source.map((s, t) => (repaired(t) || height(t) < -8 ? -2 : s)) };
  expect(() => colourGroups(top, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 })).toThrow(/repaired or made smooth/);
  // Where each repaired place looks like the triangle it lies on, the choice names it, and red is cut as it is shown.
  const named = { ...mesh, source: mesh.source.map((s, t) => (repaired(t) ? madeLike(s) : s)) }, groups = colourGroups(named, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 });
  const red = groups.find((g) => g.rgb.join() === RED.join())!;
  expect(groups).toHaveLength(3);
  expect(unpackChoice(named, red.object)).toEqual(Uint8Array.from(mesh.source, (_, t) => Number(rgb[3 * t] === RED[0] && rgb[3 * t + 1] === RED[1])));
  const spot = { ...mesh, source: mesh.source.map((s, t) => { const z = [0, 1, 2].reduce((v, c) => v + mesh.positions[3 * mesh.indices[3 * t + c]! + 2]! / 3, 0); return z < -19 ? -2 : s; }) };
  expect(colourGroups(spot, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 })).toHaveLength(3);
});

it('groups an eye the same whether the face of a cut across it is thin or wide', () => {
  const eye = (x: number, z: number) => Math.hypot(x - 8, z - 6), paint = (x: number, y: number, z: number) => (y < 0 && eye(x, z) < 3 ? GREEN : y < 0 && eye(x, z) < 7 ? RED : BLUE);
  const seen = [0.25, 1].map((w) => {
    const { mesh, rgb } = painted(192, paint, (x, y, z) => y < 0 && x > 6 && Math.abs(z - 6) < w);
    const notes = { whole: 0, nested: 0, merged: 0 }, groups = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 }, notes);
    return { groups: groups.length, whole: notes.whole, cut: mesh.source.filter((s) => s === -1).length };
  });
  expect(seen[0]!.cut).toBeGreaterThan(0);
  expect(seen[0]!.groups).toBe(seen[1]!.groups);
  expect(seen[0]!.whole).toBe(1);
  expect(seen[1]!.whole).toBe(1);
});

it('gives no colours for a part that is all faces of cuts', () => {
  const { mesh, rgb } = painted(32, () => BLUE, () => true);
  expect(colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 })).toEqual([]);
});

it('leaves out a colour that reads back as nothing, so that every colour given can be saved and cut', () => {
  // A tiny red spot at the top (the triangles around its point), on a place repaired since the model was opened, that looks like the
  // same triangle as a larger blue place, with only faces of cuts around it: small enough to pass the check, but nothing of it would be cut. Before, it came back with an empty choice that a
  // saved file could not hold.
  const { mesh, rgb, at } = painted(96, () => BLUE);
  let pole = 0;
  for (let v = 0; v < mesh.positions.length / 3; v++) if (mesh.positions[3 * v + 2]! > mesh.positions[3 * pole + 2]!) pole = v;
  const red = new Set(mesh.source.map((_, t) => t).filter((t) => [0, 1, 2].some((c) => mesh.indices[3 * t + c] === pole) && at(t)[0] > 0));
  const corners = new Set([...red].flatMap((t) => [0, 1, 2].map((c) => mesh.indices[3 * t + c]!)));
  mesh.source.forEach((_, t) => {
    if (red.has(t)) { mesh.source[t] = -2; rgb.set(RED, 3 * t); return; }
    rgb.set(BLUE, 3 * t);
    // Most of the ball is cut away: only a cap is left of its skin, so the red is not too small a share to be a colour of its own.
    if (at(t)[2] < 19.6 || [0, 1, 2].some((c) => corners.has(mesh.indices[3 * t + c]!))) mesh.source[t] = -1;
    else if (at(t)[1] > 0) mesh.source[t] = -2;
  });
  const groups = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 });
  expect(groups.map((g) => g.rgb)).toEqual([BLUE]);
  expect(groups.every((g) => g.object !== '')).toBe(true);
});

const SIZES = { leastMm2: 25, widthMm: 2, clusterMm2: 400 };

it('refuses a colour that is only on repaired places, also when it is not the largest', () => {
  // Blue covers the most; the red cap is all on places repaired since the model was opened, and looks like the same triangle as a larger
  // place in the blue; green is as opened. Read again, the red would silently be part of the body. Before, red was left out ahead of the check, and blue and green came back as if all was well.
  const { mesh, rgb, at } = painted(96, (_x, _y, z) => (z > 10 ? RED : z < -10 ? GREEN : BLUE));
  const cap = { ...mesh, source: mesh.source.map((s, t) => (at(t)[2] > -9 ? -2 : s)) };
  expect(() => colourGroups(cap, rgb, 6, 2, 0.4, SIZES)).toThrow(/repaired or made smooth/);
  expect(() => colourGroups(cap, rgb, 6, 2, 0.4)).toThrow(/repaired or made smooth/);
});

it('refuses an eye of several colours on a model that is repaired all over, instead of a part with nothing to cut', () => {
  const eye = (x: number, z: number) => Math.hypot(x - 8, z - 6);
  const { mesh, rgb } = painted(96, (x, y, z) => (y < 0 && eye(x, z) < 3 ? [10, 10, 10] : y < 0 && eye(x, z) < 6 ? [250, 250, 250] : BLUE));
  // As opened, the eye comes off whole.
  const opened = colourGroups(mesh, rgb, 6, 2, 0.4, SIZES);
  expect(opened.map((g) => !!g.whole)).toEqual([false, true]);
  // Repaired all over: before, the eye came back alone, with an empty choice.
  const all = { ...mesh, source: mesh.source.map(() => -2) };
  expect(() => colourGroups(all, rgb, 6, 2, 0.4, SIZES)).toThrow(/repaired or made smooth/);
});

it('never gives more parts than asked for, the small things of several colours counted', () => {
  const eye = (x: number, z: number) => Math.hypot(x - 8, z - 6);
  // Blue, with an eye (white, black pupil) on the front, a white band on the back and a black one below: three colours, four parts.
  const { mesh, rgb, at } = painted(128, (x, y, z) => (y < 0 && eye(x, z) < 3 ? [10, 10, 10] : y < 0 && eye(x, z) < 6 ? [250, 250, 250] : y > 12 ? [250, 250, 250] : z < -14 ? [10, 10, 10] : BLUE));
  const free = colourGroups(mesh, rgb, 6, 2, 0.4, SIZES);
  expect(free.map((g) => !!g.whole)).toEqual([false, false, false, true]);
  const eyes = free.at(-1)!.object, inEye = unpackChoice(mesh, eyes);
  // The pupil and the white around it, both.
  let pupil = 0, white = 0;
  mesh.source.forEach((_, t) => { const [x, y, z] = at(t); if (y < 0 && eye(x, z) < 2.5) { pupil++; expect(inEye[t]).toBe(1); } else if (y < 0 && eye(x, z) > 3.5 && eye(x, z) < 5.5) { white++; expect(inEye[t]).toBe(1); } });
  expect(pupil).toBeGreaterThan(10);
  expect(white).toBeGreaterThan(10);
  // With two parts only two colours are told apart from the start, so there is no eye of several colours to find.
  expect(colourGroups(mesh, rgb, 2, 2, 0.4, SIZES)).toHaveLength(2);
  for (const most of [4, 3]) {
    const notes = { nested: 0, merged: 0, whole: 0 }, groups = colourGroups(mesh, rgb, most, 2, 0.4, SIZES, notes);
    expect(groups).toHaveLength(most);
    expect(groups.every((g) => g.object !== '')).toBe(true);
    // The eye stays whole, pupil and white together, as it was found: only the colours are fewer. Before, fewer colours were told
    // apart from the start, and the pupil went to the body and the white to a colour.
    expect(groups.map((g) => !!g.whole)).toEqual([...Array.from({ length: most - 1 }, () => false), true]);
    expect(groups.at(-1)!.object).toBe(eyes);
    expect(groups[0]!.rgb).toEqual(BLUE);
    expect(notes.whole).toBe(1);
  }
  // The same on a part that was cut, where what the colours read back as is checked: the eye is still one part.
  const cut = painted(128, (x, y, z) => (y < 0 && eye(x, z) < 3 ? [10, 10, 10] : y < 0 && eye(x, z) < 6 ? [250, 250, 250] : y > 12 ? [250, 250, 250] : z < -14 ? [10, 10, 10] : BLUE), (_x, _y, z) => z > 19);
  const checked = colourGroups(cut.mesh, cut.rgb, 3, 2, 0.4, SIZES);
  expect(checked.map((g) => !!g.whole)).toEqual([false, false, true]);
  const kept = unpackChoice(cut.mesh, checked[2]!.object);
  cut.mesh.source.forEach((_, t) => { const [x, y, z] = cut.at(t); if (y < 0 && eye(x, z) < 5.5) expect(kept[t]).toBe(1); });
});

it('keeps the body the largest when a colour goes with another to stay within the part limit, and says which went where', () => {
  const eye = (x: number, z: number) => Math.hypot(x, z + 13), MAGENTA = [220, 40, 170], WHITE = [250, 250, 250], BLACK = [10, 10, 10];
  // Bands: blue below (the body, with an eye in it), red, a narrow magenta one, white, black on top. Five colours and the eye: six parts.
  const { mesh, rgb } = painted(128, (x, y, z) => (y < 0 && eye(x, z) < 2 ? BLACK : y < 0 && eye(x, z) < 4.5 ? WHITE : z < -6 ? BLUE : z < 6 ? RED : z < 9.5 ? MAGENTA : z < 14 ? WHITE : BLACK));
  const free: GroupNotes = { nested: 0, merged: 0, whole: 0 };
  expect(colourGroups(mesh, rgb, 6, 2, 0.4, SIZES, free)).toHaveLength(6);
  expect(free.limited).toEqual([]);
  const notes: GroupNotes = { nested: 0, merged: 0, whole: 0 };
  const groups = colourGroups(mesh, rgb, 5, 2, 0.4, SIZES, notes);
  expect(groups.map((g) => !!g.whole)).toEqual([false, false, false, false, true]);
  expect(groups[0]!.rgb).toEqual(BLUE);
  // Magenta covers the least and is most like red; with it red would cover more than the body, so the body takes it instead.
  expect(notes.limited).toEqual([{ from: MAGENTA, to: BLUE, body: true }]);
  const area = groups.map((g) => unpackChoice(mesh, g.object).reduce((s, yes, t) => s + (yes ? triangleArea(mesh.positions, mesh.indices, t) : 0), 0));
  for (const a of area.slice(1)) expect(a).toBeLessThanOrEqual(area[0]!);
  // Red is as it was painted: nothing of the magenta band is in it.
  expect(area[groups.findIndex((g) => g.rgb[0] === RED[0] && g.rgb[2] === RED[2])]!).toBeLessThan(1600);
});

it('shows each colour on the triangles its choice reads back as, on a part as opened, one that was cut and one with repaired places', () => {
  const eye = (x: number, z: number) => Math.hypot(x - 8, z - 6), look = (x: number, y: number, z: number): [number, number, number] => (y < 0 && eye(x, z) < 3 ? [10, 10, 10] : y < 0 && eye(x, z) < 6 ? [250, 250, 250] : z > 10 ? RED : z < -10 ? GREEN : BLUE);
  const opened = painted(96, look), cut = painted(96, look, (x, y, z) => y < 0 && x > 8 && Math.abs(z - 6) < 0.5), kinds: number[] = [];
  const mended = { ...cut.mesh, source: cut.mesh.source.map((s, t) => (s >= 0 && cut.at(t)[1] > 5 ? madeLike(s) : s)) };
  for (const [mesh, rgb] of [[opened.mesh, opened.rgb], [cut.mesh, cut.rgb], [mended, cut.rgb]] as const) for (const sizes of [undefined, SIZES]) {
    const { groups, masks } = shownGroups(mesh, rgb, 6, 2, 0.4, sizes);
    expect(masks).toHaveLength(groups.length);
    groups.forEach((g, i) => expect(masks[i]).toEqual(unpackChoice(mesh, g.object)));
    expect(colourGroups(mesh, rgb, 6, 2, 0.4, sizes)).toEqual(groups);
    kinds.push(groups.length);
  }
  // Three colours and the eye, or the eye in its two colours.
  expect(kinds).toEqual([5, 4, 5, 4, 5, 4]);
});

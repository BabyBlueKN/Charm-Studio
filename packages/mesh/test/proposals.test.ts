import { expect, it } from 'vitest';
import { checkMesh, colourGroups, connect, cutColours, jointPicks, loadEngine, packChoice, regionTree, unpackChoice } from '../src/index';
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

it('leaves a small eye of several colours with the rest, keeps a large one as one part, and lets a speck go with the colour around it', async () => {
  const mesh = connect(sphere(20, 96)), rgb = new Uint8Array(mesh.indices.length);
  const at = (t: number) => [0, 1, 2].map((k) => [0, 1, 2].reduce((v, c) => v + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0));
  mesh.source.forEach((_, t) => {
    const [x, y, z] = at(t), eye = Math.hypot(x! - 8, z! - 6), cheek = Math.hypot(x! + 9, z! + 4), speck = Math.hypot(x! - 2, z! + 14);
    const front = y! < 0;
    rgb.set(front && eye < 1.2 ? [255, 255, 255] : front && eye < 3 ? [10, 10, 10] : front && eye < 6 ? [250, 250, 250] : front && cheek < 5 ? [220, 40, 40] : front && speck < 1.6 ? [220, 40, 40] : [40, 90, 220], 3 * t);
  });
  const plain = colourGroups(mesh, rgb, 6, 2, 0.4), notes = { nested: 0, merged: 0, ignored: 0 }, small = { nested: 0, merged: 0, ignored: 0 };
  // The eye is about 110 mm2: below 400 it is not split; below 50 it counts as large and comes off as one part.
  const left = colourGroups(mesh, rgb, 6, 2, 0.4, { leastMm2: 25, widthMm: 2, clusterMm2: 400 }, small);
  expect(left).toHaveLength(2);
  expect(small.ignored).toBe(1);
  const inRest = unpackChoice(mesh, left[0]!.object);
  mesh.source.forEach((_, t) => { const [x, y, z] = at(t); if (y! < 0 && Math.hypot(x! - 8, z! - 6) < 5.5) expect(inRest[t]).toBe(1); });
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
  const notes = { nested: 0, merged: 0, ignored: 0 }, made = colourGroups(mesh, rgb, 6, 0.1, 0.1, { leastMm2: 25, widthMm: 2, clusterMm2: 400 }, notes);
  // The small ball is one colour now, as one part: it touches nothing else, so it cannot go with the rest.
  expect(notes.merged).toBe(1);
  expect(made).toHaveLength(2);
  const ball = unpackChoice(mesh, made[1]!.object);
  mesh.source.forEach((_, t) => expect(ball[t]).toBe(t >= big.indices.length / 3 ? 1 : 0));
});

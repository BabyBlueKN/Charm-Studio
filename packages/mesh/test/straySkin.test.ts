import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { cutPull, loadEngine, triangleArea, type PullSizes } from '../src';
import { shortenHidden, withoutStraySkin } from '../src/object';

// A sheet of 60 x 20 squares of 1 mm. The rest has the first ten columns, the part all others but for what a test gives to the rest.
const WIDE = 60, HIGH = 20, LIMIT = 0.6;
const at = (x: number, y: number): number => 2 * (WIDE * y + x);
function sheet(): { positions: Float32Array; indices: Uint32Array } {
  const point = (x: number, y: number): number => (WIDE + 1) * y + x, positions: number[] = [], indices: number[] = [];
  for (let y = 0; y <= HIGH; y++) for (let x = 0; x <= WIDE; x++) positions.push(x, y, 0);
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) indices.push(point(x, y), point(x + 1, y), point(x + 1, y + 1), point(x, y), point(x + 1, y + 1), point(x, y + 1));
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
/** Which of these triangles of the rest are of the part afterwards. */
function goes(rest: readonly number[], nearMm?: number, hidden: readonly number[] = [], most = { share: 0.05, mostMm2: 15, others: 0.1 }, behind: readonly number[] = rest): boolean[] {
  const mesh = sheet(), count = mesh.indices.length / 3, mine = Uint8Array.from({ length: count }, (_, t) => Number(Math.floor(t / 2) % WIDE >= 10)), seen = new Uint8Array(count).fill(1);
  for (const t of rest) mine[t] = 0;
  for (const t of hidden) seen[t] = 0;
  withoutStraySkin(mesh, mine, seen, LIMIT, most, nearMm, Uint8Array.from(mine, (_, t) => Number(behind.includes(t))));
  return rest.map((t) => mine[t] === 1);
}
const block = (x: number, y: number, size: number): number[] => Array.from({ length: size * size }, (_, i) => at(x + (i % size), y + Math.floor(i / size))).flatMap((t) => [t, t + 1]);

describe('slivers of skin on the wrong side of a cut', () => {
  it('go with the part round them, and larger ones stay', () => {
    expect(goes([at(40, 10)])).toEqual([true]);
    expect(goes(block(40, 10, 3)).some(Boolean)).toBe(false);
  });

  it('go with it also when they are a little larger, on a large hidden face', () => {
    // 200 mm2, all hidden but for 2 mm2.
    const face = Array.from({ length: 200 }, (_, i) => at(30 + (i % 20), 5 + Math.floor(i / 20))).flatMap((t) => [t, t + 1]);
    expect(goes(face, undefined, face.slice(4)).every(Boolean)).toBe(true);
    expect(goes(face, undefined, face.slice(40)).some(Boolean)).toBe(false);
  });

  it('stay above the smallest size when no earlier cut had chosen them: the tip of a shoe, a button or a claw that is still to come', () => {
    // 11 of 400 mm2 are in sight, far from its own side, with the numbers of the app.
    const { strayHidden, strayNearMm } = splitterDefaults.straySkin, face = Array.from({ length: 400 }, (_, i) => at(25 + (i % 30), 3 + Math.floor(i / 30))).flatMap((t) => [t, t + 1]), skin = face.slice(0, 22);
    expect(goes(face, strayNearMm, face.slice(22), strayHidden, skin).every(Boolean)).toBe(true);
    expect(goes(face, strayNearMm, face.slice(22), strayHidden, []).some(Boolean)).toBe(false);
    // Nor when a piece of it is of something else.
    expect(goes(face, strayNearMm, face.slice(22), strayHidden, skin.slice(4)).some(Boolean)).toBe(false);
    // A sliver goes as before.
    expect(goes([at(40, 10)], strayNearMm, [], strayHidden, [])).toEqual([true]);
  });

  it('are found at once, however many there are', () => {
    // The skin of each side was gone through again for every one of them: 2,000 on this sheet took minutes.
    const wide = 400, high = 400, point = (x: number, y: number): number => (wide + 1) * y + x, positions: number[] = [], indices: number[] = [];
    for (let y = 0; y <= high; y++) for (let x = 0; x <= wide; x++) positions.push(x, y, 0);
    for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) indices.push(point(x, y), point(x + 1, y), point(x + 1, y + 1), point(x, y), point(x + 1, y + 1), point(x, y + 1));
    const mesh = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }, mine = Uint8Array.from({ length: indices.length / 3 }, (_, t) => Number(Math.floor(t / 2) % wide >= 10)), few = Array.from({ length: 2000 }, (_, i) => 2 * (wide * (4 + 7 * Math.floor(i / 50)) + 30 + 7 * (i % 50)));
    for (const t of few) mine[t] = 0;
    const began = performance.now();
    withoutStraySkin(mesh, mine, new Uint8Array(mine.length).fill(1), LIMIT, splitterDefaults.straySkin.strayHidden, splitterDefaults.straySkin.strayNearMm);
    expect(few.every((t) => mine[t] === 1)).toBe(true);
    expect(performance.now() - began).toBeLessThan(15_000);
  }, 60_000);

  it('stay where they are close to the skin of their own side', () => {
    expect(goes([at(12, 10), at(40, 10)], 4)).toEqual([false, true]);
    expect(goes([at(12, 10), at(40, 10)])).toEqual([true, true]);
  });

  it('stay also when only one end of them comes close', () => {
    // 14 mm long, its middle 9 mm from the skin of its own side and its end 2 mm.
    const long = Array.from({ length: 14 }, (_, i) => at(12 + i, 10)), hidden = long.map((t) => t + 1), all = [...long, ...hidden];
    expect(goes(all, 4, all.slice(1)).some(Boolean)).toBe(false);
    expect(goes(all.map((t) => t + 2 * 20), 4, all.slice(1).map((t) => t + 2 * 20)).every(Boolean)).toBe(true);
  });

  it('go with it when an earlier cut left up to 15 mm2 of them on a hidden face, and not when they are all skin', () => {
    // As the app asks for it: 6 of 24 mm2 is skin, as on the ring of a vase, where they stood up as a peak.
    const { strayHidden, strayNearMm } = splitterDefaults.straySkin, face = Array.from({ length: 24 }, (_, i) => at(40 + (i % 6), 8 + Math.floor(i / 6))).flatMap((t) => [t, t + 1]);
    expect(goes(face, strayNearMm, face.slice(12), strayHidden).every(Boolean)).toBe(true);
    expect(goes(face.slice(0, 12), strayNearMm, [], strayHidden).some(Boolean)).toBe(false);
  });

  it('do not stay for being close to another leftover', () => {
    const larger = block(50, 10, 3), moved = goes([at(54, 11), ...larger], 4);
    expect(moved[0]).toBe(true);
    expect(moved.slice(1).some(Boolean)).toBe(false);
  });
});

describe('the line between two parts in a hidden face', () => {
  const sizes = splitterDefaults.straySkin.shortHidden;
  it('grows short, and the skin stays as it is', () => {
    // The part has all from 15 mm up, and a tongue of 8 x 6 mm down into a hidden face that is 20 mm wide.
    const mesh = sheet(), x = (t: number): number => Math.floor(t / 2) % WIDE, y = (t: number): number => Math.floor(Math.floor(t / 2) / WIDE), count = mesh.indices.length / 3;
    const mine = Uint8Array.from({ length: count }, (_, t) => Number(y(t) >= 15 || (y(t) >= 9 && x(t) >= 26 && x(t) < 34))), seen = Uint8Array.from({ length: count }, (_, t) => Number(!(y(t) < 15 && x(t) >= 20 && x(t) < 40))), skin = mine.filter((_, t) => seen[t]);
    shortenHidden(mesh, mine, seen, sizes);
    // It reached down to 9 mm, on triangles of 1 mm; the body below has finer ones.
    const low = mine.reduce((l, v, t) => (v && !seen[t] ? Math.min(l, y(t)) : l), HIGH);
    expect(low).toBeGreaterThanOrEqual(11);
    expect(mine.filter((_, t) => seen[t])).toEqual(skin);
  });

  it('pulls no spike down where an arm was under the rim of a shirt', async () => {
    // A body of 40 x 20 x 60 mm. The shirt is all from 40 mm up, and an arm of 14 mm hung down from there.
    const engine = await loadEngine(), { Manifold } = engine, m = Manifold.cube([40, 20, 60], true).translate(0, 0, 30).refineToLength(0.5).getMesh(), mesh = { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), colours: new Uint8Array(m.triVerts.length) };
    const middle = (t: number, k: number): number => (mesh.positions[3 * mesh.indices[3 * t]! + k]! + mesh.positions[3 * mesh.indices[3 * t + 1]! + k]! + mesh.positions[3 * mesh.indices[3 * t + 2]! + k]!) / 3, count = mesh.indices.length / 3;
    const arm = (t: number): boolean => middle(t, 1) < -9.99 && Math.abs(middle(t, 0)) < 7 && middle(t, 2) > 20 && middle(t, 2) < 40, source = Int32Array.from({ length: count }, (_, t) => (arm(t) ? -1 : t)), on = Uint8Array.from({ length: count }, (_, t) => Number(!arm(t) && middle(t, 2) > 40));
    const reach = (shortHidden?: typeof sizes): number => {
      const r = cutPull(engine, { ...mesh, source } as Parameters<typeof cutPull>[1], on, { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm, ...(shortHidden && { shortHidden }) });
      return Math.min(...r.parts.filter((q) => q.chosen).map((q) => q.mesh.positions.reduce((low, v, i) => (i % 3 === 2 ? Math.min(low, v) : low), Infinity)));
    };
    // The rim is at 40 mm.
    expect(reach()).toBeLessThan(35.5);
    expect(reach(sizes)).toBeGreaterThan(37.3);
  }, 120_000);
});

describe('the flat face behind a seam that is not even', () => {
  it('carries the part below when it lies on it', async () => {
    // A post of 30 x 30 mm, with a seam at 30 mm that goes up and down by 0.4 mm as the colors of a picture do.
    const engine = await loadEngine(), m = engine.Manifold.cube([30, 30, 60], true).translate(0, 0, 30).refineToLength(1).getMesh(), mesh = { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), colours: new Uint8Array(m.triVerts.length) };
    const middle = (t: number, k: number): number => [0, 1, 2].reduce((sum, c) => sum + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0), on = Uint8Array.from({ length: mesh.indices.length / 3 }, (_, t) => Number(middle(t, 2) > 30 + 0.4 * Math.sin(1.3 * (middle(t, 0) + 2 * middle(t, 1)))));
    const stands = (flat: NonNullable<PullSizes['flat']>): number => {
      const r = cutPull(engine, mesh, on, { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm, flat }), below = r.parts.find((q) => !q.chosen)!.mesh, high = below.positions.reduce((a, v, i) => (i % 3 === 2 ? Math.max(a, v) : a), -Infinity);
      // What lies within half a layer of the plate once it is turned over.
      return below.indices.reduce((sum, _, i) => (i % 3 === 0 && [0, 1, 2].every((c) => below.positions[3 * below.indices[i + c]! + 2]! > high - 0.1) ? sum + triangleArea(below.positions, below.indices, i / 3) : sum), 0);
    };
    expect(stands(splitterDefaults.pullFlat)).toBeLessThan(300);
    expect(stands({ ...splitterDefaults.pullFlat, ...splitterDefaults.pullStands })).toBeGreaterThan(500);
  }, 120_000);
  it('never costs the way out: where the higher face is refused, the cut is the one without it', async () => {
    const engine = await loadEngine(), m = engine.Manifold.cube([30, 30, 60], true).translate(0, 0, 30).refineToLength(1).getMesh(), mesh = { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), colours: new Uint8Array(m.triVerts.length) };
    const middle = (t: number, k: number): number => [0, 1, 2].reduce((sum, c) => sum + mesh.positions[3 * mesh.indices[3 * t + c]! + k]! / 3, 0), on = Uint8Array.from({ length: mesh.indices.length / 3 }, (_, t) => Number(middle(t, 2) > 30 + 0.4 * Math.sin(1.3 * (middle(t, 0) + 2 * middle(t, 1)))));
    const { pastMm, ...kept } = splitterDefaults.pullStands, top = (r: ReturnType<typeof cutPull>): number => r.parts.find((q) => q.chosen)!.volumeMm3;
    const cut = (flat: NonNullable<PullSizes['flat']>, fits?: (made: ReturnType<typeof cutPull>) => boolean): ReturnType<typeof cutPull> => cutPull(engine, mesh, on, { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm, flat }, undefined, false, undefined, fits);
    const low = cut(splitterDefaults.pullFlat), high = cut({ ...splitterDefaults.pullFlat, pastMm });
    expect(Math.abs(top(low) - top(high))).toBeGreaterThan(50);
    // Whoever asked turns the higher face down: counted from the start, the whole way would be lost with it.
    const fits = (made: ReturnType<typeof cutPull>): boolean => Math.abs(top(made) - top(high)) > 1, now = cut({ ...splitterDefaults.pullFlat, pastMm, ...kept }, fits);
    expect(now.at).toBe(low.at);
    expect(top(now)).toBeCloseTo(top(low), 3);
    let before: number | null = null;
    try { before = cut({ ...splitterDefaults.pullFlat, pastMm }, fits).at; } catch { /* No way at all. */ }
    expect(before).not.toBe(low.at);
  }, 120_000);
});

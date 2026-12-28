import { describe, expect, it } from 'vitest';
import { connect, type TriMesh } from '../src/index';
import { inRegion, regionsAt, regionTree, tidyChoice } from '../src/regions';
import { sphere } from './shapes';

/** A large ball with a small one growing out of it, as one closed surface: every point is pushed out to the farther of the two. */
function ballOnBall(size = 1): TriMesh {
  const m = sphere(1, 90), p = m.positions;
  for (let i = 0; i < p.length; i += 3) {
    const d = [p[i]!, p[i + 1]!, p[i + 2]!], to = d[2]!; // the small ball sits on top: centre 55, radius 12, on one of 50
    const inside = 55 * 55 * to * to - 55 * 55 + 12 * 12, far = inside > 0 && to > 0 ? Math.max(50, 55 * to + Math.sqrt(inside)) : 50;
    for (let k = 0; k < 3; k++) p[i + k] = size * far * d[k]!;
  }
  return connect(m);
}
const centreOf = (m: TriMesh, t: number): number[] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0));
const areaOf = (tree: { triangleMm2: Float32Array }, chosen: Uint8Array): number => chosen.reduce((s, v, t) => s + v * tree.triangleMm2[t]!, 0);
const topOf = (m: TriMesh): number => {
  let best = 0;
  for (let t = 0; t < m.indices.length / 3; t++) if (centreOf(m, t)[2]! > centreOf(m, best)[2]!) best = t;
  return best;
};

describe('regionTree', () => {
  it('finds a ball on a ball by the crease around it, at any size', () => {
    for (const size of [1, 0.2, 5]) {
      const m = ballOnBall(size), tree = regionTree(m), { regions, best } = regionsAt(tree, topOf(m)), chosen = tidyChoice(tree, inRegion(tree, regions[best]!));
      // The small ball starts where the two meet: 51 high on the large one.
      const wrong = [...chosen].filter((v, t) => (v === 1) !== Math.hypot(...centreOf(m, t)) > size * 50.05).length;
      expect(wrong / chosen.reduce((s, v) => s + v, 0)).toBeLessThan(0.06);
    }
  });
  it('finds a painted spot, and takes the shine on it along', () => {
    const m = connect(sphere(50, 80)), n = m.indices.length / 3, colours = new Uint8Array(3 * n);
    const spot = (t: number): number => { const c = centreOf(m, t); return Math.hypot(c[0]! - 50, c[1]!, c[2]!); };
    let at = 0;
    for (let t = 0; t < n; t++) {
      colours.set(spot(t) < 6 ? [255, 235, 235] : spot(t) < 20 ? [200, 20, 30] : [40, 80, 200], 3 * t);
      if (Math.abs(spot(t) - 13) < Math.abs(spot(at) - 13)) at = t;
    }
    const tree = regionTree(m, colours), { regions, best } = regionsAt(tree, at), chosen = tidyChoice(tree, inRegion(tree, regions[best]!));
    let right = 0;
    for (let t = 0; t < n; t++) if (spot(t) < 20) right += tree.triangleMm2[t]!;
    expect(Math.abs(areaOf(tree, chosen) / right - 1)).toBeLessThan(0.05);
  });
  it('gives regions that grow, each inside the next, and ends', () => {
    const m = ballOnBall(), tree = regionTree(m), { regions } = regionsAt(tree, topOf(m));
    const masks = regions.map((r) => inRegion(tree, r));
    masks.forEach((l, i) => {
      expect(Math.abs(areaOf(tree, l) / tree.areaMm2[regions[i]!]! - 1)).toBeLessThan(1e-3);
      if (i) expect(masks[i - 1]!.every((v, t) => v <= l[t]!)).toBe(true);
    });
    expect(tree.parent.filter((v) => v < 0)).toHaveLength(1);
  });
});

it('tidyChoice leaves a face that looks out of the hair to itself', () => {
  // Hair over half of a ball, with a face in it, a sixth of the hair in size.
  const m = connect(sphere(50, 80)), tree = regionTree(m), n = m.indices.length / 3, out = (t: number): number[] => { const c = centreOf(m, t), l = Math.hypot(...c); return c.map((v) => v / l); };
  const face = Uint8Array.from({ length: n }, (_, t) => { const d = out(t); return Number(d[0]! * Math.SQRT1_2 + d[2]! * Math.SQRT1_2 > 0.86); });
  const hair = Uint8Array.from({ length: n }, (_, t) => Number(out(t)[2]! > 0 && !face[t])), share = areaOf(tree, face) / areaOf(tree, hair);
  expect(share).toBeGreaterThan(0.14);
  expect(share).toBeLessThan(0.25);
  const tidy = tidyChoice(tree, hair), swallowed = Uint8Array.from(face, (v, t) => v & tidy[t]!);
  expect(areaOf(tree, swallowed) / areaOf(tree, face)).toBeLessThan(0.05);
});

it('tidyChoice leaves two separate pieces alone and drops specks', () => {
  const m = connect(sphere(50, 60)), tree = regionTree(m), n = m.indices.length / 3, chosen = new Uint8Array(n);
  for (let t = 0; t < n; t++) if (Math.abs(centreOf(m, t)[2]!) > 35) chosen[t] = 1;
  const speck = [...Array(n).keys()].find((t) => Math.abs(centreOf(m, t)[2]!) < 2)!;
  for (const t of [speck, ...[0, 1, 2].map((k) => tree.neighbours[3 * speck + k]!)]) chosen[t] = 1;
  const tidy = tidyChoice(tree, chosen);
  expect(tidy[speck]).toBe(0);
  for (let t = 0; t < n; t++) if (Math.abs(Math.abs(centreOf(m, t)[2]!) - 35) > 3) expect(tidy[t]).toBe(Math.abs(centreOf(m, t)[2]!) > 35 ? 1 : 0);
});

it('tidyChoice never loses what was chosen on a coarse model, where it is hardly more than its edge', () => {
  const m = connect(sphere(50, 12)), tree = regionTree(m), n = m.indices.length / 3;
  // One ring of triangles around the middle, and a cap far from it.
  const chosen = Uint8Array.from({ length: n }, (_, t) => Number(Math.abs(centreOf(m, t)[2]!) < 6 || centreOf(m, t)[2]! > 40)), tidy = tidyChoice(tree, chosen);
  expect(areaOf(tree, tidy) / areaOf(tree, chosen)).toBeGreaterThan(0.7);
  expect([...tidy.keys()].some((t) => tidy[t] && Math.abs(centreOf(m, t)[2]!) < 6)).toBe(true);
});

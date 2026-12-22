/**
 * Load of the print check on parts of two bodies made of long thin triangles (lead follow-up from the W-62a review, W-62b). Where a
 * part has more than one body, `resting` puts every triangle that does not stand upright into every cell of a grid that its bounding
 * box touches. Measured in Node 22 on the cloud workspace (2026-12-21), 49,952 triangles: 0.4 to 0.5 s and about 26 MB more memory with
 * the long sides along x; 14 s and 1.1 GB turned 0.3 rad; 27 s and 2.9 GB turned 45° (0.27 s and 29 MB of that without `resting`).
 * Since #180 `resting` puts a triangle only into the cells it covers, so the 45° case runs as a test too.
 */
import { describe, expect, it } from 'vitest';
import { printCheckDefaults } from '@charm-studio/defaults';
import { printCheck, TRI_CLASS, type TriMesh } from '../src';
import { join } from './shapes';

/** A slab `l` long along x, `w` wide and `h` high from (x, y, z), turned by `turn` about z; its top and bottom are cut into `n` strips that run its whole length. */
function slab(l: number, w: number, h: number, n: number, x = 0, y = 0, z = 0, turn = 0): TriMesh {
  const positions: number[] = [], indices: number[] = [], c = Math.cos(turn), s = Math.sin(turn);
  const at = (X: number, Y: number, Z: number): number => positions.push(X * c - Y * s, X * s + Y * c, Z) / 3 - 1;
  // Per strip line k: its corners at the start and the end, low and high.
  const v: number[][] = [];
  for (let k = 0; k <= n; k++) {
    const Y = y + (w * k) / n;
    v.push([at(x, Y, z), at(x + l, Y, z), at(x, Y, z + h), at(x + l, Y, z + h)]);
  }
  const quad = (a: number, b: number, q: number, d: number): void => void indices.push(a, b, q, a, q, d);
  for (let k = 0; k < n; k++) {
    const [a0, a1, a2, a3] = v[k]!, [b0, b1, b2, b3] = v[k + 1]!;
    quad(a0!, b0!, b1!, a1!); // bottom
    quad(a2!, a3!, b3!, b2!); // top
    quad(a0!, a2!, b2!, b0!); // the end at x
    quad(a1!, b1!, b3!, a3!); // the end at x + l
  }
  const [f0, f1, f2, f3] = v[0]!, [l0, l1, l2, l3] = v[n]!;
  quad(f0!, f1!, f3!, f2!); // front
  quad(l0!, l2!, l3!, l1!); // back
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** A slab on the plate, 200 by 20 by 2, and a narrower one lying on it: two bodies, `8n + 4 + 8(n - 7) + 4` triangles. */
const pair = (n: number, turn = 0): TriMesh => join(slab(200, 20, 2, n, 0, 0, 0, turn), slab(150, 10, 2, n - 7, 20, 5, 2, turn));

function timed(m: TriMesh) {
  const start = performance.now(), r = printCheck(m, [0, 0, -1], printCheckDefaults);
  return { r, ms: performance.now() - start };
}

describe('printCheck on long thin triangles in two bodies', () => {
  it('checks 50,000 triangles along x in a few seconds at most', () => {
    const m = pair(3125), { r, ms } = timed(m);
    expect(m.indices.length / 3).toBe(49952);
    // The upper slab lies on the lower one, which lies on the plate: nothing is wrong.
    expect(r).toMatchObject({ ok: true, issues: [], islands: 0 });
    expect(r.classes.filter((k) => k === TRI_CLASS.onPlate).length).toBe(6250);
    expect(r.classes.filter((k) => k === TRI_CLASS.overhang || k === TRI_CLASS.bridge).length).toBe(0);
    console.log(`printCheck, 49,952 long triangles along x, two bodies: ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(10000);
  });

  it('checks 8,000 triangles turned 45° in a few seconds at most', () => {
    const m = pair(500, Math.PI / 4), { r, ms } = timed(m);
    expect(m.indices.length / 3).toBe(7952);
    expect(r).toMatchObject({ ok: true, issues: [] });
    console.log(`printCheck, 7,952 long triangles at 45°, two bodies: ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(10000);
  });

  // Was 27 s and 2.9 GB in Node 22 (W-62b report), nearly all in `resting`; since #180 a triangle goes only into the cells it covers.
  it('checks 50,000 triangles turned 45° in a few seconds at most', () => {
    const { r, ms } = timed(pair(3125, Math.PI / 4));
    expect(r).toMatchObject({ ok: true, issues: [] });
    console.log(`printCheck, 49,952 long triangles at 45°, two bodies: ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(10000);
  });
});

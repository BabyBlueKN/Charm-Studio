import { expect, it } from 'vitest';
import { splitterDefaults as D } from '@charm-studio/defaults';
import { checkSeams } from '../src/seamCheck';
import type { TriMesh } from '../src/types';

const sizes = D.partsCheck.seam;
const palette = Uint8Array.of(1, 2);
const pieces = (mesh: TriMesh, printed?: Uint8Array) =>
  [...checkSeams(mesh, palette, sizes, 100, 0.4, undefined, printed)].filter(f => f?.kind === 'leftover');

it('stops when a collapsed skin fan cycles back to an interior edge', () => {
  // Bound reads so a regression fails instead of hanging the worker.
  let reads = 0;
  const source = new Proxy(Int32Array.of(0, 0, 0, -1), {
    get(target, key) {
      if (++reads > 100) throw Error('Skin fan did not terminate');
      return key === 'includes' ? target.includes.bind(target) : Reflect.get(target, key);
    },
  });
  const mesh = { positions: new Float32Array(15), indices: Uint32Array.of(0, 1, 2, 2, 1, 1, 1, 3, 1, 1, 0, 4), source };
  expect([...checkSeams(mesh, undefined, sizes, 100, 0.4)]).toEqual([]);
});

function chip(a: number, b: number): TriMesh {
  return { positions: Float32Array.of(0,0,0, 0.25,0,0, 0,1,0, 0,0,30),
    indices: Uint32Array.of(0,1,2, 1,0,3, 2,1,3, 0,2,3), source: Int32Array.of(a,b,-1,-1) };
}
it('borrows the original color for repaired skin on either side of a neck', () => {
  expect(pieces(chip(1,-2))).toHaveLength(1);
  expect(pieces(chip(-3,-2))).toHaveLength(1);
});

function detached(reverse: boolean, nearer: boolean): TriMesh {
  return {
    positions: Float32Array.of(0,0,0, 3,0,0, 3,0.2,0, 0,0.2,0, 0,0,1,
      4,0,0, 4,4,0, 4,0,4, 0,0,0.5, 4,0,0.5, 0,4,0.5),
    indices: Uint32Array.of(...(reverse ? [2,3,0, 0,1,2] : [0,1,2, 2,3,0]), 1,0,4, 3,2,4, 5,6,7, 8,9,10),
    source: Int32Array.of(0,0,-1,-1,1,nearer ? 0 : -1),
  };
}
it('finds contrasting skin behind closer skin of the same color', () => {
  expect(pieces(detached(true, true))).toHaveLength(1);
});
it('tests the whole detached patch in either triangle order', () => {
  for (const reverse of [true, false]) expect(pieces(detached(reverse, false))).toHaveLength(1);
});
it('uses the printed color per face even when both faces share an original', () => {
  expect(pieces(chip(0,1), Uint8Array.of(1,1,1,1))).toHaveLength(0);
  expect(pieces(chip(0,0), Uint8Array.of(2,1,1,1))).toHaveLength(1);
});

type Point = [number, number];
/** Closed prism. Only the bottom cap came from the cut. */
function prism(ring: Point[], rows = 1): TriMesh {
  const n = ring.length, p = new Float32Array(3 * ((rows + 1) * n + 2)), x = new Uint32Array(6 * (rows + 1) * n);
  const source = new Int32Array(x.length / 3);
  const top = (rows + 1) * n;
  p[3 * top + 2] = rows;
  for (let r = 0; r <= rows; r++) for (let i = 0; i < n; i++) {
    const a = r * n + i, b = r * n + (i + 1) % n;
    p.set([...ring[i]!, r], 3 * a);
    if (r < rows) x.set([a, b, b + n, a, b + n, a + n], 6 * a);
    else {
      x.set([a, b, top, b % n, i, top + 1], 6 * a);
      source[2 * a + 1] = -1;
    }
  }
  return { positions: p, indices: x, source };
}

it('pauses during a long seam even without findings', () => {
  const ring = Array.from({ length: 10000 }, (_, i): Point => [Math.cos(i * 2 * Math.PI / 10000), Math.sin(i * 2 * Math.PI / 10000)]);
  expect(checkSeams(prism(ring), palette, sizes, 100, 0.4).next().done).toBe(false);
});

it('yields throughout a million triangles with one connected color and a winding rim', () => {
  const ring = Array.from({ length: 50_000 }, (_, i): Point => {
    const a = 2 * Math.PI * i / 50_000, r = 45 + 3 * Math.cos(2500 * a);
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  const mesh = prism(ring, 9);
  expect(mesh.indices.length / 3).toBe(1_000_000);
  const start = performance.now();
  let last = start, longest = 0, pauses = 0;
  const findings: (string | number)[] = [];
  for (const hit of checkSeams(mesh, palette, sizes, 100, 0.4)) {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    if (hit) findings.push(hit.kind, Math.round(hit.mm / 1000));
    else pauses++;
  }
  const end = performance.now();
  console.info('Million triangles, ms', (end - start).toFixed(1), 'longest step, ms', Math.max(longest, end - last).toFixed(1), 'pauses', pauses);
  expect(pauses).toBeGreaterThan(mesh.indices.length * 2 / sizes.batch);
  // Its waves are even, so it is not ragged. But it is 30 m long, which is more than the check looks at closely.
  expect(findings).toEqual(['long-seam', 30]);
});

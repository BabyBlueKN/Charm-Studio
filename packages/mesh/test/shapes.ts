/** Test models built from triangles, so the expected numbers are known without the cutting library. */
import type { TriMesh } from '../src/index';

export function box(w: number, d: number, h: number, x = 0, y = 0, z = 0): TriMesh {
  const positions = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [x + (i & 1 ? w : 0), y + (i & 2 ? d : 0), z + (i & 4 ? h : 0)]));
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return { positions, indices: Uint32Array.from(quads.flatMap(([a, b, c, e]) => [a!, b!, c!, a!, c!, e!])) };
}

/** Lying ring around the y axis, so a horizontal plane meets it in two places. */
export function ring(R = 20, r = 5, n = 96, m = 48, x = 0): TriMesh {
  const positions: number[] = [], indices: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const a = (2 * Math.PI * (i + 0.37)) / n, b = (2 * Math.PI * (j + 0.21)) / m;
      const q = R + r * Math.cos(b);
      positions.push(x + q * Math.cos(a), r * Math.sin(b), q * Math.sin(a));
      const i1 = (i + 1) % n, j1 = (j + 1) % m, s = (u: number, v: number): number => u * m + v;
      indices.push(s(i, j), s(i, j1), s(i1, j1), s(i, j), s(i1, j1), s(i1, j));
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

export function sphere(r: number, n = 64, c: readonly number[] = [0, 0, 0]): TriMesh {
  const positions: number[] = [c[0]!, c[1]!, c[2]! - r], indices: number[] = [];
  for (let j = 1; j < n; j++) {
    for (let i = 0; i < 2 * n; i++) {
      const t = -Math.PI / 2 + (Math.PI * j) / n, a = (Math.PI * i) / n;
      positions.push(c[0]! + r * Math.cos(t) * Math.cos(a), c[1]! + r * Math.cos(t) * Math.sin(a), c[2]! + r * Math.sin(t));
    }
  }
  positions.push(c[0]!, c[1]!, c[2]! + r);
  const top = positions.length / 3 - 1, at = (j: number, i: number): number => 1 + (j - 1) * 2 * n + (i % (2 * n));
  for (let i = 0; i < 2 * n; i++) {
    indices.push(0, at(1, i + 1), at(1, i), at(n - 1, i), at(n - 1, i + 1), top);
    for (let j = 1; j < n - 1; j++) indices.push(at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j, i), at(j + 1, i + 1), at(j + 1, i));
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

export function join(...meshes: TriMesh[]): TriMesh {
  const positions: number[] = [], indices: number[] = [];
  for (const m of meshes) {
    const o = positions.length / 3;
    for (const v of m.positions) positions.push(v);
    for (const i of m.indices) indices.push(i + o);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

export function invert(m: TriMesh): TriMesh {
  const indices = m.indices.slice();
  for (let t = 0; t < indices.length; t += 3) [indices[t + 1], indices[t + 2]] = [indices[t + 2]!, indices[t + 1]!];
  return { positions: m.positions, indices };
}

/** The way an STL arrives: every triangle with three corners of its own. */
export function soup(m: TriMesh): TriMesh {
  return { positions: Float32Array.from([...m.indices].flatMap((i) => [...m.positions.subarray(3 * i, 3 * i + 3)])), indices: m.indices.map((_, i) => i) };
}

/** Body with two legs: one closed shell. A low plane meets both legs, each in a place of its own. */
export function table(): TriMesh {
  const xs = [0, 10, 30, 40], zs = [0, 30, 40];
  const solid = (i: number, k: number): boolean => k === 1 ? i >= 0 && i < 3 : k === 0 && (i === 0 || i === 2);
  const id = new Map<string, number>(), positions: number[] = [], indices: number[] = [];
  const v = (i: number, j: number, k: number): number => {
    const key = `${i},${j},${k}`;
    if (!id.has(key)) {
      id.set(key, id.size);
      positions.push(xs[i]!, j * 10, zs[k]!);
    }
    return id.get(key)!;
  };
  const quad = (a: number, b: number, c: number, d: number): void => void indices.push(a, b, c, a, c, d);
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 2; k++) {
      if (!solid(i, k)) continue;
      quad(v(i, 0, k), v(i + 1, 0, k), v(i + 1, 0, k + 1), v(i, 0, k + 1));
      quad(v(i, 1, k), v(i, 1, k + 1), v(i + 1, 1, k + 1), v(i + 1, 1, k));
      if (!solid(i - 1, k)) quad(v(i, 0, k), v(i, 0, k + 1), v(i, 1, k + 1), v(i, 1, k));
      if (!solid(i + 1, k)) quad(v(i + 1, 0, k), v(i + 1, 1, k), v(i + 1, 1, k + 1), v(i + 1, 0, k + 1));
      if (!solid(i, k - 1)) quad(v(i, 0, k), v(i, 1, k), v(i + 1, 1, k), v(i + 1, 0, k));
      if (!solid(i, k + 1)) quad(v(i, 0, k + 1), v(i + 1, 0, k + 1), v(i + 1, 1, k + 1), v(i, 1, k + 1));
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** Cells of 10 mm, one closed shell set per call. Faces between cells are left out; cells meeting only at an edge stay separate there. */
export function cells(list: readonly (readonly [number, number, number])[]): TriMesh {
  const has = new Set(list.map(String)), positions: number[] = [], indices: number[] = [];
  const faces: [number[], number[][]][] = [
    [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]], [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
    [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]], [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]],
    [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]], [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
  ];
  // A corner is shared by cells that meet face to face there, not by cells that only touch.
  const parent = new Map<string, string>();
  const root = (k: string): string => {
    const p = parent.get(k) ?? k;
    return p === k ? k : root(p);
  };
  const name = (c: readonly number[], at: readonly number[]): string => `${c.join()}/${at.join()}`;
  for (const c of list) {
    for (const [n, quad] of faces) {
      const next = c.map((v, k) => v + n[k]!);
      if (has.has(String(next))) for (const q of quad) {
        const at = q.map((v, k) => c[k]! + v), x = root(name(c, at)), y = root(name(next, at));
        if (x !== y) parent.set(x, y);
      }
    }
  }
  const id = new Map<string, number>();
  for (const c of list) {
    for (const [n, quad] of faces) {
      if (has.has(String(c.map((v, k) => v + n[k]!)))) continue;
      const [i, j, k, l] = quad.map((q) => {
        const at = q.map((v, a) => c[a]! + v), key = root(name(c, at));
        if (!id.has(key)) {
          id.set(key, id.size);
          positions.push(...at.map((v) => 10 * v));
        }
        return id.get(key)!;
      }) as [number, number, number, number];
      indices.push(i, j, k, i, k, l);
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** Same shape turned and moved, with coordinates rounded as a file would. */
export function turn(m: TriMesh, a: number, b: number, by: readonly number[] = [0, 0, 0]): TriMesh {
  const positions = m.positions.slice(), [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  for (let i = 0; i < positions.length; i += 3) {
    const x = m.positions[i]!, y = m.positions[i + 1]!, z = m.positions[i + 2]!, u = ca * x - sa * y, v = sa * x + ca * y;
    positions[i] = u + by[0]!;
    positions[i + 1] = cb * v - sb * z + by[1]!;
    positions[i + 2] = sb * v + cb * z + by[2]!;
  }
  return { positions, indices: m.indices };
}

/** A plate of 24 by 24 mm and 6 mm high in triangles of 0.3 mm, its top so deep at each point. */
export function slab(deep: (x: number, y: number) => number): TriMesh {
  const N = 80, S = 24, at = new Map<string, number>(), positions: number[] = [], indices: number[] = [];
  const id = (q: number[]): number => {
    const k = q.join();
    if (!at.has(k)) { at.set(k, positions.length / 3); const x = (q[0]! * S) / N, y = (q[1]! * S) / N; positions.push(x, y, q[2] === N ? 6 - deep(x, y) : (q[2]! * 4) / N); }
    return at.get(k)!;
  };
  for (const axis of [0, 1, 2]) for (const side of [0, N]) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const on = (a: number, b: number): number => { const q = [0, 0, 0]; q[axis] = side; q[(axis + 1) % 3] = a; q[(axis + 2) % 3] = b; return id(q); }, [a, b, c, d] = [on(i, j), on(i + 1, j), on(i + 1, j + 1), on(i, j + 1)];
    indices.push(...(side ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

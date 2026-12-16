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

/** Made-up slabs with a surface given by its height, with uneven triangles as a scanned or computed model has them. */
import type { TriMesh } from '../src/index';

/** Even noise from -1 to 1. */
export const noise = (i: number, j: number, seed = 1): number => { let h = (Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1; };
export interface Slab extends TriMesh { /** How many of the points are the upper surface: they come first. */ top: number; side: number; at(i: number, j: number): number }
/** `half`: from -half to half both ways. The bottom is flat, 20 mm below 0. */
export function slab(height: (x: number, y: number) => number, half = 12, step = 0.4, uneven = 0.25): Slab {
  const n = Math.round((2 * half) / step) + 1, p: number[] = [], x: number[] = [], at = (i: number, j: number): number => j * n + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const inside = i && j && i < n - 1 && j < n - 1, a = -half + i * step + (inside ? uneven * step * noise(i, j, 7) : 0), b = -half + j * step + (inside ? uneven * step * noise(i, j, 8) : 0);
    p.push(a, b, height(a, b));
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    if ((i + j) % 2) x.push(a, b, c, a, c, d); else x.push(a, b, d, b, c, d);
  }
  const rim = [...Array.from({ length: n - 1 }, (_, i) => at(i, 0)), ...Array.from({ length: n - 1 }, (_, j) => at(n - 1, j)), ...Array.from({ length: n - 1 }, (_, i) => at(n - 1 - i, n - 1)), ...Array.from({ length: n - 1 }, (_, j) => at(0, n - 1 - j))], low = p.length / 3;
  for (const v of rim) p.push(p[3 * v]!, p[3 * v + 1]!, -20);
  const middle = p.length / 3;
  p.push(0, 0, -20);
  rim.forEach((v, i) => { const k = (i + 1) % rim.length, w = rim[k]!; x.push(w, v, low + i, w, low + i, low + k, low + k, low + i, middle); });
  return { positions: Float32Array.from(p), indices: Uint32Array.from(x), top: n * n, side: n, at };
}

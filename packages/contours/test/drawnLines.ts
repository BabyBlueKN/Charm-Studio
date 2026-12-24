/** Pictures of dark lines on white, made up for a test. */
import type { Raster } from '../src/index';
import type { Vec2 } from '../src/types';

/** Dark lines on white, `width` pixels wide, with uneven edges; `away`: distance of a point from the nearest middle. `pale`: more lines, only `dark` as dark (0 to 1). */
export function drawn(size: number, width: number, away: (p: Vec2) => number, rough = 0.35, pale?: { away: (p: Vec2) => number; dark: number }): Raster {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const noise = rough * Math.sin(x * 1.7 + y * 0.9) * Math.cos(y * 1.3 - x * 0.7);
    const ink = (d: number) => 1 - Math.max(0, Math.min(1, d - width / 2 + noise + 0.5));
    data.set([...Array(3).fill(255 * (1 - Math.max(ink(away([x, y])), pale ? pale.dark * ink(pale.away([x, y])) : 0))), 255], (y * size + x) * 4);
  }
  return { width: size, height: size, data };
}
export const toLine = (a: Vec2, b: Vec2) => (p: Vec2) => { const u = [b[0] - a[0], b[1] - a[1]] as const, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2))); return Math.hypot(p[0] - a[0] - t * u[0], p[1] - a[1] - t * u[1]); };
export const toRing = (c: Vec2, r: number) => (p: Vec2) => Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - r);
export const least = (...f: ((p: Vec2) => number)[]) => (p: Vec2) => Math.min(...f.map((g) => g(p)));

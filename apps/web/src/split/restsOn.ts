/** Whether a part can still lie on a side that was chosen by hand, after it was cut again: what of it touches the plate then, against what did before. */
import { splitterDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';

/** The area a part stands on with this side down, mm²: all within its lowest corners. `down` has length 1. */
export function restArea(positions: ArrayLike<number>, down: Vec3): number {
  const high = (i: number): number => positions[i]! * down[0] + positions[i + 1]! * down[1] + positions[i + 2]! * down[2];
  let most = -Infinity;
  for (let i = 0; i < positions.length; i += 3) most = Math.max(most, high(i));
  const aside: Vec3 = Math.abs(down[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], c: Vec3 = [down[1] * aside[2] - down[2] * aside[1], down[2] * aside[0] - down[0] * aside[2], down[0] * aside[1] - down[1] * aside[0]], long = Math.hypot(...c);
  const u = c.map((v) => v / long) as Vec3, v: Vec3 = [down[1] * u[2] - down[2] * u[1], down[2] * u[0] - down[0] * u[2], down[0] * u[1] - down[1] * u[0]], low: [number, number][] = [];
  for (let i = 0; i < positions.length; i += 3) if (most - high(i) <= splitterDefaults.seamDrag.rest.withinMm) low.push([positions[i]! * u[0] + positions[i + 1]! * u[1] + positions[i + 2]! * u[2], positions[i]! * v[0] + positions[i + 1]! * v[1] + positions[i + 2]! * v[2]]);
  low.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // Round the lowest corners, once along each side.
  const side = (l: [number, number][]): [number, number][] => l.reduce<[number, number][]>((h, p) => { while (h.length > 1 && (h.at(-1)![0] - h.at(-2)![0]) * (p[1] - h.at(-2)![1]) - (h.at(-1)![1] - h.at(-2)![1]) * (p[0] - h.at(-2)![0]) <= 0) h.pop(); h.push(p); return h; }, []);
  const round = [...side(low).slice(0, -1), ...side([...low].reverse()).slice(0, -1)];
  return Math.abs(round.reduce((a, p, i) => { const q = round[(i + 1) % round.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
}
/** False when the side is gone: much less of the part touches the plate than before. One that lay on a curve from the start goes on so. */
export function restsStill(was: ArrayLike<number>, is: ArrayLike<number>, down: Vec3): boolean {
  const { share, leastMm2 } = splitterDefaults.seamDrag.rest, before = restArea(was, down);
  return before < leastMm2 || restArea(is, down) >= share * before;
}

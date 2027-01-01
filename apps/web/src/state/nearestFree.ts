import type { Aabb, Vec3 } from '@charm-studio/core';

/** Room to what stands there, mm. */
const ROOM = 5;
/** As far out as this is looked, in steps of the size of the new one. */
const RINGS = 30;

/** Where something of this size stands free on the plate, as near its middle as can be, and on the grid when it has a `step` in mm: only a place that is on the grid is looked at, so nothing is moved into another shape after. As near on several sides: right, then in front, left, behind. */
export function nearestFree(boxes: readonly Aabb[], [w, d]: Vec3, step = 0): Vec3 {
  const onGrid = (v: number): number => step > 0 ? Math.round(v / step) * step : v;
  const free = (x: number, y: number): boolean => !boxes.some((b) => b.min[0] < x + w / 2 + ROOM / 2 && b.max[0] > x - w / 2 - ROOM / 2 && b.min[1] < y + d / 2 + ROOM / 2 && b.max[1] > y - d / 2 - ROOM / 2);
  const places: { at: [number, number]; far: number; side: number }[] = [];
  for (let i = -RINGS; i <= RINGS; i++) for (let j = -RINGS; j <= RINGS; j++) {
    const x = onGrid(i * (w + ROOM)), y = onGrid(j * (d + ROOM));
    places.push({ at: [x, y], far: Math.hypot(x, y), side: y === 0 && x > 0 ? 0 : y < 0 ? 1 : x < 0 ? 2 : 3 });
  }
  places.sort((a, b) => a.far - b.far || a.side - b.side);
  const [x, y] = (places.find(({ at }) => free(...at)) ?? places[0]!).at;
  return [x, y, 0];
}

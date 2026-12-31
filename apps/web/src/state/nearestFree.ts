import type { Aabb, Vec3 } from '@charm-studio/core';

/** Room to what stands there, mm. */
const ROOM = 5;
/** As far out as this is looked, in steps of the size of the new one. */
const RINGS = 30;

/** Where something of this size stands free on the plate, as near its middle as can be. As near on several sides: right, then in front, left, behind. */
export function nearestFree(boxes: readonly Aabb[], [w, d]: Vec3): Vec3 {
  const free = (x: number, y: number): boolean => !boxes.some((b) => b.min[0] < x + w / 2 + ROOM / 2 && b.max[0] > x - w / 2 - ROOM / 2 && b.min[1] < y + d / 2 + ROOM / 2 && b.max[1] > y - d / 2 - ROOM / 2);
  const places: { at: [number, number]; far: number; side: number }[] = [];
  for (let i = -RINGS; i <= RINGS; i++) for (let j = -RINGS; j <= RINGS; j++) {
    const x = i * (w + ROOM), y = j * (d + ROOM);
    places.push({ at: [x, y], far: Math.hypot(x, y), side: j === 0 && i > 0 ? 0 : j < 0 ? 1 : i < 0 ? 2 : 3 });
  }
  places.sort((a, b) => a.far - b.far || a.side - b.side);
  const [x, y] = (places.find(({ at }) => free(...at)) ?? places[0]!).at;
  return [x, y, 0];
}

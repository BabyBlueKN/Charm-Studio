/** How a hole looks before it is cut, which hole of a part a place belongs to, and a smaller one that fits. */
import type { Aabb, Vec3 } from '@charm-studio/core';
import { chosen, holeFrame, holeProfile, holeThread, insertOf, mouthMm, nutShape, seatDeep, smaller, wallWanted, type HardwareHole, type HoleSize } from '@charm-studio/document';
import { mechanicalDefaults as D } from '@charm-studio/defaults';
import type { HoleWalls } from '@charm-studio/mesh';

const SIDES = 40;
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** How far a line from `from` goes until it leaves the box round the part. */
const leavesBox = (from: Vec3, way: Vec3, box: Aabb): number => Math.max(0.1, Math.min(...[0, 1, 2].map((d) => (Math.abs(way[d]!) < 1e-9 ? Infinity : ((way[d]! > 0 ? box.max[d]! : box.min[d]!) - from[d]!) / way[d]!))));

/** What a hole takes up; a threaded one as wide as its thread. */
function outline(h: HardwareHole, up: number, reach: number): [number, number][] {
  const p = holeProfile(h, up, reach), t = holeThread(h);
  return t ? p.map(([r, z]) => [r > 0 && r < t.outer ? t.outer : r, z]) : p;
}

/** The hole as a body of its own, and the line round its mouth, in the part's own coordinates. */
export function holeShape(h: HardwareHole, box: Aabb): { body: { positions: Float32Array; indices: Uint32Array }; ring: Float32Array } {
  const { x, y, n } = holeFrame(h), points: number[] = [], index: number[] = [], at = (a: number, b: number, c: number): number[] => [0, 1, 2].map((d) => h.point[d]! + a * x[d]! + b * y[d]! + c * n[d]!);
  const profile = outline(h, 0, leavesBox(h.point, n.map((v) => -v) as Vec3, box));
  profile.forEach(([r, z]) => { for (let i = 0; i < SIDES; i++) { const a = (2 * Math.PI * i) / SIDES; points.push(...at(r * Math.cos(a), r * Math.sin(a), z)); } });
  for (let k = 0; k + 1 < profile.length; k++) for (let i = 0; i < SIDES; i++) { const j = (i + 1) % SIDES, a = k * SIDES; index.push(a + i, a + i + SIDES, a + j, a + j, a + i + SIDES, a + j + SIDES); }
  const nut = nutShape(h, 0, leavesBox(h.point, x, box));
  if (nut) {
    const from = points.length / 3, m = nut.ring.length;
    for (const z of [nut.top, nut.bottom]) for (const [a, b] of nut.ring) points.push(...at(a, b, z));
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; index.push(from + i, from + i + m, from + j, from + j, from + i + m, from + j + m); if (i > 1) index.push(from, from + i - 1, from + i, from + m, from + m + i, from + m + i - 1); }
  }
  const mouth = nut && h.nutFrom === 'face' ? nut.ring.map(([a, b]) => at(a, b, 0)) : Array.from({ length: SIDES }, (_, i) => { const a = (2 * Math.PI * i) / SIDES, r = mouthMm(h); return at(r * Math.cos(a), r * Math.sin(a), 0); });
  return { body: { positions: Float32Array.from(points), indices: Uint32Array.from(index) }, ring: Float32Array.from(mouth.flat()) };
}

/** Whether a place of the part, such as one that was clicked, is in or on this hole. */
export function inHole(h: HardwareHole, p: Vec3): boolean {
  const d = p.map((v, k) => v - h.point[k]!) as Vec3, { x, y, n } = holeFrame(h), a = dot(d, x), b = dot(d, y), z = dot(d, n), r = Math.hypot(a, b), slack = 0.05, up = mouthMm(h);
  if (z > up + slack) return false;
  const profile = outline(h, up, 1e4);
  for (let i = 1; i + 2 < profile.length; i++) {
    const [r0, z0] = profile[i]!, [r1, z1] = profile[i + 1]!;
    if (z <= z0 + slack && z >= z1 - slack && r <= Math.max(r0, r1) + slack) {
      const t = z0 - z1 < 1e-9 ? 1 : Math.min(1, Math.max(0, (z0 - z) / (z0 - z1)));
      if (r <= r0 + (r1 - r0) * t + slack || Math.abs(z - z0) < slack || Math.abs(z - z1) < slack) return z < slack || r < h.holeMm / 2 + slack;
    }
  }
  const nut = nutShape(h, up, 1e4);
  // A slot from the side is as wide as the nut; what lies beyond the outside of the part cannot be clicked.
  return !!nut && z <= nut.top + slack && z >= nut.bottom - slack && Math.abs(b) <= h.topMm / 2 + slack && a >= -mouthMm({ ...h, nutFrom: 'face' }) - slack && (h.nutFrom === 'side' || r <= mouthMm(h) + slack);
}

/** What to offer when there is too little plastic round a hole: the shorter insert, or the largest smaller size that fits. Null when nothing would help. */
export function instead(h: HardwareHole, walls: HoleWalls): { words: string; patch: { size?: HoleSize; insertMm?: number } } | null {
  const widest = (q: HardwareHole): number => (q.type === 'counterbored' || q.type === 'bearing' ? q.topMm : q.type === 'insert' ? 2 * mouthMm(q) : q.holeMm) / 2;
  const fits = (q: HardwareHole): boolean => (walls.besideMm === null || walls.besideMm + widest(h) - widest(q) >= wallWanted(q) - 1e-3) && (walls.underMm === null || walls.underMm + (h.depthMm ?? seatDeep(h)) - (q.depthMm ?? seatDeep(q)) >= D.print.floorMm - 1e-3);
  if (h.own) return null;
  if (h.type === 'insert' && walls.besideMm === null) for (const l of insertOf(h.size).lengths) if (l < h.insertMm && fits({ ...h, ...chosen(h, { insertMm: l }) })) return { words: `Use the ${l} mm insert`, patch: { insertMm: l } };
  for (let s = smaller(h.size, h.type); s; s = smaller(s, h.type)) if (fits({ ...h, ...chosen(h, { size: s }) })) return { words: `Use ${s}`, patch: { size: s } };
  return null;
}

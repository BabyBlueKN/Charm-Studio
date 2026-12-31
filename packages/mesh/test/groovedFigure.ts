/** A made-up plain figure, 150 mm tall: an egg on which eyes, a mouth, a belly plate and two arms are told only by the groove round them. */
import type { TriMesh } from '../src/types';

export const GROOVED_AREAS = ['body', 'left eye', 'right eye', 'mouth', 'belly', 'left arm', 'right arm'] as const;
/** Where each area is on the ball the figure is made from: its middle, its half width and half height as an angle, and how far it stands out in mm. */
const AREAS: readonly { at: readonly [number, number]; size: readonly [number, number]; out: number }[] = [
  { at: [-22, 45], size: [9, 9], out: 0.6 }, { at: [22, 45], size: [9, 9], out: 0.6 }, { at: [0, 24], size: [14, 5], out: 0 },
  { at: [0, -22], size: [32, 26], out: 0.8 }, { at: [-90, 0], size: [16, 30], out: 5 }, { at: [90, 0], size: [16, 30], out: 5 },
];
/** `turns`: how often each triangle is divided in four; 6 gives 82000. */
export function groovedFigure(turns = 6, grooveMm = 1): { mesh: TriMesh; truth: Uint8Array } {
  const g = (1 + Math.sqrt(5)) / 2, points: number[][] = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map((p) => p.map((v) => v / Math.hypot(1, g)));
  let faces = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  for (let i = 0; i < turns; i++) {
    const mids = new Map<string, number>(), next: number[] = [], mid = (a: number, b: number): number => {
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      let m = mids.get(key);
      if (m === undefined) { const p = points[a]!.map((v, k) => v + points[b]![k]!), l = Math.hypot(...p); m = points.push(p.map((v) => v / l)) - 1; mids.set(key, m); }
      return m;
    };
    for (let t = 0; t < faces.length; t += 3) { const [a, b, c] = [faces[t]!, faces[t + 1]!, faces[t + 2]!], x = mid(a, b), y = mid(b, c), z = mid(c, a); next.push(a, x, z, b, y, x, c, z, y, x, y, z); }
    faces = next;
  }
  /** How far inside the border of an area a place is, mm; less than 0 outside. */
  const inside = ([x, y, z]: readonly number[], { at, size }: (typeof AREAS)[number]): number => {
    const rad = Math.PI / 180, up = Math.asin(Math.max(-1, Math.min(1, z!))), across = Math.atan2(x!, -y!) / rad - at[0], turn = across > 180 ? across - 360 : across < -180 ? across + 360 : across;
    const u = turn / size[0], v = (up / rad - at[1]) / size[1], r = Math.max(1e-6, Math.hypot(u, v)), wide = size[0] * rad * 43 * Math.cos(at[1] * rad), high = size[1] * rad * 65;
    return (1 - r) / Math.hypot(u / r / wide, v / r / high);
  };
  const positions = new Float32Array(3 * points.length);
  points.forEach((p, i) => {
    let out = 0;
    for (const a of AREAS) { const mm = inside(p, a); if (mm > 0) out += a.out * Math.min(1, mm / 2); out -= grooveMm * Math.exp(-((mm / 0.9) ** 2)); }
    [45, 40, 75].forEach((half, k) => { positions[3 * i + k] = p[k]! * (half + out); });
  });
  const truth = Uint8Array.from({ length: faces.length / 3 }, (_, t) => { const c = [0, 1, 2].map((k) => (points[faces[3 * t]!]![k]! + points[faces[3 * t + 1]!]![k]! + points[faces[3 * t + 2]!]![k]!) / 3); return 1 + AREAS.findIndex((a) => inside(c, a) > 0); });
  return { mesh: { positions, indices: Uint32Array.from(faces) }, truth };
}

/** A puffed sleeve in stripes, as a figure from an AI tool has it, made here. */
import { connect, type Vec3 } from '@charm-studio/mesh';
import type { Local } from '../src/cut';

export type Rgb = readonly [number, number, number];
const PINK: Rgb = [235, 150, 180], PURPLE: Rgb = [120, 70, 170], MUD: Rgb = [165, 105, 150], SKIN: Rgb = [240, 205, 180];
/** The colour a stripe should have. */
export const right = (stripe: number): Rgb => (stripe % 2 ? PURPLE : PINK);
/** The colour it has: swapped above a line near the shoulder, one stripe goes on over its groove, muddy at the cuff. */
export function wrongly(q: Vec3, stripe: (q: Vec3) => number, stripes: number): Rgb {
  const s = stripe(q), turn = ((Math.atan2(q[1], q[0]) / (2 * Math.PI) + 1) % 1) * stripes - 3;
  return s < 0 ? SKIN : q[2] > 29 ? right(s + 1) : q[2] < 13 ? MUD : turn > 0 && turn < 1.4 ? right(3) : right(s);
}

/** An arm, a puffed sleeve of 30 mm with stripes, and the shoulder of a dress. The grooves, 0.7 mm deep, fade out before both ends of the sleeve. */
export function sleeve(stripes: number): { mesh: Local; stripe: (q: Vec3) => number } {
  const round: { r: number; z: number; s: number }[] = [], n = 30 * stripes, p: number[] = [], x: number[] = [];
  for (let z = 0; z < 10; z += 0.4) round.push({ r: 5, z, s: -1 });
  for (let i = 0; i <= 100; i++) { const a = i / 100; round.push({ r: 5 + a + 10 * Math.sin(Math.PI * a) ** 0.8, z: 22 - 12 * Math.cos(Math.PI * a), s: a }); }
  for (let i = 1; i <= 50; i++) { const a = i / 50; round.push({ r: 6 + 24 * a ** 1.5, z: 34 + 16 * a ** 0.6, s: -1 }); }
  let seed = 5;
  const rough = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.02;
  for (const { r, z, s } of round) for (let j = 0; j < n; j++) {
    const turn = (2 * Math.PI * j) / n, at = (j * stripes) / n, off = ((Math.abs(at - Math.round(at)) * 2 * Math.PI) / stripes) * r, fade = s < 0 ? 0 : Math.max(0, Math.min(1, Math.min(s, 1 - s) / 0.16 - 0.35));
    const far = r + rough() + fade * (0.4 * (1 - Math.cos(2 * Math.PI * at)) - 0.7 * Math.max(0, 1 - off / 1.2) ** 1.5);
    p.push(far * Math.cos(turn), far * Math.sin(turn), z);
  }
  const low = p.length / 3, rows = round.length;
  p.push(0, 0, 0, 0, 0, 50);
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n); x.push(a, b, b + n, a, b + n, a + n); }
  for (let j = 0; j < n; j++) x.push(low, (j + 1) % n, j, low + 1, (rows - 1) * n + j, (rows - 1) * n + ((j + 1) % n));
  return {
    mesh: connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) }),
    stripe: ([a, b, z]) => (z < 10 || z > 34 || Math.hypot(a, b) < 4.5 ? -1 : Math.floor((((Math.atan2(b, a) / (2 * Math.PI)) + 1) % 1) * stripes) % stripes),
  };
}

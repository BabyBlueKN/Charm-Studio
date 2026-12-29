/**
 * Another way up for a part of which an overhang shows and gets no support (packages/bambu3mf/src/hiddenOnly.ts): the one on which least of what shows hangs, and on which it still
 * stands by itself. All that hangs on a hidden face may have support, so it does not count here.
 */
import { hiddenOnly, type Bare } from '@charm-studio/bambu3mf';
import { hiddenOnlyDefaults as D, splitterDefaults, standDefaults } from '@charm-studio/defaults';
import { laid, layDown, standing, waysAround } from '@charm-studio/mesh';

type Vec3 = [number, number, number];
interface Shape { positions: Float32Array; indices: Uint32Array }
/** How much of what shows hangs, as one number: a point that begins in the air counts as an area. */
const worthOf = (b: Bare | null | undefined): number => (b ? b.mm2 + D.turn.tipMm2 * b.tips : 0);

/** Null: no way is clearly better. */
export function otherWay({ positions, indices }: Shape, hidden: Uint8Array): Vec3 | null {
  const n = indices.length / 3, normals = new Float32Array(3 * n), areas = new Float32Array(n), lowest = new Float32Array(3 * n), p = positions;
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [3 * indices[3 * t]!, 3 * indices[3 * t + 1]!, 3 * indices[3 * t + 2]!], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as Vec3, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as Vec3;
    const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...w);
    areas[t] = l / 2;
    for (let k = 0; k < 3; k++) { normals[3 * t + k] = l ? w[k]! / l : 0; lowest[3 * t + k] = (p[a + k]! + p[b + k]! + p[c + k]!) / 3; }
  }
  const flat = Math.cos((D.hangDeg * Math.PI) / 180);
  /** What shows, looks to the plate and does not lie on it, mm². */
  const shows = (d: Vec3): number => {
    let low = -Infinity, sum = 0;
    for (let i = 0; i < p.length; i += 3) low = Math.max(low, p[i]! * d[0] + p[i + 1]! * d[1] + p[i + 2]! * d[2]);
    for (let t = 0; t < n; t++) if (!hidden[t] && normals[3 * t]! * d[0] + normals[3 * t + 1]! * d[1] + normals[3 * t + 2]! * d[2] > flat && low - (lowest[3 * t]! * d[0] + lowest[3 * t + 1]! * d[1] + lowest[3 * t + 2]! * d[2]) > D.onPlateMm) sum += areas[t]!;
    return sum;
  };
  const stand = { ...standDefaults.sizes, ...standDefaults.filaments[splitterDefaults.filaments.type] }, all = waysAround({ positions, indices }, { ...splitterDefaults.wayUp, ...splitterDefaults.layWay }, hidden).all;
  const least = all.map((w) => ({ down: [...w.down] as Vec3, mm2: shows([...w.down] as Vec3), cost: w.costMm3 })).sort((a, b) => a.mm2 - b.mm2 || a.cost - b.cost).slice(0, D.turn.tries);
  const bareAt = (down: Vec3): number => { const at = laid(positions, layDown(positions, down)); return worthOf(hiddenOnly({ positions: at, indices }, hidden, undefined, D)?.bare); };
  const now = worthOf(hiddenOnly({ positions, indices }, hidden, undefined, D)?.bare);
  if (!now) return null;
  let best: { down: Vec3; worth: number } | null = null;
  for (const { down } of least) {
    const worth = bareAt(down);
    if (worth > D.turn.share * now || (best && worth >= best.worth)) continue;
    if (standing({ positions: laid(positions, layDown(positions, down)), indices }, stand).verdict === 'stands') best = { down, worth };
  }
  return best?.down ?? null;
}

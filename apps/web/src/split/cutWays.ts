/**
 * The way two parts came apart in the cut between them (peg layout 10). A piece keeps the key of what it was cut from with a number after it, and
 * its way is that of the piece before with what its own cut added. Connectors along these ways always let the parts go together again, in the
 * order of the cuts backwards, also where many parts meet.
 */
import type { Vec3 } from '@charm-studio/core';

/** The way of each of these parts, and of every piece they were cut from. */
export function cutWays(steps: readonly { parts: readonly { key: string; way: Vec3 }[] }[], keys: readonly string[]): Record<string, Vec3> {
  const out: Record<string, Vec3> = {};
  for (const { parts } of steps) for (const { key, way } of parts) if (keys.some((k) => k === key || k.startsWith(`${key}.`))) out[key] = way;
  return out;
}
/** For every two parts the way the second went off the first. Left out where the cut between them says none. */
export function apartBy(keys: readonly string[], ways: Record<string, Vec3>): [number, number, Vec3][] {
  return keys.flatMap((a, i) => keys.slice(i + 1).flatMap((b, n): [number, number, Vec3][] => {
    const p = a.split('.'), q = b.split('.'), same = p.findIndex((v, k) => v !== q[k]);
    if (same < 0) return [];
    const from = ways[p.slice(0, same + 1).join('.')], to = ways[q.slice(0, same + 1).join('.')], d = from && to && (to.map((v, k) => v - from[k]!) as Vec3), l = d ? Math.hypot(...d) : 0;
    return l > 1e-6 ? [[i, i + 1 + n, d!.map((v) => v / l) as Vec3]] : [];
  }));
}
/** What hung on each of two parts in the cut that parted them, itself too. */
export const sidesOf = (keys: readonly string[]) => (a: number, b: number): [number[], number[]] => {
  const p = keys[a]!.split('.'), q = keys[b]!.split('.'), same = p.findIndex((v, k) => v !== q[k]);
  const hung = (path: string[]): number[] => { const from = path.slice(0, same + 1).join('.'); return keys.flatMap((k, i) => (k === from || k.startsWith(`${from}.`) ? [i] : [])); };
  return same < 0 ? [[a], [b]] : [hung(p), hung(q)];
};

import type { Vec3 } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';

/**
 * A colour for each part, none twice while there are colours enough. A part keeps the colour of its number when no other part has it, so
 * colours change as little as they can when parts are cut.
 */
export function partTints(parts: readonly { key: string; number: number }[]): Map<string, string> {
  const all = splitterDefaults.partColours, count = all.length, used = new Set<number>(), out = new Map<string, string>();
  for (const p of [...parts].sort((a, b) => a.number - b.number)) {
    let i = (p.number - 1) % count;
    if (used.size === count) used.clear();
    while (used.has(i)) i = (i + 1) % count;
    used.add(i);
    out.set(p.key, all[i]!);
  }
  return out;
}

/** How far a part goes along `out` to stand clear of what it was cut from: `go`, or more for a long part, such as a tail that curls under a shell. */
export function goFor(part: { min: Vec3; max: Vec3 }, out: Vec3, go: number, whole: number): number {
  const long = Math.hypot(...out) || 1, reach = out.reduce((sum, v, k) => sum + Math.abs(v / long) * (part.max[k]! - part.min[k]!), 0);
  return Math.max(go, Math.min(reach * splitterDefaults.apartOwn, whole * splitterDefaults.apartMost));
}

import type { Vec3 } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { PLAN_TINTS } from './planShape';

/** The colours of the parts of a plan, by its order, in its list, on its preview and on what it was cut into; and of what is left. */
export const planTints = (order: readonly string[]): Map<string, readonly number[]> => new Map(order.map((id, k) => [id, PLAN_TINTS[k % PLAN_TINTS.length]!]));
export const BODY_TINT: readonly number[] = [205, 205, 205];
export const rgbOf = (c: readonly number[]): string => `rgb(${c.join(',')})`;

/**
 * A colour for each part, none twice while there are colours enough. A part keeps the colour of its number when no other part has it, so
 * colours change as little as they can when parts are cut. What a plan was cut into keeps the colours of the plan (`tint`).
 */
export function partTints(parts: readonly { key: string; number: number; tint?: string }[]): Map<string, string> {
  const all = splitterDefaults.partColours, count = all.length, used = new Set<number>(), out = new Map<string, string>();
  for (const p of [...parts].sort((a, b) => a.number - b.number)) {
    if (p.tint) { out.set(p.key, p.tint); continue; }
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

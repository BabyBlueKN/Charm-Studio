/**
 * The order of the walls (owner, 2027-01-01): a part without overhangs is printed inner/outer/inner in the finest profiles. The outer wall then goes down beside one
 * inner wall, before the innermost push it out. Over an overhang it would have less to hold on to, so every other part keeps the inner walls first.
 */
import { wallOrderDefaults } from '@charm-studio/defaults';
import type { PrintPlan } from '@charm-studio/printopt';
import { nothingHangs } from './smallBrim';

type Shape = { positions: ArrayLike<number>; indices: ArrayLike<number> };
type Settings = Record<string, string | string[]>;
const known = new WeakMap<ArrayLike<number>, { low: number; free: boolean }>();
/** Whether no skin of it leans out over nothing, as it lies. Crumbs of skin do not count, and neither does what lies on the plate. */
export function noOverhang({ positions: p, indices: t }: Shape): boolean {
  let low = Infinity;
  for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]!);
  const had = known.get(p);
  if (had && had.low === low) return had.free;
  const D = wallOrderDefaults, most = Math.sin((D.leanDeg * Math.PI) / 180);
  let mm2 = 0;
  for (let i = 0; i < t.length && mm2 <= D.crumbMm2; i += 3) {
    const a = 3 * t[i]!, b = 3 * t[i + 1]!, c = 3 * t[i + 2]!;
    if (Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) <= low + D.plateMm) continue;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, wx = p[c]! - p[a]!, wy = p[c + 1]! - p[a + 1]!, wz = p[c + 2]! - p[a + 2]!;
    const nz = ux * wy - uy * wx, l = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, nz);
    if (l > 0 && -nz / l > most) mm2 += l / 2;
  }
  // At 0 degrees it looks only for tips that start in the air.
  const free = mm2 <= D.crumbMm2 && nothingHangs({ positions: p as number[], indices: t as number[] }, 0);
  known.set(p, { low, free });
  return free;
}
/** Two walls inside the outer one is the least for this order. */
export const wallsEnough = (walls: string | string[] | undefined): boolean => Number([walls].flat()[0]) >= wallOrderDefaults.leastWalls;
export const isBetween = (s: Readonly<Settings> | undefined): boolean => s?.wall_sequence === wallOrderDefaults.between;

/** The same for the models of a design, in its fine profiles. `free`: nothing of it hangs over, and it has no standard of its own. */
export function orderedWalls(plan: PrintPlan, free: (id: string) => boolean): PrintPlan {
  const all = { ...plan.process.settings, ...plan.globalSettings } as Settings;
  return { ...plan, objects: plan.objects.map((o) => (wallsEnough((o.settings as Settings).wall_loops ?? all.wall_loops) && free(o.id) ? { ...o, settings: { ...o.settings, wall_sequence: wallOrderDefaults.between } } : o)) };
}

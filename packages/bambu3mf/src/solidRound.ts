/**
 * Solid plastic round threads and inserts in the file (W-86): each zone is a round helper shape in its part, which the slicer fills completely.
 * A helper shape changes only the part it belongs to, so the slicer itself ends it at the sides of that part.
 */
import { mechanicalDefaults } from '@charm-studio/defaults';
import { besides, crossings, MIDDLE, roundAt, within, type SolidZone } from '@charm-studio/document';
import type { PrintPlan } from '@charm-studio/printopt';
import type { PartInput } from './writer';

type Vec3 = SolidZone['at'];
type Mesh = { positions: ArrayLike<number>; indices: ArrayLike<number> };
/** Sides of the round helper shape; walls beside a hole or an outside in which there is no filling anyway; and what the walls of the part round the helper shape take, mm. */
const SIDES = 48, WALLS_MM = 0.9;
/** What such a shape is called in the file; the layer view and the tests know it by this. */
export const SOLID_NAME = 'solid round the thread';

const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The helper shape of one zone, in the coordinates of the mesh; null where the part has no hole there any more. `full`: how full the part is elsewhere, %. `walls`: how many it has. */
export function solidPart(mesh: Mesh, z: SolidZone, full: number, walls: number): PartInput | null {
  const S = mechanicalDefaults.solid, [x, y] = besides(z.n), r = z.wideMm / 2, hole = z.holeMm / 2;
  // From the thread outwards: a narrow nut can end before a fifth of the way.
  const rings = [0.01, 0.05, 0.2, 0.5, 0.8].map((s) => hole + s * (r - hole)), beside = rings.flatMap(roundAt);
  const [axis, ...round] = crossings(mesh, z.at, z.n, [x, y], [MIDDLE, ...beside]);
  if (!round!.some((l) => l.length)) return null;
  // The bottom of the hole says where it is now. None: this part has only the upper end of a hole that was cut across, or the hole goes through.
  const near = [0, 8, 16].map((k) => round!.slice(k, k + 8)), end = z.depthMm !== null && axis!.length ? axis!.reduce((a, b) => (Math.abs(b + z.depthMm!) < Math.abs(a + z.depthMm!) ? b : a)) : null, shift = end === null ? 0 : end + z.depthMm!;
  const all = round!.flat(), lowest = Math.min(...all), highest = Math.max(...all), top = Math.min(highest, shift + hole) + 0.01, stop = z.depthMm === null ? axis!.filter((v) => v < -0.2).at(-1) : undefined, low = z.depthMm === null ? Math.max(lowest - 0.01, stop === undefined ? -Infinity : stop - S.underMm) : Math.max(lowest, shift - z.depthMm - S.underMm);
  // Nothing under the mouth: a part that lies on the hole, such as a lid, has only the way for the screw.
  if (lowest > shift - 0.2) return null;
  if (!(top - low > 0.2)) return null;
  // Through everything goes as far as the way is open: what stands behind it, joined on later, has no thread.
  // Only where the hole itself is in this part, with plastic round it at some depth: after a cut it can be in one of the two parts.
  const from = z.depthMm === null ? low : Math.max(low, shift - z.depthMm);
  if (![0.1, 0.3, 0.5, 0.7, 0.9].some((s) => { const h = from + s * (top - from); return !within(axis!, h) && near.some((ring) => ring.filter((l) => within(l, h)).length >= 3); })) return null;
  // The room for filling in it: what of the ring lies in the part, less the walls of the hole, and with those the part gets round the ring. Each look counts for the area it stands for.
  const edge = (i: number): number => (i === 0 ? hole : i === rings.length ? r : (rings[i - 1]! + rings[i]!) / 2) + WALLS_MM, area = (i: number): number => (Math.PI * (edge(i + 1) ** 2 - edge(i) ** 2)) / 8;
  const mm3 = round!.reduce((sum, list, at) => { let mm = 0; for (let i = 0; i + 1 < list.length; i += 2) mm += Math.max(0, Math.min(list[i + 1]!, top) - Math.max(list[i]!, low)); return sum + mm * area(Math.floor(at / 8)); }, 0);
  const positions = new Float64Array(6 * SIDES), indices: number[] = [];
  for (let i = 0; i < SIDES; i++) {
    const a = (2 * Math.PI * i) / SIDES, j = (i + 1) % SIDES;
    [low, top].forEach((h, k) => { for (let d = 0; d < 3; d++) positions[3 * (i + k * SIDES) + d] = z.at[d]! + r * Math.cos(a) * x[d]! + r * Math.sin(a) * y[d]! + h * z.n[d]!; });
    indices.push(i, j, SIDES + j, i, SIDES + j, SIDES + i);
    if (i > 0 && i + 1 < SIDES) indices.push(0, i + 1, i, SIDES, SIDES + i, SIDES + i + 1);
  }
  return { name: SOLID_NAME, kind: 'modifier_part', filament: 0, settings: { ...S.settings, wall_loops: String(Math.max(S.walls, walls)) }, mesh: { positions, indices }, fills: { mm3, over: Math.min(100, full), turnMm: (hole + r) / 2 } };
}
/** How full a part is, %, and how many walls it has. `least`: the least of the places in it that have a filling of their own. */
export interface Filling { full: number; walls: number; least?: number }
/** All of a part; none where it is solid anyway. A lighter place in a full part can lie over a hole, so it has them then. */
export const solidParts = (mesh: Mesh, zones: readonly SolidZone[] | undefined, { full, walls, least = 100 }: Filling): PartInput[] => (Math.min(full, least) >= 100 ? [] : zones?.flatMap((z) => solidPart(mesh, z, full, walls) ?? []) ?? []);

/** Moved by the way `move` moves a point; a turn counts too. */
export const movedZones = (zones: readonly SolidZone[], move: (p: Vec3) => Vec3): SolidZone[] => zones.map((z) => {
  const at = move(z.at), end = move([z.at[0] + z.n[0], z.at[1] + z.n[1], z.at[2] + z.n[2]]);
  return { ...z, at, n: unit([end[0] - at[0], end[1] - at[1], end[2] - at[2]]) };
});

/** What the plan gives a part. */
export function fillingOf(plan: PrintPlan, id: string): Filling {
  const own = plan.objects.find((o) => o.id === id)?.settings, get = (key: string, or: number): number => { const v = Number.parseFloat(String([own?.[key] ?? plan.globalSettings[key] ?? plan.process.settings[key] ?? or].flat()[0])); return Number.isFinite(v) ? v : or; };
  return { full: get('sparse_infill_density', 15), walls: get('wall_loops', 2) };
}

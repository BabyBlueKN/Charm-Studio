/**
 * Solid plastic round threads and inserts in the file (W-86): each zone is a round helper shape in its part, which the slicer fills completely.
 * A helper shape changes only the part it belongs to, so the slicer itself ends it at the sides of that part.
 */
import { mechanicalDefaults } from '@charm-studio/defaults';
import type { SolidZone } from '@charm-studio/document';
import type { PrintPlan } from '@charm-studio/printopt';
import type { PartInput } from './writer';

type Vec3 = SolidZone['at'];
type Mesh = { positions: ArrayLike<number>; indices: ArrayLike<number> };
/** Sides of the round helper shape; walls beside a hole or an outside in which there is no filling anyway; and what the walls of the part round the helper shape take, mm. */
const SIDES = 48, WALLS_MM = 0.9;
/** What such a shape is called in the file; the layer view and the tests know it by this. */
export const SOLID_NAME = 'solid round the thread';

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Heights over the mouth at which lines along the axis go through the part, for each place beside the axis; only the triangles near it are looked at. */
function crossings({ positions: p, indices: t }: Mesh, z: SolidZone, x: Vec3, y: Vec3, places: readonly (readonly [number, number])[]): number[][] {
  const out: number[][] = places.map(() => []), far = Math.max(...places.map(([a, b]) => Math.hypot(a, b)));
  const at = (i: number): [number, number, number] => { const d: Vec3 = [p[3 * i]! - z.at[0], p[3 * i + 1]! - z.at[1], p[3 * i + 2]! - z.at[2]]; return [dot(d, x), dot(d, y), dot(d, z.n)]; };
  for (let k = 0; k < t.length; k += 3) {
    const [a, b, c] = [at(t[k]!), at(t[k + 1]!), at(t[k + 2]!)] as const;
    if (Math.min(a[0], b[0], c[0]) > far || Math.max(a[0], b[0], c[0]) < -far || Math.min(a[1], b[1], c[1]) > far || Math.max(a[1], b[1], c[1]) < -far) continue;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-12) continue;
    places.forEach(([u, v], i) => {
      const s = ((u - a[0]) * (c[1] - a[1]) - (v - a[1]) * (c[0] - a[0])) / area, w = ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])) / area;
      if (s >= 0 && w >= 0 && s + w < 1) out[i]!.push(a[2] + s * (b[2] - a[2]) + w * (c[2] - a[2]));
    });
  }
  for (const list of out) list.sort((q, r) => q - r);
  return out;
}

/** The helper shape of one zone, in the coordinates of the mesh; null where the part has no hole there any more. `full`: how full the part is elsewhere, %. `walls`: how many it has. */
export function solidPart(mesh: Mesh, z: SolidZone, full: number, walls: number): PartInput | null {
  const S = mechanicalDefaults.solid, side: Vec3 = Math.abs(z.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], x = unit(cross(side, z.n)), y = cross(z.n, x), r = z.wideMm / 2, hole = z.holeMm / 2;
  // Not quite through the middle, so that no line runs along an edge.
  const rings = [0.2, 0.5, 0.8].map((s) => hole + s * (r - hole)), beside: [number, number][] = rings.flatMap((q) => Array.from({ length: 8 }, (_, i): [number, number] => { const a = 0.013 + (i * Math.PI) / 4; return [q * Math.cos(a), q * Math.sin(a)]; }));
  const [axis, ...round] = crossings(mesh, z, x, y, [[0.0113, 0.0071], ...beside]);
  if (!round!.some((l) => l.length)) return null;
  // The bottom of the hole says where it is now. None: this part has only the upper end of a hole that was cut across, or the hole goes through.
  const near = round!.slice(0, 8), end = z.depthMm !== null && axis!.length ? axis!.reduce((a, b) => (Math.abs(b + z.depthMm!) < Math.abs(a + z.depthMm!) ? b : a)) : null, shift = end === null ? 0 : end + z.depthMm!;
  const all = round!.flat(), lowest = Math.min(...all), highest = Math.max(...all), top = Math.min(highest, shift + hole) + 0.01, stop = z.depthMm === null ? axis!.filter((v) => v < -0.2).at(-1) : undefined, low = z.depthMm === null ? Math.max(lowest - 0.01, stop === undefined ? -Infinity : stop - S.underMm) : Math.max(lowest, shift - z.depthMm - S.underMm);
  // Nothing under the mouth: a part that lies on the hole, such as a lid, has only the way for the screw.
  if (lowest > shift - 0.2) return null;
  if (!(top - low > 0.2)) return null;
  // Through everything goes as far as the way is open: what stands behind it, joined on later, has no thread.
  // Only where the hole itself is in this part, with plastic round it at some depth: after a cut it can be in one of the two parts.
  const within = (list: readonly number[], h: number): boolean => list.filter((v) => v < h).length % 2 === 1, from = z.depthMm === null ? low : Math.max(low, shift - z.depthMm);
  if (![0.1, 0.3, 0.5, 0.7, 0.9].some((s) => { const h = from + s * (top - from); return !within(axis!, h) && near.filter((l) => within(l, h)).length >= 3; })) return null;
  // The room for filling in it: what of the ring lies in the part, less the walls of the hole, and with those the part gets round the ring.
  const inside = round!.reduce((sum, list) => { let mm = 0; for (let i = 0; i + 1 < list.length; i += 2) mm += Math.max(0, Math.min(list[i + 1]!, top) - Math.max(list[i]!, low)); return sum + mm; }, 0) / round!.length;
  const filled = (r + WALLS_MM) ** 2 - (hole + WALLS_MM) ** 2, positions = new Float64Array(6 * SIDES), indices: number[] = [];
  for (let i = 0; i < SIDES; i++) {
    const a = (2 * Math.PI * i) / SIDES, j = (i + 1) % SIDES;
    [low, top].forEach((h, k) => { for (let d = 0; d < 3; d++) positions[3 * (i + k * SIDES) + d] = z.at[d]! + r * Math.cos(a) * x[d]! + r * Math.sin(a) * y[d]! + h * z.n[d]!; });
    indices.push(i, j, SIDES + j, i, SIDES + j, SIDES + i);
    if (i > 0 && i + 1 < SIDES) indices.push(0, i + 1, i, SIDES, SIDES + i, SIDES + i + 1);
  }
  return { name: SOLID_NAME, kind: 'modifier_part', filament: 0, settings: { ...S.settings, wall_loops: String(Math.max(S.walls, walls)) }, mesh: { positions, indices }, fills: { mm3: Math.max(0, Math.PI * filled * inside), over: Math.min(100, full), turnMm: (hole + r) / 2 } };
}
/** How full a part is, %, and how many walls it has. */
export interface Filling { full: number; walls: number }
/** All of a part; none where it is solid anyway. */
export const solidParts = (mesh: Mesh, zones: readonly SolidZone[] | undefined, { full, walls }: Filling): PartInput[] => (full >= 100 ? [] : zones?.flatMap((z) => solidPart(mesh, z, full, walls) ?? []) ?? []);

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

/**
 * Solid plastic round threads and inserts in the file (W-86): each zone is a round helper shape in its part, which the slicer fills completely.
 * A helper shape changes only the part it belongs to, so the slicer itself ends it at the sides of that part.
 */
import { mechanicalDefaults } from '@charm-studio/defaults';
import { besides, crossings, MIDDLE, roundAt, within, type SolidZone } from '@charm-studio/document';
import type { PrintPlan } from '@charm-studio/printopt';
import { hullOf } from './byColour';
import type { PartInput } from './writer';

type Vec3 = SolidZone['at'];
type Mesh = { positions: ArrayLike<number>; indices: ArrayLike<number> };
/** Sides of the round helper shape; walls beside a hole or an outside in which there is no filling anyway; and what the walls of the part round the helper shape take, mm. */
const SIDES = 48, WALLS_MM = 0.9;
/** What such a shape is called in the file; the layer view and the tests know it by this. */
export const SOLID_NAME = 'solid round the thread';

const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function measure(mesh: Mesh, z: SolidZone) {
  const S = mechanicalDefaults.solid, [x, y] = besides(z.n), r = z.wideMm / 2, hole = z.holeMm / 2;
  // Even the corners of a narrow nut can end before the old first probe. Start at the thread.
  const rings = [0.01, 0.05, 0.2, 0.5, 0.8].map((s) => hole + s * (r - hole)), beside = rings.flatMap(roundAt);
  const [axis, ...round] = crossings(mesh, z.at, z.n, [x, y], [MIDDLE, ...beside]);
  if (!round!.some((l) => l.length)) return null;
  // The bottom of the hole says where it is now. None: this part has only the upper end of a hole that was cut across, or the hole goes through.
  const near = rings.slice(0, 3).map((_, i) => round.slice(i * 8, i * 8 + 8)), end = z.depthMm !== null && axis!.length ? axis!.reduce((a, b) => (Math.abs(b + z.depthMm!) < Math.abs(a + z.depthMm!) ? b : a)) : null, shift = end === null ? 0 : end + z.depthMm!;
  const all = round!.flat(), lowest = Math.min(...all), highest = Math.max(...all), top = Math.min(highest, shift + hole) + 0.01, stop = z.depthMm === null ? axis!.filter((v) => v < -0.2).at(-1) : undefined, low = z.depthMm === null ? Math.max(lowest - 0.01, stop === undefined ? -Infinity : stop - S.underMm) : Math.max(lowest, shift - z.depthMm - S.underMm);
  // Nothing under the mouth: a part that lies on the hole, such as a lid, has only the way for the screw.
  if (lowest > shift - 0.2) return null;
  if (!(top - low > 0.2)) return null;
  // Through everything goes as far as the way is open: what stands behind it, joined on later, has no thread.
  // Only where the hole itself is in this part, with plastic round it at some depth: after a cut it can be in one of the two parts.
  const from = z.depthMm === null ? low : Math.max(low, shift - z.depthMm);
  if (![0.1, 0.3, 0.5, 0.7, 0.9].some((s) => { const h = from + s * (top - from); return !within(axis!, h) && near.some((ring) => ring.filter((l) => within(l, h)).length >= 3); })) return null;
  // The room for filling in it: what of the ring lies in the part, less the walls of the hole, and with those the part gets round the ring.
  // Weight each probe by its annulus so a thin wall counts only for its share of the volume.
  let mm3 = 0, inner = hole;
  rings.forEach((radius, i) => {
    const outer = i + 1 < rings.length ? (radius + rings[i + 1]!) / 2 : r;
    const area = Math.PI * ((outer + WALLS_MM) ** 2 - (inner + WALLS_MM) ** 2);
    for (const list of round.slice(i * 8, i * 8 + 8)) {
      for (let j = 0; j + 1 < list.length; j += 2) mm3 += area / 8 * Math.max(0, Math.min(list[j + 1]!, top) - Math.max(list[j]!, low));
    }
    inner = outer;
  });
  return { z, x, y, r, low, top, mm3, turnMm: (hole + r) / 2 };
}

type Ring = NonNullable<ReturnType<typeof measure>>;
type Point = [number, number];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const offset = (a: Ring, b: Ring): Vec3 => [b.z.at[0] - a.z.at[0], b.z.at[1] - a.z.at[1], b.z.at[2] - a.z.at[2]];

// Circumscribe the requested circle so even the middle of each flat covers the full width.
function outline(base: Ring, ring: Ring): Point[] {
  const d = offset(base, ring), u = dot(d, base.x), v = dot(d, base.y), radius = ring.r / Math.cos(Math.PI / SIDES);
  return Array.from({ length: SIDES }, (_, i): Point => {
    const a = (2 * i + 1) * Math.PI / SIDES;
    return [u + radius * Math.cos(a), v + radius * Math.sin(a)];
  });
}

function modifier(base: Ring, points: Point[], count: number, mm3: number, full: number, walls: number): PartInput {
  const { z, x, y, low, top, turnMm } = base, S = mechanicalDefaults.solid;
  const n = points.length, positions = new Float64Array(6 * n), indices: number[] = [];
  points.forEach(([u, v], i) => {
    const j = (i + 1) % n;
    [low, top].forEach((h, k) => { for (let d = 0; d < 3; d++) positions[3 * (i + k * n) + d] = z.at[d]! + u * x[d]! + v * y[d]! + h * z.n[d]!; });
    indices.push(i, j, n + j, i, n + j, n + i);
    if (i > 0 && i + 1 < n) indices.push(0, i + 1, i, n, n + i, n + i + 1);
  });
  return { name: SOLID_NAME, kind: 'modifier_part', filament: 0, settings: { ...S.settings, wall_loops: String(Math.max(S.walls, walls)) }, mesh: { positions, indices }, fills: { mm3, over: Math.min(100, full), turnMm, holes: count } };
}

export function solidPart(mesh: Mesh, z: SolidZone, full: number, walls: number): PartInput | null {
  const ring = measure(mesh, z);
  return ring && modifier(ring, outline(ring, ring), 1, ring.mm3, full, walls);
}

/** How full a part is, %, and how many walls it has. `least`: the least of the places in it that have a filling of their own. */
export interface Filling { full: number; walls: number; least?: number }
/** All of a part; none where it is solid anyway. A lighter place in a full part can lie over a hole, so it has them then. */
export function solidParts(mesh: Mesh, zones: readonly SolidZone[] | undefined, { full, walls, least = 100 }: Filling): PartInput[] {
  if (!zones?.length || Math.min(full, least) >= 100) return [];
  const pending = new Set(zones.flatMap((z) => measure(mesh, z) ?? [])), out: PartInput[] = [];
  for (const base of pending) {
    pending.delete(base);
    const group = [base];
    // Grow through neighbors whose rings or surrounding walls touch. Match both end planes
    // so a short pocket never extends to the bottom of a deeper one.
    for (const neighbor of group) for (const next of pending) {
      if (!base.z.n.every((v, i) => v === next.z.n[i])) continue;
      const shift = dot(offset(base, next), base.z.n);
      if (Math.abs(next.low + shift - base.low) > 1e-6 || Math.abs(next.top + shift - base.top) > 1e-6) continue;
      if (Math.hypot(...offset(neighbor, next)) > neighbor.r + next.r + 2 * WALLS_MM) continue;
      group.push(next);
      pending.delete(next);
    }
    // Test the completed cluster. A partially visited grid can have wide gaps between rows.
    // Cap the hull at the sum of the bounding squares to avoid filling a large empty center.
    const points = group.length === 1 ? outline(base, base) : hullOf(group.flatMap((ring) => outline(base, ring).flat()).map((v) => Math.round(v * 1e8) / 1e8));
    const area = points.reduce((sum, [u, v], i) => {
      const [a, b] = points[(i + 1) % points.length]!;
      return sum + (u * b - v * a) / 2;
    }, 0);
    if (area > group.reduce((sum, ring) => sum + 4 * ring.r ** 2, 0)) {
      for (const ring of group) out.push(modifier(ring, outline(ring, ring), 1, ring.mm3, full, walls));
    } else {
      out.push(modifier(base, points, group.length, group.reduce((sum, ring) => sum + ring.mm3, 0), full, walls));
    }
  }
  return out;
}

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

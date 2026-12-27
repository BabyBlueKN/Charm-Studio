/**
 * Prime tower placement. Bambu Studio adds a prime tower to every plate that uses more than one
 * filament and reads its position from the project (wipe_tower_x / wipe_tower_y, one value per
 * plate, the tower's front-left corner in plate coordinates). Without a position it uses
 * (15, 220), where a tower for 20 mm tall parts runs off the back of a 256 mm plate and the slice
 * is refused ("Found G-code outside of the printable area"). We place it the way Bambu Studio's own
 * GUI does: as close as possible to the printer's default_wipe_tower_pos, inside the area every
 * nozzle reaches, and clear of the parts and of the printer's excluded areas.
 */

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface TowerInput {
  /** Area all nozzles reach, plate coordinates. */
  bed: Rect;
  /** Areas the printer excludes (bed_exclude_area). */
  excluded: readonly Rect[];
  /** Footprints of the parts on the plate. */
  parts: readonly Rect[];
  /** Footprint reserved for the tower (its width and a conservative depth). */
  size: { w: number; d: number };
  /** Space kept around the tower: its brim plus clearance. */
  margin: number;
  /** Bambu Studio's default position for the printer, plate coordinates. */
  preferred: readonly [number, number];
}

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Front-left corner of the tower, or null when the plate has no room for it. */
export function placePrimeTower(t: TowerInput): [number, number] | null {
  const { bed, size, margin } = t;
  const lo = [bed.x0 + margin, bed.y0 + margin] as const;
  const hi = [bed.x1 - margin - size.w, bed.y1 - margin - size.d] as const;
  if (hi[0] < lo[0] || hi[1] < lo[1]) return null;
  const px = Math.min(hi[0], Math.max(lo[0], t.preferred[0]));
  const py = Math.min(hi[1], Math.max(lo[1], t.preferred[1]));
  const step = 2;
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let x = lo[0]; x <= hi[0] + 1e-9; x += step) {
    for (let y = lo[1]; y <= hi[1] + 1e-9; y += step) {
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d >= bestD) continue;
      const r: Rect = { x0: x - margin, y0: y - margin, x1: x + size.w + margin, y1: y + size.d + margin };
      if (t.parts.some((p) => overlaps(r, p)) || t.excluded.some((p) => overlaps(r, p))) continue;
      best = [x, y];
      bestD = d;
    }
  }
  // Prefer the exact clamped default when it is free (the grid may not contain it).
  const exact: Rect = { x0: px - margin, y0: py - margin, x1: px + size.w + margin, y1: py + size.d + margin };
  if (!t.parts.some((p) => overlaps(exact, p)) && !t.excluded.some((p) => overlaps(exact, p))) return [px, py];
  return best;
}

/** Bounding rectangle of a Bambu point list ("0x0", "256x0", ...). */
export function pointsRect(points: readonly string[]): Rect | null {
  const xy = points
    .flatMap((p) => p.split(','))
    .map((p) => p.trim().split('x').map(Number))
    .filter((v) => v.length === 2 && v.every(Number.isFinite));
  if (xy.length < 3) return null;
  return { x0: Math.min(...xy.map((v) => v[0]!)), y0: Math.min(...xy.map((v) => v[1]!)), x1: Math.max(...xy.map((v) => v[0]!)), y1: Math.max(...xy.map((v) => v[1]!)) };
}

/** Exclusion rectangles from bed_exclude_area (polygons of 4 points each, as Bambu lists them). */
export function excludedRects(points: readonly string[]): Rect[] {
  const out: Rect[] = [];
  for (let i = 0; i + 3 < points.length; i += 4) {
    const r = pointsRect(points.slice(i, i + 4));
    if (r && r.x1 > r.x0 && r.y1 > r.y0) out.push(r);
  }
  return out;
}

/** Shared reach of all extruders (extruder_printable_area), else the printable area. */
export function sharedBed(printable: readonly string[], perExtruder: readonly string[]): Rect | null {
  const rects = (perExtruder.length ? perExtruder.map((s) => pointsRect(s.split(','))) : [pointsRect(printable)]).filter((r): r is Rect => !!r);
  if (!rects.length) return null;
  return rects.reduce((a, b) => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) }));
}

/** What is always kept free for a tower, mm on each side. */
export const TOWER_RESERVE_MM = 60;
/**
 * Room for the tower without its brim, mm on each side: `most` filaments in one layer, the thinnest layer that has several, and the plastic of a change (`filament_prime_volume`).
 * The same plastic in a thinner layer takes more of the plate. Measured with tools/bambu/tower-size.ts on 24 sliced blocks (A1 and X2D, 2 to 8 filaments, 0.08 to 0.2 mm, 30 mm³):
 * up to 8 mm more than Bambu Studio took, never less than 0.5 mm below it.
 */
export const towerSide = (most: number, layerMm: number, changeMm3 = 30): number => (most < 2 || !(layerMm > 0) ? TOWER_RESERVE_MM : Math.max(TOWER_RESERVE_MM, 7 * Math.sqrt(((most - 1) * changeMm3) / 30 / layerMm) + 12.6));
/** The most filaments that parts standing together use at one height, from the colours on their outsides. Heights are taken half a millimetre at a time. */
export function mostAtOnce(parts: readonly { filament: number; mesh: { positions: ArrayLike<number>; indices: ArrayLike<number>; paint?: ArrayLike<number> }; /** Where its plate is; without, at its lowest point. */ low?: number }[]): number {
  const at: number[] = [];
  for (const { filament, mesh: { positions: p, indices: t, paint }, low: plate } of parts) {
    let low = plate ?? Infinity;
    if (plate === undefined) for (let k = 2; k < p.length; k += 3) low = Math.min(low, p[k]!);
    for (let q = 0; q < t.length; q += 3) {
      const z = [p[3 * t[q]! + 2]!, p[3 * t[q + 1]! + 2]!, p[3 * t[q + 2]! + 2]!], bit = 1 << (paint?.[q / 3] || filament);
      for (let k = Math.floor(2 * (Math.min(...z) - low)), to = Math.floor(2 * (Math.max(...z) - low)); k <= to; k++) at[k] = (at[k] ?? 0) | bit;
    }
  }
  let most = 0;
  for (let u of at) { let n = 0; for (u ??= 0; u; u &= u - 1) n++; most = Math.max(most, n); }
  return most;
}

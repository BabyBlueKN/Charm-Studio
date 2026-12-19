/** What goes on a plate of handles, and where: any mix of designs and sizes, each in a number or as many as fit. */
import { arrange, type PlateGeometry } from '@charm-studio/catalog';
import { handlePlateDefaults, handleSizes, handleTypes, isHandleSize, printingDefaults, type HandleTypeId } from '@charm-studio/defaults';

export type PlateTypeId = Exclude<HandleTypeId, 'pin'>;
export interface HandleRow { type: PlateTypeId; sizeMm: number; count: number; /** As many as still fit on the plate; one row at most. */ fill: boolean }
export interface PlacedHandle { row: number; /** Centre on the workplane, mm. */ x: number; y: number; plate: number }
export interface HandlePlate { placed: PlacedHandle[]; plates: number; /** Handles per row. */ counts: number[] }

const MAX = handlePlateDefaults.maxCount;
export const MAX_ROWS = 8;
export const newRow = (): HandleRow => ({ type: 'twist', sizeMm: handleSizes.standard, count: handlePlateDefaults.count, fill: false });

/** Rows kept from the last time; anything that is not a row is left out. */
export function readRows(raw: string | null | undefined): HandleRow[] {
  let list: unknown;
  try {
    list = JSON.parse(raw ?? '');
  } catch {
    return [newRow()];
  }
  if (!Array.isArray(list)) return [newRow()];
  let filled = false;
  const rows = (list as (Partial<HandleRow> | null)[]).slice(0, MAX_ROWS).flatMap((r): HandleRow[] => {
    if (!r || !handleTypes.some((t) => t.plate && t.id === r.type) || !isHandleSize(r.sizeMm) || !Number.isInteger(r.count) || r.count! < 1 || r.count! > MAX) return [];
    const fill = r.fill === true && !filled;
    filled ||= fill;
    return [{ type: r.type!, sizeMm: r.sizeMm, count: r.count!, fill }];
  });
  return rows.length ? rows : [newRow()];
}

/** Null when the handles do not fit: more than the most in one design, or wider than the plate. */
export function planHandles(g: PlateGeometry, rows: readonly HandleRow[]): HandlePlate | null {
  const fixed = rows.reduce((n, r) => n + (r.fill ? 0 : r.count), 0);
  const filler = rows.findIndex((r) => r.fill);
  const place = (extra: number, maxPlates: number): HandlePlate | null => {
    const counts = rows.map((r, i) => (i === filler ? extra : r.count));
    if (counts.reduce((a, b) => a + b, 0) > MAX) return null;
    const parts = rows.flatMap((r, i) => Array.from({ length: counts[i]! }, (_, k) => {
      const h = r.sizeMm / 2;
      return { id: `${i}-${k}`, min: [-h, -h, 0] as [number, number, number], max: [h, h, r.sizeMm] as [number, number, number], extruders: [0] };
    }));
    const a = arrange(g, parts, [], { spacingMm: handlePlateDefaults.gapMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, maxPlates, plateCount: 1 });
    if (a.tooLarge.length || a.noRoom.length) return null;
    // The parts start around the origin, so how far one moves is where its centre goes.
    return { counts, plates: a.plateCount, placed: a.moves.map((m) => ({ row: Number(m.id.split('-')[0]), x: m.dx, y: m.dy, plate: m.plate })) };
  };
  let best = place(0, printingDefaults.maxPlates);
  if (!best || filler < 0) return best;
  // The rest of the plates that the other rows need: the most that still fits beside them.
  const plates = best.plates;
  for (let lo = 0, hi = MAX - fixed; lo < hi;) {
    const mid = Math.ceil((lo + hi) / 2), p = place(mid, plates);
    if (p) {
      best = p;
      lo = mid;
    } else hi = mid - 1;
  }
  return best;
}

/** "12 handles", "10 handles and 5 flat handles 18 mm": the name of the design and the summary. */
export function plateWords(rows: readonly HandleRow[], counts: readonly number[]): string {
  // Two rows of the same handle are one number of it.
  const same = (a: HandleRow, b: HandleRow) => a.type === b.type && a.sizeMm === b.sizeMm;
  const parts = rows.flatMap((r, i) => {
    if (rows.findIndex((q) => same(q, r)) !== i) return [];
    const n = rows.reduce((sum, q, k) => sum + (same(q, r) ? counts[k] ?? 0 : 0), 0);
    return n ? [`${n} ${r.type === 'flat' ? 'flat handle' : 'handle'}${n === 1 ? '' : 's'}${r.sizeMm === handleSizes.standard ? '' : ` ${r.sizeMm} mm`}`] : [];
  });
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

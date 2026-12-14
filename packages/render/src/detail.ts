/**
 * Detail level: which view overlays the viewport draws. A view preference only; it never changes
 * the model or anything that is exported.
 */

export type DetailKey = 'edges' | 'handles' | 'grid' | 'plateLabels' | 'measurements' | 'axes' | 'dimensions';

export type DetailFlags = Record<DetailKey, boolean>;

/** Every overlay, in the order the panel lists them. */
export const DETAIL_ITEMS: ReadonlyArray<{ key: DetailKey; label: string; hint: string }> = [
  { key: 'dimensions', label: 'Dimensions', hint: 'Width, depth and height of the selection, from the exact geometry' },
  { key: 'measurements', label: 'Measurements', hint: 'The line and distance of the Measure tool' },
  { key: 'axes', label: 'Axis arrows', hint: 'X, Y and Z arrows at the origin' },
  { key: 'plateLabels', label: 'Plate labels', hint: 'Plate numbers and names' },
  { key: 'grid', label: 'Grid', hint: 'Plate and workplane grid lines' },
  { key: 'edges', label: 'Edges', hint: 'Outline edges of objects' },
  { key: 'handles', label: 'Handles', hint: 'Move, rotate and resize handles of the selection' },
];

const keys = (on: readonly DetailKey[]): DetailFlags => {
  const f = {} as DetailFlags;
  for (const { key } of DETAIL_ITEMS) f[key] = on.includes(key);
  return f;
};

/** Levels from least to most; the slider steps through them. */
export const DETAIL_LEVELS: ReadonlyArray<{ name: string; flags: DetailFlags }> = [
  { name: 'Model only', flags: keys([]) },
  { name: 'Simple', flags: keys(['edges', 'handles']) },
  { name: 'Standard', flags: keys(['edges', 'handles', 'grid', 'plateLabels', 'measurements']) },
  { name: 'Everything', flags: keys(DETAIL_ITEMS.map((i) => i.key)) },
];

/** Index of Standard: what the viewport showed before detail levels existed (plus Measure lines). */
export const DEFAULT_DETAIL_LEVEL = 2;

export const defaultDetail = (): DetailFlags => ({ ...DETAIL_LEVELS[DEFAULT_DETAIL_LEVEL]!.flags });
export const everythingDetail = (): DetailFlags => ({ ...DETAIL_LEVELS[DETAIL_LEVELS.length - 1]!.flags });

/** The level these flags match exactly, or null when the user picked a custom mix. */
export function detailLevelOf(flags: DetailFlags): number | null {
  const i = DETAIL_LEVELS.findIndex((l) => DETAIL_ITEMS.every(({ key }) => l.flags[key] === flags[key]));
  return i < 0 ? null : i;
}

/** Where the slider sits for a custom mix: the highest level whose overlays are all shown. */
export function nearestDetailLevel(flags: DetailFlags): number {
  let best = 0;
  DETAIL_LEVELS.forEach((l, i) => {
    if (DETAIL_ITEMS.every(({ key }) => !l.flags[key] || flags[key])) best = i;
  });
  return best;
}

/** Read stored flags; anything missing or malformed falls back to the default for that overlay. */
export function parseDetail(raw: string | null | undefined): DetailFlags {
  const out = defaultDetail();
  if (!raw) return out;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    for (const { key } of DETAIL_ITEMS) {
      const x = (v as Record<string, unknown>)[key];
      if (typeof x === 'boolean') out[key] = x;
    }
  } catch {
    // Corrupt preference: keep the defaults.
  }
  return out;
}

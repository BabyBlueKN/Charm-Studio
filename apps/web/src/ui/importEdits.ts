/**
 * Area edits in the import dialog: mapping between the preview's millimetres and the picture's
 * pixels, and what a click picks (a piece to remove, a hole to fill).
 */
import { contourDefaults } from '@charm-studio/defaults';
import { offset, pointInRing, regionArea, type AreaEdit, type Artwork, type Region, type Vec2 } from '@charm-studio/contours';

export type EditTool = AreaEdit['mode'];

/** Millimetres (y up, artwork centred) → source pixels (y down). Raster artwork only. */
export function mmToPx(a: Pick<Artwork, 'scale' | 'pixelOrigin'>, [x, y]: Vec2): Vec2 {
  const o = a.pixelOrigin!;
  return [x / a.scale[0] + o[0], -y / a.scale[1] + o[1]];
}

export function pxToMm(a: Pick<Artwork, 'scale' | 'pixelOrigin'>, [px, py]: Vec2): Vec2 {
  const o = a.pixelOrigin!;
  return [(px - o[0]) * a.scale[0], -(py - o[1]) * a.scale[1]];
}

const inRegion = (g: Region, p: Vec2) => pointInRing(p, g.outer) && !g.holes.some((h) => pointInRing(p, h));

/** The largest region of `rs` (an offset can split off slivers). */
function largest(rs: Region[]): Region | null {
  let best: Region | null = null;
  for (const g of rs) if (!best || regionArea(g) > regionArea(best)) best = g;
  return best;
}

/**
 * What a click at `p` (mm) does with this tool: remove the piece under it, or fill the hole under
 * it. `layers` are tried in order (the traced artwork, then what thickening made of it), so a click
 * on added material still finds its piece. Returns the edit, or a hint when nothing is there.
 */
export function clickEdit(a: Artwork, layers: Region[][], p: Vec2, tool: EditTool): { edit: AreaEdit } | { hint: string } {
  // Grow by a pixel and a half so the anti-aliased fringe goes too (a fill overlaps the ink around it).
  const margin = contourDefaults.areaEditMarginPx * Math.max(a.scale[0], a.scale[1]);
  // A removed piece keeps its counters out of the edit, so whatever sits inside them stays.
  const asEdit = (g: Region): { edit: AreaEdit } | null => {
    const grown = largest(offset([g], margin, margin / 20));
    if (!grown) return null;
    const holes = grown.holes.map((h) => h.map((q) => mmToPx(a, q)));
    return { edit: { mode: tool, points: grown.outer.map((q) => mmToPx(a, q)), ...(holes.length ? { holes } : {}) } };
  };
  for (const rs of layers) {
    if (tool === 'remove') {
      // The innermost piece under the click (an island inside a counter is its own piece).
      const hit = rs.filter((g) => inRegion(g, p)).sort((x, y) => regionArea(x) - regionArea(y))[0];
      const e = hit && asEdit(hit);
      if (e) return e;
    } else {
      const holes = rs.flatMap((g) => (pointInRing(p, g.outer) ? g.holes.filter((h) => pointInRing(p, h)) : []));
      holes.sort((x, y) => regionArea({ outer: x, holes: [] }) - regionArea({ outer: y, holes: [] }));
      // Filling a hole fills everything in it (islands are ink already).
      const e = holes[0] && asEdit({ outer: holes[0], holes: [] });
      if (e) return e;
    }
  }
  return { hint: tool === 'remove' ? 'Click on a piece of the artwork to remove it, or drag around an area.' : 'Click inside a hole to fill it, or drag around an area to add it.' };
}

/**
 * The pieces of a stamp's picture in the 3D view: which one is under the pointer, and how the chosen ones and that one are shown.
 * Their outlines come from the design, never from the display mesh.
 */
import { pointInRing } from '@charm-studio/contours';
import { mat4, type Vec3 } from '@charm-studio/core';
import { cutPieceOfSet, rootOf, worldMatrix, type CookieDesign, type DesignEntity, type NodeId, type Project, type StampNode } from '@charm-studio/document';
import { paintPieces, piecePath, type PickHit, type PieceMask, type Viewport } from '@charm-studio/render';
import { docStore } from '../state/app';
import { artworkPointFromWorld, worldPointFromArtwork } from '../state/artworkFrame';
import { piecesBounds, piecesRegions } from '../state/design';
import { useUiMode } from '../state/uiMode';
import { freeSides, ROOM_MM, type Bounds } from './besidePicture';
import { pieceLook, type PieceTheme } from './pieceLook';

type Regions = ReturnType<typeof piecesRegions>;
interface Shape { box: ReturnType<typeof piecesBounds>; regions: Regions; paths?: Path2D[] }
/** Kept while the piece stays the same (the design is immutable), so pointing and choosing never work an outline out twice. */
const shapes = new WeakMap<DesignEntity, Shape>();
function shapeOf(d: CookieDesign, e: DesignEntity): Shape {
  let s = shapes.get(e);
  if (!s) shapes.set(e, (s = { box: piecesBounds({ ...d, entities: [e] }, [e.id]), regions: piecesRegions({ ...d, entities: [e] }, [e.id]) }));
  return s;
}
const pathsOf = (d: CookieDesign, e: DesignEntity) => { const s = shapeOf(d, e); return (s.paths ??= s.regions.map(piecePath)); };

/** How far the walls and the round at their foot reach beyond the outline of a piece, at most. */
export const wallReach = (s: StampNode['settings'], heightMm: number): number => heightMm * Math.tan((s.draftDeg * Math.PI) / 180) + s.filletMm + 0.1;

function gapTo(regions: Regions, [x, y]: readonly [number, number]): number {
  let best = Infinity;
  for (const g of regions) for (const ring of [g.outer, ...g.holes]) for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  }
  return best;
}

/** The piece at a point of the picture; on a wall, which leans out beyond the outline, the nearest one within `reachMm`. */
export function pieceAt(d: CookieDesign, at: readonly [number, number], reachMm: number): string | null {
  let near: string | null = null, gap = reachMm;
  for (const e of d.entities) {
    if (e.excluded) continue;
    const { box, regions } = shapeOf(d, e);
    if (!box || at[0] < box.min[0] - reachMm || at[0] > box.max[0] + reachMm || at[1] < box.min[1] - reachMm || at[1] > box.max[1] + reachMm) continue;
    if (regions.some((g) => pointInRing([at[0], at[1]], g.outer) && !g.holes.some((h) => pointInRing([at[0], at[1]], h)))) return e.id;
    const far = gapTo(regions, at);
    if (far < gap) { gap = far; near = e.id; }
  }
  return near;
}

const heightOf = (d: CookieDesign, e: DesignEntity) => d.treatments.find((t) => t.id === e.treatmentId)?.heightMm ?? 0;

export interface PointedPiece { stamp: StampNode; ids: string[] }
/** What a click on this place chooses: the piece, with its group, or null for the part itself. */
export function pieceUnder(hit: PickHit | null): PointedPiece | null {
  const p = docStore.project, target = hit && artworkPointFromWorld(p, hit.id, hit.point);
  if (!target) return null;
  const { stamp, at } = target, d = stamp.artwork.design;
  if (!d || stamp.parentId || stamp.locked || useUiMode.getState().tab === 'splitter' || cutPieceOfSet(p, stamp.id)) return null;
  const z = mat4.transformPoint(mat4.invertRigid(worldMatrix(p, stamp.id)), hit.point)[2] - stamp.settings.backingMm;
  const deepest = Math.max(0, ...d.entities.map((e) => heightOf(d, e)));
  if (stamp.settings.mode === 'emboss' ? z >= -0.001 || z < -deepest - 0.05 : z <= 0.001) return null;
  const id = pieceAt(d, at, wallReach(stamp.settings, deepest)), e = d.entities.find((x) => x.id === id);
  return e ? { stamp, ids: e.groupId ? d.entities.filter((x) => x.groupId === e.groupId).map((x) => x.id) : [e.id] } : null;
}

const masks = new WeakMap<CookieDesign, Map<string, PieceMask>>();
function maskOf(stamp: StampNode, d: CookieDesign, ids: readonly string[], reachMm: number): PieceMask | null {
  const own = d.entities.filter((e) => ids.includes(e.id) && !e.excluded), box = piecesBounds(d, own.map((e) => e.id));
  if (!box) return null;
  const known = masks.get(d) ?? new Map<string, PieceMask>(), key = [reachMm, ...own.map((e) => e.id)].join();
  masks.set(d, known);
  let m = known.get(key);
  if (!m) {
    const by = 2 * reachMm;
    const others = d.entities.filter((e) => {
      if (e.excluded || own.includes(e)) return false;
      const b = shapeOf(d, e).box;
      return !!b && b.min[0] < box.max[0] + by && b.max[0] > box.min[0] - by && b.min[1] < box.max[1] + by && b.max[1] > box.min[1] - by;
    });
    m = paintPieces(own.flatMap((e) => pathsOf(d, e)), others.flatMap((e) => pathsOf(d, e)), box, reachMm);
    // A few: each is a picture of its own.
    if (known.size >= 12) known.delete(known.keys().next().value!);
    known.set(key, m);
  }
  return m;
}

/** The colours of the 2D view, as the theme has them. */
export function pieceTheme(): PieceTheme {
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#3157e0';
  return document.documentElement.dataset.theme === 'dark' ? { chosen: accent, pale: '#d9fbe6', rest: '#4d5153' } : { chosen: accent, pale: '#cdd8ff', rest: '#e4e6ea' };
}

/**
 * Show pieces in the 3D view, as chosen or as the ones under the pointer; none puts them away. `partColour`: what the stamp is drawn in,
 * null for several colours. `among`: pieces of this stamp are chosen meanwhile (for `hover`).
 */
export function showPieces(vp: Viewport, which: 'chosen' | 'hover', project: Project, stamp: StampNode | null, ids: readonly string[], partColour: string | null, among = false): void {
  const d = stamp?.artwork.design, hover = which === 'hover';
  const own = d?.entities.filter((e) => ids.includes(e.id) && !e.excluded) ?? [];
  const clear = () => { vp.setPieceTint(which, null); vp.setHighlight(null, hover); };
  if (!stamp || !d || !own.length) return clear();
  const s = stamp.settings, emboss = s.mode === 'emboss', heights = own.map((e) => heightOf(d, e)), tallest = Math.max(...heights);
  const mask = maskOf(stamp, d, own.map((e) => e.id), wallReach(s, tallest));
  if (!mask) return clear();
  const theme = pieceTheme(), look = pieceLook(theme, partColour, among || !hover), colour = hover ? look.hover : look.chosen;
  const toStamp = mat4.invertRigid(worldMatrix(project, stamp.id));
  vp.setPieceTint(which, {
    id: rootOf(project, stamp.id), mask, colour,
    toArt: s.mirror ? toStamp.map((v, i) => (i % 4 === 0 ? -v : v)) : toStamp,
    between: emboss ? [s.backingMm - tallest - 0.05, s.backingMm - 0.02] : [s.backingMm + 0.04, s.backingMm + tallest + 0.5],
    rest: !hover && look.quiet ? { colour: theme.rest, opacity: 0.92 } : null,
    cookies: { ids: project.rootIds.filter((id) => { const n = project.nodes[id]; return n?.kind === 'cutter' && n.stampId === stamp.id; }), raised: emboss },
  });
  const loops: Vec3[][] = own.flatMap((e, i) => shapeOf(d, e).regions.flatMap((g) => [g.outer, ...g.holes].map((ring) =>
    ring.map((q) => worldPointFromArtwork(project, stamp, [q[0], q[1]], emboss ? -heights[i]! : heights[i]!)))));
  vp.setHighlight(loops, hover, null, look.line);
}

/** `near`: the pieces round about, but not one that goes round the chosen ones. `far`: the edges their size goes along, see `freeSides`. */
export interface PiecesSize { box: Bounds; matrix: readonly number[]; near: Bounds[]; far: [boolean, boolean] }

/** The box round the whole picture. */
export function pictureBox(d: CookieDesign): NonNullable<Shape['box']> | null {
  const all = d.entities.filter((e) => !e.excluded).map((e) => shapeOf(d, e).box).filter((b) => !!b);
  if (!all.length) return null;
  const of = (pick: (...v: number[]) => number, end: 'min' | 'max', i: 0 | 1) => all.reduce((v, b) => pick(v, b[end][i]), all[0]![end][i]);
  return { min: [of(Math.min, 'min', 0), of(Math.min, 'min', 1)], max: [of(Math.max, 'max', 0), of(Math.max, 'max', 1)] };
}

/** The box of the chosen pieces as the 2D view measures it, flat at their top, in the stamp's own frame. */
export function piecesSize(project: Project, stamp: StampNode, ids: readonly string[]): PiecesSize | null {
  const d = stamp.artwork.design, b = d && piecesBounds(d, ids), s = stamp.settings;
  if (!d || !b) return null;
  const z = s.backingMm + (s.mode === 'emboss' ? 0 : Math.max(0, ...d.entities.filter((e) => ids.includes(e.id)).map((e) => heightOf(d, e))));
  const flat = (q: NonNullable<Shape['box']>): Bounds => ({ min: [s.mirror ? -q.max[0] : q.min[0], q.min[1], z], max: [s.mirror ? -q.min[0] : q.max[0], q.max[1], z] });
  const near = d.entities.filter((e) => !e.excluded && !ids.includes(e.id)).map((e) => shapeOf(d, e).box).filter((q) => !!q
    && q.min[0] < b.max[0] + ROOM_MM && q.max[0] > b.min[0] - ROOM_MM && q.min[1] < b.max[1] + ROOM_MM && q.max[1] > b.min[1] - ROOM_MM
    && !(q.min[0] <= b.min[0] && q.max[0] >= b.max[0] && q.min[1] <= b.min[1] && q.max[1] >= b.max[1])).slice(0, 30).map((q) => flat(q!));
  const box = flat(b);
  return { box, matrix: worldMatrix(project, stamp.id), near, far: freeSides(box, near) };
}

/** What floats over the view: the sizes keep clear of it. */
export const floatingOver = (view: HTMLElement): Element[] => [
  ...view.querySelectorAll('[data-testid="piece-sliders"], .view-cube-corner, .picture-bar'), ...document.querySelectorAll('.props-window, .chat-bubble')];

export const stampOfPieces = (project: Project, id: NodeId | null): StampNode | null => {
  const n = id ? project.nodes[id] : undefined;
  return n?.kind === 'stamp' && n.visible ? n : null;
};

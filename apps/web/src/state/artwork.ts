/**
 * Artwork actions shared by the 2D view, the properties panel and face-aware drops in 3D. Each one
 * edits a copy of the stamp's design through state/design (one undo step, outlines regenerated,
 * nothing committed on an error) and keeps the shared piece selection in step.
 *
 * Coordinates are artwork millimetres as the cookie reads (Y up). Heights are measured from the
 * stamp's working face (the top of its backing), never world Z: artwork always sits on that face,
 * whatever was under the cursor.
 */
import type { Vec3 } from '@charm-studio/core';
import { cookieShape, cookieShapeBox, COOKIE_SHAPES, type CookieShape } from '@charm-studio/contours';
import { stampDefaults, studioDefaults } from '@charm-studio/defaults';
import { designFromOutlines, type CookieDesign, type NodeId, type StampNode } from '@charm-studio/document';
import { docStore, toast, useApp } from './app';
import { addPieces, commitDesign, deletePieces, duplicatePieces, fillPieceHoles, piecesBounds, placePieces, setPieceHeight, type DesignResult } from './design';
import { clearPieces, livePieces, useWorkspace } from './workspace';
import { artworkPointFromWorld, type XY } from './artworkFrame';

const report = (r: DesignResult): boolean => {
  if (!r.ok) toast(r.message, 'error');
  return r.ok;
};

/** The current node for a stamp ID (the document may have changed since a view rendered). */
const stampNode = (id: NodeId): StampNode | null => {
  const n = docStore.project.nodes[id];
  return n?.kind === 'stamp' ? n : null;
};

/** The stamp's design, or the design its outlines convert to when it has none yet. */
export function designOf(n: StampNode): CookieDesign {
  if (n.artwork.design) return structuredClone(n.artwork.design);
  const s = n.settings;
  return designFromOutlines(n.artwork.detail, {
    heightMm: s.detailMm, draftDeg: s.draftDeg, crownMm: stampDefaults.debossing.minTopWidthMm,
    ...(n.artwork.detailHeights ? { detailHeights: n.artwork.detailHeights } : {}),
    origin: n.artwork.source?.kind === 'svg' ? 'svg' : n.artwork.text ? 'text' : 'trace',
    silhouette: n.artwork.silhouette,
  });
}

/** Edit the stamp's design in one undo step (making the pieces editable first when needed). */
function edit(stampId: NodeId, label: string, change: (d: CookieDesign) => void): boolean {
  const n = stampNode(stampId);
  if (!n) return false;
  if (n.locked) return report({ ok: false, message: `${n.name} is locked.` });
  const d = designOf(n);
  try {
    change(d);
  } catch (e) {
    return report({ ok: false, message: e instanceof Error ? e.message : String(e) });
  }
  return report(commitDesign(n.id, d, label));
}

const count = (ids: readonly string[], one: string) => (ids.length > 1 ? `${ids.length} pieces` : one);

export function movePieces(stampId: NodeId, ids: readonly string[], dx: number, dy: number): boolean {
  if (!ids.length || (dx === 0 && dy === 0)) return false;
  return edit(stampId, `Move ${count(ids, 'piece')}`, (d) => {
    const b = piecesBounds(d, ids);
    if (b) placePieces(d, ids, { cx: (b.min[0] + b.max[0]) / 2 + dx, cy: (b.min[1] + b.max[1]) / 2 + dy });
  });
}

/** Scale the pieces by `k` (same in x and y) keeping `anchor` where it is. */
export function scalePieces(stampId: NodeId, ids: readonly string[], k: number, anchor: XY): boolean {
  if (!ids.length || !(k > 0) || k === 1) return false;
  return edit(stampId, `Resize ${count(ids, 'piece')}`, (d) => {
    const b = piecesBounds(d, ids);
    if (!b) return;
    const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
    const cx = anchor[0] + ((b.min[0] + b.max[0]) / 2 - anchor[0]) * k, cy = anchor[1] + ((b.min[1] + b.max[1]) / 2 - anchor[1]) * k;
    placePieces(d, ids, w > 0 ? { width: w * k, cx, cy } : { height: h * k, cx, cy });
  });
}

/** Rotate the pieces counter-clockwise about the centre of their bounds. */
export function rotatePieces(stampId: NodeId, ids: readonly string[], deg: number): boolean {
  if (!ids.length || deg === 0) return false;
  return edit(stampId, `Rotate ${count(ids, 'piece')}`, (d) => void placePieces(d, ids, { rotateDeg: deg }));
}

export function removePieces(stampId: NodeId, ids: readonly string[]): boolean {
  if (!ids.length) return false;
  const ok = edit(stampId, `Delete ${count(ids, 'piece')}`, (d) => deletePieces(d, ids));
  if (ok) clearPieces();
  return ok;
}

export function copyPieces(stampId: NodeId, ids: readonly string[]): boolean {
  if (!ids.length) return false;
  let made: string[] = [];
  const ok = edit(stampId, `Duplicate ${count(ids, 'piece')}`, (d) => { made = duplicatePieces(d, ids, studioDefaults.addOffsetMm, -studioDefaults.addOffsetMm); });
  if (ok) useWorkspace.setState({ pieceSel: { stampId, ids: made } });
  return ok;
}

export function setPiecesHeight(stampId: NodeId, ids: readonly string[], heightMm: number): boolean {
  if (!ids.length) return false;
  return edit(stampId, `Set ${count(ids, 'piece')} to ${heightMm} mm high`, (d) => setPieceHeight(d, ids, heightMm));
}

export function solidPieces(stampId: NodeId, ids: readonly string[]): boolean {
  if (!ids.length) return false;
  return edit(stampId, `Make ${count(ids, 'piece')} solid`, (d) => void fillPieceHoles(d, ids));
}

export function setPiecesHidden(stampId: NodeId, ids: readonly string[], hidden: boolean): boolean {
  if (!ids.length) return false;
  return edit(stampId, `${hidden ? 'Leave out' : 'Build'} ${count(ids, 'piece')}`, (d) => {
    for (const e of d.entities) {
      if (!ids.includes(e.id)) continue;
      if (hidden) e.excluded = true;
      else delete e.excluded;
    }
  });
}

/** Add a library shape as a new raised piece centred on `at`, and select it. */
export function addShapePiece(stampId: NodeId, shape: CookieShape, at: XY): boolean {
  const label = COOKIE_SHAPES.find((s) => s.id === shape)?.label.toLowerCase() ?? shape;
  let made: string[] = [];
  const ok = edit(stampId, `Add ${label}`, (d) => {
    const n = stampNode(stampId)!;
    made = addPieces(d, cookieShape(shape, ...cookieShapeBox(shape, studioDefaults.addPieceShapeMm)), {
      name: label, origin: 'shape', heightMm: d.treatments[0]?.heightMm ?? n.settings.detailMm, centre: at,
    });
  });
  if (ok) useWorkspace.setState({ pieceSel: { stampId, ids: made } });
  return ok;
}

/** Face-aware drop in 3D: a shape dropped on a stamp becomes a piece on its artwork base. */
export function dropShapeOnStamp(hit: { id: NodeId; point: Vec3 }, shape: CookieShape): boolean {
  const target = artworkPointFromWorld(docStore.project, hit.id, hit.point);
  if (!target) {
    toast('Drop artwork shapes onto a stamp.', 'warning');
    return false;
  }
  const ok = addShapePiece(target.stamp.id, shape, target.at);
  if (ok) useApp.setState({ selection: [target.stamp.id] });
  return ok;
}

/** Pieces of the active selection, for commands that act on "the selected pieces". */
export function selectedPieces(stamp: StampNode | null): string[] {
  return livePieces(stamp, useWorkspace.getState().pieceSel);
}

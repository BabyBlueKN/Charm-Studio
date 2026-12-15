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
import { activeStamp, clearPieces, livePieces, useWorkspace } from './workspace';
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

/**
 * Artwork of this stamp is being edited: the stamp alone becomes the selected object (so the
 * properties panel shows it and its pieces, never a multi-object summary) and the artwork editor
 * owns the object keys.
 */
export function showStamp(stampId: NodeId): void {
  const sel = useApp.getState().selection;
  if (sel.length !== 1 || sel[0] !== stampId) useApp.setState({ selection: [stampId] });
  if (useWorkspace.getState().keysTo !== 'art') useWorkspace.setState({ keysTo: 'art' });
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
  if (ok) {
    useWorkspace.setState({ pieceSel: { stampId, ids: made } });
    showStamp(stampId);
  }
  return ok;
}

/** Face-aware drop in 3D: a shape dropped on a stamp becomes a piece on its artwork base. */
export function dropShapeOnStamp(hit: { id: NodeId; point: Vec3 }, shape: CookieShape): boolean {
  const target = artworkPointFromWorld(docStore.project, hit.id, hit.point);
  if (!target) {
    toast('Drop artwork shapes onto a stamp.', 'warning');
    return false;
  }
  return addShapePiece(target.stamp.id, shape, target.at);
}

/**
 * The pieces keyboard commands act on: the live piece selection, while its stamp is the selected
 * object and the artwork editor owns the keys. Otherwise keys keep their object meaning.
 */
export function pieceTarget(): { stamp: StampNode; ids: string[] } | null {
  const { project, selection } = useApp.getState();
  const { pieceSel } = useWorkspace.getState();
  if (!artOwnsKeys() || !pieceSel.stampId || !selection.includes(pieceSel.stampId)) return null;
  const stamp = activeStamp(project, selection);
  if (!stamp || stamp.id !== pieceSel.stampId) return null;
  const ids = livePieces(stamp, pieceSel);
  return ids.length ? { stamp, ids } : null;
}

/**
 * Keys for the selected pieces (Delete, arrows, Ctrl+D, Escape). Used by the 2D view and by the
 * application shortcuts, so Delete never removes the whole stamp while pieces are selected,
 * wherever the keyboard focus is. Returns true when the key was used.
 */
export function pieceKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): boolean {
  const t = pieceTarget();
  if (!t) return false;
  const k = e.key.toLowerCase();
  const ctrl = e.ctrlKey || e.metaKey;
  const step = docStore.project.settings.snapMm * (e.shiftKey ? 10 : 1);
  if (ctrl && k === 'd') copyPieces(t.stamp.id, t.ids);
  else if (ctrl) return false;
  else if (k === 'delete' || k === 'backspace') removePieces(t.stamp.id, t.ids);
  else if (k === 'escape') clearPieces();
  else if (k === 'arrowleft') movePieces(t.stamp.id, t.ids, -step, 0);
  else if (k === 'arrowright') movePieces(t.stamp.id, t.ids, step, 0);
  else if (k === 'arrowup') movePieces(t.stamp.id, t.ids, 0, step);
  else if (k === 'arrowdown') movePieces(t.stamp.id, t.ids, 0, -step);
  else return false;
  return true;
}

/**
 * True while the artwork editor was used last: a 2D view is showing and the last press, keyboard
 * focus, piece selection or added piece was in it, with no object chosen since. Delete, arrows and the other object keys then never act on the 3D
 * objects, even after Escape or with the focus on a toolbar button.
 */
export function artOwnsKeys(): boolean {
  const { view, keysTo } = useWorkspace.getState();
  return view !== '3d' && keysTo === 'art';
}

// A piece selection belongs to its stamp: selecting something else lets it go.
useApp.subscribe((s, prev) => {
  if (s.selection === prev.selection) return;
  const { stampId } = useWorkspace.getState().pieceSel;
  if (stampId && !s.selection.includes(stampId)) clearPieces();
});

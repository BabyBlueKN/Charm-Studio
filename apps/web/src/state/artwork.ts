import { changePoints, checkPoints, type PointAction } from './points';
/**
 * Artwork actions shared by the 2D view, the properties panel and face-aware drops in 3D. Each one
 * edits a copy of the stamp's design through state/design (one undo step, outlines regenerated,
 * nothing committed on an error) and keeps the shared piece selection in step.
 *
 * Coordinates are artwork millimetres as the cookie reads (Y up). Heights are measured from the
 * stamp's working face (the top of its backing), never world Z: artwork always sits on that face,
 * whatever was under the cursor.
 */
import { libraryFile } from './cookieLibrary';
import { cookieShape, cookieShapeBox, COOKIE_SHAPES, type CookieShape, type CutLine, type Push, type Region } from '@charm-studio/contours';
import { stampDefaults, studioDefaults } from '@charm-studio/defaults';
import { defaultCutterSettings, designFromOutlines, setPartsOf, type CookieDesign, type NodeId, type StampNode } from '@charm-studio/document';
import { docStore, kernel, staysHere, toast, useApp } from './app';
import { designChecks, isPictureFile, pictureRegions, textRegions } from './artworkSources';
import { addPieces, arrangePieces, commitDesign, deletePathPoint, designBounds, deletePieces, insertPathPoint, movePathPoint, splitLine, combinePieces, duplicatePieces, erasePieces, pushPieces, fillPieceHoles, groupPieces, slicePieces, ungroupPieces, type HandEdit, type WaitingCuts, mirrorPieces, piecesBounds, placePieces, setPieceHeight, type Arrangement, type DesignResult } from './design';
import { activeStamp, clearPieces, livePieces, selectPieces, useWorkspace } from './workspace';
import { type XY } from './artworkFrame';
import { didNotWork } from './wording';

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

/** The cookie's shape can be widened: it follows the artwork, and changing it loses no editable words. */
export const canWidenCookie = (n: StampNode): boolean => n.settings.backing.shape === 'auto' && (!n.artwork.text || !!n.artwork.design);

/** Widen the parts of the cookie that are too thin to cut. Only the cookie's edge changes, never the picture. */
export async function widenCookie(stampId: NodeId): Promise<void> {
  const n = stampNode(stampId);
  if (!n || !canWidenCookie(n)) return;
  const { project } = docStore;
  const cutter = setPartsOf(project, stampId).cutterIds.map((id) => project.nodes[id]).find((c) => c?.kind === 'cutter');
  try {
    const shape = await kernel.widenCookie(n, (cutter?.kind === 'cutter' ? cutter.settings : defaultCutterSettings()).clearanceMm);
    if (stampNode(stampId) !== n) throw new Error('The cookie changed while this ran. Try again.');
    const design = designOf(n);
    design.outline = designFromOutlines([], { heightMm: 1, draftDeg: 0, crownMm: 0, silhouette: shape }).outline!;
    const r = commitDesign(stampId, design, 'Make thin parts of the cookie wider');
    if (!r.ok) toast(r.message, 'warning');
  } catch (e) {
    toast(didNotWork('Making it wider', e), 'error');
  }
}

/** Edit the stamp's design in one undo step (making the pieces editable first when needed). */
function edit(stampId: NodeId, label: string, change: (d: CookieDesign) => void): boolean {
  const n = stampNode(stampId);
  if (!n) return false;
  if (n.locked) return report({ ok: false, message: `${n.name} is locked. Unlock it to change it.` });
  const d = designOf(n);
  try {
    change(d);
  } catch (e) {
    return report({ ok: false, message: e instanceof Error ? e.message : String(e) });
  }
  return report(commitDesign(n.id, d, label));
}

export function editPoints(stampId: NodeId, piece: string, action: PointAction): boolean {
  return edit(stampId, action.kind === 'add' ? 'Add point' : action.kind === 'move' ? 'Move points' : 'Delete points', (d) => {
    const i = d.entities.findIndex((e) => e.id === piece);
    const e = d.entities[i];
    if (!e || e.locked) throw new Error('Unlock this piece to change its points.');
    const next = changePoints(e, action);
    checkPoints(next);
    d.entities[i] = next;
  });
}

const count = (ids: readonly string[], one: string) => (ids.length > 1 ? `${ids.length} pieces` : one);

/**
 * The pieces an edit may change: locked pieces are left as they are (W-10). When every one is
 * locked the user is told, and nothing is edited.
 */
function free(stampId: NodeId, ids: readonly string[]): string[] {
  const d = stampNode(stampId)?.artwork.design;
  if (!d) return [...ids];
  const out = ids.filter((id) => !d.entities.find((e) => e.id === id)?.locked);
  if (ids.length && !out.length) report({ ok: false, message: ids.length > 1 ? 'Those pieces are locked. Unlock them to change them.' : 'That piece is locked. Unlock it to change it.' });
  return out;
}

export function movePieces(stampId: NodeId, ids: readonly string[], dx: number, dy: number): boolean {
  ids = free(stampId, ids);
  if (!ids.length || (dx === 0 && dy === 0)) return false;
  return edit(stampId, `Move ${count(ids, 'piece')}`, (d) => {
    const b = piecesBounds(d, ids);
    if (b) placePieces(d, ids, { cx: (b.min[0] + b.max[0]) / 2 + dx, cy: (b.min[1] + b.max[1]) / 2 + dy });
  });
}

/** Line the pieces up or space them evenly, in one undo step. Locked pieces stay where they are. */
export function arrangeArtwork(stampId: NodeId, ids: readonly string[], a: Arrangement): boolean {
  const n = stampNode(stampId);
  if (!n) return false;
  if (n.locked) return report({ ok: false, message: `${n.name} is locked. Unlock it to change it.` });
  const d = designOf(n);
  try {
    // Nothing to undo when they are in place already.
    if (!arrangePieces(d, ids, a)) {
      toast(a.kind === 'align' ? 'These pieces are already lined up.' : 'The gaps between these pieces are already equal.', 'info');
      return false;
    }
  } catch (e) {
    return report({ ok: false, message: e instanceof Error ? e.message : String(e) });
  }
  return report(commitDesign(stampId, d, a.kind === 'align' ? 'Line up pieces' : 'Space pieces evenly'));
}

/** Scale the pieces by `k` (same in x and y) keeping `anchor` where it is. */
export function scalePieces(stampId: NodeId, ids: readonly string[], k: number, anchor: XY): boolean {
  ids = free(stampId, ids);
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
  ids = free(stampId, ids);
  if (!ids.length || deg === 0) return false;
  return edit(stampId, `Rotate ${count(ids, 'piece')}`, (d) => void placePieces(d, ids, { rotateDeg: deg }));
}

/** Flip the pieces over about their own middle. */
export function flipPieces(stampId: NodeId, ids: readonly string[], axis: 'horizontal' | 'vertical'): boolean {
  ids = free(stampId, ids);
  if (!ids.length) return false;
  return edit(stampId, `Mirror ${count(ids, 'piece')}`, (d) => void mirrorPieces(d, ids, axis));
}

export function removePieces(stampId: NodeId, ids: readonly string[]): boolean {
  ids = free(stampId, ids);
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
  ids = free(stampId, ids);
  if (!ids.length) return false;
  return edit(stampId, `Set ${count(ids, 'piece')} to ${heightMm} mm high`, (d) => setPieceHeight(d, ids, heightMm));
}

/**
 * Every line of the pieces thicker (above 0) or thinner, in one undo step; the pieces stay chosen.
 * Runs in the contour worker, so a detailed picture does not stall the page.
 */
export async function widenLines(stampId: NodeId, ids: readonly string[], deltaMm: number): Promise<boolean> {
  const n = stampNode(stampId);
  ids = free(stampId, ids);
  if (!n || !ids.length) return false;
  if (n.locked) return report({ ok: false, message: `${n.name} is locked. Unlock it to change it.` });
  const thicker = deltaMm > 0;
  try {
    const r = await designChecks().lineWidth(designOf(n), [...ids], deltaMm);
    if (stampNode(stampId) !== n) throw new Error('The picture changed while this ran. Try again.');
    if (!r.changed.length) {
      toast(thicker ? 'There is no room to make these lines thicker.' : 'These lines cannot be made thinner.', 'info');
      return false;
    }
    if (!report(commitDesign(stampId, r.design, thicker ? 'Make lines thicker' : 'Make lines thinner'))) return false;
    useWorkspace.setState({ pieceSel: { stampId, ids: [...r.changed, ...r.blocked] } });
    return true;
  } catch (e) {
    toast(didNotWork(thicker ? 'Making the lines thicker' : 'Making the lines thinner', e), 'error');
    return false;
  }
}

export function solidPieces(stampId: NodeId, ids: readonly string[]): boolean {
  ids = free(stampId, ids);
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

/** Rename one piece (the name shows in the object list and the panels). Empty keeps the old name. */
export function renamePiece(stampId: NodeId, id: string, name: string): boolean {
  const v = name.trim().slice(0, 60);
  if (!v) return false;
  return edit(stampId, `Rename piece to ${v}`, (d) => {
    const e = d.entities.find((x) => x.id === id);
    if (e) e.name = v;
  });
}

/** Lock or unlock pieces: a locked piece keeps its place, size and height until unlocked. */
export function setPiecesLocked(stampId: NodeId, ids: readonly string[], locked: boolean): boolean {
  if (!ids.length) return false;
  return edit(stampId, `${locked ? 'Lock' : 'Unlock'} ${count(ids, 'piece')}`, (d) => {
    for (const e of d.entities) {
      if (!ids.includes(e.id)) continue;
      if (locked) e.locked = true;
      else delete e.locked;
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

/** Something that can become artwork on a stamp: a library shape, typed text or a picture file. */
export type ArtworkPayload = { kind: 'shape'; shape: CookieShape } | { kind: 'text'; text: string } | { kind: 'picture'; file: File } | { kind: 'library'; id: string };

/** Add outlines as new raised pieces centred on `at` (one undo step), and select them. */
export function addRegionsPiece(stampId: NodeId, regions: readonly Region[], name: string, origin: 'shape' | 'text' | 'trace' | 'svg', at: XY): boolean {
  let made: string[] = [];
  const ok = edit(stampId, `Add ${name}`, (d) => {
    const n = stampNode(stampId)!;
    made = addPieces(d, regions, { name, origin, heightMm: d.treatments[0]?.heightMm ?? n.settings.detailMm, centre: at });
  });
  if (ok) {
    useWorkspace.setState({ pieceSel: { stampId, ids: made } });
    showStamp(stampId);
  }
  return ok;
}

/** Add a library shape as a new raised piece centred on `at`, and select it. */
export function addShapePiece(stampId: NodeId, shape: CookieShape, at: XY): boolean {
  const label = COOKIE_SHAPES.find((s) => s.id === shape)?.label.toLowerCase() ?? shape;
  return addRegionsPiece(stampId, cookieShape(shape, ...cookieShapeBox(shape, studioDefaults.addPieceShapeMm)), label, 'shape', at);
}

/**
 * Add a shape, text or picture as artwork centred on `at`. Text and pictures are outlined in a
 * worker first (the status bar shows it); the piece is added when the outlines are ready, to the
 * stamp as it is then.
 */
export async function addArtwork(stampId: NodeId, what: ArtworkPayload, at: XY): Promise<boolean> {
  if (what.kind === 'shape') return addShapePiece(stampId, what.shape, at);
  // A library shape is added like a picture: its shipped SVG.
  if (what.kind === 'library') {
    try {
      what = { kind: 'picture', file: await libraryFile(what.id) };
    } catch (e) {
      return report({ ok: false, message: e instanceof Error ? e.message : String(e) });
    }
  }
  const n = stampNode(stampId);
  if (!n) return false;
  if (n.locked) return report({ ok: false, message: `${n.name} is locked. Unlock it to change it.` });
  if (what.kind === 'text' && !what.text.trim()) return false;
  if (what.kind === 'picture' && !isPictureFile(what.file)) return report({ ok: false, message: 'This file is not a picture the app can read. Use a PNG, JPEG, WebP or SVG file.' });
  useWorkspace.setState((s) => ({ artBusy: s.artBusy + 1 }));
  const here = staysHere('Add to the picture');
  try {
    const regions = what.kind === 'text' ? await textRegions(what.text.trim()) : await pictureRegions(what.file);
    if (!here()) return false;
    if (what.kind === 'text') return addRegionsPiece(stampId, regions, `"${what.text.trim()}"`, 'text', at);
    const name = what.file.name.replace(/\.[^.]+$/, '');
    return addRegionsPiece(stampId, regions, name, what.file.name.toLowerCase().endsWith('.svg') ? 'svg' : 'trace', at);
  } catch (e) {
    return report({ ok: false, message: e instanceof Error ? e.message : String(e) });
  } finally {
    useWorkspace.setState((s) => ({ artBusy: s.artBusy - 1 }));
  }
}

/** The middle of the stamp's artwork (its outline, else its pieces), where clicked additions go. */
export function artworkCentre(n: StampNode): XY {
  const b = n.artwork.design ? designBounds(n.artwork.design) : null;
  return b ? [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2] : [0, 0];
}

/**
 * The pieces keyboard commands act on: the live piece selection, while its stamp is the selected
 * object and the artwork editor owns the keys, or the 3D view fills the page: there the piece looks
 * chosen and its stamp does not (W-67). Otherwise keys keep their object meaning.
 */
export function pieceTarget(): { stamp: StampNode; ids: string[] } | null {
  const { project, selection } = useApp.getState();
  const { pieceSel, view } = useWorkspace.getState();
  if (!(artOwnsKeys() || view === '3d') || !pieceSel.stampId || !selection.includes(pieceSel.stampId)) return null;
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
  // The 3D view shows the stamp itself, the picture mirrored: right is right there too.
  const right = useWorkspace.getState().view === '3d' && t.stamp.settings.mirror ? -step : step;
  if (ctrl && k === 'd') copyPieces(t.stamp.id, t.ids);
  else if (ctrl) return false;
  else if (k === 'delete' || k === 'backspace') removePieces(t.stamp.id, t.ids);
  else if (k === 'escape') clearPieces();
  else if (k === 'arrowleft') movePieces(t.stamp.id, t.ids, -right, 0);
  else if (k === 'arrowright') movePieces(t.stamp.id, t.ids, right, 0);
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

/** Line point edits from the 2D view: each is one undo step. */
export function moveLinePoint(stampId: NodeId, id: string, k: number, at: XY): boolean {
  return edit(stampId, 'Move a line point', (d) => movePathPoint(d, id, k, at));
}
export function addLinePoint(stampId: NodeId, id: string, at: XY): boolean {
  return edit(stampId, 'Add a line point', (d) => void insertPathPoint(d, id, at));
}
export function removeLinePoint(stampId: NodeId, id: string, k: number): boolean {
  return edit(stampId, 'Remove a line point', (d) => deletePathPoint(d, id, k));
}
/** Make the pieces one group, or take their groups apart: one undo step, and the pieces stay selected. */
export function setPiecesGrouped(stampId: NodeId, ids: readonly string[], together: boolean): boolean {
  const ok = edit(stampId, together ? `Group ${count(ids, 'piece')}` : 'Ungroup pieces', (d) => (together ? groupPieces(d, ids) : ungroupPieces(d, ids)));
  if (ok) useWorkspace.setState({ pieceSel: { stampId, ids: [...ids] } });
  return ok;
}

/** Make one piece of several. It gets the height of the first. */
export function mergePieces(stampId: NodeId, ids: readonly string[]): boolean {
  if (free(stampId, ids).length < ids.length) return report({ ok: false, message: 'One of these pieces is locked. Unlock it first.' });
  let made: string[] = [];
  const ok = edit(stampId, 'Merge pieces', (d) => { made = combinePieces(d, ids, 'union'); });
  if (ok) {
    useWorkspace.setState({ pieceSel: { stampId, ids: made } });
    if (made.length > 1) toast('These pieces do not all touch, so they are one group now.', 'info');
  }
  return ok;
}

/** What a stroke by hand did: changed the picture, nothing, or went through the loops with these ids and left them in one piece. */
export type HandDone = 'done' | 'nothing' | { loops: string[] };
const refuse = (message: string): HandDone => {
  report({ ok: false, message });
  return 'nothing';
};

/** The selected pieces when the stroke meets one of them, otherwise whatever it meets. */
function byHand(stampId: NodeId, label: string, change: (d: CookieDesign, ids?: readonly string[]) => HandEdit): HandDone {
  const n = stampNode(stampId);
  if (!n) return 'nothing';
  if (n.locked) return refuse(`${n.name} is locked. Unlock it to change it.`);
  const ids = livePieces(n, useWorkspace.getState().pieceSel);
  // Cutting and rubbing out beside the chosen pieces work on what is there; a push never does.
  const push = label === PUSH;
  let d = designOf(n), r: HandEdit | null = null, chosen = false;
  if (ids.length) {
    r = change(d, ids);
    chosen = !!r.tooFar || r.changed + r.whole + r.locked > 0;
    if (!chosen && !push) r = null;
  }
  if (!r) {
    d = designOf(n);
    r = change(d);
  }
  if (!r.changed) {
    if (push && !r.tooFar && !r.locked && !r.still) toast(ids.length ? 'That missed the chosen piece. To bend anything, click an empty spot first.' : 'There is nothing to bend here. Start on an edge or a line.', 'info');
    if (r.tooFar) return refuse('That bends it too far. Try a shorter drag, or a larger size.');
    if (r.loops.length) return { loops: r.loops };
    if (r.locked) toast('That piece is locked. Unlock it to change it.', 'info');
    else if (r.whole) toast('Nothing was cut. Draw the line right across the piece, from one side to the other.', 'info');
    return 'nothing';
  }
  if (!d.entities.length) return refuse('That would leave nothing on the stamp. Keep at least one piece.');
  if (!report(commitDesign(stampId, d, label))) return 'nothing';
  // After the eraser the chosen pieces stay chosen, as what is left of them; after a cut nothing is,
  // so the next click picks one part.
  const now = stampNode(stampId);
  if (now && ids.length && label === ERASE) selectPieces(now, [...livePieces(now, { stampId, ids }), ...(chosen ? r.made : [])]);
  else if (push) useWorkspace.setState({ pieceSel: { stampId, ids: [...ids] } });
  else clearPieces();
  return 'done';
}
const ERASE = 'Erase part of the picture', PUSH = 'Push the picture';

/** Cut what `line` passes all the way through, together with the cuts that freed nothing yet. */
export const slicePicture = (stampId: NodeId, line: CutLine, waiting: WaitingCuts): HandDone =>
  byHand(stampId, 'Cut the picture', (d, ids) => slicePieces(d, line, ids, waiting));

/** Rub out what an eraser `widthMm` wide passes over. */
export const erasePicture = (stampId: NodeId, pts: readonly XY[], widthMm: number): HandDone =>
  byHand(stampId, ERASE, (d, ids) => erasePieces(d, pts, widthMm, ids));

/** Bend what lies around the pointer along a drag. The chosen pieces stay chosen. */
export const pushPicture = (stampId: NodeId, push: Push): HandDone => byHand(stampId, PUSH, (d, ids) => pushPieces(d, push, ids));

/** Split a line where it is nearest `at`; selects the parts. */
export function splitLineAt(stampId: NodeId, id: string, at: XY): string[] {
  let made: string[] = [];
  return edit(stampId, 'Split line', (d) => { made = splitLine(d, id, at); }) ? made : [];
}

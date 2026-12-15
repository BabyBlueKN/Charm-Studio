/**
 * Deleting part of a line (W-09): one cut in progress, shared by the 2D artwork view, the 3D view
 * and the properties panel, like the piece selection. Points are picked on the line (any click
 * snaps to the nearest point on it) or typed in mm; the cut is computed on the line itself, so
 * where it was clicked from does not change the result.
 */
import type { ClosedSide } from '@charm-studio/contours';
import type { CookieDesign, StampNode } from '@charm-studio/document';
import { docStore, toast } from './app';
import { editDesign } from './design';
import { cutLine, lineSpan, nearestLine } from './designOps';
import { livePieces, selectPieces, useWorkspace } from './workspace';

export type XY = [number, number];
export interface LineCut { stampId: string; id: string; pts: Partial<XY>[]; side: ClosedSide }

export const complete = (q?: Partial<XY>): q is XY => q?.[0] !== undefined && q[1] !== undefined;

/** Start cutting a line of a stamp's design. */
export function startLineCut(stampId: string, id: string): void {
  useWorkspace.setState({ lineCut: { stampId, id, pts: [], side: 'forward' } });
}
export function cancelLineCut(): void {
  useWorkspace.setState({ lineCut: null });
}

/** The cut in progress on this stamp, while its line still exists and is selected. */
export function activeLineCut(stamp: StampNode | null, cut: LineCut | null, pieceSel: Parameters<typeof livePieces>[1]): LineCut | null {
  if (!stamp || !cut || cut.stampId !== stamp.id) return null;
  const line = stamp.artwork.design?.entities.find((e) => e.id === cut.id);
  return line?.kind === 'stroke' && livePieces(stamp, pieceSel).includes(cut.id) ? cut : null;
}

/** The part that would be removed, once both points are known. */
export function cutSpan(d: CookieDesign, cut: LineCut): XY[] | null {
  const [a, b] = cut.pts;
  return complete(a) && complete(b) ? lineSpan(d, cut.id, a, b, cut.side) : null;
}

/**
 * Put a point of the cut: the next free one, or `row` when typed. A complete point snaps to the
 * nearest point on the line; with `maxMm` a click farther than that from the line is ignored
 * (returns false). Clicking after both points are set starts over from this point. A lone
 * coordinate stays a draft until the other axis is entered.
 */
export function putCutPoint(d: CookieDesign, cut: LineCut, at: Partial<XY>, row?: number, maxMm?: number): boolean {
  const pts = row === undefined && cutSpan(d, cut) ? [] : [...cut.pts];
  const index = row ?? (complete(pts[0]) ? 1 : 0);
  if (complete(at)) {
    const near = nearestLine(d, at, [cut.id]);
    if (!near || (maxMm !== undefined && near.distance > maxMm)) return false;
    pts[index] = near.point;
  } else {
    pts[index] = at;
  }
  useWorkspace.setState({ lineCut: { ...cut, pts } });
  return true;
}

/** On a closed line: remove the other of the two parts between the points. */
export function flipCutSide(cut: LineCut): void {
  useWorkspace.setState({ lineCut: { ...cut, side: cut.side === 'forward' ? 'backward' : 'forward' } });
}

/** Delete the chosen part in one undo step; the remaining line pieces become the selection. */
export function applyLineCut(stamp: StampNode, cut: LineCut): boolean {
  const [a, b] = cut.pts;
  if (!complete(a) || !complete(b)) return false;
  let rest: string[] = [];
  const r = editDesign(stamp, 'Delete part of a line', (x) => { rest = cutLine(x, cut.id, a, b, cut.side); });
  if (!r.ok) {
    toast(r.message, 'warning');
    return false;
  }
  cancelLineCut();
  // The stamp node was replaced by the edit: select on the current one.
  const now = docStore.project.nodes[stamp.id];
  if (now?.kind === 'stamp') selectPieces(now, rest);
  return true;
}

/** The cut in progress, with its stamp and design, while it is still valid. */
export function currentLineCut(): { stamp: StampNode; design: CookieDesign; cut: LineCut } | null {
  const { lineCut, pieceSel } = useWorkspace.getState();
  if (!lineCut) return null;
  const stamp = docStore.project.nodes[lineCut.stampId];
  if (stamp?.kind !== 'stamp' || !stamp.artwork.design) return null;
  const cut = activeLineCut(stamp, lineCut, pieceSel);
  return cut ? { stamp, design: stamp.artwork.design, cut } : null;
}

/**
 * Keys while cutting, from anywhere but the 2D view (which handles its own): Escape stops, Enter
 * or Delete removes the highlighted part, O picks the other part of a loop. Delete never removes
 * the stamp or the whole line while a cut is in progress. True when the key was used.
 */
export function lineCutKey(e: { key: string; ctrlKey: boolean; metaKey: boolean }): boolean {
  const c = currentLineCut();
  if (!c || e.ctrlKey || e.metaKey) return false;
  const k = e.key.toLowerCase();
  const line = c.design.entities.find((x) => x.id === c.cut.id);
  if (k === 'escape') cancelLineCut();
  else if (k === 'enter' || k === 'delete' || k === 'backspace') {
    if (cutSpan(c.design, c.cut) && !c.stamp.locked) applyLineCut(c.stamp, c.cut);
  } else if (k === 'o' && line?.kind === 'stroke' && line.path.closed) flipCutSide(c.cut);
  else return false;
  return true;
}

/**
 * A click in the 3D view while cutting: a point on the stamp's artwork face picks a point on the
 * line (snapped onto it, within `reachMm` of its edge). True when the click belonged to the cut,
 * so it does not change the selection.
 */
export function lineCutPick(hit: { stamp: StampNode; at: XY } | null, reachMm = 1.5): boolean {
  const c = currentLineCut();
  if (!c) return false;
  if (!hit || hit.stamp.id !== c.stamp.id) {
    toast(`Click the line on ${c.stamp.name}, or press Esc to stop cutting.`, 'info');
    return true;
  }
  if (c.stamp.locked) return true;
  const line = c.design.entities.find((x) => x.id === c.cut.id);
  const reach = (line?.kind === 'stroke' ? line.widthMm / 2 : 0) + reachMm;
  if (!putCutPoint(c.design, c.cut, hit.at, undefined, reach)) toast('Click on the line to pick a point.', 'info');
  return true;
}

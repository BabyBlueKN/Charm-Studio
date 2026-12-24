/**
 * Changing the drawing of a cookie that is made (W-63). The cookie remembers its drawing
 * (`artwork.drawing`), and a mark of the outlines that came from it, so it is known whether the
 * picture was changed since. The new outlines are made the way the page with the size makes them,
 * for the size the cookie has now, and go into the same stamp: everything else about it stays.
 */
import { commands, cutPieceOfSet, isEffectivelyLocked, outlinesMark, profileBounds, setPartsOf, type NodeId, type StampNode } from '@charm-studio/document';
import type { SketchData } from '@charm-studio/sketch';
import type { OutlineNote } from '@charm-studio/kernel/browser';
import { docStore, kernel, staysHere, toast, useApp } from '../state/app';
import { drawnSlot } from '../state/drawings';
import { reachSize } from '../state/setScale';
import { measure, sizeNow } from '../state/setSizes';
import { lengths } from '../state/units';
import { mountOf } from '../ui/artworkImport';
import { plainError } from '../ui/plainIssues';
import { partsValue } from '../ui/setPartsChange';
import { cookieOutline, outlineNotes } from './cookieOutline';
import { sameData } from './drawingHistory';

/** Why the drawing of this cookie cannot be changed now; null when it can. */
export function drawingProblem(stampId: NodeId): string | null {
  const p = docStore.project, n = p.nodes[stampId];
  if (n?.kind !== 'stamp') return 'The cookie is no longer in this design.';
  if (isEffectivelyLocked(p, stampId)) return `${n.name} is locked. Unlock it to change it.`;
  if (cutPieceOfSet(p, stampId)) return 'A part of this cookie has been cut in two. Put the pieces back together first.';
  return n.artwork.design?.entities.some((e) => e.locked) ? 'A piece of the picture is locked. Unlock it to change the drawing.' : null;
}

/** Open the drawing page with it. When the cookie was changed since, the page asks first. */
export function changeCookieDrawing(stampId: NodeId): void {
  const why = drawingProblem(stampId);
  if (why) return toast(why, 'error');
  useApp.setState({ sketchDialog: { kind: 'sketch', id: null, slot: drawnSlot(stampId) } });
}

/** The picture is no longer as it came from the drawing: moved, resized, thicker, taken apart, or with pieces of different depth. */
export function changedSinceDrawn({ artwork: a }: StampNode): boolean {
  return !!a.drawing && (new Set(a.detailHeights).size > 1 || outlinesMark(a) !== a.drawing.made);
}

/** The longest side the drawing gives the stamp. One with a shape of its own keeps that, and the drawing its length on it. */
const reached = async (n: StampNode, artwork: StampNode['artwork']) => {
  const size = await measure(n, artwork, {});
  if (n.settings.backing.shape === 'auto') return size;
  const b = profileBounds(artwork.silhouette, 1);
  return { ...size, stamp: Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) };
};

/** `problem` is null when the answer was no longer wanted. */
export type Redrawn = { ok: true; notes: string[] } | { ok: false; problem: string | null };

/**
 * Make the cookie from this drawing, in one undo step. A drawing nothing was changed in, on a cookie
 * that is still as it was drawn, is no step at all. A cookie that cannot be made changes nothing, and neither does one that is no
 * longer wanted (`live`) when it is ready.
 */
export async function redrawCookie(stampId: NodeId, sketch: SketchData, live: () => boolean): Promise<Redrawn> {
  const no = (problem: string | null): Redrawn => ({ ok: false, problem });
  const why = drawingProblem(stampId), n = docStore.project.nodes[stampId];
  if (why || n?.kind !== 'stamp') return no(why ?? 'The cookie is no longer in this design.');
  if (sameData(sketch, n.artwork.drawing?.sketch) && !changedSinceDrawn(n)) return { ok: true, notes: [] };
  const o = cookieOutline(sketch);
  if ('problem' in o) return no(o.problem);
  const here = staysHere('Change the drawing');
  const { cutterIds } = setPartsOf(docStore.project, stampId), cutter = docStore.project.nodes[cutterIds[0] ?? ''];
  const profile = cutter?.kind === 'cutter' ? { heightMm: cutter.settings.heightMm, cuttingEdgeMm: cutter.settings.cuttingEdgeMm } : undefined;
  const parts = partsValue(docStore.project, n);
  let made: { artwork: StampNode['artwork']; notes: OutlineNote[] } | null;
  try {
    const target = (await (n.settings.backing.shape === 'auto' ? sizeNow(n) : reached(n, n.artwork))).stamp;
    made = await reachSize(target, async (mm) => {
      if (!live()) return null;
      const t = await kernel.outlineTrial(o.outline, mm, mountOf(parts.hole, parts.lock), profile, parts.sizeMm, o.inside);
      if (!t.artwork.detail.length) return { artwork: n.artwork, notes: t.notes, size: { stamp: target } };
      const artwork = { detail: t.artwork.detail, silhouette: t.artwork.silhouette, source: n.artwork.source, text: null };
      return { artwork, notes: t.notes, size: await reached(n, artwork) };
    });
  } catch (e) {
    return no(plainError(e instanceof Error ? e.message : String(e)));
  }
  if (!made || !live() || !here()) return no(null);
  const notes = outlineNotes(made.notes, o.beside, lengths().len, n.visible), stop = notes.find((x) => x.tone === 'stop');
  if (stop) return no(stop.text);
  if (docStore.project.nodes[stampId] !== n) return no('The cookie changed while this ran. Try again.');
  // One depth for the whole picture is a setting, wherever it was typed.
  const [deep] = n.artwork.detailHeights ?? [], one = deep !== undefined && new Set(n.artwork.detailHeights).size === 1 && deep !== n.settings.detailMm;
  const { detail, silhouette, source } = made.artwork;
  try {
    commands.replaceStampArtwork(docStore, stampId, { detail, silhouette, source, ...(one ? { detailHeights: detail.map(() => deep) } : {}), drawing: { sketch, made: outlinesMark(made.artwork) } }, 'Change the drawing');
  } catch (e) {
    return no(e instanceof Error ? e.message : String(e));
  }
  return { ok: true, notes: notes.map((x) => x.text) };
}

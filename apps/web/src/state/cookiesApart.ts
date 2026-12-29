/**
 * "Make separate cookies": a picture that shows more than one cookie becomes one set each. The first
 * cookie keeps the parts that are there; the others get copies of them, with every setting as it was.
 */
import { cookieShapes, designArtwork, nearestCookie, type Region } from '@charm-studio/contours';
import { commands, cutPieceOfSet, isEffectivelyLocked, setPartsOf, uniqueName, type CookieDesign, type NodeId, type Project, type StampNode } from '@charm-studio/document';
import { fitWhenReady, setSelection } from './actions';
import { docStore, toast, useApp } from './app';
import { designOf } from './artwork';
import { asRegions, deletePieces, designBounds, moveDesign } from './design';
import { didNotWork } from './wording';

/** Free room kept between the rows of parts (mm). */
const ROW_GAP_MM = 10;
const LABEL = 'Make separate cookies';

/** One undo step takes them apart; words stay words, and nothing locked is touched. */
export const canMakeSeparate = (p: Project, n: StampNode): boolean => n.settings.backing.shape === 'auto' && (!n.artwork.text || !!n.artwork.design)
  && !n.artwork.design?.entities.some((e) => e.locked) && cookieShapes(n.artwork.silhouette).length > 1
  && [n.id, ...Object.values(setPartsOf(p, n.id)).flat()].every((id) => !isEffectivelyLocked(p, id) && !cutPieceOfSet(p, id));

/** The design of each cookie, moved to the middle. Small shapes go with the cookie they are nearest to. */
export function separateDesigns(n: StampNode): CookieDesign[] {
  const cookies = cookieShapes(n.artwork.silhouette), whole = designOf(n);
  const outline = whole.outline ?? [], filled = outline.map((c): Region[] => [{ outer: c.segments.map((s) => [s.start[0], s.start[1]]), holes: [] }]);
  const ofPiece = nearestCookie(cookies, whole.entities.map(asRegions)), ofOutline = nearestCookie(cookies, filled);
  return cookies.map((_, i) => {
    const d = structuredClone(whole);
    // The size was asked for the whole picture; what Ungroup remembers names pieces of all of them.
    delete d.sizing;
    delete d.ungrouped;
    deletePieces(d, whole.entities.filter((_, k) => ofPiece[k] !== i).map((e) => e.id));
    const own = outline.filter((_, k) => ofOutline[k] === i);
    if (own.length) d.outline = structuredClone(own); else delete d.outline;
    const b = designBounds(d);
    if (b) moveDesign(d, -(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2);
    return d;
  });
}

/** How far below each other the sets go: under all that is there, as far as it is built. */
function rowStep(ids: readonly NodeId[], n: StampNode): number {
  const { results } = useApp.getState(), low = (id: NodeId, axis: 'min' | 'max') => results.get(id)?.bounds?.[axis][1];
  const bottoms = [...results.keys()].flatMap((id) => low(id, 'min') ?? []), tops = ids.flatMap((id) => low(id, 'max') ?? []);
  if (bottoms.length && tops.length) return Math.max(...tops) - Math.min(...bottoms) + ROW_GAP_MM;
  const b = designBounds(designOf(n));
  return (b ? b.max[1] - b.min[1] : 0) + 3 * ROW_GAP_MM;
}

export function makeSeparateCookies(stampId: NodeId): void {
  const p = docStore.project, n = p.nodes[stampId];
  if (n?.kind !== 'stamp' || !canMakeSeparate(p, n)) return;
  try {
    // All are made before anything changes.
    const made = separateDesigns(n).map((design) => ({ design, generated: designArtwork(design) }));
    const bad = made.flatMap((m) => m.generated.issues.filter((i) => i.severity === 'error'));
    if (bad.length) throw new Error(bad[0]!.message);
    const { cutterIds, handleIds } = setPartsOf(p, stampId), parts = [stampId, ...cutterIds, ...handleIds], step = rowStep(parts, n);
    docStore.oneStep(() => made.forEach(({ design, generated: { detail, silhouette, detailHeights } }, i) => {
      let id = stampId;
      if (i) {
        const copies = commands.duplicate(docStore, parts, [0, -step * i, 0]);
        docStore.transact(LABEL, (d) => copies.forEach((c, k) => { d.nodes[c]!.name = uniqueName(docStore.project, `${p.nodes[parts[k]!]!.name.slice(0, 190)} ${i + 1}`); }));
        id = copies[0]!;
      }
      const issues = commands.setStampDesign(docStore, id, design, { label: LABEL, generated: { detail, silhouette, detailHeights } });
      if (issues.length) throw new Error(issues[0]!.message);
      docStore.transact(LABEL, (d) => {
        const s = d.nodes[id];
        if (s?.kind !== 'stamp') return;
        // The drawing shows all of them, and a place chosen by hand was on the shared plate.
        delete s.artwork.drawing;
        s.settings.recess.manual = null;
      });
    }));
    setSelection([stampId]);
    void fitWhenReady();
  } catch (e) {
    toast(didNotWork('Making separate cookies', e), 'error');
  }
}

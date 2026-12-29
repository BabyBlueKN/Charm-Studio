/**
 * A part cannot be made: a small change with which it can. Each is tried on a copy of the cookie, the
 * smallest first, and only one that works is offered. The same for a cookie whose open space is not cut out:
 * only a larger one can give its neck room for a wall. Nothing of the standard changes, only the picture.
 */
import { designArtwork, offset, union, type Region } from '@charm-studio/contours';
import { closedSpaceAdvice, wayOutTrials } from '@charm-studio/defaults';
import { commands, designFromOutlines, DocumentStore, isEffectivelyLocked, setPartsOf, type CookieDesign, type NodeId, type StampNode } from '@charm-studio/document';
import { fonts } from '../text/fonts';
import { docStore, kernel, toast } from './app';
import { designOf } from './artwork';
import { designChecks } from './artworkSources';
import { designBounds, resizeDesign } from './design';
import { scaleSettings, scaleText } from './setScale';
import { didNotWork } from './wording';
import type { WayOutGoal } from '../ui/partNotices';

export type WayOutKind = 'thicker' | 'smoother' | 'larger';
export interface WayOut { kind: WayOutKind; label: string; apply: () => void }
type Change = (store: DocumentStore) => void;

/** What each button says. */
export const wayOutLabel = (kind: WayOutKind, by: number): string => (kind === 'thicker' ? 'Make the thin lines thicker' : kind === 'smoother' ? 'Smooth the edge of the cookie' : `Make the cookie ${Math.round((by - 1) * 100)}% larger`);

/** The outline without corners and notches tighter than `r`. */
function smoothed(rs: Region[], r: number): Region[] {
  return offset(offset(offset(union(rs, []), r), -2 * r), r);
}

const put = (id: NodeId, design: CookieDesign, label: string): Change => {
  const { detail, silhouette, detailHeights, issues } = designArtwork(design), bad = issues.find((i) => i.severity === 'error');
  if (bad) throw new Error(bad.message);
  return (store) => {
    const wrong = commands.setStampDesign(store, id, design, { label, generated: { detail, silhouette, detailHeights } });
    if (wrong.length) throw new Error(wrong[0]!.message);
  };
};

/** The changes worth trying on this stamp, one after the other. */
async function* changes(n: StampNode, goal: WayOutGoal): AsyncGenerator<{ kind: WayOutKind; label: string; change: Change }> {
  const words = n.artwork.text && !n.artwork.design ? n.artwork.text : null;
  if (!words && goal === 'made') {
    const design = designOf(n);
    delete design.sizing;
    if ((await designChecks().thinPieces(design)).length) {
      const label = wayOutLabel('thicker', 0), r = await designChecks().fixThin(design, null, 'thicken');
      if (r.changed.length) yield { kind: 'thicker', label, change: put(n.id, r.design, label) };
    }
    if (n.settings.backing.shape === 'auto') for (const r of wayOutTrials.smoothMm) {
      const shape = smoothed(n.artwork.silhouette, r), label = wayOutLabel('smoother', 0);
      if (shape.length) yield { kind: 'smoother', label, change: put(n.id, { ...design, outline: designFromOutlines([], { heightMm: 1, draftDeg: 0, crownMm: 0, silhouette: shape }).outline! }, label) };
    }
  }
  for (const by of wayOutTrials.largerBy) {
    const label = wayOutLabel('larger', by), settings = scaleSettings(n.settings, by);
    let art: Change;
    if (words) {
      const text = scaleText(words, by), { regions, notes } = await fonts().outlines(text.fontId, text);
      art = (store) => commands.setText(store, n.id, { text, regions, notes: notes.map(({ severity, code, message }) => ({ severity, code, message })) });
    } else {
      const design = designOf(n), b = designBounds(design)!;
      delete design.sizing;
      resizeDesign(design, by * Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]));
      art = put(n.id, design, label);
    }
    yield { kind: 'larger', label, change: (store) => { art(store); if (Object.keys(settings).length) commands.setStampSettings(store, n.id, settings); } };
  }
}

/** The first small change with which the stamp and its cutter can be made, and for `opens` the open space is cut out too; null when none of them helps. */
export async function findWayOut(stampId: NodeId, live: () => boolean, goal: WayOutGoal = 'made'): Promise<WayOut | null> {
  const p = docStore.project, n = p.nodes[stampId];
  if (n?.kind !== 'stamp') return null;
  const ids = [stampId, ...setPartsOf(p, stampId).cutterIds];
  if (ids.some((id) => isEffectivelyLocked(p, id)) || n.artwork.design?.entities.some((e) => e.locked)) return null;
  const works = async (store: DocumentStore) => {
    const nodes = store.project.nodes;
    // The flat outline is quick, and answers first whether the space opens.
    if (goal === 'opens') for (const id of ids) {
      const c = nodes[id]!;
      if (c.kind === 'cutter' && ((await kernel.cookiePreview(nodes[stampId] as StampNode, c.settings)).behindMm2 ?? 0) >= closedSpaceAdvice.sayMm2) return false;
    }
    return kernel.canMake(Object.fromEntries(ids.map((id) => [id, nodes[id]!])));
  };
  // When the engine makes it now, the reason lies elsewhere and no change of the picture can be judged.
  if (await works(new DocumentStore(p))) return null;
  for await (const { kind, label, change } of changes(n, goal)) {
    if (!live()) return null;
    const trial = new DocumentStore(p);
    try { change(trial); } catch { continue; }
    if (!await works(trial)) continue;
    if (!live()) return null;
    return { kind, label, apply: () => {
      try {
        if (docStore.project.nodes[stampId] !== n) throw new Error('The cookie changed while this ran. Try again.');
        docStore.oneStep(() => change(docStore));
      } catch (e) { toast(didNotWork(label, e), 'error'); }
    } };
  }
  return null;
}

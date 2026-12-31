/**
 * Words on a stamp that would read backwards on the cookie. A stamp is flipped once ("Flip picture",
 * on in every new one); switched off, or on a stamp that is mirrored itself, the words come out the
 * wrong way round. It is only said, with a button that puts it right: nothing is flipped by itself.
 */
import { isMirrored, type NodeId, type Project, type StampNode } from '@charm-studio/document';

export const WORDS_BACKWARDS = 'The words on this stamp would read backwards on the cookie. Flip the picture to put them right.';

type Nodes = Pick<Project, 'nodes'>;

/** Words that were written here. Letters inside a picture are lines like all others, so nothing is said of them. */
export function wordCheck(p: Nodes, n: StampNode) {
  const reversed = n.settings.mirror === isMirrored(p.nodes, n.id);
  const { design, text } = n.artwork;
  const words = design?.entities.filter(e => !e.excluded && e.source?.origin === 'text') ?? [];
  const wrong = words.filter(e => reversed !== !!e.source?.mirrored);
  const mixed = wrong.length > 0 && wrong.length < words.length;
  const names = mixed ? wrong.map(e => e.name || 'piece ' + (design!.entities.indexOf(e) + 1)) : [];
  return { backwards: design ? wrong.length > 0 : !!text && reversed, mixed,
    message: mixed ? 'These letters read backwards on the cookie. Mirror them in the picture editor. ' + names.join(', ') : WORDS_BACKWARDS };
}

export const wordsBackwards = (p: Nodes, n: StampNode): boolean => wordCheck(p, n).backwards;

/** A whole-picture flip is safe only on stamps where all words face the same way. */
export function wordWarnings(p: Nodes, ids: readonly NodeId[]) {
  const mixed: string[] = [], flippable: NodeId[] = [];
  for (const id of ids) {
    const n = p.nodes[id];
    if (n?.kind !== 'stamp') continue;
    const check = wordCheck(p, n);
    if (check.mixed) mixed.push(n.name + '. ' + check.message);
    else if (check.backwards) flippable.push(id);
  }
  return { mixed, flippable };
}

/** The stamps with such words among the parts that are shown. `of`: only these, and what is in them. */
export function stampsBackwards(p: Nodes, of?: readonly NodeId[]): NodeId[] {
  return Object.values(p.nodes).flatMap((n) => {
    if (n.kind !== 'stamp' || !wordsBackwards(p, n)) return [];
    let inside = !of;
    for (let q: Project['nodes'][NodeId] | undefined = n; q; q = q.parentId ? p.nodes[q.parentId] : undefined) {
      if (!q.visible) return [];
      if (of?.includes(q.id)) inside = true;
    }
    return inside ? [n.id] : [];
  });
}

/** The same of stamps that are named, for a page about the whole design. */
export const backwardsNote = (p: Nodes, ids: readonly NodeId[]): string => `The words on ${ids.length === 1 ? `"${p.nodes[ids[0]!]!.name}"` : `${ids.length} stamps`} would read backwards on the cookie.`;

export const CUTTER_MISMATCH = 'The stamp and cutter face opposite ways. Mirror the cutter to make them fit.';

/** Picture edits change both outlines together. Only part and group mirrors can separate them. */
export function mismatchedCutters(p: Nodes, stampId?: NodeId) {
  return Object.values(p.nodes).flatMap(n => n.kind === 'cutter' && n.stampId && (!stampId || n.stampId === stampId)
    && p.nodes[n.stampId]?.kind === 'stamp' && isMirrored(p.nodes, n.id) !== isMirrored(p.nodes, n.stampId) ? [n] : []);
}

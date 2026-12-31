/**
 * Words on a stamp that would read backwards on the cookie. A stamp is flipped once ("Flip picture",
 * on in every new one); switched off, or on a stamp that is mirrored itself, the words come out the
 * wrong way round. It is only said, with a button that puts it right: nothing is flipped by itself.
 */
import { isMirrored, type NodeId, type Project, type StampNode } from '@charm-studio/document';

export const WORDS_BACKWARDS = 'The words on this stamp would read backwards on the cookie. Flip the picture to put them right.';

type Nodes = Pick<Project, 'nodes'>;

/** Words that were written here. Letters inside a picture are lines like all others, so nothing is said of them. */
const hasWords = ({ artwork: { design, text } }: StampNode): boolean => (design ? design.entities.some((e) => !e.excluded && e.source?.origin === 'text') : !!text);

export const wordsBackwards = (p: Nodes, n: StampNode): boolean => hasWords(n) && n.settings.mirror === isMirrored(p.nodes, n.id);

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

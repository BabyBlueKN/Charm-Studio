import { create } from 'zustand';
import { rootOf, type Project, type CutterNode } from '@charm-studio/document';
import { docStore, kernel } from './app';

type Proof = Awaited<ReturnType<typeof kernel.contactProof>>;
type Review = { proofs: Proof[]; parts: string[]; error?: string; loading: boolean; finish: (approved: boolean) => void };
export const useReview = create<{ pending: Review | null }>(() => ({ pending: null }));

/** One approval per export request. Edits, undo, loads and replacement requests invalidate it. */
export async function reviewExport(p: Project, selection?: string[]): Promise<Proof[] | null> {
  if (docStore.project !== p || useReview.getState().pending) return null;
  const roots = new Set(selection ?? p.rootIds.filter(id => p.nodes[id]!.visible && p.nodes[id]!.role === 'solid'));
  const parts = Object.values(p.nodes).filter(n =>
    (n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle') && (roots.has(n.id) || roots.has(rootOf(p,n.id))));
  if (!parts.length) return [];
  const revision = docStore.revision;
  const cutters = parts.filter((n): n is CutterNode => n.kind === 'cutter');
  const ids = new Set(parts.filter(n => n.kind === 'stamp').map(n => n.id));
  for (const c of cutters) if (c.stampId) ids.add(c.stampId);
  return new Promise(resolve => {
    const finish = (approved: boolean) => {
      const pending = useReview.getState().pending;
      if (pending?.finish !== finish) return;
      unsubscribe();
      useReview.setState({ pending: null });
      resolve(approved && revision === docStore.revision && !pending.error && !pending.loading &&
        pending.proofs.every(proof => proof.registered) ? pending.proofs : null);
    };
    const unsubscribe = docStore.subscribe(() => finish(false));
    const update = (patch: Partial<Review>) => {
      const pending = useReview.getState().pending;
      if (pending?.finish === finish) useReview.setState({ pending: { ...pending, ...patch } });
    };
    useReview.setState({ pending: { finish, loading: true, proofs: [], parts: parts.map(n => n.name) } });
    void (async () => {
      const proofs: Proof[] = [];
      for (const id of ids) {
        const stamp = p.nodes[id];
        if (stamp?.kind !== 'stamp') throw new Error('Missing source stamp.');
        proofs.push(await kernel.contactProof(stamp, cutters.filter(c => c.stampId === id)));
        if (revision !== docStore.revision || useReview.getState().pending?.finish !== finish) return;
      }
      update({ proofs, loading: false });
    })().catch((e: unknown) => update({ error: String(e), loading: false }));
  });
}

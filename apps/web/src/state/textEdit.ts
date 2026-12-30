/**
 * Changing the words of a text stamp or of 3D letters from the properties panel. The outlines come
 * from the text worker, so a change waits its turn: while one is being made only the newest one
 * after it is kept, and what was typed is still applied when another part is chosen meanwhile.
 */
import { create } from 'zustand';
import type { Issue } from '@charm-studio/contours';
import { commands, type NodeId, type SceneNode, type TextSpec } from '@charm-studio/document';
import { fonts } from '../text/fonts';
import { docStore, staysHere } from './app';
import { useWorkspace } from './workspace';

/** The words behind a part, or null when it is not made of words. */
export const wordsOf = (n: SceneNode | undefined): TextSpec | null => (n?.kind === 'text' ? n.text : n?.kind === 'stamp' ? n.artwork.text ?? null : null);

interface TextEditState { busy: Record<NodeId, boolean>; error: Record<NodeId, string>; /** What the last change found, for the words it made. */ notes: Record<NodeId, { of: TextSpec; list: Issue[] }> }
export const useTextEdit = create<TextEditState>(() => ({ busy: {}, error: {}, notes: {} }));

const waiting = new Map<NodeId, { next: TextSpec; undoKey?: string }>();
const tell = (id: NodeId, patch: { busy?: boolean; error?: string; notes?: { of: TextSpec; list: Issue[] } }) => useTextEdit.setState((s) => ({
  busy: patch.busy === undefined ? s.busy : { ...s.busy, [id]: patch.busy },
  error: patch.error === undefined ? s.error : { ...s.error, [id]: patch.error },
  notes: patch.notes === undefined ? s.notes : { ...s.notes, [id]: patch.notes },
}));

/** Words that were typed, or a picture that was added, are still being drawn: they are not in the design yet. */
const underWay = (busy: Record<NodeId, boolean>, adding: number): boolean => adding > 0 || Object.values(busy).some(Boolean);
export const wordsUnderWay = (): boolean => underWay(useTextEdit.getState().busy, useWorkspace.getState().artBusy);
export function useWordsUnderWay(): boolean {
  const adding = useWorkspace((s) => s.artBusy);
  return useTextEdit((s) => underWay(s.busy, adding));
}
/** Once they are in the design. A file is never made before that: it would hold the words from before. */
export const wordsSettled = (): Promise<void> => new Promise((done) => {
  if (!wordsUnderWay()) return done();
  const look = (): void => {
    if (wordsUnderWay()) return;
    stop.forEach((f) => f());
    done();
  };
  const stop = [useTextEdit.subscribe(look), useWorkspace.subscribe(look)];
});

export const clearTextError = (id: NodeId): void => tell(id, { error: '' });

/** Changes with the same `undoKey`, one after the other, are one undo step (typing a word). */
export async function editText(id: NodeId, patch: Partial<TextSpec>, undoKey?: string): Promise<void> {
  const base = waiting.get(id)?.next ?? wordsOf(docStore.project.nodes[id]);
  if (!base) return;
  if ((Object.keys(patch) as (keyof TextSpec)[]).every((k) => patch[k] === base[k])) return tell(id, { error: '' });
  const running = waiting.has(id);
  waiting.set(id, { next: { ...base, ...patch }, ...(undoKey ? { undoKey } : {}) });
  if (running) return;
  tell(id, { busy: true, error: '' });
  const here = staysHere('Change the words');
  try {
    for (;;) {
      const want = waiting.get(id)!;
      const before = wordsOf(docStore.project.nodes[id]);
      const made = await fonts().outlines(want.next.fontId, want.next);
      if (!here()) return;
      if (waiting.get(id) !== want) continue;
      // Undone, deleted or changed elsewhere meanwhile: that wins.
      if (wordsOf(docStore.project.nodes[id]) !== before) return;
      const stop = made.notes.find((n) => n.severity === 'error');
      if (stop || !made.regions.length) return tell(id, { error: made.regions.length ? stop!.message : 'There are no letters to make yet. Type a name or a word.' });
      commands.setText(docStore, id, { text: want.next, regions: made.regions, notes: made.notes.map(({ severity, code, message }) => ({ severity, code, message })) }, want.undoKey);
      const now = wordsOf(docStore.project.nodes[id]);
      if (now) tell(id, { notes: { of: now, list: made.notes } });
      return;
    }
  } catch (e) {
    tell(id, { error: e instanceof Error ? e.message : String(e) });
  } finally {
    waiting.delete(id);
    tell(id, { busy: false });
  }
}

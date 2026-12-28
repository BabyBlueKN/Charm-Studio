/** The place just rebuilt, while it is asked whether it stays. Until then it is only shown: what is saved with the design is the model before it. */
import { create } from 'zustand';
import { toast } from '../state/app';
import { beforeGoing, keepStaged, rebuildModel, undoModel, useModel, type ModelPart, type ModelState } from './model';
import { useSide } from './side';

/** The model before it and after it. `was`: the one before is shown. */
interface Review { before: ModelPart; now: ModelState['now']; was: boolean }
export const useRebuilt = create<{ review: Review | null }>(() => ({ review: null }));
const { getState: get, setState: set } = useRebuilt;
useModel.subscribe((s) => { const r = get().review; if (r && s.now !== r.now) set({ review: null }); });

export async function goRebuild(): Promise<void> {
  const before = useModel.getState().now.parts[0]!;
  if (await rebuildModel()) set({ review: { before, now: useModel.getState().now, was: false } });
}
export const showRebuilt = (was: boolean): void => { const r = get().review; if (r) set({ review: { ...r, was } }); };
export function keepRebuilt(): void { set({ review: null }); keepStaged(); }
// Another step of the work, or another tab, without an answer: it goes, as nothing may be saved that was not kept.
function unanswered(): void {
  if (!useModel.getState().staged || useModel.getState().busy) return;
  undoModel();
  toast('The rebuilt place was not kept, so the model is as it was before.', 'info');
}
useSide.subscribe((s) => { if (s.step !== 'ready') unanswered(); });
beforeGoing.push(() => { unanswered(); return Promise.resolve(true); });

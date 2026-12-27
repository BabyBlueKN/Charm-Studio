/** Protected places, on the page: whether there are any, and letting go of them. They are kept in the worker (`keptDesk.ts`). */
import { create } from 'zustand';
import { askModel, setSpared, useModel } from './model';

/** `turn` grows each time something may have changed, so that the view looks again. */
export const useKept = create<{ some: boolean; turn: number }>(() => ({ some: false, turn: 0 }));
let asked = 0, /** Something was protected since the page was opened: it can be there again after Undo or Redo. */ held = false;
/** Looks what of the model as it is now is protected. */
export async function lookKept(): Promise<void> {
  const mine = ++asked, { phase, now } = useModel.getState(), key = phase === 'open' && now.parts.length === 1 ? now.parts[0]!.key : null;
  const kept = key ? await askModel((a) => a.keptOn(key)).catch(() => null) : null;
  if (mine !== asked) return;
  held ||= !!kept;
  useKept.setState((s) => ({ some: !!kept, turn: s.turn + 1 }));
  // In parts it has none to show, but Undo brings the whole model back: what was saved for that one stays.
  if (key) setSpared(kept && { faces: kept.faces, ...(kept.fineMm && { fineMm: kept.fineMm }) });
}
export async function letGo(): Promise<void> {
  await askModel((a) => a.keptClear()).catch(() => undefined);
  await lookKept();
}
// Another step, or one taken back: only a model with something protected has to be looked at again.
useModel.subscribe((s, was) => { if (s.now !== was.now ? held || s.spared : s.spared && s.spared !== was.spared && !useKept.getState().some) void lookKept(); });

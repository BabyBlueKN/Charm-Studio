/**
 * The steps that Redo still has in the 3D model, and the sizes it had before its first cut (W-82). A model that makes way for another state of its
 * design is opened again from its steps when the person comes back to it: with these, Undo and Redo have there what they had before.
 */
import { recipeOf, sizesOf, sizeNow, stepModel, stepOver, stepsNow, useModel, type Sized } from '../split/model';
import type { Recipe } from '../split/recipe';

/** The count of the steps on both sides, when a step was made (`oneUndo.ts`), of when the steps are that are being opened again, and whether Redo may still do one: a later change ends it. */
export const stepTime: { now: () => number; at: (step: object) => number; of: number | null; lives: (step: object) => boolean } = { now: () => 0, at: () => 0, of: null, lives: () => true };
/** All steps of a model: `steps` make it as it is, `sizes` are those before them. */
export interface Line { steps: Recipe; sizes: Sized[] }
export const sizesNow = (): Sized[] => sizesOf(useModel.getState().past, stepTime.at);
const stands = (steps: Recipe, { tallMm, turns, pose }: Pick<Sized, 'tallMm' | 'turns' | 'pose'>): Recipe => { const { pose: _, ...rest } = steps; return { ...rest, tallMm, turns, ...(pose && { pose }) }; };

/** All steps with those that were taken back, null when there are none. The model is as it was after it. */
export function stepsAhead(): Line | null {
  const s = useModel.getState();
  if (s.phase !== 'open' || s.busy || s.staged || s.rest.length) return null;
  let many = 0;
  for (;;) {
    const { future } = useModel.getState(), next = future.at(-1);
    if (!next || next.sized || next.shelf || next.gone !== undefined || !stepTime.lives(next)) break;
    stepModel('future');
    if (useModel.getState().future.length >= future.length) break;
    many++;
  }
  const { steps: here, waiting } = stepsNow(), sizes = sizesNow(), { future } = useModel.getState();
  let steps = here, stood: Sized | null = sizeNow();
  // Another size takes a moment to make, so those that wait are only read. A split made at another size is a model of its own.
  for (const q of future.slice().reverse()) {
    if (!stepTime.lives(q)) break;
    const to = q.sized ?? (q.shelf?.stand ? q.shelf.state : null);
    if (to) sizes.push({ ...stood, at: stepTime.at(q), ...((q.sized ?? q.shelf)!.brought && { brought: true }) });
    if (q.sized) { steps = stands(steps, q.sized); stood = q.sized; }
    else if (q.shelf?.stand) {
      const { state, session } = q.shelf, end = state.future.find((f) => !f.shelf && !f.split && !f.sized && f.gone === undefined && stepTime.lives(f));
      const all = recipeOf(state, session);
      steps = end ? { ...all, cuts: end.cuts } : all;
      break;
    } else if (q.paint) steps = { ...steps, paint: q.paint };
    else break;
  }
  for (let i = 0; i < many; i++) stepModel('past');
  return (many || steps !== here) && !waiting ? { steps, sizes } : null;
}

/** After the model was opened with all of them: back to `here`, so that each is one Redo again. When only the end of it can be made, that is what stays. */
export async function backTo(here: (steps: Recipe) => boolean, cuts: number, sizes: number): Promise<void> {
  const s = useModel.getState;
  while (s().now.cuts.length > cuts && s().past.length) stepModel('past');
  while (!s().now.cuts.length && sizesNow().length > sizes) { const n = s().past.length; await stepOver('past'); if (s().past.length >= n) break; }
  if (!here(stepsNow().steps)) while (s().future.length) { const n = s().future.length; await stepOver('future'); if (s().future.length >= n) break; }
}

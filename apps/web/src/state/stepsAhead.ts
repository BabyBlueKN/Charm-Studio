/**
 * The steps that Redo still has in the 3D model (W-82). A model that makes way for another state of its design is opened again from its steps
 * when the person comes back to it: with these, what was taken back before is there for Redo again.
 */
import { stepModel, stepsNow, useModel } from '../split/model';
import type { Recipe } from '../split/recipe';

/** All steps with those that were taken back, null when there are none. The model is as it was after it. */
export function stepsAhead(): Recipe | null {
  const s = useModel.getState();
  if (s.phase !== 'open' || s.busy || s.staged || s.rest.length) return null;
  let many = 0;
  for (;;) {
    const { future } = useModel.getState(), next = future.at(-1);
    // Another size is a model of its own, which is not made here.
    if (!next || next.shelf || next.gone !== undefined) break;
    stepModel('future');
    if (useModel.getState().future.length >= future.length) break;
    many++;
  }
  const { steps, waiting } = stepsNow();
  for (let i = 0; i < many; i++) stepModel('past');
  return many && !waiting ? steps : null;
}

/** After the model was opened with all of them: back to `here`, so that each is one Redo again. When only the end of it can be made, that is what stays. */
export function backTo(here: (steps: Recipe) => boolean, cuts: number): void {
  while (useModel.getState().now.cuts.length > cuts && useModel.getState().past.length) stepModel('past');
  if (!here(stepsNow().steps)) while (useModel.getState().future.length) stepModel('future');
}

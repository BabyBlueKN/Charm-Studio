/**
 * Which state of a design came later. A clock can be set back, so every change gets a number that only goes up, in one row for the window; a
 * reload goes on from the highest that was stored. `step`: of the last change in a state. `tick`: of when something was written.
 *
 * Numbers of two windows say nothing about each other. So a snapshot is only ever compared with the entry of My designs through its own link,
 * which says which version it belongs to and up to which step that has everything (`KeptLink.step`).
 */
let last = 0;
const steps = new WeakMap<object, number>();

/** Goes on after this one. */
export function after(...seen: (number | undefined)[]): void {
  for (const n of seen) if (typeof n === 'number' && Number.isFinite(n) && n > last) last = n;
}
export const tick = (): number => ++last;
/** The design was changed, also by Undo: then an earlier state is a later step. */
export const changed = (project: object): void => { steps.set(project, ++last); };
export function stepOf(project: object): number {
  const known = steps.get(project);
  if (known !== undefined) return known;
  steps.set(project, ++last);
  return last;
}
export function setStep(project: object, step: number): void {
  steps.set(project, step);
  after(step);
}

/** Whether a snapshot has something that the version it belongs to does not. `unknown`: written before there were steps. */
export function hasMore(s: { step?: number; kept?: { step?: number } }): 'yes' | 'no' | 'unknown' {
  if (!s.kept) return 'yes';
  if (typeof s.step !== 'number' || typeof s.kept.step !== 'number') return 'unknown';
  return s.step > s.kept.step ? 'yes' : 'no';
}

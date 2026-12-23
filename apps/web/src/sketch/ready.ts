/** Shared by the drawing page and the windows of Blend shapes and Follow a path. */
import { sketchProfile, solveSketch, type SketchData } from '@charm-studio/sketch';
import { CLASH, plainProblem } from './words';

/** Why a sketch cannot be made solid, or null. */
export function closedProblem(s: SketchData, what: string, single = false): string | null {
  const r = solveSketch(s);
  if (r.status !== 'ok') return `${what}: ${r.status === 'conflict' ? CLASH : r.message}`;
  const p = sketchProfile(r.sketch);
  if (!p.regions.length) return !s.entities.length ? `${what} is empty. Draw a closed shape first.` : p.chains.length || !p.issues.length ? `${what} is not closed yet.` : `${what} cannot be used yet. ${plainProblem(p.issues[0]!)}`;
  if (single && (p.regions.length !== 1 || p.regions[0]!.holes.length)) return `${what} must be one closed shape without holes.`;
  return null;
}

/** A field with its own undo. A size has none until something is typed in it: undo then belongs to the drawing. */
export function ownUndo(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLInputElement) || ['checkbox', 'radio', 'range', 'button'].includes(t.type) || t.dataset.drawingUndo) return false;
  return !t.closest('.field') || !!t.dataset.draft;
}

/**
 * Sketch point drags, solved off the UI thread (review 2026-12-11, rounds 1 and 2). Previews skip
 * the degrees-of-freedom analysis; the final position of a drag is solved in full, and its result
 * is returned for the canvas to reuse.
 */
import { moveLines, solveSketch, type SketchData, type SolveResult } from '@charm-studio/sketch';

/** A point goes to a place; lines or a whole shape go so far. */
export type DragTarget = { point: string; x: number; y: number } | { ids: string[]; whole: boolean; dx: number; dy: number };

export interface SolveRequest {
  id: number;
  /** The drag this request belongs to. */
  gesture: number;
  /** The release position: solved with the full analysis. */
  final: boolean;
  sketch: SketchData;
  drag: DragTarget;
}
export interface SolveReply {
  id: number;
  gesture: number;
  final: boolean;
  /** The solved sketch, or null if the constraints do not allow this position. */
  sketch: SketchData | null;
  /** Final requests only: the full result (its sketch is `sketch`). */
  result: Omit<SolveResult, 'sketch'> | null;
}

const at = (sketch: SketchData, drag: Extract<DragTarget, { point: string }>): { sketch: SketchData | null } => {
  const r = solveSketch(sketch, { drag, skipAnalysis: true });
  return { sketch: r.status === 'ok' ? r.sketch : null };
};

const scope = self as unknown as { onmessage: ((e: MessageEvent<SolveRequest>) => void) | null; postMessage: (m: SolveReply) => void };
scope.onmessage = (e) => {
  const { id, gesture, final, sketch, drag } = e.data;
  let reply: SolveReply;
  try {
    const r = 'ids' in drag ? { sketch: moveLines(sketch, new Set(drag.ids), drag.dx, drag.dy, drag.whole) } : at(sketch, drag);
    if (!r.sketch) reply = { id, gesture, final, sketch: null, result: null };
    else if (!final) reply = { id, gesture, final, sketch: r.sketch, result: null };
    else {
      // The drag's temporary hold would distort the degrees of freedom: analyse the solved sketch
      // itself, exactly as the canvas would (it starts converged, so only the analysis runs).
      const { sketch: solved, ...rest } = solveSketch(r.sketch);
      reply = rest.status === 'ok' ? { id, gesture, final, sketch: solved, result: rest } : { id, gesture, final, sketch: r.sketch, result: null };
    }
  } catch {
    reply = { id, gesture, final, sketch: null, result: null };
  }
  scope.postMessage(reply);
};

/**
 * Sketch point drags, solved off the UI thread (review 2026-12-11, rounds 1 and 2). Previews skip
 * the degrees-of-freedom analysis; the final position of a drag is solved in full, and its result
 * is returned for the canvas to reuse.
 */
import { solveSketch, type SketchData, type SolveResult } from '@charm-studio/sketch';

export interface SolveRequest {
  id: number;
  /** The drag this request belongs to. */
  gesture: number;
  /** The release position: solved with the full analysis. */
  final: boolean;
  sketch: SketchData;
  drag: { point: string; x: number; y: number };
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

const scope = self as unknown as { onmessage: ((e: MessageEvent<SolveRequest>) => void) | null; postMessage: (m: SolveReply) => void };
scope.onmessage = (e) => {
  const { id, gesture, final, sketch, drag } = e.data;
  let reply: SolveReply;
  try {
    const r = solveSketch(sketch, { drag, skipAnalysis: true });
    if (r.status !== 'ok') reply = { id, gesture, final, sketch: null, result: null };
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

/**
 * Sketch point drags, solved off the UI thread (review 2026-12-11, rounds 1 and 2). Previews skip
 * the degrees-of-freedom analysis; the final position of a drag is solved in full, and its result
 * is returned for the canvas to reuse.
 */
import { bendThrough, moveLines, movePoint, setCorner, solveDrawing, type ConstraintKind, type SketchData, type SolveResult } from '@charm-studio/sketch';

/** A point goes to a place; lines or a whole shape go so far; a line is bent through a place, or straight when it is nearer than `flat`; a corner gets its size. */
export type DragTarget = { point: string; x: number; y: number } | { ids: string[]; whole: boolean; dx: number; dy: number } | { bend: string; x: number; y: number; flat: number } | { round: string; r: number };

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
  /** Rules that a bent line cannot keep. */
  lost?: ConstraintKind[];
}

function dragged(s: SketchData, d: DragTarget): { sketch: SketchData | null; lost?: ConstraintKind[] } {
  if ('ids' in d) return { sketch: moveLines(s, new Set(d.ids), d.dx, d.dy, d.whole) };
  if ('bend' in d) return bendThrough(s, d.bend, [d.x, d.y], d.flat) ?? { sketch: null };
  if ('point' in d) return { sketch: movePoint(s, d.point, d.x, d.y) };
  const r = setCorner(s, d.round, d.r);
  return { sketch: r.ok ? r.sketch : null };
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<SolveRequest>) => void) | null; postMessage: (m: SolveReply) => void };
scope.onmessage = (e) => {
  const { id, gesture, final, sketch, drag } = e.data;
  let reply: SolveReply;
  try {
    const r = dragged(sketch, drag);
    if (!r.sketch) reply = { id, gesture, final, sketch: null, result: null };
    else if (!final) reply = { id, gesture, final, sketch: r.sketch, result: null };
    else {
      // The drag's temporary hold would distort the degrees of freedom: analyse the solved sketch
      // itself, exactly as the canvas would (it starts converged, so only the analysis runs).
      const { sketch: solved, ...rest } = solveDrawing(r.sketch);
      reply = rest.status === 'ok' ? { id, gesture, final, sketch: solved, result: rest, lost: r.lost } : { id, gesture, final, sketch: r.sketch, result: null, lost: r.lost };
    }
  } catch {
    reply = { id, gesture, final, sketch: null, result: null };
  }
  scope.postMessage(reply);
};

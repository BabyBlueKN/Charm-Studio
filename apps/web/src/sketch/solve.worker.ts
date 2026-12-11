/**
 * Sketch drag previews, solved off the UI thread (review 2026-12-11: a solve near the constraint
 * limit could block the page). One request at a time; the canvas sends only the newest position.
 */
import { solveSketch, type SketchData } from '@webcad/sketch';

export interface SolveRequest {
  id: number;
  sketch: SketchData;
  drag: { point: string; x: number; y: number };
}
export interface SolveReply {
  id: number;
  /** The solved sketch, or null if the constraints do not allow this position. */
  sketch: SketchData | null;
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<SolveRequest>) => void) | null; postMessage: (m: SolveReply) => void };
scope.onmessage = (e) => {
  const { id, sketch, drag } = e.data;
  let reply: SolveReply;
  try {
    const r = solveSketch(sketch, { drag, skipAnalysis: true });
    reply = { id, sketch: r.status === 'ok' ? r.sketch : null };
  } catch {
    reply = { id, sketch: null };
  }
  scope.postMessage(reply);
};

/**
 * Undo and redo of a drawing that is still open. A step keeps the line being drawn as well, so
 * going back takes off the last piece of it and drawing goes on from the corner before.
 */

/** What has been clicked of the shape being drawn: point ids, or for a box its first corner as "x,y". */
export interface Pending {
  tool: string;
  at: string[];
}
export const NOTHING_PENDING: Pending = { tool: '', at: [] };

interface Step<T> { data: T; pending: Pending }
/** `place` is where the change was made (which outline of several), to show it again. */
interface Change<T> extends Step<T> { place: number }
export interface DrawingHistory<T> {
  now: Step<T>;
  past: Change<T>[];
  future: Change<T>[];
}

export const HISTORY_STEPS = 200;

export const startHistory = <T>(data: T): DrawingHistory<T> => ({ now: { data, pending: NOTHING_PENDING }, past: [], future: [] });

export const sameData = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Take over a change. One that leaves the drawing as it was is not a step, and `goesOn` belongs to the step before (a key that is held down). */
export function record<T>(h: DrawingHistory<T>, data: T, pending: Pending, place = 0, goesOn = false): DrawingHistory<T> {
  if (sameData(h.now.data, data)) return hold(h, pending);
  if (goesOn && h.past.length) return { now: { data, pending }, past: h.past, future: [] };
  return { now: { data, pending }, past: [...h.past, { ...h.now, place }].slice(-HISTORY_STEPS), future: [] };
}

/** Only what is being drawn changed: ended, or the first corner of a box. */
export const hold = <T>(h: DrawingHistory<T>, pending: Pending): DrawingHistory<T> => ({ ...h, now: { ...h.now, pending } });

/**
 * What was being drawn is left. `clean` takes away of it what is no part of the drawing (the middle of a
 * circle that was not drawn), and the steps that only put it there go with it.
 */
export function leavePending<T>(h: DrawingHistory<T>, clean: (data: T, at: readonly string[]) => T): DrawingHistory<T> {
  const { data, pending: { at } } = h.now;
  const left = at.length ? clean(data, at) : data;
  if (left === data) return hold(h, NOTHING_PENDING);
  const past = [...h.past];
  while (past.length && sameData(clean(past[past.length - 1]!.data, at), left)) past.pop();
  return { now: { data: left, pending: NOTHING_PENDING }, past, future: [] };
}

/** The first corner of a box is not part of the drawing yet: undo only lets go of it. */
const cornerOnly = <T>(h: DrawingHistory<T>) => h.now.pending.tool === 'rect' && h.now.pending.at.length > 0;

export const canUndo = <T>(h: DrawingHistory<T>): boolean => h.past.length > 0 || cornerOnly(h);

export function undo<T>(h: DrawingHistory<T>): { history: DrawingHistory<T>; place: number | null } {
  if (cornerOnly(h)) return { history: hold(h, NOTHING_PENDING), place: null };
  const last = h.past[h.past.length - 1];
  if (!last) return { history: h, place: null };
  const { place, ...step } = last;
  return { history: { now: step, past: h.past.slice(0, -1), future: [...h.future, { ...h.now, place }] }, place };
}

export function redo<T>(h: DrawingHistory<T>): { history: DrawingHistory<T>; place: number | null } {
  const next = h.future[h.future.length - 1];
  if (!next) return { history: h, place: null };
  const { place, ...step } = next;
  return { history: { now: step, past: [...h.past, { ...h.now, place }], future: h.future.slice(0, -1) }, place };
}

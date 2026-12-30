/**
 * The thread of a bolt or a nut (W-86): the ISO 60 degree profile (ISO 68-1), with its flanks moved out or in by the room printing needs.
 * One description for the exact solid, the triangles of an opened model and the preview.
 */
export interface ThreadShape {
  /** Radius at the bottom and at the top of the ridge. */
  inner: number;
  outer: number;
  /** Shares of one turn: the flat on top, one flank, and the flat between two ridges. */
  crest: number;
  flank: number;
  root: number;
}
const TAN = Math.tan(Math.PI / 6), COS = Math.cos(Math.PI / 6);
/** A flat is never narrower than this share of the pitch: a knife edge cannot be made, nor printed. */
const LEAST = 1 / 16;

/** `out`: so far the flanks stand outside the standard's (a nut), or inside with a minus (a bolt), square to them. */
export function threadShape(wideMm: number, pitchMm: number, out: number): ThreadShape {
  const R = wideMm / 2, P = pitchMm, half = (r: number): number => P / 16 + (R - r) * TAN + out / COS, least = (LEAST * P) / 2;
  const at = (w: number): number => R - (w - P / 16 - out / COS) / TAN;
  const outer = Math.min(R + out, at(least)), inner = Math.max(R - (5 / 8) * COS * P + out, at(P / 2 - least));
  const crest = (2 * half(outer)) / P, flank = (half(inner) - half(outer)) / P;
  return { inner, outer, crest, flank, root: 1 - crest - 2 * flank };
}
/** Radius at a share of a turn, from the middle of the ridge. */
export function threadRadius(t: ThreadShape, turn: number): number {
  const a = Math.abs(turn - Math.round(turn));
  if (a <= t.crest / 2) return t.outer;
  return a >= t.crest / 2 + t.flank ? t.inner : t.outer - ((a - t.crest / 2) / t.flank) * (t.outer - t.inner);
}
/** The thread cut across, as many points as `steps`: turned round once for each pitch upward it is the thread. */
export const threadRing = (t: ThreadShape, steps: number): [number, number][] => Array.from({ length: steps }, (_, i) => { const r = threadRadius(t, i / steps), a = (2 * Math.PI * i) / steps; return [r * Math.cos(a), r * Math.sin(a)]; });
/** Area of that, exactly. */
export function threadArea({ inner: i, outer: o, crest, flank, root }: ThreadShape): number {
  return Math.PI * (crest * o * o + root * i * i + (2 * flank * (o * o + o * i + i * i)) / 3);
}
/**
 * The most room a bolt or a nut may have, mm: another with as much still holds on to it. So any two that are allowed hold on to each other,
 * whatever each was given by itself.
 */
export function roomMost(wideMm: number, pitchMm: number): number {
  let lo = 0, hi = pitchMm;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (threadHolds(wideMm, pitchMm, mid, mid)) lo = mid; else hi = mid; }
  return Math.floor(100 * lo + 1e-6) / 100;
}
/** What is wrong with this much room, in words. */
export function roomFault(wideMm: number, pitchMm: number, roomMm: number): string | null {
  const most = roomMost(wideMm, pitchMm);
  return roomMm > most + 1e-9 ? `The room can be at most ${most} mm for a pitch of ${Math.round(100 * pitchMm) / 100} mm. With more, a bolt and a nut no longer hold on to each other.` : null;
}
/** Whether a thread has something to hold on to. */
export const threadHolds = (wideMm: number, pitchMm: number, boltRoom: number, nutRoom: number): boolean => threadShape(wideMm, pitchMm, -boltRoom).outer - threadShape(wideMm, pitchMm, nutRoom).inner > 0.1 * pitchMm;

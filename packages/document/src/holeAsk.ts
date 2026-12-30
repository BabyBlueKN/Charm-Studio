/** What to measure round a hole for hardware (W-86): how much plastic is left beside it and under it. The same question for the exact solids of the kernel and for the triangles of an opened model. */
import type { Vec3 } from '@charm-studio/core';
import { mechanicalDefaults as D } from '@charm-studio/defaults';
import { holeFrame, mouthMm, seatDeep, threadMouth, wallWanted, type HardwareHole } from './mechanical';

export interface HoleAsk {
  point: Vec3;
  x: Vec3;
  y: Vec3;
  /** Out of the part. */
  n: Vec3;
  /** Radius and how deep, from the face down, of each round part of the hole. `mouth`: its slope at the face, on the widest place. */
  rings: { r: number; from: number; to: number; mouth?: boolean }[];
  /** Where the hole ends; null when it goes through everything. */
  depthMm: number | null;
  /** Radius at its end. */
  endMm: number;
  /** Radius of all of it, a slot toward `x` left out. */
  outMm: number;
  /** A hole that goes through everything, with a step in it that a head, a nut or a bearing rests on: how deep, and a radius on that step. The part is open `openMm` above it. */
  seat: { deepMm: number; r: number; openMm: number } | null;
  /** Wanted beside it, and under its end, mm. No need to look further. */
  wantMm: number;
  floorMm: number;
}
/** So deep under the face the mouth is measured, mm. */
const MOUTH = 0.02;

export function holeAsk(h: HardwareHole): HoleAsk {
  const { x, y, n } = holeFrame(h), mouth = threadMouth(h), r = mouth?.step ?? h.holeMm / 2, t = h.topMm / 2, deep = h.depthMm ?? 0, rings: HoleAsk['rings'] = [];
  // A flat head is widest at the face only; half way down says enough of its slope.
  const seat = seatDeep(h), head = h.type === 'nut' ? 0 : seat, sunk = h.type === 'countersunk';
  if (sunk) rings.push({ r: (t + r) / 2, from: head * 0.49, to: head * 0.51 });
  if (h.type === 'counterbored' || h.type === 'bearing') rings.push({ r: t, from: h.leadMm, to: head });
  // An insert is pressed in from its mouth, where a wall too thin bulges first.
  if (h.type === 'insert' && h.leadMm > 0) rings.push({ r: mouthMm(h), from: 0, to: Math.min(MOUTH, h.leadMm), mouth: true });
  // A nut from the side is open on that side, and it is held between plastic over and under it; beside it only the screw counts.
  if (h.type === 'nut' && h.nutFrom === 'face') rings.push({ r: mouthMm(h), from: 0, to: h.topDeepMm });
  const from = Math.max(head, h.leadMm, mouth?.stepDeep ?? 0, h.type === 'nut' ? seat : 0);
  rings.push({ r, from, to: h.depthMm === null ? from + Math.max(2, 2 * h.holeMm) : Math.max(deep, from) });
  return { point: h.point, x, y, n, rings, depthMm: h.depthMm, endMm: r, outMm: h.type === 'nut' ? h.topMm / 2 / Math.cos(h.nut === 'hex' ? Math.PI / 6 : Math.PI / 4) : mouthMm(h), seat: seat ? { deepMm: seat, r: sunk ? r + 0.05 : (r + t) / 2, openMm: (sunk ? seat : h.topDeepMm) / 2 } : null, wantMm: wallWanted(h), floorMm: D.print.floorMm };
}
/** The same, as far out as the solid plastic round it goes. The slope at the mouth takes a little of that, which does not matter. */
export const ringAsk = (h: HardwareHole, wantMm: number): HoleAsk => { const a = holeAsk(h); return { ...a, rings: a.rings.filter((r) => !r.mouth), wantMm }; };

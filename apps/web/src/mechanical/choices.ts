/** What a mechanical part starts as, what another choice makes of it, and the part that goes with it (W-86). */
import { mat4, type Mat4 } from '@charm-studio/core';
import { boltDefaults as D, THREAD_SIZES, type ThreadSize } from '@charm-studio/defaults';
import { boltOf, gearOf, hingeOf, knobOf, matrixToTransform, nutFor, nutOf, pairPlace, postOf, roomMost, transformToMatrix, validateMechanical, washerOf, type BoltPart, type GearPart, type HardwarePart, type MechanicalPart, type NutPart, type Transform } from '@charm-studio/document';
import type { MechKind } from './MechIcon';

export const firstPart = (kind: MechKind): MechanicalPart => (kind === 'bolt' ? boltOf(D.size, 'hex') : kind === 'rod' ? boltOf(D.size, 'none') : kind === 'nut' ? nutOf(D.size, 'hex') : kind === 'washer' ? washerOf(D.size) : kind === 'post' ? postOf() : kind === 'knob' ? knobOf() : kind === 'hinge' ? hingeOf() : gearOf(kind === 'gear' ? 'wheel' : kind));

/** Where a second gear runs with the first, teeth in teeth; or in words why it does not. `world`: where the first is, with all groups it is in. When that is mirrored the second one is too, so slanted teeth still fit. */
export function besidePlace(a: GearPart, world: Mat4, b: GearPart): Transform | string {
  const at = pairPlace(a, b);
  return typeof at === 'string' ? at : matrixToTransform(mat4.multiply(world, transformToMatrix({ position: [at.x, at.y, 0], rotation: [0, 0, at.turnDeg], mirror: [false, false, false] })));
}

/** The part that goes on this one. */
export function partner(p: BoltPart | NutPart): MechanicalPart {
  if (p.type === 'bolt') return nutFor(p);
  const b = boltOf(p.size ?? D.size, p.shape === 'thumb' ? 'thumb' : 'hex');
  if (p.size) return b;
  // Numbers of one's own: a head in the usual proportion to its thread.
  return { ...b, size: null, wideMm: p.wideMm, pitchMm: p.pitchMm, headMm: Math.round(16 * p.wideMm) / 10, headHighMm: Math.round(6.5 * p.wideMm) / 10, lengthMm: Math.round(2.5 * p.wideMm), roomMm: Math.min(b.roomMm, roomMost(p.wideMm, p.pitchMm)) };
}
/** Why the part that goes on this one cannot be made, in words; null when it can. */
export function noPartner(p: BoltPart | NutPart): string | null {
  const why = validateMechanical(partner(p));
  return why && `There is no ${p.type === 'bolt' ? 'nut' : 'bolt'} for these numbers. ${why}`;
}

/** The size nearest to a thread of one's own, and how much wider that thread is. */
function nearest(wideMm: number): { size: ThreadSize; by: number } {
  const wide = (s: ThreadSize): number => Number(s.slice(1)), size = THREAD_SIZES.reduce((a, b) => (Math.abs(wide(b) - wideMm) < Math.abs(wide(a) - wideMm) ? b : a));
  return { size, by: wideMm / wide(size) };
}
const tenth = (v: number): number => Math.round(10 * v) / 10;
/** A thread of one's own keeps its width and pitch; the head or nut is that of the nearest size, wider or narrower with it. */
function ownBolt(p: BoltPart, b: BoltPart, by: number): BoltPart {
  const headMm = Math.min(D.limits.acrossMm[1], Math.max(tenth(b.headMm * by), tenth(p.wideMm + 1))), flat = b.head === 'flat';
  return { ...b, size: null, wideMm: p.wideMm, pitchMm: p.pitchMm, ...(b.head !== 'none' && { headMm, headHighMm: flat ? Math.round(500 * (headMm - p.wideMm)) / 1000 : tenth(b.headHighMm * by), keyMm: tenth(b.keyMm * by), keyDeepMm: tenth(b.keyDeepMm * by) }) };
}
/** Another choice of size, head or shape: the usual numbers of that, with what is one's own about it. */
export function pick(p: HardwarePart, to: { size?: string; head?: BoltPart['head']; shape?: NutPart['shape'] }): MechanicalPart {
  if (p.type === 'washer') return washerOf((to.size ?? p.size ?? D.size) as never);
  const own = !to.size && !p.size, like = nearest(p.wideMm), size = (to.size ?? p.size ?? like.size) as ThreadSize;
  if (p.type === 'nut') {
    const n = nutOf(size, to.shape ?? p.shape, { roomMm: p.roomMm });
    return own ? { ...n, size: null, wideMm: p.wideMm, pitchMm: p.pitchMm, acrossMm: Math.min(D.limits.acrossMm[1], Math.max(tenth(n.acrossMm * like.by), tenth(p.wideMm + 2))), highMm: tenth(n.highMm * like.by) } : n;
  }
  const plain = boltOf(size, to.head ?? p.head, { lengthMm: p.lengthMm, threadMm: p.threadMm, roomMm: p.roomMm, lying: p.lying }), next = own ? ownBolt(p, plain, like.by) : plain;
  // A dome cannot stand on itself; what was the usual way for the old head stays the usual way for the new one.
  const usual = boltOf(size, p.head).lying === p.lying ? boltOf(size, next.head).lying : p.lying;
  const lengthMm = Math.max(next.lengthMm, next.head === 'flat' ? Math.ceil(next.headHighMm + 2 * next.pitchMm) : 0);
  return { ...next, lying: usual, lengthMm, threadMm: next.threadMm === null ? null : Math.min(lengthMm, Math.max(next.threadMm, next.pitchMm)) };
}

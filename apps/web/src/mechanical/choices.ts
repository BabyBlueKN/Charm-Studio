/** What a mechanical part starts as, what another choice makes of it, and the part that goes with it (W-86). */
import { mat4, type Mat4 } from '@charm-studio/core';
import { boltDefaults as D } from '@charm-studio/defaults';
import { boltOf, gearOf, hingeOf, knobOf, matrixToTransform, nutFor, nutOf, pairPlace, postOf, transformToMatrix, validateMechanical, washerOf, type BoltPart, type GearPart, type HardwarePart, type MechanicalPart, type NutPart, type Transform } from '@charm-studio/document';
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
  return { ...b, size: null, wideMm: p.wideMm, pitchMm: p.pitchMm, headMm: Math.round(16 * p.wideMm) / 10, headHighMm: Math.round(6.5 * p.wideMm) / 10, lengthMm: Math.round(2.5 * p.wideMm) };
}
/** Why the part that goes on this one cannot be made, in words; null when it can. */
export function noPartner(p: BoltPart | NutPart): string | null {
  const why = validateMechanical(partner(p));
  return why && `There is no ${p.type === 'bolt' ? 'nut' : 'bolt'} for these numbers. ${why}`;
}

/** Another choice of size, head or shape: the usual numbers of that, with what is one's own about it. */
export function pick(p: HardwarePart, to: { size?: string; head?: BoltPart['head']; shape?: NutPart['shape'] }): MechanicalPart {
  if (p.type === 'washer') return washerOf((to.size ?? p.size ?? D.size) as never);
  const size = (to.size ?? p.size ?? D.size) as never;
  if (p.type === 'nut') return nutOf(size, to.shape ?? p.shape, { roomMm: p.roomMm });
  const next = boltOf(size, to.head ?? p.head, { lengthMm: p.lengthMm, threadMm: p.threadMm, roomMm: p.roomMm, lying: p.lying });
  // A dome cannot stand on itself; what was the usual way for the old head stays the usual way for the new one.
  const usual = boltOf(size, p.head).lying === p.lying ? boltOf(size, next.head).lying : p.lying;
  const lengthMm = Math.max(next.lengthMm, next.head === 'flat' ? Math.ceil(next.headHighMm + 2 * next.pitchMm) : 0);
  return { ...next, lying: usual, lengthMm, threadMm: next.threadMm === null ? null : Math.min(lengthMm, Math.max(next.threadMm, next.pitchMm)) };
}

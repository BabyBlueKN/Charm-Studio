/** What a mechanical part starts as, what another choice makes of it, and the part that goes with it (W-86). */
import { eulerDegFromMat4, quatFromEulerDeg, quatMultiply, quatRotate, type Vec3 } from '@charm-studio/core';
import { boltDefaults as D } from '@charm-studio/defaults';
import { boltOf, gearOf, hingeOf, knobOf, nutFor, postOf, nutOf, pairPlace, validateMechanical, washerOf, type BoltPart, type GearPart, type HardwarePart, type MechanicalPart, type NutPart, type Transform } from '@charm-studio/document';
import type { MechKind } from './MechIcon';

export const firstPart = (kind: MechKind): MechanicalPart => (kind === 'bolt' ? boltOf(D.size, 'hex') : kind === 'rod' ? boltOf(D.size, 'none') : kind === 'nut' ? nutOf(D.size, 'hex') : kind === 'washer' ? washerOf(D.size) : kind === 'post' ? postOf() : kind === 'knob' ? knobOf() : kind === 'hinge' ? hingeOf() : gearOf(kind === 'gear' ? 'wheel' : kind));

/** Where a second gear runs with the first, teeth in teeth; or in words why it does not. */
export function besidePlace(a: GearPart, t: Transform, b: GearPart): Transform | string {
  const at = pairPlace(a, b);
  if (typeof at === 'string') return at;
  const q = quatFromEulerDeg(t.rotation), way = quatRotate(q, [at.x, at.y, 0]), to = quatMultiply(q, quatFromEulerDeg([0, 0, at.turnDeg])), [x, y, z] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((v) => quatRotate(to, v)) as [Vec3, Vec3, Vec3];
  return { position: t.position.map((v, i) => v + way[i]!) as Vec3, rotation: eulerDegFromMat4([...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1]), mirror: [false, false, false] };
}

/** The part that goes on this one. */
export function partner(p: BoltPart | NutPart): MechanicalPart {
  if (p.type === 'bolt') return nutFor(p);
  const b = boltOf(p.size ?? D.size, p.shape === 'thumb' ? 'thumb' : 'hex');
  if (p.size) return b;
  // Numbers of one's own: a head in the usual proportion to its thread.
  const own: BoltPart = { ...b, size: null, wideMm: p.wideMm, pitchMm: p.pitchMm, headMm: Math.round(16 * p.wideMm) / 10, headHighMm: Math.round(6.5 * p.wideMm) / 10, lengthMm: Math.round(2.5 * p.wideMm) };
  return validateMechanical(own) ? b : own;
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

/** Mechanical parts of their own (W-86): put on the plate, changed, and joined by the part that goes with them. */
import { boltDefaults as D } from '@charm-studio/defaults';
import { boltOf, commands, mechSize, nutFor, nutOf, validateMechanical, washerOf, type BoltPart, type MechanicalNode, type MechanicalPart, type NutPart } from '@charm-studio/document';
import { freePlace, setSelection } from '../state/actions';
import { docStore, toast } from '../state/app';
import type { MechKind } from './MechIcon';

export const firstPart = (kind: MechKind): MechanicalPart => (kind === 'bolt' ? boltOf(D.size, 'hex') : kind === 'rod' ? boltOf(D.size, 'none') : kind === 'nut' ? nutOf(D.size, 'hex') : washerOf(D.size));

export async function addPart(part: MechanicalPart): Promise<void> {
  const place = await freePlace(mechSize(part));
  if (!place) return;
  setSelection([commands.addMechanical(docStore, { part, transform: { position: place, rotation: [0, 0, 0], mirror: [false, false, false] } })]);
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
export function pick(p: MechanicalPart, to: { size?: string; head?: BoltPart['head']; shape?: NutPart['shape'] }): MechanicalPart {
  if (p.type === 'washer') return washerOf((to.size ?? p.size ?? D.size) as never);
  const size = (to.size ?? p.size ?? D.size) as never;
  if (p.type === 'nut') return nutOf(size, to.shape ?? p.shape, { roomMm: p.roomMm });
  const next = boltOf(size, to.head ?? p.head, { lengthMm: p.lengthMm, threadMm: p.threadMm, roomMm: p.roomMm, lying: p.lying });
  // A dome cannot stand on itself; what was the usual way for the old head stays the usual way for the new one.
  const usual = boltOf(size, p.head).lying === p.lying ? boltOf(size, next.head).lying : p.lying;
  const lengthMm = Math.max(next.lengthMm, next.head === 'flat' ? Math.ceil(next.headHighMm + 2 * next.pitchMm) : 0);
  return { ...next, lying: usual, lengthMm, threadMm: next.threadMm === null ? null : Math.min(lengthMm, Math.max(next.threadMm, next.pitchMm)) };
}

export function changePart(n: MechanicalNode, part: MechanicalPart, key?: string): string | null {
  const wrong = validateMechanical(part);
  if (wrong) return wrong;
  try { commands.updateMechanical(docStore, n.id, part, key); return null; } catch (e) { const why = e instanceof Error ? e.message : String(e); toast(why, 'error'); return why; }
}

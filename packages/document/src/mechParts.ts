/** Mechanical parts of their own (W-86, docs/design/MECHANICAL.md): what a bolt, a nut and a washer are. Each keeps the numbers it is made with; the size says what they were chosen by. */
import { BOLT_SIZES, boltDefaults as D, type BoltSize } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { threadHolds, threadShape } from './thread';

export type BoltHead = 'hex' | 'socket' | 'button' | 'flat' | 'thumb' | 'none';
export type NutShape = 'hex' | 'square' | 'thumb';
export interface BoltPart {
  type: 'bolt';
  /** Null: numbers of one's own. */
  size: BoltSize | null;
  /** `none`: a threaded rod. */
  head: BoltHead;
  /** Under the head; a flat head counts, as in shops. */
  lengthMm: number;
  /** So much of it from the tip has the thread; null: all of it. */
  threadMm: number | null;
  wideMm: number;
  pitchMm: number;
  /** Across the flats of a hexagon, else across the round head; 0 without a head. */
  headMm: number;
  headHighMm: number;
  /** The hexagon for the key in the head, and how deep; 0: none. */
  keyMm: number;
  keyDeepMm: number;
  /** The flanks of the thread stand back so far, for printing. */
  roomMm: number;
  /** Prints lying down, on a flat side. */
  lying: boolean;
}
export interface NutPart {
  type: 'nut';
  size: BoltSize | null;
  shape: NutShape;
  wideMm: number;
  pitchMm: number;
  /** Across the flats, or across a round one. */
  acrossMm: number;
  highMm: number;
  roomMm: number;
}
export interface WasherPart {
  type: 'washer';
  size: BoltSize | null;
  innerMm: number;
  outerMm: number;
  highMm: number;
}
export type MechanicalPart = BoltPart | NutPart | WasherPart;

export const HEADS: Record<BoltHead, string> = { hex: 'Six sides', socket: 'Round, with key', button: 'Low dome', flat: 'Flat', thumb: 'By hand', none: 'No head' };
export const NUT_SHAPES: Record<NutShape, string> = { hex: 'Six sides', square: 'Square', thumb: 'By hand' };

/** A bolt of the table; a dome cannot stand on its head, so it lies. */
export function boltOf(size: BoltSize, head: BoltHead, keep: Partial<Pick<BoltPart, 'lengthMm' | 'threadMm' | 'lying' | 'roomMm'>> = {}): BoltPart {
  const h = D.heads[size], t = D.thumb[size], key = (k: { key: number; keyDeep: number }) => ({ keyMm: Math.round((k.key + D.print.keyRoomMm) * 100) / 100, keyDeepMm: k.keyDeep }), none = { keyMm: 0, keyDeepMm: 0 };
  const shape = head === 'hex' ? { headMm: h.hex.flats, headHighMm: h.hex.high, ...none } : head === 'thumb' ? { headMm: t.wide, headHighMm: t.high, ...none } : head === 'none' ? { headMm: 0, headHighMm: 0, ...none }
    : head === 'flat' ? { headMm: h.flat.wide, headHighMm: Math.round(((h.flat.wide - Number(size.slice(1))) / 2) * 1000) / 1000, ...key(h.flat) } : { headMm: h[head].wide, headHighMm: h[head].high, ...key(h[head]) };
  return { type: 'bolt', size, head, lengthMm: keep.lengthMm ?? (head === 'none' ? D.rodMm : D.lengthMm), threadMm: keep.threadMm ?? null, wideMm: Number(size.slice(1)), pitchMm: D.pitch[size], ...shape, roomMm: keep.roomMm ?? D.print.boltRoomMm, lying: keep.lying ?? (head === 'button' || head === 'none') };
}
export function nutOf(size: BoltSize, shape: NutShape, keep: Partial<Pick<NutPart, 'roomMm'>> = {}): NutPart {
  const s = shape === 'square' && !D.nuts[size].square ? 'hex' : shape, n = s === 'thumb' ? { flats: D.thumb[size].wide, high: D.nuts[size].hex.high } : D.nuts[size][s]!;
  return { type: 'nut', size, shape: s, wideMm: Number(size.slice(1)), pitchMm: D.pitch[size], acrossMm: n.flats, highMm: n.high, roomMm: keep.roomMm ?? D.print.nutRoomMm };
}
export const washerOf = (size: BoltSize): WasherPart => { const w = D.washers[size]; return { type: 'washer', size, innerMm: w.inner, outerMm: w.outer, highMm: w.high }; };
/** The nut a bolt goes into. */
export const nutFor = (b: BoltPart, shape: NutShape = b.head === 'thumb' ? 'thumb' : 'hex'): NutPart => (b.size ? nutOf(b.size, shape) : { type: 'nut', size: null, shape, wideMm: b.wideMm, pitchMm: b.pitchMm, acrossMm: Math.round(1.6 * b.wideMm * 10) / 10, highMm: Math.round(0.85 * b.wideMm * 10) / 10, roomMm: D.print.nutRoomMm });

/** What it is called. */
export function mechName(p: MechanicalPart): string {
  const mm = (v: number): string => String(Math.round(v * 100) / 100);
  if (p.type === 'bolt') return `${p.head === 'none' ? 'Threaded rod' : 'Bolt'} ${p.size ?? `${mm(p.wideMm)} mm`} x ${mm(p.lengthMm)}`;
  return p.type === 'nut' ? `Nut ${p.size ?? `${mm(p.wideMm)} mm`}` : `Washer ${p.size ?? `${mm(p.innerMm)} mm`}`;
}

/** Where the flat side of a lying bolt is, under its middle. */
export const lyingAt = (p: BoltPart): number => D.print.lyingAt * p.wideMm;
/** Space it takes, mm. */
export function mechSize(p: MechanicalPart): Vec3 {
  const hex = 2 / Math.sqrt(3);
  if (p.type === 'washer') return [p.outerMm, p.outerMm, p.highMm];
  if (p.type === 'nut') return p.shape === 'hex' ? [p.acrossMm * hex, p.acrossMm, p.highMm] : [p.acrossMm, p.acrossMm, p.highMm];
  const wide = Math.max(p.wideMm, p.headMm), long = p.lengthMm + (p.head === 'flat' ? 0 : p.headHighMm), high = p.head === 'hex' ? wide * hex : wide;
  return p.lying ? [long, wide, lyingAt(p) + wide / 2] : [high, wide, long];
}

const num = (v: unknown, [lo, hi]: readonly [number, number]): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const L = D.limits, say = (what: string, [lo, hi]: readonly [number, number]): string => `${what} can be ${lo} to ${hi} mm.`;
/** What is wrong with it, in words for a person where it can be typed; null when nothing is. */
export function validateMechanical(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return 'A mechanical part is invalid.';
  const p = raw as MechanicalPart;
  if (p.size !== null && !BOLT_SIZES.includes(p.size)) return 'A mechanical part is invalid.';
  if (p.type === 'washer') {
    if (!num(p.innerMm, [1, 149])) return say('The hole', [1, 149]);
    if (!num(p.outerMm, L.acrossMm) || p.outerMm < p.innerMm + 1) return 'The washer must be at least 1 mm wider than its hole.';
    return num(p.highMm, L.highMm) ? null : say('The height', L.highMm);
  }
  if (p.type !== 'bolt' && p.type !== 'nut') return 'A mechanical part is invalid.';
  if (!num(p.wideMm, L.wideMm)) return say('The thread', L.wideMm);
  if (!num(p.pitchMm, L.pitchMm) || p.pitchMm > p.wideMm / 3) return 'The pitch can be 0.35 to 8 mm, and at most a third of the width.';
  if (!num(p.roomMm, L.roomMm)) return say('The room', L.roomMm);
  if (!threadHolds(p.wideMm, p.pitchMm, p.type === 'bolt' ? p.roomMm : D.print.boltRoomMm, p.type === 'nut' ? p.roomMm : D.print.nutRoomMm)) return 'With this much room the thread has nothing left to hold on to.';
  if (p.type === 'nut') {
    if (!(p.shape in NUT_SHAPES)) return 'A mechanical part is invalid.';
    if (!num(p.acrossMm, L.acrossMm) || p.acrossMm < 2 * threadShape(p.wideMm, p.pitchMm, p.roomMm).outer + 1) return 'The nut must be at least 1 mm wider than its thread.';
    return num(p.highMm, L.highMm) ? null : say('The height', L.highMm);
  }
  if (!(p.head in HEADS) || typeof p.lying !== 'boolean') return 'A mechanical part is invalid.';
  if (!num(p.lengthMm, L.lengthMm)) return say('The length', L.lengthMm);
  if (p.threadMm !== null && !num(p.threadMm, [p.pitchMm, p.lengthMm])) return 'The thread can be as long as the bolt, and at least one turn.';
  if (p.head === 'none') return null;
  if (!num(p.headMm, L.acrossMm) || p.headMm < p.wideMm + 0.5) return 'The head must be wider than the bolt.';
  if (!num(p.headHighMm, L.highMm)) return say('The height of the head', L.highMm);
  if (p.head === 'flat' && p.lengthMm < p.headHighMm + p.pitchMm) return 'The bolt must be longer than its head.';
  if (!num(p.keyMm, [0, 100]) || !num(p.keyDeepMm, [0, 80])) return 'The place for the key is invalid.';
  if (p.keyMm > 0 && (p.keyMm * 2) / Math.sqrt(3) > p.headMm - 0.8) return 'The place for the key is too wide for the head.';
  if (p.keyMm > 0 && p.keyDeepMm > p.headHighMm + (p.head === 'flat' ? p.lengthMm / 2 : 0)) return 'The place for the key is deeper than the head.';
  return null;
}

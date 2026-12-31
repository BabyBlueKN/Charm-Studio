/** Mechanical parts of their own (W-86, docs/design/MECHANICAL.md): what a bolt, a nut and a washer are. Each keeps the numbers it is made with; the size says what they were chosen by. */
import { BOLT_SIZES, boltDefaults as D, THREAD_SIZES, type BoltSize, type ThreadSize } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { fittingName, fittingPoints, isFitting, validateFitting, type FittingPart } from './fittings';
import { gearName, gearPoints, validateGear, type GearPart } from './gears';
import { roomFault, roomMost, threadShape, type ThreadShape } from './thread';

export type BoltHead = 'hex' | 'socket' | 'button' | 'flat' | 'thumb' | 'none';
export type NutShape = 'hex' | 'square' | 'thumb';
export interface BoltPart {
  type: 'bolt';
  /** Null: numbers of one's own. */
  size: ThreadSize | null;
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
  size: ThreadSize | null;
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
/** Those with a size from the lists of screws. */
export type HardwarePart = BoltPart | NutPart | WasherPart;
/** Bolts and nuts: what screws in only one way round. */
export const isThreaded = (p: MechanicalPart): p is BoltPart | NutPart => p.type === 'bolt' || p.type === 'nut';
export type MechanicalPart = HardwarePart | GearPart | FittingPart;

export const HEADS: Record<BoltHead, string> = { hex: 'Six sides', socket: 'Round, with key', button: 'Low dome', flat: 'Flat', thumb: 'By hand', none: 'No head' };
export const NUT_SHAPES: Record<NutShape, string> = { hex: 'Six sides', square: 'Square', thumb: 'By hand' };

/** A bolt of the table; a dome cannot stand on its head, so it lies. */
export function boltOf(size: ThreadSize, head: BoltHead, keep: Partial<Pick<BoltPart, 'lengthMm' | 'threadMm' | 'lying' | 'roomMm'>> = {}): BoltPart {
  const h = D.heads[size], t = D.thumb[size], key = (k: { key: number; keyDeep: number }) => ({ keyMm: Math.round((k.key + D.print.keyRoomMm) * 100) / 100, keyDeepMm: k.keyDeep }), none = { keyMm: 0, keyDeepMm: 0 };
  const shape = head === 'hex' ? { headMm: h.hex.flats, headHighMm: h.hex.high, ...none } : head === 'thumb' ? { headMm: t.wide, headHighMm: t.high, ...none } : head === 'none' ? { headMm: 0, headHighMm: 0, ...none }
    : head === 'flat' ? { headMm: h.flat.wide, headHighMm: Math.round(((h.flat.wide - Number(size.slice(1))) / 2) * 1000) / 1000, ...key(h.flat) } : { headMm: h[head].wide, headHighMm: h[head].high, ...key(h[head]) };
  return { type: 'bolt', size, head, lengthMm: keep.lengthMm ?? (head === 'none' ? D.rodMm : D.lengthMm), threadMm: keep.threadMm ?? null, wideMm: Number(size.slice(1)), pitchMm: D.pitch[size], ...shape, roomMm: keep.roomMm ?? D.print.boltRoomMm, lying: keep.lying ?? (head === 'button' || head === 'none') };
}
export function nutOf(size: ThreadSize, shape: NutShape, keep: Partial<Pick<NutPart, 'roomMm'>> = {}): NutPart {
  const s = shape === 'square' && !D.nuts[size].square ? 'hex' : shape, n = s === 'thumb' ? { flats: D.thumb[size].wide, high: D.nuts[size].hex.high } : D.nuts[size][s]!;
  return { type: 'nut', size, shape: s, wideMm: Number(size.slice(1)), pitchMm: D.pitch[size], acrossMm: n.flats, highMm: n.high, roomMm: keep.roomMm ?? D.print.nutRoomMm };
}
export const washerOf = (size: BoltSize): WasherPart => { const w = D.washers[size]; return { type: 'washer', size, innerMm: w.inner, outerMm: w.outer, highMm: w.high }; };
/** The nut a bolt goes into. */
export const nutFor = (b: BoltPart, shape: NutShape = b.head === 'thumb' ? 'thumb' : 'hex'): NutPart => (b.size ? nutOf(b.size, shape) : { type: 'nut', size: null, shape, wideMm: b.wideMm, pitchMm: b.pitchMm, acrossMm: Math.round(1.6 * b.wideMm * 10) / 10, highMm: Math.round(0.85 * b.wideMm * 10) / 10, roomMm: Math.min(D.print.nutRoomMm, roomMost(b.wideMm, b.pitchMm)) });

/** What it is called. */
export function mechName(p: MechanicalPart): string {
  if (p.type === 'gear') return gearName(p);
  if (isFitting(p)) return fittingName(p);
  const mm = (v: number): string => String(Math.round(v * 100) / 100);
  if (p.type === 'bolt') return `${p.head === 'none' ? 'Threaded rod' : 'Bolt'} ${p.size ?? `${mm(p.wideMm)} mm`} × ${mm(p.lengthMm)}`;
  return p.type === 'nut' ? `Nut ${p.size ?? `${mm(p.wideMm)} mm`}` : `Washer ${p.size ?? `${mm(p.innerMm)} mm`}`;
}

/** Where the flat side of a lying bolt is, under its middle. */
export const lyingAt = (p: BoltPart): number => D.print.lyingAt * p.wideMm;
/** Height of the dome of a low head at this distance from its middle: part of a ball, as wide and as high as the head. */
export function domeAt(p: BoltPart, r: number): number {
  const w = p.headMm / 2, R = (w * w + p.headHighMm ** 2) / (2 * p.headHighMm);
  return R - Math.sqrt(Math.max(0, R * R - r * r));
}
/** Heights and widths along a bolt that stands on its head, for the solid and for its size alike. `from` to `end - tip` is the thread; over it a short plain tip as thin as its core, whose rim slopes. `under`: so far over 0 a dome begins, whose middle the key took away. */
export function boltMeasures(p: BoltPart): { t: ThreadShape; plainMm: number; head: number; from: number; end: number; tip: number; slope: number; rod: boolean; under: number } {
  const t = threadShape(p.wideMm, p.pitchMm, -p.roomMm), head = p.head === 'none' ? 0 : p.headHighMm, end = p.head === 'flat' ? p.lengthMm : head + p.lengthMm, from = p.threadMm === null ? head : Math.max(head, end - p.threadMm);
  const tip = Math.min(0.8 * p.pitchMm, (end - from) / 4);
  return { t, plainMm: p.wideMm / 2 - p.roomMm, head, from, end, tip, slope: Math.min(tip, t.inner) / 2, rod: p.head === 'none' && p.threadMm === null, under: p.head === 'button' ? domeAt(p, p.keyMm / 2) : 0 };
}
/** The hollows for the fingers in a round rim. */
export function gripHollows(wideMm: number): { many: number; r: number; at: number } {
  const r = Math.min(1.6, wideMm / 14);
  return { many: Math.max(6, Math.round((Math.PI * wideMm) / 6)), r, at: wideMm / 2 + 0.35 * r };
}

/** Keep the entered dimensions in old files. Resolve unsafe cuts the same way in the editor and both geometry paths. */
export function fitMechanical(p: MechanicalPart): { part: MechanicalPart; note?: string } {
  const changes: string[] = [];
  const up = (x: number): number => Math.ceil(x * 1000 - 1e-8) / 1000;
  const down = (x: number): number => -up(-x);
  if (p.type === 'nut') {
    const outer = threadShape(p.wideMm, p.pitchMm, p.roomMm).outer;
    // The entrance flares on both faces. Leave the usual half millimeter at the thread.
    const need = outer + Math.max(0.5, 0.05 + Math.min(p.pitchMm / 4, p.highMm / 10) + 0.01);
    const inside = (width: number): number => {
      if (p.shape !== 'thumb') return width / 2;
      const g = gripHollows(width);
      return g.at - g.r;
    };
    if (inside(p.acrossMm) >= need) return { part: p };
    let lo = p.acrossMm;
    let hi: number = D.limits.acrossMm[1];
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (inside(mid) < need) lo = mid;
      else hi = mid;
    }
    const acrossMm = up(hi);
    return { part: { ...p, acrossMm }, note: 'Used a ' + acrossMm + ' mm nut to leave a wall around the thread.' };
  }
  if (p.type !== 'bolt' || p.head === 'none' || !p.keyMm) return { part: p };
  const wall = D.print.keyWallMm, root = Math.sqrt(3);
  let { headHighMm, keyMm, keyDeepMm } = p;
  const headMm = Math.max(p.headMm, up(p.wideMm + 0.5));
  const radius = headMm / 2;
  // Leave a floor below the socket and keep the hex corners inside the taper.
  headHighMm = Math.max(headHighMm, 0.5 + wall);
  if (p.head === 'button') headHighMm = Math.min(radius, headHighMm);
  const flat = p.head === 'flat';
  const lengthMm = flat ? Math.max(p.lengthMm, up(headHighMm + p.pitchMm)) : p.lengthMm;
  const slope = flat ? (radius - p.wideMm / 2) / headHighMm : 0;
  const rim = radius - (p.head === 'socket' ? 0.4 : 0);
  const maxKey = Math.min(root * (rim - wall - slope * 0.5), p.lying ? 2 * (lyingAt(p) - wall / 2) : Infinity);
  keyMm = Math.min(keyMm, down(maxKey));
  const limit = slope > 0 ? (radius - keyMm / root - wall) / slope : Infinity;
  // A narrow key may extend into a flat bolt if even the root of the thread surrounds it.
  const core = threadShape(p.wideMm, p.pitchMm, -p.roomMm).inner;
  const through = flat && keyMm / root + wall <= core;
  const depth = through ? Math.min(headHighMm + lengthMm / 2, lengthMm - Math.min(0.8 * p.pitchMm, (lengthMm - headHighMm) / 4) - wall) : headHighMm - wall;
  keyDeepMm = Math.min(keyDeepMm, down(Math.min(depth, limit < headHighMm ? limit : Infinity)));
  if (p.head === 'button') {
    // All six corners must enter the dome before the floor of the key opening.
    const dome = { ...p, headHighMm };
    const R = (radius ** 2 + headHighMm ** 2) / (2 * headHighMm);
    const height = headHighMm - wall - 0.011;
    keyMm = Math.min(keyMm, down(root * Math.sqrt(height * (2 * R - height))));
    keyDeepMm = Math.max(0.5, keyDeepMm, up(domeAt(dome, keyMm / root) + 0.01));
  }
  if (lengthMm !== p.lengthMm) changes.push('bolt length ' + lengthMm);
  if (headMm !== p.headMm) changes.push('head width ' + headMm);
  if (headHighMm !== p.headHighMm) changes.push('head height ' + headHighMm);
  if (keyMm !== p.keyMm) changes.push('key width ' + keyMm);
  if (keyDeepMm !== p.keyDeepMm) changes.push('key depth ' + keyDeepMm);
  return changes.length ? { part: { ...p, headMm, lengthMm, headHighMm, keyMm, keyDeepMm }, note: 'Used ' + changes.join(' mm and ') + (p.head === 'button' && p.headHighMm > radius ? ' mm to keep the dome within its width.' : ' mm to keep the key opening inside the head.') } : { part: p };
}

const TAU = 2 * Math.PI, ROUND = 720;
/** The corners of a hexagon, two flat sides across X: a lying bolt stands on one of them. */
const hexRing = (flats: number): [number, number][] => Array.from({ length: 6 }, (_, i) => [(flats / Math.sqrt(3)) * Math.cos((TAU * (i + 0.5)) / 6), (flats / Math.sqrt(3)) * Math.sin((TAU * (i + 0.5)) / 6)]);
/**
 * Points that reach as far out as the part does on every side, to 0.0001 mm: its size in any position follows from them at once, where
 * asking the solid takes seconds for a thread.
 */
export function mechPoints(raw: MechanicalPart): Vec3[] {
  const p = fitMechanical(raw).part;
  if (p.type === 'gear') return gearPoints(p);
  if (isFitting(p)) return fittingPoints(p);
  const lying = p.type === 'bolt' && p.lying, low = lying ? lyingAt(p) : Infinity, out: Vec3[] = [];
  const add = (x: number, y: number, z: number): void => { if (x <= low + 1e-9) out.push([x, y, z]); };
  const at = (r: number, a: number, z: number): void => add(r * Math.cos(a), r * Math.sin(a), z);
  /** Where the flat side cuts a line. */
  const cut = (a: readonly [number, number], b: readonly [number, number], z: number): void => { if ((a[0] - low) * (b[0] - low) < 0) add(low, a[1] + ((low - a[0]) / (b[0] - a[0])) * (b[1] - a[1]), z); };
  const circle = (r: number, z: number): void => { for (let i = 0; i < ROUND; i++) at(r, (TAU * i) / ROUND, z); if (r > low) for (const s of [-1, 1]) add(low, s * Math.sqrt(r * r - low * low), z); };
  const ring = (points: readonly (readonly [number, number])[], z: number): void => points.forEach((q, i) => { add(q[0], q[1], z); cut(q, points[(i + 1) % points.length]!, z); });
  const shape = (kind: 'hex' | 'square' | 'thumb', wide: number, z: number): void => {
    const h = wide / 2;
    if (kind === 'hex') ring(hexRing(wide), z);
    else if (kind === 'square') ring([[-h, -h], [h, -h], [h, h], [-h, h]], z);
    else {
      const g = gripHollows(wide), half = Math.acos((h * h + g.at * g.at - g.r * g.r) / (2 * h * g.at)), step = TAU / g.many;
      const rim: [number, number][] = [];
      for (let i = 0; i < g.many; i++) for (let k = 0; k <= 60; k++) { const a = (i - 0.5) * step + half + ((step - 2 * half) * k) / 60; rim.push([h * Math.cos(a), h * Math.sin(a)]); }
      ring(rim, z);
    }
  };
  if (p.type === 'washer') for (const z of [0, p.highMm]) circle(p.outerMm / 2, z);
  else if (p.type === 'nut') for (const z of [0, p.highMm]) shape(p.shape, p.acrossMm, z);
  else {
    const { t, plainMm, head, from, end, tip, slope, rod } = boltMeasures(p), w = p.headMm / 2, start = rod ? tip : from, stop = end - tip, P = p.pitchMm;
    circle(t.inner, end - slope); circle(t.inner - slope, end);
    if (rod) { circle(t.inner - slope, 0); circle(t.inner, slope); }
    if (from > head + 1e-6) { circle(plainMm, head); circle(plainMm, from); }
    if (p.head === 'hex' || p.head === 'thumb') for (const z of [0, head]) shape(p.head, p.headMm, z);
    else if (p.head === 'socket') { circle(w - 0.4, 0); circle(w, 0.4); circle(w, head); }
    else if (p.head === 'flat') { circle(w, 0); circle(p.wideMm / 2, head); }
    else if (p.head === 'button') {
      // From the corners of the key outward the dome is whole; nearer it begins at the sides of the key.
      const key = hexRing(p.keyMm), least = p.keyMm / Math.sqrt(3), on = (x: number, y: number): void => { const z = domeAt(p, Math.hypot(x, y)); add(x, y, z); };
      for (let i = 0; i <= 90; i++) { const r = least + ((w - least) * i) / 90; circle(r, domeAt(p, r)); }
      key.forEach((a, i) => { const b = key[(i + 1) % 6]!; for (let k = 0; k <= 60; k++) on(a[0] + ((b[0] - a[0]) * k) / 60, a[1] + ((b[1] - a[1]) * k) / 60); });
    }
    // The ridge of the first and the last turn, along both its edges; those between reach no further.
    const edge = (z: number, side: number): void => at(t.outer, TAU * ((z - start) / P + (side * t.crest) / 2), z), most = Math.min(P, stop - start);
    for (let i = 0; i <= ROUND; i++) for (const z of [start + (most * i) / ROUND, stop - (most * i) / ROUND]) for (const side of [-1, 1]) edge(z, side);
    for (const z of [start, stop]) for (let i = 0; i <= 60; i++) edge(z, (2 * i) / 60 - 1);
    // Where the ridge runs into the flat side.
    if (t.outer > low) for (const s of [-1, 1]) for (const side of [-1, 1]) {
      const first = (s * Math.acos(low / t.outer)) / TAU - (side * t.crest) / 2, zs = Array.from({ length: Math.ceil((stop - start) / P) + 2 }, (_, k) => start + P * (first + k)).filter((z) => z >= start && z <= stop);
      for (const z of [zs[0], zs[zs.length - 1]]) if (z !== undefined) add(low, s * Math.sqrt(t.outer ** 2 - low ** 2), z);
    }
  }
  if (!lying) { const under = p.type === 'bolt' ? boltMeasures(p).under : 0; return under ? out.map(([x, y, z]) => [x, y, z - under]) : out; }
  // On its side: what was up looks along X, and the flat side lies on the plate.
  const long = boltMeasures(p).end;
  return out.map(([x, y, z]) => [z - long / 2, y, low - x]);
}
/** Space it takes, mm, and where the middle of that is. */
export function mechBox(p: MechanicalPart): { size: Vec3; middle: Vec3 } {
  const at = mechPoints(p), ends = [0, 1, 2].map((d) => { let lo = Infinity, hi = -Infinity; for (const q of at) { lo = Math.min(lo, q[d]!); hi = Math.max(hi, q[d]!); } return [lo, hi] as const; });
  return { size: ends.map(([lo, hi]) => hi - lo) as Vec3, middle: ends.map(([lo, hi]) => (lo + hi) / 2) as Vec3 };
}
export const mechSize = (p: MechanicalPart): Vec3 => mechBox(p).size;

const num = (v: unknown, [lo, hi]: readonly [number, number]): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const L = D.limits, say = (what: string, [lo, hi]: readonly [number, number]): string => `${what} can be ${lo} to ${hi} mm.`;
/** What is wrong with it, in words for a person where it can be typed; null when nothing is. */
export function validateMechanical(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return 'A mechanical part is invalid.';
  const p = raw as MechanicalPart;
  if (p.type === 'gear') return validateGear(p);
  if (isFitting(p)) return validateFitting(p);
  if (p.size !== null && !(p.type === 'washer' ? BOLT_SIZES : THREAD_SIZES as readonly BoltSize[]).includes(p.size)) return 'A mechanical part is invalid.';
  if (p.type === 'washer') {
    if (!num(p.innerMm, [1, 149])) return say('The hole', [1, 149]);
    if (!num(p.outerMm, L.acrossMm) || p.outerMm < p.innerMm + 1) return 'The washer must be at least 1 mm wider than its hole.';
    return num(p.highMm, L.highMm) ? null : say('The height', L.highMm);
  }
  if (p.type !== 'bolt' && p.type !== 'nut') return 'A mechanical part is invalid.';
  if (!num(p.wideMm, L.wideMm)) return say('The thread', L.wideMm);
  if (!num(p.pitchMm, L.pitchMm) || p.pitchMm > p.wideMm / 3) return 'The pitch can be 0.35 to 8 mm, and at most a third of the width.';
  if (!num(p.roomMm, L.roomMm)) return say('The room', L.roomMm);
  const loose = roomFault(p.wideMm, p.pitchMm, p.roomMm);
  if (loose) return loose;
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

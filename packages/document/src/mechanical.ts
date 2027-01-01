/**
 * Holes for metal hardware (W-86, docs/design/MECHANICAL.md): what one is, its numbers, and its shape as a profile that is turned about the
 * line the screw goes along. The kernel cuts it out of exact parts, the cutting library out of opened models, and the view draws it, all from
 * the same profile. A hole keeps the numbers it was made with; the names (M3, close) are what they were chosen by.
 */
import { vec3, type Vec3 } from '@charm-studio/core';
import { BEARING_SIZES, boltDefaults, fittingDefaults as F, HARDWARE_SIZES, INSERT_SIZES, mechanicalDefaults as D, THREAD_SIZES, type BearingSize, type HardwareSize, type InsertSize } from '@charm-studio/defaults';
import { faceAxes } from './faceFrame';
import { roomFault, threadShape, type ThreadShape } from './thread';

export const HOLE_TYPES = ['insert', 'through', 'countersunk', 'counterbored', 'nut', 'tapped', 'threaded', 'bearing'] as const;
export type HoleType = (typeof HOLE_TYPES)[number];
export const HOLE_LABELS: Record<HoleType, string> = {
  insert: 'Metal insert',
  through: 'Screw hole',
  countersunk: 'Flat head',
  counterbored: 'Round head',
  nut: 'Nut pocket',
  tapped: 'Screw cuts in',
  threaded: 'Threaded hole',
  bearing: 'Ball bearing',
};

/** A screw, or a ball bearing by its number. */
export type HoleSize = HardwareSize | BearingSize;
const isBearing = (size: HoleSize): size is BearingSize => (BEARING_SIZES as readonly string[]).includes(size);
/** The sizes each kind comes in. */
export const HOLE_SIZES: Record<HoleType, readonly HoleSize[]> = { insert: INSERT_SIZES, through: HARDWARE_SIZES, countersunk: HARDWARE_SIZES, counterbored: HARDWARE_SIZES, nut: HARDWARE_SIZES, tapped: INSERT_SIZES, threaded: THREAD_SIZES, bearing: BEARING_SIZES };
/** The insert of a size; the largest there is for a size without one, so that another kind of hole can still remember a length. */
export function insertOf(size: HoleSize, length?: number) {
  const key = (INSERT_SIZES as readonly HoleSize[]).includes(size) ? size as InsertSize : 'M6';
  const standard = D.inserts[key];
  return length === standard.lengths[1] ? { ...standard, ...D.shortInserts[key] } : { ...standard, maker: 'ruthex' };
}

/** What a hole is chosen by. */
export interface HoleChoice {
  type: HoleType;
  size: HoleSize;
  /** How much room the screw has where it goes through; a bearing: whether it is pressed in. */
  fit: 'close' | 'normal';
  /** Length of the insert, mm: one of the size's list. Others leave it as it is. */
  insertMm: number;
  nut: 'hex' | 'square';
  /** The nut goes in from the clicked face, or slides in from the side under it. */
  nutFrom: 'face' | 'side';
}

/** The numbers a hole is made with, mm. */
export interface HoleNumbers {
  holeMm: number;
  /** From the clicked face. Null: through everything. */
  depthMm: number | null;
  /** Width of the head, of the nut across its flats, or of the bearing; 0 without one. */
  topMm: number;
  /** Depth of the head, or thickness of the nut; a flat head's follows from its slope. */
  topDeepMm: number;
  /** The slope round the mouth. */
  leadMm: number;
  /** Full angle by which a hole that ends in the part gets narrower. */
  taperDeg: number;
  /** A nut from the side: how far under the face its slot begins. */
  atMm: number;
  /** A printed thread only: its pitch, and how far its flanks stand back for printing. `holeMm` is the width of the bolt then. */
  pitchMm?: number;
  roomMm?: number;
}

export interface HardwareHole extends HoleChoice, HoleNumbers {
  /** Its numbers were typed: they stay when the size's own would be others. */
  own: boolean;
  /** On the face it was put on and the way that face looks there, in the part's own coordinates. */
  point: Vec3;
  normal: Vec3;
  turnDeg: number;
}

const round = (v: number): number => Math.round(v * 1000) / 1000;
const wideOf = (size: HardwareSize): number => Number(size.slice(1));

/** The numbers a choice stands for. */
export function holeNumbers(c: HoleChoice): HoleNumbers {
  if (isBearing(c.size)) {
    // The ledge under it touches only its outer ring, and the shaft goes through beyond.
    const { inner, outer, high } = F.bearings[c.size];
    return { holeMm: round(outer - 2 * F.print.shoulder * (outer - inner)), depthMm: null, topMm: round(outer + F.print.seatRoomMm[c.fit]), topDeepMm: high, leadMm: F.print.seatLeadMm, taperDeg: 0, atMm: 0 };
  }
  const size: HardwareSize = c.size, { print: p } = D, plain: HoleNumbers = { holeMm: D.through[size][c.fit], depthMm: null, topMm: 0, topDeepMm: 0, leadMm: 0, taperDeg: 0, atMm: 0 };
  switch (c.type) {
    case 'insert':
      return { ...plain, holeMm: insertOf(size, c.insertMm).hole, depthMm: round(c.insertMm + p.insertPitches * D.pitch[size]), leadMm: p.leadMm };
    case 'bearing':
    case 'through':
      return plain;
    case 'countersunk':
      return { ...plain, topMm: D.heads[size].flat.wide };
    case 'counterbored': {
      const { wide, high } = D.heads[size].socket;
      return { ...plain, topMm: round(wide + p.headRoomMm), topDeepMm: round(high + p.headDeepMm) };
    }
    case 'nut': {
      const { flats, high } = D.nuts[size][c.nut] ?? D.nuts[size].hex;
      return { ...plain, topMm: round(flats + p.nutRoomMm), topDeepMm: round(high + p.nutDeepMm), atMm: c.nutFrom === 'side' ? p.slotAtMm : 0 };
    }
    case 'threaded':
      return { ...plain, holeMm: wideOf(size), pitchMm: D.pitch[size], roomMm: boltDefaults.print.nutRoomMm };
    case 'tapped': {
      const wide = wideOf(size);
      return { ...plain, holeMm: Math.round((wide - 1.0825 * D.pitch[size] + p.tapRoomMm) * 100) / 100, depthMm: round(p.tapDeep * wide), leadMm: p.leadMm };
    }
  }
}

export const firstChoice = (type: HoleType, size: HoleSize = type === 'bearing' ? F.bearing : HOLE_SIZES[type].includes(D.size) ? D.size : boltDefaults.size): HoleChoice => ({ type, size, fit: 'normal', insertMm: insertOf(size).lengths[0]!, nut: 'hex', nutFrom: 'face' });

/** Another choice, with an insert length that size has. Its own numbers follow unless they were typed and only the way of the nut or such changed. */
export function chosen(from: HoleChoice & Partial<HoleNumbers>, patch: Partial<HoleChoice>): HoleChoice & HoleNumbers {
  const { type, size, fit, insertMm, nut, nutFrom } = { ...from, ...patch }, list = insertOf(size).lengths;
  // The long one stays the long one, the short one the short one.
  const next: HoleChoice = { type, size, fit, insertMm: (size === from.size || patch.insertMm !== undefined) && list.includes(insertMm) ? insertMm : list[Math.max(0, insertOf(from.size).lengths.indexOf(insertMm))] ?? list[0]!, nut: !isBearing(size) && D.nuts[size][nut] ? nut : 'hex', nutFrom };
  const numbers = holeNumbers(next);
  if (type === 'bearing' && from.type === type && patch.fit && Object.keys(patch).length === 1) {
    numbers.holeMm = from.holeMm ?? numbers.holeMm;
    numbers.depthMm = from.depthMm ?? null;
    numbers.topDeepMm = from.topDeepMm ?? numbers.topDeepMm;
    numbers.leadMm = from.leadMm ?? numbers.leadMm;
    numbers.taperDeg = from.taperDeg ?? numbers.taperDeg;
    numbers.atMm = from.atMm ?? numbers.atMm;
  }
  return { ...next, ...numbers };
}

/** Least wall this hole wants beside it, mm: what the makers of inserts ask for, or what prints well. */
export const wallWanted = (h: HoleChoice): number => (h.type === 'insert' ? insertOf(h.size, h.insertMm).wall : D.print.wallMm);
/** The next smaller size, if there is one. */
export const smaller = (size: HoleSize, type: HoleType = 'through'): HoleSize | null => HOLE_SIZES[type][HOLE_SIZES[type].indexOf(size) - 1] ?? null;

/** `x`: the way a nut slides out; `n`: out of the part. */
export function holeFrame(h: Pick<HardwareHole, 'normal' | 'turnDeg'>): { x: Vec3; y: Vec3; n: Vec3 } {
  const { x, y, n } = faceAxes(h.normal), a = (h.turnDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: vec3.add(vec3.scale(x, c), vec3.scale(y, s)), y: vec3.add(vec3.scale(x, -s), vec3.scale(y, c)), n };
}

/** How deep what holds the head, the nut or the bearing begins, from the face; 0 where nothing rests on anything. */
export const seatDeep = (h: HardwareHole): number => (h.type === 'countersunk' ? sinkDeep(h) : h.type === 'counterbored' || h.type === 'bearing' ? h.topDeepMm : h.type === 'nut' ? h.topDeepMm + h.atMm : 0);
/** What rests on it. */
export const seated = (type: HoleType): string => (type === 'nut' ? 'nut' : type === 'bearing' ? 'bearing' : 'head');
/** How far under the face a flat head reaches. */
export const sinkDeep = (h: Pick<HardwareHole, 'topMm' | 'holeMm'>): number => Math.max(0, (h.topMm - h.holeMm) / 2 / Math.tan((D.sinkDeg * Math.PI) / 360));

/**
 * The round part of the hole: radius and height over the face, from the axis at the top round to the axis at the bottom. `up`: so far it
 * reaches out of the face. `reach`: how deep a hole through everything goes.
 */
export function holeProfile(h: HoleChoice & HoleNumbers, up: number, reach: number): [number, number][] {
  const r = h.holeMm / 2, deep = h.depthMm ?? reach, t = h.topMm / 2, out: [number, number][] = [];
  if (h.type === 'threaded') {
    // A mouth that opens a little, a step on which the thread begins, and the core, a hair narrower than the thread that is cut after it.
    const { wide, step, stepDeep, core } = threadMouth(h)!;
    return [[0, up], [wide, up], [wide, 0], [step, -stepDeep], [core, -stepDeep], [core, -deep], [0, -deep]];
  }
  if (h.type === 'countersunk' && t > r) out.push([t, up], [t, 0], [r, -sinkDeep(h)]);
  else if (h.type === 'bearing' && t > r) out.push([t + h.leadMm, up], [t + h.leadMm, 0], [t, -h.leadMm], [t, -h.topDeepMm], [r, -h.topDeepMm]);
  else if (h.type === 'counterbored' && t > r) out.push([t, up], [t, -h.topDeepMm], [r, -h.topDeepMm]);
  else if (h.leadMm > 0) out.push([r + h.leadMm, up], [r + h.leadMm, 0], [r, -h.leadMm]);
  else out.push([r, up]);
  const low = out[out.length - 1]![1], end = h.depthMm === null ? r : r - Math.tan((h.taperDeg * Math.PI) / 360) * (deep + low);
  return [[0, up], ...out, [end, -deep], [0, -deep]];
}

/** The thread in a threaded hole; null in every other. */
export const holeThread = (h: HoleChoice & HoleNumbers): ThreadShape | null => (h.type === 'threaded' ? threadShape(h.holeMm, h.pitchMm!, h.roomMm!) : null);

/** The mouth of a threaded hole: how wide it is at the face, and the step under it, half a turn deep, where the thread begins. */
export function threadMouth(h: HoleChoice & HoleNumbers): { wide: number; step: number; stepDeep: number; core: number } | null {
  const t = holeThread(h), P = h.pitchMm ?? 0;
  return t && { wide: t.outer + 0.05 + P / 4, step: t.outer + 0.05, stepDeep: P / 2, core: t.inner - 0.03 };
}

/** Where a nut goes: its outline across the axis, and from which height to which. Null without a nut. `x` is the way it slides out. */
export function nutShape(h: HoleChoice & HoleNumbers, up: number, slotMm: number): { ring: [number, number][]; top: number; bottom: number } | null {
  if (h.type !== 'nut') return null;
  const s = h.topMm / 2, side = h.nutFrom === 'side', e = s / Math.cos(Math.PI / 6), hex: [number, number][] = Array.from({ length: 6 }, (_, i) => [e * Math.cos((i * Math.PI) / 3), e * Math.sin((i * Math.PI) / 3)]);
  const nut: [number, number][] = h.nut === 'hex' ? hex : [[s, -s], [s, s], [-s, s], [-s, -s]];
  // The slot is as wide as the nut across its flats, and its closed end has the nut's own shape.
  const ring: [number, number][] = !side ? nut : h.nut === 'hex' ? [[slotMm, -s], [slotMm, s], hex[2]!, hex[3]!, hex[4]!] : [[slotMm, -s], [slotMm, s], [-s, s], [-s, -s]];
  return { ring, top: side ? -h.atMm : up, bottom: side ? -h.atMm - h.topDeepMm : -h.topDeepMm };
}

/** Widest radius at the face, and anywhere. */
export const mouthMm = (h: HoleChoice & HoleNumbers): number => (h.type === 'nut' ? (h.nutFrom === 'face' ? h.topMm / 2 / Math.cos(h.nut === 'hex' ? Math.PI / 6 : Math.PI / 4) : h.holeMm / 2) : Math.max(h.topMm + (h.type === 'bearing' ? 2 * h.leadMm : 0), h.holeMm + 2 * h.leadMm + (h.type === 'threaded' ? 0.2 : 0)) / 2);

const num = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const vec = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((x) => num(x, -1e6, 1e6));

/** Structure and numbers of a hole from any source, in words for a person where they can be typed. */
export function validateHole(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return 'A hole is invalid.';
  const h = raw as HardwareHole, { holeMm, depthMm, topMm, taperDeg } = D.limits;
  if (!HOLE_TYPES.includes(h.type) || !HOLE_SIZES[h.type].includes(h.size) || !['close', 'normal'].includes(h.fit) || !['hex', 'square'].includes(h.nut) || !['face', 'side'].includes(h.nutFrom) || typeof h.own !== 'boolean') return 'A hole is invalid.';
  if (!num(h.insertMm, 0.5, 100) || !vec(h.point) || !vec(h.normal) || !(Math.abs(Math.hypot(...h.normal) - 1) < 1e-3) || !num(h.turnDeg, -360, 360)) return 'A hole is invalid.';
  if (!num(h.holeMm, holeMm[0], holeMm[1])) return `The hole can be ${holeMm[0]} to ${holeMm[1]} mm wide.`;
  if (h.depthMm !== null && !num(h.depthMm, depthMm[0], depthMm[1])) return `The hole can be ${depthMm[0]} to ${depthMm[1]} mm deep.`;
  if (h.type === 'threaded') {
    const { pitchMm: p, roomMm: q } = h, L = boltDefaults.limits;
    if (!num(p, L.pitchMm[0], L.pitchMm[1]) || p! > h.holeMm / 3) return `The pitch can be ${L.pitchMm[0]} to ${L.pitchMm[1]} mm, and at most a third of the width.`;
    const loose = num(q, L.roomMm[0], L.roomMm[1]) ? roomFault(h.holeMm, p!, q!) : `The room can be ${L.roomMm[0]} to ${L.roomMm[1]} mm.`;
    if (loose) return loose;
    if (h.depthMm !== null && h.depthMm < 2 * p!) return 'The hole must be deeper than two turns of the thread.';
  }
  if (!num(h.leadMm, 0, 5) || !num(h.taperDeg, taperDeg[0], taperDeg[1]) || !num(h.atMm, 0, depthMm[1])) return 'A hole is invalid.';
  const what = seated(h.type);
  if (['countersunk', 'counterbored', 'nut', 'bearing'].includes(h.type)) {
    if (!num(h.topMm, topMm[0], topMm[1]) || h.topMm <= h.holeMm) return `The ${what} must be wider than the hole, and at most ${topMm[1]} mm.`;
    if (h.type !== 'countersunk' && !num(h.topDeepMm, 0.1, depthMm[1])) return `The ${what} needs a depth.`;
    if (h.type === 'bearing' && h.leadMm >= h.topDeepMm) return 'A hole is invalid.';
    if (h.type === 'nut' && h.nutFrom === 'side' && h.atMm <= 0) return 'The slot for the nut must begin under the face.';
  } else if (!num(h.topMm, 0, topMm[1]) || !num(h.topDeepMm, 0, depthMm[1])) return 'A hole is invalid.';
  if (h.depthMm !== null) {
    const top = h.type === 'countersunk' ? sinkDeep(h) : h.type === 'insert' || h.type === 'tapped' || h.type === 'through' ? h.leadMm : h.topDeepMm + (h.type === 'nut' ? h.atMm : 0);
    if (h.depthMm <= top) return `The hole must be deeper than ${Math.round(top * 10) / 10} mm.`;
    if (h.holeMm / 2 - Math.tan((h.taperDeg * Math.PI) / 360) * h.depthMm < 0.1) return 'The hole gets too narrow at its end. Use less slope or less depth.';
  }
  return null;
}

/** Only what belongs to a hole, for a design. */
export const plainHole = (h: HardwareHole): HardwareHole => ({ type: h.type, size: h.size, fit: h.fit, insertMm: h.insertMm, nut: h.nut, nutFrom: h.nutFrom, holeMm: h.holeMm, depthMm: h.depthMm, topMm: h.topMm, topDeepMm: h.topDeepMm, leadMm: h.leadMm, taperDeg: h.taperDeg, atMm: h.atMm, ...(h.type === 'threaded' && { pitchMm: h.pitchMm!, roomMm: h.roomMm! }), own: h.own, point: [...h.point], normal: [...h.normal], turnDeg: h.turnDeg });

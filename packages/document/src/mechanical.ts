/**
 * Holes for metal hardware (W-86, docs/design/MECHANICAL.md): what one is, its numbers, and its shape as a profile that is turned about the
 * line the screw goes along. The kernel cuts it out of exact parts, the cutting library out of opened models, and the view draws it, all from
 * the same profile. A hole keeps the numbers it was made with; the names (M3, close) are what they were chosen by.
 */
import { vec3, type Vec3 } from '@charm-studio/core';
import { HARDWARE_SIZES, mechanicalDefaults as D, type HardwareSize } from '@charm-studio/defaults';
import { faceAxes } from './faceFrame';

export const HOLE_TYPES = ['insert', 'through', 'countersunk', 'counterbored', 'nut', 'tapped'] as const;
export type HoleType = (typeof HOLE_TYPES)[number];
export const HOLE_LABELS: Record<HoleType, string> = {
  insert: 'Metal insert',
  through: 'Screw hole',
  countersunk: 'Flat head',
  counterbored: 'Round head',
  nut: 'Nut pocket',
  tapped: 'Screw cuts in',
};

/** What a hole is chosen by. */
export interface HoleChoice {
  type: HoleType;
  size: HardwareSize;
  /** How much room the screw has where it goes through. */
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
  /** Width of the head, or of the nut across its flats; 0 without one. */
  topMm: number;
  /** Depth of the head, or thickness of the nut; a flat head's follows from its slope. */
  topDeepMm: number;
  /** The slope round the mouth. */
  leadMm: number;
  /** Full angle by which a hole that ends in the part gets narrower. */
  taperDeg: number;
  /** A nut from the side: how far under the face its slot begins. */
  atMm: number;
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

/** The numbers a choice stands for. */
export function holeNumbers(c: HoleChoice): HoleNumbers {
  const { print: p } = D, plain: HoleNumbers = { holeMm: D.through[c.size][c.fit], depthMm: null, topMm: 0, topDeepMm: 0, leadMm: 0, taperDeg: 0, atMm: 0 };
  switch (c.type) {
    case 'insert':
      return { ...plain, holeMm: D.inserts[c.size].hole, depthMm: round(c.insertMm + p.insertPitches * D.pitch[c.size]), leadMm: p.leadMm };
    case 'through':
      return plain;
    case 'countersunk':
      return { ...plain, topMm: D.heads[c.size].flat.wide };
    case 'counterbored': {
      const { wide, high } = D.heads[c.size].socket;
      return { ...plain, topMm: round(wide + p.headRoomMm), topDeepMm: round(high + p.headDeepMm) };
    }
    case 'nut': {
      const { flats, high } = D.nuts[c.size][c.nut];
      return { ...plain, topMm: round(flats + p.nutRoomMm), topDeepMm: round(high + p.nutDeepMm), atMm: c.nutFrom === 'side' ? p.slotAtMm : 0 };
    }
    case 'tapped': {
      const wide = Number(c.size.slice(1));
      return { ...plain, holeMm: Math.round((wide - 1.0825 * D.pitch[c.size] + p.tapRoomMm) * 100) / 100, depthMm: round(p.tapDeep * wide), leadMm: p.leadMm };
    }
  }
}

export const firstChoice = (type: HoleType, size: HardwareSize = D.size): HoleChoice => ({ type, size, fit: 'normal', insertMm: D.inserts[size].lengths[0]!, nut: 'hex', nutFrom: 'face' });

/** Another choice, with an insert length that size has. Its own numbers follow unless they were typed and only the way of the nut or such changed. */
export function chosen(from: HoleChoice, patch: Partial<HoleChoice>): HoleChoice & HoleNumbers {
  const { type, size, fit, insertMm, nut, nutFrom } = { ...from, ...patch }, list = D.inserts[size].lengths;
  // The long one stays the long one, the short one the short one.
  const next: HoleChoice = { type, size, fit, insertMm: list.includes(insertMm) ? insertMm : list[Math.max(0, D.inserts[from.size].lengths.indexOf(insertMm))] ?? list[0]!, nut, nutFrom };
  return { ...next, ...holeNumbers(next) };
}

/** Least wall this hole wants beside it, mm: what the makers of inserts ask for, or what prints well. */
export const wallWanted = (h: HoleChoice): number => (h.type === 'insert' ? D.inserts[h.size].wall : D.print.wallMm);
/** The next smaller size, if there is one. */
export const smaller = (size: HardwareSize): HardwareSize | null => HARDWARE_SIZES[HARDWARE_SIZES.indexOf(size) - 1] ?? null;

/** `x`: the way a nut slides out; `n`: out of the part. */
export function holeFrame(h: Pick<HardwareHole, 'normal' | 'turnDeg'>): { x: Vec3; y: Vec3; n: Vec3 } {
  const { x, y, n } = faceAxes(h.normal), a = (h.turnDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: vec3.add(vec3.scale(x, c), vec3.scale(y, s)), y: vec3.add(vec3.scale(x, -s), vec3.scale(y, c)), n };
}

/** How far under the face a flat head reaches. */
export const sinkDeep = (h: Pick<HardwareHole, 'topMm' | 'holeMm'>): number => Math.max(0, (h.topMm - h.holeMm) / 2 / Math.tan((D.sinkDeg * Math.PI) / 360));

/**
 * The round part of the hole: radius and height over the face, from the axis at the top round to the axis at the bottom. `up`: so far it
 * reaches out of the face. `reach`: how deep a hole through everything goes.
 */
export function holeProfile(h: HoleChoice & HoleNumbers, up: number, reach: number): [number, number][] {
  const r = h.holeMm / 2, deep = h.depthMm ?? reach, t = h.topMm / 2, out: [number, number][] = [];
  if (h.type === 'countersunk' && t > r) out.push([t, up], [t, 0], [r, -sinkDeep(h)]);
  else if (h.type === 'counterbored' && t > r) out.push([t, up], [t, -h.topDeepMm], [r, -h.topDeepMm]);
  else if (h.leadMm > 0) out.push([r + h.leadMm, up], [r + h.leadMm, 0], [r, -h.leadMm]);
  else out.push([r, up]);
  const low = out[out.length - 1]![1], end = h.depthMm === null ? r : r - Math.tan((h.taperDeg * Math.PI) / 360) * (deep + low);
  return [[0, up], ...out, [end, -deep], [0, -deep]];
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
export const mouthMm = (h: HoleChoice & HoleNumbers): number => (h.type === 'nut' ? (h.nutFrom === 'face' ? h.topMm / 2 / Math.cos(h.nut === 'hex' ? Math.PI / 6 : Math.PI / 4) : h.holeMm / 2) : Math.max(h.topMm, h.holeMm + 2 * h.leadMm) / 2);

const num = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const vec = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((x) => num(x, -1e6, 1e6));

/** Structure and numbers of a hole from any source, in words for a person where they can be typed. */
export function validateHole(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return 'A hole is invalid.';
  const h = raw as HardwareHole, { holeMm, depthMm, topMm, taperDeg } = D.limits;
  if (!HOLE_TYPES.includes(h.type) || !HARDWARE_SIZES.includes(h.size) || !['close', 'normal'].includes(h.fit) || !['hex', 'square'].includes(h.nut) || !['face', 'side'].includes(h.nutFrom) || typeof h.own !== 'boolean') return 'A hole is invalid.';
  if (!num(h.insertMm, 0.5, 100) || !vec(h.point) || !vec(h.normal) || !(Math.abs(Math.hypot(...h.normal) - 1) < 1e-3) || !num(h.turnDeg, -360, 360)) return 'A hole is invalid.';
  if (!num(h.holeMm, holeMm[0], holeMm[1])) return `The hole can be ${holeMm[0]} to ${holeMm[1]} mm wide.`;
  if (h.depthMm !== null && !num(h.depthMm, depthMm[0], depthMm[1])) return `The hole can be ${depthMm[0]} to ${depthMm[1]} mm deep.`;
  if (!num(h.leadMm, 0, 5) || !num(h.taperDeg, taperDeg[0], taperDeg[1]) || !num(h.atMm, 0, depthMm[1])) return 'A hole is invalid.';
  if (['countersunk', 'counterbored', 'nut'].includes(h.type)) {
    if (!num(h.topMm, topMm[0], topMm[1]) || h.topMm <= h.holeMm) return `The ${h.type === 'nut' ? 'nut' : 'head'} must be wider than the hole, and at most ${topMm[1]} mm.`;
    if (h.type !== 'countersunk' && !num(h.topDeepMm, 0.1, depthMm[1])) return `The ${h.type === 'nut' ? 'nut' : 'head'} needs a depth.`;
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
export const plainHole = (h: HardwareHole): HardwareHole => ({ type: h.type, size: h.size, fit: h.fit, insertMm: h.insertMm, nut: h.nut, nutFrom: h.nutFrom, holeMm: h.holeMm, depthMm: h.depthMm, topMm: h.topMm, topDeepMm: h.topDeepMm, leadMm: h.leadMm, taperDeg: h.taperDeg, atMm: h.atMm, own: h.own, point: [...h.point], normal: [...h.normal], turnDeg: h.turnDeg });

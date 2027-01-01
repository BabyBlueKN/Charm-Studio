/**
 * Screw posts, knobs and hinges (W-86, docs/design/MECHANICAL.md): what each is and its measures, one description for the solid and for its size.
 * Their holes for screws are the holes that can also be put into a part.
 */
import type { Vec3 } from '@charm-studio/core';
import { BOLT_SIZES, boltDefaults, fittingDefaults as F, gearDefaults as G, INSERT_SIZES, mechanicalDefaults as D, SHAFTS, type HardwareSize, type HingePin } from '@charm-studio/defaults';
import { holeFor } from './gears';
import { chosen, firstChoice, insertOf, mouthMm, sinkDeep, validateHole, type HoleChoice, type HoleNumbers } from './mechanical';

export type Bore = HoleChoice & HoleNumbers;
export type PostHold = 'insert' | 'tapped' | 'through';
export interface PostPart {
  type: 'post';
  /** From its top down. */
  hole: Bore;
  wideMm: number;
  highMm: number;
  ribs: 0 | 3 | 4;
  ribMm: number;
  /** How far a rib reaches out at the foot, and how high it begins. */
  ribOutMm: number;
  ribHighMm: number;
}
export type KnobHold = 'insert' | 'nut' | 'shaft';
export interface KnobPart {
  type: 'knob';
  shape: 'star' | 'round';
  wideMm: number;
  highMm: number;
  /** What stands on it, round the hole; 0 high: nothing. */
  neckMm: number;
  neckHighMm: number;
  /** For a screw, from the neck down. Null: for a shaft. */
  hole: Bore | null;
  shaft: { holeMm: number; /** From the flat side to the round one; 0: a round shaft. */ flatMm: number; deepMm: number } | null;
}
export interface HingePart {
  type: 'hinge';
  /** Which half: the one with a knuckle at each end, or the one that goes between. */
  half: 'outer' | 'inner';
  longMm: number;
  leafMm: number;
  thickMm: number;
  /** Of both halves together, odd. */
  knuckles: number;
  /** The hole for the pin, and the wall round it. */
  pinMm: number;
  wallMm: number;
  /** For the screws in the leaf; null: none. */
  hole: Bore | null;
}
export type FittingPart = PostPart | KnobPart | HingePart;
export const isFitting = (p: { type: string }): p is FittingPart => p.type === 'post' || p.type === 'knob' || p.type === 'hinge';

const round = (v: number): number => Math.round(v * 100) / 100, TAU = 2 * Math.PI;
export const bore = (type: HoleChoice['type'], size: HardwareSize): Bore => chosen(firstChoice(type, size), {});

// Posts ------------------------------------------------------------------------------------------------------------------------------------
export const POST_HOLDS: Record<PostHold, string> = { insert: 'Metal insert', tapped: 'Screw cuts in', through: 'Spacer' };
export const postSizes = (hold: PostHold): readonly HardwareSize[] => (hold === 'through' ? BOLT_SIZES : INSERT_SIZES);
/** The post for a hole: its wall as the design guides say, and high enough for the screw. */
export function postFor(hole: Bore, keep: Partial<Pick<PostPart, 'highMm' | 'ribs'>> = {}): PostPart {
  const P = F.post, size = hole.size as HardwareSize, screw = Number(size.slice(1));
  const wideMm = round(hole.type === 'insert' ? P.insertWide * insertOf(size, hole.insertMm).outer : hole.type === 'tapped' ? hole.holeMm + 2 * P.threadWall * screw : boltDefaults.washers[size as keyof typeof boltDefaults.washers].outer);
  const highMm = Math.max(keep.highMm ?? P.highMm, hole.depthMm === null ? 0 : Math.ceil(hole.depthMm + D.print.floorMm)), ribs = keep.ribs ?? (hole.type === 'through' ? 0 : P.ribs);
  return { type: 'post', hole, wideMm, highMm, ribs, ribMm: round(Math.max(F.print.ribMm, (P.rib * (wideMm - hole.holeMm)) / 2)), ribOutMm: round(P.ribOut * wideMm), ribHighMm: round(P.ribHigh * highMm) };
}
export const postOf = (hold: PostHold = 'insert', size: HardwareSize = D.size, keep: Partial<Pick<PostPart, 'highMm' | 'ribs'>> = {}): PostPart => postFor(bore(hold, postSizes(hold).includes(size) ? size : D.size), keep);
/** Where the middle of a rib begins: inside the wall, so that its flat end does not stand off the round post. */
export const ribStart = (p: PostPart): number => Math.sqrt((p.wideMm / 2) ** 2 - (p.ribMm / 2) ** 2) - Math.min(0.3, (p.wideMm - p.hole.holeMm) / 8);

// Knobs ------------------------------------------------------------------------------------------------------------------------------------
export const KNOB_HOLDS: Record<KnobHold, string> = { insert: 'Metal insert', nut: 'Nut', shaft: 'Shaft' };
export const knobHold = (p: KnobPart): KnobHold => (p.hole ? (p.hole.type === 'nut' ? 'nut' : 'insert') : 'shaft');
/** What holds the knob, and a neck that is wide and high enough for it. */
export function knobFor(p: Omit<KnobPart, 'hole' | 'shaft'>, held: { hole: Bore } | { shaftMm: number; flat: boolean }): KnobPart {
  const hole = 'hole' in held ? { ...held.hole, ...(held.hole.type === 'nut' && { depthMm: round(Math.min(p.highMm + p.neckHighMm - 2, held.hole.topDeepMm + 10)) }) } : null, s = 'hole' in held ? null : holeFor(held.flat ? 'flat' : 'round', held.shaftMm);
  // A neck as high as the hole is deep, less what the knob itself gives.
  const neckHighMm = Math.max(p.neckHighMm, hole?.depthMm ? round(hole.depthMm + D.print.floorMm - p.highMm) : 0), need = 2 * (hole ? mouthMm(hole) + (hole.type === 'insert' ? insertOf(hole.size, hole.insertMm).wall : 2) : s!.holeMm / 2 + 3);
  return { ...p, neckHighMm, neckMm: Math.min(p.wideMm - 4, Math.max(p.neckMm, Math.ceil(need))), hole, shaft: s && { holeMm: s.holeMm, flatMm: held && 'flat' in held && held.flat ? s.flatMm : 0, deepMm: round(Math.min(p.highMm + p.neckHighMm - 2, 12)) } };
}
export function knobOf(shape: KnobPart['shape'] = 'star', hold: KnobHold = 'insert', size: HardwareSize = 'M4'): KnobPart {
  const { wideMm, highMm, neckMm, neckHighMm } = F.knob;
  return knobFor({ type: 'knob', shape, wideMm, highMm, neckMm, neckHighMm }, hold === 'shaft' ? { shaftMm: 6, flat: true } : { hole: bore(hold, size) });
}
export const knobShaftMm = (p: KnobPart): number => (p.shaft ? round(p.shaft.holeMm - G.print.holeRoomMm) : SHAFTS[3]);
/** The rim: arcs outward and arcs inward that run into each other. `lobe` and `gap` are their radii, `at` and `gapAt` how far their middles are from the knob's. */
export function knobRim(p: KnobPart): { many: number; lobe: number; at: number; gap: number; gapAt: number } {
  const R = p.wideMm / 2, star = p.shape === 'star', many = star ? F.knob.lobes : Math.max(8, Math.round((TAU * R) / F.knob.fineMm)), half = Math.PI / many;
  const step = (TAU * R) / many, lobe = star ? 0.27 * R : 0.3 * step, gap = star ? 0.36 * R : 0.42 * step, at = R - lobe;
  return { many, lobe, at, gap, gapAt: at * Math.cos(half) + Math.sqrt((lobe + gap) ** 2 - (at * Math.sin(half)) ** 2) };
}
/** The rim as arcs, each through a point in its middle; `inset`: so far within it all round. */
export function knobArcs(p: KnobPart, inset = 0): { from: [number, number]; mid: [number, number]; to: [number, number] }[] {
  const { many, lobe, at, gap, gapAt } = knobRim(p), half = Math.PI / many, l = lobe - inset, g = gap + inset, pol = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)];
  // Where a lobe and the gap after it touch, seen from the lobe at angle 0.
  const [gx, gy] = pol(gapAt, half), w = Math.atan2(gy, gx - at), tx = at + l * Math.cos(w), ty = l * Math.sin(w), tr = Math.hypot(tx, ty), ta = Math.atan2(ty, tx);
  return Array.from({ length: many }, (_, i) => i * 2 * half).flatMap((a) => [
    { from: pol(tr, a - ta), mid: pol(at + l, a), to: pol(tr, a + ta) },
    { from: pol(tr, a + ta), mid: pol(gapAt - g, a + half), to: pol(tr, a + 2 * half - ta) },
  ]);
}

// Hinges -----------------------------------------------------------------------------------------------------------------------------------
export const pinHoleMm = (pin: HingePin): number => (pin === '1.75' ? 1.75 + F.print.pinRoomMm : D.through[pin].normal);
export const pinOf = (p: HingePart): HingePin | null => (['1.75', 'M3', 'M4', 'M5'] as const).find((q) => Math.abs(pinHoleMm(q) - p.pinMm) < 1e-6) ?? null;
export function hingeOf(keep: Partial<Omit<HingePart, 'type'>> = {}): HingePart {
  const H = F.hinge;
  return { type: 'hinge', half: 'outer', longMm: H.longMm, leafMm: H.leafMm, thickMm: H.thickMm, knuckles: H.knuckles, pinMm: pinHoleMm(H.pin), wallMm: H.wallMm, hole: bore('countersunk', H.screw), ...keep };
}
export interface HingeMeasures {
  /** Of a knuckle, round the pin. It lies on the plate, so the pin is so high over it too. */
  r: number;
  /** Where the leaf begins beside a knuckle of the other half. */
  edge: number;
  /** Along the pin: from and to, one for each knuckle of this half. */
  own: [number, number][];
  /** The same for the gaps in the leaf, where the other half's are. */
  other: [number, number][];
  screws: [number, number][];
}
/** The pin runs along Y over X 0; the leaf lies on the plate toward X. */
export function hingeMeasures(p: HingePart): HingeMeasures {
  const r = p.pinMm / 2 + p.wallMm, step = p.longMm / p.knuckles, k = F.print.kneeMm, own: [number, number][] = [], other: [number, number][] = [], outer = p.half === 'outer';
  for (let i = 0; i < p.knuckles; i++) {
    const a = -p.longMm / 2 + i * step, b = a + step, first = i === 0, last = i === p.knuckles - 1;
    // Half the room goes to each side of every place where two knuckles meet.
    if ((i % 2 === 0) === outer) own.push([a + (first ? 0 : k / 2), b - (last ? 0 : k / 2)]);
    else other.push([first ? a : a - k / 2, last ? b : b + k / 2]);
  }
  const edge = r + F.print.foldMm, many = p.hole ? Math.max(2, Math.round(p.longMm / 25)) : 0, x = (edge + p.leafMm) / 2;
  return { r, edge, own, other, screws: Array.from({ length: many }, (_, i) => [x, p.longMm * ((i + 0.5) / many - 0.5)]) };
}

// All --------------------------------------------------------------------------------------------------------------------------------------
export function fittingName(p: FittingPart): string {
  if (p.type === 'post') return `${p.hole.type === 'through' ? 'Spacer' : 'Screw post'} ${p.hole.size} × ${round(p.highMm)}`;
  return p.type === 'knob' ? `Knob${p.hole ? ` ${p.hole.size}` : ''}` : 'Hinge';
}
const ROUND = 720;
/** Points that reach as far out as the part does on every side. */
export function fittingPoints(p: FittingPart): Vec3[] {
  const out: Vec3[] = [], circle = (r: number, z: number): void => { for (let i = 0; i < ROUND; i++) out.push([r * Math.cos((TAU * i) / ROUND), r * Math.sin((TAU * i) / ROUND), z]); };
  if (p.type === 'post') {
    circle(p.wideMm / 2, 0); circle(p.wideMm / 2, p.highMm);
    for (let i = 0; i < p.ribs; i++) { const a = (TAU * i) / p.ribs, x = p.wideMm / 2 + p.ribOutMm; for (const y of [-p.ribMm / 2, p.ribMm / 2]) for (const z of [0, RIB_EDGE_MM]) out.push([x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]); }
  } else if (p.type === 'knob') {
    const { many, lobe, at } = knobRim(p), e = F.print.edgeMm, top = p.highMm + p.neckHighMm;
    // The rim goes furthest out on its lobes.
    for (const [q, zs] of [[lobe, [e, p.highMm - e]], [lobe - e, [0, p.highMm]]] as const) for (const z of zs) for (let i = 0; i < many; i++) for (let j = -90; j <= 90; j++) { const a = (TAU * i) / many, b = a + (j * Math.PI) / 180; out.push([at * Math.cos(a) + q * Math.cos(b), at * Math.sin(a) + q * Math.sin(b), z]); }
    if (p.neckHighMm > 0) circle(p.neckMm / 2, top);
  } else {
    const { r, own } = hingeMeasures(p), h = p.longMm / 2;
    for (const y of [-h, h]) for (const z of [0, p.thickMm]) out.push([p.leafMm, y, z]);
    // The half that goes between is as long as the other at its leaf.
    for (const [a, b] of own) for (const y of [a, b]) for (let i = 0; i < ROUND; i++) out.push([r * Math.cos((TAU * i) / ROUND), y, r + r * Math.sin((TAU * i) / ROUND)]);
  }
  return out;
}
/** The foot of a rib ends upright, so high: a sharp edge would not print. */
export const RIB_EDGE_MM = 0.6;

const num = (v: unknown, [lo, hi]: readonly [number, number]): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi, L = F.limits;
const say = (what: string, [lo, hi]: readonly [number, number]): string => `${what} can be ${lo} to ${hi} mm.`, BAD = 'A mechanical part is invalid.';
/** A hole of a part of its own is one of these kinds, and has no place of its own. */
function wrongBore(h: unknown, kinds: readonly string[]): string | null {
  if (typeof h !== 'object' || h === null || !kinds.includes((h as Bore).type)) return BAD;
  return validateHole({ own: false, point: [0, 0, 0], normal: [0, 0, 1], turnDeg: 0, ...h });
}
export function validateFitting(p: FittingPart): string | null {
  if (p.type === 'post') {
    const wrong = wrongBore(p.hole, ['insert', 'tapped', 'through']);
    if (wrong) return wrong;
    if (!num(p.wideMm, L.wideMm)) return say('The post', L.wideMm);
    if (p.wideMm < 2 * mouthMm(p.hole) + 1.6) return `The post must be at least ${round(2 * mouthMm(p.hole) + 1.6)} mm wide, or its wall is too thin.`;
    if (!num(p.highMm, L.highMm)) return say('The height', L.highMm);
    if (p.hole.depthMm !== null && p.highMm < p.hole.depthMm + D.print.floorMm - 1e-6) return `The post must be at least ${round(p.hole.depthMm + D.print.floorMm)} mm high for this hole.`;
    if (![0, 3, 4].includes(p.ribs)) return BAD;
    if (!num(p.ribMm, L.ribMm) || p.ribMm > p.wideMm / 2) return `A rib can be ${L.ribMm[0]} mm to half as thick as the post is wide.`;
    if (!num(p.ribOutMm, [1, 100])) return say('A rib', [1, 100]);
    return num(p.ribHighMm, [RIB_EDGE_MM + 0.4, p.highMm]) ? null : 'The ribs can be as high as the post, and at least 1 mm.';
  }
  if (p.type === 'knob') {
    if (!['star', 'round'].includes(p.shape)) return BAD;
    if (!num(p.wideMm, [12, L.wideMm[1]])) return say('The knob', [12, L.wideMm[1]]);
    if (!num(p.highMm, [3, 100])) return say('The height', [3, 100]);
    if (!num(p.neckHighMm, [0, 100])) return say('The neck', [0, 100]);
    const { gapAt, gap } = knobRim(p), waist = 2 * (gapAt - gap) - 2 * F.print.edgeMm;
    if (p.neckHighMm > 0 && (!num(p.neckMm, L.neckMm) || p.neckMm > waist)) return `The neck can be at most ${Math.floor(waist * 10) / 10} mm wide on this knob.`;
    const full = p.highMm + p.neckHighMm, body = p.neckHighMm > 0 ? p.neckMm : waist;
    if (!!p.hole === !!p.shaft) return BAD;
    if (p.hole) {
      const wrong = wrongBore(p.hole, ['insert', 'nut']);
      if (wrong) return wrong;
      if (p.hole.type === 'nut' && p.hole.nutFrom !== 'face') return BAD;
      if (body < 2 * mouthMm(p.hole) + 1.6) return `The neck must be at least ${round(2 * mouthMm(p.hole) + 1.6)} mm wide for this ${p.hole.type === 'nut' ? 'nut' : 'insert'}.`;
      return p.hole.depthMm !== null && p.hole.depthMm > full - D.print.floorMm + 1e-6 ? `The knob must be at least ${round(p.hole.depthMm + D.print.floorMm)} mm high with its neck, for this hole.` : null;
    }
    const s = p.shaft!;
    if (!num(s.holeMm, G.limits.holeMm) || !(s.flatMm === 0 || (num(s.flatMm, [s.holeMm / 2, s.holeMm])))) return 'The hole for the shaft is invalid.';
    if (body < s.holeMm + 1.6) return `The neck must be at least ${round(s.holeMm + 1.6)} mm wide for this shaft.`;
    return num(s.deepMm, [2, full - D.print.floorMm]) ? null : `The hole for the shaft can be 2 to ${round(full - D.print.floorMm)} mm deep.`;
  }
  if (!['outer', 'inner'].includes(p.half) || !Number.isInteger(p.knuckles)) return BAD;
  if (!num(p.knuckles, L.knuckles) || p.knuckles % 2 === 0) return 'A hinge has 3, 5, 7 or another odd number of knuckles, up to 15.';
  if (!num(p.longMm, L.longMm) || p.longMm / p.knuckles < 4) return `The hinge must be at least ${4 * p.knuckles} mm long for ${p.knuckles} knuckles, and at most ${L.longMm[1]}.`;
  if (!num(p.pinMm, L.pinMm)) return say('The hole for the pin', L.pinMm);
  if (!num(p.wallMm, [1, 20])) return say('The wall round the pin', [1, 20]);
  const { r, edge, screws } = hingeMeasures(p);
  if (!num(p.thickMm, L.thickMm) || p.thickMm > r) return `The leaf can be ${L.thickMm[0]} to ${Math.floor(r * 10) / 10} mm thick, or the hinge does not close.`;
  if (!num(p.leafMm, L.leafMm) || p.leafMm < edge + 3) return `The leaf must be ${Math.ceil(edge + 3)} to ${L.leafMm[1]} mm wide.`;
  if (!p.hole) return null;
  const wrong = wrongBore(p.hole, ['countersunk', 'through']);
  if (wrong) return wrong;
  const m = mouthMm(p.hole) + 0.8;
  if (screws[0]![0] - m < edge || p.longMm / screws.length < 2 * m) return 'The leaf is too small for these screws. Make it larger, or use smaller screws.';
  return p.hole.type === 'countersunk' && sinkDeep(p.hole) > p.thickMm - 0.4 ? 'The leaf is too thin for these screw heads.' : null;
}

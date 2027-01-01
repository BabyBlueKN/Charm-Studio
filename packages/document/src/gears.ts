/**
 * Gears (W-86, docs/design/MECHANICAL.md): what a gear, a ring with teeth inside and a rack are, and the one description of their outline, for
 * the exact solid, the tests and the preview. The teeth are those a rack of ISO 53 leaves when it rolls along the gear: true involutes, and at
 * their feet the curve its rounded corners cut. Slanted teeth keep the module and the pressure angle square to the tooth.
 */
import { gearDefaults as G, type Shaft } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { chosen, firstChoice } from './mechanical';

export type GearForm = 'wheel' | 'ring' | 'rack';
export type GearSlant = 'straight' | 'slanted' | 'arrow';
export type GearHole = 'none' | 'round' | 'flat' | 'key';
export interface GearPart {
  type: 'gear';
  form: GearForm;
  moduleMm: number;
  teeth: number;
  angleDeg: number;
  /** So many modules the teeth stand further out than usual. */
  shift: number;
  /** Thickness, along the shaft. */
  wideMm: number;
  slant: GearSlant;
  slantDeg: number;
  /** Which way slanted teeth lean; two wheels need opposite ones. */
  lean: 1 | -1;
  /** Each side of each tooth stands back so far, for printing. */
  roomMm: number;
  /** For the shaft of a wheel. Widths are those of the hole, its room for printing counted in. */
  hole: GearHole;
  holeMm: number;
  /** From the flat side to the round one across from it. */
  flatMm: number;
  keyMm: number;
  /** How far the groove goes into the gear, from the round hole. */
  keyDeepMm: number;
  /** A round collar on top of a wheel; 0 high: none. */
  hubMm: number;
  hubHighMm: number;
  /** A hole through one side of the collar, for a screw that holds the shaft; 0: none. */
  screwMm: number;
  /** Outside the teeth of a ring, or behind those of a rack. */
  rimMm: number;
}
export const GEAR_FORMS: Record<GearForm, string> = { wheel: 'Wheel', ring: 'Ring', rack: 'Straight bar' };
export const GEAR_SLANTS: Record<GearSlant, string> = { straight: 'Straight', slanted: 'Slanted', arrow: 'Arrow' };
export const GEAR_HOLES: Record<GearHole, string> = { none: 'None', round: 'Round', flat: 'Flat side', key: 'With key' };

const DEG = Math.PI / 180;
const round = (v: number, to = 1000): number => Math.round(v * to) / to;
/** What decides how thin the feet of teeth get, besides how many there are. */
type Lean = Pick<GearPart, 'angleDeg' | 'slant' | 'slantDeg'>;
const PLAIN: Lean = { angleDeg: G.rack.angleDeg, slant: 'straight', slantDeg: 0 };
/** So thin a cut into the feet counts as none, in modules. */
const WHOLE = 0.02;
/** How deep the straight side of the rack goes under its middle line, in modules, and how much of that each tooth of the wheel gives room for: KHK, "Addendum modification and undercut", with the rounded corner of the rack counted. */
function rootOf({ angleDeg, slant, slantDeg }: Lean): { deep: number; each: number } {
  const beta = slant === 'straight' ? 0 : slantDeg * DEG, alpha = Math.atan(Math.tan(angleDeg * DEG) / Math.cos(beta));
  // A steep rack has no place for the whole rounding (`footCurve`).
  const fillet = Math.min(G.rack.fillet, (Math.PI / 4 / Math.cos(beta) - G.rack.under * Math.tan(alpha)) / (1 / Math.cos(alpha) - Math.tan(alpha)));
  return { deep: G.rack.under - fillet * (1 - Math.sin(alpha)), each: Math.sin(alpha) ** 2 / (2 * Math.cos(beta)) };
}
/** Teeth of a small wheel move outward by this many modules, so that their feet stay whole. */
export function shiftFor(teeth: number, lean: Lean = PLAIN): number { const { deep, each } = rootOf(lean), need = deep - teeth * each; return need <= WHOLE ? 0 : round(need); }
/** The same for any gear: a ring is made for the largest wheel that goes in it, a bar needs none. */
export const usualShift = (p: Lean & Pick<GearPart, 'form' | 'teeth'>): number => (p.form === 'rack' ? 0 : shiftFor(p.form === 'ring' ? p.teeth - G.ringMore : p.teeth, p));
/** A hole for this shaft. */
export function holeFor(hole: GearHole, shaftMm: number): Pick<GearPart, 'hole' | 'holeMm' | 'flatMm' | 'keyMm' | 'keyDeepMm'> {
  const room = G.print.holeRoomMm, k = G.keys.find((q) => shaftMm > q.over && shaftMm <= q.to), kind = hole === 'key' && !k ? 'round' : hole, holeMm = round(shaftMm + room);
  return { hole: kind, holeMm, flatMm: round(shaftMm * (1 - G.flatShare) + room), keyMm: k ? round(k.wide + room) : 0, keyDeepMm: k ? k.hub : 0 };
}
export const shaftHasKey = (shaftMm: number): boolean => G.keys.some((q) => shaftMm > q.over && shaftMm <= q.to);
/** The shaft this hole was made for. */
export const shaftOf = (p: GearPart): number => round(p.holeMm - G.print.holeRoomMm);
/** The collar with a screw: wide enough for the screw to hold in. */
export function hubFor(p: GearPart, on: boolean): Pick<GearPart, 'hubMm' | 'hubHighMm' | 'screwMm'> {
  return on ? { hubMm: round(p.holeMm + (p.hole === 'key' ? 2 * p.keyDeepMm : 0) + 10), hubHighMm: 7, screwMm: chosen(firstChoice('tapped', G.lockingScrew), {}).holeMm } : { hubMm: 0, hubHighMm: 0, screwMm: 0 };
}

export function gearOf(form: GearForm = 'wheel', keep: Partial<Omit<GearPart, 'type' | 'form'>> = {}): GearPart {
  const teeth = keep.teeth ?? (form === 'ring' ? 40 : form === 'rack' ? 12 : G.teeth), lean: Lean = { ...PLAIN, slantDeg: G.slantDeg.slanted, ...(keep.angleDeg !== undefined && { angleDeg: keep.angleDeg }), ...(keep.slant && { slant: keep.slant }), ...(keep.slantDeg !== undefined && { slantDeg: keep.slantDeg }) };
  return {
    type: 'gear', form, moduleMm: G.module, teeth, angleDeg: G.rack.angleDeg, shift: usualShift({ form, teeth, ...lean }), wideMm: G.wideMm, slant: 'straight', slantDeg: G.slantDeg.slanted, lean: 1, roomMm: G.print.roomMm,
    ...(form === 'wheel' ? holeFor('round', G.shaft satisfies Shaft) : { hole: 'none', holeMm: round(G.shaft + G.print.holeRoomMm), flatMm: 0, keyMm: 0, keyDeepMm: 0 }), hubMm: 0, hubHighMm: 0, screwMm: 0, rimMm: G.rimMm, ...keep,
  };
}
export const gearName = (p: GearPart): string => `${p.form === 'wheel' ? 'Gear' : p.form === 'ring' ? 'Ring gear' : 'Toothed bar'}, ${p.teeth} teeth`;

type P2 = [number, number];
export interface GearMeasures {
  /** Module and pressure angle seen along the shaft. */
  m: number; alpha: number;
  /** Lean of the teeth, radians. */
  beta: number;
  /** Radii: where it rolls, the base of the involutes, the tips and the feet. */
  pitch: number; base: number; tip: number; foot: number;
  /** Turn from the bottom to the top, or to the middle for arrows, in radians. */
  twist: number;
}
export const inv = (a: number): number => Math.tan(a) - a;
/** Along the line that unrolls from the base circle: how far a place at this radius is from where it leaves the circle. Even steps of it follow an involute best. */
export const rolled = (g: Pick<GearMeasures, 'base'>, r: number): number => Math.sqrt(Math.max(0, r * r - g.base * g.base));

/** Half the width of the gap between two teeth of a wheel, as an angle, where the sides are involutes. `out`: +1 for a wheel whose teeth stand back, -1 for the gaps of a ring, which are wider. */
function gapAngle(p: GearPart, g: Pick<GearMeasures, 'm' | 'alpha' | 'beta' | 'pitch' | 'base'>, room: number): (r: number) => number {
  // The rack's tooth is wider by the room on both sides; that lies square to the tooth, so along the pitch line it is more.
  const s = (Math.PI * g.m) / 4 + sideways(p, g, room) - p.shift * p.moduleMm * Math.tan(g.alpha);
  return (r) => s / g.pitch + inv(Math.acos(Math.min(1, g.base / r))) - inv(g.alpha);
}
/** Room square to a tooth's side, seen along the pitch line across the shaft. */
const sideways = (p: GearPart, g: Pick<GearMeasures, 'beta'>, room: number): number => room / (Math.cos(p.angleDeg * DEG) * Math.cos(g.beta));

export function gearMeasures(p: GearPart): GearMeasures {
  const beta = p.slant === 'straight' ? 0 : p.slantDeg * DEG, n = p.moduleMm, m = n / Math.cos(beta), alpha = Math.atan(Math.tan(p.angleDeg * DEG) / Math.cos(beta)), pitch = (p.teeth * m) / 2, base = pitch * Math.cos(alpha);
  const twist = p.form === 'rack' ? 0 : (p.lean * Math.tan(beta) * (p.slant === 'arrow' ? p.wideMm / 2 : p.wideMm)) / pitch, g = { m, alpha, beta, pitch, base, twist };
  if (p.form === 'rack') return { ...g, tip: n * G.rack.over, foot: -n * G.rack.under };
  if (p.form === 'ring') {
    // Its teeth end where the feet of the smallest wheel it takes begin to be involutes; longer ones would dig into them.
    const { deep, each } = rootOf(p), small = Math.max(G.limits.teeth[0], (deep - p.shift) / each), far = ((p.teeth - small) * m * Math.sin(alpha)) / 2;
    return { ...g, tip: Math.max(pitch + (p.shift - G.rack.over) * n, Math.hypot(base, far)), foot: pitch + (p.shift + G.rack.under) * n };
  }
  const gap = gapAngle(p, g, p.roomMm), thick = (r: number): number => 2 * r * (Math.PI / p.teeth - gap(r)), least = G.tipShare * n, full = pitch + (G.rack.over + p.shift) * n;
  let tip = full;
  if (thick(full) < least) { let lo = Math.max(base, pitch), hi = full; for (let i = 0; i < 50; i++) { const r = (lo + hi) / 2; if (thick(r) < least) hi = r; else lo = r; } tip = lo; }
  return { ...g, tip, foot: pitch + (p.shift - G.rack.under) * n };
}

/** A piece of the outline: straight, an arc through `via`, or a curve with two handles. */
export type OutlinePiece = { to: P2; via?: P2; c1?: P2; c2?: P2 };
export interface Outline { at: P2; pieces: OutlinePiece[] }
const polar = (r: number, a: number): P2 => [r * Math.cos(a), r * Math.sin(a)];
/** A curve as pieces of equal length that follow it in place and direction at `parts + 1` places. */
function along(f: (t: number) => P2, a: number, b: number, parts: number): OutlinePiece[] {
  const N = 240, e = (b - a) / N, long = [0], far = (u: P2, v: P2): number => Math.hypot(v[0] - u[0], v[1] - u[1]);
  for (let i = 1, u = f(a); i <= N; i++) { const v = f(a + i * e); long.push(long[i - 1]! + far(u, v)); u = v; }
  const each = long[N]! / parts, at = (l: number): number => { let i = 1; while (i < N && long[i]! < l) i++; return a + (i - 1 + (l - long[i - 1]!) / (long[i]! - long[i - 1]!)) * e; };
  // The direction there, with a handle a third as long as the piece.
  const way = (t: number): P2 => { const u = f(Math.max(a, t - 1e-3 * e)), v = f(Math.min(b, t + 1e-3 * e)), l = (3 * far(u, v)) / each; return [(v[0] - u[0]) / l, (v[1] - u[1]) / l]; };
  const ts = Array.from({ length: parts + 1 }, (_, i) => (i === 0 ? a : i === parts ? b : at(i * each)));
  return ts.slice(1).map((t, i) => { const A = f(ts[i]!), B = f(t), u = way(ts[i]!), v = way(t); return { to: B, c1: [A[0] + u[0], A[1] + u[1]], c2: [B[0] - v[0], B[1] - v[1]] }; });
}
/** An involute as pieces, for the way it unrolled from the base circle: along that it is all but a cubic, also at the circle, where it bends sharply. */
function unrolled(f: (l: number) => P2, a: number, b: number, parts: number): OutlinePiece[] {
  const h = (b - a) / parts, e = 1e-4 * h, third = (l: number): P2 => { const u = f(l - e), v = f(l + e); return [((v[0] - u[0]) * h) / (6 * e), ((v[1] - u[1]) * h) / (6 * e)]; };
  return Array.from({ length: parts }, (_, i) => { const A = f(a + i * h), B = f(a + (i + 1) * h), u = third(a + i * h), v = third(a + (i + 1) * h); return { to: B, c1: [A[0] + u[0], A[1] + u[1]], c2: [B[0] - v[0], B[1] - v[1]] }; });
}
/**
 * The rounded corner of the rack, rolled along the wheel: place on the curve it cuts at the foot, for the lean of the line on which it cuts. It
 * begins upright, at the bottom of the gap, and ends where the straight side of the rack takes over (`to`). In the frame of a gap in the middle of X.
 */
function footCurve(p: GearPart, g: GearMeasures): { f: (lean: number) => P2; to: number; deep: number } {
  const n = p.moduleMm, s = (Math.PI * g.m) / 4 + sideways(p, g, p.roomMm), tan = Math.tan(g.alpha), cos = Math.cos(g.alpha);
  // The middle of the corner: so far under the middle line of the rack, and beside the middle of its tooth. A steep rack has no place for the whole rounding.
  let rho = G.rack.fillet * n;
  const at = (q: number): number => s + (q - G.rack.under * n) * tan - q / cos;
  if (at(rho) < 0) rho = (s - G.rack.under * n * tan) / (1 / cos - tan);
  const h = rho - G.rack.under * n, x = at(rho), d = -(p.shift * n + h);
  // The rack touches where a line from the pitch point through the middle of the corner leaves it.
  const f = (lean: number): P2 => { const cx = d * Math.tan(lean), u = cx - x, l = Math.hypot(cx, d), qx = cx + (rho * cx) / l, qy = g.pitch - d - (rho * d) / l, a = u / g.pitch; return [qx * Math.sin(a) + qy * Math.cos(a), -(qx * Math.cos(a) - qy * Math.sin(a))]; };
  return { f, to: Math.PI / 2 - g.alpha, deep: d + rho * Math.sin(g.alpha) };
}
/** Whether the feet of the teeth are cut thinner than their sides: too few teeth for how far out they stand. */
export function gearUndercut(p: GearPart): boolean {
  if (p.form !== 'wheel') return false;
  const g = gearMeasures(p);
  return footCurve(p, g).deep > g.pitch * Math.sin(g.alpha) ** 2 + (WHOLE + 1e-3) * p.moduleMm;
}

/** Half the gap between two teeth at each radius, as an angle, from its bottom to the tips; and where the involute begins, along the line on which gears push. */
export function gearGap(p: GearPart, g: GearMeasures): { at: [number, number][]; from: number } {
  if (p.form === 'ring') { const gap = gapAngle(p, g, -p.roomMm); return { at: Array.from({ length: 41 }, (_, i) => { const r = g.tip + ((g.foot - g.tip) * i) / 40; return [r, Math.PI / p.teeth - gap(r)]; }), from: rolled(g, g.tip) }; }
  const s = gapSide(p, g, PARTS), points = outlinePoints({ at: polar(g.foot, -s.bottom), pieces: s.pieces }, 16);
  return { at: points.map((q) => [Math.hypot(...q), -Math.atan2(q[1], q[0])]), from: rolled(g, Math.hypot(...s.meets)) };
}
/** One side of a gap of a wheel, from the middle of its bottom to the tip, in the frame of a gap in the middle of X; the other side is its mirror image. */
function gapSide(p: GearPart, g: GearMeasures, parts: number): { bottom: number; pieces: OutlinePiece[]; tip: number; meets: P2 } {
  const gap = gapAngle(p, g, p.roomMm), foot = footCurve(p, g), flank = (l: number): P2 => { const r = Math.hypot(g.base, l); return polar(r, -gap(r)); };
  // Where the curve of the foot meets the involute: at its end, or before that when it cut into the side.
  const off = (u: number): number => { const q = foot.f(u), r = Math.hypot(q[0], q[1]); return r <= g.base ? 1 : -Math.atan2(q[1], q[0]) - gap(r); };
  let end = foot.to;
  if (foot.deep > g.pitch * Math.sin(g.alpha) ** 2) {
    const N = 400, u = (i: number): number => (foot.to * i) / N;
    // Going out from the bottom the foot is wider than the side, until they cross.
    let i = 1;
    while (i < N && !(off(u(i)) <= 0)) i++;
    let lo = u(i - 1), hi = u(i);
    for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (off(mid) > 0) lo = mid; else hi = mid; }
    end = (lo + hi) / 2;
  }
  const q = foot.f(end), l0 = Math.max(1e-3 * p.moduleMm, rolled(g, Math.hypot(q[0], q[1]))), start = foot.f(0), pieces = along(foot.f, 0, end, parts), last = pieces[pieces.length - 1]!, sides = unrolled(flank, l0, rolled(g, g.tip), parts - 1);
  last.to = flank(l0);
  return { bottom: -Math.atan2(start[1], start[0]), pieces: [...pieces, ...sides], tip: gap(g.tip), meets: last.to };
}
const turn = (q: P2, a: number): P2 => [q[0] * Math.cos(a) - q[1] * Math.sin(a), q[0] * Math.sin(a) + q[1] * Math.cos(a)];
const flip = (q: P2): P2 => [q[0], -q[1]];
/** The same pieces the other way round. */
function back(at: P2, pieces: OutlinePiece[]): Outline {
  const from = [at, ...pieces.map((q) => q.to)];
  return { at: from[from.length - 1]!, pieces: pieces.map((q, i): OutlinePiece => ({ to: from[i]!, ...(q.via && { via: q.via }), ...(q.c1 && { c1: q.c2!, c2: q.c1 }) })).reverse() };
}
const mapped = (q: OutlinePiece, f: (a: P2) => P2): OutlinePiece => ({ to: f(q.to), ...(q.via && { via: f(q.via) }), ...(q.c1 && { c1: f(q.c1), c2: f(q.c2!) }) });

/** Pieces to the curve of a tooth's foot, and one less to its side: they follow the true curve to 0.002 mm at module 2. */
const PARTS = 3;
/**
 * The outline across the shaft at the bottom. A wheel has a tooth on +X; for a ring this is the empty inside, with a gap for a tooth on +X; a
 * rack looks along +Y with its rolling line on X and a gap in the middle.
 */
export function gearOutline(p: GearPart, parts = PARTS): Outline {
  const g = gearMeasures(p), z = p.teeth, step = (2 * Math.PI) / z;
  if (p.form === 'rack') {
    const n = p.moduleMm, half = (Math.PI * g.m) / 4 - sideways(p, g, p.roomMm), tan = Math.tan(g.alpha), pitch = Math.PI * g.m, start = rackStart(p), bottom = g.foot, rho = Math.min(G.rack.fillet * n, (pitch / 2 - half + bottom * tan) * Math.tan((Math.PI / 2 + g.alpha) / 2) * 0.98), floor = bottom - p.rimMm;
    // Rounding between the bottom and a side: so far from their corner along both.
    const long = rho * Math.tan((Math.PI / 2 - g.alpha) / 2), out: OutlinePiece[] = [];
    let first: P2 | null = null;
    const to = (q: P2, via?: P2): void => { if (!first) first = q; else out.push(via ? { to: q, via } : { to: q }); };
    to([start, floor]);
    to([start, bottom]);
    for (let i = 0; i < z; i++) {
      const c = start + (i + 0.5) * pitch, w = (y: number): number => half - y * tan, up = [Math.sin(g.alpha), Math.cos(g.alpha)] as const, foot = c - w(bottom), mid = (a: 1 | -1): P2 => { const cx = foot - long, cy = bottom + rho, k = (Math.PI / 2 - g.alpha) / 2, x = cx + rho * Math.sin(k), y = cy - rho * Math.cos(k); return a === 1 ? [x, y] : [2 * c - x, y]; };
      to([foot - long, bottom]);
      const on: P2 = [foot + long * up[0], bottom + long * up[1]];
      to(on, mid(1));
      to([c - w(g.tip), g.tip]);
      to([c + w(g.tip), g.tip]);
      to([2 * c - on[0], on[1]]);
      to([2 * c - foot + long, bottom], mid(-1));
    }
    to([start + z * pitch, bottom]);
    to([start + z * pitch, floor]);
    to([start, floor]);
    return back(first!, out);
  }
  const out: OutlinePiece[] = [];
  let at: P2;
  if (p.form === 'ring') {
    // The inside of a ring is a wheel whose teeth fill the gaps of the ring: wider by the room on both sides.
    const gap = gapAngle(p, g, -p.roomMm), tooth = (r: number): number => step / 2 - gap(r), up = unrolled((l) => { const r = Math.hypot(g.base, l); return polar(r, -tooth(r)); }, rolled(g, g.tip), rolled(g, g.foot), parts - 1), a0 = tooth(g.tip), a1 = tooth(g.foot);
    at = polar(g.tip, -a0);
    const down = back(at, up);
    for (let i = 0; i < z; i++) {
      const a = i * step, put = (q: P2): P2 => turn(q, a);
      out.push(...up.map((q) => mapped(q, put)), { via: polar(g.foot, a), to: polar(g.foot, a + a1) }, ...down.pieces.map((q) => mapped(q, (b) => put(flip(b)))), { via: polar(g.tip, a + step / 2), to: polar(g.tip, a + step - a0) });
    }
    return { at, pieces: out };
  }
  const s = gapSide(p, g, parts), low = polar(g.foot, -s.bottom), down = back(low, s.pieces), wide = s.bottom > 1e-5;
  // From the tooth on +X, round against the clock: over its tip, down into the gap, and up again.
  at = polar(g.tip, -(step / 2 - s.tip));
  for (let i = 0; i < z; i++) {
    const tooth = i * step, mid = tooth + step / 2;
    out.push({ via: polar(g.tip, tooth), to: polar(g.tip, tooth + step / 2 - s.tip) });
    out.push(...down.pieces.map((q) => mapped(q, (b) => turn(b, mid))));
    if (wide) out.push({ via: polar(g.foot, mid), to: polar(g.foot, mid + s.bottom) });
    out.push(...s.pieces.map((q) => mapped(q, (b) => turn(flip(b), mid))));
  }
  return { at, pieces: out };
}
/** Left end of a rack: a gap lies on X 0, or for an even number of teeth between the two middle ones. */
const rackStart = (p: GearPart): number => -Math.PI * gearMeasures(p).m * Math.floor(p.teeth / 2);

/** Points on an outline, `each` to a curved piece. */
export function outlinePoints(o: Outline, each = 6): P2[] {
  const out: P2[] = [o.at];
  let a = o.at;
  for (const q of o.pieces) {
    if (q.via) {
      const [cx, cy, r] = circleOf(a, q.via, q.to), from = Math.atan2(a[1] - cy, a[0] - cx), v = Math.atan2(q.via[1] - cy, q.via[0] - cx), to = Math.atan2(q.to[1] - cy, q.to[0] - cx), full = 2 * Math.PI, wrap = (x: number): number => ((x % full) + full) % full;
      const span = wrap(to - from), way = wrap(v - from) <= span ? span : span - full;
      for (let i = 1; i < each; i++) out.push([cx + r * Math.cos(from + (way * i) / each), cy + r * Math.sin(from + (way * i) / each)]);
    } else if (q.c1) {
      for (let i = 1; i < each; i++) { const t = i / each, s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; out.push([0, 1].map((k) => w[0]! * a[k]! + w[1]! * q.c1![k]! + w[2]! * q.c2![k]! + w[3]! * q.to[k]!) as P2); }
    }
    out.push(q.to);
    a = q.to;
  }
  return out;
}
function circleOf(a: P2, b: P2, c: P2): [number, number, number] {
  const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1], d = 2 * (bx * cy - by * cx), u = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d, v = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
  return [a[0] + u, a[1] + v, Math.hypot(u, v)];
}

/** How far a slanted rack leans sideways at this height. */
export function rackLean(p: GearPart, z: number): number {
  const { beta } = gearMeasures(p);
  return p.lean * Math.tan(beta) * (p.slant === 'arrow' ? p.wideMm / 2 - Math.abs(z - p.wideMm / 2) : z);
}
/** Points that reach as far out as the part does, as `mechPoints`. */
export function gearPoints(p: GearPart): Vec3[] {
  const g = gearMeasures(p), out: Vec3[] = [], arrow = p.slant === 'arrow', heights = p.slant === 'straight' ? [0, p.wideMm] : Array.from({ length: 41 }, (_, i) => (p.wideMm * i) / 40);
  if (p.form === 'rack') {
    const all = outlinePoints(gearOutline(p), 4), lo = (k: 0 | 1): number => Math.min(...all.map((q) => q[k])), hi = (k: 0 | 1): number => Math.max(...all.map((q) => q[k]));
    for (const z of arrow ? [0, p.wideMm / 2, p.wideMm] : [0, p.wideMm]) { const x = rackLean(p, z); for (const q of all) if (q[1] === lo(1) || q[1] === hi(1) || q[0] === lo(0) || q[0] === hi(0)) out.push([q[0] + x, q[1], z]); }
    return out;
  }
  const circle = (r: number, z: number): void => { for (let i = 0; i < 720; i++) out.push([...polar(r, (Math.PI * i) / 360), z]); };
  if (p.form === 'ring') { for (const z of [0, p.wideMm]) circle(g.foot + p.rimMm, z); return out; }
  const half = Math.PI / p.teeth - gapAngle(p, g, p.roomMm)(g.tip);
  for (const z of heights) { const a = gearTwist(p, z); for (let i = 0; i < p.teeth; i++) for (let k = -4; k <= 4; k++) out.push([...polar(g.tip, a + (2 * Math.PI * i) / p.teeth + (half * k) / 4), z]); }
  if (p.hubHighMm > 0) circle(p.hubMm / 2, p.wideMm + p.hubHighMm);
  return out;
}

/** How far the outline at this height is turned, radians. */
export function gearTwist(p: GearPart, z: number): number {
  const { twist } = gearMeasures(p);
  return p.slant === 'arrow' ? twist * (1 - Math.abs((2 * z) / p.wideMm - 1)) : (twist * z) / p.wideMm;
}

const num = (v: unknown, [lo, hi]: readonly [number, number]): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const L = G.limits, say = (what: string, [lo, hi]: readonly [number, number], unit = ' mm'): string => `${what} can be ${lo} to ${hi}${unit}.`;
/** From the middle to the corner of the groove for the key, the widest place of the hole; without a groove its radius. */
const holeReach = (p: GearPart): number => (p.hole === 'key' ? Math.hypot(p.holeMm / 2 + p.keyDeepMm, p.keyMm / 2) : p.holeMm / 2);
/** Least plastic between the feet of the teeth and the hole. Slanted feet pass every corner of it on their way up. */
export const minHubMm = (p: GearPart): number => p.hole === 'none' ? 2 : 2 * holeReach(p) + 1.6;
export const gearWall = (p: GearPart): number => (p.hole === 'none' ? Infinity : gearMeasures(p).foot - holeReach(p));
/** How wide it is: across, or along a bar with what its slanted teeth stick out. */
export function gearAcross(p: GearPart): number {
  const g = gearMeasures(p);
  return p.form === 'rack' ? p.teeth * Math.PI * g.m + Math.abs(rackLean(p, p.slant === 'arrow' ? p.wideMm / 2 : p.wideMm)) : 2 * (p.form === 'ring' ? g.foot + p.rimMm : g.tip);
}
/** Width of the bottom between two teeth of a ring: below 0 their sides cross before it. */
const ringBottom = (p: GearPart, g: GearMeasures): number => 2 * g.foot * (Math.PI / p.teeth - gapAngle(p, g, -p.roomMm)(g.foot));
/** Width of the top of a tooth of a wheel, the narrowest place the printer has to make. */
export function gearTop(p: GearPart): number {
  const g = gearMeasures(p);
  return p.form === 'wheel' ? 2 * g.tip * (Math.PI / p.teeth - gapAngle(p, g, p.roomMm)(g.tip)) : p.form === 'ring' ? 2 * g.tip * gapAngle(p, g, -p.roomMm)(g.tip) : 2 * ((Math.PI * g.m) / 4 - sideways(p, g, p.roomMm) - g.tip * Math.tan(g.alpha));
}
/** Whether a nozzle this wide has trouble with the teeth. */
export const gearFine = (p: GearPart, nozzleMm: number): boolean => p.moduleMm < fineFor(nozzleMm) || gearTop(p) < G.print.topLines * nozzleMm;
/** The least tooth size that comes out well with a nozzle. */
export const fineFor = (nozzleMm: number): number => round(G.print.fineLines * nozzleMm, 100);

/** Numbers from `from` outward to both sides, the nearest first. */
export function* outward(from: number, [lo, hi]: readonly [number, number]): Generator<number> {
  const at = Math.min(hi, Math.max(lo, Math.round(from)));
  yield at;
  for (let d = 1; d <= hi - lo; d++) { if (at + d <= hi) yield at + d; if (at - d >= lo) yield at - d; }
}
export const teethOf = (form: GearForm): readonly [number, number] => (form === 'wheel' ? L.teeth : form === 'ring' ? L.ringTeeth : L.rackTeeth);
/** The same gear with another number of teeth: they stand as far out as is usual for that, unless this one had a number of its own. */
export const withTeeth = (p: GearPart, teeth: number): GearPart => ({ ...p, teeth, shift: Math.abs(p.shift - usualShift(p)) < 1e-6 ? usualShift({ ...p, teeth }) : p.shift });
/** What is wrong with it, in words for a person, with the nearest number of teeth that does where that helps; null when nothing is. */
export function validateGear(p: GearPart): string | null {
  const why = gearFault(p);
  if (!why || typeof why === 'string') return why;
  for (const n of outward(p.teeth, teethOf(p.form))) if (!gearFault(withTeeth(p, n))) return `${why[0]} With ${n} teeth it works.`;
  return why[0];
}
/** In a list of its own: what another number of teeth can mend. */
function gearFault(p: GearPart): string | [string] | null {
  const bad = 'A gear is invalid.';
  if (!(p.form in GEAR_FORMS) || !(p.slant in GEAR_SLANTS) || !(p.hole in GEAR_HOLES) || (p.lean !== 1 && p.lean !== -1)) return bad;
  if (![p.holeMm, p.flatMm, p.keyMm, p.keyDeepMm, p.hubMm, p.screwMm].every((v) => num(v, [0, 1000]))) return bad;
  if (!num(p.moduleMm, L.module)) return say('The tooth size', L.module);
  const teeth = teethOf(p.form);
  if (!num(p.teeth, teeth) || !Number.isInteger(p.teeth)) return say('The number of teeth', teeth, '');
  if (!num(p.angleDeg, L.angleDeg)) return say('The pressure angle', L.angleDeg, ' degrees');
  if (!num(p.shift, L.shift)) return bad;
  if (!num(p.wideMm, L.wideMm)) return say('The thickness', L.wideMm);
  if (!num(p.slantDeg, L.slantDeg)) return say('The lean of the teeth', L.slantDeg, ' degrees');
  if (!num(p.roomMm, L.roomMm) || p.roomMm > 0.12 * p.moduleMm) return `The room can be 0 to ${round(Math.min(L.roomMm[1], 0.12 * p.moduleMm), 100)} mm for teeth of this size.`;
  if (!num(p.rimMm, L.rimMm)) return say(p.form === 'rack' ? 'The back' : 'The rim', L.rimMm);
  const g = gearMeasures(p), across = gearAcross(p);
  if (across > L.acrossMm) return [`This would be ${Math.round(across)} mm ${p.form === 'rack' ? 'long' : 'wide'}, and ${L.acrossMm} mm is the most. Take fewer or smaller teeth.`];
  if (p.form === 'ring' && ringBottom(p, g) < G.print.ringBottom * p.moduleMm) return ['The teeth of this ring are too close together: their sides would cross.'];
  if (p.form !== 'wheel') return null;
  if (g.foot < p.moduleMm) return ['These teeth are too large for so few.'];
  if (!num(p.hubHighMm, L.hubHighMm)) return say('The height of the collar', L.hubHighMm);
  if (p.hole !== 'none') {
    if (!num(p.holeMm, L.holeMm)) return say('The hole', L.holeMm);
    if (gearWall(p) < 0.8) return ['The hole is too wide for this gear. Take a thinner shaft, or more or larger teeth.'];
    if (p.hole === 'flat' && (p.flatMm < 0.55 * p.holeMm || p.flatMm >= p.holeMm)) return 'The flat side must lie between the middle and the edge of the hole.';
    if (p.hole === 'key' && (p.keyMm <= 0 || p.keyMm > 0.6 * p.holeMm || p.keyDeepMm <= 0 || p.keyDeepMm > 0.5 * p.holeMm)) return 'The groove for the key does not go with this hole.';
  }
  if (p.hubHighMm > 0) {
    if (p.hubMm < minHubMm(p)) return 'The collar must be wider than the hole.';
    if (p.hubMm > 2 * g.tip) return 'The collar must be narrower than the gear.';
    if (p.screwMm > 0 && (p.hole === 'none' || p.screwMm > p.hubHighMm - 2)) return 'The collar is too low for this screw.';
  } else if (p.screwMm > 0) return 'A screw needs a collar.';
  return null;
}

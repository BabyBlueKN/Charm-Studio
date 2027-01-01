/** Two gears that run together (W-86, docs/design/MECHANICAL.md): where the second stands, how many teeth push at a time, and what fits when they do not. */
import { gearDefaults as G } from '@charm-studio/defaults';
import { gearGap, gearMeasures, gearOf, gearTop, minHubMm, inv, outward, rolled, teethOf, validateGear, withTeeth, type GearForm, type GearMeasures, type GearPart } from './gears';

/** How far apart their shafts are (for a bar: from the shaft to its rolling line), and how many teeth push at a time. */
export interface GearPair { apartMm: number; overlap: number; a?: GearPart; b?: GearPart; note?: string }

/** What of a gear is filled, across the shaft: a place there, and how far from the outline it may be. */
function filled(p: GearPart, g: GearMeasures): (x: number, y: number) => boolean {
  const NEAR = 1e-4 * p.moduleMm;
  if (p.form === 'rack') {
    const tan = Math.tan(g.alpha), pitch = Math.PI * g.m, half = gearTop(p) / 2 + g.tip * tan, first = -pitch * Math.floor(p.teeth / 2) + pitch / 2;
    return (x, y) => { if (y >= g.tip) return false; if (y < g.foot) return true; const c = x - first, off = Math.abs(c - pitch * Math.min(p.teeth - 1, Math.max(0, Math.round(c / pitch)))); return off < half - y * tan - NEAR; };
  }
  const { at } = gearGap(p, g), step = (2 * Math.PI) / p.teeth, ring = p.form === 'ring', lo = at[0]![0], hi = at[at.length - 1]![0];
  const gap = (r: number): number => { let a = 0, b = at.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (at[m]![0] <= r) a = m; else b = m; } const [r0, w0] = at[a]!, [r1, w1] = at[b]!; return r1 > r0 ? w0 + ((w1 - w0) * (r - r0)) / (r1 - r0) : w1; };
  return (x, y) => {
    const r = Math.hypot(x, y);
    if (ring ? r <= lo : r >= hi) return false;
    if (ring ? r > hi : r < lo) return true;
    // A wheel has a tooth on +X, a ring a gap.
    const a = Math.atan2(y, x) - (ring ? 0 : step / 2), off = Math.abs(a - step * Math.round(a / step));
    return off > gap(r) + NEAR / r;
  };
}
/** The corners of its teeth, that go deepest into another gear. */
function corners(p: GearPart, g: GearMeasures): [number, number][] {
  const half = gearTop(p) / 2;
  if (p.form === 'rack') { const pitch = Math.PI * g.m, first = -pitch * Math.floor(p.teeth / 2) + pitch / 2; return Array.from({ length: p.teeth }, (_, i) => first + i * pitch).flatMap((c): [number, number][] => [[c - half, g.tip], [c + half, g.tip]]); }
  const step = (2 * Math.PI) / p.teeth, a0 = p.form === 'ring' ? step / 2 : 0;
  return Array.from({ length: p.teeth }, (_, i) => a0 + i * step).flatMap((a) => [-1, 1].map((s): [number, number] => [g.tip * Math.cos(a + (s * half) / g.tip), g.tip * Math.sin(a + (s * half) / g.tip)]));
}
/** Whether the tips of one go into the feet or sides of the other while they turn through one tooth. `a` is a wheel. */
function clash(a: GearPart, b: GearPart, apart: number): boolean {
  const g = gearMeasures(a), h = gearMeasures(b), A = filled(a, g), B = filled(b, h), ca = corners(a, g), cb = corners(b, h), rack = b.form === 'rack', turn0 = rack ? Math.PI / 2 : b.form === 'ring' ? 0 : Math.PI + Math.PI / b.teeth, x0 = b.form === 'ring' ? -apart : apart, STEPS = 40;
  for (let i = 0; i < STEPS; i++) {
    const w = (2 * Math.PI * i) / STEPS / a.teeth, v = turn0 + (rack ? 0 : ((b.form === 'ring' ? 1 : -1) * w * a.teeth) / b.teeth), y0 = rack ? g.pitch * w : 0, cw = Math.cos(w), sw = Math.sin(w), cv = Math.cos(v), sv = Math.sin(v);
    for (const [x, y] of cb) { const X = x0 + x * cv - y * sv, Y = y0 + x * sv + y * cv; if (X * X + Y * Y < g.tip * g.tip && A(X * cw + Y * sw, Y * cw - X * sw)) return true; }
    for (const [x, y] of ca) { const X = x * cw - y * sw - x0, Y = x * sw + y * cw - y0; if (B(X * cv + Y * sv, Y * cv - X * sv)) return true; }
  }
  return false;
}
/** The second gear is for the first, and the first may be any: how they run, or in words why they do not. */
export function gearPair(a: GearPart, b: GearPart): GearPair | string {
  if (a.form !== 'wheel') {
    if (b.form !== 'wheel') return 'One of the two must be a wheel.';
    const pair = gearPair(b, a);
    if (typeof pair === 'string' || !pair.a) return pair;
    const { a: wheel, ...rest } = pair;
    return { ...rest, b: wheel };
  }
  if (Math.abs(a.moduleMm - b.moduleMm) > 1e-6 || a.angleDeg !== b.angleDeg) return 'Both need the same tooth size.';
  if (a.slant !== b.slant || (a.slant !== 'straight' && (a.slantDeg !== b.slantDeg || a.lean !== (b.form === 'wheel' ? -b.lean : b.lean)))) return 'Their teeth lean differently.';
  // The place where arrows turn round is in the middle of each.
  if (a.slant === 'arrow' && Math.abs(a.wideMm - b.wideMm) > 1e-6) return 'Gears with arrow teeth need the same thickness, or the arrows do not meet.';
  const g = gearMeasures(a), h = gearMeasures(b), sin = Math.sin(g.alpha), n = a.moduleMm, from = gearGap(a, g).from;
  // Along the line on which they push, from where it touches the base circle of the first: where a tooth takes hold, and where it lets go.
  let apartMm: number, on: number, off = rolled(g, g.tip);
  if (b.form === 'rack') { apartMm = g.pitch + a.shift * n; on = g.pitch * sin - ((1 - a.shift) * n) / sin; }
  else if (b.form === 'ring') {
    if (b.teeth - a.teeth < G.ringMore) return `A ring needs at least ${G.ringMore} teeth more than the gear in it.`;
    if (Math.abs(a.shift - b.shift) > 1e-3) return 'This ring was made for a gear with another number of teeth.';
    apartMm = h.pitch - g.pitch; on = rolled(h, h.tip) - apartMm * sin; off = Math.min(off, rolled(h, h.foot) - apartMm * sin);
  } else {
    const want = inv(g.alpha) + (2 * (a.shift + b.shift) * n * Math.tan(g.alpha)) / (g.m * (a.teeth + b.teeth));
    if (want < 1e-4) return RUN_INTO;
    let w = g.alpha;
    for (let i = 0; i < 40; i++) w -= (inv(w) - want) / Math.tan(w) ** 2;
    apartMm = (g.base + h.base) / Math.cos(w); on = apartMm * Math.sin(w) - rolled(h, h.tip); off = Math.min(off, apartMm * Math.sin(w) - gearGap(b, h).from);
  }
  if (clash(a, b, apartMm)) return RUN_INTO;
  /** What slanted teeth have on top, along the shaft: as far as both reach. */
  const more = (Math.sin(g.beta) * Math.min(a.wideMm, b.wideMm)) / (Math.PI * n) / (a.slant === 'arrow' ? 2 : 1), overlap = Math.max(0, off - Math.max(on, from)) / (Math.PI * g.m * Math.cos(g.alpha)) + more;
  return overlap < G.overlap.least ? 'With so few teeth, one lets go before the next takes hold.' : clearCollars(a, b, apartMm, overlap);
}

// Bottoms are level. Keep the pitch distance so the teeth still mesh.
function clearCollars(a: GearPart, b: GearPart, apartMm: number, overlap: number): GearPair | string {
  const pair: GearPair = { apartMm, overlap };
  const gap = G.print.collarGapMm;
  const trim = (p: GearPart, other: GearPart): number => {
    if (p.form !== 'wheel' || !p.hubHighMm) return 0;
    if (p.wideMm >= other.wideMm) return p.hubMm;
    const tip = gearMeasures(other).tip;
    const room = other.form === 'ring' ? tip - apartMm : apartMm - tip;
    return Math.min(p.hubMm, 2 * (room - gap));
  };
  let x = trim(a, b), y = trim(b, a);
  if (x > 0 && y > 0 && Math.max(a.wideMm, b.wideMm) < Math.min(a.wideMm + a.hubHighMm, b.wideMm + b.hubHighMm)) {
    const excess = Math.max(0, (x + y) / 2 + gap - apartMm);
    // Split the reduction evenly until one collar reaches its minimum wall.
    const take = excess === 0 ? 0 : Math.max(2 * excess - (y - minHubMm(b)), Math.min(excess, x - minHubMm(a)));
    x -= take;
    y -= 2 * excess - take;
  }
  const sizes: number[] = [];
  for (const [side, p, width] of [['a', a, x], ['b', b, y]] as const) {
    if (p.form !== 'wheel' || !p.hubHighMm || width >= p.hubMm) continue;
    const hubMm = Math.min(width, Math.max(minHubMm(p), Math.floor(width * 1000 + 1e-8) / 1000));
    const next = { ...p, hubMm };
    if (validateGear(next)) return 'The collar needs more room around the shaft.';
    pair[side] = next;
    sizes.push(hubMm);
  }
  if (sizes.length) pair.note = 'Used ' + [...new Set(sizes)].join(' and ') + ' mm collars so the gears clear each other.';
  return pair;
}
const RUN_INTO = 'The teeth of these two would run into each other.';

/** Where the second stands beside the first when they run together, in the frame of the first; their bottoms are level. */
export function pairPlace(a: GearPart, b: GearPart): { x: number; y: number; turnDeg: number } | string {
  const p = gearPair(a, b);
  if (typeof p === 'string') return p;
  if (p.note) return p.note;
  if (a.form === 'rack') return { x: 0, y: p.apartMm, turnDeg: -90 };
  if (a.form === 'ring') return { x: p.apartMm, y: 0, turnDeg: 0 };
  return b.form === 'ring' ? { x: -p.apartMm, y: 0, turnDeg: 0 } : { x: p.apartMm, y: 0, turnDeg: b.form === 'rack' ? 90 : 180 + 180 / b.teeth };
}
/** The gear with this many teeth that runs with `p`. */
export function gearFor(p: GearPart, form: GearForm, teeth: number): GearPart {
  const plain = gearOf(form, { teeth, moduleMm: p.moduleMm, angleDeg: p.angleDeg, wideMm: p.wideMm, slant: p.slant, slantDeg: p.slantDeg, roomMm: p.roomMm, lean: p.form === 'wheel' && form === 'wheel' ? (p.lean === 1 ? -1 : 1) : p.lean });
  // A ring is made for the wheel in it, and a wheel for its ring.
  if (form === 'ring') return { ...plain, shift: p.shift };
  if (form !== 'wheel') return plain;
  return { ...plain, ...(p.form === 'ring' ? { shift: p.shift } : {}), ...(p.form === 'wheel' ? { hole: p.hole, holeMm: p.holeMm, flatMm: p.flatMm, keyMm: p.keyMm, keyDeepMm: p.keyDeepMm } : {}) };
}
/** The second gear and how the two run; or why they do not, with the nearest number of teeth that does. */
export function gearMatch(p: GearPart, form: GearForm, teeth: number): { other: GearPart; pair: GearPair } | { other: GearPart; why: string; fits: number | null } {
  const tried = (a: GearPart, n: number): GearPair | string => { const b = gearFor(a, form, n); return validateGear(b) ?? gearPair(a, b); }, other = gearFor(p, form, teeth), pair = tried(p, teeth);
  if (typeof pair !== 'string') return { other, pair };
  const plain = pair.replace(/ With \d+ teeth it works\.$/, '');
  for (const n of outward(teeth, teethOf(form))) if (typeof tried(p, n) !== 'string') return { other, why: `${plain} With ${n} teeth it works.`, fits: n };
  // The second one is not to blame.
  for (const n of outward(p.teeth, teethOf(p.form))) { const a = withTeeth(p, n); if (!validateGear(a) && typeof tried(a, teeth) !== 'string') return { other, why: `${plain} Give the first one ${n} teeth.`, fits: null }; }
  return { other, why: plain, fits: null };
}

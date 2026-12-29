/**
 * One thin rib beside a part that leans, against tipping over: it stands on the plate under the side the part leans to, follows its slope a little away from it, and a few small
 * nubs end AT the face, and only at one that is hidden once the parts are together. It carries nothing that hangs; that is what the ribs of `fan.ts` are for. It is one line wide and gets its stiffness from its length and from a short wall across.
 * How large things are: `stayDefaults`. NOTHING HERE HAS BEEN PRINTED.
 */
import { Field, open, Solid, type FanRules } from './fan';
import { boundsOf } from './hold';
import { meetsBox } from './redArea';
import type { Mesh } from './writer';

export interface LeanRules { leanMm: number; upTo: number; /** The wall starts where the slope is so much of that high. */ fromShare: number; leastHighMm: number; /** The outer edge comes down so much for a millimetre outwards. */ steep: number; finMm: number; finShare: number; footOverMm: number; footHighMm: number; nubHighMm: number; apartMm: number; most: number; tallMm: number }
export interface LeanRib { mesh: Mesh; mm3: number; nubs: [number, number, number][]; footMm2: number; touchMm2: number; highMm: number; /** The way the part leans, degrees from x. */ leanDeg: number }

/** The middle of what a part weighs. */
function middleOf({ positions: p, indices: t }: Mesh): [number, number] {
  let v = 0, x = 0, y = 0;
  const [ox, oy, oz] = [p[0]!, p[1]!, p[2]!];
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const i = 3 * t[q + k]!; return [p[i]! - ox, p[i + 1]! - oy, p[i + 2]! - oz]; }) as [number[], number[], number[]];
    const w = a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!);
    v += w; x += (w * (a[0]! + b[0]! + c[0]!)) / 4; y += (w * (a[1]! + b[1]! + c[1]!)) / 4;
  }
  return v ? [ox + x / v, oy + y / v] : [ox, oy];
}
/** The middle of where it stands. */
function standsAt(part: Mesh, low: number): [number, number] | null {
  const { positions: p, indices: t } = part;
  let s = 0, x = 0, y = 0;
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * t[q + k]!) as [number, number, number];
    if (Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) > low + 0.05) continue;
    const w = Math.abs((p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!));
    s += w; x += (w * (p[a]! + p[b]! + p[c]!)) / 3; y += (w * (p[a + 1]! + p[b + 1]! + p[c + 1]!)) / 3;
  }
  return s ? [x / s, y / s] : null;
}

/** The rib for a part as it is printed, or null: it does not lean, or there is no room. `red`: the triangles that it may not stand below. `may`: those that it may touch. */
export function leanRibFor(part: Mesh, r: FanRules, s: LeanRules, may: (q: number) => boolean, red?: (q: number) => boolean): LeanRib | null {
  const { lo, hi } = boundsOf([part]), low = lo[2]!, tall = hi[2]! - low, at = standsAt(part, low);
  if (!at) return null;
  const m = middleOf(part), dx = m[0] - at[0], dy = m[1] - at[1], lean = Math.hypot(dx, dy);
  if (lean < s.leanMm) return null;
  const cos = dx / lean, sin = dy / lean, src = part.positions, p = new Float64Array(src.length), c = r.cellMm;
  for (let i = 0; i < p.length; i += 3) { p[i] = cos * src[i]! + sin * src[i + 1]!; p[i + 1] = cos * src[i + 1]! - sin * src[i]!; p[i + 2] = src[i + 2]!; }
  const f = new Field(p, part, () => false, r, r.gapMm, red), y = f.y0 + Math.round((cos * m[1] - sin * m[0] - f.y0) / c) * c, bx = cos * at[0] + sin * at[1], j = Math.round((y - f.y0) / c);
  const face = (i: number): number => f.lowest[j * f.nx + i] ?? Infinity, want = Math.min(s.upTo * tall, s.tallMm);
  // Up its slope. Close to where the part leaves the plate a wall would be low and of no use.
  let i0 = Math.round((bx - f.x0) / c);
  while (i0 < f.nx && f.room(f.x0 + i0 * c, y) < Math.max(2 * s.footHighMm, s.fromShare * want)) i0++;
  let i1 = i0, top = 0;
  while (i1 < f.nx && Number.isFinite(face(i1)) && f.room(f.x0 + i1 * c, y) < want) { const h = f.room(f.x0 + i1 * c, y); if (h < top - c) break; top = h; i1++; }
  if (top < s.leastHighMm) return null;
  // Flat at the top for the shortest line that is printed, and the wall across under its end.
  const x0 = f.x0 + i0 * c, x1 = f.x0 + i1 * c + r.leastLongMm, n = Math.round((x1 - x0) / c) + Math.ceil(top / s.steep / c), high: number[] = [];
  // Red ends it.
  for (let k = 0; k <= n && f.room(x0 + k * c, y) >= 0; k++) { const h = Math.min(top, f.room(x0 + k * c, y), top - Math.max(0, x0 + k * c - x1) * s.steep); high.push(Math.max(s.footHighMm, h)); }
  if (high.length < 2) return null;
  const solid = new Solid(), wall = { turned: false, at: y, thick: r.ribMm, from: x0, low: high.map(() => 0), high };
  for (const w of open(wall, r, r.ribMm)) solid.wall(w, c);
  // Across it, where it is highest: narrow at the top, wider down to the plate.
  const half = Math.ceil((s.finMm + s.finShare * top) / c) * c, across: number[] = [];
  for (let k = 0; k <= Math.round((2 * half) / c); k++) { const v = Math.abs(k * c - half), h = Math.min(top * (1 - v / (half + c)), f.room(x1, y - half + k * c)); if (h < s.footHighMm) return null; across.push(h); }
  solid.wall({ turned: true, at: x1, thick: r.ribMm, from: y - half, low: across.map(() => 0), high: across }, c);
  // A foot of a line or two on each side, where the part leaves room.
  const free = (a: number, b: number, h: number, H: number): boolean => { for (let u = a; u <= b + 1e-6; u += c) for (let v = h; v <= H + 1e-6; v += c) if (f.room(u, v) < s.footHighMm) return false; return true; };
  const o = s.footOverMm + r.ribMm / 2, foot = (a: number, h: number, b: number, H: number): void => { if (free(a, b, h, H)) solid.box(a, h, 0, b, H, s.footHighMm); };
  let from = x0;
  while (from < x1 && !free(from, x1, y - o, y + o)) from += c;
  foot(from, y - o, x0 + (high.length - 1) * c + s.footOverMm, y + o);
  foot(x1 - o, y - half - s.footOverMm, x1 + o, y + half + s.footOverMm);
  const nubs: [number, number, number][] = [], corner = (k: number): [number, number, number] => { const o = 3 * part.indices[k]!; return [p[o]!, p[o + 1]!, p[o + 2]! - low]; };
  /** Whether all that a nub comes to may be touched, with a little more than its own width. */
  const good = (a: number, b: number, z: number): boolean => { const e = 0.1, lo: [number, number, number] = [a - e, y - r.ribMm / 2 - e, z - s.nubHighMm - e], hi: [number, number, number] = [b, y + r.ribMm / 2 + e, z + e]; for (let q = 0; q < part.indices.length / 3; q++) if (!may(q) && meetsBox([corner(3 * q), corner(3 * q + 1), corner(3 * q + 2)], lo, hi)) return false; return true; };
  let by: number;
  for (let z = top - 1; z > Math.max(2, 0.3 * top) && nubs.length < s.most; z -= by) {
    by = s.apartMm;
    // Where the slope is at the upper edge of the nub, so that it ends there and goes nowhere into it.
    const Z = Math.ceil(z / 0.2) * 0.2;
    let a = Math.round((bx - f.x0) / c);
    while (a + 1 < f.nx && face(a + 1) < Z) a++;
    const l = face(a), h = face(a + 1), x = f.x0 + (a + (Number.isFinite(h) && h > l ? Math.max(0, (Z - l) / (h - l)) : 0)) * c;
    let k = 0;
    while (k < high.length && high[k]! < Z) k++;
    const X = x0 + k * c + 0.3;
    if (k >= high.length || X - x > 2 || X <= x) continue;
    // A little lower may be a hidden face, and no red on the way.
    if (!good(x, X, Z) || f.room(x, y) < 0 || f.room(X, y) < 0) { by = 0.5; continue; }
    solid.box(x, y - r.ribMm / 2, Z - s.nubHighMm, X, y + r.ribMm / 2, Z);
    nubs.push([x, y, Z]);
  }
  if (!nubs.length) return null;
  const back = Float64Array.from(solid.positions);
  for (let i = 0; i < back.length; i += 3) { const u = back[i]!, v = back[i + 1]!; back[i] = cos * u - sin * v; back[i + 1] = sin * u + cos * v; back[i + 2] = back[i + 2]! + low; }
  return { mesh: { positions: back, indices: Uint32Array.from(solid.indices) }, mm3: solid.mm3, footMm2: solid.footMm2, touchMm2: nubs.length * r.ribMm * s.nubHighMm, highMm: top, leanDeg: (Math.atan2(dy, dx) * 180) / Math.PI, nubs: nubs.map(([u, v, z]) => [cos * u - sin * v, sin * u + cos * v, z + low]) };
}

/**
 * Support by itself only where nobody sees it (lead, 2026-12-29): on a part whose hidden faces are known, what shows gets none from the slicer, unless somebody painted it green or
 * allowed it for the part. What shows and hangs is then named, so that nobody finds out in the print. The text of a painted triangle is read as in paintCut.ts.
 */
import type { Mesh } from './writer';
import { boundsOf } from './hold';

export type SupportMarks = ReadonlyMap<number, string>;
/** What stays without support: how much of it hangs, mm², and how many points begin in the air. */
export interface Bare { mm2: number; tips: number }
export interface HiddenOnly { /** Whether anything may have support from the slicer. */ support: boolean; marks: Map<number, string>; bare: Bare | null }

/** How each triangle looks, and those at a lowest point of its own above the plate, where the first layer has nothing below it. */
interface Looks { nz: Float32Array; mm2: Float32Array; high: Float32Array; tip: Int32Array; tips: number }
const known = new WeakMap<object, Looks>();
function looksOf({ positions: p, indices: x }: Pick<Mesh, 'positions' | 'indices'>, onPlateMm: number): Looks {
  const was = known.get(p);
  if (was) return was;
  const n = x.length / 3, nz = new Float32Array(n), mm2 = new Float32Array(n), high = new Float32Array(n), tip = new Int32Array(n).fill(-1), low = boundsOf([{ positions: p }]).lo[2]!;
  // Points at one place are one, however often a file has them.
  const at = new Map<string, number>(), of = Array.from({ length: p.length / 3 }, (_, v) => { const key = `${Math.round(p[3 * v]! * 1e4)} ${Math.round(p[3 * v + 1]! * 1e4)} ${Math.round(p[3 * v + 2]! * 1e4)}`, o = at.get(key); if (o !== undefined) return o; at.set(key, v); return v; });
  // Points side by side at one height belong together: the flat end of a lock is one lowest place.
  const level = Int32Array.from(of.keys()), root = (i: number): number => { while (level[i] !== i) i = level[i] = level[level[i]!]!; return i; };
  const lower = new Uint8Array(of.length), higher = new Uint8Array(of.length), down = new Float64Array(of.length);
  for (let t = 0; t < n; t++) {
    const v = [of[x[3 * t]!]!, of[x[3 * t + 1]!]!, of[x[3 * t + 2]!]!], [a, b, c] = v.map((i) => 3 * i) as [number, number, number];
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, wx = p[c]! - p[a]!, wy = p[c + 1]! - p[a + 1]!, wz = p[c + 2]! - p[a + 2]!, up = ux * wy - uy * wx, l = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, up);
    nz[t] = l ? up / l : 0;
    mm2[t] = l / 2;
    high[t] = Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) - low;
    for (const i of v) { down[i]! += up; for (const j of v) { const d = p[3 * j + 2]! - p[3 * i + 2]!; if (d < -1e-4) lower[i] = 1; else if (d > 1e-4) higher[i] = 1; else level[root(i)] = root(j); } }
  }
  for (let i = 0; i < of.length; i++) { const r = root(i); if (r !== i) { lower[r]! |= lower[i]!; higher[r]! |= higher[i]!; down[r]! += down[i]!; } }
  const names = new Map<number, number>();
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const i = root(of[x[3 * t + k]!]!);
    if (lower[i] || !higher[i] || down[i]! >= 0 || p[3 * i + 2]! - low <= onPlateMm) continue;
    if (!names.has(i)) names.set(i, names.size);
    tip[t] = names.get(i)!;
  }
  const looks = { nz, mm2, high, tip, tips: names.size };
  known.set(p, looks);
  return looks;
}
/** A figure that was never cut hides nothing: it is all seen, so there is nothing to choose from, and it gets support as any other model. */
export function hidesSome(hidden: ArrayLike<number> | undefined): boolean { if (hidden) for (let t = 0; t < hidden.length; t++) if (hidden[t]) return true; return false; }
/** All of a triangle that was not painted is kept free of support as well. */
const closed = (mark: string): string => mark.replace(/0/g, '8');

/**
 * `hidden`: 1 for each triangle that is not seen later. `marks`: what is painted already, by a person or for our own support. `hangDeg`: what lies flatter than this gets support.
 * Null: nothing that shows needs any, so the part stays as it is.
 */
export function hiddenOnly(part: Pick<Mesh, 'positions' | 'indices'>, hidden: ArrayLike<number>, marks: SupportMarks | undefined, { hangDeg, leastMm2, onPlateMm }: { hangDeg: number; leastMm2: number; onPlateMm: number }): HiddenOnly | null {
  const { nz, mm2, high, tip } = looksOf(part, onPlateMm), deep = -Math.cos((hangDeg * Math.PI) / 180), out = new Map(marks), tips = new Set<number>(), hid = new Set<number>();
  // A lowest place with a hidden face at it gets its support there.
  for (let t = 0; t < nz.length; t++) if (hidden[t] && tip[t]! >= 0) hid.add(tip[t]!);
  let bareMm2 = 0, shows = false, support = hid.size > 0;
  for (let t = 0; t < nz.length; t++) {
    const m = marks?.get(t), begins = tip[t]! >= 0 && !hid.has(tip[t]!), hangs = (nz[t]! < deep && high[t]! > onPlateMm) || begins;
    if (m?.includes('4')) support = true;
    if (hidden[t]) { if (hangs && m !== '8') support = true; continue; }
    if (nz[t]! >= -1e-6) continue;
    if (hangs) shows = true;
    // What a person painted red is their own choice.
    if (hangs && !m) { if (begins) tips.add(tip[t]!); if (nz[t]! < deep) bareMm2 += mm2[t]!; }
    out.set(t, m ? closed(m) : '8');
  }
  if (!shows) return null;
  return { support, marks: out, bare: bareMm2 >= leastMm2 || tips.size ? { mm2: bareMm2, tips: tips.size } : null };
}

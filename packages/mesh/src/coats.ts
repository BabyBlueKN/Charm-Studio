/**
 * Filaments put on a part by hand: a layer over its colours, for each triangle at most one coat. It changes neither the shape nor the colours
 * of the file, so no cut has to be made again for it. A part that comes out of a cut, or gets holes for pegs, takes its coats along by
 * where its skin lies: `source` does not say that, as healed and smoothed skin names the triangle it looks like.
 */
import { packBits, unpackRuns } from './choice';
import type { Local } from './cut';
import { TriTree } from './tree';

/** `on`: the triangles that have it (`packBits`); missing: the whole part. */
export interface Coat { on?: string }
/** `triangles`: of the part it was put on. On a part with another number of them it says nothing. */
export interface CoatPaint<C extends Coat = Coat> { triangles: number; coats: C[] }

/** One coat for the whole part, over all that was on it. The one way to give a part one colour. */
export const coatWhole = <C extends Coat>(triangles: number, coat: C): CoatPaint<C> => ({ triangles, coats: [coat] });
export const bareCoats = (p: CoatPaint | undefined): boolean => !p?.coats.length;

/** Which coat each triangle has, from 1; 0 for none. Null when it is not for a part with so many triangles, or cannot be read. */
export function coatsOn({ triangles, coats }: CoatPaint, n: number): Uint8Array | null {
  if (triangles !== n || coats.length > 254) return null;
  const out = new Uint8Array(n);
  try {
    coats.forEach(({ on }, i) => { if (on === undefined) out.fill(i + 1); else unpackRuns(on, n).forEach((v, t) => { if (v) out[t] = i + 1; }); });
  } catch {
    return null;
  }
  return out;
}
/** Back to what is kept. Coats that are on no triangle go. */
export function packCoats<C extends Coat>(of: Uint8Array, coats: readonly Omit<C, 'on'>[]): CoatPaint<C> {
  const n = of.length;
  return { triangles: n, coats: coats.flatMap((c, i) => {
    let count = 0;
    for (let t = 0; t < n; t++) if (of[t] === i + 1) count++;
    const { on: _, ...plain } = c as Coat;
    return !count ? [] : [(count === n ? plain : { ...plain, on: packBits(n, (t) => of[t] === i + 1) }) as unknown as C];
  }) };
}

const middle = (m: Local, t: number, out: Float64Array): void => {
  for (let k = 0; k < 3; k++) out[k] = (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3;
};
/** Closer than this it is the same triangle, mm. */
const SAME = 1e-4, GRID = 1e-3;
const place = (x: number, y: number, z: number): number => { let h = Math.imul(Math.round(x / GRID), 73856093) ^ Math.imul(Math.round(y / GRID), 19349663) ^ Math.imul(Math.round(z / GRID), 83492791); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };

/** The coats of the parts that `to` was made from, on its skin: each triangle has that of the skin it lies on, up to `withinMm` away. Faces of cuts and new skin further off have none. `same`: gets 1 for each triangle that was there just so before. */
export function carryCoats(from: readonly { mesh: Local; of: Uint8Array }[], to: Local, withinMm: number, same?: Uint8Array): Uint8Array {
  const n = to.source.length, out = new Uint8Array(n), old = from.filter(({ of }) => of.some(Boolean));
  if (!old.length) return out;
  const one = old[0]!.of[0]!;
  // The usual case of one colour: nothing to look for.
  if (from.length === 1 && old[0]!.of.every((v) => v === one)) return Uint8Array.from(to.source, (s) => (s === -1 ? 0 : one));
  const q = new Float64Array(3), r = new Float64Array(3), all = from.reduce((s, { mesh }) => s + mesh.source.length, 0), size = 1 << Math.ceil(Math.log2(2 * all + 2)), table = new Int32Array(size).fill(-1), start: number[] = [];
  let base = 0;
  for (const { mesh } of from) {
    start.push(base);
    for (let t = 0; t < mesh.source.length; t++) {
      if (mesh.source[t] === -1) continue;
      middle(mesh, t, q);
      let i = place(q[0]!, q[1]!, q[2]!) & (size - 1);
      while (table[i]! >= 0) i = (i + 1) & (size - 1);
      table[i] = base + t;
    }
    base += mesh.source.length;
  }
  const whose = (g: number): number => { let i = start.length - 1; while (start[i]! > g) i--; return i; };
  let trees: TriTree[] | null = null;
  for (let t = 0; t < n; t++) {
    if (to.source[t] === -1) continue;
    middle(to, t, q);
    let found = -1;
    for (let i = place(q[0]!, q[1]!, q[2]!) & (size - 1); table[i]! >= 0; i = (i + 1) & (size - 1)) {
      const g = table[i]!, w = whose(g);
      middle(from[w]!.mesh, g - start[w]!, r);
      if (Math.abs(r[0]! - q[0]!) < SAME && Math.abs(r[1]! - q[1]!) < SAME && Math.abs(r[2]! - q[2]!) < SAME) { found = g; break; }
    }
    if (found >= 0) { if (same) same[t] = 1; const w = whose(found); out[t] = from[w]!.of[found - start[w]!]!; continue; }
    // Divided, moved or smoothed skin: the nearest there was, looking the same way where two lie close to each other.
    trees ??= from.map(({ mesh }) => new TriTree(mesh.positions, mesh.indices));
    let best = withinMm;
    trees.forEach((tree, w) => {
      const [d, near] = tree.near(q[0]!, q[1]!, q[2]!, best);
      if (near >= 0 && d < best) { best = d; out[t] = from[w]!.mesh.source[near] === -1 ? 0 : from[w]!.of[near]!; }
    });
  }
  return out;
}

/**
 * The coats of a part on a copy of it that lies another way, or has support beside it: the skin is there in the same order, but for a few
 * triangles that were joined. What is not found in order goes by the triangle it looks like.
 */
export function alongOrder(source: Int32Array, of: Uint8Array, to: Int32Array): Uint8Array {
  const out = new Uint8Array(to.length), like = new Map<number, number>(), AHEAD = 64;
  source.forEach((s, t) => { if (s !== -1) like.set(s, of[t]!); });
  let at = 0;
  for (let t = 0; t < to.length; t++) {
    const s = to[t]!;
    if (s === -1) continue;
    let i = at;
    while (i < source.length && (source[i] !== s) && i - at < AHEAD) i++;
    if (source[i] === s) { out[t] = of[i]!; at = i + 1; } else out[t] = like.get(s) ?? 0;
  }
  return out;
}

/** The skin round a triangle that prints in the same filament and hangs together with it. */
export function sameColourArea(near: Int32Array, source: Int32Array, kinds: Uint8Array, at: number): Uint8Array {
  const on = new Uint8Array(kinds.length), list = [at];
  on[at] = 1;
  for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && !on[o] && source[o] !== -1 && kinds[o] === kinds[at]) { on[o] = 1; list.push(o); } }
  return on;
}

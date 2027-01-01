/**
 * Numbers of their own for triangles that were painted anew or made new (`madeLike`). A part of a plan is kept by the numbers of its triangles
 * (`packChoice`), and a made triangle has that of the one whose color it shows. After Prepare hundreds of them, all over the figure, had the same:
 * the larger share decided for all, so crumbs of one sleeve lay on the other, and no click, brush or button could move them (2026-12-31).
 * Here each gets another triangle of the file with the same color. Nothing looks other than before, and texts and files keep their form.
 */
import type { Local } from './cut';
import { labOf } from './regions';
import { likeOf, madeLike, type Vec3 } from './types';

/** Colors at most this far apart (CIELAB) are the same to the eye, and `paletteOf` gives them the same filament when they lie in one of its steps. */
const ALIKE = 2;
/** The steps by which `paletteOf` puts colors together: what lies in one of them gets one filament, however many there are. */
const STEP = 5;

/** The made triangles with a number of their own, and for each new number the one its triangle had before (`carryChoice` asks where a color was taken from). */
export interface OwnNumbers { source: Int32Array; lent: Map<number, number> }

/**
 * `rgb`: of each triangle of the file, null for a model without colors. `held`: 1 for triangles that keep their number whatever it is, `named`: numbers
 * that a step names. Where the file has too few triangles of a color, neighbors share one. Null when every number is there once already.
 */
export function ownNumbers(mesh: Local, count: number, rgb: Uint8Array | null, held?: Uint8Array | null, named: Iterable<number> = []): OwnNumbers | null {
  const { source } = mesh, users = new Uint32Array(count), stays = new Uint8Array(count);
  for (const s of named) if (s >= 0 && s < count) stays[s] = 1;
  source.forEach((s, t) => { const q = likeOf(s); if (q < 0 || q >= count) return; users[q]!++; if (held?.[t]) stays[q] = 1; });
  if (!users.some((k, q) => k > 1 && !stays[q])) return null;
  const colour = rgb ? (q: number): number => (rgb[3 * q]! << 16) | (rgb[3 * q + 1]! << 8) | rgb[3 * q + 2]! : (): number => 0;
  // What needs a number and what is free, by color, each in the order of the file: numbers beside each other lie beside each other there, mostly.
  interface Kind { has: number[]; free: number[]; of: number[] }
  const kinds = new Map<number, Kind>(), kindOf = (q: number): Kind => { const c = colour(q); let k = kinds.get(c); if (!k) kinds.set(c, (k = { has: [], free: [], of: [] })); return k; };
  for (let q = 0; q < count; q++) if (!stays[q] && users[q]! > 1) kindOf(q).has.push(q);
  source.forEach((s, t) => { const q = likeOf(s); if (q >= 0 && q < count && !stays[q] && users[q]! > 1) kindOf(q).of.push(t); });
  for (let q = 0; q < count; q++) if (!stays[q] && !users[q]) kindOf(q).free.push(q);
  const wants = [...kinds.entries()].filter(([, k]) => k.of.length).sort(([a], [b]) => a - b);
  // One at a time: as the arguments of one call, some 100,000 numbers are too many.
  const give = (k: Kind, free: number[]): void => { for (const q of free.splice(0, k.of.length - k.has.length)) k.has.push(q); };
  for (const [, k] of wants) give(k, k.free);
  // Too few of just that color: those that no eye can tell from it, the nearest first.
  const short = wants.filter(([, k]) => k.has.length < k.of.length);
  if (short.length) {
    const lab = (c: number): Vec3 => Array.from(labOf(Uint8Array.of(c >> 16, (c >> 8) & 255, c & 255))) as Vec3, step = (l: Vec3): string => l.map((v) => Math.round(v / STEP)).join(), beside = new Map<string, { at: Vec3; kind: Kind; c: number }[]>();
    for (const [c, kind] of kinds) if (kind.free.length) { const at = lab(c), s = step(at), l = beside.get(s); if (l) l.push({ at, kind, c }); else beside.set(s, [{ at, kind, c }]); }
    for (const [c, k] of short) {
      const at = lab(c), near = (beside.get(step(at)) ?? []).map((o) => ({ ...o, d: Math.hypot(o.at[0] - at[0], o.at[1] - at[1], o.at[2] - at[2]) })).filter((o) => o.d <= ALIKE && o.kind.free.length).sort((a, b) => a.d - b.d || a.c - b.c);
      for (const o of near) { if (k.has.length >= k.of.length) break; give(k, o.kind.free); }
    }
  }
  const out = source.slice(), lent = new Map<number, number>(), place = alongCurve(mesh);
  for (const [, { has, of }] of wants) {
    has.sort((a, b) => a - b);
    of.sort((a, b) => place[a]! - place[b]! || a - b);
    of.forEach((t, i) => {
      const q = has[has.length < of.length ? Math.floor((i * has.length) / of.length) : i]!;
      out[t] = madeLike(q);
      if (!lent.has(q)) lent.set(q, likeOf(source[t]!));
    });
  }
  return { source: out, lent };
}

/**
 * The model with the numbers that its triangles had before they got their own: what another press of Prepare starts from, so that the numbers lent
 * in its end tell of the same triangles as those before. Joined afterwards the two would not say it: a number that was given out may still be
 * that of a triangle of the file as well, and skin made anew looks the same with either. `held`: 1 for triangles that keep what they have.
 */
export const numbersBack = <M extends Local>(mesh: M, lent: ReadonlyMap<number, number>, held?: Uint8Array | null): M => ({ ...mesh, source: mesh.source.map((s, t) => (s < -1 && !held?.[t] && lent.has(likeOf(s)) ? madeLike(lent.get(likeOf(s))!) : s)) });

/** For each triangle its place along a curve that fills the box of the model (Morton): what is near along it is near in space, mostly. */
function alongCurve({ positions: p, indices: x }: Local): Uint32Array {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const k = i % 3, v = p[i]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v; }
  const by = 1023 / (Math.max(...hi.map((v, k) => v - lo[k]!)) || 1), apart = (v: number): number => { let n = v & 1023; n = (n | (n << 16)) & 0x30000ff; n = (n | (n << 8)) & 0x300f00f; n = (n | (n << 4)) & 0x30c30c3; return (n | (n << 2)) & 0x9249249; };
  return Uint32Array.from({ length: x.length / 3 }, (_, t) => [0, 1, 2].reduce((at, k) => at | (apart(Math.floor((by * (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]! - 3 * lo[k]!)) / 3)) << k), 0));
}

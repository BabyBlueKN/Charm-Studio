/**
 * What is painted on a face: the mouth, the eyebrows, and lashes that were left beside an eye (owner, 2026-12-27). Each stands off from the even
 * colour of the skin by far; the blush on a cheek is only a little off it, and stays. Where a thing lies says what it is.
 */
import { labOf } from './regions';
import type { TriMesh, Vec3 } from './types';

/** Lengths are for a figure 150 mm tall and grow with it. */
export interface FaceSizes {
  /** This far from the colour of the skin (Lab) is another colour, not blush. */
  offSkin: number;
  /** This much darker than the skin (L of Lab) is an eyebrow, and this much a lash: the crease above an eye is only brown. */
  darker: number;
  lash: number;
  /** Bits of a thing this close to each other are one, mm. */
  bridgeMm: number;
  /** A dark bit this close to an eye is of its lashes, mm. */
  lashMm: number;
  /** A mouth and an eyebrow have at least this skin, mm2, and an eyebrow at most so much. */
  mouthMm2: number;
  browMm2: readonly [number, number];
  /** Eyes that have no color of their own, only a shape: where they would be, as shares of the face: how high, and how far each from its middle. */
  blind: readonly [number, number];
}
export interface FaceFound { mouth: number[]; brows: [number[], number[]]; /** What each eye takes in as well. */ lashes: number[][] }

/** `face`: 1 on the skin of the face, `eyes`: the triangles of each eye, none where they have no color of their own (then only the mouth is looked for), `left`: the way to the figure's left. */
export function faceParts({ positions: p, indices: x }: TriMesh, near: Int32Array, face: Uint8Array, eyes: readonly (readonly number[])[], own: (t: number) => readonly [number, number, number] | null, left: Vec3, sizes: FaceSizes, mm = 1): FaceFound {
  const n = face.length, on: number[] = [], mid = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3, out: FaceFound = { mouth: [], brows: [[], []], lashes: eyes.map(() => []) };
  for (let t = 0; t < n; t++) if (face[t]) on.push(t);
  if (!on.length || (eyes.length !== 2 && eyes.length)) return out;
  const area = (t: number): number => { const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; };
  const lab = labOf(Uint8Array.from(on.flatMap((t) => own(t) ?? [0, 0, 0]))), at = new Int32Array(n).fill(-1);
  on.forEach((t, i) => { at[t] = i; });
  const skin = [0, 1, 2].map((k) => { const v = Float32Array.from(on, (_, i) => lab[3 * i + k]!).sort(); return v[v.length >> 1]!; });
  const off = Uint8Array.from(on, (t, i) => (own(t) && Math.hypot(lab[3 * i]! - skin[0]!, lab[3 * i + 1]! - skin[1]!, lab[3 * i + 2]! - skin[2]!) > sizes.offSkin ? 1 : 0));
  // Joined bits, also over a narrow strip of skin.
  const group = new Int32Array(on.length).fill(-1), groups: number[][] = [];
  for (let s = 0; s < on.length; s++) {
    if (!off[s] || group[s]! >= 0) continue;
    const list = [s], id = groups.length;
    group[s] = id;
    for (let i = 0; i < list.length; i++) {
      const from = mid(on[list[i]!]!), seen = new Set([list[i]!]), todo = [list[i]!];
      for (const q of todo) for (let k = 0; k < 3; k++) {
        const o = near[3 * on[q]! + k]!, j = o < 0 ? -1 : at[o]!;
        if (j < 0 || seen.has(j) || group[j] === id) continue;
        seen.add(j);
        if (off[j]) { group[j] = id; list.push(j); continue; }
        const m = mid(o);
        if (Math.hypot(m[0] - from[0], m[1] - from[1], m[2] - from[2]) < sizes.bridgeMm * mm) todo.push(j);
      }
    }
    groups.push(list);
  }
  const across = (q: Vec3): number => q[0] * left[0] + q[1] * left[1] + q[2] * left[2];
  const facts = (ts: readonly number[]): { mid: Vec3; mm2: number; low: number; high: number } => { const m: Vec3 = [0, 0, 0]; let mm2 = 0, low = Infinity, high = -Infinity; for (const t of ts) { const a = area(t), c = mid(t); mm2 += a; for (let k = 0; k < 3; k++) m[k]! += a * c[k]!; low = Math.min(low, c[2]); high = Math.max(high, c[2]); } return { mid: m.map((v) => v / (mm2 || 1)) as Vec3, mm2, low, high }; };
  const eye = eyes.map(facts), xs = eye.map((e) => across(e.mid));
  let centre = (xs[0]! + xs[1]!) / 2, half = Math.abs(xs[0]! - xs[1]!) / 2, eyeZ = eye.reduce((s, e) => s + e.mid[2], 0) / 2;
  if (!eyes.length) {
    const box = on.reduce(([a, b, c, d], t) => { const m = mid(t), u = across(m); return [Math.min(a, u), Math.max(b, u), Math.min(c, m[2]), Math.max(d, m[2])] as const; }, [Infinity, -Infinity, Infinity, -Infinity] as readonly [number, number, number, number]);
    centre = (box[0] + box[1]) / 2;
    half = sizes.blind[1] * (box[1] - box[0]);
    eyeZ = box[2] + sizes.blind[0] * (box[3] - box[2]);
  }
  const edges = eyes.map((ts) => { const has = new Set(ts); return ts.filter((t) => [0, 1, 2].some((k) => !has.has(near[3 * t + k]!))).map(mid); });
  let best = 0;
  const brow = [0, 0];
  for (const list of groups) {
    const ts = list.map((i) => on[i]!), f = facts(ts), dark = skin[0]! - list.reduce((s, i) => s + lab[3 * i]!, 0) / list.length, dx = across(f.mid) - centre;
    if (f.mm2 < 0.2 * mm * mm) continue;
    if (eyes.length && dark > sizes.darker) {
      const e = xs[0]! - centre > 0 === dx > 0 ? 0 : 1, to = edges[e]!, close = ts.reduce((d, t) => { const m = mid(t); for (const q of to) d = Math.min(d, (m[0] - q[0]) ** 2 + (m[1] - q[1]) ** 2 + (m[2] - q[2]) ** 2); return d; }, Infinity);
      if (dark > sizes.lash && close < (sizes.lashMm * mm) ** 2 && f.mm2 < 0.5 * eye[e]!.mm2) { for (const t of ts) out.lashes[e]!.push(t); continue; }
      const side = dx > 0 ? 0 : 1;
      if (f.low > eye[e]!.mid[2] && Math.abs(dx) > 0.3 * half && Math.abs(dx) < 1.7 * half && f.mm2 >= sizes.browMm2[0] * mm * mm && f.mm2 <= sizes.browMm2[1] * mm * mm && f.mm2 > brow[side]!) { brow[side] = f.mm2; out.brows[side] = ts; continue; }
    }
    if (Math.abs(dx) < 0.5 * half && f.high < eyeZ && f.mid[2] > eyeZ - 2.6 * half && f.mm2 >= sizes.mouthMm2 * mm * mm && f.mm2 > best) { best = f.mm2; out.mouth = ts; }
  }
  return out;
}

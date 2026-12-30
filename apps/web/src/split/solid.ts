/** Solid plastic round threads and inserts, on its way through the 3D Splitter (W-86): from the places the file names to each part as it is laid. */
import { solidPart } from '@charm-studio/bambu3mf';
import type { Vec3 } from '@charm-studio/core';
import type { SolidPlace } from '@charm-studio/io';

interface Points { positions: ArrayLike<number> }
type Rows = readonly [Vec3, Vec3, Vec3];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * How the model came from the points of its file, whatever sized, turned or stretched it: read from four points that both have, as far apart as
 * can be. Null when the two do not belong together or all points lie on one plane.
 */
export function wayBetween({ positions: a }: Points, { positions: b }: Points): ((p: Vec3) => Vec3) | null {
  const n = a.length / 3, at = (p: ArrayLike<number>, i: number): Vec3 => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
  if (n < 4 || a.length !== b.length) return null;
  const far = (score: (p: Vec3) => number): number => { let best = 0, most = -1; for (let i = 0; i < n; i++) { const s = score(at(a, i)); if (s > most) { most = s; best = i; } } return best; };
  const o = at(a, 0), i1 = far((p) => Math.hypot(...minus(p, o))), e1 = minus(at(a, i1), o);
  const i2 = far((p) => Math.hypot(...cross(e1, minus(p, o)))), e2 = minus(at(a, i2), o), up = cross(e1, e2);
  const i3 = far((p) => Math.abs(dot(up, minus(p, o)))), e3 = minus(at(a, i3), o), vol = dot(up, e3);
  if (!(Math.abs(vol) > 1e-9 * (Math.hypot(...e1) ** 3 || 1))) return null;
  const to = at(b, 0), f = [i1, i2, i3].map((i) => minus(at(b, i), to)), across = [cross(e2, e3), cross(e3, e1), up];
  return (p) => { const d = minus(p, o), s = across.map((c) => dot(c, d) / vol); return [0, 1, 2].map((k) => to[k]! + s[0]! * f[0]![k]! + s[1]! * f[1]![k]! + s[2]! * f[2]![k]!) as Vec3; };
}

/** The places as the model stands now, in mm. A model made larger has larger holes, and so is the plastic round them. */
export function placesNow(places: readonly SolidPlace[], file: Points, placed: Points): SolidPlace[] {
  const way = places.length ? wayBetween(file, placed) : null;
  if (!way) return [];
  const o = way([0, 0, 0]), e = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((v) => minus(way(v), o)), vol = dot(cross(e[0]!, e[1]!), e[2]!), times = Math.cbrt(Math.abs(vol));
  return places.map((p) => {
    // Stretched, a hole leans with its face: what stays square to the face is found through the two directions along it.
    const at = way(p.at), side: Vec3 = Math.abs(p.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u = cross(side, p.n), v = cross(p.n, u), move = (d: Vec3): Vec3 => minus(way(d), o);
    const n = cross(move(u), move(v)), l = Math.hypot(...n) * Math.sign(vol || 1);
    return { at, n: [n[0] / l, n[1] / l, n[2] / l], holeMm: p.holeMm * times, wideMm: p.wideMm * times, depthMm: p.depthMm === null ? null : p.depthMm * times };
  });
}

/** Those whose hole is in this part. */
export const placesOn = (places: readonly SolidPlace[], mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> }): SolidPlace[] => places.filter((p) => solidPart(mesh, p, 0, 0));

/** Turned and moved with a part that is laid down. Missing: as it stands. */
export const placesLaid = (places: readonly SolidPlace[], lay: { turn: Rows; move: Vec3 } | undefined): SolidPlace[] => (lay
  ? places.map((p) => ({ ...p, at: [0, 1, 2].map((k) => dot(p.at, lay.turn[k]!) + lay.move[k]!) as Vec3, n: [0, 1, 2].map((k) => dot(p.n, lay.turn[k]!)) as Vec3 }))
  : [...places]);

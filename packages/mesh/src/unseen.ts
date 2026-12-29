/**
 * A part whose skin is only what shows of something, with its underside counted to the rest: the ruffle under a skirt, of which only the
 * outside of each fold has been chosen. Held so between two sides of the rest it can never come off. The skin beside it that nobody sees
 * while the figure stands goes along with it here, and what hangs straight below it: then it comes off downwards (cleanup 17). The colours
 * stay with the skin.
 */
import { triangleArea } from './topology';
import { frameOf } from './pull';
import type { TriMesh } from './types';

export interface UnseenSizes {
  /** From where it is looked at: how far up (the height of a way of length 1), and from how many sides at that height. */
  from: readonly (readonly [number, number])[];
  /** The little squares of the picture, and how far behind the first thing met skin still counts as seen, mm. */
  gridMm: number; behindMm: number;
  /** Only skin so near to what was chosen, mm: not the legs inside a skirt. */
  nearMm: number;
  /** Not above so much of its own skin, a share. */
  topShare: number;
  /** What hangs below it is looked for in columns so wide, mm. */
  columnMm: number;
}

/** Which triangles are seen from any of the sides. */
export function seenFrom({ positions: p, indices: x }: TriMesh, { from, gridMm, behindMm }: Pick<UnseenSizes, 'from' | 'gridMm' | 'behindMm'>): Uint8Array {
  const n = x.length / 3, m = p.length / 3, seen = new Uint8Array(n), across = new Float32Array(m), up = new Float32Array(m), out = new Float32Array(m);
  for (const [lift, many] of from) for (let side = 0; side < many; side++) {
    const turn = (side / many) * 2 * Math.PI, flat = Math.sqrt(1 - lift * lift), [u, v, w] = frameOf([flat * Math.cos(turn), flat * Math.sin(turn), lift]);
    let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
    for (let i = 0; i < m; i++) {
      const a = p[3 * i]!, b = p[3 * i + 1]!, c = p[3 * i + 2]!, h = (a * u[0] + b * u[1] + c * u[2]) / gridMm, k = (a * v[0] + b * v[1] + c * v[2]) / gridMm;
      across[i] = h;
      up[i] = k;
      out[i] = a * w[0] + b * w[1] + c * w[2];
      left = Math.min(left, h);
      right = Math.max(right, h);
      low = Math.min(low, k);
      high = Math.max(high, k);
    }
    left = Math.floor(left);
    low = Math.floor(low);
    const wide = Math.ceil(right) - left + 1, first = new Float32Array(wide * (Math.ceil(high) - low + 1)).fill(-Infinity);
    // Every little square a triangle covers, with how far out it lies there; one smaller than a square, where its middle is.
    const squares = (t: number, each: (square: number, far: number) => boolean | void): void => {
      const a = x[3 * t]!, b = x[3 * t + 1]!, c = x[3 * t + 2]!, ax = across[a]! - left, ay = up[a]! - low, bx = across[b]! - left - ax, by = up[b]! - low - ay, cx = across[c]! - left - ax, cy = up[c]! - low - ay, d = bx * cy - by * cx;
      let any = false;
      if (d) for (let j = Math.ceil(ay + Math.min(0, by, cy)); j <= ay + Math.max(0, by, cy); j++) for (let i = Math.ceil(ax + Math.min(0, bx, cx)); i <= ax + Math.max(0, bx, cx); i++) {
        const g = ((i - ax) * cy - (j - ay) * cx) / d, h = (bx * (j - ay) - by * (i - ax)) / d;
        if (g < 0 || h < 0 || g + h > 1) continue;
        any = true;
        if (each(j * wide + i, out[a]! + g * (out[b]! - out[a]!) + h * (out[c]! - out[a]!))) return;
      }
      if (!any) each(Math.round(ay + (by + cy) / 3) * wide + Math.round(ax + (bx + cx) / 3), (out[a]! + out[b]! + out[c]!) / 3);
    };
    for (let t = 0; t < n; t++) squares(t, (s, far) => { if (far > first[s]!) first[s] = far; });
    for (let t = 0; t < n; t++) if (!seen[t]) squares(t, (s, far) => far > first[s]! - behindMm && (seen[t] = 1) === 1);
  }
  return seen;
}

/**
 * What was chosen with the unseen skin beside it and what hangs below it; null when there is none. The figure stands on the plane across the third axis.
 * Without `below` only skin that nobody sees goes along: below the hair of a figure hangs the figure.
 */
export function withUnseen(mesh: TriMesh & { source?: Int32Array }, on: Uint8Array, sizes: UnseenSizes, below = true): Uint8Array | null {
  const { positions: p, indices: x, source } = mesh, n = on.length, { nearMm, columnMm } = sizes, all = Uint8Array.from(on), heights: number[] = [], stack: number[] = [], own: number[] = [];
  const mid = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3, topOf = (t: number): number => Math.max(p[3 * x[3 * t]! + 2]!, p[3 * x[3 * t + 1]! + 2]!, p[3 * x[3 * t + 2]! + 2]!);
  for (let t = 0; t < n; t++) if (on[t]) {
    stack.push(t);
    own.push(t);
    heights.push(topOf(t));
  }
  if (!own.length) return null;
  const top = heights.sort((a, b) => a - b)[Math.min(heights.length - 1, Math.floor(sizes.topShare * heights.length))]!;
  // The chosen skin in cubes as wide as it reaches: what is near lies in the same one or one beside it.
  const cubeOf = (i: number, j: number, k: number): number => ((i + 512) * 1024 + j + 512) * 1024 + k + 512, cubes = new Map<number, number[]>(), at = (t: number): [number, number, number] => [mid(t, 0), mid(t, 1), mid(t, 2)];
  for (const t of own) {
    const [i, j, k] = at(t).map((v) => Math.floor(v / nearMm)) as [number, number, number], c = cubeOf(i, j, k);
    (cubes.get(c) ?? cubes.set(c, []).get(c)!).push(t);
  }
  const near = (t: number): boolean => {
    const [a, b, c] = at(t), [i, j, k] = [a, b, c].map((v) => Math.floor(v / nearMm)) as [number, number, number];
    for (let d = 0; d < 27; d++) for (const o of cubes.get(cubeOf(i + (d % 3) - 1, j + (Math.floor(d / 3) % 3) - 1, k + Math.floor(d / 9) - 1)) ?? []) if ((mid(o, 0) - a) ** 2 + (mid(o, 1) - b) ** 2 + (mid(o, 2) - c) ** 2 <= nearMm ** 2) return true;
    return false;
  };
  // Beside each other: with a corner in the same place, whether the mesh is joined there or not.
  const places = new Map<string, number>(), name = new Int32Array(p.length / 3), round: number[][] = [];
  for (let i = 0; i < name.length; i++) {
    const key = `${p[3 * i]},${p[3 * i + 1]},${p[3 * i + 2]}`;
    let k = places.get(key);
    if (k === undefined) places.set(key, k = round.push([]) - 1);
    name[i] = k;
  }
  for (let i = 0; i < 3 * n; i++) round[name[x[i]!]!]!.push(Math.floor(i / 3));
  const seen = seenFrom(mesh, sizes), asked = Uint8Array.from(on);
  let more = false;
  while (stack.length) {
    const t = stack.pop()!;
    for (let k = 0; k < 3; k++) for (const o of round[name[x[3 * t + k]!]!]!) {
      if (asked[o]) continue;
      asked[o] = 1;
      if (seen[o] || source?.[o] === -1 || topOf(o) >= top || !near(o)) continue;
      all[o] = 1;
      more = true;
      stack.push(o);
    }
  }
  if (!below) return more && all.includes(0) ? all : null;
  const column = (t: number): number => Math.round(mid(t, 0) / columnMm) * 4096 + Math.round(mid(t, 1) / columnMm), lies = new Map<number, number>();
  for (let t = 0; t < n; t++) if (all[t]) lies.set(column(t), Math.max(lies.get(column(t)) ?? -Infinity, mid(t, 2)));
  for (let t = 0; t < n; t++) if (!all[t] && triangleArea(p, x, t) > 0 && mid(t, 2) < (lies.get(column(t)) ?? -Infinity)) {
    all[t] = 1;
    more = true;
  }
  return more && all.includes(0) ? all : null;
}

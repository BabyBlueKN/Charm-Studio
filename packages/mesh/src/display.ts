/** Placing an imported model in millimetres, and what the 3D view needs to draw its parts in their own colours. */
import type { LookPlaces } from './lookPlaces';
import { likeOf, type TriMesh } from './types';

export interface Placement {
  /** Millimetres for one unit of the file. */
  scale: number;
  /** Quarter turns that tip the model forwards (around x), 0 to 3. */
  turns: number;
}

/** The model as a new set of points: turned, sized, standing on 0 and centred around the z axis. */
export function place(positions: Float32Array, { scale, turns }: Placement): Float32Array {
  const out = new Float32Array(positions.length), [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][((turns % 4) + 4) % 4] as [number, number];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const at = (i: number, k: number): number => (k === 0 ? positions[i]! : k === 1 ? c * positions[i + 1]! - s * positions[i + 2]! : s * positions[i + 1]! + c * positions[i + 2]!);
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = at(i, k);
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  }
  const zero = [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, lo[2]!];
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = (at(i, k) - zero[k]!) * scale;
  return out;
}

/** Outer skin of a part with normals and colours, and its cut faces apart, so both can have a look of their own. */
export interface PartPicture {
  positions: Float32Array;
  normals: Float32Array;
  /** Red, green, blue from 0 to 255 for each point. */
  colours?: Uint8Array;
  /** Or the place in the model's picture for each point. */
  uv?: Float32Array;
  indices: Uint32Array;
  cut: { positions: Float32Array; indices: Uint32Array };
}

/** How the original model is coloured: three bytes of colour for each point, or two numbers that say where in its picture the point is. */
export type Look = { colours: Uint8Array } | { uv: Float32Array };

/** Values further apart than this at one corner are kept apart: the edge between two colours stays sharp, and so does a seam of the picture. */
const SHARP = { colours: 24, uv: 1e-5 };

/** `original` is the placed model and `look` belongs to its points; the part's `source` numbers its triangles. `places`: where skin that was brushed was on it. */
export function partPicture(part: TriMesh & { source: Int32Array }, original: TriMesh, look?: Look, places?: LookPlaces): PartPicture {
  const values = look && ('uv' in look ? look.uv : look.colours), w = look && 'uv' in look ? 2 : 3, sharp = look && 'uv' in look ? SHARP.uv : SHARP.colours;
  const { positions: p, indices: x, source } = part, points = p.length / 3;
  const normal = new Float32Array(p.length);
  let skin = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t] === -1) continue;
    skin++;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, wx = p[c]! - p[a]!, wy = p[c + 1]! - p[a + 1]!, wz = p[c + 2]! - p[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const v of [a, b, c]) {
      normal[v]! += nx;
      normal[v + 1]! += ny;
      normal[v + 2]! += nz;
    }
  }
  const indices = new Uint32Array(3 * skin), from: number[] = [], own: number[] = [];
  const differs = (i: number): boolean => {
    for (let k = 0; k < w; k++) if (Math.abs(own[w * i + k]! - now[k]!) > sharp) return true;
    return false;
  };
  // The points already made for each corner, as a chain: more than one where colours meet.
  const first = new Int32Array(points).fill(-1), next: number[] = [], now = [0, 0, 0];
  let n = 0;
  const one: TriMesh = { positions: new Float32Array(9), indices: Uint32Array.of(0, 1, 2) };
  for (let t = 0; t < source.length; t++) {
    const s = source[t]!, back = !!values && s >= 0 && !!places?.has(s);
    if (back) for (let k = 0; k < 3; k++) { const v = 3 * x[3 * t + k]!; one.positions.set(places!.at(s, [p[v]!, p[v + 1]!, p[v + 2]!]), 3 * k); }
    const like = s >= 0 && values && !(back ? liesOn(one, 0, original, s) : liesOn(part, t, original, s)) ? s : likeOf(s);
    if (s === -1) continue;
    if (values && like >= 0) middle(original, like, values, w, now);
    for (let k = 0; k < 3; k++) {
      const v = x[3 * t + k]!;
      if (values && like < 0) valueAt(back ? one.positions : p, back ? 3 * k : 3 * v, original, s, values, w, now);
      let i = first[v]!;
      while (i >= 0 && values && differs(i)) i = next[i]!;
      if (i < 0) {
        i = from.length;
        from.push(v);
        next.push(first[v]!);
        first[v] = i;
        if (values) for (let k = 0; k < w; k++) own.push(now[k]!);
      }
      indices[n++] = i;
    }
  }
  const positions = new Float32Array(3 * from.length), normals = new Float32Array(3 * from.length);
  from.forEach((v, i) => {
    const l = Math.hypot(normal[3 * v]!, normal[3 * v + 1]!, normal[3 * v + 2]!) || 1;
    for (let k = 0; k < 3; k++) {
      positions[3 * i + k] = p[3 * v + k]!;
      normals[3 * i + k] = normal[3 * v + k]! / l;
    }
  });
  return { positions, normals, indices, ...(!look ? {} : 'uv' in look ? { uv: Float32Array.from(own) } : { colours: Uint8Array.from(own, Math.round) }), cut: cutFaces(part, source.length - skin) };
}

function cutFaces({ positions: p, indices: x, source }: TriMesh & { source: Int32Array }, count: number): PartPicture['cut'] {
  const positions = new Float32Array(9 * count);
  let n = 0;
  for (let t = 0; t < source.length; t++) if (source[t] === -1) for (let k = 0; k < 3; k++) {
    positions.set(p.subarray(3 * x[3 * t + k]!, 3 * x[3 * t + k]! + 3), 3 * n++);
  }
  return { positions, indices: Uint32Array.from({ length: n }, (_, i) => i) };
}

/** Skin counts as beside the triangle it is shown as when its middle lies further out than this share of that triangle's height. */
const BESIDE = 0.05;
/**
 * Whether triangle `t` of a part lies on triangle `s` of the original, looked at straight onto that. One that does not is shown in a colour lent to it
 * (the skin beside a seam, `ownColours`): it takes the one in the middle, not whatever the nearest corner has, which can be past the edge of a colour.
 */
function liesOn({ positions: p, indices: x }: TriMesh, t: number, { positions: q, indices: y }: TriMesh, s: number): boolean {
  const a = 3 * y[3 * s]!, b = 3 * y[3 * s + 1]!, c = 3 * y[3 * s + 2]!;
  let uu = 0, uw = 0, ww = 0, ud = 0, wd = 0;
  for (let k = 0; k < 3; k++) {
    const e = q[b + k]! - q[a + k]!, f = q[c + k]! - q[a + k]!, d = (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3 - q[a + k]!;
    uu += e * e;
    uw += e * f;
    ww += f * f;
    ud += e * d;
    wd += f * d;
  }
  const det = uu * ww - uw * uw, u = ww * ud - uw * wd, w = uu * wd - uw * ud, out = -BESIDE * det;
  return !(det > 0) || (u >= out && w >= out && det - u - w >= out);
}

/** The values in the middle of triangle `s`: a made face has one colour all over. */
function middle({ indices: y }: TriMesh, s: number, values: Uint8Array | Float32Array, width: number, out: number[]): void {
  for (let k = 0; k < width; k++) out[k] = (values[width * y[3 * s]! + k]! + values[width * y[3 * s + 1]! + k]! + values[width * y[3 * s + 2]! + k]!) / 3;
}

/** The `width` values on triangle `s` of the original at a point lying on it. */
function valueAt(p: Float32Array, v: number, { positions: q, indices: y }: TriMesh, s: number, values: Uint8Array | Float32Array, width: number, out: number[]): void {
  const a = y[3 * s]!, b = y[3 * s + 1]!, c = y[3 * s + 2]!;
  const same = (i: number): boolean => q[3 * i] === p[v] && q[3 * i + 1] === p[v + 1] && q[3 * i + 2] === p[v + 2];
  const corner = same(a) ? a : same(b) ? b : same(c) ? c : -1;
  let u = 0, w = 0;
  if (corner < 0) {
    let uu = 0, uw = 0, ww = 0, ud = 0, wd = 0;
    for (let k = 0; k < 3; k++) {
      const e = q[3 * b + k]! - q[3 * a + k]!, f = q[3 * c + k]! - q[3 * a + k]!, d = p[v + k]! - q[3 * a + k]!;
      uu += e * e;
      uw += e * f;
      ww += f * f;
      ud += e * d;
      wd += f * d;
    }
    const det = uu * ww - uw * uw || 1;
    u = Math.min(1, Math.max(0, (ww * ud - uw * wd) / det));
    w = Math.min(1 - u, Math.max(0, (uu * wd - uw * ud) / det));
  }
  for (let k = 0; k < width; k++) out[k] = corner >= 0 ? values[width * corner + k]! : (1 - u - w) * values[width * a + k]! + u * values[width * b + k]! + w * values[width * c + k]!;
}

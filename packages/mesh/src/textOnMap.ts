/**
 * A flat map of the surface of a model round one place, so that letters can be laid on it without being stretched (docs/design/TEXT_ON_MODEL.md).
 * The triangles are unfolded one after the other from the place outward, the nearest first, which is exact on flat, round and conical
 * surfaces, and then evened out until each keeps its shape as well as it can ("as rigid as possible", Liu et al. 2008).
 */
import { between, evenSkin, gridSize, gridStep, offBowl, skinOf, type EvenSkin, type Grid, type Rect } from './textOnEven';
import type { TriMesh, Vec3 } from './types';

/** A mesh made ready for text: points at one spot count as one, and the triangles round each point are known. */
export interface TextSurface {
  positions: Float32Array;
  indices: Uint32Array;
  /** The first point that lies at the same spot, for each point. */
  first: Uint32Array;
  /** `around[start[v] .. start[v + 1]]`: the triangles at point `v` (only first points have any). */
  start: Uint32Array;
  around: Uint32Array;
  /** Scratch: number of a point or triangle in the patch at hand, -1 outside; always handed back empty. */
  slot: Int32Array;
  face: Int32Array;
}

export interface TextPlace {
  /** On the surface, and the way it looks there: both in the model's own coordinates. */
  point: Vec3;
  normal: Vec3;
  /** Turned to the left this much, degrees. */
  turnDeg: number;
}

export interface FlatMap {
  /** Triangles of the model that lie flat in the map. */
  faces: Uint32Array;
  /** Points of the model in the map, and where each lies, mm: x along the text, y up. */
  points: Uint32Array;
  uv: Float64Array;
  /** How much each triangle is made longer and shorter: the largest and the smallest. */
  stretch: Float32Array;
  /** Where the skin is folded: the same place without its folds, which the letters follow. */
  even?: EvenSkin;
}

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const pointAt = (p: ArrayLike<number>, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];

export function textSurface({ positions, indices }: TriMesh): TextSurface {
  const n = positions.length / 3, first = new Uint32Array(n);
  let size = 16;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), bits = new Int32Array(positions.length);
  new Float32Array(bits.buffer).set(positions);
  for (let i = 0; i < bits.length; i++) if (bits[i] === -2147483648) bits[i] = 0; // -0 equals 0
  for (let v = 0; v < n; v++) {
    const x = bits[3 * v]!, y = bits[3 * v + 1]!, z = bits[3 * v + 2]!;
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x45d9f3b);
    h = (h ^ (h >>> 13)) & (size - 1);
    for (;;) {
      const o = table[h]!;
      if (o < 0) { table[h] = first[v] = v; break; }
      if (bits[3 * o] === x && bits[3 * o + 1] === y && bits[3 * o + 2] === z) { first[v] = o; break; }
      h = (h + 1) & (size - 1);
    }
  }
  const start = new Uint32Array(n + 1), flat = (t: number): boolean => {
    const a = first[indices[t]!]!, b = first[indices[t + 1]!]!, c = first[indices[t + 2]!]!;
    return a === b || b === c || a === c;
  };
  for (let t = 0; t < indices.length; t += 3) if (!flat(t)) for (let k = 0; k < 3; k++) start[first[indices[t + k]!]! + 1]!++;
  for (let v = 0; v < n; v++) start[v + 1]! += start[v]!;
  const next = start.slice(0, n), around = new Uint32Array(start[n]!);
  for (let t = 0; t < indices.length; t += 3) if (!flat(t)) for (let k = 0; k < 3; k++) around[next[first[indices[t + k]!]!]!++] = t / 3;
  return { positions, indices, first, start, around, slot: new Int32Array(n).fill(-1), face: new Int32Array(indices.length / 3).fill(-1) };
}

export const cornersOfFace = (s: TextSurface, t: number): [number, number, number] => [s.first[s.indices[3 * t]!]!, s.first[s.indices[3 * t + 1]!]!, s.first[s.indices[3 * t + 2]!]!];
/** The way a triangle looks, as long as twice its area. */
export function faceNormal(s: TextSurface, t: number): Vec3 {
  const [a, b, c] = cornersOfFace(s, t), p = s.positions, o = pointAt(p, a);
  return cross(sub(pointAt(p, b), o), sub(pointAt(p, c), o));
}
/** The triangle on the other side of the edge from `a` to `b` of a triangle; -1 where the surface ends or three meet. */
export function across(s: TextSurface, t: number, a: number, b: number): number {
  let found = -1;
  for (let i = s.start[a]!; i < s.start[a + 1]!; i++) {
    const o = s.around[i]!;
    if (o === t) continue;
    const c = cornersOfFace(s, o), k = c.indexOf(b);
    if (k < 0) continue;
    if (found >= 0 || c[(k + 1) % 3] !== a) return -1;
    found = o;
  }
  return found;
}

/** The triangle a place lies on: the nearest one, and of those at the same spot the one that looks the same way. */
export function faceAt(s: TextSurface, at: Vec3, normal: Vec3): { face: number; distance: number } {
  const { positions: p, indices: x } = s;
  let best = -1, least = Infinity, score = Infinity;
  for (let t = 0; t < x.length; t += 3) {
    const a = 3 * x[t]!, b = 3 * x[t + 1]!, c = 3 * x[t + 2]!;
    // A box round the triangle that is further off than the best one so far is left out.
    let far = 0;
    for (let d = 0; d < 3; d++) {
      const u = p[a + d]!, v = p[b + d]!, w = p[c + d]!, q = at[d]!;
      const lo = u < v ? (u < w ? u : w) : v < w ? v : w, hi = u > v ? (u > w ? u : w) : v > w ? v : w;
      const o = q < lo ? lo - q : q > hi ? q - hi : 0;
      far += o * o;
    }
    if (far > least * least + 1e-6) continue;
    const d = toTriangle(at, [p[a]!, p[a + 1]!, p[a + 2]!], [p[b]!, p[b + 1]!, p[b + 2]!], [p[c]!, p[c + 1]!, p[c + 2]!]);
    if (d > least + 1e-4) continue;
    const mine = d - 1e-3 * dot(unit(faceNormal(s, t / 3)), normal);
    if (d < least) least = d;
    if (mine < score) { score = mine; best = t / 3; }
  }
  return { face: best, distance: least };
}

/** Distance from a point to a triangle. */
function toTriangle(q: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const w = weightsOn(q, a, b, c);
  if (w && w.every((v) => v >= 0)) {
    return Math.hypot(...[0, 1, 2].map((d) => q[d]! - w[0] * a[d]! - w[1] * b[d]! - w[2] * c[d]!));
  }
  const edge = (u: Vec3, v: Vec3): number => {
    const e = sub(v, u), f = sub(q, u), l = dot(e, e), k = l ? Math.max(0, Math.min(1, dot(e, f) / l)) : 0;
    return Math.hypot(f[0] - k * e[0], f[1] - k * e[1], f[2] - k * e[2]);
  };
  return Math.min(edge(a, b), edge(b, c), edge(c, a));
}
/** The shares of the corners of a triangle in the point straight under `q`; null for a triangle without area. */
export function weightsOn(q: Vec3, a: Vec3, b: Vec3, c: Vec3): [number, number, number] | null {
  const n = cross(sub(b, a), sub(c, a)), l = dot(n, n);
  if (!(l > 0)) return null;
  const v = dot(cross(sub(q, a), sub(c, a)), n) / l, w = dot(cross(sub(b, a), sub(q, a)), n) / l;
  return [1 - v - w, v, w];
}

/** The directions of a text at a place: `x` along the line, `y` up. Up is the model's own up, and on what lies flat its back. */
export function textFrame({ normal, turnDeg }: Pick<TextPlace, 'normal' | 'turnDeg'>): { x: Vec3; y: Vec3; n: Vec3 } {
  const n = unit(normal), up: Vec3 = Math.abs(n[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], k = dot(up, n);
  const y0 = unit([up[0] - k * n[0], up[1] - k * n[1], up[2] - k * n[2]]), x0 = cross(y0, n), a = (turnDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: [0, 1, 2].map((d) => c * x0[d]! + s * y0[d]!) as Vec3, y: [0, 1, 2].map((d) => c * y0[d]! - s * x0[d]!) as Vec3, n };
}

/** A queue that hands out the least first. */
class Queue {
  private keys: number[] = [];
  private items: number[] = [];
  get size(): number { return this.keys.length; }
  add(key: number, item: number): void {
    const { keys, items } = this;
    let i = keys.length;
    keys.push(key); items.push(item);
    while (i) {
      const up = (i - 1) >> 1;
      if (keys[up]! <= key) break;
      keys[i] = keys[up]!; items[i] = items[up]!;
      i = up;
    }
    keys[i] = key; items[i] = item;
  }
  take(): number {
    const { keys, items } = this, out = items[0]!, key = keys.pop()!, item = items.pop()!;
    if (!keys.length) return out;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= keys.length) break;
      if (c + 1 < keys.length && keys[c + 1]! < keys[c]!) c++;
      if (keys[c]! >= key) break;
      keys[i] = keys[c]!; items[i] = items[c]!;
      i = c;
    }
    keys[i] = key; items[i] = item;
    return out;
  }
}

export interface FlatBox { min: readonly [number, number]; max: readonly [number, number] }
/**
 * `rounds`: how often the map is evened out. `most`: more triangles than this are not looked at. `letterMm`: folds smaller than this do not
 * turn the text. `roughMm`: folds and bumps deeper than this are evened out under the letters; less, and the letters follow the skin itself.
 */
export interface FlatMapSizes { marginMm: number; rounds: number; most: number; /** Most points of the even skin: a text out of all proportion to its letters is not laid. */ mostPoints: number; letterMm: number; roughMm: number; /** Two triangles further turned than this have an edge between them. */ creaseDeg: number }

interface Rough { points: number[]; uv: number[]; faces: number[] }

/**
 * The surface under `box` laid flat, the place at 0, 0. What cannot be reached without tearing (the far side of a post, the other side of a
 * gap) is not in it. Null when the place is not on a triangle.
 */
export function flatMap(s: TextSurface, place: TextPlace, box: FlatBox, { marginMm, rounds, most, mostPoints, letterMm, roughMm, creaseDeg }: FlatMapSizes): FlatMap | null {
  const seed = faceAt(s, place.point, place.normal).face;
  if (seed < 0) return null;
  const frame = textFrame(place), c = cornersOfFace(s, seed), margin = Math.max(marginMm, 0.5 * letterMm), near = Math.max(2, 0.6 * (box.max[1] - box.min[1]));
  const rect: Rect = [Math.min(0, box.min[0]) - margin, Math.min(0, box.min[1]) - margin, Math.max(0, box.max[0]) + margin, Math.max(0, box.max[1]) + margin];
  // Large triangles are unfolded, which is exact; a fine skin with its small bumps is walked over instead.
  const long = Math.max(...c.map((v, k) => Math.hypot(...sub(pointAt(s.positions, v), pointAt(s.positions, c[(k + 1) % 3]!)))));
  let best: FlatMap | null = null, least = Infinity, walked: Rough | null = null;
  // `trim`: without what lies under a hem. `bridge`: with it, for a fold too wide to tell from a hem; only when the text runs out of skin otherwise.
  // `close`: only what lies close to the letters, where that has no folds: an edge of the model further out must not bend the text.
  for (const way of long > 0.4 * letterMm ? ['unfold', 'close', 'trim', 'bridge'] : ['close', 'trim', 'bridge']) {
    if (way !== 'unfold' && gridSize(rect, letterMm) > mostPoints) break;
    const whole: Rough = way === 'unfold' ? unfold(s, place, frame, seed, rect, most) : walked ??= walk(s, place, frame, seed, rect, most, 0.35 * letterMm), { points, uv, faces } = way === 'trim' ? trim(s, whole, 0.15 * letterMm) : way === 'close' ? closeTo(s, whole, box, Math.max(1, 0.15 * letterMm), frame, seed, roughMm, Math.cos((creaseDeg * Math.PI) / 180)) : whole;
    if (way === 'bridge' && best && best.faces.length === faces.length) break;
    if (!faces.length) continue;
    const map: FlatMap = { faces: Uint32Array.from(faces), points: Uint32Array.from(points), uv: Float64Array.from(uv), stretch: new Float32Array(2 * faces.length) };
    points.forEach((v, i) => { s.slot[v] = i; });
    const even = way !== 'unfold' ? evenSkin(s, map, rect, letterMm) : null;
    if (even) layEven(s, map, even, { place, frame, near, rounds, letterMm, follow: even.rough <= roughMm, box });
    else { evenOut(s, map, rounds); settle(s, map, place, frame, seed, near); measure(s, map); }
    // How much of it is bad under the text: turned over, or far too long or short.
    let bad = 0;
    const under = (v: number): boolean => { const o = 2 * s.slot[v]!; return map.uv[o]! > box.min[0] && map.uv[o]! < box.max[0] && map.uv[o + 1]! > box.min[1] && map.uv[o + 1]! < box.max[1]; };
    for (let i = 0; i < faces.length; i++) {
      const q = cornersOfFace(s, faces[i]!);
      if (!q.some(under)) continue;
      if (map.stretch[2 * i + 1]! < (map.even ? 0 : 0.3) || (!map.even && map.stretch[2 * i]! > 2)) bad++;
    }
    if (way === 'trim' && faces.length < whole.faces.length && gapUnder(s, faces, map.uv, box)) bad = faces.length;
    if (way === 'close' && (map.even || gapUnder(s, faces, map.uv, box))) bad = faces.length;
    for (const v of points) s.slot[v] = -1;
    if (bad / faces.length < least) { least = bad / faces.length; best = map; }
    if (least < 0.02) break;
  }
  return best;
}

/** What of a rough map lies no further than `beside` from the letters; nothing when that is all of it, or has folds. */
function closeTo(s: TextSurface, whole: Rough, { min, max }: FlatBox, beside: number, { x, y }: { x: Vec3; y: Vec3 }, seed: number, roughMm: number, edge: number): Rough {
  const slot = new Map(whole.points.map((v, i) => [v, i])), near = whole.points.map((_, i) => whole.uv[2 * i]! > min[0] - beside && whole.uv[2 * i]! < max[0] + beside && whole.uv[2 * i + 1]! > min[1] - beside && whole.uv[2 * i + 1]! < max[1] + beside), n = cross(x, y);
  // From the place outwards, and not over a sharp edge.
  const open = new Set(whole.faces.filter((t) => cornersOfFace(s, t).some((v) => near[slot.get(v)!]))), faces = open.delete(seed) ? [seed] : [];
  for (let i = 0; i < faces.length; i++) {
    const c = cornersOfFace(s, faces[i]!), way = unit(faceNormal(s, faces[i]!));
    for (let k = 0; k < 3; k++) { const o = across(s, faces[i]!, c[k]!, c[(k + 1) % 3]!); if (open.has(o) && dot(way, unit(faceNormal(s, o))) > edge) { open.delete(o); faces.push(o); } }
  }
  const used = [...new Set(faces.flatMap((t) => cornersOfFace(s, t)))], none: Rough = { ...whole, points: [], uv: [], faces: [] };
  if (!faces.length || faces.length === whole.faces.length) return none;
  if (offBowl(Float64Array.from(used.flatMap((v) => { const p = pointAt(s.positions, v); return [dot(p, x), dot(p, y), dot(p, n)]; }))) > roughMm) return none;
  return { ...whole, points: used, uv: used.flatMap((v) => [whole.uv[2 * slot.get(v)!]!, whole.uv[2 * slot.get(v)! + 1]!]), faces };
}

/**
 * The map of a fine skin, made on the skin as it is without its folds: the letters keep their shape there, whatever the folds below do. That
 * even skin is a small grid, so this takes the same short time however fine the model is. `follow`: there are no folds to speak of, and the
 * letters follow the skin itself.
 */
function layEven(s: TextSurface, map: FlatMap, first: EvenSkin, o: { place: TextPlace; frame: { x: Vec3; y: Vec3 }; near: number; rounds: number; letterMm: number; follow: boolean; box: FlatBox }): void {
  const g = first.grid, { nx, ny, x0, y0, step } = g, n = nx * ny, indices: number[] = [], uv = map.uv;
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i; if (g.known[a] && g.known[a + 1] && g.known[a + nx] && g.known[a + nx + 1]) indices.push(a, a + 1, a + nx + 1, a, a + nx + 1, a + nx); }
  const flat = textSurface({ positions: Float32Array.from(g.points), indices: Uint32Array.from(indices) }), used = [...new Set(indices)], cells = indices.length / 3;
  const sheet: FlatMap = { faces: Uint32Array.from({ length: cells }, (_, i) => i), points: Uint32Array.from(used), uv: Float64Array.from(used.flatMap((v) => [x0 + (v % nx) * step, y0 + Math.floor(v / nx) * step])), stretch: new Float32Array(2 * cells) };
  used.forEach((v, i) => { flat.slot[v] = i; });
  // Every point of the skin belongs straight over its point of the even one, so that the sides of letters stand up straight.
  const over = (p: Vec3, u: number, w: number): [number, number] => {
    for (let k = 0; k < 3; k++) {
      const e = first.at(u, w), d = sub(p, e.point), E = dot(e.u, e.u), F = dot(e.u, e.v), G = dot(e.v, e.v), a = dot(d, e.u), b = dot(d, e.v), q = E * G - F * F;
      if (!(q > 1e-6)) break;
      u += Math.max(-1, Math.min(1, (a * G - b * F) / q)); w += Math.max(-1, Math.min(1, (b * E - a * F) / q));
    }
    return [u, w];
  };
  const cellOf = (u: number, w: number): number => Math.max(0, Math.min(ny - 2, Math.floor((w - y0) / step))) * nx + Math.max(0, Math.min(nx - 2, Math.floor((u - x0) / step)));
  const number = new Map<number, number>();
  for (let i = 0; i < cells; i += 2) number.set(indices[3 * i]!, i);
  evenOut(flat, sheet, o.rounds);
  const [pu, pw] = over(o.place.point, 0, 0), here = number.get(cellOf(pu, pw)) ?? -1;
  if (here >= 0) {
    const upper = (pw - y0) / step - Math.floor((pw - y0) / step) > (pu - x0) / step - Math.floor((pu - x0) / step) ? 1 : 0;
    settle(flat, sheet, { ...o.place, point: first.at(pu, pw).point }, o.frame, here + upper, o.near);
    if (!o.follow) level(flat, sheet, o.place, o.box);
  }
  measure(flat, sheet);
  const laid = new Float64Array(2 * n).fill(NaN);
  used.forEach((v, i) => { laid[2 * v] = sheet.uv[2 * i]!; laid[2 * v + 1] = sheet.uv[2 * i + 1]!; });
  extend(laid, 2, nx, ny);
  const out = new Float64Array(3), cell = new Int32Array(map.points.length);
  map.points.forEach((v, i) => {
    const [u, w] = over(pointAt(s.positions, v), uv[2 * i]!, uv[2 * i + 1]!);
    cell[i] = number.get(cellOf(u, w)) ?? -1;
    between(g, laid, 2, u, w, 0, out); uv[2 * i] = out[0]!;
    between(g, laid, 2, u, w, 1, out); uv[2 * i + 1] = out[0]!;
  });
  if (o.follow) { measure(s, map); return; }
  untangle(s, map);
  map.faces.forEach((t, i) => {
    const [a, b, c] = cornersOfFace(s, t).map((v) => s.slot[v]!) as [number, number, number], q = cell[a]!, right = (uv[2 * b]! - uv[2 * a]!) * (uv[2 * c + 1]! - uv[2 * a + 1]!) - (uv[2 * b + 1]! - uv[2 * a + 1]!) * (uv[2 * c]! - uv[2 * a]!) > 0;
    map.stretch[2 * i] = q < 0 ? 1 : sheet.stretch[2 * q]!;
    map.stretch[2 * i + 1] = right ? (q < 0 ? 1 : sheet.stretch[2 * q + 1]!) : -1;
  });
  map.even = skinOf(regrid(first, sheet, indices, flat.slot, o.letterMm), s, map, o.letterMm);
  map.even.reach(s, map);
}

/**
 * Turns the map about the place so that the whole line lies level, not only the place that was clicked: a pleat leans to one side, and a text
 * that is upright on it slopes on the skirt.
 */
function level(s: TextSurface, m: FlatMap, place: TextPlace, { min, max }: FlatBox): void {
  const up: Vec3 = Math.abs(place.normal[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], uv = m.uv, turn = (place.turnDeg * Math.PI) / 180;
  let x = 0, y = 0;
  for (const t of m.faces) {
    const c = cornersOfFace(s, t), [a, b, d] = c.map((v) => 2 * s.slot[v]!) as [number, number, number], mid = [(uv[a]! + uv[b]! + uv[d]!) / 3, (uv[a + 1]! + uv[b + 1]! + uv[d + 1]!) / 3];
    if (mid[0]! < min[0] || mid[0]! > max[0] || mid[1]! < min[1] || mid[1]! > max[1]) continue;
    const A = pointAt(s.positions, c[0]), e = sub(pointAt(s.positions, c[1]), A), f = sub(pointAt(s.positions, c[2]), A), E = dot(e, e), F = dot(e, f), G = dot(f, f), q = E * G - F * F, p = dot(up, e), r = dot(up, f);
    if (!(q > 1e-12)) continue;
    // The way up along the skin, in the map. Steep skin counts for more than level skin, which has no way up.
    const j = (p * G - r * F) / q, k = (r * E - p * F) / q, size = Math.sqrt(q);
    x += size * (j * (uv[b]! - uv[a]!) + k * (uv[d]! - uv[a]!)); y += size * (j * (uv[b + 1]! - uv[a + 1]!) + k * (uv[d + 1]! - uv[a + 1]!));
  }
  if (!(Math.hypot(x, y) > 0)) return;
  const by = Math.atan2(Math.cos(turn), Math.sin(turn)) - Math.atan2(y, x), cs = Math.cos(by), sn = Math.sin(by);
  for (let i = 0; i < uv.length; i += 2) { const u = uv[i]!, w = uv[i + 1]!; uv[i] = cs * u - sn * w; uv[i + 1] = sn * u + cs * w; }
}

/** Points of a grid without a value go straight on from those beside them. */
function extend(f: Float64Array, size: number, nx: number, ny: number): void {
  for (let round = 0; round < nx + ny; round++) {
    const fill: [number, number[]][] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, all = new Array<number>(size).fill(0);
      if (!Number.isNaN(f[size * k]!)) continue;
      let many = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const i2 = i + 2 * a, j2 = j + 2 * b, k1 = k + a + b * nx, k2 = k + 2 * (a + b * nx);
        if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny || Number.isNaN(f[size * k1]!) || Number.isNaN(f[size * k2]!)) continue;
        for (let d = 0; d < size; d++) all[d]! += 2 * f[size * k1 + d]! - f[size * k2 + d]!;
        many++;
      }
      if (many) fill.push([k, all.map((v) => v / many)]);
    }
    if (!fill.length) break;
    for (const [k, v] of fill) f.set(v, size * k);
  }
  for (let i = 0; i < f.length; i++) if (Number.isNaN(f[i]!)) f[i] = 0;
}

/** The even skin in rows along the map it was laid to. */
function regrid(first: EvenSkin, sheet: FlatMap, indices: readonly number[], slot: Int32Array, letterMm: number): Grid {
  const g = first.grid, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < sheet.uv.length; i++) { lo[i % 2] = Math.min(lo[i % 2]!, sheet.uv[i]!); hi[i % 2] = Math.max(hi[i % 2]!, sheet.uv[i]!); }
  // The map may have come out somewhat larger than planned; a far larger one gets wider squares, not more of them.
  const step = Math.max(gridStep(letterMm), Math.sqrt(((hi[0]! - lo[0]!) * (hi[1]! - lo[1]!)) / (4 * g.nx * g.ny + 400)));
  const [x0, y0] = lo as [number, number], nx = Math.max(4, Math.ceil((hi[0]! - x0) / step) + 1), ny = Math.max(4, Math.ceil((hi[1]! - y0) / step) + 1), points = new Float64Array(3 * nx * ny).fill(NaN), known = new Uint8Array(nx * ny);
  for (let t = 0; t < indices.length; t += 3) {
    const v = [indices[t]!, indices[t + 1]!, indices[t + 2]!], q = v.map((o): Vec3 => [sheet.uv[2 * slot[o]!]!, sheet.uv[2 * slot[o]! + 1]!, 0]) as [Vec3, Vec3, Vec3];
    const from = [0, 1].map((d) => Math.max(0, Math.ceil((Math.min(q[0][d]!, q[1][d]!, q[2][d]!) - lo[d]!) / step - 1e-6))), to = [0, 1].map((d) => Math.min((d ? ny : nx) - 1, Math.floor((Math.max(q[0][d]!, q[1][d]!, q[2][d]!) - lo[d]!) / step + 1e-6)));
    for (let j = from[1]!; j <= to[1]!; j++) for (let i = from[0]!; i <= to[0]!; i++) {
      const k = j * nx + i;
      if (known[k]) continue;
      const w = weightsOn([x0 + i * step, y0 + j * step, 0], ...q);
      if (!w || w.some((x) => x < -1e-6)) continue;
      const u = v.reduce((sum, o, c) => sum + w[c]! * (g.x0 + (o % g.nx) * g.step), 0), y = v.reduce((sum, o, c) => sum + w[c]! * (g.y0 + Math.floor(o / g.nx) * g.step), 0);
      points.set(first.at(u, y).point, 3 * k); known[k] = 1;
    }
  }
  extend(points, 3, nx, ny);
  return { x0, y0, step, nx, ny, points, known };
}

/** Where small triangles were turned over by the folds, their points go to the middle of those around, over a slowly growing patch, until all lie the right way. */
function untangle(s: TextSurface, m: FlatMap): void {
  const uv = m.uv, corner = new Int32Array(3 * m.faces.length), links = new Map<number, number[]>(), loose = new Set<number>();
  m.faces.forEach((t, i) => cornersOfFace(s, t).forEach((v, k) => { corner[3 * i + k] = s.slot[v]!; }));
  // Points on the rim of the map stay.
  const turns = new Int32Array(m.points.length), rim = new Uint8Array(m.points.length);
  for (let i = 0; i < corner.length; i++) turns[corner[i]!]!++;
  const beside = (i: number): number[] => {
    let l = links.get(i);
    if (!l) {
      const v = m.points[i]!, set = new Set<number>();
      for (let j = s.start[v]!; j < s.start[v + 1]!; j++) for (const o of cornersOfFace(s, s.around[j]!)) if (o !== v && s.slot[o]! >= 0) set.add(s.slot[o]!);
      links.set(i, l = [...set]);
      if (turns[i]! < s.start[v + 1]! - s.start[v]!) rim[i] = 1;
    }
    return l;
  };
  for (let round = 0; round < 40; round++) {
    let bad = 0;
    for (let i = 0; i < corner.length; i += 3) {
      const a = 2 * corner[i]!, b = 2 * corner[i + 1]!, c = 2 * corner[i + 2]!;
      if ((uv[b]! - uv[a]!) * (uv[c + 1]! - uv[a + 1]!) - (uv[b + 1]! - uv[a + 1]!) * (uv[c]! - uv[a]!) <= 1e-9) { bad++; for (const o of [a, b, c]) { loose.add(o / 2); if (round > 3) for (const q of beside(o / 2)) loose.add(q); } }
    }
    if (!bad) return;
    for (let again = 0; again < 6; again++) for (const i of loose) {
      const l = beside(i);
      if (rim[i] || l.length < 3) continue;
      let x = 0, y = 0;
      for (const o of l) { x += uv[2 * o]!; y += uv[2 * o + 1]!; }
      uv[2 * i] = x / l.length; uv[2 * i + 1] = y / l.length;
    }
  }
}

const outside = (ax: number, ay: number, bx: number, by: number, [x0, y0, x1, y1]: Rect): boolean => Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1;

/** Triangle after triangle turned flat beside the one before, the nearest first: exact on flat, round and conical surfaces. */
function unfold(s: TextSurface, place: TextPlace, frame: { x: Vec3; y: Vec3 }, seed: number, rect: Rect, most: number): Rough {
  const { positions: p, slot, face } = s, points: number[] = [], uv: number[] = [], faces: number[] = [];
  const put = (v: number, u: number, w: number): void => { slot[v] = points.length; points.push(v); uv.push(u, w); };
  // The first triangle keeps its shape: turned flat about the place, not pressed flat.
  const c = cornersOfFace(s, seed), fn = unit(faceNormal(s, seed)), k0 = dot(frame.y, fn), q0: Vec3 = [frame.y[0] - k0 * fn[0], frame.y[1] - k0 * fn[1], frame.y[2] - k0 * fn[2]];
  const y = unit(Math.hypot(...q0) > 1e-3 ? q0 : sub(pointAt(p, c[1]), pointAt(p, c[0]))), x = cross(y, fn);
  for (const v of c) { const d = sub(pointAt(p, v), place.point); put(v, dot(d, x), dot(d, y)); }
  const queue = new Queue(), edges = (t: number): void => {
    const q = cornersOfFace(s, t);
    for (let k = 0; k < 3; k++) {
      const a = 2 * slot[q[k]!]!, b = 2 * slot[q[(k + 1) % 3]!]!, ax = uv[a]!, ay = uv[a + 1]!, bx = uv[b]!, by = uv[b + 1]!;
      if (outside(ax, ay, bx, by, rect)) continue;
      const ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey, h = l ? Math.max(0, Math.min(1, -(ax * ex + ay * ey) / l)) : 0;
      queue.add(Math.hypot(ax + h * ex, ay + h * ey), 3 * t + k);
    }
  };
  face[seed] = 0; faces.push(seed); edges(seed);
  // On a rough skin the flat pieces come to lie over each other without end: it stops when there is far more of them than there is room.
  const room = 3 * (rect[2] - rect[0]) * (rect[3] - rect[1]);
  let laid = 0;
  while (queue.size && faces.length < most && laid < room) {
    const e = queue.take(), t = Math.floor(e / 3), k = e % 3, q = cornersOfFace(s, t), a = q[k]!, b = q[(k + 1) % 3]!, o = across(s, t, a, b);
    if (o < 0 || face[o]! >= 0) continue;
    const third = cornersOfFace(s, o).find((v) => v !== a && v !== b)!, A = pointAt(p, a), ab = sub(pointAt(p, b), A), ac = sub(pointAt(p, third), A), long = Math.hypot(...ab);
    const ia = 2 * slot[a]!, ib = 2 * slot[b]!, ux = uv[ib]! - uv[ia]!, uy = uv[ib + 1]! - uv[ia + 1]!, lu = Math.hypot(ux, uy);
    const along = dot(ac, ab) / long, high = Math.sqrt(Math.max(0, dot(ac, ac) - along * along)), k1 = along / long, k2 = high / (lu || 1);
    const nu = uv[ia]! + k1 * ux + k2 * uy, nv = uv[ia + 1]! + k1 * uy - k2 * ux;
    if (slot[third]! < 0) put(third, nu, nv);
    else {
      // Reached from another side before. Far from there it is where the map would close round a post: it stays open.
      const i = 2 * slot[third]!, off = Math.hypot(uv[i]! - nu, uv[i + 1]! - nv);
      if (off > Math.max(1.5, 0.5 * long, 0.25 * Math.hypot(nu, nv))) continue;
    }
    const size = (long * high) / 2;
    if (size < room / 3) laid += size;
    face[o] = faces.length; faces.push(o); edges(o);
  }
  for (const v of points) slot[v] = -1;
  for (const t of faces) face[t] = -1;
  return { points, uv, faces };
}

/**
 * From point to point over the skin as it is without its small folds: every step is measured flat on that, in directions carried along from
 * the place (after the "discrete exponential map" of Schmidt, Grimm and Wyvill, 2006).
 */
function walk(s: TextSurface, place: TextPlace, frame: { x: Vec3; y: Vec3 }, seed: number, rect: Rect, most: number, smoothMm: number): Rough {
  const { positions: p, slot, indices, first, start, around } = s, [px, py, pz] = place.point;
  // The skin that hangs together with the place and is near enough to be under the text at all.
  const far = Math.hypot(Math.max(-rect[0], rect[2]), Math.max(-rect[1], rect[3])) + 2, ids: number[] = [], link: number[] = [0], to: number[] = [];
  const take = (v: number): void => { if (slot[v]! < 0) { slot[v] = ids.length; ids.push(v); } };
  cornersOfFace(s, seed).forEach(take);
  for (let i = 0; i < ids.length; i++) {
    const v = ids[i]!, from = to.length;
    if (ids.length < most / 2 && (i < 3 || (p[3 * v]! - px) ** 2 + (p[3 * v + 1]! - py) ** 2 + (p[3 * v + 2]! - pz) ** 2 < far * far)) for (let j = start[v]!; j < start[v + 1]!; j++) for (let k = 0; k < 3; k++) {
      const o = first[indices[3 * around[j]! + k]!]!;
      if (o === v) continue;
      take(o);
      const l = slot[o]!;
      let had = false;
      for (let q = from; q < to.length && !had; q++) had = to[q] === l;
      if (!had) to.push(l);
    }
    link.push(to.length);
  }
  const n = ids.length, P = new Float64Array(3 * n), edges = Int32Array.from(to), ends = Int32Array.from(link);
  // The way each point looks, evened out over about a third of a letter.
  let now = new Float64Array(3 * n), was = new Float64Array(3 * n), edge = 0;
  for (let i = 0; i < n; i++) {
    const v = ids[i]!;
    for (let d = 0; d < 3; d++) P[3 * i + d] = p[3 * v + d]!;
    for (let j = start[v]!; j < start[v + 1]!; j++) {
      const t = 3 * around[j]!, a = 3 * indices[t]!, b = 3 * indices[t + 1]!, c = 3 * indices[t + 2]!, x1 = p[b]! - p[a]!, y1 = p[b + 1]! - p[a + 1]!, z1 = p[b + 2]! - p[a + 2]!, x2 = p[c]! - p[a]!, y2 = p[c + 1]! - p[a + 1]!, z2 = p[c + 2]! - p[a + 2]!;
      now[3 * i]! += y1 * z2 - z1 * y2; now[3 * i + 1]! += z1 * x2 - x1 * z2; now[3 * i + 2]! += x1 * y2 - y1 * x2;
    }
    const l = Math.sqrt(now[3 * i]! ** 2 + now[3 * i + 1]! ** 2 + now[3 * i + 2]! ** 2) || 1;
    for (let d = 0; d < 3; d++) now[3 * i + d]! /= l;
  }
  for (let j = 0, i = 0; j < edges.length; j++) { while (ends[i + 1]! <= j) i++; const o = 3 * edges[j]!; edge += Math.sqrt((P[o]! - P[3 * i]!) ** 2 + (P[o + 1]! - P[3 * i + 1]!) ** 2 + (P[o + 2]! - P[3 * i + 2]!) ** 2) / edges.length; }
  const calm = (ends: Int32Array, edges: Int32Array, own: Float64Array | null, rounds: number): void => {
    for (let r = 0; r < rounds; r++) {
      [now, was] = [was, now];
      for (let i = 0; i + 1 < ends.length; i++) {
        const m = own ? own[i]! : 1;
        let x = m * was[3 * i]!, y = m * was[3 * i + 1]!, z = m * was[3 * i + 2]!;
        for (let j = ends[i]!; j < ends[i + 1]!; j++) { const q = edges[j]!, o = 3 * q, w = own ? own[q]! : 1; x += w * was[o]!; y += w * was[o + 1]!; z += w * was[o + 2]!; }
        const l = Math.sqrt(x * x + y * y + z * z) || 1;
        now[3 * i] = x / l; now[3 * i + 1] = y / l; now[3 * i + 2] = z / l;
      }
    }
  };
  // Where the points lie close, first in clumps of them, which takes far fewer rounds; what is left between the clumps goes in a few more.
  const clump = 0.4 * smoothMm;
  if (edge > 0.7 * clump) calm(ends, edges, null, Math.max(1, Math.ceil(2 * (smoothMm / (edge || 1)) ** 2)));
  else {
    const of = new Int32Array(n).fill(-1), size: number[] = [], sum: number[] = [], stack: number[] = [];
    for (let i = 0; i < n; i++) {
      if (of[i]! >= 0) continue;
      const c = size.length;
      let x = 0, y = 0, z = 0, many = 0;
      of[i] = c; stack.push(i);
      while (stack.length) {
        const q = stack.pop()!;
        x += now[3 * q]!; y += now[3 * q + 1]!; z += now[3 * q + 2]!; many++;
        for (let j = ends[q]!; j < ends[q + 1]!; j++) { const o = edges[j]!; if (of[o]! < 0 && (P[3 * o]! - P[3 * i]!) ** 2 + (P[3 * o + 1]! - P[3 * i + 1]!) ** 2 + (P[3 * o + 2]! - P[3 * i + 2]!) ** 2 < 0.36 * clump * clump) { of[o] = c; stack.push(o); } }
      }
      size.push(many); sum.push(x, y, z);
    }
    const beside = size.map(() => new Set<number>());
    for (let i = 0; i < n; i++) for (let j = ends[i]!; j < ends[i + 1]!; j++) if (of[edges[j]!] !== of[i]) beside[of[i]!]!.add(of[edges[j]!]!);
    const rows = [0], cols: number[] = [];
    for (const b of beside) { cols.push(...b); rows.push(cols.length); }
    const fine = now.length;
    now = Float64Array.from(sum); was = new Float64Array(sum.length);
    for (let c = 0; c < size.length; c++) { const l = Math.sqrt(now[3 * c]! ** 2 + now[3 * c + 1]! ** 2 + now[3 * c + 2]! ** 2) || 1; for (let d = 0; d < 3; d++) now[3 * c + d]! /= l; }
    calm(Int32Array.from(rows), Int32Array.from(cols), Float64Array.from(size), 12);
    const rough = now;
    now = new Float64Array(fine); was = new Float64Array(fine);
    for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) now[3 * i + d] = rough[3 * of[i]! + d]!;
    calm(ends, edges, null, Math.min(24, Math.ceil(2 * (clump / (edge || 1)) ** 2)));
  }

  const all = new Float64Array(2 * n), dirs = new Float64Array(3 * n), state = new Uint8Array(n), queue = new Queue();
  const put = (i: number, u: number, w: number, x: number, y: number, z: number): void => {
    const nx = now[3 * i]!, ny = now[3 * i + 1]!, nz = now[3 * i + 2]!, k = x * nx + y * ny + z * nz, dx = x - k * nx, dy = y - k * ny, dz = z - k * nz, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    all[2 * i] = u; all[2 * i + 1] = w; dirs[3 * i] = dx / l; dirs[3 * i + 1] = dy / l; dirs[3 * i + 2] = dz / l;
    if (!state[i]) state[i] = 1;
    queue.add(Math.sqrt(u * u + w * w), i);
  };
  for (let i = 0; i < 3; i++) { const d: Vec3 = [P[3 * i]! - px, P[3 * i + 1]! - py, P[3 * i + 2]! - pz], m: Vec3 = [now[3 * i]!, now[3 * i + 1]!, now[3 * i + 2]!], k = dot(frame.x, m), x = unit([frame.x[0] - k * m[0], frame.x[1] - k * m[1], frame.x[2] - k * m[2]]); put(i, dot(d, x), dot(d, cross(m, x)), ...x); }
  while (queue.size) {
    const i = queue.take();
    if (state[i] === 2) continue;
    state[i] = 2;
    if (all[2 * i]! < rect[0] || all[2 * i + 1]! < rect[1] || all[2 * i]! > rect[2] || all[2 * i + 1]! > rect[3]) continue;
    for (let j = ends[i]!; j < ends[i + 1]!; j++) {
      const o = edges[j]!;
      if (state[o] === 2) continue;
      // From all its neighbours that have their place, the nearer the more.
      let u = 0, w = 0, sum = 0, X = 0, Y = 0, Z = 0;
      for (let a = ends[o]!; a < ends[o + 1]!; a++) {
        const q = edges[a]!;
        if (state[q] !== 2) continue;
        let mx = now[3 * q]! + now[3 * o]!, my = now[3 * q + 1]! + now[3 * o + 1]!, mz = now[3 * q + 2]! + now[3 * o + 2]!;
        const l = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
        mx /= l; my /= l; mz /= l;
        let x = dirs[3 * q]!, y = dirs[3 * q + 1]!, z = dirs[3 * q + 2]!;
        const k = x * mx + y * my + z * mz;
        x -= k * mx; y -= k * my; z -= k * mz;
        const e = Math.sqrt(x * x + y * y + z * z) || 1;
        x /= e; y /= e; z /= e;
        const dx = P[3 * o]! - P[3 * q]!, dy = P[3 * o + 1]! - P[3 * q + 1]!, dz = P[3 * o + 2]! - P[3 * q + 2]!, weight = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9);
        u += weight * (all[2 * q]! + dx * x + dy * y + dz * z);
        w += weight * (all[2 * q + 1]! + dx * (my * z - mz * y) + dy * (mz * x - mx * z) + dz * (mx * y - my * x));
        X += weight * x; Y += weight * y; Z += weight * z; sum += weight;
      }
      if (sum) put(o, u / sum, w / sum, X, Y, Z);
    }
  }
  for (const v of ids) slot[v] = -1;
  const points: number[] = [], uv: number[] = [];
  ids.forEach((v, i) => { if (state[i]) { slot[v] = points.length; points.push(v); uv.push(all[2 * i]!, all[2 * i + 1]!); } });

  // The triangles between them, as far as they hang together; one whose corners were reached from two sides of a post is left out.
  const faces: number[] = [seed], fits = (t: number): boolean => {
    const c = cornersOfFace(s, t);
    if (c.some((v) => slot[v]! < 0)) return false;
    return c.every((v, k) => { const o = c[(k + 1) % 3]!, a = 2 * slot[v]!, b = 2 * slot[o]!; return Math.hypot(uv[b]! - uv[a]!, uv[b + 1]! - uv[a + 1]!) < 2.5 * Math.hypot(...sub(pointAt(p, o), pointAt(p, v))) + smoothMm; });
  };
  s.face[seed] = 0;
  for (let i = 0; i < faces.length && faces.length < most; i++) {
    const c = cornersOfFace(s, faces[i]!);
    for (let k = 0; k < 3; k++) { const o = across(s, faces[i]!, c[k]!, c[(k + 1) % 3]!); if (o >= 0 && s.face[o]! < 0 && fits(o)) { s.face[o] = 0; faces.push(o); } }
  }
  for (const t of faces) s.face[t] = -1;
  return hung(s, points, uv, faces);
}

/** What of a rough map the triangles hang on: points without one would float freely. Hands `s.slot` back empty. */
function hung(s: TextSurface, points: number[], uv: number[], faces: number[]): Rough {
  const used = new Set<number>(), out: Rough = { points: [], uv: [], faces };
  for (const t of faces) for (const v of cornersOfFace(s, t)) used.add(v);
  points.forEach((v, i) => { s.slot[v] = -1; if (used.has(v)) { out.points.push(v); out.uv.push(uv[2 * i]!, uv[2 * i + 1]!); } });
  return out;
}

function trim(s: TextSurface, { points, uv, faces }: Rough, least: number): Rough {
  points.forEach((v, i) => { s.slot[v] = i; });
  return hung(s, points, uv, unfolded(s, faces, uv, least));
}

/** Whether the map ends under the text although the skin goes on. */
function gapUnder(s: TextSurface, faces: readonly number[], uv: ArrayLike<number>, { min, max }: FlatBox): boolean {
  const under = (v: number): boolean => { const o = 2 * s.slot[v]!; return uv[o]! > min[0] && uv[o]! < max[0] && uv[o + 1]! > min[1] && uv[o + 1]! < max[1]; };
  for (const t of faces) s.face[t] = 1;
  const gap = faces.some((t) => { const q = cornersOfFace(s, t); return q.some(under) && [0, 1, 2].some((k) => { const o = across(s, t, q[k]!, q[(k + 1) % 3]!); return o >= 0 && s.face[o]! < 0 && (under(q[k]!) || under(q[(k + 1) % 3]!)); }); });
  for (const t of faces) s.face[t] = -1;
  return gap;
}

/**
 * Without the places where the skin turns back under itself, such as behind the hem of a ribbon, and what lies beyond them. Where it turns
 * back over less than `least` mm, roughness or a narrow fold, it stays: untangling lays that out again. When that leaves a gap under the text,
 * the whole fold is laid out instead (`bridge`); one too deep for it is found when the letters are looked at.
 */
function unfolded(s: TextSurface, faces: number[], uv: readonly number[], least: number): number[] {
  const size = (t: number): number => { const [a, b, c] = cornersOfFace(s, t).map((v) => 2 * s.slot[v]!) as [number, number, number]; return ((uv[b]! - uv[a]!) * (uv[c + 1]! - uv[a + 1]!) - (uv[b + 1]! - uv[a + 1]!) * (uv[c]! - uv[a]!)) / 2; };
  /** 1: to look at, 2: turned under, 3: kept. */
  const state = new Map(faces.map((t) => [t, 1])), beside = (t: number): number[] => { const c = cornersOfFace(s, t); return [0, 1, 2].map((k) => across(s, t, c[k]!, c[(k + 1) % 3]!)); };
  const seen = new Set<number>();
  for (const t of faces) {
    if (seen.has(t) || size(t) > 0) continue;
    const group = [t];
    let all = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    seen.add(t);
    for (let i = 0; i < group.length; i++) {
      all -= size(group[i]!);
      for (const v of cornersOfFace(s, group[i]!)) { const o = 2 * s.slot[v]!; x0 = Math.min(x0, uv[o]!); x1 = Math.max(x1, uv[o]!); y0 = Math.min(y0, uv[o + 1]!); y1 = Math.max(y1, uv[o + 1]!); }
      for (const o of beside(group[i]!)) if (state.has(o) && !seen.has(o) && size(o) <= 0) { seen.add(o); group.push(o); }
    }
    if (all > least * Math.max(least, Math.hypot(x1 - x0, y1 - y0))) for (const g of group) state.set(g, 2);
  }
  const kept = [faces[0]!];
  state.set(faces[0]!, 3);
  for (let i = 0; i < kept.length; i++) for (const o of beside(kept[i]!)) if (state.get(o) === 1) { state.set(o, 3); kept.push(o); }
  return kept;
}

/** The three corners of each triangle as it is when laid flat by itself: 0,0 · l,0 · x,y. */
function ownShape(s: TextSurface, t: number): [number, number, number] {
  const [a, b, c] = cornersOfFace(s, t), A = pointAt(s.positions, a), ab = sub(pointAt(s.positions, b), A), ac = sub(pointAt(s.positions, c), A), l = Math.hypot(...ab) || 1e-9, x = dot(ac, ab) / l;
  return [l, x, Math.sqrt(Math.max(1e-18, dot(ac, ac) - x * x))];
}

function measure(s: TextSurface, m: FlatMap): void {
  m.faces.forEach((t, i) => {
    const [l, x, y] = ownShape(s, t), [a, b, c] = cornersOfFace(s, t).map((v) => 2 * s.slot[v]!) as [number, number, number], uv = m.uv;
    const e1x = uv[b]! - uv[a]!, e1y = uv[b + 1]! - uv[a + 1]!, e2x = uv[c]! - uv[a]!, e2y = uv[c + 1]! - uv[a + 1]!;
    const p = e1x / l, q = e1y / l, r = y ? (e2x - p * x) / y : 0, w = y ? (e2y - q * x) / y : 0;
    const E = (p + w) / 2, F = (p - w) / 2, G = (q + r) / 2, H = (q - r) / 2, Q = Math.hypot(E, H), R = Math.hypot(F, G);
    m.stretch[2 * i] = Q + R; m.stretch[2 * i + 1] = Q - R; // below 0: turned over
  });
}

function evenOut(s: TextSurface, m: FlatMap, rounds: number): void {
  const n = m.points.length, f = m.faces.length, uv = m.uv;
  measure(s, m);
  let off = 0;
  for (let i = 0; i < 2 * f; i++) off = Math.max(off, Math.abs(m.stretch[i]! - 1));
  if (off < 1e-4) return;
  const corner = new Int32Array(3 * f), shape = new Float64Array(6 * f), cot = new Float64Array(3 * f), count = new Uint32Array(n + 1);
  m.faces.forEach((t, i) => {
    const q = cornersOfFace(s, t), [l, x, y] = ownShape(s, t), P = [0, 0, l, 0, x, y];
    for (let k = 0; k < 3; k++) {
      corner[3 * i + k] = s.slot[q[k]!]!;
      // The edge from corner k to the next, and the angle opposite it.
      const a = 2 * k, b = 2 * ((k + 1) % 3), o = 2 * ((k + 2) % 3), ax = P[a]! - P[o]!, ay = P[a + 1]! - P[o + 1]!, bx = P[b]! - P[o]!, by = P[b + 1]! - P[o + 1]!;
      cot[3 * i + k] = Math.max(0.05, Math.min(20, (ax * bx + ay * by) / Math.max(1e-12, Math.abs(ax * by - ay * bx))));
      shape[6 * i + a] = P[b]! - P[a]!; shape[6 * i + a + 1] = P[b + 1]! - P[a + 1]!;
      count[corner[3 * i + k]! + 1]! += 2;
    }
  });
  // One row per point: its neighbours, an edge between two triangles twice.
  for (let v = 0; v < n; v++) count[v + 1]! += count[v]!;
  const next = count.slice(0, n), to = new Int32Array(count[n]!), weight = new Float64Array(count[n]!), own = new Float64Array(n);
  for (let i = 0; i < f; i++) for (let k = 0; k < 3; k++) {
    const a = corner[3 * i + k]!, b = corner[3 * i + ((k + 1) % 3)]!, w = cot[3 * i + k]!;
    to[next[a]!] = b; weight[next[a]!++] = w; to[next[b]!] = a; weight[next[b]!++] = w;
    own[a]! += w; own[b]! += w;
  }
  const times = (v: Float64Array, out: Float64Array): void => {
    for (let i = 0; i < n; i++) {
      let x = own[i]! * v[2 * i]!, y = own[i]! * v[2 * i + 1]!;
      for (let j = count[i]!; j < count[i + 1]!; j++) { const o = 2 * to[j]!, w = weight[j]!; x -= w * v[o]!; y -= w * v[o + 1]!; }
      out[2 * i] = x; out[2 * i + 1] = y;
    }
  };
  const want = new Float64Array(2 * n), r = new Float64Array(2 * n), z = new Float64Array(2 * n), d = new Float64Array(2 * n), Ad = new Float64Array(2 * n);
  for (let round = 0; round < rounds; round++) {
    want.fill(0);
    for (let i = 0; i < f; i++) {
      let c = 0, q = 0;
      for (let k = 0; k < 3; k++) {
        const a = 2 * corner[3 * i + k]!, b = 2 * corner[3 * i + ((k + 1) % 3)]!, w = cot[3 * i + k]!, ex = shape[6 * i + 2 * k]!, ey = shape[6 * i + 2 * k + 1]!, ux = uv[b]! - uv[a]!, uy = uv[b + 1]! - uv[a + 1]!;
        c += w * (ex * ux + ey * uy); q += w * (ex * uy - ey * ux);
      }
      const l = Math.hypot(c, q) || 1;
      c /= l; q /= l;
      for (let k = 0; k < 3; k++) {
        const a = 2 * corner[3 * i + k]!, b = 2 * corner[3 * i + ((k + 1) % 3)]!, w = cot[3 * i + k]!, ex = shape[6 * i + 2 * k]!, ey = shape[6 * i + 2 * k + 1]!, gx = w * (c * ex - q * ey), gy = w * (q * ex + c * ey);
        want[b]! += gx; want[b + 1]! += gy; want[a]! -= gx; want[a + 1]! -= gy;
      }
    }
    // Conjugate gradients from where the map is now.
    times(uv, Ad);
    let rz = 0;
    for (let i = 0; i < 2 * n; i++) { r[i] = want[i]! - Ad[i]!; z[i] = r[i]! / own[i >> 1]!; d[i] = z[i]!; rz += r[i]! * z[i]!; }
    const stop = rz * 1e-5;
    for (let it = 0; it < 40 && rz > stop && rz > 1e-14; it++) {
      times(d, Ad);
      let dAd = 0;
      for (let i = 0; i < 2 * n; i++) dAd += d[i]! * Ad[i]!;
      if (!(dAd > 0)) break;
      const alpha = rz / dAd;
      let now = 0;
      for (let i = 0; i < 2 * n; i++) { uv[i]! += alpha * d[i]!; r[i]! -= alpha * Ad[i]!; z[i] = r[i]! / own[i >> 1]!; now += r[i]! * z[i]!; }
      const beta = now / rz;
      rz = now;
      for (let i = 0; i < 2 * n; i++) d[i] = z[i]! + beta * d[i]!;
    }
  }
}

/** Turns and moves the map so that the place is at 0, 0 and the text lies the way it was asked for there. */
function settle(s: TextSurface, m: FlatMap, place: TextPlace, frame: { x: Vec3; y: Vec3 }, seed: number, within: number): void {
  const p = s.positions, uv = m.uv, c = cornersOfFace(s, seed), w = weightsOn(place.point, pointAt(p, c[0]), pointAt(p, c[1]), pointAt(p, c[2])) ?? [1 / 3, 1 / 3, 1 / 3];
  let ox = 0, oy = 0;
  c.forEach((v, k) => { ox += w[k]! * uv[2 * s.slot[v]!]!; oy += w[k]! * uv[2 * s.slot[v]! + 1]!; });
  let cs = 0, sn = 0;
  const count = (i: number): void => {
    const d = sub(pointAt(p, m.points[i]!), place.point), ax = dot(d, frame.x), ay = dot(d, frame.y), bx = uv[2 * i]! - ox, by = uv[2 * i + 1]! - oy;
    cs += bx * ax + by * ay; sn += bx * ay - by * ax;
  };
  let near = 0;
  for (let i = 0; i < m.points.length; i++) if (Math.hypot(uv[2 * i]! - ox, uv[2 * i + 1]! - oy) < within) { count(i); near++; }
  if (near < 6) { cs = sn = 0; for (const v of c) count(s.slot[v]!); }
  const l = Math.hypot(cs, sn);
  if (l > 0) { cs /= l; sn /= l; } else { cs = 1; sn = 0; }
  for (let i = 0; i < uv.length; i += 2) { const x = uv[i]! - ox, y = uv[i + 1]! - oy; uv[i] = cs * x - sn * y; uv[i + 1] = sn * x + cs * y; }
}

/** Made-up dolls of several large colours, painted the way a picture made by a computer paints them: ragged colour borders, wrong patches, shade. Simple shapes made here, a likeness of nobody. */
import type { Engine } from '../src/index';
import { connect, triangleArea } from '../src/topology';
import { neighboursOf } from '../src/regions';
import type { TriMesh, Vec3 } from '../src/types';

/** What the doll is really made of. */
export const DOLL_PARTS = ['skirt', 'bodice', 'hair', 'braid', 'face', 'eye left', 'eye right', 'sleeve left', 'sleeve right', 'arms', 'flower', 'braid flower', 'low flower'] as const;
export type DollPart = (typeof DOLL_PARTS)[number];
export interface Doll { mesh: TriMesh & { source: Int32Array }; /** For each triangle, the index in DOLL_PARTS of the part it truly belongs to. */ truth: Uint8Array; /** Red, green and blue of each triangle. */ rgb: Uint8Array }

/** Two dolls of unlike build and colours. `tall`: a small head, a long narrow skirt, dress and bodice of one colour, no braid. */
export type DollLook = 'round' | 'tall';

const LOOKS = {
  round: { head: 24, headZ: 122, skirt: 38, waist: 9.5, waistZ: 68, bodice: 13, sleeve: 9.5, arm: 4, braid: 7.5, stripes: 14, skirtRgb: [225, 130, 60], bodiceRgb: [130, 60, 50], hairRgb: [95, 110, 150], skinRgb: [240, 200, 175], stripeRgb: [[225, 130, 60], [250, 240, 225]], flowerRgb: [245, 225, 110], eyeRgb: [60, 130, 70] },
  tall: { head: 17, headZ: 128, skirt: 27, waist: 8, waistZ: 82, bodice: 11, sleeve: 8, arm: 3.4, braid: 0, stripes: 12, skirtRgb: [40, 95, 175], bodiceRgb: [40, 95, 175], hairRgb: [115, 60, 35], skinRgb: [205, 145, 110], stripeRgb: [[225, 60, 55], [245, 240, 225]], flowerRgb: [250, 205, 60], eyeRgb: [70, 60, 50] },
} as const;

/** How deep inside a shape a place lies, about, mm; less than 0 outside. */
type Inside = (p: Vec3) => number;

/** Even noise between -1 and 1 that changes over about `size` mm. */
function noise(p: Vec3, size: number, seed: number): number {
  const q = p.map((v) => v / size), i = q.map(Math.floor), f = q.map((v, k) => { const t = v - i[k]!; return t * t * (3 - 2 * t); });
  const at = (a: number, b: number, c: number): number => { let h = (Math.imul(i[0]! + a, 374761393) ^ Math.imul(i[1]! + b, 668265263) ^ Math.imul(i[2]! + c, 2147483647) ^ Math.imul(seed + 1, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1; };
  let sum = 0;
  for (let k = 0; k < 8; k++) sum += at(k & 1, (k >> 1) & 1, k >> 2) * (k & 1 ? f[0]! : 1 - f[0]!) * (k & 2 ? f[1]! : 1 - f[1]!) * (k & 4 ? f[2]! : 1 - f[2]!);
  return sum;
}

/** `shoulders`: bare ones, in one skin with neck and face. `mouthMm`: half as high as the mouth is painted. `edgeMm`: how fine it is. `raggedMm`: how far a colour runs over its border; `patches`: how many spots of a wrong colour. */
export function makeDoll(engine: Engine, look: DollLook, { edgeMm = 1, raggedMm = 1.2, patches = 24, shade = true, buttons = false, gem = false, stud = false, apart = false, shoulders = false, mouthMm = 1.1 } = {}): Doll {
  const L = LOOKS[look], shapes: { part: DollPart; f: Inside; lo: Vec3; hi: Vec3 }[] = [], H = L.head, hz = L.headZ + (shoulders ? 7 : 0), w = L.waistZ, top = w + 2.1 * L.bodice;
  const ball = (c: Vec3, r: Vec3): Inside => { const least = Math.min(...r); return (p) => least * (1 - Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2])); };
  const rod = (a: Vec3, b: Vec3, r: number, r2 = r): Inside => { const d = [0, 1, 2].map((k) => b[k]! - a[k]!), l = d.reduce((q, v) => q + v * v, 0); return (p) => { const t = Math.max(0, Math.min(1, d.reduce((q, v, k) => q + v * (p[k]! - a[k]!), 0) / l)); return r + t * (r2 - r) - Math.hypot(...p.map((v, k) => v - a[k]! - t * d[k]!)); }; };
  const any = (...list: Inside[]): Inside => (p) => Math.max(...list.map((f) => f(p)));
  /** Turned round the upright axis, through these corners (how far out, how high), out by `k` times as much. */
  const turned = (line: readonly [number, number][], k: (p: Vec3) => number = () => 1, deep = 1): Inside => (p) => {
    const z = Math.max(line[0]![1], Math.min(line.at(-1)![1], p[2])), i = Math.min(line.length - 2, line.findIndex((q, j) => j + 1 < line.length && z <= line[j + 1]![1])), [q, r] = [line[i]!, line[i + 1]!], t = (z - q[1]) / (r[1] - q[1] || 1);
    return Math.min(0.8 * ((q[0] + t * (r[0] - q[0])) * k(p) - Math.hypot(p[0], p[1] / deep)), p[2] - line[0]![1], line.at(-1)![1] - p[2]);
  };
  const add = (part: DollPart, f: Inside, lo: Vec3, hi: Vec3): void => { shapes.push({ part, f, lo, hi }); };
  const near_ = (c: Vec3, r: number): [Vec3, Vec3] => [c.map((v) => v - r - 1) as Vec3, c.map((v) => v + r + 1) as Vec3];
  // The skirt, with pleats, and what stands on it.
  add('skirt', turned([[L.skirt * 0.93, 0], [L.skirt, 4], [L.skirt * 0.93, w * 0.3], [L.skirt * 0.68, w * 0.62], [L.waist * 1.5, w * 0.9], [L.waist, w]], (p) => 1 + 0.05 * Math.cos(11 * Math.atan2(p[1], p[0])) * Math.max(0, 1 - p[2] / w)), [-L.skirt * 1.1, -L.skirt * 1.1, -1], [L.skirt * 1.1, L.skirt * 1.1, w + 1]);
  add('bodice', any(turned([[L.waist * 0.97, w - 2], [L.bodice, top]], undefined, 0.8), ball([0, 0, top], [L.bodice, L.bodice * 0.8, 5])), [-L.bodice - 1, -L.bodice - 1, w - 3], [L.bodice + 1, L.bodice + 1, top + 6]);
  add('face', any(ball([0, 0, hz], [H, H, H]), rod([0, 0, top - 2], [0, 0, hz - H * 0.6], H * 0.23)), [-H - 1, -H - 1, top - 9], [H + 1, H + 1, hz + H + 1]);
  if (shoulders) add('face', ball([0, 0, top + 1.5], [L.bodice * 1.12, L.bodice * 0.95, 7]), [-L.bodice * 1.2, -L.bodice * 1.2, top - 6], [L.bodice * 1.2, L.bodice * 1.2, top + 9]);
  // Hair with strands; the face looks out of it, and it ends above the neck.
  const cap = ball([0, 2, hz + 1.5], [H * 1.14, H * 1.14, H * 1.14]), window = ball([0, -H * 1.05, hz - H * 0.2], [H * 0.8, H, H * 0.86]);
  add('hair', (p) => Math.min(cap(p) + 0.02 * H * Math.cos(18 * Math.atan2(p[1] - 2, p[0])) * Math.min(1, Math.hypot(p[0], p[1] - 2) / H), -window(p), p[2] - hz + H * 0.95, Math.max(hz - 0.9 * H < p[2] ? 9 : -9, Math.hypot(p[0], p[1] + 2) - H * 0.62)), [-H * 1.2, 1 - H * 1.2, hz - H], [H * 1.2, 3 + H * 1.2, hz + 3 + H * 1.2]);
  const petals = (at: Vec3, out: Vec3, r: number): Inside => {
    const l = Math.hypot(...out), n = out.map((v) => v / l) as Vec3, u: Vec3 = [-n[1], n[0], 0], ul = Math.hypot(...u) || 1, a = u.map((v) => v / ul) as Vec3, b: Vec3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]], one = (c: Vec3, q: number): Inside => ball(c, [q, q, q]);
    return any(one(at.map((v, k) => v + n[k]! * r * 0.35) as Vec3, r * 0.6), ...[0, 1, 2, 3, 4].map((i) => { const t = (2 * Math.PI * i) / 5; return one(at.map((v, k) => v + r * 0.85 * (Math.cos(t) * a[k]! + Math.sin(t) * b[k]!)) as Vec3, r * 0.62); }));
  };
  for (const s of [-1, 1]) {
    const eye: Vec3 = [s * H * 0.36, -H * 0.93, hz - H * 0.12];
    add(s > 0 ? 'eye left' : 'eye right', ball(eye, [H * 0.17, H * 0.08, H * 0.22]), ...near_(eye, H * 0.22));
    const at: Vec3 = [s * (L.bodice + L.sleeve * 0.55), 0, top - L.sleeve * 0.55], hand: Vec3 = [s * L.arm * (apart ? 2 : 0.7), -(L.bodice + L.arm + 4), w - 1], elbow: Vec3 = [s * (L.bodice + L.sleeve * 0.7), -L.bodice * 0.55, w + 6];
    // A puff with ribs, one for each stripe, and a cuff.
    const puff = ball(at, [L.sleeve, L.sleeve, L.sleeve]), cuff: Vec3 = [at[0], at[1] - 1, at[2] - L.sleeve];
    add(s > 0 ? 'sleeve left' : 'sleeve right', any((p) => puff(p) + 0.03 * L.sleeve * Math.cos(L.stripes * Math.atan2(p[1], p[0] - at[0])) * Math.min(1, Math.hypot(p[0] - at[0], p[1]) / L.sleeve), (p) => Math.min(L.arm * 1.45 - Math.hypot(p[0] - cuff[0], p[1] - cuff[1]), 1.6 - Math.abs(p[2] - cuff[2]))), ...near_(at, L.sleeve * 1.4));
    add('arms', any(rod([at[0], at[1] - 1, at[2] - L.sleeve * 0.6], elbow, L.arm), rod(elbow, hand, L.arm, L.arm * 0.85), ball(hand, [L.arm * 1.15, L.arm * 1.15, L.arm * 1.15])), [Math.min(at[0], hand[0]) - 8, hand[1] - 8, w - 8], [Math.max(at[0], hand[0]) + 8, 8, at[2]]);
  }
  const f: Vec3 = [H * 0.85, -H * 0.55, hz + H * 0.55];
  add('flower', petals(f, [f[0], f[1], f[2] - hz], H * 0.24), ...near_(f, H * 0.4));
  if (L.braid) {
    const way = (t: number): Vec3 => [H * 0.95 + 14 * Math.sin(1.9 * t), -8 - 13 * Math.sin(2.2 * t), hz - H * 0.55 - t * (hz - H * 0.55 - 12)];
    for (let i = 0; i <= 12; i++) {
      const c = way(i / 12).map((v, k) => v + (k === 0 && i ? (i % 2 ? 1.4 : -1.4) : 0)) as Vec3, r = (i ? [L.braid * (1 + 0.12 * (i % 2 ? 1 : -1)), L.braid * 0.9, L.braid * 0.95] : [L.braid * 0.62, L.braid * 0.62, L.braid * 0.62]) as Vec3;
      add('braid', ball(c, r), ...near_(c, Math.max(...r)));
    }
    for (const [part, t] of [['braid flower', 0.35], ['low flower', 0.8]] as const) { const p = way(t), c: Vec3 = [p[0] + 1, p[1] - L.braid * 0.85, p[2]]; add(part, petals(c, [0.1, -1, 0], L.braid * 0.42), ...near_(c, L.braid * 0.7)); }
  }
  // Eight small things round the skirt at one height: taking one of them off saves no change of colour while the others stay.
  if (buttons) for (let k = 0; k < 8; k++) { const t = ((k + 0.5) * Math.PI) / 4, r = L.skirt * 0.93, c: Vec3 = [r * Math.cos(t), r * Math.sin(t), w * 0.3]; add('flower', ball(c, [3, 3, 3]), ...near_(c, 3)); }
  // One round thing set flat into the back of the hair, a crease all round it.
  if (gem) { const c: Vec3 = [0, 2 + H * 1.16, hz + 1.5]; add('flower', (p) => Math.min(5 - Math.hypot(p[0] - c[0], p[2] - c[2]), 1 - Math.abs(Math.hypot(p[0], p[1] - 2, p[2] - c[2]) - H * 1.16)), ...near_(c, 5)); }
  // Something small in a color of its own on the forehead. On a cheek it would be taken for an eye.
  if (stud) { const c: Vec3 = [0, -H * 0.94, hz + H * 0.34]; add('flower', ball(c, [3, 3, 3]), ...near_(c, 3)); }
  const box = { min: [0, 1, 2].map((k) => (k === 2 ? 0 : Math.min(...shapes.map((q) => q.lo[k]!)) - 1.137 - 0.071 * k)) as Vec3, max: [0, 1, 2].map((k) => Math.max(...shapes.map((q) => q.hi[k]!)) + 1) as Vec3 };
  /** The shape a place lies deepest in, or nearest to. */
  const deepest = (p: Vec3): { part: DollPart; f: number } => {
    let best = -3, part: DollPart = 'skirt';
    for (const q of shapes) {
      if (p[0] < q.lo[0] || p[1] < q.lo[1] || p[2] < q.lo[2] || p[0] > q.hi[0] || p[1] > q.hi[1] || p[2] > q.hi[2]) continue;
      const v = q.f(p);
      if (v > best) [best, part] = [v, q.part];
    }
    return { part, f: best };
  };
  // All triangles much alike, as the programs that make such figures give them, and none so small that rounding closes it.
  const g = engine.Manifold.levelSet((p) => deepest(p as Vec3).f, box, edgeMm, 0).simplify(0.003).getMesh();
  // Two places of the skin that touch in one point draw apart a little, so that they stay two when the file joins its points.
  const spots = Float32Array.from(g.vertProperties), at = new Map<string, number>(), twice = new Set<number>();
  for (let v = 0; v < spots.length / 3; v++) { const key = [0, 1, 2].map((k) => Math.round(spots[3 * v + k]! * 200)).join(); if (at.has(key)) { twice.add(v); twice.add(at.get(key)!); } else at.set(key, v); }
  const pull = new Map<number, number[]>();
  g.triVerts.forEach((v, i) => { if (!twice.has(v)) return; const q = pull.get(v) ?? [0, 0, 0, 0]; for (let j = 0; j < 3; j++) { const o = g.triVerts[i - (i % 3) + j]!; for (let k = 0; k < 3; k++) q[k]! += g.vertProperties[3 * o + k]!; q[3]!++; } pull.set(v, q); });
  for (const [v, q] of pull) for (let k = 0; k < 3; k++) spots[3 * v + k]! += 0.15 * (q[k]! / q[3]! - spots[3 * v + k]!);
  const raw = connect({ positions: spots, indices: Uint32Array.from(g.triVerts) }), all = raw.indices.length / 3, side = neighboursOf(raw.indices, raw.positions.length / 3), of = new Int32Array(all).fill(-1), sizes: number[] = [];
  // Only the skin outside, not that of a hollow shut in between two shapes.
  for (let t = 0; t < all; t++) if (of[t]! < 0) { const list = [t]; of[t] = sizes.length; for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) { const o = side[3 * list[i]! + k]!; if (o >= 0 && of[o]! < 0) { of[o] = sizes.length; list.push(o); } } sizes.push(list.length); }
  const skin = sizes.indexOf(Math.max(...sizes)), whole = connect({ positions: raw.positions, indices: raw.indices.filter((_, i) => of[Math.floor(i / 3)] === skin) }), mesh = { positions: whole.positions, indices: whole.indices, source: Int32Array.from({ length: whole.indices.length / 3 }, (_, i) => i) };
  const n = whole.indices.length / 3, p = mesh.positions, x = mesh.indices, near = neighboursOf(x, p.length / 3);
  const mid = Array.from({ length: n }, (_, t) => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3), truth = Uint8Array.from(mid, (c) => DOLL_PARTS.indexOf(deepest(c).part));
  // What each triangle is painted as: itself, or what lies beyond a border close by.
  const shown = truth.slice(), from = new Int16Array(n).fill(-1), far = new Float32Array(n).fill(Infinity), todo: number[] = [];
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && truth[o] !== truth[t]) { far[t] = 0.3 * edgeMm; from[t] = truth[o]!; todo.push(t); break; } }
  for (let i = 0; i < todo.length; i++) { const t = todo[i]!; for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || truth[o] !== truth[t]) continue; const d = far[t]! + Math.hypot(...mid[o]!.map((v, j) => v - mid[t]![j]!)); if (d < far[o]! - 1e-6 && d < 2 * raggedMm + 1) { far[o] = d; from[o] = from[t]!; todo.push(o); } } }
  for (let t = 0; t < n; t++) if (from[t]! >= 0 && far[t]! < raggedMm * noise(mid[t]!, 2.2, 1) * 1.6) shown[t] = from[t]!;
  const rgb = new Uint8Array(3 * n), colourOf = (part: DollPart, c: Vec3): readonly number[] => {
    if (part === 'skirt') return L.skirtRgb;
    if (part === 'bodice') return L.bodiceRgb;
    if (part === 'hair' || part === 'braid') return L.hairRgb;
    if (part === 'face') return Math.hypot(c[0] / (H * 0.2), (c[2] - hz + H * 0.52) / mouthMm) < 1 && c[1] < 0 ? [190, 70, 80] : L.skinRgb;
    if (part === 'arms') return L.skinRgb;
    if (part.startsWith('eye')) { const s = part === 'eye left' ? 1 : -1, r = Math.hypot((c[0] - s * H * 0.36) / (H * 0.17), (c[2] - hz + H * 0.12) / (H * 0.22)); return r < 0.35 ? [25, 20, 25] : r < 0.7 ? L.eyeRgb : [250, 250, 250]; }
    if (part.startsWith('sleeve')) { const s = part === 'sleeve left' ? 1 : -1; if (c[2] < top - L.sleeve * 1.55 + 1.2 - 1) return L.stripeRgb[0]; const a = Math.atan2(c[1], c[0] - s * (L.bodice + L.sleeve * 0.55)) + 0.12 * noise(c, 3, 5); return L.stripeRgb[Math.cos(L.stripes * a) > 0 ? 0 : 1]!; }
    return L.flowerRgb;
  };
  for (let t = 0; t < n; t++) rgb.set(colourOf(DOLL_PARTS[shown[t]!]!, mid[t]!), 3 * t);
  // Spots of a wrong colour: hair on the skirt, skin on the hair, and so on.
  const wrong = [L.hairRgb, L.skinRgb, L.skirtRgb], big = [0, 2, 3, 4].map((k) => { const list: number[] = []; truth.forEach((q, t) => { if (q === k && !(k === 4 && (mid[t]![2] > hz - H || mid[t]![1] < 0))) list.push(t); }); return list; }).filter((q) => q.length);
  for (let i = 0; i < patches; i++) {
    const list = big[i % big.length]!, t = list[Math.floor(((Math.imul(i + 7, 2654435761) >>> 0) / 4294967296) * list.length)]!, c = mid[t]!, r = 1 + 1.6 * ((i * 0.37) % 1), q = truth[t]!, paint = wrong.filter((v) => v !== colourOf(DOLL_PARTS[q]!, c))[i % 2]!;
    for (const o of list) if (Math.hypot(...mid[o]!.map((v, k) => v - c[k]!)) < r * (1 + 0.4 * noise(mid[o]!, 1.5, 9))) rgb.set(paint, 3 * o);
  }
  if (shade) for (let t = 0; t < n; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => p[3 * x[3 * t + k]! + j]!)) as [Vec3, Vec3, Vec3], nz = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (2 * triangleArea(p, x, t) || 1), light = 0.86 + 0.13 * nz + 0.05 * noise(mid[t]!, 9, 3);
    for (let k = 0; k < 3; k++) rgb[3 * t + k] = Math.max(0, Math.min(255, Math.round(rgb[3 * t + k]! * light)));
  }
  return { mesh, truth, rgb };
}

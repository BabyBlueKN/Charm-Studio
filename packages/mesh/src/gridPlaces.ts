/**
 * Where the cuts of a grid lie (`gridCut`): not evenly, but where they show least, as long as every piece fits the printer.
 *
 * Each mm of a cut on the skin costs something: most in an eye or the mouth, much in the face, more in other bare skin than in cloth or hair, less at the
 * back and underneath, and less again along a line that is there already, a groove or a change of color. The level cuts are chosen first to last with
 * what the upright ones of each layer between them cost, so that the layer with the head can stay whole while the others are divided.
 */
import type { Local } from './cut';
import { boxOf, type GridCounts, type GridCuts } from './gridCut';
import type { HealPaint } from './heal';
import { grooveDepths } from './manyColours';
import { outlines } from './outline';
import { labOf, neighboursOf } from './regions';
import { likeOf, type TriMesh, type Vec3 } from './types';

export interface GridPlaceSizes {
  /** What a mm of a cut costs: in an eye or the mouth, in the face, in other bare skin; on the rest that looks to the front, and that looks to the back or down. */
  feature: number;
  face: number;
  skin: number;
  front: number;
  back: number;
  under: number;
  /** Along a groove or a change of color it costs this share. */
  line: number;
  /** What lies level with a cut costs so much for each mm2: it would be shaved off as a thin flake. */
  flat: number;
  /** Each piece costs as much as a cut this long, as a share of the height, and by hand each cut that is left out. */
  piece: number;
  missing: number;
  /** The face goes this many times as far round the middle of the eyes as they do. */
  faceTimes: number;
  /** An eye on a figure 100 mm tall is between these sizes, mm2, and by so much darker than the skin round it (CIE Lab); the other is at most `alike` times as large, as high up to `levelMm`, and no farther off than `apartMm`. */
  eyes: { leastMm2: number; mostMm2: number; darker: number; alike: number; levelMm: number; apartMm: number };
  /** By hand: a cut as far from its place in even pieces as such a piece is long costs this share of what a cut costs on average. */
  uneven: number;
  /** How far the skin bends in where it is a groove (`grooveDepths`). */
  groove: readonly [number, number];
  /** Depth of one rail and room above for small pieces joined across a level cut, mm. */
  spareMm: { side: number; up: number };
  /** A piece is at least this share of what the printer takes. */
  least: number;
  /** A cut that goes through the face for less than this, mm on a figure 100 mm tall, does not. */
  grazeMm: number;
}
/** What a cut costs on each triangle for each mm, and which are the face (1), its eyes and mouth (2). */
export interface GridLook { cost: Float32Array; face: Uint8Array }
/** How far the part reaches at each height, from the bottom up: min x, max x, min y, max y for each of `rows` slices. */
export interface GridSpan { rows: number; at: Float32Array }

const TALL_MM = 100;
/** Slices of the part, and how fine the level cuts are tried at first. */
const MOST_BINS = 500, LEAST_BIN = 0.5, LEVELS = 170;
/** A triangle looks along a way when its normal has this much of it. */
const LEVEL = 0.9;
/** The face ends where its skin looks down by more than this: under the chin. */
const UNDER_CHIN = 0.6;
/** Two eyes lie across the way they look: the cosine between that and the line from one to the other is at most this. */
const ACROSS = 0.35;

const normalOf = ({ positions: p, indices: x }: TriMesh, t: number): [Vec3, number] => {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n);
  return l ? [[n[0] / l, n[1] / l, n[2] / l], l / 2] : [[0, 0, 0], 0];
};

/** Patches of one color: their color, size, middle, and which color lies round most of each. */
interface Patch { kind: number; mm2: number; mid: Vec3; way: Vec3; round: number }
/**
 * The eyes of a figure, as two patches, and the way they look: two of the same dark color, alike, level, side by side in the upper half, that
 * look the same way, each mostly in one lighter color, which can be the white of the eye or the skin. Null for what has none.
 */
function eyesOf(patches: readonly Patch[], lab: ArrayLike<number>, sizes: GridPlaceSizes, low: number): { eyes: [number, number]; front: [number, number] } | null {
  const { leastMm2, mostMm2, darker, alike, levelMm, apartMm } = sizes.eyes, dark = patches.flatMap((q, i) => (q.kind !== 255 && q.round >= 0 && q.mm2 >= leastMm2 && q.mm2 <= mostMm2 && q.mid[2] > low + TALL_MM / 2 && lab[3 * q.round]! - lab[3 * q.kind]! >= darker ? [i] : []));
  let best: ReturnType<typeof eyesOf> = null, most = 0;
  for (const i of dark) for (const j of dark) {
    const a = patches[i]!, b = patches[j]!, mm2 = a.mm2 + b.mm2;
    if (j <= i || mm2 <= most || a.kind !== b.kind || a.round !== b.round || Math.max(a.mm2, b.mm2) > alike * Math.min(a.mm2, b.mm2) || Math.abs(a.mid[2] - b.mid[2]) > levelMm) continue;
    const d = [b.mid[0] - a.mid[0], b.mid[1] - a.mid[1]] as const, l = Math.hypot(...d), ua = Math.hypot(...a.way) || 1, ub = Math.hypot(...b.way) || 1, w = [a.way[0] / ua + b.way[0] / ub, a.way[1] / ua + b.way[1] / ub] as const, flat = Math.hypot(...w);
    // They look sideways the same way, not up or down, and lie across it.
    if (!l || l > apartMm || flat < 1 || Math.abs(d[0] * w[0] + d[1] * w[1]) > ACROSS * l * flat) continue;
    most = mm2;
    best = { eyes: [i, j], front: [w[0] / flat, w[1] / flat] };
  }
  return best;
}

/** What a cut would cost on each triangle. Without colors, or without eyes, the front is where the model has it as it was opened. */
export function lookFor(mesh: Local, paint: HealPaint | null, sizes: GridPlaceSizes): GridLook {
  const n = mesh.indices.length / 3, box = boxOf(mesh), scale = TALL_MM / (box.max[2] - box.min[2] || TALL_MM), small = { ...mesh, positions: mesh.positions.map((v) => v * scale) };
  const near = neighboursOf(mesh.indices, mesh.positions.length / 3), cost = new Float32Array(n), face = new Uint8Array(n), deep = grooveDepths(small, near, sizes.groove, TALL_MM / 150), ways = new Float32Array(3 * n), area = new Float32Array(n);
  for (let t = 0; t < n; t++) { const [v, a] = normalOf(small, t); ways.set(v, 3 * t); area[t] = a; }
  const middle = (t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + small.positions[3 * small.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
  const kind = paint && Uint8Array.from(mesh.source, (s) => { const m = Math.max(s, likeOf(s)); return m < 0 ? 255 : paint.kind(paint.rgb[3 * m]!, paint.rgb[3 * m + 1]!, paint.rgb[3 * m + 2]!); });
  let front: [number, number] = [0, -1], skin = -1;
  if (paint && kind) {
    const of = new Int32Array(n).fill(-1), patches: Patch[] = [];
    for (let s = 0; s < n; s++) if (of[s]! < 0) {
      const id = patches.length, list = [s], q: Patch = { kind: kind[s]!, mm2: 0, mid: [0, 0, 0], way: [0, 0, 0], round: -1 }, rim = new Map<number, number>();
      of[s] = id;
      for (const t of list) {
        const a = area[t]!, m = middle(t);
        q.mm2 += a;
        for (let k = 0; k < 3; k++) { q.mid[k]! += a * m[k]!; q.way[k]! += a * ways[3 * t + k]!; const o = near[3 * t + k]!; if (o < 0) continue; if (kind[o] !== q.kind) rim.set(kind[o]!, (rim.get(kind[o]!) ?? 0) + Math.sqrt(a)); else if (of[o]! < 0) { of[o] = id; list.push(o); } }
      }
      for (let k = 0; k < 3; k++) q.mid[k]! /= q.mm2 || 1;
      q.round = [...rim].filter(([c]) => c !== 255).reduce((m, v) => (v[1] > m[1] ? v : m), [-1, 0])[0]!;
      patches.push(q);
    }
    const found = eyesOf(patches, labOf(Uint8Array.from(paint.colours.flatMap((c) => Array.from(c.rgb, Math.round)))), sizes, box.min[2] * scale);
    if (found) {
      ({ front } = found);
      // The skin is what lies round each eye with all its small patches: the white, the lashes, a cheek.
      const list: number[] = [], seen = new Uint8Array(n), rim = new Map<number, number>();
      for (let t = 0; t < n; t++) if (found.eyes.includes(of[t]!)) { seen[t] = 1; list.push(t); }
      for (const t of list) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || seen[o]) continue; if (patches[of[o]!]!.mm2 > sizes.eyes.mostMm2) rim.set(kind[o]!, (rim.get(kind[o]!) ?? 0) + Math.sqrt(area[o]!)); else { seen[o] = 1; list.push(o); } }
      skin = [...rim].filter(([c]) => c !== 255).reduce((m, v) => (v[1] > m[1] ? v : m), [-1, 0])[0]!;
      const [a, b] = found.eyes.map((i) => patches[i]!.mid) as [Vec3, Vec3], mid = a.map((v, k) => (v + b[k]!) / 2) as Vec3, from = (t: number): number => { const m = middle(t); return Math.hypot(m[0] - mid[0], m[1] - mid[1], m[2] - mid[2]); };
      let far = 0;
      for (let t = 0; t < n; t++) if (found.eyes.includes(of[t]!)) far = Math.max(far, from(t));
      far *= sizes.faceTimes;
      // From the eyes over the skin and what is small on it, as far as under the chin: the neck is no face.
      const small = (t: number): boolean => patches[of[t]!]!.mm2 <= sizes.eyes.mostMm2, on: number[] = [], met = new Uint8Array(n);
      for (let t = 0; t < n; t++) if (found.eyes.includes(of[t]!)) { met[t] = 1; on.push(t); }
      for (const t of on) for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o < 0 || met[o] || (kind[o] === skin ? ways[3 * o + 2]! < -UNDER_CHIN : !small(o)) || from(o) > far) continue; met[o] = 1; on.push(o); }
      // What is small and lies on the front of it: brows, lips, the white of the eyes.
      for (const t of on) if (kind[t] === skin) face[t] = 1; else if (ways[3 * t]! * front[0] + ways[3 * t + 1]! * front[1] > 0) face[t] = 2;
    }
  }
  for (let t = 0; t < n; t++) {
    const to = ways[3 * t]! * front[0] + ways[3 * t + 1]! * front[1], side = ways[3 * t + 2]! < -LEVEL ? sizes.under : sizes.back + (sizes.front - sizes.back) * (1 + to) / 2;
    const own = face[t] === 2 ? sizes.feature : face[t] ? sizes.face : kind && skin >= 0 && kind[t] === skin ? sizes.skin : side;
    let line = 0;
    for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; line = Math.max(line, deep[3 * t + k]!, kind && o >= 0 && kind[o] !== kind[t] ? 1 : 0); }
    cost[t] = face[t] === 2 ? own : own * (1 - (1 - sizes.line) * line);
  }
  return { cost, face };
}

/** How the part reaches at each height: what a layer between two level cuts measures is read from it at once. */
export function spanOf({ positions: p, indices: x }: TriMesh): GridSpan {
  const { min, max } = boxOf({ positions: p }), rows = 256, tall = max[2] - min[2] || 1, at = new Float32Array(4 * rows);
  for (let i = 0; i < rows; i++) at.set([Infinity, -Infinity, Infinity, -Infinity], 4 * i);
  for (let t = 0; t < x.length; t += 3) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let c = 0; c < 3; c++) { const i = 3 * x[t + c]!; x0 = Math.min(x0, p[i]!); x1 = Math.max(x1, p[i]!); y0 = Math.min(y0, p[i + 1]!); y1 = Math.max(y1, p[i + 1]!); z0 = Math.min(z0, p[i + 2]!); z1 = Math.max(z1, p[i + 2]!); }
    for (let r = Math.max(0, Math.floor(((z0 - min[2]) / tall) * rows)), to = Math.min(rows - 1, Math.floor(((z1 - min[2]) / tall) * rows)); r <= to; r++) { const q = 4 * r; if (x0 < at[q]!) at[q] = x0; if (x1 > at[q + 1]!) at[q + 1] = x1; if (y0 < at[q + 2]!) at[q + 2] = y0; if (y1 > at[q + 3]!) at[q + 3] = y1; }
  }
  return { rows, at };
}
/** How far the part reaches between two heights, as shares of the whole: min x, max x, min y, max y. */
export function spanIn({ rows, at }: GridSpan, low: number, high: number): [number, number, number, number] {
  const out: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let r = Math.max(0, Math.floor(low * rows + 1e-6)), to = Math.min(rows, Math.max(r + 1, Math.ceil(high * rows - 1e-6))); r < to; r++) for (let k = 0; k < 4; k++) out[k] = k % 2 ? Math.max(out[k]!, at[4 * r + k]!) : Math.min(out[k]!, at[4 * r + k]!);
  return out;
}

/** Allow one rail per cut axis in the outer layers. Only an inside piece in a middle layer gets room on both sides. */
export function railRoomMm(sizes: GridPlaceSizes, from: number, to: number, sides: number): number {
  return sizes.spareMm.side * Math.min(sides, from > 0 && to < 1 ? 2 : 1);
}

const mean = (list: ArrayLike<number>): number => Array.prototype.reduce.call(list, (s, v) => (s as number) + (v as number), 0) as number / list.length;

/** The cheapest places for 0, 1, … `most` cuts between two ends, pieces no wider than `wide` (`edgeWide` at either end) and no narrower than `least` (in steps): what each number costs, and where they lie. `uneven`: what it costs to lie off even pieces. */
function lineUp(cost: ArrayLike<number>, lo: number, hi: number, wide: number, edgeWide: number, least: number, most: number, uneven: number): { cost: number; at: () => number[] }[] {
  const each = (hi - lo) / (most + 1), off = (i: number, n: number): number => (uneven * Math.abs(i - lo - n * each)) / each;
  const out: { cost: number; at: () => number[] }[] = [{ cost: hi - lo <= edgeWide ? 0 : Infinity, at: () => [] }], size = Math.ceil(hi) + 1, first = Math.ceil(lo + least), last = Math.floor(hi - least), back: Int32Array[] = [];
  let was: Float64Array | null = null;
  for (let n = 1; n <= most; n++) {
    const now = new Float64Array(size).fill(Infinity), from = new Int32Array(size).fill(-1);
    if (!was) { for (let i = first; i <= last; i++) if (i - lo <= edgeWide) now[i] = cost[i]! + off(i, n); } else {
      // The best place for the cut before this one, out of a window that goes along.
      const line: number[] = []; let head = 0, next = first;
      for (let i = first; i <= last; i++) {
        for (; next <= i - least; next++) { while (line.length > head && was[line[line.length - 1]!]! >= was[next]!) line.pop(); line.push(next); }
        while (head < line.length && line[head]! < i - wide) head++;
        if (head < line.length && was[line[head]!]! < Infinity) { now[i] = was[line[head]!]! + cost[i]! + off(i, n); from[i] = line[head]!; }
      }
    }
    back.push(from);
    let best = -1;
    for (let i = Math.max(first, Math.ceil(hi - edgeWide)); i <= last; i++) if (now[i]! < Infinity && (best < 0 || now[i]! < now[best]!)) best = i;
    out.push({ cost: best < 0 ? Infinity : now[best]!, at: () => { const list: number[] = []; for (let i = best, k = n - 1; i >= 0; i = back[k--]![i]!) { list.unshift(i); if (!k) break; } return list; } });
    was = now;
  }
  return out;
}

/**
 * The cuts that show least. `want`: as many pieces as the person asked for, but a layer that fits the printer whole is not divided through a face;
 * null: as few as the printer needs, or a few more where that spares one. Null when more than `most` are needed one way.
 */
export function chooseCuts(mesh: TriMesh, look: GridLook, want: GridCounts | null, mostMm: Vec3, most: number, sizes: GridPlaceSizes): GridCuts | null {
  const { positions: p, indices: x } = mesh, box = boxOf(mesh), size = box.max.map((v, k) => v - box.min[k]!) as Vec3, step = Math.max(LEAST_BIN, Math.max(...size) / MOST_BINS), bins = size.map((v) => Math.max(1, Math.ceil(v / step))) as Vec3, per = bins.map((n, k) => size[k]! / n) as Vec3, [nx, ny, nz] = bins;
  // What a cut at each place costs in each slice of the height, by points strewn evenly over the skin.
  const over = [new Float64Array(nx * (nz + 1)), new Float64Array(ny * (nz + 1))] as const, level = new Float64Array(nz);
  for (let t = 0; t < x.length / 3; t++) {
    const [v, mm2] = normalOf(mesh, t), [a, b, c] = [0, 1, 2].map((k) => 3 * x[3 * t + k]!) as Vec3, long = Math.max(...([[a, b], [b, c], [c, a]] as const).map(([i, j]) => Math.hypot(p[i]! - p[j]!, p[i + 1]! - p[j + 1]!, p[i + 2]! - p[j + 2]!)));
    if (!mm2) continue;
    const many = Math.ceil((4 * mm2) / step ** 2 + (2 * long) / step - 1), each = mm2 / Math.max(1, many), w = look.cost[t]!, by = v.map((q, k) => (w * Math.sqrt(Math.max(0, 1 - q * q)) + (Math.abs(q) > LEVEL ? sizes.flat : 0)) * each / per[k]!) as Vec3;
    for (let i = 0; i < Math.max(1, many); i++) {
      let s = (0.5 + i * 0.7548776662466927) % 1, r = (0.5 + i * 0.5698402909980532) % 1;
      if (s + r > 1) { s = 1 - s; r = 1 - r; }
      const [i0, i1, i2] = [0, 1, 2].map((k) => Math.min(bins[k]! - 1, Math.max(0, Math.floor((p[a + k]! + s * (p[b + k]! - p[a + k]!) + r * (p[c + k]! - p[a + k]!) - box.min[k]!) / per[k]!)))) as Vec3;
      over[0][(i2 + 1) * nx + i0]! += by[0]; over[1][(i2 + 1) * ny + i1]! += by[1]; level[i2]! += by[2];
    }
  }
  // Added up over the height, so that a layer is the difference of two rows.
  for (const [q, n] of [[over[0], nx], [over[1], ny]] as const) for (let i = n; i < q.length; i++) q[i]! += q[i - n]!;
  const atLevel = (i: number): number => Math.max(level[i - 1] ?? 0, level[i] ?? 0), span = spanOf(mesh);
  const need = (mm: number, room: number): number => Math.ceil(mm / room - 1e-6);
  /** By hand the pieces are about as large as each other, also where the printer would take far larger ones. */
  const roomFor = (mm: number, whole: number, n: number | null, spare: number): number => { const room = mm <= whole ? whole : whole - spare; return n === null ? room : Math.max((1.15 * mm) / n, Math.min(room, (1.5 * mm) / n)); }, leastFor = (mm: number, room: number, n: number): number => Math.min(sizes.least * room, (0.5 * mm) / n);
  const piece = want ? 0 : sizes.piece * size[2], missing = sizes.missing * size[2];
  interface Layer { cost: number; cuts: () => GridCuts['layers'][number] }
  const layers = new Map<number, Layer>();
  const layerOf = (low: number, high: number): Layer => {
    const key = low * (nz + 1) + high, had = layers.get(key);
    if (had) return had;
    const [x0, x1, y0, y1] = spanIn(span, low / nz, high / nz), ends = [[x0 - box.min[0], x1 - box.min[0]], [y0 - box.min[1], y1 - box.min[1]]] as const, long = ends.map(([a, b]) => b - a) as [number, number];
    let best: Layer = { cost: Infinity, cuts: () => ({ x: [], y: [] }) };
    const costs = ([0, 1] as const).map((k) => { let made: Float64Array | null = null; return (): Float64Array => { if (made) return made; const n = bins[k], q = over[k], row = (i: number): number => q[high * n + i]! - q[low * n + i]!; made = new Float64Array(n + 1); for (let i = 1; i < n; i++) made[i] = Math.max(row(i - 1), row(i)); return made; }; });
    for (const room of [[mostMm[0], mostMm[1]], [mostMm[1], mostMm[0]]] as const) {
      const ways = ([0, 1] as const).map((k) => {
        const n = want && want[k];
        // The first and last pieces have just one cut face, even in a middle layer.
        const width = (sides: number): number => roomFor(long[k], room[k], n, railRoomMm(sizes, low / nz, high / nz, sides));
        const wide = width(2), edgeWide = width(1);
        const to = n ? n - 1 : Math.min(most - 1, need(long[k], wide)), fits = long[k] <= room[k];
        const list = to ? lineUp(costs[k]!(), ends[k][0] / per[k], ends[k][1] / per[k], wide / per[k], edgeWide / per[k], leastFor(long[k], room[k], to + 1) / per[k], to, n ? sizes.uneven * mean(costs[k]!()) : 0) : [{ cost: n || fits ? 0 : Infinity, at: () => [] as number[] }];
        // By hand: the number asked for, or whole for a price where that fits.
        return list.map((q, i) => ({ ...q, n: i, cost: n ? (i === n - 1 ? q.cost : i === 0 && fits ? missing * (n - 1) : Infinity) : q.cost }));
      });
      for (const a of ways[0]!) for (const b of ways[1]!) { const cost = a.cost + b.cost + piece * (a.n + 1) * (b.n + 1); if (cost < best.cost) best = { cost, cuts: () => ({ x: a.at().map((i) => i / nx), y: b.at().map((i) => i / ny) }) }; }
    }
    layers.set(key, best);
    return best;
  };
  const even = want ? sizes.uneven * mean(level) : 0, offLevel = (i: number, n: number): number => even * Math.abs((i / nz) * want![2] - n);
  const tall = roomFor(size[2], mostMm[2], want && want[2], sizes.spareMm.up) / per[2], count = want ? want[2] : Math.min(most, Math.max(1, need(size[2], roomFor(size[2], mostMm[2], null, sizes.spareMm.up))) + 2), low = leastFor(size[2], mostMm[2], want ? count : Math.max(1, count - 1)) / per[2];
  const coarse = Math.max(1, Math.round(nz / LEVELS)), levels = [0, ...Array.from({ length: Math.ceil(nz / coarse) - 1 }, (_, i) => (i + 1) * coarse), nz];
  // The best way to come up to each level with so many layers.
  let now = new Map<number, { cost: number; at: number[] }>([[0, { cost: 0, at: [] }]]), best: { cost: number; at: number[] } | null = null;
  for (let n = 1; n <= count; n++) {
    const next = new Map<number, { cost: number; at: number[] }>();
    for (const to of n === count ? [nz] : levels) for (const [from, had] of now) {
      if (to - from > tall || to <= from || (count > 1 && to - from < low && !(from === 0 && to === nz))) continue;
      const cost = had.cost + (to < nz ? atLevel(to) + (want ? offLevel(to, n) : 0) : 0);
      if (cost >= Math.min(next.get(to)?.cost ?? Infinity, best && !want ? best.cost : Infinity)) continue;
      const all = cost + layerOf(from, to).cost;
      if (all < (next.get(to)?.cost ?? Infinity)) next.set(to, { cost: all, at: to < nz ? [...had.at, to] : had.at });
    }
    const whole = next.get(nz);
    if (whole && (!want || n === count) && (!best || whole.cost < best.cost)) best = whole;
    next.delete(nz);
    now = next;
  }
  if (!best || best.cost === Infinity) return null;
  // Each level cut a little up or down, as finely as the skin was looked at.
  let { at } = best;
  const total = (list: readonly number[]): number => list.reduce((s, v, i) => s + atLevel(v) + (want ? offLevel(v, i + 1) : 0), 0) + [...list, nz].reduce((s, v, i) => { const from = i ? list[i - 1]! : 0; return s + (v - from > tall || (list.length && v - from < low) ? Infinity : layerOf(from, v).cost); }, 0);
  let cost = total(at);
  for (let round = 0; round < 2; round++) for (let i = 0; i < at.length; i++) for (let d = -coarse; d <= coarse; d++) { const list = at.map((v, j) => (j === i ? best!.at[i]! + d : v)), c = total(list); if (c < cost) { cost = c; at = list; } }
  return { up: at.map((v) => v / nz), layers: [...at, nz].map((v, i) => layerOf(i ? at[i - 1]! : 0, v).cuts()) };
}

/** How long a cut runs through the face, and through an eye or the mouth, mm. `between`: the heights it ends at. */
export function throughFace({ positions: p, indices: x }: TriMesh, { face }: GridLook, k: number, at: number, [low, high]: readonly [number, number]): [number, number] {
  const mm: [number, number] = [0, 0];
  for (let t = 0; t < face.length; t++) {
    if (!face[t]) continue;
    const c = [0, 1, 2].map((q) => 3 * x[3 * t + q]!), up = c.map((i) => p[i + k]! >= at);
    if (up[0] === up[1] && up[1] === up[2]) continue;
    const ends = [[0, 1], [1, 2], [2, 0]].filter(([a, b]) => up[a!] !== up[b!]).map(([a, b]) => { const i = c[a!]!, j = c[b!]!, s = (at - p[i + k]!) / (p[j + k]! - p[i + k]!); return [0, 1, 2].map((q) => p[i + q]! + s * (p[j + q]! - p[i + q]!)) as Vec3; }) as [Vec3, Vec3], z = (ends[0][2] + ends[1][2]) / 2;
    if (z < low || z > high) continue;
    mm[face[t] === 2 ? 1 : 0] += Math.hypot(...ends[0].map((v, q) => v - ends[1][q]!));
  }
  return mm;
}

/** Where a plane passes through the part between two heights, as one shape to look at; null where it meets nothing there. */
export function faceBetween(mesh: TriMesh, k: 0 | 1 | 2, at: number, [low, high]: readonly [number, number]): { face: TriMesh; areaMm2: number; centre: Vec3 } | null {
  const points: number[] = [], centre: Vec3 = [0, 0, 0];
  let areaMm2 = 0;
  for (const { face: { positions: p, indices: x } } of outlines(mesh, [0, 1, 2].map((q) => Number(q === k)) as Vec3, at)) for (let t = 0; t < x.length; t += 3) {
    let shape = [0, 1, 2].map((c) => [0, 1, 2].map((q) => p[3 * x[t + c]! + q]!) as Vec3);
    // What stands out below and above is cut off.
    if (k !== 2) for (const [end, sign] of [[low, 1], [high, -1]] as const) shape = shape.flatMap((a, i) => {
      const b = shape[(i + 1) % shape.length]!, u = sign * (a[2] - end), v = sign * (b[2] - end), cross = (u < 0) !== (v < 0) ? [a.map((q, j) => q + (u / (u - v)) * (b[j]! - q)) as Vec3] : [];
      return u < 0 ? cross : [a, ...cross];
    });
    for (let i = 2; i < shape.length; i++) {
      const [a, b, c] = [shape[0]!, shape[i - 1]!, shape[i]!], [e, f] = [0, 1, 2].filter((q) => q !== k) as [number, number], mm2 = Math.abs((b[e]! - a[e]!) * (c[f]! - a[f]!) - (b[f]! - a[f]!) * (c[e]! - a[e]!)) / 2;
      points.push(...a, ...b, ...c);
      areaMm2 += mm2;
      for (let q = 0; q < 3; q++) centre[q]! += (mm2 * (a[q]! + b[q]! + c[q]!)) / 3;
    }
  }
  return areaMm2 > 0 ? { face: { positions: Float32Array.from(points), indices: Uint32Array.from({ length: points.length / 3 }, (_, i) => i) }, areaMm2, centre: centre.map((v) => v / areaMm2) as Vec3 } : null;
}

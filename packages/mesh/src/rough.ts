/**
 * Places where the skin of an imported model is rough: lumps, wrinkles and noisy joins that a person would want made smooth. Models
 * made by AI often have them where two parts of a figure meet. A sharp edge between two smooth faces, a clean groove or a small round
 * bump is drawn on purpose and is not rough: each of its sides is smooth, and bends one way. Rough is where points next to each other
 * stand out of the skin and sink into it by turns.
 */
import { weld } from './topology';
import type { TriMesh, Vec3 } from './types';

export interface RoughSizes {
  /** A face is turned towards the faces around it that differ from it by less than this, degrees; the others are across an edge. */
  featureDeg: number;
  /** Times each face is turned so. A face of a smooth side hardly moves; a face in noise does. */
  rounds: number;
  /** Two faces at this angle or more meet in an edge drawn on purpose, degrees... */
  edgeDeg: number;
  /** ...when neither turned more than this, degrees: both are part of a smooth side. */
  calmDeg: number;
  /** Points beside each other stand out and sink in by at least this much, mm. Less does not show, even in the shine on screen. */
  minMm: number;
  /** ...and at least this share of the size of the model (corner to corner of its box). */
  ofSize: number;
  /** ...and at least this share of the length of the edges there: very large faces that are a hair out of flat are not rough. */
  ofEdge: number;
  /** A place takes in what is around it down to this share of the limits above. */
  rim: number;
  /** Smallest place worth showing, mm2 beyond the limits. */
  minAreaMm2: number;
  /** ...and at least this share of the skin of the model. */
  ofArea: number;
  /** Places nearer than this are one place, mm. */
  nearMm: number;
  /** Which part of the points of a place gives its `roughMm`: 0.9 leaves out the worst tenth. */
  share: number;
  /** Where more than twice this many faces meet in one point, a face is weighed against this many each way around the point, not against all of them: the work stays in step with the size of the model. */
  fan: number;
}

export const ROUGH_SIZES: RoughSizes = { featureDeg: 35, rounds: 3, edgeDeg: 15, calmDeg: 12, minMm: 0.015, ofSize: 0.00007, ofEdge: 0.006, rim: 0.6, minAreaMm2: 6, ofArea: 0.0001, nearMm: 2, share: 0.9, fan: 16 };

export interface RoughPlace {
  triangles: number[];
  /** On the surface, in the middle of the place. */
  centre: Vec3;
  areaMm2: number;
  /** How far the surface strays from a smooth one there, mm: what stands out against what sinks in. Most of the place strays less. */
  roughMm: number;
}

/** The rough places of a model, worst first. */
export function findRough(mesh: TriMesh, sizes: Partial<RoughSizes> = {}): RoughPlace[] {
  const s = { ...ROUGH_SIZES, ...sizes };
  // Files often repeat a point for each face that uses it: joined, faces know their neighbours.
  const { positions: p, indices: x, source } = weld({ positions: mesh.positions, indices: mesh.indices });
  const n = x.length / 3, nv = p.length / 3;
  if (!n) return [];

  // Faces at each point.
  const start = new Uint32Array(nv + 1);
  for (let i = 0; i < x.length; i++) start[x[i]! + 1]!++;
  for (let v = 0; v < nv; v++) start[v + 1]! += start[v]!;
  const at = new Uint32Array(x.length), fill = start.slice(0, nv);
  for (let i = 0; i < x.length; i++) at[fill[x[i]!]!++] = (i / 3) | 0;

  const normal = new Float64Array(3 * n), area = new Float64Array(n);
  let skin = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < 3 * nv; v++) {
    if (p[v]! < lo[v % 3]!) lo[v % 3] = p[v]!;
    if (p[v]! > hi[v % 3]!) hi[v % 3] = p[v]!;
  }
  for (let t = 0; t < n; t++) {
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    area[t] = l / 2;
    skin += l / 2;
    if (l > 0) [normal[3 * t], normal[3 * t + 1], normal[3 * t + 2]] = [nx / l, ny / l, nz / l];
  }
  // The sides of faces that lie on one edge, in a ring: worked out once, so nothing has to look through the faces at a point for them.
  const ring = sameEdge(x, nv);
  // Points where very many faces meet, such as the tip of a cone: weighing each face there against all the others would take the square of their number.
  const crowded = new Uint8Array(nv);
  let crowds = 0;
  for (let v = 0; v < nv; v++) if (start[v + 1]! - start[v]! > 2 * s.fan) crowds += crowded[v] = 1;
  const all = crowds ? new Float64Array(3 * nv) : null;

  // Each face turns towards the faces around it that nearly agree with it, itself left out. A face beside a sharp edge has its own side
  // for company and stays as it is; a face in noise has nobody quite like it and turns, or goes with them all when nobody is near.
  // Larger faces count for more, slivers for nothing.
  const reach = 2 - 2 * Math.cos((s.featureDeg * Math.PI) / 180);
  let now = normal, next = new Float64Array(3 * n);
  for (let round = 0; round < s.rounds; round++) {
    // All the faces at a crowded point together, once for the round.
    if (all) for (let v = 0; v < nv; v++) {
      if (!crowded[v]) continue;
      let ax = 0, ay = 0, az = 0;
      for (let i = start[v]!; i < start[v + 1]!; i++) {
        const g = at[i]!, a = area[g]!;
        ax += a * now[3 * g]!;
        ay += a * now[3 * g + 1]!;
        az += a * now[3 * g + 2]!;
      }
      [all[3 * v], all[3 * v + 1], all[3 * v + 2]] = [ax, ay, az];
    }
    for (let t = 0; t < n; t++) {
      const fx = now[3 * t]!, fy = now[3 * t + 1]!, fz = now[3 * t + 2]!;
      let sx = 0, sy = 0, sz = 0, ax = 0, ay = 0, az = 0;
      for (let j = 0; j < 3; j++) {
        const v = x[3 * t + j]!;
        if (!crowded[v]) {
          for (let i = start[v]!; i < start[v + 1]!; i++) {
            const g = at[i]!;
            if (g === t) continue;
            const gx = now[3 * g]!, gy = now[3 * g + 1]!, gz = now[3 * g + 2]!, a = area[g]!;
            ax += a * gx;
            ay += a * gy;
            az += a * gz;
            const dx = gx - fx, dy = gy - fy, dz = gz - fz, d = (dx * dx + dy * dy + dz * dz) / reach;
            if (d >= 1) continue;
            const w = a * (1 - d) * (1 - d);
            sx += w * gx;
            sy += w * gy;
            sz += w * gz;
          }
          continue;
        }
        // All of them but itself, from the sum; and only the nearest each way around the point are weighed one by one.
        ax += all![3 * v]! - area[t]! * fx;
        ay += all![3 * v + 1]! - area[t]! * fy;
        az += all![3 * v + 2]! - area[t]! * fz;
        for (let way = 0; way < 2; way++) {
          for (let e = 3 * t + (way ? (j + 2) % 3 : j), step = 0; step < s.fan; step++) {
            const h = ring[e]!, g = (h / 3) | 0;
            if (h === e || g === t) break;
            const gx = now[3 * g]!, gy = now[3 * g + 1]!, gz = now[3 * g + 2]!;
            const dx = gx - fx, dy = gy - fy, dz = gz - fz, d = (dx * dx + dy * dy + dz * dz) / reach;
            if (d < 1) {
              const w = area[g]! * (1 - d) * (1 - d);
              sx += w * gx;
              sy += w * gy;
              sz += w * gz;
            }
            // On across the other side of that face at the point.
            const i = x[3 * g] === v ? 0 : x[3 * g + 1] === v ? 1 : 2;
            e = 3 * g + (h % 3 === i ? (i + 2) % 3 : i);
          }
        }
      }
      let l = Math.hypot(sx, sy, sz);
      if (!(l > 1e-12)) [sx, sy, sz, l] = [ax, ay, az, Math.hypot(ax, ay, az)];
      if (l > 1e-12) [next[3 * t], next[3 * t + 1], next[3 * t + 2]] = [sx / l, sy / l, sz / l];
      else [next[3 * t], next[3 * t + 1], next[3 * t + 2]] = [fx, fy, fz];
    }
    [now, next] = [next, now === normal ? new Float64Array(3 * n) : now];
  }
  // Points on an edge drawn on purpose: its two faces meet at an angle, and each is part of a smooth side. A face of a smooth side
  // did not have to turn, or has no other edge like this one; a face in noise turned and has such edges all round.
  const kept = new Uint8Array(nv), sharp = new Uint8Array(n), pairs: number[] = [];
  const apart = 2 - 2 * Math.cos((s.edgeDeg * Math.PI) / 180), still = 2 - 2 * Math.cos((s.calmDeg * Math.PI) / 180);
  for (let t = 0; t < n; t++) {
    for (let j = 0; j < 3; j++) {
      const a = x[3 * t + j]!, b = x[3 * t + ((j + 1) % 3)]!;
      // Every other face on this edge, each pair once.
      for (let h = ring[3 * t + j]!; h !== 3 * t + j; h = ring[h]!) {
        const g = (h / 3) | 0;
        if (g <= t) continue;
        const dx = normal[3 * g]! - normal[3 * t]!, dy = normal[3 * g + 1]! - normal[3 * t + 1]!, dz = normal[3 * g + 2]! - normal[3 * t + 2]!;
        if (dx * dx + dy * dy + dz * dz <= apart) continue;
        sharp[t]!++;
        sharp[g]!++;
        pairs.push(t, g, a, b);
      }
    }
  }
  const calm = (t: number): boolean => {
    if (sharp[t] === 1) return true;
    const dx = now[3 * t]! - normal[3 * t]!, dy = now[3 * t + 1]! - normal[3 * t + 1]!, dz = now[3 * t + 2]! - normal[3 * t + 2]!;
    return dx * dx + dy * dy + dz * dz < still;
  };
  for (let i = 0; i < pairs.length; i += 4) if (calm(pairs[i]!) && calm(pairs[i + 1]!)) kept[pairs[i + 2]!] = kept[pairs[i + 3]!] = 1;

  // How far each point stands out of the faces around it (out) or sinks into them (in), mm, and the length of the edges there.
  const high = new Float64Array(nv), edge = new Float64Array(nv), sum = new Float64Array(4 * nv), middle = new Float64Array(3 * nv);
  for (let t = 0; t < n; t++) {
    const a = x[3 * t]!, b = x[3 * t + 1]!, c = x[3 * t + 2]!, w = area[t]!;
    for (let k = 0; k < 3; k++) {
      const m = (w * (p[3 * a + k]! + p[3 * b + k]! + p[3 * c + k]!)) / 3, nk = w * normal[3 * t + k]!;
      for (const v of [a, b, c]) {
        middle[3 * v + k]! += m;
        sum[4 * v + k]! += nk;
      }
    }
    sum[4 * a + 3]! += w;
    sum[4 * b + 3]! += w;
    sum[4 * c + 3]! += w;
  }
  for (let v = 0; v < nv; v++) {
    const w = sum[4 * v + 3]!, l = Math.hypot(sum[4 * v]!, sum[4 * v + 1]!, sum[4 * v + 2]!);
    if (!(w > 0)) continue;
    // The side of an even triangle with the usual area of the faces here.
    edge[v] = Math.sqrt((2.31 * w) / (start[v + 1]! - start[v]!));
    if (kept[v] || !(l > 0)) continue;
    let above = 0;
    for (let k = 0; k < 3; k++) above += (sum[4 * v + k]! / l) * (p[3 * v + k]! - middle[3 * v + k]! / w);
    // The middles of the faces are two thirds of the way to the points around: this is the height over those points.
    high[v] = 1.5 * above;
  }
  // Rough is where points beside each other go both ways: the lesser of what stands out and what sinks in, among the faces at a point.
  // A round shape of flat faces stands out everywhere and a hollow sinks in everywhere, however coarse; neither is rough. Faces at an
  // edge drawn on purpose are left out, so one side of it is not weighed against the other.
  const outs = new Float64Array(nv), ins = new Float64Array(nv), weight = new Float64Array(nv);
  for (let t = 0; t < n; t++) {
    const a = x[3 * t]!, b = x[3 * t + 1]!, c = x[3 * t + 2]!, w = area[t]! / 3;
    if (kept[a] || kept[b] || kept[c]) continue;
    const ha = high[a]!, hb = high[b]!, hc = high[c]!;
    const o = w * (Math.max(ha, 0) + Math.max(hb, 0) + Math.max(hc, 0)), i = w * (Math.max(-ha, 0) + Math.max(-hb, 0) + Math.max(-hc, 0));
    for (const v of [a, b, c]) {
      outs[v]! += o;
      ins[v]! += i;
      weight[v]! += 3 * w;
    }
  }
  const mixed = new Float64Array(nv);
  for (let v = 0; v < nv; v++) if (weight[v]! > 0) mixed[v] = (2 * Math.min(outs[v]!, ins[v]!)) / weight[v]!;
  // Spread once more, so a place is whole and one odd point is not a place. A point that was left out takes what is around it.
  const about = (from: Float64Array, known?: Float64Array): Float64Array => {
    const to = new Float64Array(nv), by = new Float64Array(nv);
    for (let t = 0; t < n; t++) {
      const a = x[3 * t]!, b = x[3 * t + 1]!, c = x[3 * t + 2]!, w = area[t]!;
      const ka = !known || known[a]! > 0 ? 1 : 0, kb = !known || known[b]! > 0 ? 1 : 0, kc = !known || known[c]! > 0 ? 1 : 0;
      if (!(ka + kb + kc)) continue;
      const m = (w * (ka * from[a]! + kb * from[b]! + kc * from[c]!)) / (ka + kb + kc);
      to[a]! += m;
      to[b]! += m;
      to[c]! += m;
      by[a]! += w;
      by[b]! += w;
      by[c]! += w;
    }
    for (let v = 0; v < nv; v++) to[v] = by[v]! > 0 ? to[v]! / by[v]! : from[v]!;
    return to;
  };
  const rough = about(mixed, weight), edges = about(edge);
  const floor = Math.max(s.minMm, s.ofSize * Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!));
  // Above 1: rough. Above `rim`: beside something rough.
  const level = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    let r = 0, limit = 0;
    for (let j = 0; j < 3; j++) {
      const v = x[3 * t + j]!;
      r += rough[v]!;
      limit += Math.max(floor, s.ofEdge * edges[v]!);
    }
    level[t] = limit > 0 ? r / limit : 0;
  }

  // Rough faces that touch are one place.
  // The faces at a point are gone through once: after that all of them that can belong to a place do.
  const place = new Int32Array(n).fill(-1), stack: number[] = [], through = new Uint8Array(nv);
  let places = 0;
  for (let t = 0; t < n; t++) {
    if (place[t]! >= 0 || level[t]! <= 1) continue;
    place[t] = places;
    stack.push(t);
    while (stack.length) {
      const f = stack.pop()!;
      for (let j = 0; j < 3; j++) {
        const v = x[3 * f + j]!;
        if (through[v]) continue;
        through[v] = 1;
        for (let i = start[v]!; i < start[v + 1]!; i++) {
          const g = at[i]!;
          if (place[g]! < 0 && level[g]! > s.rim) {
            place[g] = places;
            stack.push(g);
          }
        }
      }
    }
    places++;
  }
  // ...and so are places a short way apart: the same box of a grid, or boxes side by side.
  const head = Int32Array.from({ length: places }, (_, i) => i);
  const find = (i: number): number => {
    while (head[i] !== i) i = head[i] = head[head[i]!]!;
    return i;
  };
  const centre = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  const boxes = new Map<number, number>(), SPAN = 2048;
  for (let t = 0; t < n; t++) {
    if (place[t]! < 0) continue;
    const c = [0, 1, 2].map((k) => Math.floor((centre(t, k) - lo[k]!) / s.nearMm) % SPAN), key = (c[0]! * SPAN + c[1]!) * SPAN + c[2]!;
    const there = boxes.get(key);
    if (there === undefined) boxes.set(key, place[t]!);
    else head[find(place[t]!)] = find(there);
  }
  for (const [key, of] of boxes) {
    for (let d = 1; d < 27; d++) {
      const beside = boxes.get(key + (((d % 3) - 1) * SPAN + ((((d / 3) | 0) % 3) - 1)) * SPAN + (((d / 9) | 0) - 1));
      if (beside !== undefined) head[find(of)] = find(beside);
    }
  }

  const found = new Map<number, { triangles: number[]; area: number; over: number; sum: [number, number, number] }>();
  for (let t = 0; t < n; t++) {
    if (place[t]! < 0) continue;
    const id = find(place[t]!);
    let e = found.get(id);
    if (!e) found.set(id, (e = { triangles: [], area: 0, over: 0, sum: [0, 0, 0] }));
    e.triangles.push(t);
    e.area += area[t]!;
    if (level[t]! > 1) e.over += area[t]!;
    for (let k = 0; k < 3; k++) e.sum[k]! += area[t]! * centre(t, k);
  }
  const least = Math.max(s.minAreaMm2, s.ofArea * skin), out: RoughPlace[] = [], seen = new Uint8Array(nv);
  for (const e of found.values()) {
    if (e.over < least) continue;
    // The middle of a ring is in the air: the face nearest to it is on the skin.
    const m = e.sum.map((v) => v / e.area);
    let best = e.triangles[0]!, nearest = Infinity;
    const strays: number[] = [];
    for (const t of e.triangles) {
      const d = Math.hypot(centre(t, 0) - m[0]!, centre(t, 1) - m[1]!, centre(t, 2) - m[2]!);
      if (d < nearest) [best, nearest] = [t, d];
      for (let j = 0; j < 3; j++) {
        const v = x[3 * t + j]!;
        if (!seen[v]) {
          seen[v] = 1;
          strays.push(rough[v]!);
        }
      }
    }
    strays.sort((a, b) => a - b);
    out.push({
      triangles: e.triangles.map((t) => source[t]!),
      centre: [centre(best, 0), centre(best, 1), centre(best, 2)],
      areaMm2: e.area,
      roughMm: strays.length ? strays[Math.min(strays.length - 1, Math.floor(s.share * strays.length))]! : 0,
    });
  }
  return out.sort((a, b) => b.roughMm - a.roughMm);
}

/**
 * For each side of each face (the side from its corner k to the next is 3 * face + k) the next side that lies on the same edge, round in
 * a ring: the side of the face across it, itself where the surface ends, and more where several faces share one edge.
 */
function sameEdge(x: Uint32Array, points: number): Int32Array {
  // Sides by the lower of their two points; then those with the same higher point are on one edge.
  const start = new Uint32Array(points + 1), low = new Uint32Array(x.length), high = new Uint32Array(x.length);
  for (let h = 0; h < x.length; h++) {
    const a = x[h]!, b = x[h % 3 === 2 ? h - 2 : h + 1]!;
    low[h] = a < b ? a : b;
    high[h] = a < b ? b : a;
    start[low[h]! + 1]!++;
  }
  for (let v = 0; v < points; v++) start[v + 1]! += start[v]!;
  const sides = new Int32Array(x.length), fill = start.slice(0, points), ring = new Int32Array(x.length);
  for (let h = 0; h < x.length; h++) {
    sides[fill[low[h]!]!++] = h;
    ring[h] = h;
  }
  for (let v = 0; v < points; v++) {
    const from = start[v]!, to = start[v + 1]!;
    if (to - from > SORT_FROM) {
      const own = sides.subarray(from, to).sort((a, b) => high[a]! - high[b]!);
      for (let i = 0, first = 0; i < own.length; i++) {
        if (i + 1 < own.length && high[own[i + 1]!] === high[own[i]!]) ring[own[i]!] = own[i + 1]!;
        else {
          ring[own[i]!] = own[first]!;
          first = i + 1;
        }
      }
      continue;
    }
    // A few sides: each joins the ring of the first before it on the same edge.
    for (let i = from + 1; i < to; i++) {
      const h = sides[i]!, far = high[h]!;
      for (let j = from; j < i; j++) {
        const o = sides[j]!;
        if (high[o] !== far) continue;
        ring[h] = ring[o]!;
        ring[o] = h;
        break;
      }
    }
  }
  return ring;
}
/** More sides than this at one point are put in order instead of compared two by two. */
const SORT_FROM = 24;

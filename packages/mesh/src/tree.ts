/** Bounding-box tree over triangles: box queries and ray hits. Plain TypeScript, so checks do not depend on the cutting library. */
const LEAF = 8;

export class TriTree {
  private readonly bounds: Float32Array; // 6 per node
  private readonly a: Int32Array; // leaf: first slot; inner: left child
  private readonly n: Int32Array; // leaf: count; inner: 0
  private readonly order: Uint32Array;
  private readonly stack = new Int32Array(128);

  constructor(
    readonly pos: Float32Array,
    readonly idx: Uint32Array,
  ) {
    const count = idx.length / 3;
    const box = new Float32Array(count * 6);
    // The middles lie in the order of the slots and move with them, so that a pass over a node reads one stretch of memory.
    const mid = new Float32Array(count * 3);
    const order = (this.order = new Uint32Array(count));
    for (let t = 0; t < count; t++) {
      order[t] = t;
      const i = 3 * idx[3 * t]!, j = 3 * idx[3 * t + 1]!, l = 3 * idx[3 * t + 2]!;
      for (let k = 0; k < 3; k++) {
        const p = pos[i + k]!, q = pos[j + k]!, r = pos[l + k]!;
        const lo = Math.min(p, q, r), hi = Math.max(p, q, r);
        box[6 * t + k] = lo;
        box[6 * t + 3 + k] = hi;
        mid[3 * t + k] = (lo + hi) / 2;
      }
    }
    const max = Math.max(1, count * 2);
    const bounds = new Float32Array(max * 6);
    const a = new Int32Array(max), n = new Int32Array(max);
    let nodes = 1;
    // Node, first slot, end.
    const work: number[] = [0, 0, count];
    while (work.length) {
      const end = work.pop()!, start = work.pop()!, node = work.pop()!;
      if (end - start <= LEAF) {
        a[node] = start;
        n[node] = end - start;
        continue;
      }
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = 3 * start, e = 3 * end; i < e; i += 3) {
        const x = mid[i]!, y = mid[i + 1]!, z = mid[i + 2]!;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      let axis = 0, wide = x1 - x0, cut = (x0 + x1) / 2;
      if (y1 - y0 > wide) [axis, wide, cut] = [1, y1 - y0, (y0 + y1) / 2];
      if (z1 - z0 > wide) [axis, cut] = [2, (z0 + z1) / 2];
      let i = start, j = end;
      while (i < j) {
        if (mid[3 * i + axis]! < cut) i++;
        else {
          j--;
          const s = order[i]!;
          order[i] = order[j]!;
          order[j] = s;
          for (let k = 0; k < 3; k++) {
            const m = mid[3 * i + k]!;
            mid[3 * i + k] = mid[3 * j + k]!;
            mid[3 * j + k] = m;
          }
        }
      }
      if (i === start || i === end) i = (start + end) >> 1; // all centres equal
      a[node] = nodes;
      work.push(nodes, start, i, nodes + 1, i, end);
      nodes += 2;
    }
    // From the leaves up: the halves of a node come after it.
    for (let node = nodes - 1; node >= 0; node--) for (let k = 0; k < 3; k++) {
      let lo = Infinity, hi = -Infinity;
      if (n[node] || !count) for (let i = a[node]!, e = i + n[node]!; i < e; i++) {
        lo = Math.min(lo, box[6 * order[i]! + k]!);
        hi = Math.max(hi, box[6 * order[i]! + 3 + k]!);
      }
      else {
        const l = 6 * a[node]! + k;
        lo = Math.min(bounds[l]!, bounds[l + 6]!);
        hi = Math.max(bounds[l + 3]!, bounds[l + 9]!);
      }
      bounds[6 * node + k] = lo;
      bounds[6 * node + 3 + k] = hi;
    }
    this.bounds = bounds.slice(0, nodes * 6);
    this.a = a.slice(0, nodes);
    this.n = n.slice(0, nodes);
  }

  /** Calls `hit` for every triangle in a leaf whose box touches the given box. */
  query(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hit: (triangle: number) => void): void {
    if (!this.order.length) return;
    const { bounds: b, stack, a, n, order } = this;
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const node = stack[--top]!, o = 6 * node;
      if (b[o]! > x1 || b[o + 3]! < x0 || b[o + 1]! > y1 || b[o + 4]! < y0 || b[o + 2]! > z1 || b[o + 5]! < z0) continue;
      const c = n[node]!;
      if (c) for (let i = a[node]!, e = i + c; i < e; i++) hit(order[i]!);
      else {
        stack[top++] = a[node]!;
        stack[top++] = a[node]! + 1;
      }
    }
  }

  /** Distance from a point to the nearest triangle, or Infinity when nothing is closer than `within`. Within `enough` it need not be the nearest: the search stops at the first one found there. */
  nearest(x: number, y: number, z: number, within = Infinity, enough = 0): number {
    return this.closest(x, y, z, within, enough) < 0 ? Infinity : this.away;
  }

  /** Both: how far, and which triangle; Infinity and -1 when nothing is closer than `within`. `enough` as for `nearest`. */
  near(x: number, y: number, z: number, within = Infinity, enough = 0): [number, number] {
    const t = this.closest(x, y, z, within, enough);
    return t < 0 ? [Infinity, -1] : [this.away, t];
  }

  /** The nearest triangle to a point, -1 when nothing is closer than `within`. */
  nearestTriangle(x: number, y: number, z: number, within = Infinity): number {
    return this.closest(x, y, z, within, 0);
  }

  /** How far the triangle was that `closest` found last. */
  private away = Infinity;
  /** How far each node that waits in `stack` is, squared: it is worked out once, when its halves are put in order. */
  private readonly offs = new Float64Array(128);

  /** The nearest triangle, -1 for none; `away` says how far it is. Asked for each point of a model, so it makes nothing new. */
  private closest(x: number, y: number, z: number, within: number, enough: number): number {
    if (!this.order.length) return -1;
    const { bounds: b, stack, offs, a, n, order, pos, idx } = this, stop = enough * enough;
    let best = within * within, found = -1, top = 0;
    const whole = toBox(b, 0, x, y, z);
    if (!(whole >= best)) { offs[0] = whole; stack[top++] = 0; }
    while (top) {
      const node = stack[--top]!;
      if (offs[top]! >= best) continue;
      const c = n[node]!;
      if (!c) {
        // The nearer half last, so that it is looked at first.
        const l = a[node]!, one = toBox(b, 6 * l, x, y, z), two = toBox(b, 6 * l + 6, x, y, z);
        if (one <= two) {
          if (!(two >= best)) { offs[top] = two; stack[top++] = l + 1; }
          if (!(one >= best)) { offs[top] = one; stack[top++] = l; }
        } else {
          if (!(one >= best)) { offs[top] = one; stack[top++] = l; }
          if (!(two >= best)) { offs[top] = two; stack[top++] = l + 1; }
        }
        continue;
      }
      for (let i = a[node]!, e = i + c; i < e; i++) {
        const t = 3 * order[i]!, d = toTriangle(pos, 3 * idx[t]!, 3 * idx[t + 1]!, 3 * idx[t + 2]!, x, y, z);
        if (d < best) {
          best = d;
          found = order[i]!;
        }
      }
      if (found >= 0 && best <= stop) break;
    }
    if (found >= 0) this.away = Math.sqrt(best);
    return found;
  }

  /** Whether a triangle lies across the straight line between two points. */
  blocks(p: readonly number[], q: readonly number[]): boolean {
    const way = [q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!];
    let met = false;
    this.ray(p, way, (_, s) => { if (s < 1) met = true; }, 1, () => met);
    return met;
  }

  /** Every triangle the ray passes through, with its distance and +1 when it leaves the solid there, -1 when it enters. With `enough` it looks no further once that says so. */
  ray(origin: readonly number[], dir: readonly number[], hit: (triangle: number, distance: number, side: 1 | -1) => void, reach = Infinity, enough?: () => boolean): void {
    if (!this.order.length) return;
    const { bounds: b, stack, a, n, order, pos, idx } = this;
    const [ox, oy, oz] = origin as Vec, [dx, dy, dz] = dir as Vec;
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const node = stack[--top]!, o = 6 * node;
      // Written out for each axis: this is asked for every box of every ray. Once it is past one axis it is past.
      let near = 0, far = reach;
      if (dx) {
        const u = (b[o]! - ox) / dx, v = (b[o + 3]! - ox) / dx, less = u < v ? u : v, more = u < v ? v : u;
        if (less > near) near = less;
        if (more < far) far = more;
        if (near > far + 1e-6) continue;
      } else if (ox < b[o]! || ox > b[o + 3]!) continue;
      if (dy) {
        const u = (b[o + 1]! - oy) / dy, v = (b[o + 4]! - oy) / dy, less = u < v ? u : v, more = u < v ? v : u;
        if (less > near) near = less;
        if (more < far) far = more;
        if (near > far + 1e-6) continue;
      } else if (oy < b[o + 1]! || oy > b[o + 4]!) continue;
      if (dz) {
        const u = (b[o + 2]! - oz) / dz, v = (b[o + 5]! - oz) / dz, less = u < v ? u : v, more = u < v ? v : u;
        if (less > near) near = less;
        if (more < far) far = more;
      } else if (oz < b[o + 2]! || oz > b[o + 5]!) continue;
      if (near > far + 1e-6) continue;
      const c = n[node]!;
      if (!c) {
        stack[top++] = a[node]!;
        stack[top++] = a[node]! + 1;
        continue;
      }
      for (let i = a[node]!, e = i + c; i < e; i++) {
        const t = order[i]!, p = 3 * idx[3 * t]!, q = 3 * idx[3 * t + 1]!, r = 3 * idx[3 * t + 2]!;
        const ax = pos[p]!, ay = pos[p + 1]!, az = pos[p + 2]!;
        const ux = pos[q]! - ax, uy = pos[q + 1]! - ay, uz = pos[q + 2]! - az;
        const vx = pos[r]! - ax, vy = pos[r + 1]! - ay, vz = pos[r + 2]! - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const det = nx * dx + ny * dy + nz * dz;
        if (det === 0) continue;
        const wx = ox - ax, wy = oy - ay, wz = oz - az;
        const s = -(nx * wx + ny * wy + nz * wz) / det;
        if (s <= 0) continue;
        const cx = wy * dz - wz * dy, cy = wz * dx - wx * dz, cz = wx * dy - wy * dx;
        const g = (vx * cx + vy * cy + vz * cz) / -det, h = (ux * cx + uy * cy + uz * cz) / det;
        if (g < 0 || h < 0 || g + h > 1) continue;
        hit(t, s, det > 0 ? 1 : -1);
        if (enough?.()) return;
      }
    }
  }
}

/** Squared distance from a point to the box at `o` in a list of them. */
function toBox(b: Float32Array, o: number, x: number, y: number, z: number): number {
  let d = b[o]! - x, e = x - b[o + 3]!, sum = 0;
  if (d > 0) sum = d * d; else if (e > 0) sum = e * e;
  d = b[o + 1]! - y;
  e = y - b[o + 4]!;
  if (d > 0) sum += d * d; else if (e > 0) sum += e * e;
  d = b[o + 2]! - z;
  e = z - b[o + 5]!;
  if (d > 0) sum += d * d; else if (e > 0) sum += e * e;
  return sum;
}

/** Squared distance from a point to a triangle, by the part of it that is nearest: a corner, a side or the face. */
export function toTriangle(p: Float32Array, a: number, b: number, c: number, x: number, y: number, z: number): number {
  const ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!, ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, vx = p[c]! - ax, vy = p[c + 1]! - ay, vz = p[c + 2]! - az;
  const wx = x - ax, wy = y - ay, wz = z - az, d1 = ux * wx + uy * wy + uz * wz, d2 = vx * wx + vy * wy + vz * wz;
  let g = 0, h = 0;
  if (d1 > 0 || d2 > 0) {
    const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
    const d3 = d1 - uu, d4 = d2 - uv, d5 = d1 - uv, d6 = d2 - vv, vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) g = 1;
    else if (d6 >= 0 && d5 <= d6) h = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) g = d1 / (d1 - d3 || 1);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) h = d2 / (d2 - d6 || 1);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      h = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1);
      g = 1 - h;
    } else {
      g = vb / (va + vb + vc);
      h = vc / (va + vb + vc);
    }
  }
  const ex = wx - g * ux - h * vx, ey = wy - g * uy - h * vy, ez = wz - g * uz - h * vz;
  return ex * ex + ey * ey + ez * ez;
}

type Vec = [number, number, number];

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
    const mid = new Float32Array(count * 3);
    const order = (this.order = new Uint32Array(count));
    for (let t = 0; t < count; t++) {
      order[t] = t;
      for (let k = 0; k < 3; k++) {
        const p = pos[3 * idx[3 * t]! + k]!, q = pos[3 * idx[3 * t + 1]! + k]!, r = pos[3 * idx[3 * t + 2]! + k]!;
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
    const work: [number, number, number][] = [[0, 0, count]];
    while (work.length) {
      const [node, start, end] = work.pop()!;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      const cl = [Infinity, Infinity, Infinity], ch = [-Infinity, -Infinity, -Infinity];
      for (let i = start; i < end; i++) {
        const t = order[i]!;
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k]!, box[6 * t + k]!);
          hi[k] = Math.max(hi[k]!, box[6 * t + 3 + k]!);
          cl[k] = Math.min(cl[k]!, mid[3 * t + k]!);
          ch[k] = Math.max(ch[k]!, mid[3 * t + k]!);
        }
      }
      for (let k = 0; k < 3; k++) {
        bounds[6 * node + k] = lo[k]!;
        bounds[6 * node + 3 + k] = hi[k]!;
      }
      if (end - start <= LEAF) {
        a[node] = start;
        n[node] = end - start;
        continue;
      }
      let axis = 0;
      for (let k = 1; k < 3; k++) if (ch[k]! - cl[k]! > ch[axis]! - cl[axis]!) axis = k;
      const cut = (cl[axis]! + ch[axis]!) / 2;
      let i = start, j = end;
      while (i < j) {
        if (mid[3 * order[i]! + axis]! < cut) i++;
        else {
          j--;
          const s = order[i]!;
          order[i] = order[j]!;
          order[j] = s;
        }
      }
      if (i === start || i === end) i = (start + end) >> 1; // all centres equal
      a[node] = nodes;
      work.push([nodes, start, i], [nodes + 1, i, end]);
      nodes += 2;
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

  /** Every triangle the ray passes through, with its distance and +1 when it leaves the solid there, -1 when it enters. */
  ray(origin: readonly number[], dir: readonly number[], hit: (triangle: number, distance: number, side: 1 | -1) => void): void {
    if (!this.order.length) return;
    const { bounds: b, stack, a, n, order, pos, idx } = this;
    const [ox, oy, oz] = origin as Vec, [dx, dy, dz] = dir as Vec;
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const node = stack[--top]!, o = 6 * node;
      let near = 0, far = Infinity;
      for (let k = 0; k < 3; k++) {
        const p = origin[k]!, d = dir[k]!;
        const u = (b[o + k]! - p) / d, v = (b[o + 3 + k]! - p) / d;
        near = Math.max(near, Math.min(u, v));
        far = Math.min(far, Math.max(u, v));
      }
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
      }
    }
  }
}

type Vec = [number, number, number];

import type { Shape3D } from 'replicad';

type Point = [number, number, number];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Read serialized Float32 coordinates independently of the kernel's weld and STL writer.
export function auditStl(bytes: Uint8Array, solid: Shape3D) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const count = data.getUint32(80, true);
  if (!count || bytes.length !== 84 + count * 50) throw Error('Invalid STL length');
  const read = (i: number): Point => [0, 4, 8].map(d => data.getFloat32(i + d, true)) as Point;
  const lo = [Infinity, Infinity, Infinity], hi = lo.map(x => -x);
  const links = new Map<string, Map<string, string>>();
  const edges = new Map<string, number>();
  let degenerate = 0, reversed = 0, volume = 0;
  for (let i = 84; i < bytes.length; i += 50) {
    const a = read(i + 12), b = read(i + 24), c = read(i + 36);
    const u = sub(b, a), v = sub(c, a);
    const n: Point = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (!(dot(n, n) > 0)) degenerate++;
    if (!(dot(n, read(i)) > 0)) reversed++;
    volume += dot(a, n) / 6;
    const keys = [a, b, c].map(p => {
      p.forEach((x, j) => {
        lo[j] = Math.min(lo[j]!, x);
        hi[j] = Math.max(hi[j]!, x);
      });
      return p.join(',');
    });
    keys.forEach((a, j) => {
      const link = links.get(a) ?? new Map<string, string>();
      link.set(keys[(j + 1) % 3]!, keys[(j + 2) % 3]!);
      links.set(a, link);
      const key = a + '|' + keys[(j + 1) % 3];
      edges.set(key, (edges.get(key) ?? 0) + 1);
    });
  }
  let badEdges = 0;
  for (const [key, n] of edges) {
    const [a, b] = key.split('|');
    if (n !== 1 || edges.get(b + '|' + a) !== 1) badEdges++;
  }
  // Opposite edge pairs alone miss shells that meet at one pinched vertex.
  // Each vertex link must form one cycle through all adjacent vertices.
  let badVertices = 0;
  for (const link of links.values()) {
    const first = link.keys().next().value!;
    let next = first;
    const size = link.size;
    while (link.has(next)) {
      const current = next;
      next = link.get(current)!;
      link.delete(current);
    }
    if (next !== first || link.size || size < 3) badVertices++;
  }
  // New set layout translates each part. Compare all three spans in mm.
  const [min, max] = solid.boundingBox.bounds;
  const error = Math.max(...lo.map((x, j) => Math.abs(hi[j]! - x - (max[j]! - min[j]!))));
  return { error, badEdges, badVertices, degenerate, reversed, positive: volume > 0 };
}

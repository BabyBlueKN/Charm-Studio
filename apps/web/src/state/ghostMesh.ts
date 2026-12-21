/**
 * Triangles of a basic shape for the ghost under the cursor, so it shows at once, whatever the
 * kernel is doing. Display only: the placed object is always the kernel's exact solid. Same local
 * frame and sizes as `primitiveDefs` (middle of the base at the origin), which the tests check.
 */
import type { PrimitiveKind, PrimitiveParams } from '@charm-studio/document';

export interface GhostTriangles { positions: number[]; indices: number[] }
type P2 = readonly [number, number];

const ROUND = 48;
const arc = (cx: number, cy: number, r: number, from: number, to: number, n: number): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });

/** A convex outline raised from 0 to `h`, its top drawn in to `top` times its size. */
function prism(outline: readonly P2[], h: number, top = 1): GhostTriangles {
  const n = outline.length;
  const positions = [...outline.flatMap(([x, y]) => [x, y, 0]), ...outline.flatMap(([x, y]) => [x * top, y * top, h])];
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, j, n + j);
    if (top) indices.push(i, n + j, n + i);
    if (i > 1) {
      indices.push(0, i, i - 1);
      if (top) indices.push(n, n + i - 1, n + i);
    }
  }
  return { positions, indices };
}

/** A closed (radius, height) profile, counter-clockwise, turned round the Z axis; `sy` stretches Y. */
function turned(profile: readonly P2[], sy = 1): GhostTriangles {
  const n = profile.length, positions: number[] = [], indices: number[] = [];
  for (let k = 0; k < ROUND; k++) {
    const a = (2 * Math.PI * k) / ROUND;
    for (const [r, z] of profile) positions.push(r * Math.cos(a), r * Math.sin(a) * sy, z);
  }
  for (let k = 0; k < ROUND; k++) for (let i = 0; i < n; i++) {
    const a = k * n + i, b = k * n + ((i + 1) % n), c = ((k + 1) % ROUND) * n + i, d = ((k + 1) % ROUND) * n + ((i + 1) % n);
    if (profile[i]![0] > 0) indices.push(a, c, b);
    if (profile[(i + 1) % n]![0] > 0) indices.push(c, d, b);
  }
  return { positions, indices };
}

export function primitiveGhost(kind: PrimitiveKind, p: PrimitiveParams): GhostTriangles {
  const g = (k: string) => p[k]!;
  const rect = (w: number, d: number): P2[] => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  switch (kind) {
    case 'box': return prism(rect(g('width'), g('depth')), g('height'));
    case 'pyramid': return prism(rect(g('width'), g('depth')), g('height'), 0);
    case 'roundedBox': {
      const r = g('radius'), x = g('width') / 2 - r, y = g('depth') / 2 - r, q = Math.PI / 2;
      return r > 0 ? prism([...arc(x, y, r, 0, q, 8), ...arc(-x, y, r, q, 2 * q, 8), ...arc(-x, -y, r, 2 * q, 3 * q, 8), ...arc(x, -y, r, 3 * q, 4 * q, 8)], g('height')) : prism(rect(g('width'), g('depth')), g('height'));
    }
    case 'polygon': return prism(arc(0, 0, g('diameter') / 2, 0, 2 * Math.PI, g('sides')).slice(0, -1), g('height'));
    case 'cylinder': return turned([[0, 0], [g('width') / 2, 0], [g('width') / 2, g('height')], [0, g('height')]], g('depth') / g('width'));
    case 'tube': {
      const r = g('diameter') / 2, i = r - g('wall'), h = g('height');
      return turned([[i, 0], [r, 0], [r, h], [i, h]]);
    }
    case 'cone': {
      const a = g('bottomDiameter') / 2, b = g('topDiameter') / 2, h = g('height');
      return turned([[0, 0], ...(a ? [[a, 0] as P2] : []), ...(b ? [[b, h] as P2] : []), [0, h]]);
    }
    case 'sphere': {
      const r = g('width') / 2, h = g('height');
      return turned(arc(0, 0, 1, -Math.PI / 2, Math.PI / 2, ROUND / 2).map(([x, z]): P2 => [x < 1e-9 ? 0 : x * r, ((z + 1) * h) / 2]), g('depth') / g('width'));
    }
    case 'torus': {
      const r = g('minorRadius');
      return turned(arc(g('majorRadius'), r, r, 0, 2 * Math.PI, 24).slice(0, -1));
    }
    case 'wedge': {
      const w = g('width') / 2, d = g('depth') / 2, h = g('height');
      return {
        positions: [-w, -d, 0, w, -d, 0, -w, -d, h, -w, d, 0, w, d, 0, -w, d, h],
        indices: [0, 1, 2, 3, 5, 4, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 0, 2, 5, 0, 5, 3],
      };
    }
    case 'teardrop': {
      const r = g('diameter') / 2, l = g('length'), t = (g('tipAngle') * Math.PI) / 180;
      // The section counter-clockwise (Y right, Z up): the point, then round the bottom between the two touching points.
      const s = prism([[0, r + r / Math.sin(t)], ...arc(0, r, r, Math.PI - t, 2 * Math.PI + t, ROUND / 2)], l);
      // Stood on its end; laid along X by turning the axes round (x → y → z → x), so every triangle still faces out.
      const positions: number[] = [];
      for (let i = 0; i < s.positions.length; i += 3) positions.push(s.positions[i + 2]! - l / 2, s.positions[i]!, s.positions[i + 1]!);
      return { positions, indices: s.indices };
    }
  }
}

/**
 * Cookie Cutter Studio shape library: closed outlines centred on the origin whose bounding box
 * is exactly the requested width × height (the cutter's inside follows them, plus clearance).
 * Proportions come from each shape's own unit design; sizes always come from the caller.
 */
import { bounds, difference, mapRegions, union } from './clip';
import type { Region, Ring, Vec2 } from './types';

export type CookieShape = 'circle' | 'square' | 'roundedSquare' | 'heart' | 'star' | 'flutedCircle' | 'egg' | 'plaque' | 'cloud' | 'gingerbread' | 'hexagon' | 'oval';

export interface CookieShapeInfo {
  id: CookieShape;
  label: string;
  /** Width / height of the unit design (the default box keeps it). */
  aspect: number;
}

export const COOKIE_SHAPES: readonly CookieShapeInfo[] = [
  { id: 'circle', label: 'Circle', aspect: 1 },
  { id: 'flutedCircle', label: 'Fluted circle', aspect: 1 },
  { id: 'square', label: 'Square', aspect: 1 },
  { id: 'roundedSquare', label: 'Rounded square', aspect: 1 },
  { id: 'heart', label: 'Heart', aspect: 1.08 },
  { id: 'star', label: 'Star', aspect: 1.05 },
  { id: 'egg', label: 'Egg', aspect: 0.78 },
  { id: 'oval', label: 'Oval', aspect: 0.72 },
  { id: 'hexagon', label: 'Hexagon', aspect: 1.1547 },
  { id: 'plaque', label: 'Plaque', aspect: 1.4 },
  { id: 'cloud', label: 'Cloud', aspect: 1.6 },
  { id: 'gingerbread', label: 'Gingerbread person', aspect: 0.86 },
];

const SEG = 128;
const ring = (n: number, f: (t: number) => Vec2): Ring => Array.from({ length: n }, (_, i) => f((2 * Math.PI * i) / n));
const circle = (cx: number, cy: number, r: number, n = 96): Region => ({ outer: ring(n, (t) => [cx + r * Math.cos(t), cy + r * Math.sin(t)]), holes: [] });
function roundedRect(cx: number, cy: number, w: number, h: number, r: number): Region {
  const rr = Math.min(r, w / 2, h / 2);
  const pts: Vec2[] = [];
  const k = 16;
  const corners: [number, number, number][] = [
    [w / 2 - rr, h / 2 - rr, 0],
    [-w / 2 + rr, h / 2 - rr, Math.PI / 2],
    [-w / 2 + rr, -h / 2 + rr, Math.PI],
    [w / 2 - rr, -h / 2 + rr, (3 * Math.PI) / 2],
  ];
  for (const [x, y, a0] of corners) for (let i = 0; i <= k; i++) {
    const a = a0 + (i / k) * (Math.PI / 2);
    pts.push([cx + x + rr * Math.cos(a), cy + y + rr * Math.sin(a)]);
  }
  return { outer: pts, holes: [] };
}

/** Scale and centre so the bounding box is exactly w × h. */
function fit(rs: Region[], w: number, h: number): Region[] {
  const b = bounds(rs);
  if (!b) throw new Error('The shape is empty.');
  const sx = w / (b.max[0] - b.min[0]), sy = h / (b.max[1] - b.min[1]);
  const cx = (b.max[0] + b.min[0]) / 2, cy = (b.max[1] + b.min[1]) / 2;
  return mapRegions(rs, ([x, y]) => [(x - cx) * sx, (y - cy) * sy]);
}

function unitShape(id: CookieShape): Region[] {
  switch (id) {
    case 'circle':
    case 'oval':
      return [circle(0, 0, 1, SEG)];
    case 'square':
      return [{ outer: [[-1, -1], [1, -1], [1, 1], [-1, 1]], holes: [] }];
    case 'roundedSquare':
      return [roundedRect(0, 0, 2, 2, 0.35)];
    case 'hexagon':
      return [{ outer: ring(6, (t) => [Math.cos(t), Math.sin(t)]), holes: [] }];
    case 'flutedCircle': {
      // 12 round scallops on the rim.
      const n = 12;
      return [{ outer: ring(n * 24, (t) => { const r = 0.9 + 0.1 * Math.abs(Math.cos((n * t) / 2)); return [r * Math.cos(t), r * Math.sin(t)]; }), holes: [] }];
    }
    case 'egg':
      // Narrower at the top: the half-width shrinks with height.
      return [{ outer: ring(SEG, (t) => [Math.cos(t) * (0.78 - 0.1 * Math.sin(t)), Math.sin(t)]), holes: [] }];
    case 'heart':
      return [{ outer: ring(SEG * 2, (t) => [16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]), holes: [] }];
    case 'star': {
      const pts: Vec2[] = [];
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 0.45 : 1;
        pts.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      return [{ outer: pts, holes: [] }];
    }
    case 'plaque': {
      // Rectangle with concave (scooped) corners.
      const w = 1.4, h = 1, r = 0.22;
      let s: Region[] = [{ outer: [[-w, -h], [w, -h], [w, h], [-w, h]], holes: [] }];
      for (const [x, y] of [[w, h], [-w, h], [-w, -h], [w, -h]] as Vec2[]) s = difference(s, [circle(x, y, r, 48)]);
      return s;
    }
    case 'cloud': {
      let s: Region[] = [roundedRect(0, -0.3, 2.6, 0.9, 0.45)];
      for (const [x, y, r] of [[-0.85, -0.05, 0.5], [-0.25, 0.3, 0.62], [0.45, 0.22, 0.55], [0.95, -0.12, 0.42]] as [number, number, number][]) s = union(s, [circle(x, y, r)]);
      return s;
    }
    case 'gingerbread': {
      // Head, body, arms and legs as overlapping rounded parts (one connected outline).
      const parts: Region[] = [
        circle(0, 0.95, 0.42),
        roundedRect(0, 0.05, 0.86, 1.05, 0.3),
        roundedRect(0, 0.3, 2.1, 0.36, 0.18),
        rot(roundedRect(0, 0, 0.42, 1.0, 0.21), -0.32, [-0.3, -0.75]),
        rot(roundedRect(0, 0, 0.42, 1.0, 0.21), 0.32, [0.3, -0.75]),
      ];
      return union([parts[0]!], parts.slice(1));
    }
  }
}

function rot(r: Region, a: number, at: Vec2): Region {
  const c = Math.cos(a), s = Math.sin(a);
  return { outer: r.outer.map(([x, y]) => [at[0] + c * x - s * y, at[1] + s * x + c * y] as Vec2), holes: [] };
}

/** The outline of `id`, centred on the origin, with a bounding box of exactly w × h mm. */
export function cookieShape(id: CookieShape, w: number, h: number): Region[] {
  if (!(w > 0 && h > 0)) throw new Error('A cookie shape needs a positive width and height.');
  // Normalised (Clipper union): no cusps, duplicate points or self-touching rings.
  return fit(union(unitShape(id), []), w, h);
}

/** Default box for a longest dimension: the shape's own proportions. */
export function cookieShapeBox(id: CookieShape, longestMm: number): [number, number] {
  const a = COOKIE_SHAPES.find((s) => s.id === id)!.aspect;
  return a >= 1 ? [longestMm, longestMm / a] : [longestMm * a, longestMm];
}

import type { Region, Vec2 } from './types';
import { validateRegions } from './validate';
import { difference } from './clip';

const sub = (a: Vec2,b: Vec2): Vec2 => [a[0]-b[0],a[1]-b[1]];
const dot = (a: Vec2,b: Vec2) => a[0]*b[0]+a[1]*b[1];

/**
 * Worker-side proposal. Move a directed edge along its right normal. Positive mm
 * adds material on both CCW outlines and CW counters. Preserve segment order.
 * Contour zero is the outside, one onwards selects holes in source order.
 */
export function offsetRegionEdge(source: Region, contour: number, edge: number, mm: number): Region {
  const result = structuredClone(source);
  const ring = [result.outer,...result.holes][contour];
  if (!ring || !Number.isInteger(contour) || !Number.isInteger(edge) || edge < 0 || edge >= ring.length
      || !Number.isFinite(mm) || validateRegions([source]).issues.length)
    throw new Error('Expected a valid region, contour and segment index and finite distance.');
  if (!mm) return result;
  const n = ring.length;
  const a = ring[edge]!, b = ring[(edge+1)%n]!;
  const prev = ring[(edge+n-1)%n]!, next = ring[(edge+2)%n]!;
  const tangent = sub(b,a);
  const length = Math.hypot(...tangent);
  if (!length) throw new Error('Zero-length segment.');
  const normal: Vec2 = [tangent[1]/length,-tangent[0]/length];
  function meet(vertex: Vec2, anchor: Vec2): Vec2 {
    const side = sub(vertex,anchor);
    const projected = dot(side,normal);
    if (Math.abs(projected) < 1e-9 * Math.max(1,Math.hypot(...side)))
      throw new Error('Adjacent edge is parallel. Split or move the entire straight run.');
    const scale = mm/projected;
    if (scale <= -1) throw new Error('Offset would collapse a neighbouring edge.');
    const p: Vec2 = [vertex[0]+scale*side[0],vertex[1]+scale*side[1]];
    if (!p.every(Number.isFinite)) throw new Error('Unbounded offset.');
    return p;
  }
  const start = meet(a,prev), end = meet(b,next);
  if (dot(sub(end,start),tangent) <= 0) throw new Error('Offset would reverse the selected edge.');
  ring[edge] = start;
  ring[(edge+1)%n] = end;
  if (validateRegions([result]).issues.length ||
      (mm > 0 ? difference([source],[result]) : difference([result],[source])).length)
    throw new Error('Offset changes topology or crosses another boundary.');
  return result;
}
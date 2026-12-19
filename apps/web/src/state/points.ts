import { nearestOnPath, nestedHoles, simpleStroke, validateRegions } from '@charm-studio/contours';
import type { DesignEntity } from '@charm-studio/document';
import type { XY } from './snapping';

export type PointAction =
  | { kind: 'add'; ring: number; after: number; at: XY; id: string }
  | { kind: 'move'; ids: string[]; anchors: string[]; dx: number; dy: number }
  | { kind: 'delete'; ids: string[] };

export function pointPaths(e: DesignEntity) {
  if (e.kind === 'stroke') return [{ closed: e.path.closed, points: e.path.points.map(p => p.at), ids: e.path.points.map(p => p.id) }];
  return [e.outer, ...e.holes].map(c => ({
    closed: true, points: c.segments.map(s => s.start), ids: c.segments.map(s => s.id),
  }));
}

export type PointPath = ReturnType<typeof pointPaths>[number];

// Split the least accurate span first. Only the handles are simplified. Keep every
// sample in the document and on screen, even when we reach the handle budget.
export function handles(path: PointPath, pinned: string[]) {
  const { points, closed, ids } = path;
  const n = points.length;
  const indices = new Set([0, closed ? n : n - 1]);
  const index = new Map(ids.map((id, i) => [id, i]));
  for (const id of pinned) {
    const i = index.get(id);
    if (indices.size >= 36) break;
    if (i !== undefined) indices.add(i);
  }
  while (indices.size < 36) {
    const order = [...indices].sort((a, b) => a - b);
    let best = -1, error = indices.size < (closed ? 4 : 2) ? -1 : 0.05;
    for (let k = 1; k < order.length; k++) {
      const a = order[k - 1]!, b = order[k]!;
      const chord = { points: [points[a]!, points[b % n]!], closed: false };
      for (let i = a + 1; i < b; i++) {
        const { distance } = nearestOnPath(chord, points[i]!);
        if (distance > error) { error = distance; best = i; }
      }
    }
    if (best < 0) break;
    indices.add(best);
  }
  return [...indices].filter(i => i < n).sort((a, b) => a - b);
}

// Fade a drag by distance along each adjacent span, keeping the other handles fixed.
function moved(path: PointPath, action: Extract<PointAction, { kind: 'move' }>) {
  const { ids, points, closed } = path;
  const n = points.length, out = points.slice();
  const stops = ids.flatMap((id, i) => action.anchors.includes(id) ? [i] : []);
  if (closed) stops.push(n);
  const length = [0];
  for (let i = 1; i <= n; i++) {
    const a = points[i - 1]!, b = points[i % n]!;
    length.push(length[i - 1]! + Math.hypot(a[0] - b[0], a[1] - b[1]));
  }
  for (let k = 1; k < stops.length; k++) {
    const a = stops[k - 1]!, b = stops[k]!;
    const left = action.ids.includes(ids[a]!), right = action.ids.includes(ids[b % n]!);
    if (!left && !right) continue;
    for (let i = a; i <= b; i++) {
      const t = (length[i]! - length[a]!) / (length[b]! - length[a]!);
      const w = left && right ? 1 : left ? 1 - t : t;
      const p = points[i % n]!;
      out[i % n] = [p[0] + action.dx * w, p[1] + action.dy * w];
    }
  }
  return out;
}

export function changePoints(e: DesignEntity, action: PointAction): DesignEntity {
  const paths = pointPaths(e);
  function apply<T extends { id: string }>(items: T[], ring: number, set: (item: T, at: XY) => T) {
    if (action.kind === 'delete') return items.filter(p => !action.ids.includes(p.id));
    if (action.kind === 'add') {
      if (ring !== action.ring) return items;
      const copy = items.slice();
      copy.splice(action.after + 1, 0, set({ ...items[action.after]!, id: action.id }, action.at));
      return copy;
    }
    const pts = moved(paths[ring]!, action);
    return items.map((p, i) => set(p, pts[i]!));
  }
  if (e.kind === 'stroke') return { ...e, path: { ...e.path, points: apply(e.path.points, 0, (p, at) => ({ ...p, at })) } };
  const contours = [e.outer, ...e.holes].map((c, i) => ({
    ...c, segments: apply(c.segments, i, (s, start) => ({ ...s, start })),
  }));
  return { ...e, outer: contours[0]!, holes: contours.slice(1) };
}

export function checkPoints(e: DesignEntity) {
  const paths = pointPaths(e);
  const invalid = new Error('The outline would cross or fold over itself. Try a smaller change.');
  for (const { points, closed } of paths) {
    const n = points.length;
    if (n < (closed ? 3 : 2)) throw new Error(closed ? 'Keep at least three points around a shape.' : 'Keep at least two points on a line.');
    for (let i = 0; i < n; i++) {
      const a = points[(i + n - 1) % n]!, b = points[i]!, c = points[(i + 1) % n]!;
      if (!closed && i === n - 1) continue;
      const x = c[0] - b[0], y = c[1] - b[1];
      if (!(Math.hypot(x, y) > 1e-6)) throw invalid;
      if (!closed && !i) continue;
      const u = a[0] - b[0], v = a[1] - b[1];
      if (Math.abs(x * v - y * u) < 1e-12 && x * u + y * v > 0) throw invalid;
    }
  }
  const outer = paths[0]!.points;
  if (e.kind === 'stroke') {
    if (!simpleStroke(outer, e.path.closed)) throw invalid;
    return;
  }
  const holes = paths.slice(1).map(p => p.points);
  const report = validateRegions([{ outer, holes }]);
  if (!report.valid || report.touchings) throw invalid;
  if (nestedHoles(holes)) throw new Error('Keep each hole separate from the others.');
}

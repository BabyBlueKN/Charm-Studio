/**
 * What a point of a sketch snaps to: the other points and the origin, straight above or level with
 * them too, and the middles of lines, as a scene for `snapping.ts`.
 */
import type { SketchData } from '@charm-studio/sketch';
import { NO_GUIDES, snapMove, sortPoints, type SnapGuides, type SnapOptions, type SnapScene, type XY } from './snapping';

/** The points the constraints carry along with `id`: joined to it, or at the other end of a level or upright line. */
function carriedWith(s: SketchData, id: string): Set<string> {
  const joined = new Set([id]);
  for (let n = 0; n < joined.size; ) {
    n = joined.size;
    for (const c of s.constraints) if (c.kind === 'coincident' && (joined.has(c.a) || joined.has(c.b))) joined.add(c.a).add(c.b);
  }
  const out = new Set(joined);
  for (const c of s.constraints) {
    if (c.kind !== 'horizontal' && c.kind !== 'vertical') continue;
    const l = s.entities.find((e) => e.id === c.line);
    if (l?.kind === 'line' && (joined.has(l.a) || joined.has(l.b))) out.add(l.a).add(l.b);
  }
  return out;
}

/** The scene for a sketch, kept while the sketch is the same. `moving` is the point being dragged. */
const scenes = new WeakMap<SketchData, Map<string, SnapScene>>();
export function sketchScene(s: SketchData, moving: string | null = null): SnapScene {
  const known = scenes.get(s) ?? new Map<string, SnapScene>();
  scenes.set(s, known);
  let scene = known.get(moving ?? '');
  if (!scene) {
    const gone = moving ? carriedWith(s, moving) : new Set<string>(), at = new Map(s.points.filter((p) => !gone.has(p.id)).map((p): [string, XY] => [p.id, [p.x, p.y]]));
    const points: XY[] = [[0, 0], ...at.values()];
    const middles = s.entities.flatMap((e): XY[] => {
      const a = e.kind === 'line' && at.get(e.a), b = e.kind === 'line' && at.get(e.b);
      return a && b ? [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]] : [];
    });
    scene = { boxes: points.map((p) => ({ min: p, max: p })), frame: null, points: sortPoints([...points, ...middles]), outline: [] };
    known.set(moving ?? '', scene);
  }
  return scene;
}

/**
 * Where a point goes that the pointer holds at `raw`. A new point (`moving` is null) always joins an
 * existing one in reach, whatever the choices: that is how lines are connected and shapes closed.
 */
export function snapSketchPoint(s: SketchData, moving: string | null, raw: XY, o: SnapOptions): { at: XY; guides: SnapGuides } {
  if (o.off) return { at: raw, guides: NO_GUIDES };
  if (!moving) {
    let joint: XY | null = null, far = o.toleranceMm;
    for (const p of s.points) {
      const d = Math.hypot(p.x - raw[0], p.y - raw[1]);
      if (d <= far) [joint, far] = [[p.x, p.y], d];
    }
    if (joint) return { at: joint, guides: { ...NO_GUIDES, point: joint, held: joint } };
  }
  const { dx, dy, ...guides } = snapMove({ min: raw, max: raw }, [], 0, 0, sketchScene(s, moving), { ...o, kinds: { ...o.kinds, spacing: false, inset: false } });
  // Landing exactly, not nearly: a line is level when both its ends are at the same height.
  const at: XY = [guides.point?.[0] ?? guides.guideX ?? raw[0] + dx, guides.point?.[1] ?? guides.guideY ?? raw[1] + dy];
  // Two lines that cross on a point say it with the ring of that point.
  if (!guides.point && guides.guideX !== null && guides.guideY !== null && sketchScene(s, moving).points.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 1e-9)) guides.point = at;
  return { at, guides };
}

/**
 * Placing a shape on a face (W-17): pure maths, no viewport, document or React.
 *
 * A face is worked in its own frame (`FaceInfo`): millimetres from its middle, along its own axes.
 * The carried shape is a box standing on that frame. It snaps to the face's grid, its middle,
 * edges and corners, and flush with the object underneath, through the same engine as the 2D view
 * (`snapping.ts`), never further than a few screen pixels. On a curved face there is only the
 * grid, measured from the middle of the face.
 */
import { eulerDegFromMat4, mat4, vec3, type Aabb, type Vec3 } from '@charm-studio/core';
import { faceAxes, transformToMatrix, type FaceInfo, type Transform } from '@charm-studio/document';
import { featurePoints, gridValue, snapMove, sortPoints, type Box, type SnapGuides, type XY } from './snapping';

/** A shape ready to stand on a face: its turn relative to the face, and its exact box after that turn. */
export interface Body {
  /** Rotation from the shape's own axes to the face's (column-major, rotation only). */
  turn: readonly number[];
  mirror: readonly [boolean, boolean, boolean];
  /** Exact bounds of the mirrored and turned shape, its own origin at (0, 0, 0). */
  box: Aabb;
}

const NO_TURN = mat4.identity();
export const standing = (box: Aabb): Body => ({ turn: NO_TURN, mirror: [false, false, false], box });

/**
 * How an object stands now. On the plate, or upright, it keeps the way it is turned. On a side or
 * a slope its own underside is what it stands on, and it keeps its turn about that.
 */
export function bodyOf(t: Transform, world: Aabb, own: Aabb): Body {
  const turned = transformToMatrix({ position: [0, 0, 0], rotation: t.rotation, mirror: [false, false, false] });
  const up: Vec3 = [turned[8]!, turned[9]!, turned[10]!];
  if (Math.abs(world.min[2]) < 0.01 || up[2] > 1 - 1e-9) {
    return { turn: turned, mirror: t.mirror, box: { min: vec3.sub(world.min, t.position), max: vec3.sub(world.max, t.position) } };
  }
  const { x, y, n } = faceAxes(up);
  const turn = mat4.multiply(mat4.invertRigid([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, n[0], n[1], n[2], 0, 0, 0, 0, 1]), turned);
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const corner = [0, 1, 2].map((a) => (i & (1 << a) ? own.max[a]! : own.min[a]!) * (t.mirror[a] ? -1 : 1)) as Vec3;
    const q = mat4.transformPoint(turn, corner);
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a]!, q[a]!);
      max[a] = Math.max(max[a]!, q[a]!);
    }
  }
  return { turn, mirror: t.mirror, box: { min, max } };
}

/** A face with what there is to snap to on it. */
export interface SnapFace extends FaceInfo {
  /** Boundary loops in the face's frame. */
  loops: XY[][];
  /** Corners and middles of straight edges, sorted for the snapping engine. */
  points: XY[];
  /** The object's own extent seen from the face, where it lines up with the face's axes. */
  object: Box | null;
}

export const toFace = (f: FaceInfo, p: Vec3): XY => {
  const d = vec3.sub(p, f.origin);
  return [vec3.dot(d, f.axes.x), vec3.dot(d, f.axes.y)];
};
export const fromFace = (f: FaceInfo, [u, v]: XY, lift = 0): Vec3 =>
  vec3.add(f.origin, vec3.add(vec3.scale(f.axes.x, u), vec3.add(vec3.scale(f.axes.y, v), vec3.scale(f.axes.n, lift))));

/** Every edge of the loops; the long ones name the face's direction. */
const straightEdges = (loops: readonly (readonly Vec3[])[]): [Vec3, Vec3][] => loops.flatMap((l) => l.map((a, i): [Vec3, Vec3] => [a, l[(i + 1) % l.length]!]));

/** Describe a face from its boundary in the display mesh (until the kernel gives the exact one). */
export function faceFromLoops(o: { planar: boolean; normal: Vec3; middle: Vec3; loops: readonly (readonly Vec3[])[] }): FaceInfo {
  if (!o.planar || !o.loops.length) return { planar: false, origin: o.middle, axes: faceAxes(o.normal), half: [0, 0] };
  const axes = faceAxes(o.normal, straightEdges(o.loops));
  const at = o.loops[0]![0]!;
  const lo: XY = [Infinity, Infinity], hi: XY = [-Infinity, -Infinity];
  for (const l of o.loops)
    for (const p of l) {
      const d = vec3.sub(p, at), q: XY = [vec3.dot(d, axes.x), vec3.dot(d, axes.y)];
      for (const a of [0, 1] as const) {
        lo[a] = Math.min(lo[a], q[a]);
        hi[a] = Math.max(hi[a], q[a]);
      }
    }
  return {
    planar: true, axes,
    origin: vec3.add(at, vec3.add(vec3.scale(axes.x, (lo[0] + hi[0]) / 2), vec3.scale(axes.y, (lo[1] + hi[1]) / 2))),
    half: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2],
  };
}

/** Add to a face what there is to snap to: its corners, and the object it belongs to. */
export function snapFace(f: FaceInfo, loops: readonly (readonly Vec3[])[], object: { box: Aabb; matrix: readonly number[] } | null, cornerDeg: number): SnapFace {
  if (!f.planar) return { ...f, loops: [], points: [], object: null };
  const flat = loops.map((l) => l.map((p) => toFace(f, p)));
  return { ...f, loops: flat, points: sortPoints(flat.flatMap((l) => featurePoints(l, true, cornerDeg))), object: object && seenFrom(f, object) };
}

/** The object's box in the face's frame, when its axes run along the face's (else its box is not its outline). */
function seenFrom(f: FaceInfo, { box, matrix }: { box: Aabb; matrix: readonly number[] }): Box | null {
  const along = (d: Vec3) => [0, 1, 2].some((c) => Math.abs(Math.abs(vec3.dot(d, [matrix[c * 4]!, matrix[c * 4 + 1]!, matrix[c * 4 + 2]!])) - 1) < 1e-9);
  if (!along(f.axes.x) || !along(f.axes.y)) return null;
  const out: Box = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] };
  for (let i = 0; i < 8; i++) {
    const q = toFace(f, mat4.transformPoint(matrix, [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]));
    for (const a of [0, 1] as const) {
      out.min[a] = Math.min(out.min[a], q[a]);
      out.max[a] = Math.max(out.max[a], q[a]);
    }
  }
  return out;
}

export interface FaceSnapOptions {
  /** Grid step, mm; null when the grid is off. */
  gridMm: number | null;
  /** How far a snap may pull, mm. */
  toleranceMm: number;
  /** No snapping at all (Alt held). */
  off?: boolean;
}
export interface FaceSnap extends SnapGuides {
  /** Where the middle of the shape's base goes, in the face's frame. */
  at: XY;
}

const halfOf = (b: Body): XY => [(b.box.max[0] - b.box.min[0]) / 2, (b.box.max[1] - b.box.min[1]) / 2];
const boxAt = ([w, h]: XY, [x, y]: XY): Box => ({ min: [x - w, y - h], max: [x + w, y + h] });

/** Snap a shape whose middle the pointer holds at `raw` on the face. */
export function snapOnFace(f: SnapFace, body: Body, raw: XY, o: FaceSnapOptions): FaceSnap {
  const none = { guideX: null, guideY: null, point: null, gaps: [], inset: false };
  if (o.off) return { at: raw, ...none };
  if (!f.planar) {
    const g = (v: number) => {
      const to = o.gridMm ? gridValue(v, o.gridMm) : v;
      return Math.abs(to - v) <= o.toleranceMm ? to : v;
    };
    return { at: [g(raw[0]), g(raw[1])], ...none };
  }
  const frame: Box = { min: [-f.half[0], -f.half[1]], max: [...f.half] };
  const { dx, dy, ...guides } = snapMove(boxAt(halfOf(body), [0, 0]), [], raw[0], raw[1], { boxes: f.object ? [f.object] : [], frame, points: f.points, outline: [] }, {
    kinds: { edges: true, points: true, spacing: false, inset: false }, gridMm: o.gridMm, insetMm: 0, toleranceMm: o.toleranceMm,
  });
  return { at: [dx, dy], ...guides };
}

/** The exact transform of a shape standing at `at` on a face, `offsetMm` off it. */
export function standOn(f: Pick<FaceInfo, 'origin' | 'axes'>, body: Body, at: XY, offsetMm = 0): Transform {
  const { x, y, n } = f.axes, { min, max } = body.box;
  const frame = [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, n[0], n[1], n[2], 0, 0, 0, 0, 1];
  // The middle of the box's underside goes on the point.
  const foot: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]];
  const position = vec3.sub(fromFace(f as FaceInfo, at, offsetMm), mat4.transformDirection(frame, foot));
  return { position, rotation: eulerDegFromMat4(mat4.multiply(frame, body.turn)), mirror: [...body.mirror] as [boolean, boolean, boolean] };
}

/** Grid lines a face shows at most, in each direction. */
const MAX_LINES = 120;

/** A grid step whose lines are far enough apart to read: the snap step, or a round multiple of it. */
export function shownStep(gridMm: number, mmPerPx: number, minPx = 9): number {
  for (let k = 1; ; k *= 10) for (const m of [1, 2, 5]) if (gridMm * k * m >= mmPerPx * minPx || k > 1e6) return gridMm * k * m;
}

/** Grid lines across a flat region, cut to its boundary (holes left clear), as pairs of points. */
export function gridLines(loops: readonly (readonly XY[])[], step: number): [XY, XY][] {
  const out: [XY, XY][] = [];
  for (const a of [0, 1] as const) {
    const b = (1 - a) as 0 | 1;
    let lo = Infinity, hi = -Infinity;
    for (const l of loops) for (const p of l) {
      lo = Math.min(lo, p[a]);
      hi = Math.max(hi, p[a]);
    }
    const first = Math.ceil(lo / step + 1e-6), last = Math.floor(hi / step - 1e-6);
    if (!(last >= first) || last - first > MAX_LINES) continue;
    const cuts: number[][] = Array.from({ length: last - first + 1 }, () => []);
    for (const l of loops) for (let i = 0; i < l.length; i++) {
      const p = l[i]!, q = l[(i + 1) % l.length]!, [s, e] = p[a] < q[a] ? [p, q] : [q, p];
      // A line through a shared corner counts for one of the two edges only.
      for (let k = Math.max(first, Math.ceil(s[a] / step - 1e-9)); k <= last && k * step < e[a] - 1e-9 * step; k++) {
        cuts[k - first]!.push(s[b] + ((e[b] - s[b]) * (k * step - s[a])) / (e[a] - s[a]));
      }
    }
    cuts.forEach((c, i) => {
      c.sort((m, n) => m - n);
      const at = (i + first) * step;
      for (let j = 0; j + 1 < c.length; j += 2) if (c[j + 1]! - c[j]! > 1e-6) out.push(a === 0 ? [[at, c[j]!], [at, c[j + 1]!]] : [[c[j]!, at], [c[j + 1]!, at]]);
    });
  }
  return out;
}

/** The gaps from a placed shape to the nearer side of the face, one per direction (none when flush or over the edge). */
export function faceGaps(f: FaceInfo, body: Body, at: XY): { from: XY; to: XY; mm: number }[] {
  if (!f.planar) return [];
  const b = boxAt(halfOf(body), at), out: { from: XY; to: XY; mm: number }[] = [];
  for (const a of [0, 1] as const) {
    const low = b.min[a] + f.half[a], high = f.half[a] - b.max[a];
    const mm = Math.min(low, high);
    if (mm < 0.005) continue;
    const [p, q] = low <= high ? [-f.half[a], b.min[a]] : [b.max[a], f.half[a]];
    out.push(a === 0 ? { from: [p, at[1]], to: [q, at[1]], mm } : { from: [at[0], p], to: [at[0], q], mm });
  }
  return out;
}

/** Guide lines for a snap: across the face and the shape, so it is clear what lines up. */
export function guideLines(f: FaceInfo, body: Body, s: FaceSnap): [XY, XY][] {
  const b = boxAt(halfOf(body), s.at), out: [XY, XY][] = [];
  const span = (a: 0 | 1): XY => [Math.min(b.min[a], -f.half[a]) - 2, Math.max(b.max[a], f.half[a]) + 2];
  if (s.guideX !== null) { const [lo, hi] = span(1); out.push([[s.guideX, lo], [s.guideX, hi]]); }
  if (s.guideY !== null) { const [lo, hi] = span(0); out.push([[lo, s.guideY], [hi, s.guideY]]); }
  if (s.point) { const [x, y] = s.point; out.push([[x - 1, y - 1], [x + 1, y + 1]], [[x - 1, y + 1], [x + 1, y - 1]]); }
  return out;
}

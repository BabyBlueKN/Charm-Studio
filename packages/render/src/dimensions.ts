/**
 * Dimension lines for a world-space box (Z up): width along the front edge, depth along the right
 * edge and height at the front-right corner, each offset outward with extension lines back to
 * the box. Pure maths, so it is tested without WebGL.
 */

type V3 = [number, number, number];

export interface DimensionLabel {
  axis: 0 | 1 | 2;
  /** Size along the axis in mm (exact, as given). */
  value: number;
  /** Where the label is drawn: the middle of its dimension line. */
  at: V3;
}

export interface DimensionLines {
  /** Line segments, 6 floats each (start, end). */
  segments: Float32Array;
  labels: DimensionLabel[];
}

/** Below this size (mm) an axis has no extent worth dimensioning. */
const MIN_SIZE = 1e-6;

/** Offset of the dimension lines from the box: grows with the part, within readable limits. */
export function dimensionGap(min: V3, max: V3): number {
  const diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  return Math.min(25, Math.max(3, diag * 0.1));
}

/** `far`: the width goes along the back edge, the depth along the left one. */
export function dimensionLines(box: { min: V3; max: V3 }, gap = dimensionGap(box.min, box.max), far: readonly [boolean, boolean] = [false, false]): DimensionLines {
  const { min, max } = box;
  const over = gap * 0.2; // extension lines run a little past the dimension line
  const seg: number[] = [];
  const labels: DimensionLabel[] = [];
  const line = (a: V3, b: V3) => seg.push(...a, ...b);
  const size: V3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const z0 = min[2];

  if (size[0] > MIN_SIZE) {
    const edge = far[0] ? max[1] : min[1], out = far[0] ? 1 : -1, y = edge + out * gap;
    line([min[0], y, z0], [max[0], y, z0]);
    line([min[0], edge, z0], [min[0], y + out * over, z0]);
    line([max[0], edge, z0], [max[0], y + out * over, z0]);
    labels.push({ axis: 0, value: size[0], at: [(min[0] + max[0]) / 2, y, z0] });
  }
  if (size[1] > MIN_SIZE) {
    const edge = far[1] ? min[0] : max[0], out = far[1] ? -1 : 1, x = edge + out * gap;
    line([x, min[1], z0], [x, max[1], z0]);
    line([edge, min[1], z0], [x + out * over, min[1], z0]);
    line([edge, max[1], z0], [x + out * over, max[1], z0]);
    labels.push({ axis: 1, value: size[1], at: [x, (min[1] + max[1]) / 2, z0] });
  }
  if (size[2] > MIN_SIZE) {
    const x = max[0] + gap;
    line([x, min[1], min[2]], [x, min[1], max[2]]);
    // The bottom extension is shared with the depth line; add it when depth was skipped.
    if (size[1] <= MIN_SIZE) line([max[0], min[1], min[2]], [x + over, min[1], min[2]]);
    line([max[0], min[1], max[2]], [x + over, min[1], max[2]]);
    labels.push({ axis: 2, value: size[2], at: [x, min[1], (min[2] + max[2]) / 2] });
  }
  return { segments: new Float32Array(seg), labels };
}

export interface ScreenBox { left: number; right: number; top: number; bottom: number }

/** Places along a line, the middle first and then in turn towards its ends and a little past them. */
const PLACES = [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95, -0.15, 1.15];

/**
 * Where the label of a dimension line from `a` to `b` (px) goes: its middle, or the nearest place along it that is in view and clear of
 * `taken`, off the shape it measures (the first of `shapes`) and if possible off its neighbours (the rest). A line too short on screen
 * for that gets its label beside it. Its middle when nothing is free; null when that is out of view.
 */
export function slideLabel(a: readonly [number, number], b: readonly [number, number], size: readonly [number, number], view: readonly [number, number], taken: readonly ScreenBox[], shapes: readonly ScreenBox[] = []): [number, number] | null {
  const [w, h] = [size[0] / 2 + 2, size[1] / 2 + 2];
  const inView = ([x, y]: [number, number]) => x >= w && x <= view[0] - w && y >= h && y <= view[1] - h;
  const clear = (p: [number, number], t: ScreenBox) => p[0] + w <= t.left || p[0] - w >= t.right || p[1] + h <= t.top || p[1] - h >= t.bottom;
  const free = (p: [number, number]) => inView(p) && taken.every((t) => clear(p, t));
  const on = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const places = PLACES.map(on);
  const mid = places[0]!;
  const beside = [0.6, 1.2, 2].flatMap((k): [number, number][] => [[0, k * size[1]], [k * size[0], 0], [-k * size[0], 0], [0, -k * size[1]], [k * size[0], 1.2 * size[1]], [-k * size[0], 1.2 * size[1]]])
    .map(([x, y]): [number, number] => [mid[0] + x, mid[1] + y]);
  const all = [...places, ...beside].filter(free);
  return all.find((p) => shapes.every((s) => clear(p, s))) ?? all.find((p) => shapes.slice(0, 1).every((s) => clear(p, s))) ?? all[0] ?? (inView(mid) ? mid : null);
}

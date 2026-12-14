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

export function dimensionLines(box: { min: V3; max: V3 }, gap = dimensionGap(box.min, box.max)): DimensionLines {
  const { min, max } = box;
  const over = gap * 0.2; // extension lines run a little past the dimension line
  const seg: number[] = [];
  const labels: DimensionLabel[] = [];
  const line = (a: V3, b: V3) => seg.push(...a, ...b);
  const size: V3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const z0 = min[2];

  if (size[0] > MIN_SIZE) {
    const y = min[1] - gap;
    line([min[0], y, z0], [max[0], y, z0]);
    line([min[0], min[1], z0], [min[0], y - over, z0]);
    line([max[0], min[1], z0], [max[0], y - over, z0]);
    labels.push({ axis: 0, value: size[0], at: [(min[0] + max[0]) / 2, y, z0] });
  }
  if (size[1] > MIN_SIZE) {
    const x = max[0] + gap;
    line([x, min[1], z0], [x, max[1], z0]);
    line([max[0], min[1], z0], [x + over, min[1], z0]);
    line([max[0], max[1], z0], [x + over, max[1], z0]);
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

/**
 * Lining up and even spacing, as plain arithmetic on boxes: how far each one moves along an axis.
 * Shared by objects in the scene (commands.align, commands.distribute) and the artwork pieces of a
 * stamp, so both mean the same thing.
 */
export type AlignMode = 'min' | 'center' | 'max';
/** Corners of a box, with as many coordinates as the caller works in. */
export interface Extent { min: readonly number[]; max: readonly number[] }

/** Moves that bring every box to the same side (or middle) of `reference`: of all boxes together when it is left out. */
export function alignOffsets(boxes: readonly Extent[], axis: number, mode: AlignMode, reference: readonly Extent[] = boxes): number[] {
  const lo = Math.min(...reference.map((b) => b.min[axis]!)), hi = Math.max(...reference.map((b) => b.max[axis]!));
  const at = (min: number, max: number) => (mode === 'min' ? min : mode === 'max' ? max : (min + max) / 2);
  return boxes.map((b) => at(lo, hi) - at(b.min[axis]!, b.max[axis]!));
}

/**
 * Moves that make the gaps between the boxes equal. They keep their order along the axis, and the
 * two at the ends stay where they are. Boxes larger than the room between the ends overlap evenly.
 */
export function distributeOffsets(boxes: readonly Extent[], axis: number): number[] {
  const out = boxes.map(() => 0);
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a]!.min[axis]! - boxes[b]!.min[axis]!);
  if (order.length < 3) return out;
  const size = (i: number) => boxes[i]!.max[axis]! - boxes[i]!.min[axis]!;
  const start = boxes[order[0]!]!.min[axis]!, end = boxes[order.at(-1)!]!.max[axis]!;
  const gap = (end - start - order.reduce((s, i) => s + size(i), 0)) / (order.length - 1);
  let cursor = start;
  for (const i of order) {
    out[i] = cursor - boxes[i]!.min[axis]!;
    cursor += size(i) + gap;
  }
  // The ends are fixed points of the sum above; do not leave rounding noise on them.
  out[order[0]!] = out[order.at(-1)!] = 0;
  return out;
}

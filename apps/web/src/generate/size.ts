/** From the size that was asked for to how tall the whole model has to be. */
import type { Ask, Measure } from './types';

type Size = Pick<Ask, 'measure' | 'sizeMm' | 'upTo'>;
/** How tall the whole has to be so that the place that was named is at the height that was asked for. Null for a width or a depth: that depends on the shape. */
export const wholeHeight = ({ measure, sizeMm, upTo }: Size): number | null => (measure === 'height' ? sizeMm / upTo : null);
/** Where each size lies in a file: width from side to side, depth from front to back. */
const axis = (m: Measure, up: 'y' | 'z'): number => (m === 'width' ? 0 : (m === 'height') === (up === 'y') ? 1 : 2);
/** The same for a file whose size is known, never taller than `mostMm`. Null for one that has no size there. */
export function tallFor(ask: Size, file: { size: readonly number[]; up: 'y' | 'z' }, mostMm: number): { tallMm: number; capped: boolean } | null {
  const high = file.size[axis('height', file.up)]!, by = file.size[axis(ask.measure, file.up)]!;
  if (!(high > 0) || !(by > 0)) return null;
  const tall = wholeHeight(ask) ?? (ask.sizeMm * high) / by;
  return { tallMm: Math.min(mostMm, tall), capped: tall > mostMm };
}

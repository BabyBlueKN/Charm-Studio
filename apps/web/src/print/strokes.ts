/** What the pointer does while support is painted, one after another in the worker. Each keeps the brush it was made with, though it may have to wait for the ones before it. */
import { paintAreaInWorker, paintStrokeInWorker } from '../export/client';
import type { PaintedShape, SupportBrush } from '../export/supportPaint';

type Vec3 = [number, number, number];
export interface Brush { how: SupportBrush; wide: number }
export function strokesOf(brush: () => Brush, next: (does: () => Promise<PaintedShape | null>) => void): { area(eye: Vec3, way: Vec3): void; stroke(eye: Vec3, ways: Vec3[]): void } {
  return {
    area: (eye, way) => { const { how } = brush(); next(() => paintAreaInWorker(eye, way, how)); },
    stroke: (eye, ways) => { const { how, wide } = brush(); next(() => paintStrokeInWorker(eye, ways, wide / 2, how)); },
  };
}

// Browser-only entry (uses Web Workers). Import from '@charm-studio/kernel/browser'.
export { KernelClient, type KernelSnapshot, type KernelStatus } from './client';
export { openStep } from './stepReader';
export type { StepFile } from './occt/step';
export * from './types';
export type { ExactWalls } from './occt/holeWalls';
export type { CookiePreviewRegions } from './occt/stampNodes';
export type { DrawnInside, OutlineNote } from './occt/sizing';
export { solveSize, type FinishedSize } from './sizing';

export function createStampPreviewWorker() {
  return new Worker(new URL('./stampPreview.worker.ts', import.meta.url), { type: 'module' });
}

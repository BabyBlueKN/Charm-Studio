// Browser-only entry (uses Web Workers). Import from '@charm-studio/kernel/browser'.
export { KernelClient, type KernelSnapshot, type KernelStatus } from './client';
export * from './types';
export type { CookiePreviewRegions } from './occt/stampNodes';
export { solveSize, type FinishedSize } from './sizing';

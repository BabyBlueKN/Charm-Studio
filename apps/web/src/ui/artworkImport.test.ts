/** Solving a picture's size: a last correction of a hair scales the trace in place of making it anew (W-64). */
import { describe, expect, it, vi } from 'vitest';
import { bounds, rect, type Region } from '@charm-studio/contours';

vi.mock('../state/app', () => ({
  // The finished stamp is 5.6 mm longer than its footprint, and a hair more where the footprint is small.
  kernel: { measureSet: async ({ silhouette }: { silhouette: Region[] }) => { const h = 2 * bounds(silhouette)!.max[1], size = h + 5.6 + (h < 60 ? 0.02 : 0); return { stamp: size, bore: size }; } },
}));
vi.mock('../contours/client', () => ({ ContourClient: class {} }));

import { processArtwork, type ArtworkSettings } from './artworkImport';

describe('processArtwork', () => {
  it('traces twice, scales for the last hundredths, and the set has the size asked for', async () => {
    const asked: number[] = [];
    const client = { process: async (o: { size: { longestMm: number } }, w: { traceOnly: boolean }) => {
      const mm = o.size.longestMm, r = [rect(-mm / 4, -mm / 2, mm / 4, mm / 2)];
      if (!w.traceOnly) asked.push(mm);
      return { artwork: { detail: r, silhouette: r, widthMm: mm / 2, heightMm: mm, scale: [mm / 1000, mm / 1000] }, detail: r, added: [], thin: [], narrowGaps: [], minWidthMm: 0.5, minGapMm: 0.6, alternatives: [], issues: [], timings: {} };
    } };
    const settings = { create: 'deboss', use: 'detail', basis: 'stamp', keepAspect: true, autoThicken: true, removeThin: false, extraOutlineMm: 0, longestMm: 65, minFeatureWidthMm: 0.5, minGapMm: 0.6, withHole: true, withLock: true } as unknown as ArtworkSettings;
    const done = (await processArtwork({ client: client as never, settings, live: () => true }))!;
    expect(asked).toHaveLength(2);
    expect(done.size!.stamp).toBeCloseTo(65, 3);
    expect(done.result.artwork.heightMm).toBeCloseTo(65 - 5.62, 3);
    expect(2 * bounds(done.result.detail)!.max[1]).toBeCloseTo(65 - 5.62, 3);
  });
});

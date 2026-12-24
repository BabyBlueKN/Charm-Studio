/** Solving a picture's size: a last correction of a hair scales the trace in place of making it anew (W-64). */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { bounds, defaultContourOptions, rect, settleFootprint, thicken, traceRaster, type Region } from '@charm-studio/contours';
import { stampSettingsForMount } from '@charm-studio/document';
import { decodePng } from '../../../../packages/contours/test/png';
import { stampSpan } from '../../../../packages/kernel/src/occt/sizing';

vi.mock('../state/app', () => ({
  // The finished stamp is 5.6 mm longer than its footprint, and a hair more where the footprint is small.
  kernel: { measureSet: async ({ silhouette }: { silhouette: Region[] }) => { const h = 2 * bounds(silhouette)!.max[1], size = h + 5.6 + (h < 60 ? 0.02 : 0); return { stamp: size, bore: size }; } },
}));
vi.mock('../contours/client', () => ({ ContourClient: class {} }));

import { processArtwork, SAME_TRACE, type ArtworkSettings } from './artworkImport';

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

  it('gets a hint good enough for the second size to be made beside the first (jumpsuit)', () => {
    const { minFeatureWidthMm, minGapMm, thickenStepMm: stepMm } = contourDefaults, longestMm = 65;
    const image = decodePng(readFileSync(new URL('../../../../fixtures/artwork/jumpsuit-decoded.png', import.meta.url)));
    const art = traceRaster(image, { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
    const settings = stampSettingsForMount('deboss', 'lock'), hints: number[] = [];
    const grown = thicken(art.detail, { minFeatureWidthMm, minGapMm, stepMm, longestMm, fair: art.fair, onGrown: (detail) => hints.push(stampSpan({ detail, silhouette: art.silhouette }, settings)) });
    const span = stampSpan({ detail: grown.regions, silhouette: settleFootprint(art, grown.regions) }, settings);
    // The size tried early against the one the solver asks for: farther off, the early work is thrown away (it was 0.35 %).
    const next = (s: number) => longestMm - (s - longestMm);
    expect(hints).toHaveLength(1);
    expect(Math.abs(next(span) / next(hints[0]!) - 1)).toBeLessThan(SAME_TRACE / 4);
  }, 90_000);
});

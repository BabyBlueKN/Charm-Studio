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
  kernel: { stampSpan: async ({ silhouette }: { silhouette: Region[] }) => 2 * bounds(silhouette)!.max[1] + 5.62, measureSet: async ({ silhouette }: { silhouette: Region[] }) => { const h = 2 * bounds(silhouette)!.max[1], size = h + 5.6 + (h < 60 ? 0.02 : 0); return { stamp: size, bore: size }; } },
}));
const spare = vi.hoisted(() => ({ asked: [] as number[], process: (_mm: number): Promise<unknown> => Promise.resolve(null) }));
vi.mock('../contours/client', () => ({ ContourClient: class { process(o: { size: { longestMm: number } }) { spare.asked.push(o.size.longestMm); return spare.process(o.size.longestMm); } dispose() {} } }));

import { processArtwork, SAME_TRACE, type ArtworkSettings } from './artworkImport';

const settings = { create: 'deboss', use: 'detail', basis: 'stamp', keepAspect: true, autoThicken: true, removeThin: false, extraOutlineMm: 0, longestMm: 65, minFeatureWidthMm: 0.5, minGapMm: 0.6, withHole: true, withLock: true } as unknown as ArtworkSettings;
const plain = (mm: number) => {
  const r = [rect(-mm / 4, -mm / 2, mm / 4, mm / 2)];
  return { artwork: { detail: r, silhouette: r, widthMm: mm / 2, heightMm: mm, scale: [mm / 1000, mm / 1000] }, detail: r, added: [], thin: [], narrowGaps: [], minWidthMm: 0.5, minGapMm: 0.6, alternatives: [], issues: [], timings: {} };
};

describe('processArtwork', () => {
  it.each([['right at once', [65], 1], ['corrected once the lines have grown', [66, 65], 2]] as const)('makes the second size beside the first: %s', async (_, hints, times) => {
    const asked: number[] = [], order: string[] = [];
    spare.asked.length = 0;
    spare.process = async (mm) => { order.push('second begun'); return plain(mm); };
    const client = { copyTraceTo: async () => true, process: async (o: { size: { longestMm: number } }, w: { traceOnly: boolean }, port?: MessagePort) => {
      if (w.traceOnly) return plain(o.size.longestMm);
      asked.push(o.size.longestMm);
      for (const mm of hints) { port!.postMessage(plain(mm).artwork); await vi.waitFor(() => expect(spare.asked).toHaveLength(hints.indexOf(mm as never) + 1)); }
      order.push('first done');
      return plain(o.size.longestMm);
    } };
    const done = (await processArtwork({ client: client as never, signal: new AbortController().signal, settings, live: () => true }))!;
    expect(done.size!.stamp).toBeCloseTo(65, 3);
    // The first worker makes the first size only; the second one began before that was done.
    expect(asked).toEqual([65]);
    expect(spare.asked).toHaveLength(times);
    expect(order.slice(0, times)).toEqual(Array(times).fill('second begun'));
  });

  it('traces twice, scales for the last hundredths, and the set has the size asked for', async () => {
    const asked: number[] = [];
    const client = { process: async (o: { size: { longestMm: number } }, w: { traceOnly: boolean }) => {
      if (!w.traceOnly) asked.push(o.size.longestMm);
      return plain(o.size.longestMm);
    } };
    const done = (await processArtwork({ client: client as never, settings, live: () => true }))!;
    expect(asked).toHaveLength(2);
    expect(done.size!.stamp).toBeCloseTo(65, 3);
    expect(done.result.artwork.heightMm).toBeCloseTo(65 - 5.62, 3);
    expect(2 * bounds(done.result.detail)!.max[1]).toBeCloseTo(65 - 5.62, 3);
  });

  it('gives the outline first, then the lines, then the rest; nothing once it is no longer wanted', async () => {
    const said: string[] = [];
    let live = true;
    const client = { process: async (o: { size: { longestMm: number } }, w: { traceOnly: boolean }, _hint?: MessagePort, _onStep?: unknown, onOutline?: (r: Region[]) => void) => {
      expect(!!onOutline).toBe(w.traceOnly);
      onOutline?.(plain(o.size.longestMm).detail);
      return plain(o.size.longestMm);
    } };
    const run = () => processArtwork({ client: client as never, settings, live: () => live, onOutline: () => said.push('outline'), onQuick: () => said.push('quick'), onStep: (s) => said.push(s) });
    await run();
    expect(said.slice(0, 4)).toEqual(['trace', 'outline', 'lines', 'quick']);
    said.length = 0;
    live = false;
    expect(await run()).toBeNull();
    expect(said).not.toContain('outline');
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

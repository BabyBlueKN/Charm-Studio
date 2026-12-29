/** Two cookies in one picture: they share one set, and both parts say so. */
import { expect, it } from 'vitest';
import { rect } from '@charm-studio/contours';
import { commands, createProject, DocumentStore, type CookieSetOptions, type CutterNode, type StampNode } from '@charm-studio/document';
import { buildCutterNode, buildStampNode } from '../src/occt/stampNodes';

function codes(gapMm: number, widthMm: number, more: Partial<CookieSetOptions> = {}): string[][] {
  const art = [rect(-30, -15, 0, 15), rect(gapMm, -15, gapMm + widthMm, 15)], store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Bears', artwork: { detail: art, silhouette: art, source: null }, hole: false, ...more });
  const { nodes } = store.project;
  return [buildStampNode(nodes[ids.stampId] as StampNode, true), buildCutterNode(nodes[ids.cutterId!] as CutterNode, nodes)]
    .map((b) => b.issues.map((i) => i.code).filter((c) => /separate-cookies|backing-bridged/.test(c)));
}

it('says it once on the stamp and once on the cutter, near or far apart', () => {
  for (const gap of [0.5, 2, 3.5, 5, 12]) expect(codes(gap, 30), `${gap} mm`).toEqual([['separate-cookies'], ['separate-cookies']]);
});

it('says nothing of it for a small shape beside the cookie, or a stamp of a fixed shape', () => {
  expect(codes(3, 8)).toEqual([[], []]);
  expect(codes(12, 8)).toEqual([['backing-bridged'], []]);
  expect(codes(3, 30, { backing: { shape: 'circle' } })).toEqual([[], []]);
});

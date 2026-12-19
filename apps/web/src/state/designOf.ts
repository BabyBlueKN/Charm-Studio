import { stampDefaults } from '@charm-studio/defaults';
import { designFromOutlines, type CookieDesign, type StampNode } from '@charm-studio/document';

/**
 * A stamp's editable pieces: its saved design, or the pieces its picture splits into (what
 * “Split picture” would commit). Pure, so the assistant can draft on a picture stamp and split it
 * only when the edit is applied.
 */
export function designOf(n: StampNode): CookieDesign {
  if (n.artwork.design) return n.artwork.design;
  const s = n.settings;
  return designFromOutlines(n.artwork.detail, {
    heightMm: s.detailMm, draftDeg: s.draftDeg, crownMm: stampDefaults.debossing.minTopWidthMm,
    ...(n.artwork.detailHeights ? { detailHeights: n.artwork.detailHeights } : {}),
    origin: n.artwork.source?.kind === 'svg' ? 'svg' : n.artwork.text ? 'text' : 'trace',
    silhouette: n.artwork.silhouette,
  });
}

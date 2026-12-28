/**
 * Outlines for new artwork pieces from text and pictures, made by the same workers as the text
 * tool and the picture import, at the sizes in studioDefaults.
 */
import { defaultContourOptions, type Region } from '@charm-studio/contours';
import { contourDefaults, studioDefaults } from '@charm-studio/defaults';
import { defaultTextSpec } from '@charm-studio/document';
import { ContourClient } from '../contours/client';
import { fonts } from '../text/fonts';

/** The settings of text added as a piece or a raised shape. */
export const addedTextSpec = (content: string, capHeightMm: number = studioDefaults.addPieceTextCapMm) => ({ ...defaultTextSpec(content), capHeightMm });

/** Outlines for text, from the text worker (letters thickened to the minimum stroke). */
export function textRegions(content: string, capHeightMm: number = studioDefaults.addPieceTextCapMm): Promise<Region[]> {
  const spec = addedTextSpec(content, capHeightMm);
  return new Promise((resolve, reject) => {
    fonts().generate(spec.fontId, spec, (r) => {
      if (r.stage === 'final') resolve(r.regions);
    }, reject);
  });
}

/** Outlines of a picture, traced and thickened in the contour worker like an import. */
export async function pictureRegions(file: File): Promise<Region[]> {
  const client = new ContourClient();
  try {
    await client.load(file);
    const r = await client.process({ ...defaultContourOptions(), stickerBorder: 'leave-out', redraw: true, size: { mode: 'fit', longestMm: studioDefaults.addPiecePictureMm } }, {
      minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, autoThicken: true, extraOutlineMm: 0, stepMm: contourDefaults.thickenStepMm,
    });
    if (!r?.detail.length) throw new Error('Nothing was found in this picture. Try one with dark lines on a light background.');
    return r.detail;
  } finally {
    client.dispose();
  }
}

/** The lines of a picture as they are, for a drawing on a model: y up, its middle at 0, 0. Nothing is made thicker. */
export async function drawingRegions(file: File, heightMm: number): Promise<Region[]> {
  const client = new ContourClient();
  try {
    await client.load(file);
    const r = await client.process({ ...defaultContourOptions(), stickerBorder: 'leave-out', redraw: true, size: { mode: 'fit', longestMm: studioDefaults.addPiecePictureMm } }, {
      minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, autoThicken: false, extraOutlineMm: 0, stepMm: contourDefaults.thickenStepMm,
    });
    const all = r?.detail.flatMap((g) => g.outer) ?? [];
    if (!r || !all.length) throw new Error('Nothing was found in this picture. Try one with dark lines on a light background.');
    const [xs, ys] = [0, 1].map((d) => all.reduce(([lo, hi], p) => [Math.min(lo, p[d]!), Math.max(hi, p[d]!)] as [number, number], [Infinity, -Infinity] as [number, number])) as [[number, number], [number, number]];
    const k = heightMm / (ys[1] - ys[0]), put = ([x, y]: readonly [number, number]): [number, number] => [k * (x - (xs[0] + xs[1]) / 2), k * (y - (ys[0] + ys[1]) / 2)];
    return r.detail.map((g) => ({ outer: g.outer.map(put), holes: g.holes.map((h) => h.map(put)) }));
  } finally {
    client.dispose();
  }
}

/** True for files the picture tracer reads. */
export const isPictureFile = (f: File): boolean => /\.(png|jpe?g|webp|svg)$/i.test(f.name) || /^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type);

/** One long-lived contour worker for design checks and fixes (printability), started on first use. */
let designWorker: ContourClient | null = null;
export function designChecks(): ContourClient {
  return (designWorker ??= new ContourClient());
}

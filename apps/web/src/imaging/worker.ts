/// <reference lib="webworker" />
/**
 * Offline image-conversion worker: decode, orient, segment by colour and convert layers to a relief
 * draft. Keeps the decoded picture and the last segmentation between calls so the UI only sends
 * settings. Nothing here leaves the browser.
 */
import * as Comlink from 'comlink';
import type { Raster } from '@charm-studio/contours';
import { contourDefaults } from '@charm-studio/defaults';
import type { ReliefArtwork } from '@charm-studio/document';
import { prepareTrace } from '../editor/prepareTrace';
import { prepareOutlines, reinforceEntities, type PrepareOptions, type PrepareResult, type ReinforceOptions, type ReinforceResult } from '../editor/artworkTree';
import { naturalSize, orient, rectify } from './geometry';
import { convertLayers, type ConversionOptions, type ConversionResult, type LayerPlan } from './layers';
import { mergeLabels, segmentColours, type PaletteEntry, type Segmentation, type SegmentOptions } from './segment';

let source: Raster | null = null;
let oriented: Raster | null = null;
let seg: Segmentation | null = null;

export interface SegmentSummary {
  width: number;
  height: number;
  palette: PaletteEntry[];
  /** Colour preview: RGBA, each pixel painted with its palette colour (background transparent). */
  preview: Uint8ClampedArray;
  ms: number;
}

function summary(s: Segmentation, ms: number): SegmentSummary {
  const preview = new Uint8ClampedArray(s.width * s.height * 4);
  const rgb = new Map(s.palette.map((e) => [e.label, [1, 3, 5].map((i) => parseInt(e.hex.slice(i, i + 2), 16))]));
  for (let p = 0; p < s.labels.length; p++) {
    const c = rgb.get(s.labels[p]!);
    if (c) { preview[p * 4] = c[0]!; preview[p * 4 + 1] = c[1]!; preview[p * 4 + 2] = c[2]!; preview[p * 4 + 3] = 255; }
  }
  return Comlink.transfer({ width: s.width, height: s.height, palette: s.palette, preview, ms }, [preview.buffer]);
}

const api = {
  async load(type: string, bytes: ArrayBuffer): Promise<{ width: number; height: number }> {
    source = oriented = seg = null;
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(new Blob([bytes], { type: type || 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      throw new Error('This file could not be read as an image. Use a PNG or JPEG file.');
    }
    const max = contourDefaults.limits.maxPixels;
    if (bmp.width * bmp.height > max) { bmp.close(); throw new Error(`The image is ${(bmp.width * bmp.height / 1e6).toFixed(1)} megapixels; the limit is ${max / 1e6}.`); }
    const ctx = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    source = oriented = { width: img.width, height: img.height, data: img.data };
    return { width: img.width, height: img.height };
  },

  /**
   * Orient (quarter turns, then mirror), optionally correct perspective from four corners given in
   * the oriented picture's pixels (top-left, top-right, bottom-right, bottom-left), then segment.
   */
  segment(quarterTurns: number, mirror: boolean, o: SegmentOptions, corners: [number, number][] | null = null): SegmentSummary {
    if (!source) throw new Error('No picture loaded.');
    const t0 = performance.now();
    oriented = quarterTurns || mirror ? orient(source, quarterTurns, mirror) : source;
    const input = corners ? (() => { const n = naturalSize(corners); return rectify(oriented!, corners, n.width, n.height); })() : oriented;
    seg = segmentColours(input, o);
    return summary(seg, performance.now() - t0);
  },

  /** The oriented picture itself (for placing perspective corners), as RGBA. */
  picture(quarterTurns: number, mirror: boolean): { width: number; height: number; rgba: Uint8ClampedArray } {
    if (!source) throw new Error('No picture loaded.');
    const img = quarterTurns || mirror ? orient(source, quarterTurns, mirror) : source;
    const rgba = new Uint8ClampedArray(img.data);
    return Comlink.transfer({ width: img.width, height: img.height, rgba }, [rgba.buffer]);
  },

  merge(from: number[], into: number): SegmentSummary {
    if (!seg) throw new Error('Segment the picture first.');
    seg = mergeLabels(seg, from, into);
    return summary(seg, 0);
  },

  convert(plan: LayerPlan[], o: ConversionOptions): ConversionResult & { ms: number } {
    if (!seg) throw new Error('Segment the picture first.');
    const t0 = performance.now();
    return { ...convertLayers(seg, plan, o), ms: performance.now() - t0 };
  },

  prepareTrace,

  /** Clean outlines proposal (opening, closing, simplification on dense traces), off the UI thread. */
  prepareOutlines(artwork: ReliefArtwork, keys: string[], o: PrepareOptions): PrepareResult & { ms: number } {
    const t0 = performance.now();
    return { ...prepareOutlines(artwork, keys, o), ms: performance.now() - t0 };
  },

  /** Thin-only reinforcement of draft features; seconds on detailed line art, so off the UI thread. */
  reinforce(artwork: ReliefArtwork, keys: string[], o: ReinforceOptions): ReinforceResult & { ms: number } {
    const t0 = performance.now();
    return { ...reinforceEntities(artwork, keys, o), ms: performance.now() - t0 };
  },
};

export type ImagingWorkerApi = typeof api;
Comlink.expose(api);

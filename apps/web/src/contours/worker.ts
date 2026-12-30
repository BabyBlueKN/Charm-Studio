/// <reference lib="webworker" />
/**
 * Artwork processing worker: decodes PNG/JPEG with the browser's image decoder (no DOM), parses
 * SVG with our own parser, traces, analyses and thickens. Nothing heavy runs on the UI thread.
 */
import * as Comlink from 'comlink';
import type { CookieDesign } from '@charm-studio/document';
import { applyLineMarks, changeMarks, lineFacts, previewLineMarks, removeThinFromPieces, thickenThinPieces, thinPieceIds, type LineChange, type LineFacts, type LineMark } from '../state/designOps';
import {
  analyzeWidths,
  checkWidened,
  crowdedGaps,
  defaultContourOptions,
  importSvgArtwork,
  inkAtLeast,
  removeThinParts,
  settleFootprint,
  totalArea,
  traceOutline,
  tracePixels,
  sizeRaster,
  thinLines,
  usualFair,
  widen,
  type Alternative,
  type Artwork,
  type ContourOptions,
  type Issue,
  type Raster,
  type Region,
  type WidenStep,
} from '@charm-studio/contours';
import { contourDefaults } from '@charm-studio/defaults';
import { warmPicture } from './warmPicture';

export interface LoadedFile {
  kind: 'png' | 'svg';
  /** Pixels for bitmaps; null for SVG. */
  pixelWidth: number | null;
  pixelHeight: number | null;
}

export interface WidthOptions {
  minFeatureWidthMm: number;
  minGapMm: number;
  autoThicken: boolean;
  extraOutlineMm: number;
  stepMm: number;
  nozzleMm?: number;
  /** Trace only: no thickening and no width analysis (a quick preview while the full result is made). */
  traceOnly?: boolean;
  /** The lines are used, not only the outline: the footprint follows their widened outer edge. */
  lines?: boolean;
  /** A size that is only tried: the widths of the result are not checked yet (see `check`). */
  trial?: boolean;
  /** Leave out the parts thinner than the minimum feature width that thickening could not widen. */
  removeThin?: boolean;
}

/** Sent beside the replies while a picture is worked on. `outline`: its outer edge, long before the lines are drawn. */
export interface StepMessage { step?: WidenStep; outline?: Region[] }

/** What the check of the finished lines finds. */
export type Checked = Pick<ProcessResult, 'thin' | 'narrowGaps' | 'minWidthMm' | 'minGapMm' | 'alternatives' | 'issues'>;

export interface ProcessResult {
  artwork: Artwork;
  /** Regions after thickening (equal to artwork.detail when nothing was changed). */
  detail: Region[];
  /** Material added by thickening. */
  added: Region[];
  /** Problem areas in the final detail. */
  thin: Region[];
  narrowGaps: Region[];
  minWidthMm: number | null;
  minGapMm: number | null;
  alternatives: Alternative[];
  issues: Issue[];
  /** The widths were left unchecked (`WidthOptions.trial`): `check` fills in the rest. `sharpCorners`: how it looks at them. */
  unchecked?: { sharpCorners: boolean };
  timings: { importMs: number; thickenMs: number; analysisMs: number };
}

let file: { kind: 'png' | 'svg'; raster?: Raster; text?: string } | null = null;
let quick: { key: string; artwork: Artwork } | undefined;
let pixels: { key: string; rings: ReturnType<typeof tracePixels> } | undefined;

let lines: { design: CookieDesign; marks: Record<string, LineMark>; facts: LineFacts } | null = null;

const MAX_PIXELS = 16_000_000;
const tooLarge = (w: number, h: number) => new Error(`The image is ${(w * h / 1e6).toFixed(1)} megapixels; the limit is 16. Reduce its resolution first.`);

type Analysis = ReturnType<typeof analyzeWidths> | null;
/** The part of a result that the width analysis gives. */
function found(a: Analysis, issues: Issue[]): Omit<Checked, 'alternatives'> {
  // When thickening ran, its own conflict message already covers the remaining thin parts.
  const known = issues.some((x) => x.code === 'thicken-conflict');
  return {
    thin: a?.thin ?? [], narrowGaps: a?.narrowGaps ?? [], minWidthMm: a?.minWidthMm ?? null, minGapMm: a?.minGapMm ?? null,
    issues: [...issues, ...(a?.issues ?? []).filter((i) => !(i.code === 'thin' && known))],
  };
}

const api = {
  /**
   * Printability fixes on a stamp design (state/designOps.ts), here so a large design does not stall
   * the page: thicken thin pieces to the minimum width, or leave their thin parts out.
   */
  /** Pieces with parts thinner than the standard's minimum feature width. */
  thinPieces(design: CookieDesign): string[] {
    return thinPieceIds(design);
  },

  fixThin(design: CookieDesign, ids: string[] | null, mode: 'thicken' | 'remove'): { design: CookieDesign; changed: string[]; stillThin: string[]; removedMm2: number } {
    const d = structuredClone(design);
    if (mode === 'thicken') {
      const r = thickenThinPieces(d, ids ?? undefined);
      return { design: d, changed: r.changed, stillThin: r.stillThin, removedMm2: 0 };
    }
    const r = removeThinFromPieces(d, ids ?? undefined);
    return { design: d, changed: r.changed, stillThin: [], removedMm2: r.removedMm2 };
  },

  /** Measure the chosen pieces' lines, and keep them here so that each step of a slider sends one number only. */
  openLines(design: CookieDesign, marks: Record<string, LineMark>): LineFacts {
    lines = { design, marks, facts: lineFacts(design, marks) };
    return lines.facts;
  },

  /** The outlines after a change, drawn while a slider moves. */
  previewLines(change: LineChange): Region[] {
    return lines ? previewLineMarks(lines.design, changeMarks(lines.marks, lines.facts, change)) : [];
  },

  /** The design with every marked piece as its mark asks (state/designOps.ts). */
  applyLines(design: CookieDesign, marks: Record<string, LineMark>): CookieDesign {
    const d = structuredClone(design);
    applyLineMarks(d, marks);
    return d;
  },

  /** Whether a picture has lines thinner than this (the dough helper). */
  hasLinesUnder(regions: Region[], widthMm: number): boolean {
    return thinLines(regions, widthMm).length > 0;
  },

  /** Lines closer together than the standard's minimum gap. */
  hasNarrowGaps(regions: Region[]): boolean {
    return crowdedGaps(regions, contourDefaults.minGapMm).length > 0;
  },

  /** Draw a small made-up picture and throw it away (see `warm.ts`): what is known of a real one stays as it is. */
  warm(): void {
    const { minFeatureWidthMm, minGapMm, thickenStepMm: stepMm } = contourDefaults, longestMm = 30;
    const o: ContourOptions = { ...defaultContourOptions(), redraw: true, size: { mode: 'fit', longestMm } }, a = sizeRaster(tracePixels(warmPicture(), o), o);
    const w = { minFeatureWidthMm, minGapMm, stepMm, extraOutlineMm: 0, fair: a.fair ?? usualFair(o), pen: a.drawing, longestMm };
    checkWidened(widen(a.detail, w).regions, w);
  },

  /** Whether this worker can decode images itself (some browsers lack OffscreenCanvas in workers). */
  canDecode(): boolean {
    return typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined';
  },

  /** A raster decoded by the page (fallback when the worker cannot decode). */
  loadRaster(width: number, height: number, data: Uint8ClampedArray): LoadedFile {
    pixels = undefined;
    quick = undefined;
    file = null;
    if (width * height > MAX_PIXELS) throw tooLarge(width, height);
    if (data.length !== width * height * 4) throw new Error('This file could not be read as an image. Use a PNG, JPEG or SVG file.');
    file = { kind: 'png', raster: { width, height, data } };
    return { kind: 'png', pixelWidth: width, pixelHeight: height };
  },

  async load(name: string, type: string, bytes: ArrayBuffer): Promise<LoadedFile> {
    pixels = undefined;
    quick = undefined;
    file = null;
    const isSvg = type === 'image/svg+xml' || /\.svg$/i.test(name);
    if (isSvg) {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      file = { kind: 'svg', text };
      return { kind: 'svg', pixelWidth: null, pixelHeight: null };
    }
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(new Blob([bytes], { type: type || 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      throw new Error('This file could not be read as an image. Use a PNG, JPEG or SVG file.');
    }
    if (bmp.width * bmp.height > MAX_PIXELS) {
      bmp.close();
      throw tooLarge(bmp.width, bmp.height);
    }
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
    bmp.close();
    file = { kind: 'png', raster: { width: img.width, height: img.height, data: img.data } };
    return { kind: 'png', pixelWidth: img.width, pixelHeight: img.height };
  },

  /** The check of a result that was made as a trial: what `process` would have found itself. */
  check(r: ProcessResult, w: Pick<WidthOptions, 'minFeatureWidthMm' | 'minGapMm'>): Checked {
    const { artwork: a } = r, { analysis, alternatives, issues } = checkWidened(r.detail, { minFeatureWidthMm: w.minFeatureWidthMm, minGapMm: w.minGapMm, longestMm: Math.max(a.widthMm, a.heightMm), fair: r.unchecked?.sharpCorners });
    return { ...found(analysis, [...r.issues, ...issues]), alternatives };
  },

  sharePixels(port: MessagePort) {
    port.postMessage(pixels);
    port.close();
  },

  receivePixels(port: MessagePort) {
    return new Promise<boolean>((resolve) => {
      port.onmessage = (event) => {
        pixels = event.data;
        port.close();
        resolve(!!pixels);
      };
    });
  },

  async process(options: ContourOptions, w: WidthOptions, hint?: MessagePort): Promise<ProcessResult> {
    const t0 = performance.now();
    // The plain preview and the first sizing trial use the same physical scale.
    const key = JSON.stringify(options);
    let artwork: Artwork;
    if (quick?.key === key) artwork = quick.artwork;
    else if (file?.kind === 'svg') artwork = importSvgArtwork(file.text!, options);
    else {
      const pixelKey = JSON.stringify({ ...options, size: undefined });
      if (pixels?.key !== pixelKey) {
        if (!file?.raster) throw new Error('No matching picture trace.');
        pixels = { key: pixelKey, rings: tracePixels(file.raster, options) };
        if (w.traceOnly) (self as DedicatedWorkerGlobalScope).postMessage({ outline: traceOutline(pixels.rings, options) } satisfies StepMessage);
      }
      artwork = sizeRaster(pixels.rings, options);
    }
    quick = w.traceOnly ? { key, artwork } : undefined;
    const t1 = performance.now();
    let detail = artwork.detail;
    let added: Region[] = [];
    let alternatives: Alternative[] = [];
    const issues: Issue[] = [...artwork.issues];
    let analysis: Analysis = null;
    const later = !!w.trial && w.autoThicken && !w.removeThin && !w.nozzleMm && detail.length > 0;
    if (!w.traceOnly && detail.length && (w.autoThicken || w.extraOutlineMm > 0)) {
      const o = {
        onStep: (step: WidenStep) => (self as DedicatedWorkerGlobalScope).postMessage({ step } satisfies StepMessage),
        minFeatureWidthMm: w.autoThicken ? w.minFeatureWidthMm : 0,
        minGapMm: w.minGapMm,
        stepMm: w.stepMm,
        extraOutlineMm: w.extraOutlineMm,
        fair: artwork.fair ?? usualFair(options),
        pen: artwork.drawing,
        longestMm: Math.max(artwork.widthMm, artwork.heightMm),
        ...(hint ? { onGrown: (detail: Region[]) => hint.postMessage({ detail, silhouette: artwork.silhouette }) } : {}),
      };
      // Where the outer edge will most likely be: the next size can be begun with at once.
      hint?.postMessage({ detail: artwork.drawing ? inkAtLeast(artwork.drawing, w.minFeatureWidthMm) : detail, silhouette: artwork.silhouette });
      const r = widen(detail, o);
      detail = r.regions;
      added = r.added;
      if (w.lines && added.length) artwork = { ...artwork, silhouette: settleFootprint(artwork, detail) };
      issues.push(...r.issues);
      if (!later) {
        const c = checkWidened(detail, o);
        alternatives = c.alternatives;
        issues.push(...c.issues);
        // The same width analysis as below: it costs as much as a few growth steps.
        if (w.autoThicken && !w.nozzleMm) analysis = c.analysis;
      }
    }
    if (!w.traceOnly && w.removeThin && w.minFeatureWidthMm > 0 && detail.length) {
      const before = totalArea(detail);
      const cut = removeThinParts(detail, w.minFeatureWidthMm);
      if (cut.removed.length) {
        detail = cut.regions;
        analysis = null;
        alternatives = alternatives.filter((x) => x.code !== 'remove-thin');
        issues.splice(0, issues.length, ...issues.filter((i) => i.code !== 'thicken-conflict'));
        issues.push({ severity: 'warning', code: 'thin-removed', message: `Left out ${cut.removed.length} part${cut.removed.length === 1 ? '' : 's'} thinner than ${w.minFeatureWidthMm} mm that could not be printed (${(before - totalArea(detail)).toFixed(2)} mm² of artwork). Rings with a thin section are now open there; check the preview.` });
      }
    }
    const t2 = performance.now();
    const a = analysis ?? (!w.traceOnly && !later && detail.length ? analyzeWidths(detail, { minFeatureWidthMm: w.minFeatureWidthMm, minGapMm: w.minGapMm, ...(w.nozzleMm ? { nozzleMm: w.nozzleMm } : {}) }) : null);
    const t3 = performance.now();
    return {
      artwork: { ...artwork, drawing: undefined },
      detail,
      added,
      alternatives,
      ...found(a, issues),
      ...(later ? { unchecked: { sharpCorners: !!(artwork.fair ?? usualFair(options)) } } : {}),
      timings: { importMs: Math.round(t1 - t0), thickenMs: Math.round(t2 - t1), analysisMs: Math.round(t3 - t2) },
    };
  },
};

export type ContourWorkerApi = typeof api;
Comlink.expose(api);

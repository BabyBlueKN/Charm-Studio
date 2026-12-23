/**
 * UI-side client for the artwork worker. Only the most recent request runs to completion from the
 * UI's point of view: while one is running, newer settings replace any queued request, and replies
 * to superseded requests are dropped.
 */
import * as Comlink from 'comlink';
import type { ContourOptions, Region } from '@charm-studio/contours';
import type { CookieDesign } from '@charm-studio/document';
import { contourDefaults } from '@charm-studio/defaults';
import type { LineChange, LineMark } from '../state/designOps';
import type { ContourWorkerApi, LoadedFile, ProcessResult, WidthOptions } from './worker';

export type { LoadedFile, ProcessResult, WidthOptions };

export class ContourClient {
  private worker: Worker;
  private api: Comlink.Remote<ContourWorkerApi>;
  private seq = 0;
  private running = false;
  private queued: { id: number; options: ContourOptions; width: WidthOptions; hint?: MessagePort; resolve: (r: ProcessResult | null) => void; reject: (e: unknown) => void } | null = null;

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'artwork' });
    this.api = Comlink.wrap<ContourWorkerApi>(this.worker);
  }

  async load(file: File): Promise<LoadedFile> {
    this.seq++;
    const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    // Refuse oversized files before reading them into memory.
    const limit = isSvg ? contourDefaults.limits.maxSvgBytes : contourDefaults.limits.maxImageBytes;
    if (file.size > limit) throw new Error(`${isSvg ? 'SVG' : 'Image'} files are limited to ${Math.round(limit / 1e6)} MB; this one is ${(file.size / 1e6).toFixed(1)} MB.`);
    if (!isSvg && !(await this.api.canDecode())) return this.loadOnPage(file);
    const bytes = await file.arrayBuffer();
    return this.api.load(file.name, file.type, Comlink.transfer(bytes, [bytes]));
  }

  /** Decode on the page when the worker cannot (no OffscreenCanvas in workers, e.g. some WebKit builds). */
  private async loadOnPage(file: File): Promise<LoadedFile> {
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      throw new Error('This file could not be read as an image. Use a PNG, JPEG or SVG file.');
    }
    const { width, height } = bmp;
    if (width * height > 16_000_000) {
      bmp.close();
      return this.api.loadRaster(width, height, new Uint8ClampedArray(0)); // reports the size limit
    }
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const data = ctx.getImageData(0, 0, width, height).data;
    return this.api.loadRaster(width, height, Comlink.transfer(data, [data.buffer]));
  }

  /** Resolves with the result, or null if a newer request superseded this one. */
  process(options: ContourOptions, width: WidthOptions, hint?: MessagePort): Promise<ProcessResult | null> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      if (this.queued) this.queued.resolve(null);
      this.queued = { id, options, width, ...(hint ? { hint } : {}), resolve, reject };
      void this.pump();
    });
  }

  /** Copy unsized contours directly between workers, keeping pixel data off the UI thread. */
  copyTraceTo(other: ContourClient): Promise<boolean> {
    const { port1, port2 } = new MessageChannel();
    return Promise.all([
      this.api.sharePixels(Comlink.transfer(port1, [port1])),
      other.api.receivePixels(Comlink.transfer(port2, [port2])),
    ]).then(([, received]) => received);
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queued) {
        const job = this.queued;
        this.queued = null;
        try {
          const r = await this.api.process(job.options, job.width, job.hint && Comlink.transfer(job.hint, [job.hint]));
          job.resolve(job.id === this.seq ? r : null);
        } catch (e) {
          if (job.id === this.seq) job.reject(e);
          else job.resolve(null);
        }
      }
    } finally {
      this.running = false;
    }
  }

  thinPieces(design: CookieDesign) {
    return this.api.thinPieces(design);
  }

  hasNarrowGaps(regions: Region[]) {
    return this.api.hasNarrowGaps(regions);
  }

  /** Printability fixes on a design, in the worker (see the worker's fixThin). */
  fixThin(design: CookieDesign, ids: string[] | null, mode: 'thicken' | 'remove') {
    return this.api.fixThin(design, ids, mode);
  }

  openLines(design: CookieDesign, marks: Record<string, LineMark>) {
    return this.api.openLines(design, marks);
  }

  previewLines(change: LineChange) {
    return this.api.previewLines(change);
  }

  applyLines(design: CookieDesign, marks: Record<string, LineMark>) {
    return this.api.applyLines(design, marks);
  }

  dispose(): void {
    this.worker.terminate();
  }
}

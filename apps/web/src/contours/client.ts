/**
 * UI-side client for the artwork worker. Only the most recent request counts: newer settings replace
 * a queued request, and one that is running and takes long is stopped (its worker ends, and a new one
 * takes over the picture and its trace), so nobody waits for a result that is not wanted any more.
 */
import * as Comlink from 'comlink';
import type { ContourOptions, Region } from '@charm-studio/contours';
import type { CookieDesign } from '@charm-studio/document';
import { contourDefaults } from '@charm-studio/defaults';
import type { LineChange, LineMark } from '../state/designOps';
import type { Checked, ContourWorkerApi, LoadedFile, ProcessResult, StepMessage, WidthOptions } from './worker';

export type { Checked, LoadedFile, ProcessResult, WidthOptions };
type Step = NonNullable<StepMessage['step']>;

interface Job {
  id: number;
  options: ContourOptions;
  width: WidthOptions;
  hint?: MessagePort;
  onStep?: (step: Step) => void;
  onOutline?: (outline: Region[]) => void;
  resolve: (r: ProcessResult | null) => void;
  reject: (e: unknown) => void;
}

/** What a trace depends on. */
const traceKey = (o: ContourOptions) => JSON.stringify({ ...o, size: undefined });

export class ContourClient {
  private worker!: Worker;
  private api!: Comlink.Remote<ContourWorkerApi>;
  private seq = 0;
  private running: Job | null = null;
  private queued: Job | null = null;
  private file: File | null = null;
  /** The newest trace, waiting in a channel for the next worker: it is never unpacked on the page. */
  private trace: { key: string; port: MessagePort } | null = null;
  /** Until a worker that took over has the picture. */
  private ready: Promise<unknown> = Promise.resolve();
  /** Ends the wait for work that takes long. */
  private giveUp: (() => void) | null = null;

  constructor() {
    this.start();
  }

  private start(): void {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'artwork' });
    this.worker.addEventListener('message', ({ data }: MessageEvent<Partial<StepMessage> | null>) => {
      if (data?.step) this.running?.onStep?.(data.step);
      if (data?.outline) this.running?.onOutline?.(data.outline);
    });
    this.api = Comlink.wrap<ContourWorkerApi>(this.worker);
  }

  /** The work under way is not wanted any more: a new worker takes over the picture and its trace. */
  private startOver(): void {
    const { giveUp, trace, file } = this;
    this.worker.terminate();
    this.start();
    this.trace = null;
    this.ready = (async () => {
      if (file) await this.send(file);
      if (!trace) return;
      await this.api.receivePixels(Comlink.transfer(trace.port, [trace.port]));
      await this.keepTrace(trace.key);
    })();
    // A failure is reported by the job that waits for it.
    this.ready.catch(() => {});
    giveUp?.();
  }

  /** Work that takes long: null once it is not wanted any more. */
  private async long<T>(call: () => Promise<T>): Promise<T | null> {
    const stopped = new Promise<null>((resolve) => { this.giveUp = () => resolve(null); });
    try {
      return await Promise.race([call(), stopped]);
    } finally {
      this.giveUp = null;
    }
  }

  private async keepTrace(key: string): Promise<void> {
    const { port1, port2 } = new MessageChannel();
    this.trace = { key, port: port2 };
    await this.api.sharePixels(Comlink.transfer(port1, [port1]));
  }

  async load(file: File): Promise<LoadedFile> {
    this.seq++;
    this.trace = null;
    const loaded = await this.send(file);
    this.file = file;
    return loaded;
  }

  private async send(file: File): Promise<LoadedFile> {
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
  process(options: ContourOptions, width: WidthOptions, hint?: MessagePort, onStep?: (step: Step) => void, onOutline?: (outline: Region[]) => void): Promise<ProcessResult | null> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      if (this.queued) this.queued.resolve(null);
      this.queued = { id, options, width, ...(hint ? { hint } : {}), ...(onStep ? { onStep } : {}), ...(onOutline ? { onOutline } : {}), resolve, reject };
      if (this.giveUp && (this.file || this.trace)) this.startOver();
      void this.pump();
    });
  }

  /** The check of the widths that a trial left out; null when something newer was asked for meanwhile. */
  async check(r: ProcessResult, width: Pick<WidthOptions, 'minFeatureWidthMm' | 'minGapMm'>): Promise<Checked | null> {
    await this.ready;
    return this.long(() => this.api.check(r, width));
  }

  /** Copy unsized contours directly between workers, keeping pixel data off the UI thread. The other one keeps them too, so that it can start over. */
  copyTraceTo(other: ContourClient): Promise<boolean> {
    const { port1, port2 } = new MessageChannel();
    return Promise.all([
      this.api.sharePixels(Comlink.transfer(port1, [port1])),
      other.api.receivePixels(Comlink.transfer(port2, [port2])),
    ]).then(async ([, received]) => {
      if (received) await other.keepTrace(this.trace?.key ?? '');
      return received;
    });
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    try {
      while (this.queued) {
        const job: Job = this.running = this.queued;
        this.queued = null;
        try {
          await this.ready;
          const run = () => this.api.process(job.options, job.width, job.hint && Comlink.transfer(job.hint, [job.hint]));
          // A plain trace is soon done, and the next request needs it as well.
          const r = job.width.traceOnly ? await run() : await this.long(run);
          const key = traceKey(job.options);
          if (r?.artwork.source === 'png' && job.width.traceOnly && this.trace?.key !== key) await this.keepTrace(key);
          job.resolve(job.id === this.seq ? r : null);
        } catch (e) {
          if (job.id === this.seq) job.reject(e);
          else job.resolve(null);
        }
      }
    } finally {
      this.running = null;
    }
  }

  /** Have the worker run once before there is a picture (see `warm.ts`). */
  warm(): Promise<void> {
    return this.api.warm();
  }

  thinPieces(design: CookieDesign) {
    return this.api.thinPieces(design);
  }

  hasLinesUnder(regions: Region[], widthMm: number) {
    return this.api.hasLinesUnder(regions, widthMm);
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

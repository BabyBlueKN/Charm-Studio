/**
 * UI-side client for the artwork worker. Only the most recent request runs to completion from the
 * UI's point of view: while one is running, newer settings replace any queued request, and replies
 * to superseded requests are dropped.
 */
import * as Comlink from 'comlink';
import type { ContourOptions } from '@webcad/contours';
import type { ContourWorkerApi, LoadedFile, ProcessResult, WidthOptions } from './worker';

export type { LoadedFile, ProcessResult, WidthOptions };

export class ContourClient {
  private worker: Worker;
  private api: Comlink.Remote<ContourWorkerApi>;
  private seq = 0;
  private running = false;
  private queued: { id: number; options: ContourOptions; width: WidthOptions; resolve: (r: ProcessResult | null) => void; reject: (e: unknown) => void } | null = null;

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'artwork' });
    this.api = Comlink.wrap<ContourWorkerApi>(this.worker);
  }

  async load(file: File): Promise<LoadedFile> {
    this.seq++;
    const bytes = await file.arrayBuffer();
    return this.api.load(file.name, file.type, Comlink.transfer(bytes, [bytes]));
  }

  /** Resolves with the result, or null if a newer request superseded this one. */
  process(options: ContourOptions, width: WidthOptions): Promise<ProcessResult | null> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      if (this.queued) this.queued.resolve(null);
      this.queued = { id, options, width, resolve, reject };
      void this.pump();
    });
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queued) {
        const job = this.queued;
        this.queued = null;
        try {
          const r = await this.api.process(job.options, job.width);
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

  dispose(): void {
    this.worker.terminate();
  }
}

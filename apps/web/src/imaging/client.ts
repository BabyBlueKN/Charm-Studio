/**
 * UI-side client for the imaging worker. Each call carries a sequence number; replies to calls that
 * a newer call superseded resolve to null, so the UI never shows a stale segmentation.
 */
import * as Comlink from 'comlink';
import { contourDefaults } from '@charm-studio/defaults';
import type { ImagingWorkerApi, SegmentSummary } from './worker';
import type { ConversionOptions, ConversionResult, LayerPlan } from './layers';
import type { SegmentOptions } from './segment';
import type { ReliefArtwork } from '@charm-studio/document';
import type { PrepareOptions, PrepareResult, ReinforceOptions, ReinforceResult } from '../editor/artworkTree';

export type { SegmentSummary };

export class ImagingClient {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'imaging' });
  private api = Comlink.wrap<ImagingWorkerApi>(this.worker);
  private seq = 0;

  private async latest<T>(run: () => Promise<T>): Promise<T | null> {
    const id = ++this.seq;
    const r = await run();
    return id === this.seq ? r : null;
  }

  async load(file: File): Promise<{ width: number; height: number } | null> {
    if (file.size > contourDefaults.limits.maxImageBytes) throw new Error(`Images are limited to ${Math.round(contourDefaults.limits.maxImageBytes / 1e6)} MB.`);
    const id = ++this.seq;
    const bytes = await file.arrayBuffer();
    if (id !== this.seq) return null;
    const loaded = await this.api.load(file.type, Comlink.transfer(bytes, [bytes]));
    return id === this.seq ? loaded : null;
  }

  segment(quarterTurns: number, mirror: boolean, o: SegmentOptions, corners: [number, number][] | null = null): Promise<SegmentSummary | null> {
    return this.latest(() => this.api.segment(quarterTurns, mirror, o, corners));
  }

  picture(quarterTurns: number, mirror: boolean): Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null> {
    return this.latest(() => this.api.picture(quarterTurns, mirror));
  }

  merge(from: number[], into: number): Promise<SegmentSummary | null> {
    return this.latest(() => this.api.merge(from, into));
  }

  convert(plan: LayerPlan[], o: ConversionOptions): Promise<(ConversionResult & { ms: number }) | null> {
    return this.latest(() => this.api.convert(plan, o));
  }

  prepareTrace(artwork: ReliefArtwork, targetMm: number, explicit: boolean) {
    return this.latest(() => this.api.prepareTrace(artwork,targetMm,explicit));
  }

  prepareOutlines(artwork: ReliefArtwork, keys: string[], o: PrepareOptions): Promise<(PrepareResult & { ms: number }) | null> {
    return this.latest(() => this.api.prepareOutlines(artwork, keys, o));
  }

  reinforce(artwork: ReliefArtwork, keys: string[], o: ReinforceOptions): Promise<(ReinforceResult & { ms: number }) | null> {
    return this.latest(() => this.api.reinforce(artwork, keys, o));
  }

  dispose(): void {
    ++this.seq;
    this.worker.terminate();
  }
}

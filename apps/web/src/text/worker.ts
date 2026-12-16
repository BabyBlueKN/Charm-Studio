/// <reference lib="webworker" />
/**
 * Text worker: font parsing (HarfBuzz), shaping, outline generation and stroke thickening run
 * here, never on the UI thread. Fonts are registered by id and kept for the session.
 */
import * as Comlink from 'comlink';
import { FontError, loadFont, missingCharacters, textArtwork, vietnameseGaps, type FontInfo, type TextArtwork, type TextSettings, type TypeFont } from '@charm-studio/typography';

const fonts = new Map<string, TypeFont>();

export interface FontReport {
  info: FontInfo;
  /** Vietnamese letters the font cannot draw (empty = full coverage). */
  vietnameseGaps: string[];
}

const api = {
  addFont(id: string, bytes: ArrayBuffer, weight?: number): FontReport {
    let f: TypeFont;
    try {
      f = loadFont(new Uint8Array(bytes), weight);
    } catch (e) {
      throw new Error(e instanceof FontError || e instanceof Error ? e.message : String(e), { cause: e });
    }
    fonts.set(id, f);
    return { info: f.info, vietnameseGaps: vietnameseGaps(f) };
  },
  hasFont(id: string): boolean {
    return fonts.has(id);
  },
  missing(id: string, text: string): string[] {
    const f = fonts.get(id);
    return f ? missingCharacters(f, text) : [];
  },
  /** Outlines; `stage` 'layout' skips stroke thickening (fast preview), 'final' includes it. */
  artwork(id: string, settings: TextSettings, stage: 'layout' | 'final'): TextArtwork & { ms: number } {
    const f = fonts.get(id);
    if (!f) throw new Error('The font is not loaded');
    const t0 = performance.now();
    const r = textArtwork(f, settings, { check: stage === 'final' });
    return { ...r, ms: performance.now() - t0 };
  },
};

export type TextWorkerApi = typeof api;
Comlink.expose(api);
// HarfBuzz loads with a top-level await, and messages that arrive before this module has finished
// evaluating are dropped: the client waits for this signal before its first call.
self.postMessage('charm-studio-text-ready');

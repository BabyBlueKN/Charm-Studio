/**
 * Letters in pictures (W-71): tesseract.js on this device. Its program and its English letters are files of the app and are loaded when the first
 * picture is read, never from another site. Nothing of a picture is sent, kept or logged. Loaded with `import()` only.
 */
import * as Comlink from 'comlink';
import { createWorker, PSM } from 'tesseract.js';
import coreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import lettersUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import { pictureDefaults } from '@charm-studio/defaults';
import type { PictureApi } from './picture.worker';
import { withMissed, type Box, type Line } from './pictureRows';

const D = pictureDefaults, here = (url: string): string => new URL(url, location.href).href;

/** One picture at a time: `lines`, `number` and `cut` are of the one opened last, with places in its own points. */
export interface Reader {
  /** `large`: it was not opened, there may be no room for it. Null: this browser cannot open it. */
  open: (file: Blob) => Promise<'ready' | 'large' | null>;
  lines: () => Promise<Line[]>;
  /** The number in a box; null when there is none that is sure. */
  number: (box: Box) => Promise<number | null>;
  cut: (box: Box) => Promise<Blob>;
  end: () => void;
}
/** Fails when it does not start, or was stopped before it did. Whatever was started then goes too. */
export async function openReader(stop: AbortSignal): Promise<Reader> {
  let broke: (why: Error) => void = () => undefined;
  const broken = new Promise<never>((_, no) => { broke = no; }), not = new Error('The reader did not start.');
  broken.catch(() => undefined);
  stop.throwIfAborted();
  const pictures = new Worker(new URL('./picture.worker.ts', import.meta.url), { type: 'module', name: 'pictures' }), api = Comlink.wrap<PictureApi>(pictures);
  pictures.onerror = () => broke(not);
  const halt = (): void => broke(not), late = setTimeout(halt, D.startSeconds * 1000);
  stop.addEventListener('abort', halt);
  // With an address for each file it never asks another site, and it keeps nothing in the browser. It adds "/eng.traineddata.gz" to the address of the letters, so the built name goes before a "?".
  const starting = createWorker('eng', 1, { workerPath: here(workerUrl), corePath: here(coreUrl), langPath: `${here(lettersUrl)}?of=`, workerBlobURL: false, cacheMethod: 'none', errorHandler: () => broke(not) });
  let worker: Awaited<typeof starting>;
  try { worker = await Promise.race([starting, broken]); } catch (e) {
    pictures.terminate();
    void starting.then((w) => w.terminate(), () => undefined);
    throw e;
  } finally { clearTimeout(late); stop.removeEventListener('abort', halt); }
  let page: { grey: Blob; scale: number } | null = null;
  /** A worker that broke never answers. */
  const alive = <T,>(p: Promise<T>): Promise<T> => Promise.race([p, broken]);
  return {
    open: async (file) => { page = null; const p = await alive<Awaited<ReturnType<PictureApi['open']>>>(api.open(file)); if (!p || p === 'large') return p; page = p; return 'ready'; },
    lines: async () => {
      const { grey, scale } = page!;
      const read = async (mode: PSM): Promise<Line[]> => {
        await worker.setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: '', user_defined_dpi: '300' });
        const { data } = await alive(worker.recognize(grey, {}, { text: false, blocks: true }));
        return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l): Line => ({
          slope: (l.baseline.y1 - l.baseline.y0) / Math.max(1, l.baseline.x1 - l.baseline.x0),
          words: l.words.map((w) => ({ text: w.text, sure: w.confidence, box: [w.bbox.x0 / scale, w.bbox.y0 / scale, w.bbox.x1 / scale, w.bbox.y1 / scale] })),
        }))));
      };
      // Words wherever they stand, since a page taken as blocks loses whole columns of an order; then line by line, which finds the single digits that the first way passes over.
      return withMissed(await read(PSM.SPARSE_TEXT), await read(PSM.SINGLE_BLOCK));
    },
    number: async (box) => {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '0123456789' });
      const { data } = await alive(worker.recognize(await alive(api.number(box)))), n = /^\d{1,2}$/.exec(data.text.trim());
      return n && data.confidence >= D.numberSure && Number(n[0]) > 0 ? Number(n[0]) : null;
    },
    cut: (box) => alive(api.cut(box)),
    end: () => { pictures.terminate(); void worker.terminate(); },
  };
}

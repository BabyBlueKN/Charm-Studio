/**
 * Letters in pictures (W-71): tesseract.js on this device. Its program and its English letters are files of the app and are loaded when the first
 * picture is read, never from another site. Nothing of a picture is sent, kept or logged. Loaded with `import()` only.
 */
import * as Comlink from 'comlink';
import coreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import lettersUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import { pictureDefaults } from '@charm-studio/defaults';
import type { PictureApi } from './picture.worker';
import type { Box, Line } from './lines';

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
/** Fails when it does not start, does not answer in time, or is stopped before it did. Nothing that was started stays then: all of it runs in one worker, which is ended. */
export async function openReader(stop: AbortSignal): Promise<Reader> {
  stop.throwIfAborted();
  let broke: (why: Error) => void = () => undefined;
  const broken = new Promise<never>((_, no) => { broke = no; }), not = new Error('The reader did not start.'), halt = (): void => broke(not);
  broken.catch(() => undefined);
  const worker = new Worker(new URL('./picture.worker.ts', import.meta.url), { type: 'module', name: 'pictures' }), api = Comlink.wrap<PictureApi>(worker);
  worker.onerror = worker.onmessageerror = halt;
  /** A worker that broke never answers. */
  const alive = <T,>(p: Promise<T>): Promise<T> => Promise.race([p, broken]), late = setTimeout(halt, D.startSeconds * 1000);
  stop.addEventListener('abort', halt);
  try {
    await alive(api.start({ worker: here(workerUrl), core: here(coreUrl), letters: here(lettersUrl) }));
  } catch (e) {
    worker.terminate();
    throw e;
  } finally { clearTimeout(late); stop.removeEventListener('abort', halt); }
  return { open: (file) => alive(api.open(file)), lines: () => alive(api.lines()), number: (box) => alive(api.number(box)), cut: (box) => alive(api.cut(box)), end: () => worker.terminate() };
}

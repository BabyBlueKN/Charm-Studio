/** The worker for the long texts of a large design. It ends when it had nothing to do for a while: what it was given stays in its memory. */
import { serializeProject, type Project } from '@charm-studio/document';
import { isLong, longText, projectBlob } from '@charm-studio/persistence';

const REST_MS = 10_000;
const here = longText.write;
let worker: Worker | null = null, rest: ReturnType<typeof setTimeout> | undefined, last = 0;
const waits = new Map<number, { text: string; done: (b: Blob | Promise<Blob>) => void }>();

/** What waits is written on the page instead: slower to look at, and never lost. */
function without(): void {
  worker?.terminate();
  worker = null;
  for (const [n, w] of waits) { waits.delete(n); w.done(here(w.text)); }
}
function open(): Worker {
  const w = new Worker(new URL('./longText.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<{ n: number; blob: Blob }>) => {
    waits.get(data.n)?.done(data.blob);
    waits.delete(data.n);
    clearTimeout(rest);
    if (!waits.size) rest = setTimeout(() => { worker?.terminate(); worker = null; }, REST_MS);
  };
  w.onerror = without;
  return w;
}

export function writeBeside(): void {
  if (typeof Worker === 'undefined') return;
  longText.write = (text) => new Promise((done) => {
    const n = ++last;
    waits.set(n, { text, done });
    clearTimeout(rest);
    try { (worker ??= open()).postMessage({ n, text }); } catch { without(); }
  });
}

/** What a file of a design has in it. A large one is written beside the page, which goes on meanwhile. The same to the last byte. */
export const textOf = (p: Project): Promise<string | Blob> => (isLong(p) ? projectBlob(p) : Promise.resolve(serializeProject(p)));

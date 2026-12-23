/** Reads and checks a file of shapes, so a big one does not block the editor. */
import { readShapesFile } from './shapesFile';

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    self.postMessage({ ok: readShapesFile(await data.text(), new Date()) });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};

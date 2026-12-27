/**
 * Letters in pictures (W-71): tesseract.js on this device. Its program and its English letters are files of the app and are loaded when the first
 * picture is read, never from another site. Nothing of a picture is sent, kept or logged. Loaded with `import()` only.
 */
import { createWorker, PSM } from 'tesseract.js';
import coreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import lettersUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import { pictureDefaults } from '@charm-studio/defaults';
import { withMissed, type Box, type Line } from './pictureRows';

const D = pictureDefaults;
/** A picture, ready to read: grey, dark on light, and large enough. `scale`: from its own points to those of `grey`. */
export interface Page { picture: ImageBitmap; grey: HTMLCanvasElement; scale: number }

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  return [c, x];
};
/** Lines of a table and frames, thin and longer than any letter, become paper: digits beside them are not read otherwise. */
function withoutLines(v: Uint8ClampedArray, width: number, height: number): void {
  const LONG = 110, THIN = 9, INK = 225, gone = new Uint8Array(width * height);
  const along = (n: number, m: number, step: number, side: number): void => {
    const depth = m === height ? height : width;
    for (let j = 0; j < m; j++) for (let i = 0, from = 0; i <= n; i++) {
      if (i < n && v[4 * (i * step + j * side)]! < INK) continue;
      if (i - from >= LONG) for (let q = from; q < i; q++) {
        // Thin here: not the edge of something dark and wide.
        const at = q * step + j * side;
        let up = 0, down = 0;
        while (up <= THIN && j - up - 1 >= 0 && v[4 * (at - (up + 1) * side)]! < INK) up++;
        while (down <= THIN && j + down + 1 < depth && v[4 * (at + (down + 1) * side)]! < INK) down++;
        if (up + down + 1 <= THIN) gone[at] = 1;
      }
      from = i + 1;
    }
  };
  along(width, height, 1, width);
  along(height, width, width, 1);
  for (let i = 0; i < gone.length; i++) if (gone[i]) v[4 * i] = v[4 * i + 1] = v[4 * i + 2] = 255;
}
/**
 * Every letter dark on white, whatever it stood on: what counts is how far a point is from the ground around it. So pale grey letters, white ones on a
 * coloured card, a dark page and a shadow over a paper all read alike. The ground is the middle value of each field, evened out with the fields beside it.
 */
function onPaper(v: Uint8ClampedArray, width: number, height: number): void {
  const F = D.field, across = Math.ceil(width / F), down = Math.ceil(height / F), middle = new Float32Array(across * down), many = new Uint32Array(256);
  for (let fy = 0; fy < down; fy++) for (let fx = 0; fx < across; fx++) {
    many.fill(0);
    let n = 0;
    for (let y = fy * F; y < Math.min(height, (fy + 1) * F); y += 2) for (let x = fx * F; x < Math.min(width, (fx + 1) * F); x += 2) { many[v[4 * (y * width + x)]!]!++; n++; }
    let g = 0;
    for (let sum = many[0]!; sum < n / 2; sum += many[++g]!);
    middle[fy * across + fx] = g;
  }
  // A field that a large letter fills is not ground: the middle one of nine is.
  const ground = middle.map((_, i) => { const fy = Math.floor(i / across), fx = i % across, near: number[] = []; for (let y = Math.max(0, fy - 1); y <= Math.min(down - 1, fy + 1); y++) for (let x = Math.max(0, fx - 1); x <= Math.min(across - 1, fx + 1); x++) near.push(middle[y * across + x]!); return near.sort((a, b) => a - b)[near.length >> 1]!; });
  for (let y = 0; y < height; y++) {
    const gy = Math.max(0, Math.min(down - 1, y / F - 0.5)), y0 = Math.floor(gy), y1 = Math.min(down - 1, y0 + 1), ty = gy - y0;
    for (let x = 0; x < width; x++) {
      const gx = Math.max(0, Math.min(across - 1, x / F - 0.5)), x0 = Math.floor(gx), x1 = Math.min(across - 1, x0 + 1), tx = gx - x0, i = 4 * (y * width + x);
      const a = ground[y0 * across + x0]! * (1 - tx) + ground[y0 * across + x1]! * tx, b = ground[y1 * across + x0]! * (1 - tx) + ground[y1 * across + x1]! * tx;
      v[i] = v[i + 1] = v[i + 2] = 255 - Math.max(0, Math.abs(v[i]! - a * (1 - ty) - b * ty) - D.grain) * D.stronger;
    }
  }
}
/** Null: this browser cannot open it. */
export async function pageOf(file: Blob): Promise<Page | null> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!picture) return null;
  const scale = Math.min(D.largest, Math.sqrt(D.points / (picture.width * picture.height))), [grey, x] = canvas(picture.width * scale, picture.height * scale);
  // What is see-through is paper.
  x.fillStyle = '#fff';
  x.fillRect(0, 0, grey.width, grey.height);
  x.drawImage(picture, 0, 0, grey.width, grey.height);
  const im = x.getImageData(0, 0, grey.width, grey.height), v = im.data;
  for (let i = 0; i < v.length; i += 4) v[i] = v[i + 1] = v[i + 2] = 0.3 * v[i]! + 0.59 * v[i + 1]! + 0.11 * v[i + 2]!;
  onPaper(v, grey.width, grey.height);
  withoutLines(v, grey.width, grey.height);
  x.putImageData(im, 0, 0);
  return { picture, grey, scale };
}
/** A piece of the picture as it is, with a little around it. */
export function cutOut({ picture }: Page, box: Box): HTMLCanvasElement {
  const m = 6, l = Math.max(0, box[0] - m), t = Math.max(0, box[1] - m), w = Math.min(picture.width, box[2] + m) - l, h = Math.min(picture.height, box[3] + m) - t, k = Math.min(1, D.cutWide / w), [c, x] = canvas(w * k, h * k);
  x.drawImage(picture, l, t, w, h, 0, 0, c.width, c.height);
  return c;
}
/** A small piece with one number in it, black on white: a single digit in a column is easily passed over in the whole page. */
function numberCut({ grey, scale }: Page, box: Box): HTMLCanvasElement {
  const w = (box[2] - box[0]) * scale, h = (box[3] - box[1]) * scale, k = D.numberHigh / h, [c, x] = canvas(w * k, h * k);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(grey, box[0] * scale, box[1] * scale, w, h, 0, 0, c.width, c.height);
  const im = x.getImageData(0, 0, c.width, c.height), v = im.data, all = Array.from({ length: v.length / 4 }, (_, i) => v[4 * i]!).sort((a, b) => a - b), low = all[Math.floor(all.length * 0.005)]!, paper = all[Math.floor(all.length / 2)]! - 8;
  for (let i = 0; i < v.length; i += 4) v[i] = v[i + 1] = v[i + 2] = Math.max(0, Math.min(255, ((v[i]! - low) * 255) / Math.max(1, paper - low)));
  // What comes in from the left or right edge is a line of the table, not a number.
  const { width, height } = c, todo = Array.from({ length: height }, (_, y) => [y * width, y * width + width - 1]).flat();
  for (let at = todo.pop(); at !== undefined; at = todo.pop()) {
    if (v[4 * at]! > 235) continue;
    v[4 * at] = v[4 * at + 1] = v[4 * at + 2] = 255;
    const q = at % width;
    if (q) todo.push(at - 1);
    if (q < width - 1) todo.push(at + 1);
    if (at >= width) todo.push(at - width);
    if (at < width * (height - 1)) todo.push(at + width);
  }
  x.putImageData(im, 0, 0);
  return c;
}

const here = (url: string): string => new URL(url, location.href).href;

export interface Reader { lines: (p: Page) => Promise<Line[]>; /** The number in a box; null when there is none that is sure. */ number: (p: Page, box: Box) => Promise<number | null>; end: () => void }
export async function openReader(): Promise<Reader> {
  let broke: (why: Error) => void = () => undefined;
  const broken = new Promise<never>((_, no) => { broke = no; });
  // With an address for each file it never asks another site, and it keeps nothing in the browser. It adds "/eng.traineddata.gz" to the address of the letters, so the built name goes before a "?".
  const starting = createWorker('eng', 1, { workerPath: here(workerUrl), corePath: here(coreUrl), langPath: `${here(lettersUrl)}?of=`, workerBlobURL: false, cacheMethod: 'none', errorHandler: () => broke(new Error('The reader did not start.')) });
  const worker = await Promise.race([starting, broken, new Promise<never>((_, no) => setTimeout(() => no(new Error('The reader did not start.')), D.startSeconds * 1000))]);
  return {
    lines: async ({ grey, scale }) => {
      const read = async (mode: PSM): Promise<Line[]> => {
        await worker.setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: '', user_defined_dpi: '300' });
        const { data } = await worker.recognize(grey, {}, { text: false, blocks: true });
        return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l): Line => ({
          slope: (l.baseline.y1 - l.baseline.y0) / Math.max(1, l.baseline.x1 - l.baseline.x0),
          words: l.words.map((w) => ({ text: w.text, sure: w.confidence, box: [w.bbox.x0 / scale, w.bbox.y0 / scale, w.bbox.x1 / scale, w.bbox.y1 / scale] })),
        }))));
      };
      // Words wherever they stand, since a page taken as blocks loses whole columns of an order; then line by line, which finds the single digits that the first way passes over.
      return withMissed(await read(PSM.SPARSE_TEXT), await read(PSM.SINGLE_BLOCK));
    },
    number: async (p, box) => {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '0123456789' });
      const { data } = await worker.recognize(numberCut(p, box)), n = /^\d{1,2}$/.exec(data.text.trim());
      return n && data.confidence >= D.numberSure && Number(n[0]) > 0 ? Number(n[0]) : null;
    },
    end: () => void worker.terminate(),
  };
}

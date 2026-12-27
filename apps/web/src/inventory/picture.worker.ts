/**
 * Pictures made ready to read (W-71), off the page itself, so that it can be used meanwhile: one picture at a time is opened, brought to a size, and made dark
 * on white, and its letters are read. Its size is looked at before it is opened. All of it goes with this worker.
 */
import * as Comlink from 'comlink';
import { pictureDefaults } from '@charm-studio/defaults';
import { createWorker, PSM, type Worker as Tesseract } from 'tesseract.js';
import { withMissed, type Box, type Line } from './lines';
import { sizeOf } from './pictureSize';

const D = pictureDefaults;
/** `picture`: to cut pieces from, no larger than is needed for that; `small`: from the points of the file to its own. `scale`: to those of `grey`. */
interface Page { width: number; height: number; picture: OffscreenCanvas; small: number; grey: OffscreenCanvas; scale: number }

const canvas = (w: number, h: number): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] => {
  const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))), x = c.getContext('2d', { willReadFrequently: true })!;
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
const fit = (w: number, h: number, most: number): number => Math.min(most, Math.sqrt(D.points / (w * h)));
/** Null: this browser cannot open it. */
async function pageOf(file: Blob): Promise<Page | 'large' | null> {
  const size = sizeOf(new Uint8Array(await file.slice(0, D.headBytes).arrayBuffer()));
  if (!size) return null;
  if (size.width * size.height > D.mostPoints || Math.max(size.width, size.height) > D.longestSide) return 'large';
  const whole = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!whole) return null;
  const { width, height } = whole, scale = fit(width, height, D.largest), small = fit(width, height, 1), [grey, x] = canvas(width * scale, height * scale), [picture, p] = canvas(width * small, height * small);
  p.drawImage(whole, 0, 0, picture.width, picture.height);
  // What is see-through is paper.
  x.fillStyle = '#fff';
  x.fillRect(0, 0, grey.width, grey.height);
  x.drawImage(whole, 0, 0, grey.width, grey.height);
  whole.close();
  const im = x.getImageData(0, 0, grey.width, grey.height), v = im.data;
  for (let i = 0; i < v.length; i += 4) v[i] = v[i + 1] = v[i + 2] = 0.3 * v[i]! + 0.59 * v[i + 1]! + 0.11 * v[i + 2]!;
  onPaper(v, grey.width, grey.height);
  withoutLines(v, grey.width, grey.height);
  x.putImageData(im, 0, 0);
  return { width, height, picture, small, grey, scale };
}
/** A piece of the picture as it is, with a little around it. */
function cutOut({ width, height, picture, small }: Page, box: Box): OffscreenCanvas {
  const m = 6, l = Math.max(0, box[0] - m), t = Math.max(0, box[1] - m), w = Math.min(width, box[2] + m) - l, h = Math.min(height, box[3] + m) - t, k = Math.min(1, D.cutWide / w), [c, x] = canvas(w * k, h * k);
  x.drawImage(picture, l * small, t * small, w * small, h * small, 0, 0, c.width, c.height);
  return c;
}
/** A small piece with one number in it, black on white: a single digit in a column is easily passed over in the whole page. */
function numberCut({ grey, scale }: Page, box: Box): OffscreenCanvas {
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

/** Where the parts of the reader are, as whole addresses. */
export interface Places { worker: string; core: string; letters: string }
let page: Page | null = null, letters: Tesseract | null = null;
const png = (c: OffscreenCanvas): Promise<Blob> => c.convertToBlob({ type: 'image/png' }), opened = (): Page => { if (!page) throw new Error('No picture is open.'); return page; }, reader = (): Tesseract => { if (!letters) throw new Error('The reader has not started.'); return letters; };
const api = {
  /** What reads the letters is a worker of this one, so it ends with it, also when it never started. */
  async start(at: Places): Promise<void> {
    // With an address for each file it never asks another site, and it keeps nothing in the browser. It adds "/eng.traineddata.gz" to the address of the letters, so the built name goes before a "?".
    letters = await createWorker('eng', 1, { workerPath: at.worker, corePath: at.core, langPath: `${at.letters}?of=`, workerBlobURL: false, cacheMethod: 'none', errorHandler: () => undefined });
  },
  async open(file: Blob): Promise<'ready' | 'large' | null> {
    page = null;
    const p = await pageOf(file);
    if (!p || p === 'large') return p;
    page = p;
    return 'ready';
  },
  /** Its lines, with places in its own points. */
  async lines(): Promise<Line[]> {
    const { grey, scale } = opened(), picture = await png(grey);
    const read = async (mode: PSM): Promise<Line[]> => {
      await reader().setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: '', user_defined_dpi: '300' });
      const { data } = await reader().recognize(picture, {}, { text: false, blocks: true });
      return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l): Line => ({
        slope: (l.baseline.y1 - l.baseline.y0) / Math.max(1, l.baseline.x1 - l.baseline.x0),
        words: l.words.map((w) => ({ text: w.text, sure: w.confidence, box: [w.bbox.x0 / scale, w.bbox.y0 / scale, w.bbox.x1 / scale, w.bbox.y1 / scale] })),
      }))));
    };
    // Words wherever they stand, since a page taken as blocks loses whole columns of an order; then line by line, which finds the single digits that the first way passes over.
    return withMissed(await read(PSM.SPARSE_TEXT), await read(PSM.SINGLE_BLOCK));
  },
  async number(box: Box): Promise<number | null> {
    await reader().setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '0123456789' });
    const { data } = await reader().recognize(await png(numberCut(opened(), box))), n = /^\d{1,2}$/.exec(data.text.trim());
    return n && data.confidence >= D.numberSure && Number(n[0]) > 0 ? Number(n[0]) : null;
  },
  cut: (box: Box): Promise<Blob> => png(cutOut(opened(), box)),
};
export type PictureApi = typeof api;
Comlink.expose(api);

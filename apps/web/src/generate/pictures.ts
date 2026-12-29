/** The pictures a person gives: made ready to be sent, without what a phone writes into them, and where the figure stands in one. */
import { generateDefaults } from '@charm-studio/defaults/generate';
import { Fault } from './types';

export interface Ready { data: Uint8Array; type: 'image/png' | 'image/jpeg'; /** Top and bottom of the figure, shares of the height of the picture; null without a plain ground. */ figure: Figure | null }
export interface Figure { top: number; bottom: number }
const { pictureSide, pictureBytes, figure: F } = generateDefaults;

/** Where the figure begins and ends in a picture with a plain or see-through ground. Null when the ground is not plain. */
export function figureIn(rgba: Uint8ClampedArray, w: number, h: number): Figure | null {
  const clear = (i: number): boolean => rgba[4 * i + 3]! < 128, edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  const middle = [0, 1, 2].map((k) => edge.filter((i) => !clear(i)).map((i) => rgba[4 * i + k]!).sort((a, b) => a - b)).map((l) => l[l.length >> 1] ?? 0);
  const ground = (i: number): boolean => clear(i) || middle.every((m, k) => Math.abs(rgba[4 * i + k]! - m) <= F.ground);
  if (edge.filter(ground).length < F.plainShare * edge.length) return null;
  // A row counts from two points on, so that a single grain does not make the figure taller.
  const rows = Array.from({ length: h }, (_, y) => { let n = 0; for (let x = 0; x < w; x++) if (!ground(y * w + x)) n++; return n > 1; });
  const top = rows.indexOf(true), bottom = rows.lastIndexOf(true) + 1;
  return top >= 0 && bottom - top >= F.leastShare * h ? { top: top / h, bottom: bottom / h } : null;
}
/** The share of the figure, from its feet, at which a line lies that is this far down between its top and its feet. */
export const shareAt = (down: number): number => 1 - down;

const draw = (image: ImageBitmap, w: number, h: number): OffscreenCanvasRenderingContext2D => {
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, w, h);
  return g;
};
/** Drawn anew, so that the place and the camera that a phone writes into a photo stay here, and it stands the right way up. */
export async function readPicture(file: File): Promise<Ready> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!image) throw new Fault('This picture cannot be read here. Use a PNG, JPEG or WebP picture.');
  try {
    const small = Math.min(1, pictureSide / Math.max(image.width, image.height)), w = Math.max(1, Math.round(image.width * small)), h = Math.max(1, Math.round(image.height * small));
    const canvas = draw(image, w, h).canvas as OffscreenCanvas, tiny = Math.min(1, F.side / Math.max(w, h)), tw = Math.max(1, Math.round(w * tiny)), th = Math.max(1, Math.round(h * tiny));
    const figure = figureIn(draw(image, tw, th).getImageData(0, 0, tw, th).data, tw, th);
    let blob = await canvas.convertToBlob({ type: 'image/png' });
    if (file.type === 'image/jpeg' || blob.size > pictureBytes) blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
    if (blob.size > pictureBytes) throw new Fault('This picture is too large.');
    return { data: new Uint8Array(await blob.arrayBuffer()), type: blob.type as Ready['type'], figure };
  } finally { image.close(); }
}

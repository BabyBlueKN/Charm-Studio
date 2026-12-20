import type { ModelFile } from '@charm-studio/io';
const toScreen = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(255 * (i / 4095 <= 0.0031308 ? (i / 4095) * 12.92 : 1.055 * (i / 4095) ** (1 / 2.4) - 0.055)));
const fromScreen = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

/** Sample linear material and vertex factors with the texture at each vertex (Splitter) or face centre (Editor). */
export async function coloursOf(m: ModelFile, missing: () => void, centres = false, decodePicture = decode): Promise<Uint8Array | undefined> {
  if (!m.coloured) return undefined;
  const pictures = new Map<number, ImageData | null>();
  for (const { picture } of m.materials) {
    if (picture === undefined || pictures.has(picture)) continue;
    const p = m.pictures[picture];
    const image = p?.bytes.length ? await decodePicture(p.bytes, p.mime) : null;
    if (!image) missing();
    pictures.set(picture, image);
  }
  const out = new Uint8Array(centres ? m.indices.length : m.positions.length).fill(204), { colours, indices } = m;
  const uv = m.cornerUv ?? m.uv;
  for (let t = 0; t < m.material.length; t++) {
    const { colour, picture } = m.materials[m.material[t]!]!, image = picture === undefined || !uv ? null : pictures.get(picture);
    const i = indices[3*t]!, j = indices[3*t+1]!, l = indices[3*t+2]!;
    for (let c = 0; c < (centres ? 1 : 3); c++) {
      const v = indices[3 * t + c]!;
      let px = -1;
      if (image) {
        const x = m.cornerUv ? 6*t : 2*i, y = m.cornerUv ? x+2 : 2*j, z = m.cornerUv ? x+4 : 2*l;
        const a = centres ? (uv![x]! + uv![y]! + uv![z]!) / 3 : uv![2*v]!;
        const b = centres ? (uv![x+1]! + uv![y+1]! + uv![z+1]!) / 3 : uv![2*v+1]!;
        px = 4 * (Math.min(image.height - 1, Math.floor((b - Math.floor(b)) * image.height)) * image.width + Math.min(image.width - 1, Math.floor((a - Math.floor(a)) * image.width)));
      }
      for (let k = 0; k < 3; k++) {
        const light = colour[k]! * (!colours ? 1 : centres ? (colours[3*i+k]! + colours[3*j+k]! + colours[3*l+k]!) / 3 : colours[3*v+k]!) * (px >= 0 ? fromScreen[image!.data[px + k]!]! : 1);
        out[3 * (centres ? t : v) + k] = toScreen[Math.round(4095 * Math.min(1, Math.max(0, light || 0)))]!;
      }
    }
  }
  return out;
}

export const bitmapOf = (bytes: Uint8Array, mime: string, size: ImageBitmapOptions = {}): Promise<ImageBitmap> => createImageBitmap(new Blob([bytes as BlobPart], { type: mime }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...size });

export async function decode(bytes: Uint8Array, mime: string): Promise<ImageData | null> {
  try {
    const bitmap = await bitmapOf(bytes, mime);
    // Points of a figure lie further apart than the pixels of a large picture.
    const shrink = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height)), w = Math.max(1, Math.round(bitmap.width * shrink)), h = Math.max(1, Math.round(bitmap.height * shrink));
    const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    return ctx.getImageData(0, 0, w, h);
  } catch {
    return null; // a picture this browser cannot read: the shape is still right
  }
}


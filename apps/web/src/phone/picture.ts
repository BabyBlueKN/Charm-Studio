/**
 * Files as a phone hands them over. Names and types are often missing there ("image.jpg" for every
 * photo), so a file is known by how it starts. Photos are larger than the tracer takes and lie on their
 * side with a note to turn them, so they are drawn again, upright and smaller, before they are traced.
 */
import { SHAPE_FILE } from '../state/fileKinds';
import { cleanName, SHAPES_FILE_FORMAT } from '../state/shapesFile';

export type FileKind = 'svg' | 'png' | 'picture' | 'heic' | 'design' | 'shapes' | 'model' | 'other';

/** Longest side, in dots, of what is traced: 13 to a millimetre on the largest cookie, so nothing that prints is lost. */
export const LONGEST_DOTS = 2000;

/** How much of a file is read to know what it is. */
const START = 4096;

export async function kindOf(file: File): Promise<FileKind> {
  const bytes = new Uint8Array(await file.slice(0, START).arrayBuffer());
  const plain = String.fromCharCode(...bytes.subarray(0, 16)), text = new TextDecoder().decode(bytes).replace(/^\uFEFF/, '').trimStart();
  if (plain.startsWith('\x89PNG')) return 'png';
  if (plain.startsWith('\xff\xd8\xff') || plain.startsWith('GIF8') || plain.startsWith('BM') || /^RIFF.{4}WEBP/s.test(plain)) return 'picture';
  if (/^.{4}ftyp(hei|hev|mif1|msf1)/s.test(plain)) return 'heic';
  if (/^.{4}ftypavi[fs]/s.test(plain)) return 'picture';
  if (text.startsWith('<') && /<svg[\s>]/i.test(text)) return 'svg';
  if (text.startsWith('{')) {
    const format = /"format"\s*:\s*"([^"]*)"/.exec(text)?.[1] ?? '';
    if (format === SHAPES_FILE_FORMAT) return 'shapes';
    if (format.endsWith('-project') || /\.wcad$/i.test(file.name)) return 'design';
  }
  return SHAPE_FILE.test(file.name) ? 'model' : 'other';
}

/** What cameras and phones call a photo. */
const CAMERA = /^(img|image|e|dsc[fn]?|pxl|photo|foto|picture|screen|shot|screenshot|bildschirmfoto|at|um|am|pm)$/;

/** A name for the cookie: the file's own, unless it says nothing about the picture. */
export function pictureName(fileName: string): string {
  const name = cleanName(fileName.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' '));
  const words = name.toLowerCase().match(/\p{L}+/gu) ?? [];
  return words.every((w) => CAMERA.test(w)) || /^[0-9a-f]{8}( [0-9a-f]{4}){3} [0-9a-f]{12}$/i.test(name) ? 'My picture' : name;
}

/** The size a picture is traced at. Small ones stay as they are. */
export function tracedSize(width: number, height: number): [number, number] {
  const k = Math.min(1, LONGEST_DOTS / Math.max(width, height));
  return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
}

const UNREAD = {
  heic: 'This phone cannot read this photo here (it is a HEIC file). Take a screenshot of the photo, then choose the screenshot.',
  model: 'This is a 3D model, not a picture. Open it under Designs, with “Open a file”.',
  other: 'This file is not a picture. Choose a photo or a drawing.',
  picture: 'This picture could not be read. Take a screenshot of it, then choose the screenshot.',
};

/** The picture as the tracer takes it. Throws in plain words when it cannot be read. */
export async function readPicture(file: File): Promise<File> {
  const kind = await kindOf(file);
  if (kind === 'svg') return new File([file], file.name.replace(/(\.svg)?$/i, '.svg'), { type: 'image/svg+xml' });
  if (kind === 'model') throw new Error(UNREAD.model);
  if (kind === 'design' || kind === 'shapes' || kind === 'other') throw new Error(UNREAD.other);
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    // Safari reads HEIC by itself; other browsers do not.
    await img.decode().catch(() => { throw new Error(UNREAD[kind === 'heic' ? 'heic' : 'picture']); });
    const [width, height] = tracedSize(img.naturalWidth, img.naturalHeight);
    if (kind === 'png' && width === img.naturalWidth) return file;
    const canvas = Object.assign(document.createElement('canvas'), { width, height }), ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(UNREAD.picture);
    ctx.imageSmoothingQuality = 'high';
    // Drawn from an <img>, a photo is upright, whichever way the phone was held.
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    if (!blob) throw new Error(UNREAD.picture);
    return new File([blob], file.name.replace(/(\.[a-z0-9]{2,5})?$/i, '.png'), { type: 'image/png' });
  } finally {
    img.src = '';
    URL.revokeObjectURL(url);
  }
}

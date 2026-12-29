/**
 * A picture laid under a drawing, to draw over it (W-63). It is a help for the eye: never part of the cookie or
 * the solid, never in the saved file, and it does not leave this browser. The drawing keeps only its place and the
 * name of the picture, so undo steps stay small; the picture itself is here, and beside the drawing in the browser.
 */
import { featureDefaults } from '@charm-studio/defaults';

export interface Trace {
  /** The name of the picture, see `pictureOf`. */
  pic: string;
  /** High for each mm wide. */
  ratio: number;
  /** mm, and the middle of it. */
  wide: number;
  x: number;
  y: number;
  /** How strong it is shown, 0 to 1. */
  strength: number;
  hidden?: boolean;
}

const pictures = new Map<string, string>();
export const pictureOf = (pic: string): string | undefined => pictures.get(pic);
export function keepPicture(src: string, pic = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`): string {
  pictures.set(pic, src);
  return pic;
}

export const LEAST_WIDE = 1, MOST_WIDE = 10000, LEAST_STRENGTH = 0.1;

/** A place that was stored, or null when it makes no sense. Only a picture made by `readPicture` is shown. */
export function checkTrace(t: unknown, src: string): Trace | null {
  if (!t || typeof t !== 'object' || !src.startsWith('data:image/jpeg;base64,')) return null;
  const { pic, ratio, wide, x, y, strength, hidden } = t as Trace;
  if (typeof pic !== 'string' || ![ratio, wide, x, y, strength].every(Number.isFinite) || !(ratio > 0) || wide < LEAST_WIDE || wide > MOST_WIDE || strength < 0 || strength > 1) return null;
  return { pic, ratio, wide, x, y, strength, ...(hidden === true && { hidden }) };
}

export const isPicture = (f: File): boolean => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(f.name);

/** Read a picture and keep it, not larger than needed and on white paper: a drawing in black on nothing would not be seen on a dark page. */
export async function readPicture(file: File): Promise<{ pic: string; ratio: number }> {
  const { mostPx, quality, mostBytes } = featureDefaults.trace;
  if (file.size > mostBytes) throw new Error(`This picture is too large. It can have ${Math.round(mostBytes / 1e6)} MB at most.`);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('This file cannot be read as a picture. Use a PNG, JPEG or SVG file.'); });
    const w = img.naturalWidth || 300, h = img.naturalHeight || 150, svg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    const k = svg ? mostPx / Math.max(w, h) : Math.min(1, mostPx / Math.max(w, h));
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!;
    [canvas.width, canvas.height] = [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { pic: keepPicture(canvas.toDataURL('image/jpeg', quality)), ratio: h / w };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Its corners, mm, going round. */
export function cornersOfTrace({ x, y, wide, ratio }: Trace): Array<[number, number]> {
  const w = wide / 2, h = (wide * ratio) / 2;
  return [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]];
}

/** What the pointer has hold of: a corner by its number, or the picture itself. */
export type TraceGrip = 0 | 1 | 2 | 3 | 'all';
export function gripOf(t: Trace, m: readonly [number, number], far: number): TraceGrip | null {
  let best: TraceGrip | null = null;
  cornersOfTrace(t).forEach(([x, y], i) => { const d = Math.hypot(x - m[0], y - m[1]); if (d <= far) [best, far] = [i as TraceGrip, d]; });
  return best ?? (Math.abs(m[0] - t.x) <= t.wide / 2 && Math.abs(m[1] - t.y) <= (t.wide * t.ratio) / 2 ? 'all' : null);
}

/** Moved by its middle, or pulled at a corner: it keeps its proportions and the corner across stays. */
export function pulledTrace(t: Trace, grip: TraceGrip, dx: number, dy: number): Trace {
  if (grip === 'all') return { ...t, x: t.x + dx, y: t.y + dy };
  const all = cornersOfTrace(t), [cx, cy] = all[grip]!, [ox, oy] = all[(grip + 2) % 4]!, sx = Math.sign(cx - ox), sy = Math.sign(cy - oy);
  // Along the line from corner to corner.
  const w = t.wide, h = t.wide * t.ratio, k = (sx * (cx + dx - ox) * w + sy * (cy + dy - oy) * h) / (w * w + h * h);
  const wide = Math.min(MOST_WIDE, Math.max(LEAST_WIDE, w * k));
  return { ...t, wide, x: ox + (sx * wide) / 2, y: oy + (sy * wide * t.ratio) / 2 };
}

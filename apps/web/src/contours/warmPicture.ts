import type { Raster } from '@charm-studio/contours';

/** A small made-up face of thin lines: a ring, two eyes, a smile, a few hairs, a dot. It is traced, drawn as lines and widened like any picture of lines. */
export function warmPicture(size = 300): Raster {
  const data = new Uint8ClampedArray(size * size * 4).fill(255), pen = size / 260, turn = 2 * Math.PI;
  const dot = (x: number, y: number, r: number) => {
    for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if ((i - x) ** 2 + (j - y) ** 2 <= r * r) data.fill(30, 4 * (j * size + i), 4 * (j * size + i) + 3);
  };
  const arc = (x: number, y: number, r: number, from = 0, to = turn) => { for (let a = from; a <= to; a += 0.4 / (r * size)) dot((x + r * Math.cos(a)) * size, (y + r * Math.sin(a)) * size, pen); };
  arc(0.5, 0.5, 0.42);
  for (const x of [0.35, 0.65]) arc(x, 0.4, 0.05);
  for (const x of [0.25, 0.75]) arc(x, 0.6, 0.04);
  arc(0.5, 0.52, 0.2, 0.4, turn / 2 - 0.4);
  for (let i = 0; i < 6; i++) arc(0.3 + 0.08 * i, 0.2, 0.05, 0.5, 2.8);
  dot(0.5 * size, 0.52 * size, 0.02 * size);
  return { width: size, height: size, data };
}

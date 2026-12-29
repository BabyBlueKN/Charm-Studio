/** One picture of all plates with their names and parts, to keep the printed parts apart (W-83 d). */
import { downloadBytes } from '@charm-studio/io';
import { plateFromAbove, type PlatesShown } from './plates';

const WIDE = 300, PAD = 16, LINE = 18, MOST = 14;
/** What stands under a plate: each name once, with how many there are. */
export function partLines(names: readonly string[], most = MOST): string[] {
  const count = new Map<string, number>();
  // "Wheel 2" is the second print of "Wheel", when that is there too.
  for (const n of names) { const base = n.replace(/ \d+$/, ''), of = base !== n && names.includes(base) ? base : n; count.set(of, (count.get(of) ?? 0) + 1); }
  const lines = [...count].map(([n, c]) => (c > 1 ? `${c} × ${n}` : n));
  return lines.length > most ? [...lines.slice(0, most - 1), `and ${lines.length - most + 1} more`] : lines;
}
export async function savePlatesPicture(shown: PlatesShown, title: string): Promise<void> {
  const lines = shown.plates.map((p) => partLines(p.parts.map((q) => q.name))), across = Math.min(4, shown.plates.length), rows = Array.from({ length: Math.ceil(shown.plates.length / across) }, (_, r) => Math.max(...lines.slice(r * across, (r + 1) * across).map((l) => l.length))), high = (r: number): number => WIDE + PAD * 2 + LINE * (rows[r]! + 1.5);
  const c = document.createElement('canvas'), top = 44;
  c.width = across * (WIDE + PAD) + PAD;
  c.height = top + rows.reduce((n, _, r) => n + high(r), 0);
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1b2430'; g.font = '600 20px system-ui, sans-serif'; g.fillText(title, PAD, 30, c.width - 2 * PAD);
  let y = top;
  rows.forEach((_, r) => {
    shown.plates.slice(r * across, (r + 1) * across).forEach((p, k) => {
      const x = PAD + k * (WIDE + PAD), { widthMm, depthMm } = p.size ?? shown, { w, h, pixels } = plateFromAbove([...p.parts, ...p.pieces ?? []], widthMm, depthMm, WIDE), part = document.createElement('canvas');
      part.width = w; part.height = h;
      part.getContext('2d')!.putImageData(new ImageData(pixels, w, h), 0, 0);
      g.fillStyle = '#eef1f5'; g.fillRect(x, y, WIDE, WIDE);
      const scale = Math.min(WIDE / w, WIDE / h);
      g.drawImage(part, x + (WIDE - w * scale) / 2, y + (WIDE - h * scale) / 2, w * scale, h * scale);
      g.strokeStyle = '#9aa5b4'; g.strokeRect(x + 0.5, y + 0.5, WIDE - 1, WIDE - 1);
      g.fillStyle = '#1b2430'; g.font = '600 15px system-ui, sans-serif'; g.fillText(p.name, x, y + WIDE + LINE, WIDE);
      g.font = '14px system-ui, sans-serif';
      lines[r * across + k]!.forEach((t, i) => g.fillText(t, x, y + WIDE + LINE * (i + 2), WIDE));
    });
    y += high(r);
  });
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The picture could not be made.');
  downloadBytes(new Uint8Array(await blob.arrayBuffer()), `${title}, plates.png`, 'image/png');
}

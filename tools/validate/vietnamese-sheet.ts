/**
 * Renders a Vietnamese test sheet with the app's own text engine (HarfBuzz shaping → outlines),
 * so diacritic placement can be checked by eye: every precomposed letter, the same letters typed
 * as base + combining marks, and sample words. Usage: npx tsx tools/validate/vietnamese-sheet.ts <font.ttf> <out.svg>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { bounds } from '@charm-studio/contours';
import { defaultTextStyle, layoutText, loadFont, VIETNAMESE_LETTERS } from '@charm-studio/typography';

const [fontPath, out] = process.argv.slice(2);
if (!fontPath || !out) throw new Error('usage: vietnamese-sheet.ts <font.ttf> <out.svg>');
const font = loadFont(new Uint8Array(readFileSync(fontPath)));
const style = { ...defaultTextStyle(), align: 'left' as const, vAlign: 'baseline' as const, capHeightMm: 10 };
const lines: string[] = [];
for (let i = 0; i < VIETNAMESE_LETTERS.length; i += 24) lines.push(VIETNAMESE_LETTERS.slice(i, i + 24).join(' '));
const decomposed = lines.map((l) => l.normalize('NFD'));
const samples = ['Bánh quy bơ sữa ₫', 'Chúc mừng sinh nhật', 'Tiếng Việt: ỗ ữ ặ ẫ ợ', 'NGƯỜI ĐẸP Ở PHỐ HỘI'];
const rows = [...lines, '— NFD (base + combining marks) —', ...decomposed, '— words —', ...samples];
let y = 0;
const paths: string[] = [];
let maxX = 0;
for (const row of rows) {
  y -= 22;
  const l = layoutText(font, row, style);
  const b = bounds(l.regions);
  if (b) maxX = Math.max(maxX, b.max[0]);
  const d = l.regions
    .flatMap((r) => [r.outer, ...r.holes])
    .map((ring) => ring.map(([x, py], i) => `${i ? 'L' : 'M'}${(x + 5).toFixed(2)},${(-(py + y)).toFixed(2)}`).join('') + 'Z')
    .join('');
  paths.push(`<path d="${d}"/>`);
  if (l.issues.length) console.log(row.slice(0, 20), l.issues.map((i) => i.code).join(','));
}
const W = maxX + 10, H = -y + 12;
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" width="${(W * 4).toFixed(0)}" height="${(H * 4).toFixed(0)}"><rect width="100%" height="100%" fill="#fff"/><g fill="#111" fill-rule="nonzero">${paths.join('')}</g></svg>`);
console.log(`wrote ${out}: ${rows.length} rows, ${font.info.family}`);

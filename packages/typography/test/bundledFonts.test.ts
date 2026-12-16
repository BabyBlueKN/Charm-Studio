/** Every bundled font draws real letters, has all Vietnamese letters, and ships its licence. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultTextSpec } from '@charm-studio/document';
import { loadFont, textArtwork, vietnameseGaps } from '../src/index';

const dir = 'apps/web/public/fonts/';
const registry = readFileSync('apps/web/src/text/fonts.ts', 'utf8');
const bundled = [...registry.matchAll(/id: '([\w-]+)'.*fonts\/([\w./-]+\.ttf)`(?:, weight: (\d+))?/g)].map((m) => ({ id: m[1]!, file: m[2]!, weight: m[3] ? Number(m[3]) : undefined }));

describe('bundled fonts', () => {
  it('the list is found', () => expect(bundled.length).toBe(10));
  it.each(bundled)('$id', ({ file, weight }) => {
    const bytes = new Uint8Array(readFileSync(dir + file));
    const font = loadFont(bytes, weight);
    expect(vietnameseGaps(font)).toEqual([]);
    const folder = dir + file.split('/')[0];
    expect(existsSync(`${folder}/OFL.txt`) || existsSync(`${folder}/LICENSE`)).toBe(true);
    const r = textArtwork(font, defaultTextSpec('Bánh quy Mia'));

    expect(r.regions.length).toBeGreaterThan(4); // script fonts join their letters
    if (weight) expect(textArtwork(loadFont(bytes, 400), defaultTextSpec('Bánh quy Mia'), { check: false }).widthMm).not.toBeCloseTo(r.widthMm, 2);
  });
  // Sharp corners are not thin strokes: only the script font really has hairlines at these sizes.
  it.each(bundled)('$id is warned about only when its strokes are thin', ({ id, file, weight }) => {
    const font = loadFont(new Uint8Array(readFileSync(dir + file)), weight);
    for (const capHeightMm of [8, 10, 14]) {
      const r = textArtwork(font, { ...defaultTextSpec('Chúc mừng Mia'), capHeightMm });
      expect(r.notes.some((n) => n.code === 'text-thin-strokes'), `${capHeightMm} mm`).toBe(id === 'but-lua');
    }
    expect(textArtwork(font, { ...defaultTextSpec('Mia'), capHeightMm: 2 }).thinnestMm).not.toBeNull();
  }, 60_000);
});

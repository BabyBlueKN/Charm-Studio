/**
 * Font loading (HarfBuzz). A font is identified by the SHA-256 of its bytes; metrics are read
 * from the font itself. Missing characters are reported, never replaced by another font.
 */
import * as hb from 'harfbuzzjs';
import { textDefaults } from '@charm-studio/defaults';

export interface FontInfo {
  family: string;
  style: string;
  /** Full name and version strings from the font's name table (for the UI and licence notes). */
  fullName: string;
  version: string;
  copyright: string;
  license: string;
  upem: number;
  /** Capital height in font units, and where it came from. */
  capHeight: number;
  capHeightSource: 'os2' | 'measured-H';
  xHeight: number | null;
  ascender: number;
  descender: number;
  lineGap: number;
  glyphCount: number;
  /** Unicode code points the font maps (cmap). */
  unicodeCount: number;
  italicAngle: number;
}

export interface TypeFont {
  readonly info: FontInfo;
  readonly hbFont: hb.Font;
  readonly hbFace: hb.Face;
  /** True if the font maps this code point. */
  has(codePoint: number): boolean;
}

export class FontError extends Error {}

/** Every Vietnamese letter (both cases): base letters, the five tones, and the đ. */
export const VIETNAMESE_LETTERS = (() => {
  const vowels = ['a', 'ă', 'â', 'e', 'ê', 'i', 'o', 'ô', 'ơ', 'u', 'ư', 'y'];
  const tones = ['̀', '́', '̃', '̉', '̣'];
  const out = new Set<string>();
  for (const v of vowels) {
    out.add(v.normalize('NFC'));
    for (const t of tones) out.add((v + t).normalize('NFC'));
  }
  out.add('đ');
  const lower = [...out];
  for (const c of lower) out.add(c.toUpperCase());
  return [...out].sort();
})();

const SFNT = new Set([0x00010000, 0x4f54544f /* OTTO */, 0x74727565 /* true */, 0x74746366 /* ttcf */]);

/** Reject anything that is not an uncompressed TrueType/OpenType font before handing it to HarfBuzz. */
export function sniffFont(bytes: Uint8Array): 'sfnt' | 'woff' | 'woff2' | 'unknown' {
  if (bytes.length < 12) return 'unknown';
  const tag = ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
  if (SFNT.has(tag)) return 'sfnt';
  if (tag === 0x774f4646) return 'woff';
  if (tag === 0x774f4632) return 'woff2';
  return 'unknown';
}

function nameOf(face: hb.Face, id: number): string {
  try {
    return face.getName(id, 'en') || face.getName(id, '') || '';
  } catch {
    return '';
  }
}

/** `weight`: for a font file that holds every weight (a variable font), the one to draw, for example 700 for bold. */
export function loadFont(bytes: Uint8Array, weight?: number): TypeFont {
  if (bytes.length > textDefaults.limits.maxFontBytes) throw new FontError(`The font file is larger than ${textDefaults.limits.maxFontBytes / 1e6} MB.`);
  const kind = sniffFont(bytes);
  if (kind === 'woff' || kind === 'woff2') throw new FontError('WOFF/WOFF2 fonts must be decompressed to TTF or OTF first.');
  if (kind !== 'sfnt') throw new FontError('This is not a TrueType or OpenType font file.');
  const face = new hb.Face(new hb.Blob(bytes));
  if (!face.upem || face.upem < 16) throw new FontError('The font has no valid units-per-em value.');
  const font = new hb.Font(face);
  if (weight !== undefined) font.setVariations([new hb.Variation('wght', weight)]);
  const unicodes = face.collectUnicodes();
  if (unicodes.length === 0) throw new FontError('The font maps no characters.');
  const set = new Set(unicodes);
  const ext = font.hExtents();
  const metric = (t: number) => {
    const v = font.getMetricPosition(t as hb.MetricsTag);
    return v === undefined || v <= 0 ? null : v;
  };
  let capHeight = metric(hb.MetricsTag.CAP_HEIGHT);
  let capHeightSource: FontInfo['capHeightSource'] = 'os2';
  if (capHeight === null) {
    // Fallback: the top of the capital H (or I, E, T) outline.
    for (const c of 'HIET') {
      const g = font.nominalGlyph(c.codePointAt(0)!);
      const e = g !== undefined ? font.glyphExtents(g) : undefined;
      if (e && e.yBearing > 0) {
        capHeight = e.yBearing;
        capHeightSource = 'measured-H';
        break;
      }
    }
  }
  if (capHeight === null) throw new FontError('The font has no capital-height metric and no capital H to measure.');
  const info: FontInfo = {
    family: nameOf(face, 16) || nameOf(face, 1) || 'Unnamed font',
    style: nameOf(face, 17) || nameOf(face, 2) || 'Regular',
    fullName: nameOf(face, 4),
    version: nameOf(face, 5),
    copyright: nameOf(face, 0),
    license: nameOf(face, 13),
    upem: face.upem,
    capHeight,
    capHeightSource,
    xHeight: metric(hb.MetricsTag.X_HEIGHT),
    ascender: ext.ascender,
    descender: ext.descender,
    lineGap: ext.lineGap,
    glyphCount: countGlyphs(face),
    unicodeCount: unicodes.length,
    italicAngle: 0,
  };
  return { info, hbFont: font, hbFace: face, has: (cp) => set.has(cp) };
}

function countGlyphs(face: hb.Face): number {
  const maxp = face.referenceTable('maxp');
  return maxp && maxp.length >= 6 ? (maxp[4]! << 8) | maxp[5]! : 0;
}

/** Characters of `text` (NFC, excluding whitespace and controls) that the font does not have. */
export function missingCharacters(font: TypeFont, text: string): string[] {
  const missing = new Set<string>();
  for (const ch of text.normalize('NFC')) {
    if (/\s/u.test(ch)) continue;
    const cp = ch.codePointAt(0)!;
    if (cp < 0x20) continue;
    if (!font.has(cp)) {
      // A precomposed letter the font lacks can still be drawn from base + combining mark.
      const parts = [...ch.normalize('NFD')];
      if (parts.length > 1 && parts.every((p) => font.has(p.codePointAt(0)!))) continue;
      missing.add(ch);
    }
  }
  return [...missing];
}

/** Vietnamese coverage: letters the font cannot draw (empty = full coverage). */
export const vietnameseGaps = (font: TypeFont) => missingCharacters(font, VIETNAMESE_LETTERS.join('') + '₫');

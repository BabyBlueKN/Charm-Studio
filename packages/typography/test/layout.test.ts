import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { bounds, countHoles, regionArea, validateRegions, type Region } from '@charm-studio/contours';
import { defaultTextStyle, layoutText, loadFont, missingCharacters, sniffFont, vietnameseGaps, VIETNAMESE_LETTERS, type TextStyle } from '../src';

const require = createRequire(import.meta.url);
const dejavu = loadFont(new Uint8Array(readFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'))));
const style = (o: Partial<TextStyle> = {}): TextStyle => ({ ...defaultTextStyle(), align: 'left', vAlign: 'baseline', ...o });
const box = (rs: Region[]) => bounds(rs)!;
const area = (rs: Region[]) => rs.reduce((s, g) => s + regionArea(g), 0);

describe('font loading', () => {
  it('reads metrics and refuses non-fonts', () => {
    expect(dejavu.info.family).toBe('DejaVu Sans');
    expect(dejavu.info.upem).toBe(2048);
    expect(dejavu.info.capHeight).toBe(1493); // no OS/2 cap height: measured top of "H"
    expect(dejavu.info.capHeightSource).toBe('measured-H');
    expect(() => loadFont(new Uint8Array(100))).toThrow(/not a TrueType/);
    expect(sniffFont(new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('woff2');
    expect(() => loadFont(new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0, 0, 0, 0, 0, 0, 0]))).toThrow(/WOFF/);
  });

  it('covers every Vietnamese letter (146: 12 vowels × 6 tones and đ, both cases) and reports missing characters', () => {
    expect(VIETNAMESE_LETTERS.length).toBe(146);
    expect(vietnameseGaps(dejavu)).toEqual([]);
    expect(missingCharacters(dejavu, 'A中B')).toEqual(['中']);
  });
});

describe('layout', () => {
  it('capital H is exactly 10 mm tall at the default size; non-default 7.5 mm too', () => {
    for (const cap of [10, 7.5]) {
      const r = layoutText(dejavu, 'H', style({ capHeightMm: cap }));
      const b = box(r.regions);
      expect(b.min[1]).toBeCloseTo(0, 9);
      expect(b.max[1]).toBeCloseTo(cap, 9);
      expect(validateRegions(r.regions).valid).toBe(true);
    }
  });

  it('lowercase scales with the font; descenders go below the baseline; accents above the cap height', () => {
    const x = box(layoutText(dejavu, 'x', style()).regions);
    expect(x.max[1]).toBeCloseTo((1120 / 1493) * 10, 3); // Clipper grid 0.0001 mm // DejaVu x-height 1120 units
    expect(box(layoutText(dejavu, 'g', style()).regions).min[1]).toBeLessThan(-1);
    const e = layoutText(dejavu, 'Ệ', style());
    const b = box(e.regions);
    expect(b.max[1]).toBeGreaterThan(10.5); // circumflex above the cap
    expect(b.min[1]).toBeLessThan(-0.5); // dot below the baseline
    // Base letter and the two marks stay separate shapes (nothing merged or dropped).
    expect(e.regions.length).toBe(3);
  });

  it('decomposed input (base + combining marks) shapes like the precomposed letter', () => {
    const a = layoutText(dejavu, 'Việt', style());
    const d = layoutText(dejavu, 'Việt', style());
    expect(area(d.regions)).toBeCloseTo(area(a.regions), 4);
    expect(box(d.regions).max[0]).toBeCloseTo(box(a.regions).max[0], 4);
  });

  it('kerning tightens "AV"; letter spacing adds exactly per gap', () => {
    const w = (o: Partial<TextStyle>) => layoutText(dejavu, 'AV', style(o)).lineLengthMm;
    expect(w({ kerning: true })).toBeLessThan(w({ kerning: false }) - 0.1);
    const base = layoutText(dejavu, 'HHH', style()).lineLengthMm;
    expect(layoutText(dejavu, 'HHH', style({ letterSpacingMm: 1.25 })).lineLengthMm).toBeCloseTo(base + 2 * 1.25, 9);
  });

  it('multiple lines: baseline distance = font line height × spacing; alignment and middle', () => {
    const lh = ((1901 + 483) / 1493) * 10; // ascender − descender, DejaVu
    const two = layoutText(dejavu, 'H\nH', style({ lineSpacing: 1.5 }));
    expect(box(two.regions).min[1]).toBeCloseTo(-1.5 * lh, 3);
    const c = layoutText(dejavu, 'HH\nH', style({ align: 'center', vAlign: 'middle' }));
    const b = box(c.regions);
    expect(b.max[1]).toBeCloseTo(-b.min[1], 3);
    const right = box(layoutText(dejavu, 'HHHH\nH', style({ align: 'right' })).regions);
    expect(right.max[0]).toBeLessThanOrEqual(0.001);
  });

  it('italic slants by the angle; bold grows outlines and warns when it closes counters', () => {
    const up = box(layoutText(dejavu, 'I', style()).regions);
    const it12 = box(layoutText(dejavu, 'I', style({ italic: true, italicDeg: 12 })).regions);
    expect(it12.max[0] - up.max[0]).toBeCloseTo(10 * Math.tan((12 * Math.PI) / 180), 3);
    const b = layoutText(dejavu, 'H', style({ boldMm: 0.3 }));
    expect(box(b.regions).max[1]).toBeCloseTo(10.3, 3);
    const e = layoutText(dejavu, 'e', style({ boldMm: 1.5 }));
    expect(countHoles(e.regions)).toBe(0);
    expect(e.issues.some((i) => i.code === 'text-bold-closed')).toBe(true);
  });

  it('arc text: the first baseline lies on the circle; up and down; by angle', () => {
    const R = 30;
    const flat = layoutText(dejavu, 'HHHHHH', style({ align: 'center' }));
    const arc = layoutText(dejavu, 'HHHHHH', style({ align: 'center', curve: { ...defaultTextStyle().curve, mode: 'arc', radiusMm: R } }));
    expect(validateRegions(arc.regions).valid).toBe(true);
    expect(arc.curveRadiusMm).toBe(R);
    // Area is close to the flat area (letters bend, they are not scaled): within 1 %.
    expect(area(arc.regions) / area(flat.regions)).toBeGreaterThan(0.99);
    expect(area(arc.regions) / area(flat.regions)).toBeLessThan(1.01);
    const span = (r: Region[]) => box(r).max[1] - box(r).min[1];
    expect(span(arc.regions)).toBeGreaterThan(span(flat.regions) + 1); // bent
    const byAngle = layoutText(dejavu, 'HHHHHH', style({ align: 'center', curve: { ...defaultTextStyle().curve, mode: 'arc', by: 'angle', angleDeg: 90 } }));
    expect(byAngle.curveRadiusMm).toBeCloseTo(flat.lineLengthMm / (Math.PI / 2) - 5, 9); // neutral line at half the cap height
    const down = layoutText(dejavu, 'HHHHHH', style({ align: 'center', curve: { ...defaultTextStyle().curve, mode: 'arc', direction: 'down', radiusMm: R } }));
    expect(validateRegions(down.regions).valid).toBe(true);
  });

  it('circle and ellipse text; too long text on a small circle warns', () => {
    const c = layoutText(dejavu, 'VIỆT NAM VIỆT NAM', style({ align: 'center', curve: { ...defaultTextStyle().curve, mode: 'circle', radiusMm: 30 } }));
    expect(validateRegions(c.regions).valid).toBe(true);
    const tight = layoutText(dejavu, 'VIỆT NAM VIỆT NAM VIỆT NAM', style({ curve: { ...defaultTextStyle().curve, mode: 'circle', radiusMm: 10 } }));
    expect(tight.issues.some((i) => i.code === 'text-curve-overlap')).toBe(true);
    const e = layoutText(dejavu, 'Chúc mừng', style({ align: 'center', curve: { ...defaultTextStyle().curve, mode: 'ellipse', rxMm: 40, ryMm: 25 } }));
    expect(validateRegions(e.regions).valid).toBe(true);
    expect(e.regions.length).toBeGreaterThan(5);
  });

  it('clusters: each grapheme keeps its own placed outlines, in text order, for straight and curved text', () => {
    const inside = (g: Region[], p: [number, number]) => g.some((r) => bounds([r])!.min[0] <= p[0] + 1e-3 && p[0] - 1e-3 <= bounds([r])!.max[0] && bounds([r])!.min[1] <= p[1] + 1e-3 && p[1] - 1e-3 <= bounds([r])!.max[1]);
    for (const curve of [{ mode: 'none' as const }, { mode: 'arc' as const, radiusMm: 30 }]) {
      const s = style({ capHeightMm: 8, curve: { ...defaultTextStyle().curve, ...curve } });
      const t = layoutText(dejavu, 'Hiế\nA', s);
      expect(t.clusters.map((c) => c.text)).toEqual(['H', 'i', 'ế', 'A']);
      expect(t.clusters.map((c) => c.line)).toEqual([0, 0, 0, 1]);
      expect(t.clusters[1]!.rings.length).toBeGreaterThanOrEqual(2); // stem and dot
      expect(t.clusters[2]!.rings.length).toBeGreaterThanOrEqual(3); // e, circumflex, acute
      // Every cluster ring lies on the final outlines (same placement as regions).
      for (const c of t.clusters) for (const r of c.rings) expect(inside(t.regions, r[0]!)).toBe(true);
    }
    // Decomposed input forms one cluster with its marks.
    expect(layoutText(dejavu, 'e\u0302\u0301', style()).clusters.map((c) => c.text)).toEqual(['ế']);
    expect(layoutText(dejavu, '', style()).clusters).toEqual([]);
  });

  it('missing glyphs are reported and left out, never substituted', () => {
    const r = layoutText(dejavu, 'A中', style()); // DejaVu has no CJK
    expect(r.issues[0]!.code).toBe('text-missing-glyphs');
    expect(r.issues[0]!.message).toContain('中');
    expect(r.regions.length).toBe(1); // only the "A" (one region with its counter as a hole)
    expect(countHoles(r.regions)).toBe(1);
  });
});

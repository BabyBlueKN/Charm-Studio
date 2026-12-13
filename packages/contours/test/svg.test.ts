import { describe, expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { bounds, countHoles, defaultContourOptions, importSvg, importSvgArtwork, SvgError, totalArea, type ContourOptions, type SvgOptions } from '../src/index';

const svgOpts = (o: Partial<SvgOptions> = {}): SvgOptions => ({
  flatteningMm: contourDefaults.svgFlatteningMm,
  targetLongestMm: null,
  threshold: null,
  invert: false,
  removeBackground: true,
  limits: contourDefaults.limits,
  ...o,
});
const native = (o: Partial<ContourOptions> = {}): ContourOptions => ({ ...defaultContourOptions(), size: { mode: 'native' }, noiseAreaMm2: 0, ...o });
const doc = (body: string, attrs = 'width="100mm" height="100mm" viewBox="0 0 100 100"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;

describe('SVG geometry is kept as drawn, in physical units', () => {
  it('a 10 × 20 mm rectangle in a millimetre document is exactly 10 × 20 mm', () => {
    const a = importSvgArtwork(doc('<rect x="5" y="7" width="10" height="20"/>'), native());
    // Geometry is quantised to 1e-4 mm by the boolean engine, far inside the ±0.01 mm tolerance.
    expect(Math.abs(a.widthMm - 10)).toBeLessThan(1e-4);
    expect(Math.abs(a.heightMm - 20)).toBeLessThan(1e-4);
    expect(totalArea(a.detail)).toBeCloseTo(200, 3);
    expect(a.detail[0]!.outer).toHaveLength(4); // straight edges are not resampled
  });

  it('units: a 1 in × 72 pt document with a viewBox maps user units to millimetres', () => {
    const r = importSvg(doc('<rect width="50" height="50"/>', 'width="1in" height="72pt" viewBox="0 0 100 100"'), svgOpts());
    const b = bounds(r.silhouette)!;
    expect(b.max[0] - b.min[0]).toBeCloseTo(12.7, 4);
    expect(r.physicalSize).toBe(true);
  });

  it('a circle is flattened to within 0.005 mm: vertices on the circle, chords no deeper than the tolerance', () => {
    const a = importSvgArtwork(doc('<circle cx="50" cy="50" r="20"/>'), native());
    const ring = a.detail[0]!.outer;
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = ring[i]!, [x2, y2] = ring[(i + 1) % ring.length]!;
      expect(Math.abs(Math.hypot(x, y) - 20)).toBeLessThan(2e-4);
      expect(20 - Math.hypot((x + x2) / 2, (y + y2) / 2)).toBeLessThan(0.005 + 2e-4);
    }
    // An inscribed polygon with sagitta s loses about 4s/3r of the area.
    expect(Math.abs(totalArea(a.detail) - Math.PI * 400) / (Math.PI * 400)).toBeLessThan((4 / 3) * (0.005 / 20) * 1.1);
  });

  it('arcs, cubic and quadratic curves, relative commands and implicit repeats', () => {
    // Half disk of radius 10 drawn with an arc, then a closed quadratic/cubic shape.
    const half = importSvgArtwork(doc('<path d="M10 50 a10 10 0 0 1 20 0 z"/>'), native());
    expect(Math.abs(totalArea(half.detail) / ((Math.PI * 100) / 2) - 1)).toBeLessThan((4 / 3) * (0.005 / 10) * 1.1);
    const shape = importSvgArtwork(doc('<path d="M0,0 L10,0 10,10 0,10z m20 0 h10 v10 h-10 z"/>'), native());
    expect(shape.stats.regions).toBe(2);
    expect(totalArea(shape.detail)).toBeCloseTo(200, 3);
    // Cubic approximating a quarter circle (kappa) closes to the right area.
    const k = 0.5522847498 * 10;
    const quarter = importSvgArtwork(doc(`<path d="M0 0 L10 0 C10 ${k} ${k} 10 0 10 Z"/>`), native());
    expect(totalArea(quarter.detail)).toBeCloseTo((Math.PI * 100) / 4, 1);
    const q = importSvgArtwork(doc('<path d="M0 0 Q5 10 10 0 Z"/>'), native());
    expect(Math.abs(totalArea(q.detail) / ((2 / 3) * 10 * 5) - 1)).toBeLessThan(2e-3); // chords inside the curve, sagitta ≤ 0.005 mm
  });

  it('fill-rule: nested squares drawn the same way round have a hole only under even-odd', () => {
    const sq = 'M10 10 H90 V90 H10 Z M30 30 H70 V70 H30 Z';
    const nz = importSvgArtwork(doc(`<path d="${sq}"/>`), native());
    const eo = importSvgArtwork(doc(`<path fill-rule="evenodd" d="${sq}"/>`), native());
    expect(countHoles(nz.detail)).toBe(0);
    expect(countHoles(eo.detail)).toBe(1);
  });

  it('transforms: rotate, scale and nested groups', () => {
    const a = importSvgArtwork(doc('<g transform="translate(50 50)"><g transform="rotate(90) scale(2 1)"><rect x="-5" y="-5" width="10" height="10"/></g></g>'), native());
    expect(a.widthMm).toBeCloseTo(10, 3);
    expect(a.heightMm).toBeCloseTo(20, 3);
  });

  it('strokes become outlines with their width, caps and joins', () => {
    const butt = importSvgArtwork(doc('<line x1="10" y1="50" x2="40" y2="50" stroke="black" stroke-width="2"/>'), native());
    expect(totalArea(butt.detail)).toBeCloseTo(60, 3);
    const round = importSvgArtwork(doc('<line x1="10" y1="50" x2="40" y2="50" stroke="black" stroke-width="2" stroke-linecap="round"/>'), native());
    expect(totalArea(round.detail)).toBeCloseTo(60 + Math.PI, 1);
    // A stroked, unfilled square is a frame with a hole.
    const frame = importSvgArtwork(doc('<rect x="10" y="10" width="20" height="20" fill="none" stroke="#000" stroke-width="2"/>'), native());
    expect(countHoles(frame.detail)).toBe(1);
    expect(totalArea(frame.detail)).toBeCloseTo(22 * 22 - 18 * 18, 3);
  });

  it('painting order: a white shape on top erases the black under it; the silhouette keeps the footprint', () => {
    const a = importSvgArtwork(doc('<circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="10" fill="white"/>'), native());
    expect(countHoles(a.detail)).toBe(1);
    expect(Math.abs(totalArea(a.detail) / (Math.PI * 800) - 1)).toBeLessThan(5e-4);
    expect(countHoles(a.silhouette)).toBe(0);
    expect(Math.abs(totalArea(a.silhouette) / (Math.PI * 900) - 1)).toBeLessThan(5e-4);
    // Inverted, the white disk is the detail.
    const inv = importSvgArtwork(doc('<circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="10" fill="white"/>'), native({ invert: true }));
    expect(Math.abs(totalArea(inv.detail) / (Math.PI * 100) - 1)).toBeLessThan((4 / 3) * (0.005 / 10) * 1.1);
  });

  it('a full-page background rectangle is removed', () => {
    const a = importSvgArtwork(doc('<rect width="100" height="100" fill="#fff"/><rect x="10" y="10" width="5" height="5"/>'), native());
    expect(a.widthMm).toBeCloseTo(5, 3);
    expect(a.issues.some((i) => i.code === 'svg-background')).toBe(true);
  });

  it('CSS classes, style attributes, inheritance, opacity and display:none', () => {
    const a = importSvgArtwork(
      doc(`<style>.ink{fill:#111} #gone{display:none} rect.light{fill:white}</style>
        <g fill="black"><rect class="ink" x="0" y="0" width="10" height="10"/>
        <rect id="gone" x="20" y="0" width="10" height="10"/>
        <rect style="fill-opacity:0" x="40" y="0" width="10" height="10"/>
        <rect x="60" y="0" width="10" height="10"/></g>`),
      native(),
    );
    expect(a.stats.regions).toBe(2);
    expect(totalArea(a.detail)).toBeCloseTo(200, 3);
  });

  it('use and symbol instantiate referenced geometry', () => {
    const a = importSvgArtwork(doc('<defs><rect id="r" width="5" height="5"/></defs><use href="#r" x="10"/><use xlink:href="#r" x="30"/>'), native());
    expect(a.stats.regions).toBe(2);
  });

  it('fit sizing: the longest side becomes 65 mm, aspect kept', () => {
    const a = importSvgArtwork(doc('<rect width="40" height="10"/>', 'viewBox="0 0 100 100"'), { ...defaultContourOptions() });
    expect(a.widthMm).toBeCloseTo(65, 6);
    expect(a.heightMm).toBeCloseTo(16.25, 3);
  });

  it('reports ignored text, embedded images and clipping', () => {
    const a = importSvgArtwork(doc('<rect width="5" height="5" clip-path="url(#c)"/><text>Hi</text><image href="x.png"/>'), native());
    const codes = a.issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['svg-text', 'svg-image', 'svg-clip']));
  });
});

describe('hostile and malformed SVG input', () => {
  it('rejects custom entities (entity expansion attacks)', () => {
    const bomb = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;">]><svg>&b;</svg>`;
    expect(() => importSvg(bomb, svgOpts())).toThrow(SvgError);
    expect(() => importSvg('<svg><desc>&nbsp;</desc></svg>', svgOpts())).toThrow(/entity/);
  });
  it('accepts a plain public DOCTYPE, as written by drawing programs', () => {
    const t = `<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg width="10mm" height="10mm" viewBox="0 0 10 10"><rect width="4" height="4"/></svg>`;
    expect(totalArea(importSvg(t, svgOpts()).detail)).toBeCloseTo(16, 3);
  });
  it('rejects malformed XML, non-SVG files, and files over the element limit', () => {
    expect(() => importSvg('<svg><g></svg>', svgOpts())).toThrow(/does not match|never closed/);
    expect(() => importSvg('<html></html>', svgOpts())).toThrow(/not an SVG/);
    const many = `<svg>${'<rect width="1" height="1"/>'.repeat(60)}</svg>`;
    expect(() => importSvg(many, svgOpts({ limits: { ...contourDefaults.limits, maxSvgElements: 50 } }))).toThrow(/more than 50/);
  });
  it('a reference cycle through <use> is stopped', () => {
    const t = '<svg><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g></svg>';
    expect(() => importSvg(t, svgOpts())).toThrow(/too deeply|cycle|too many/);
  });
  it('broken path data draws up to the error and warns', () => {
    const r = importSvg(doc('<path d="M0 0 L10 0 L10 10 Z M 20 20 L oops"/>'), svgOpts());
    expect(totalArea(r.detail)).toBeCloseTo(50, 3);
    expect(r.issues.some((i) => i.code === 'svg-path')).toBe(true);
  });
  it('an empty drawing is an error, not an empty success', () => {
    const r = importSvg(doc(''), svgOpts());
    expect(r.issues.some((i) => i.severity === 'error')).toBe(true);
  });
});

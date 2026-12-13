/**
 * Text layout: HarfBuzz shaping (kerning, marks, cursive joins and ligatures as the font defines
 * them) → glyph outlines in millimetres, sized so capital letters are exactly `capHeightMm` tall
 * → optional slant, curve and bold → clean regions (Clipper2 union, non-zero fill).
 * Coordinates: x right, y up, millimetres; the first baseline is y = 0 before alignment.
 */
import * as hb from 'harfbuzzjs';
import { textDefaults } from '@charm-studio/defaults';
import { bounds as regionBounds, countHoles, FillRule, offset, ringsToRegions, type Bounds2, type Issue, type Region, type Ring, type Vec2 } from '@charm-studio/contours';
import { missingCharacters, type TypeFont } from './font';

export type TextAlign = 'left' | 'center' | 'right';
export type TextVAlign = 'top' | 'middle' | 'bottom' | 'baseline';
export type CurveMode = 'none' | 'arc' | 'circle' | 'ellipse';

export interface TextCurve {
  mode: CurveMode;
  /** 'up': letters stand on the outside of the curve (a smile turned over); 'down': along the inside. */
  direction: 'up' | 'down';
  /** Arc only: set the curvature by radius, or by the angle the first line spans. */
  by: 'radius' | 'angle';
  /** Radius of the first baseline (arc, circle). */
  radiusMm: number;
  angleDeg: number;
  /** Ellipse semi-axes of the first baseline. */
  rxMm: number;
  ryMm: number;
}

export interface TextStyle {
  capHeightMm: number;
  letterSpacingMm: number;
  lineSpacing: number;
  kerning: boolean;
  boldMm: number;
  italic: boolean;
  italicDeg: number;
  align: TextAlign;
  vAlign: TextVAlign;
  curve: TextCurve;
}

export interface TextLayout {
  regions: Region[];
  /** Ink bounds of the result (mm), or null for empty text. */
  inkBounds: Bounds2 | null;
  /** Font units → mm. */
  scale: number;
  lineCount: number;
  /** Length of the longest line along its baseline (mm). */
  lineLengthMm: number;
  /** Radius actually used for arc/circle text (mm), when curved. */
  curveRadiusMm: number | null;
  issues: Issue[];
  /**
   * Each grapheme cluster's own outlines, placed exactly like `regions` but before boldness and
   * before the union (so touching letters stay apart). In text order, lines included; a base
   * letter and its combining marks are one cluster. For glyph identity only, not for geometry.
   */
  clusters: TextCluster[];
}

export interface TextCluster {
  /** The characters of the cluster (NFC). */
  text: string;
  line: number;
  rings: Ring[];
}

export const defaultCurve = (): TextCurve => ({ mode: 'none', direction: 'up', by: 'radius', radiusMm: textDefaults.curveRadiusMm, angleDeg: 120, rxMm: 40, ryMm: 25 });

export const defaultTextStyle = (): TextStyle => ({
  capHeightMm: textDefaults.capHeightMm,
  letterSpacingMm: textDefaults.letterSpacingMm,
  lineSpacing: textDefaults.lineSpacing,
  kerning: textDefaults.kerning,
  boldMm: textDefaults.boldMm,
  italic: false,
  italicDeg: textDefaults.italicDeg,
  align: 'center',
  vAlign: 'middle',
  curve: defaultCurve(),
});

/** Flatten one glyph's outline (font units) into rings in mm, placed with origin `ox, oy` (units). */
function glyphRings(font: TypeFont, gid: number, ox: number, oy: number, k: number, tolMm: number, out: Ring[]): void {
  const tol = tolMm / k; // in font units
  let ring: Ring = [];
  let cx = 0, cy = 0;
  const push = (x: number, y: number) => ring.push([(ox + x) * k, (oy + y) * k]);
  const close = () => {
    if (ring.length >= 3) {
      const a = ring[0]!, b = ring[ring.length - 1]!;
      if (a[0] === b[0] && a[1] === b[1]) ring.pop();
      if (ring.length >= 3) out.push(ring);
    }
    ring = [];
  };
  for (const c of font.hbFont.glyphToJson(gid)) {
    const v = c.values;
    switch (c.type) {
      case 'M':
        close();
        cx = v[0]!; cy = v[1]!;
        push(cx, cy);
        break;
      case 'L':
        cx = v[0]!; cy = v[1]!;
        push(cx, cy);
        break;
      case 'Q': {
        const [x1, y1, x2, y2] = v as [number, number, number, number];
        // Chord error of n segments ≤ |P0 − 2P1 + P2| / (4n²).
        const d = Math.hypot(cx - 2 * x1 + x2, cy - 2 * y1 + y2);
        const n = Math.max(1, Math.ceil(Math.sqrt(d / (4 * tol))));
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          push(u * u * cx + 2 * u * t * x1 + t * t * x2, u * u * cy + 2 * u * t * y1 + t * t * y2);
        }
        cx = x2; cy = y2;
        break;
      }
      case 'C': {
        const [x1, y1, x2, y2, x3, y3] = v as [number, number, number, number, number, number];
        const m = Math.max(Math.hypot(cx - 2 * x1 + x2, cy - 2 * y1 + y2), Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3));
        const n = Math.max(1, Math.ceil(Math.sqrt((3 * m) / (4 * tol))));
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          const a = u * u * u, b = 3 * u * u * t, c2 = 3 * u * t * t, d = t * t * t;
          push(a * cx + b * x1 + c2 * x2 + d * x3, a * cy + b * y1 + c2 * y2 + d * y3);
        }
        cx = x3; cy = y3;
        break;
      }
      case 'Z':
        close();
        break;
    }
  }
  close();
}

/** Split every edge longer than `maxLen`, so a later warp stays within tolerance. */
function densify(rings: Ring[], maxLen: number): Ring[] {
  return rings.map((r) => {
    const out: Ring = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      out.push(a);
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxLen);
      for (let j = 1; j < n; j++) out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
    }
    return out;
  });
}

/** Closed ellipse polyline from the top (or bottom), clockwise for 'up' and counter-clockwise for 'down'. */
function ellipsePath(rx: number, ry: number, dir: 'up' | 'down', tolMm: number): Vec2[] {
  const rMax = Math.max(rx, ry);
  const n = Math.max(64, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - tolMm / rMax))));
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    // Clockwise from the top: (sin t, cos t); counter-clockwise from the bottom: (sin t, −cos t).
    pts.push(dir === 'up' ? [rx * Math.sin(t), ry * Math.cos(t)] : [rx * Math.sin(t), -ry * Math.cos(t)]);
  }
  return pts;
}

/** Map (x along, y left-normal) onto a closed polyline, x measured from its first point. */
function pathWarp(path: Vec2[]): { warp: (p: Vec2) => Vec2; length: number } {
  const n = path.length;
  const cum = [0];
  for (let i = 0; i < n; i++) {
    const a = path[i]!, b = path[(i + 1) % n]!;
    cum.push(cum[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const L = cum[n]!;
  // Vertex normals (left of travel), averaged from the two adjacent edges.
  const edgeN = path.map((a, i) => {
    const b = path[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] as Vec2;
  });
  const vN = path.map((_, i) => {
    const p = edgeN[(i - 1 + n) % n]!, q = edgeN[i]!;
    const x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1;
    return [x / l, y / l] as Vec2;
  });
  const warp = ([x, y]: Vec2): Vec2 => {
    let s = x % L;
    if (s < 0) s += L;
    let lo = 0, hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid]! <= s) lo = mid;
      else hi = mid;
    }
    const t = (s - cum[lo]!) / (cum[lo + 1]! - cum[lo]! || 1);
    const a = path[lo]!, b = path[(lo + 1) % n]!;
    const na = vN[lo]!, nb = vN[(lo + 1) % n]!;
    const nx = na[0] + (nb[0] - na[0]) * t, ny = na[1] + (nb[1] - na[1]) * t, nl = Math.hypot(nx, ny) || 1;
    return [a[0] + (b[0] - a[0]) * t + (nx / nl) * y, a[1] + (b[1] - a[1]) * t + (ny / nl) * y];
  };
  return { warp, length: L };
}

export function layoutText(font: TypeFont, text: string, style: TextStyle, tolMm: number = textDefaults.flatteningMm): TextLayout {
  const issues: Issue[] = [];
  const t = text.normalize('NFC').replace(/\r\n?/g, '\n');
  if ([...t].length > textDefaults.limits.maxChars) throw new Error(`Text is limited to ${textDefaults.limits.maxChars} characters.`);
  const lines = t.split('\n');
  if (lines.length > textDefaults.limits.maxLines) throw new Error(`Text is limited to ${textDefaults.limits.maxLines} lines.`);
  if (!(style.capHeightMm > 0)) throw new Error('The letter height must be greater than 0.');
  const missing = missingCharacters(font, t);
  if (missing.length)
    issues.push({ severity: 'warning', code: 'text-missing-glyphs', message: `${font.info.family} has no letters for: ${missing.join(' ')}. They are left out; no other font is substituted.` });

  const fi = font.info;
  const k = style.capHeightMm / fi.capHeight;
  const spacingU = style.letterSpacingMm / k;
  const lineH = (fi.ascender - fi.descender + fi.lineGap) * style.lineSpacing;
  const features = [new hb.Feature('kern', style.kerning ? 1 : 0)];

  // Shape each line; record rings per line so lines can be aligned afterwards.
  const lineRings: Ring[][] = [];
  const lineWidths: number[] = [];
  // Cluster of each ring, in the order rings are produced (lines in order).
  const ringCluster: number[] = [];
  const clusterText: { text: string; line: number }[] = [];
  lines.forEach((line, li) => {
    const rings: Ring[] = [];
    let pen = 0;
    if (line.length) {
      const buf = new hb.Buffer();
      buf.addText(line);
      buf.guessSegmentProperties();
      hb.shape(font.hbFont, buf, features);
      const glyphs = buf.getGlyphInfosAndPositions();
      const starts = [...new Set(glyphs.map((g) => g.cluster))].sort((a, b) => a - b);
      const first = clusterText.length;
      starts.forEach((c, i) => clusterText.push({ text: line.slice(c, starts[i + 1] ?? line.length), line: li }));
      let lastCluster = -1;
      glyphs.forEach((g, gi) => {
        // Letter spacing goes between clusters (a base letter and its marks move together).
        if (gi > 0 && g.cluster !== lastCluster) pen += spacingU;
        lastCluster = g.cluster;
        const before = rings.length;
        if (g.codepoint !== 0) glyphRings(font, g.codepoint, pen + (g.xOffset ?? 0), -li * lineH + (g.yOffset ?? 0), k, tolMm, rings);
        for (let r = before; r < rings.length; r++) ringCluster.push(first + starts.indexOf(g.cluster));
        pen += g.xAdvance ?? 0;
      });
    }
    lineRings.push(rings);
    lineWidths.push(pen * k);
  });

  // Horizontal alignment per line.
  const align = (w: number) => (style.align === 'left' ? 0 : style.align === 'right' ? -w : -w / 2);
  let rings: Ring[] = [];
  lineRings.forEach((rs, i) => {
    const dx = align(lineWidths[i]!);
    for (const r of rs) rings.push(r.map(([x, y]) => [x + dx, y] as Vec2));
  });

  // Slant (synthetic italic) about each baseline: x' = x + y·tan θ.
  if (style.italic && style.italicDeg !== 0) {
    const sh = Math.tan((style.italicDeg * Math.PI) / 180);
    rings = rings.map((r) => r.map(([x, y]) => [x + y * sh, y] as Vec2));
  }

  const firstWidth = lineWidths[0] ?? 0;
  let curveRadius: number | null = null;
  const c = style.curve;
  if (c.mode !== 'none' && rings.length) {
    // Reference line: the first baseline (y = 0), centred on x = 0 for any alignment of line 1.
    const x0 = align(firstWidth) + firstWidth / 2;
    let warp: (p: Vec2) => Vec2;
    let minR: number;
    // The neutral (undistorted) line is half the capital height above the baseline: letters keep
    // their length there, are slightly narrower at the baseline and wider at the top (outside of an
    // 'up' curve), so cursive joins stay connected and the letter size is kept on average.
    const up = c.direction === 'up';
    const h = style.capHeightMm / 2;
    if (c.mode === 'ellipse') {
      if (!(c.rxMm > 0 && c.ryMm > 0)) throw new Error('Ellipse radii must be greater than 0.');
      const nrx = up ? c.rxMm + h : c.rxMm - h, nry = up ? c.ryMm + h : c.ryMm - h;
      if (!(nrx > 0 && nry > 0)) throw new Error('The ellipse is too small for the letter height.');
      const pw = pathWarp(ellipsePath(nrx, nry, c.direction, tolMm));
      if (firstWidth > pw.length) issues.push({ severity: 'warning', code: 'text-curve-overlap', message: `The text (${firstWidth.toFixed(1)} mm) is longer than the ellipse (${pw.length.toFixed(1)} mm); its ends overlap.` });
      warp = ([x, y]) => pw.warp([x - x0, y - h]);
      minR = Math.min(c.rxMm, c.ryMm) ** 2 / Math.max(c.rxMm, c.ryMm);
    } else {
      let R = c.radiusMm;
      if (c.mode === 'arc' && c.by === 'angle') {
        if (!(c.angleDeg > 0 && c.angleDeg <= 360)) throw new Error('The arc angle must be between 0 and 360°.');
        const Rn = firstWidth / ((c.angleDeg * Math.PI) / 180);
        R = up ? Rn - h : Rn + h;
      }
      if (!(R > 0)) throw new Error('The curve radius must be greater than 0.');
      const Rn = up ? R + h : R - h;
      if (!(Rn > 0)) throw new Error(`The radius must be larger than half the letter height (${h} mm) for text along the inside of a curve.`);
      curveRadius = R;
      if (firstWidth > 2 * Math.PI * Rn)
        issues.push({ severity: 'warning', code: 'text-curve-overlap', message: `The text (${firstWidth.toFixed(1)} mm) is longer than the circle (${(2 * Math.PI * Rn).toFixed(1)} mm); its ends overlap. Use a larger radius.` });
      warp = ([x, y]) => {
        const th = (x - x0) / Rn;
        const r = up ? R + y : R - y;
        return up ? [r * Math.sin(th), r * Math.cos(th) - R] : [r * Math.sin(th), R - r * Math.cos(th)];
      };
      minR = R;
    }
    let maxDepth = 0;
    for (const r of rings) for (const p of r) maxDepth = Math.max(maxDepth, Math.abs(p[1]));
    if (c.direction === 'down' || c.mode === 'ellipse') {
      if (maxDepth >= minR) issues.push({ severity: 'warning', code: 'text-curve-tight', message: `The curve is too tight for ${style.capHeightMm} mm letters: letters closer to the centre than the radius fold over. Use a larger radius.` });
    }
    // Keep warped chords within the flattening tolerance: sagitta of a chord = len² / (8·r).
    const maxLen = Math.min(1, Math.sqrt(8 * tolMm * Math.max(0.5, minR - maxDepth)));
    rings = densify(rings, maxLen).map((r) => r.map(warp));
  }

  let regions = rings.length ? ringsToRegions(rings, FillRule.NonZero) : [];
  if (c.mode !== 'none' && regions.length) {
    // Curved text is positioned by its ink: centred on the origin.
    const b = regionBounds(regions)!;
    const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
    regions = regions.map((g) => ({ outer: g.outer.map(([x, y]) => [x - cx, y - cy] as Vec2), holes: g.holes.map((h) => h.map(([x, y]) => [x - cx, y - cy] as Vec2)) }));
    rings = rings.map((r) => r.map(([x, y]) => [x - cx, y - cy] as Vec2));
  } else if (regions.length) {
    // Vertical alignment of the block: top = first cap line, bottom = last baseline.
    const capTop = style.capHeightMm;
    const lastBase = -(lines.length - 1) * lineH * k;
    const dy = style.vAlign === 'top' ? -capTop : style.vAlign === 'bottom' ? -lastBase : style.vAlign === 'middle' ? -(capTop + lastBase) / 2 : 0;
    if (dy !== 0) {
      regions = regions.map((g) => ({ outer: g.outer.map(([x, y]) => [x, y + dy] as Vec2), holes: g.holes.map((h) => h.map(([x, y]) => [x, y + dy] as Vec2)) }));
      rings = rings.map((r) => r.map(([x, y]) => [x, y + dy] as Vec2));
    }
  }
  const clusters: TextCluster[] = clusterText.map((t) => ({ ...t, rings: [] }));
  rings.forEach((r, i) => clusters[ringCluster[i]!]!.rings.push(r));

  if (style.boldMm > 0 && regions.length) {
    const before = countHoles(regions);
    regions = offset(regions, style.boldMm, tolMm);
    const after = countHoles(regions);
    if (after < before)
      issues.push({ severity: 'warning', code: 'text-bold-closed', message: `Boldness ${style.boldMm} mm closed ${before - after} letter counter${before - after > 1 ? 's' : ''} (for example inside "e" or "o"). Use less boldness, or rely on minimum-stroke thickening instead.` });
  } else if (style.boldMm < 0) {
    throw new Error('Boldness cannot be negative.');
  }

  if (!regions.length && t.trim().length) issues.push({ severity: 'warning', code: 'text-empty', message: 'The text produced no letter shapes.' });
  return {
    regions,
    inkBounds: regions.length ? regionBounds(regions) : null,
    scale: k,
    lineCount: lines.length,
    lineLengthMm: Math.max(0, ...lineWidths),
    curveRadiusMm: curveRadius,
    issues,
    clusters,
  };
}

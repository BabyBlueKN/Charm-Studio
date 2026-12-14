/**
 * Text (spec §12) and stamp backing shapes (spec §13) in the document. The text settings stay
 * the truth; the outlines generated from them are stored next to them (so a project opens and
 * builds even where its font is not installed), and are regenerated whenever a setting changes.
 */
import { backingDefaults, contourDefaults, textDefaults } from '@charm-studio/defaults';
import type { ProfileRegion } from './profile';

export interface TextCurveSettings {
  mode: 'none' | 'arc' | 'circle' | 'ellipse';
  direction: 'up' | 'down';
  by: 'radius' | 'angle';
  radiusMm: number;
  angleDeg: number;
  rxMm: number;
  ryMm: number;
}

export interface TextSpec {
  content: string;
  /** Font identity (bundled id, or "user:" + SHA-256 of the file) and its family name for messages. */
  fontId: string;
  fontName: string;
  capHeightMm: number;
  letterSpacingMm: number;
  lineSpacing: number;
  kerning: boolean;
  boldMm: number;
  italic: boolean;
  italicDeg: number;
  align: 'left' | 'center' | 'right';
  vAlign: 'top' | 'middle' | 'bottom' | 'baseline';
  curve: TextCurveSettings;
  /** Manufacturing: grow strokes thinner than the minimum (separate from typographic boldness). */
  thicken: { enabled: boolean; minStrokeMm: number; minGapMm: number };
}

/** Messages from the last text generation (missing letters, closed counters, curve overlap…). */
export interface TextNote {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
}

export interface BackingSettings {
  shape: 'auto' | 'pill' | 'rectangle' | 'square' | 'roundedRect' | 'circle' | 'ellipse' | 'star' | 'cloud' | 'heart' | 'custom';
  sizing: 'auto' | 'manual';
  widthMm: number;
  heightMm: number;
  cornerRadiusMm: number;
  starPoints: number;
  starInnerRatio: number;
  custom: ProfileRegion[] | null;
}

export const BACKING_SHAPE_NAMES: Record<BackingSettings['shape'], string> = {
  auto: 'Follows the design',
  pill: 'Pill',
  rectangle: 'Rectangle',
  square: 'Square',
  roundedRect: 'Rounded rectangle',
  circle: 'Circle',
  ellipse: 'Ellipse',
  star: 'Star',
  cloud: 'Cloud',
  heart: 'Heart',
  custom: 'Custom shape',
};

export function defaultTextSpec(content = 'Text', fontId: string = textDefaults.defaultFontId, fontName: string = textDefaults.fontFamily): TextSpec {
  return {
    content,
    fontId,
    fontName,
    capHeightMm: textDefaults.capHeightMm,
    letterSpacingMm: textDefaults.letterSpacingMm,
    lineSpacing: textDefaults.lineSpacing,
    kerning: textDefaults.kerning,
    boldMm: textDefaults.boldMm,
    italic: false,
    italicDeg: textDefaults.italicDeg,
    align: 'center',
    vAlign: 'middle',
    curve: { mode: 'none', direction: 'up', by: 'radius', radiusMm: textDefaults.curveRadiusMm, angleDeg: 120, rxMm: 40, ryMm: 25 },
    thicken: { enabled: false, minStrokeMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm },
  };
}

export function defaultBackingSettings(): BackingSettings {
  const b = backingDefaults;
  return { shape: b.shape, sizing: b.sizing, widthMm: b.widthMm, heightMm: b.heightMm, cornerRadiusMm: b.cornerRadiusMm, starPoints: b.starPoints, starInnerRatio: b.starInnerRatio, custom: null };
}

/**
 * The backing settings that schema 4 gave stamps saved before backings existed. Fixed values, not
 * the current defaults: changing a default later must not change what an old file means.
 */
export function schema4BackingSettings(): BackingSettings {
  return { shape: 'auto', sizing: 'auto', widthMm: 60, heightMm: 40, cornerRadiusMm: 4, starPoints: 5, starInnerRatio: 0.55, custom: null };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const inRange = (v: unknown, lo: number, hi: number) => num(v) && v >= lo && v <= hi;
const oneOf = <T extends string>(v: unknown, xs: readonly T[]): v is T => typeof v === 'string' && (xs as readonly string[]).includes(v);

export function validateTextSpec(t: unknown): string | null {
  if (typeof t !== 'object' || t === null) return 'Text settings are missing';
  const v = t as Record<string, unknown>;
  if (typeof v.content !== 'string') return 'The text is missing';
  if ([...v.content].length > textDefaults.limits.maxChars) return `Text is limited to ${textDefaults.limits.maxChars} characters`;
  if (v.content.split('\n').length > textDefaults.limits.maxLines) return `Text is limited to ${textDefaults.limits.maxLines} lines`;
  if (typeof v.fontId !== 'string' || v.fontId.length < 1 || v.fontId.length > 100) return 'The font is invalid';
  if (typeof v.fontName !== 'string' || v.fontName.length > 200) return 'The font name is invalid';
  if (!inRange(v.capHeightMm, 0.5, 500)) return 'Letter height must be between 0.5 and 500 mm';
  if (!inRange(v.letterSpacingMm, -50, 200)) return 'Letter spacing must be between −50 and 200 mm';
  if (!inRange(v.lineSpacing, 0.3, 10)) return 'Line spacing must be between 0.3 and 10';
  if (typeof v.kerning !== 'boolean' || typeof v.italic !== 'boolean') return 'Text settings are invalid';
  if (!inRange(v.boldMm, 0, 10)) return 'Boldness must be between 0 and 10 mm';
  if (!inRange(v.italicDeg, -45, 45)) return 'Slant must be between −45° and 45°';
  if (!oneOf(v.align, ['left', 'center', 'right'] as const) || !oneOf(v.vAlign, ['top', 'middle', 'bottom', 'baseline'] as const)) return 'Text alignment is invalid';
  const c = v.curve as Record<string, unknown> | null;
  if (typeof c !== 'object' || c === null) return 'Text curve settings are missing';
  if (!oneOf(c.mode, ['none', 'arc', 'circle', 'ellipse'] as const) || !oneOf(c.direction, ['up', 'down'] as const) || !oneOf(c.by, ['radius', 'angle'] as const)) return 'Text curve settings are invalid';
  if (!inRange(c.radiusMm, 1, 5000)) return 'Curve radius must be between 1 and 5000 mm';
  if (!inRange(c.angleDeg, 1, 360)) return 'Curve angle must be between 1° and 360°';
  if (!inRange(c.rxMm, 1, 5000) || !inRange(c.ryMm, 1, 5000)) return 'Ellipse radii must be between 1 and 5000 mm';
  const th = v.thicken as Record<string, unknown> | null;
  if (typeof th !== 'object' || th === null || typeof th.enabled !== 'boolean') return 'Stroke thickening settings are invalid';
  if (!inRange(th.minStrokeMm, 0.1, 10) || !inRange(th.minGapMm, 0, 10)) return 'Minimum stroke and gap must be between 0.1 and 10 mm';
  return null;
}

export function validateTextNotes(n: unknown): string | null {
  if (!Array.isArray(n) || n.length > 50) return 'Text notes are invalid';
  for (const x of n) {
    if (typeof x !== 'object' || x === null) return 'Text notes are invalid';
    const v = x as Record<string, unknown>;
    if (!oneOf(v.severity, ['info', 'warning', 'error'] as const) || typeof v.code !== 'string' || v.code.length > 60 || typeof v.message !== 'string' || v.message.length > 1000) return 'Text notes are invalid';
  }
  return null;
}

export function validateBackingSettings(b: unknown, validateRegions: (r: unknown) => string | null): string | null {
  if (typeof b !== 'object' || b === null) return 'Backing settings are missing';
  const v = b as Record<string, unknown>;
  if (!oneOf(v.shape, Object.keys(BACKING_SHAPE_NAMES) as BackingSettings['shape'][])) return 'Backing shape is invalid';
  if (!oneOf(v.sizing, ['auto', 'manual'] as const)) return 'Backing sizing is invalid';
  if (!inRange(v.widthMm, 1, 2000) || !inRange(v.heightMm, 1, 2000)) return 'Backing width and height must be between 1 and 2000 mm';
  if (!inRange(v.cornerRadiusMm, 0, 500)) return 'Corner radius must be between 0 and 500 mm';
  if (!(num(v.starPoints) && Number.isInteger(v.starPoints) && v.starPoints >= 3 && v.starPoints <= 24)) return 'A star needs 3 to 24 points';
  if (!inRange(v.starInnerRatio, 0.1, 0.95)) return 'Star inner ratio must be between 0.1 and 0.95';
  if (v.custom !== null) {
    const e = validateRegions(v.custom);
    if (e) return `Custom backing: ${e}`;
  }
  if (v.shape === 'custom' && v.custom === null) return 'The custom backing shape has no outline';
  return null;
}

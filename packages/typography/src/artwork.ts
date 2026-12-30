/**
 * Text → outlines ready for the CAD: layout, then a printability check of the strokes, and
 * (only when asked) minimum-stroke thickening. Typographic boldness and this thickening are
 * separate settings. Thickening is opt-in for text: on script faces it can only reach the
 * minimum by filling the letters in, so the default is to warn and offer a larger letter height.
 */
import { textDefaults } from '@charm-studio/defaults';
import { analyzeWidths, bounds, cornerTips, thicken, typicalWidth, type Issue, type Region } from '@charm-studio/contours';
import type { TypeFont } from './font';
import { layoutText, type TextStyle } from './layout';

/** The document's text settings (structurally the same as @charm-studio/document's TextSpec). */
export interface TextSettings extends TextStyle {
  content: string;
  thicken: { enabled: boolean; minStrokeMm: number; minGapMm: number };
}

export interface TextArtwork {
  regions: Region[];
  notes: Issue[];
  /** Ink size of the result (mm). */
  widthMm: number;
  heightMm: number;
  /** Thinnest stroke below the minimum (mm), or null when every stroke is wide enough / not checked. */
  thinnestMm: number | null;
  /** Thin strokes were made thicker. */
  grown: boolean;
  /** Capital height at which the thinnest stroke would reach the minimum (rounded up to 0.5 mm). */
  suggestCapHeightMm: number | null;
}

export interface TextArtworkOptions {
  /** Run the stroke check and (if enabled) thickening. false = shaped letters only (fast preview). */
  check?: boolean;
  stepMm?: number;
}

/** Strokes of the letters thinner than the minimum. The sharp corners of thick letters are not strokes. */
function thinStrokes(rs: Region[], m: TextSettings['thicken']): { thin: Region[]; minWidthMm: number | null } {
  const all = analyzeWidths(rs, { minFeatureWidthMm: m.minStrokeMm, minGapMm: m.minGapMm }).thin;
  const tips = new Set(cornerTips(rs, all, m.minStrokeMm));
  const thin = all.filter((g) => !tips.has(g));
  return { thin, minWidthMm: thin.length ? Math.min(...thin.map(typicalWidth)) : null };
}

export function textArtwork(font: TypeFont, t: TextSettings, o: TextArtworkOptions = {}): TextArtwork {
  const check = o.check ?? true;
  const layout = layoutText(font, t.content, t);
  let regions = layout.regions;
  const notes: Issue[] = [...layout.issues];
  let thinnestMm: number | null = null, grown = false;
  if (check && regions.length) {
    const b = bounds(regions)!;
    const longestMm = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]);
    const a = thinStrokes(regions, t.thicken);
    thinnestMm = a.minWidthMm;
    if (t.thicken.enabled && a.thin.length) {
      const r = thicken(regions, { minFeatureWidthMm: t.thicken.minStrokeMm, minGapMm: t.thicken.minGapMm, stepMm: o.stepMm ?? textDefaults.thickenStepMm, longestMm });
      regions = r.regions;
      grown = true;
      notes.push(...r.issues);
      thinnestMm = r.remainingThin.length ? thinStrokes(regions, t.thicken).minWidthMm : null;
    } else if (a.thin.length && a.minWidthMm !== null) {
      notes.push({
        severity: 'warning',
        code: 'text-thin-strokes',
        message: `${a.thin.length} stroke${a.thin.length === 1 ? ' is' : 's are'} thinner than ${fmt(t.thicken.minStrokeMm)} mm (thinnest about ${fmt(a.minWidthMm)} mm) and may not print or press cleanly at this size.`,
      });
    }
  }
  const suggestCapHeightMm = thinnestMm && thinnestMm > 0 ? Math.ceil(((t.capHeightMm * t.thicken.minStrokeMm) / thinnestMm) * 2) / 2 : null;
  const b = regions.length ? bounds(regions)! : null;
  return { regions, notes, widthMm: b ? b.max[0] - b.min[0] : 0, heightMm: b ? b.max[1] - b.min[1] : 0, thinnestMm, grown, suggestCapHeightMm };
}

const fmt = (x: number) => (Math.round(x * 100) / 100).toString();

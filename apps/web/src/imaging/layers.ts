/**
 * Offline conversion: colour segmentation → per-colour tracing with the shared contours pipeline →
 * a schema 12 ReliefArtwork draft with fresh persistent IDs. Every layer is mapped into one common
 * millimetre frame (readable orientation, Y up, centred), so layers stay registered. Treatment
 * values come from @charm-studio/defaults `reliefTargets`; nothing is hard-coded here.
 *
 * The draft is a proposal: the caller shows it, the user corrects it, and only then is it committed
 * with commitRelief. Geometry is the deterministic trace, never an AI redraw.
 */
import { newId } from '@charm-studio/core';
import { defaultContourOptions, traceRaster, type ContourOptions, type Issue, type Region, type Vec2 } from '@charm-studio/contours';
import { reliefTargets, stampDefaults } from '@charm-studio/defaults';
import { validateRelief, type ReliefArtwork, type ReliefContour, type ReliefEntity, type Treatment } from '@charm-studio/document';
import { labelMask, type Segmentation } from './segment';

/** What a colour layer becomes. 'skip' leaves it out of the draft entirely (e.g. shading). */
export type LayerRole = 'primary' | 'transfer' | 'excluded' | 'skip';

export interface LayerPlan {
  label: number;
  role: LayerRole;
  /** Untrusted display label (user or AI), e.g. "button". */
  name?: string;
}

export interface ConversionOptions {
  /** Longest side of the whole artwork, mm. */
  longestMm: number;
  smoothing: number;
  /** Simplification tolerance and smallest kept area, in mm / mm² at the final size. */
  simplifyMm: number;
  noiseAreaMm2: number;
}

export function defaultConversionOptions(): ConversionOptions {
  const c = defaultContourOptions();
  return { longestMm: c.size.mode === 'fit' ? c.size.longestMm : stampDefaults.nominalLongestMm, smoothing: c.smoothing, simplifyMm: c.simplifyMm, noiseAreaMm2: c.noiseAreaMm2 };
}

export interface ConversionResult {
  artwork: ReliefArtwork | null;
  /** Entities per palette label, for linking the palette UI to tree selections. */
  entitiesByLabel: Map<number, string[]>;
  /** Millimetres per source pixel of the common frame. */
  mmPerPx: number;
  issues: Issue[];
}

/** Treatments a draft starts with, from the shared defaults (experimental targets, see RELIEF_HANDOFF). */
export function defaultTreatments(): { primary: Treatment; transfer: Treatment } {
  const { primaryMm, transferMm, crownMm, draftDeg } = reliefTargets;
  return {
    primary: { id: newId('t'), mode: 'raised', heightMm: primaryMm, crownMm, draftDeg },
    transfer: { id: newId('t'), mode: 'hollow', heightMm: transferMm, crownMm, draftDeg },
  };
}

const contour = (ring: readonly Vec2[]): ReliefContour => ({ id: newId('c'), segments: ring.map((p) => ({ id: newId('s'), start: [p[0], p[1]] })) });

export function convertLayers(seg: Segmentation, plan: readonly LayerPlan[], o: ConversionOptions = defaultConversionOptions()): ConversionResult {
  const issues: Issue[] = [];
  const entitiesByLabel = new Map<number, string[]>();
  const used = plan.filter((l) => l.role !== 'skip');
  const empty = (message: string): ConversionResult => ({ artwork: null, entitiesByLabel, mmPerPx: 0, issues: [...issues, { severity: 'error', code: 'empty', message }] });
  if (!used.length) return empty('Choose at least one colour to convert.');
  if (!Number.isFinite(o.longestMm) || !(o.longestMm > 0)) throw new Error('The artwork size must be positive');
  // Common frame: bounding box of every converted pixel.
  const want = new Set(used.map((l) => l.label));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let p = 0; p < seg.labels.length; p++) {
    if (!want.has(seg.labels[p]!)) continue;
    const x = p % seg.width, y = (p - x) / seg.width;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
  }
  if (x0 === Infinity) return empty('The chosen colours have no pixels.');
  const s = o.longestMm / Math.max(x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const t = defaultTreatments();
  const treatments = [t.primary];
  if (want.size !== used.length) throw new Error('Choose one treatment per colour.');
  const entities: ReliefEntity[] = [];
  for (const layer of used) {
    const colour = seg.palette.find((e) => e.label === layer.label);
    if (!colour) { issues.push({ severity: 'warning', code: 'unknown-colour', message: `Colour ${layer.label} no longer exists; skipped.` }); continue; }
    // Trace at 1 px = 1 unit; tolerances scaled back to pixels so they mean mm at the final size.
    const opts: ContourOptions = { ...defaultContourOptions(), background: 'none', threshold: 128, invert: false, smoothing: o.smoothing,
      simplifyMm: o.simplifyMm / s, noiseAreaMm2: o.noiseAreaMm2 / (s * s), size: { mode: 'native' } };
    const a = traceRaster(labelMask(seg, [layer.label]), opts);
    for (const i of a.issues) if (i.code !== 'empty') issues.push({ ...i, message: `${colour.hex}: ${i.message}` });
    const [ox, oy] = a.pixelOrigin ?? [0, 0];
    const toCommon = ([x, y]: Vec2): Vec2 => [(x / a.scale[0] + ox - cx) * s, -(-y / a.scale[1] + oy - cy) * s];
    const treatment = layer.role === 'transfer' ? { ...t.transfer, id: newId('t'),
      transfer: { floorMm: 0 as const, fillThicknessMm: t.transfer.heightMm, colour: colour.hex } } : t.primary;
    if (treatment !== t.primary) treatments.push(treatment);
    const ids: string[] = [];
    for (const g of a.detail as Region[]) {
      const e: ReliefEntity = {
        id: newId('e'), treatmentId: treatment.id,
        source: { origin: 'trace', colour: colour.hex, ...(layer.name ? { label: layer.name.slice(0, 256) } : {}) },
        outer: contour(g.outer.map(toCommon)), holes: g.holes.map((h) => contour(h.map(toCommon))),
      };
      if (layer.role === 'excluded') e.excluded = true;
      entities.push(e); ids.push(e.id);
    }
    entitiesByLabel.set(layer.label, ids);
  }
  if (!entities.length) return empty('Nothing was traced from the chosen colours.');
  const artwork: ReliefArtwork = { version: 1, treatments, entities };
  const invalid = validateRelief(artwork);
  if (invalid.length) return { artwork: null, entitiesByLabel, mmPerPx: s, issues: [...issues, { severity: 'error', code: 'too-complex',
    message: `The traced draft is not valid for the relief editor (${entities.length} features). Merge colours, raise simplification or the speck size.` }] };
  return { artwork, entitiesByLabel, mmPerPx: s, issues };
}

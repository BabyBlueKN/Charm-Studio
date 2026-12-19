/**
 * From a picture to cookie artwork, shared by the picture page and the shape page's ready-made
 * designs, so the same picture gives the same set from either: trace, thicken, and solve the size
 * on the finished stamp. Runs in the artwork and kernel workers.
 */
import { contourDefaults, stampDefaults, studioDefaults, setPartDefaults, handleSizes } from '@charm-studio/defaults';
import { solveSize, type FinishedSize } from '@charm-studio/kernel/browser';
import { stampSettingsForMount, type CutterSettings, type HandleMount, type StampSettings } from '@charm-studio/document';
import type { AreaEdit, ContourOptions } from '@charm-studio/contours';
import type { ContourClient, ProcessResult } from '../contours/client';
import { kernel } from '../state/app';

export type Use = 'detail' | 'silhouette';
/** What the artwork becomes: a cookie set (stamp + cutter + handle) or a plain extruded outline. */
export type Create = 'deboss' | 'emboss' | 'outline';

export interface ArtworkSettings {
  background: ContourOptions['background'];
  autoThreshold: boolean;
  threshold: number;
  invert: boolean;
  smoothing: number;
  noiseAreaMm2: number;
  keepAspect: boolean;
  basis: 'stamp' | 'bore';
  longestMm: number;
  widthMm: number;
  heightMm: number;
  minFeatureWidthMm: number;
  minGapMm: number;
  autoThicken: boolean;
  /** Leave out the parts that stay thinner than the minimum width (off by default: it removes artwork). */
  removeThin: boolean;
  extraOutlineMm: number;
  extrudeMm: number;
  use: Use;
  create: Create;
  withCutter: boolean;
  withHandle: boolean;
  /** The hole for a handle in the back of the stamp. */
  withHole: boolean;
  /** With a handle: the V7.1 twist lock (true) or the R23.3-P1 pin handle. */
  withLock: boolean;
  /** Diameter of the handle and its hole. */
  handleSizeMm: number;
}

export function initialSettings(): ArtworkSettings {
  const d = contourDefaults;
  return {
    background: 'auto',
    autoThreshold: d.threshold === null,
    threshold: d.threshold ?? 128,
    invert: false,
    smoothing: d.smoothing,
    noiseAreaMm2: d.noiseAreaMm2,
    keepAspect: true,
    basis: 'stamp',
    longestMm: studioDefaults.stampFootprintMm,
    widthMm: d.targetLongestMm,
    heightMm: d.targetLongestMm,
    minFeatureWidthMm: d.minFeatureWidthMm,
    minGapMm: d.minGapMm,
    autoThicken: true,
    removeThin: false,
    extraOutlineMm: 0,
    extrudeMm: stampDefaults.debossing.detailHeightMm,
    use: 'detail',
    create: 'deboss',
    withCutter: true,
    withHole: setPartDefaults.hole,
    withHandle: setPartDefaults.handle,
    withLock: setPartDefaults.lock,
    handleSizeMm: handleSizes.standard,
  };
}

/** Settings that only "All tools" shows. Used to say so when simple mode hides a changed one. */
const TECHNICAL = ['background', 'autoThreshold', 'threshold', 'invert', 'smoothing', 'noiseAreaMm2', 'keepAspect', 'basis', 'minFeatureWidthMm', 'minGapMm', 'autoThicken', 'extraOutlineMm', 'use'] as const;
export function technicalChanged(s: ArtworkSettings): boolean {
  const d = initialSettings();
  return s.create === 'outline' || TECHNICAL.some((k) => s[k] !== d[k]);
}

export const mountOf = (hole: boolean, lock: boolean): HandleMount => (!hole ? 'none' : lock ? 'lock' : 'pin');

export function toOptions(s: ArtworkSettings): ContourOptions {
  const d = contourDefaults;
  return {
    background: s.background,
    backgroundTolerance: d.backgroundTolerance,
    alphaThreshold: d.alphaThreshold,
    threshold: s.autoThreshold ? null : s.threshold,
    invert: s.invert,
    smoothing: s.smoothing,
    cornerAngleDeg: d.cornerAngleDeg,
    simplifyMm: d.simplifyMm,
    noiseAreaMm2: s.noiseAreaMm2,
    size: s.keepAspect ? { mode: 'fit', longestMm: s.longestMm } : { mode: 'box', widthMm: s.widthMm, heightMm: s.heightMm },
  };
}

export interface ProcessArtwork {
  client: ContourClient;
  settings: ArtworkSettings;
  edits?: AreaEdit[];
  /** An existing stamp's own settings, when its picture is replaced: the size shown is the size it will have. */
  stampSettings?: StampSettings;
  cutterSettings?: CutterSettings;
  basis?: 'stamp' | 'bore';
  /** False once a newer request took over; the work then stops and null is returned. */
  live: () => boolean;
  /** The plain trace, within about a second, before thickening and sizing. */
  onQuick?: (r: ProcessResult) => void;
  /** Each sizing trial, so a failure can still show the last outline. */
  onTrial?: (r: ProcessResult) => void;
}

export async function processArtwork({ client, settings: s, edits = [], stampSettings, cutterSettings, basis = s.basis, live, onQuick, onTrial }: ProcessArtwork): Promise<{ result: ProcessResult; size: FinishedSize | null } | null> {
  const trace = (longestMm: number, traceOnly = false) => client.process({ ...toOptions({ ...s, longestMm }), edits }, {
    minFeatureWidthMm: s.minFeatureWidthMm,
    minGapMm: s.minGapMm,
    autoThicken: s.autoThicken,
    removeThin: s.removeThin,
    extraOutlineMm: s.extraOutlineMm,
    stepMm: contourDefaults.thickenStepMm,
    traceOnly,
  });
  // Thickening a detailed picture takes seconds (twice when the size is solved): show the
  // plain trace first, marked as updating, so the outline appears within about a second.
  if (s.autoThicken || s.extraOutlineMm > 0) {
    const quick = await trace(s.longestMm, true);
    if (!live()) return null;
    if (quick) onQuick?.(quick);
  }
  if (s.create === 'outline') {
    const result = await trace(s.longestMm);
    return result && { result, size: null };
  }
  const settings = stampSettings ?? stampSettingsForMount(s.create, mountOf(s.withHole, s.withLock), undefined, s.handleSizeMm);
  const trial = async (mm: number) => {
    const r = await trace(mm);
    if (!live() || !r) return null;
    onTrial?.(r);
    const silhouette = r.artwork.silhouette;
    const detail = s.use === 'detail' ? r.detail : silhouette;
    if (!detail.length) throw new Error(r.issues[0]?.message ?? 'No artwork found. Check the image settings.');
    const size = await kernel.measureSet({ detail, silhouette }, settings, cutterSettings);
    return live() ? { result: r, size } : null;
  };
  return s.keepAspect ? solveSize(basis, s.longestMm, trial) : trial(s.longestMm);
}

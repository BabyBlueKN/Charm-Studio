/**
 * From a picture to cookie artwork, shared by the picture page and the shape page's ready-made
 * designs, so the same picture gives the same set from either: trace, thicken, and solve the size
 * on the finished stamp. Runs in the artwork and kernel workers.
 */
import { contourDefaults, stampDefaults, studioDefaults, setPartDefaults, handleSizes } from '@charm-studio/defaults';
import { solveSize, type FinishedSize } from '@charm-studio/kernel/browser';
import { stampSettingsForMount, type CutterSettings, type HandleMount, type StampSettings } from '@charm-studio/document';
import { mapRegions, type AreaEdit, type ContourOptions, type Region, type WidenStep } from '@charm-studio/contours';
import { takeWorker } from '../contours/warm';
import { type ContourClient, type Checked, type ProcessResult } from '../contours/client';
import { kernel } from '../state/app';

export type Use = 'detail' | 'silhouette';
/** What the artwork becomes: a cookie set (stamp + cutter + handle) or a plain extruded outline. */
export type Create = 'deboss' | 'emboss' | 'outline';

export interface ArtworkSettings {
  background: ContourOptions['background'];
  autoThreshold: boolean;
  threshold: number;
  invert: boolean;
  /** The border of a sticker, when the picture has one, is left out. */
  withoutBorder: boolean;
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
    withoutBorder: true,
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
    stickerBorder: s.withoutBorder ? 'leave-out' : 'keep',
    redraw: true,
    smoothing: s.smoothing,
    cornerAngleDeg: d.cornerAngleDeg,
    simplifyMm: d.simplifyMm,
    noiseAreaMm2: s.noiseAreaMm2,
    size: s.keepAspect ? { mode: 'fit', longestMm: s.longestMm } : { mode: 'box', widthMm: s.widthMm, heightMm: s.heightMm },
  };
}

/** The steps of an import, in their order. */
export type ImportStep = 'read' | 'trace' | 'lines' | WidenStep | 'size' | 'fit';
/** The same in a few plain words: they stand beside a button, on one line. */
export const STEP_WORDS: Record<ImportStep, string> = {
  read: 'Reading your picture',
  trace: 'Finding the outline',
  lines: 'Drawing the lines',
  widen: 'Making thin lines wider',
  gaps: 'Keeping lines apart',
  edges: 'Smoothing the edges',
  size: 'Working out the size',
  fit: 'Fitting the size',
};

export interface ProcessArtwork {
  client: ContourClient;
  /** Picture page only. Cancel the parallel size trial on a new selection or edit. */
  signal?: AbortSignal;
  settings: ArtworkSettings;
  edits?: AreaEdit[];
  /** An existing stamp's own settings, when its picture is replaced: the size shown is the size it will have. */
  stampSettings?: StampSettings;
  cutterSettings?: CutterSettings;
  basis?: 'stamp' | 'bore';
  /** False once a newer request took over; the work then stops and null is returned. */
  live: () => boolean;
  /** The outer edge of a picture (not of an SVG), as soon as it is known. */
  onOutline?: (outline: Region[]) => void;
  /** The plain trace, within about a second, before thickening and sizing. */
  onQuick?: (r: ProcessResult) => void;
  /** What is being done now, for whoever waits. */
  onStep?: (step: ImportStep) => void;
  /** Each sizing trial, so a failure can still show the last outline. */
  onTrial?: (r: ProcessResult) => void;
  /** The lines in the size that is kept, while they are still checked. */
  onSized?: (r: ProcessResult) => void;
}

/** A sizing trial this near to the last one (as a part of the size) is the last one, scaled: a line 0.5 mm wide changes by at most 0.001 mm. */
export const SAME_TRACE = 2e-3;

/** A processed picture made slightly larger or smaller. */
export function rescaled(r: ProcessResult, k: number): ProcessResult {
  const to = (v: number) => Math.round(v * k * 1e4) / 1e4;
  const size = (rs: Region[]) => mapRegions(rs, ([x, y]) => [to(x), to(y)]);
  const { artwork: a } = r;
  return {
    ...r, detail: size(r.detail), added: size(r.added), thin: size(r.thin), narrowGaps: size(r.narrowGaps),
    artwork: { ...a, detail: size(a.detail), silhouette: size(a.silhouette), widthMm: a.widthMm * k, heightMm: a.heightMm * k, scale: [a.scale[0] * k, a.scale[1] * k] },
  };
}

export async function processArtwork({ client, signal, settings: s, edits = [], stampSettings, cutterSettings, basis = s.basis, live, onOutline, onQuick, onStep, onTrial, onSized }: ProcessArtwork): Promise<{ result: ProcessResult; size: FinishedSize | null } | null> {
  // Only the size that is kept has its widths checked: that takes a sixth of the time.
  const trace = (longestMm: number, traceOnly = false, worker = client, hint?: MessagePort, trial = false) => worker.process({ ...toOptions({ ...s, longestMm }), edits }, {
    minFeatureWidthMm: s.minFeatureWidthMm,
    minGapMm: s.minGapMm,
    autoThicken: s.autoThicken,
    removeThin: s.removeThin,
    extraOutlineMm: s.extraOutlineMm,
    stepMm: contourDefaults.thickenStepMm,
    traceOnly,
    lines: s.use === 'detail',
    trial,
  }, hint, worker === client && firstPending ? onStep : undefined, traceOnly && onOutline ? (outline) => {
    if (!live()) return;
    onOutline(outline);
    onStep?.('lines');
  } : undefined);
  let firstPending = true;
  onStep?.('trace');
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
  // Where the outer edge will be is known almost from the start, and better once the lines have grown. Start the
  // likely second trial in parallel, but only solveSize can choose the actual next size.
  let spare: ContourClient | undefined;
  let channel: MessageChannel | undefined;
  let predicted: { mm: number; result: Promise<ProcessResult | null> } | undefined;
  const near = (t: { mm: number } | undefined, mm: number) => !!t && Math.abs(mm / t.mm - 1) < SAME_TRACE;
  const stop = () => {
    channel?.port1.close();
    spare?.dispose();
    spare = undefined;
  };
  if (signal && basis === 'stamp' && s.keepAspect && s.autoThicken && s.use === 'detail' && !s.removeThin) {
    const worker = spare = takeWorker();
    const ready = client.copyTraceTo(worker).catch(() => false);
    channel = new MessageChannel();
    signal?.addEventListener('abort', stop, { once: true });
    channel.port1.onmessage = ({ data }: MessageEvent<{ detail: Region[]; silhouette: Region[] }>) => {
      if (!live()) return;
      void kernel.stampSpan(data, settings).then((span) => {
        const mm = s.longestMm - (span - s.longestMm);
        if (!live() || !firstPending || mm <= 0 || mm === s.longestMm || near(predicted, mm)) return;
        // A better answer than the one that is worked on: the second worker starts over.
        const result = ready.then((ok) => ok && live() && spare === worker ? trace(mm, false, worker, undefined, true) : null);
        predicted = { mm, result: result.catch(() => null) };
      }).catch(() => { /* A hint can fail. The ordinary trial still checks the finished artwork. */ });
    };
  }
  let last: { mm: number; result: ProcessResult } | undefined;
  const checks = new Map<ProcessResult, Promise<Checked | null>>();
  const check = (r: ProcessResult) => {
    const c = client.check(r, s);
    c.catch(() => {}); // reported where it is waited for
    checks.set(r, c);
  };
  const trial = async (mm: number) => {
    const pending = predicted, first = !last;
    predicted = undefined;
    if (!first) onStep?.('fit');
    if (pending && !near(pending, mm)) stop();
    const hit = near(pending, mm) ? await pending!.result : null;
    if (!live()) return null;
    // What the second worker made, or the last trial, may be a hair off the size that is wanted now.
    const made = hit ? { mm: pending!.mm, result: hit } : near(last, mm) ? last : undefined;
    const r = made ? (made.mm === mm ? made.result : rescaled(made.result, mm / made.mm)) : await trace(mm, false, client, firstPending ? channel?.port2 : undefined, true);
    firstPending = false;
    if (!live() || !r) return null;
    const base = last = made ?? { mm, result: r };
    onTrial?.(r);
    const silhouette = r.artwork.silhouette;
    const detail = s.use === 'detail' ? r.detail : silhouette;
    if (!detail.length) throw new Error(r.issues[0]?.message ?? 'No artwork found. Check the image settings.');
    if (first) onStep?.('size');
    // A first size is seldom the last one; any other most likely is: its check runs beside the measuring.
    if (base.result.unchecked && !checks.has(base.result) && (!first || !s.keepAspect)) check(base.result);
    const size = await kernel.measureSet({ detail, silhouette }, settings, cutterSettings);
    return live() ? { result: r, size, base } : null;
  };
  try {
    const done = await (s.keepAspect ? solveSize(basis, s.longestMm, trial) : trial(s.longestMm));
    if (!done) return null;
    const { size, base } = done, made = base.result;
    if (!made.unchecked) return { result: done.result, size };
    onSized?.(done.result);
    // A check that a further trial put an end to is made again.
    const checked = (await checks.get(made)) ?? (live() ? await client.check(made, s) : null);
    if (!live() || !checked) return null;
    const { unchecked: _, ...rest } = made, result: ProcessResult = { ...rest, ...checked };
    return { result: done.result === made ? result : rescaled(result, done.result.artwork.widthMm / made.artwork.widthMm), size };
  } finally {
    firstPending = false;
    signal?.removeEventListener('abort', stop);
    stop();
  }
}

/**
 * The same cookie in another size (W-33). A size is made again from the artwork, never by scaling a
 * finished part: lines that get too thin to print are thickened at the new size, words are drawn
 * again by the font, and the finished stamp is measured until it has the size that was asked for.
 * Walls, the cutting edge and the handle's place do not scale; they belong to the standard.
 */
import { designArtwork } from '@charm-studio/contours';
import { contourDefaults } from '@charm-studio/defaults';
import type { CookieDesign, StampNode, StampSettings, TextNote, TextSpec } from '@charm-studio/document';
import type { FinishedSize } from '@charm-studio/kernel/browser';
import { fonts } from '../text/fonts';
import { kernel } from './app';
import { designOf } from './artwork';
import { designChecks } from './artworkSources';
import { designBounds, resizeDesign } from './designOps';
import { reachSize, scaleSettings, scaleText } from './setScale';

type Artwork = StampNode['artwork'];

export interface MadeSize {
  artwork: Artwork;
  /** What changes with the size in the stamp's settings: a stamp shape with a typed size, and a handle placed by hand. */
  settings: Partial<StampSettings>;
  size: FinishedSize;
  /** Lines were made thicker for this size. */
  thickened: boolean;
  /** Some are still too thin: growing them would close a gap. */
  stillThin: boolean;
  narrowGaps: boolean;
  /** From the font, for words. */
  notes: TextNote[];
}

/** A change of size this small leaves every line as wide as it was: 0.3% of the thinnest is under 0.002 mm, less than the checks can see. */
const SAME_LINES = 0.003;

/** Words get their size from the letters; everything else from the finished stamp. */
export const sizedByLetters = (n: StampNode): TextSpec | null => (n.artwork.text && !n.artwork.design ? n.artwork.text : null);

/** To a thousandth of a millimetre: outlines lie on a grid of a tenth of that, so 65.0001 is 65. */
const said = (v: number) => Math.round(v * 1000) / 1000;

export const measure = async (n: StampNode, artwork: Artwork, settings: Partial<StampSettings>): Promise<FinishedSize> => {
  const size = await kernel.measureSet({ detail: artwork.detail, silhouette: artwork.silhouette, ...(artwork.detailHeights ? { detailHeights: artwork.detailHeights } : {}) }, { ...n.settings, ...settings });
  return { ...size, stamp: said(size.stamp), bore: said(size.bore), outer: said(size.outer) };
};

/** The finished size of the stamp as it is now. */
export const sizeNow = (n: StampNode): Promise<FinishedSize> => measure(n, n.artwork, {});

/** Outlines from a design; a picture that was one block before stays one. */
function fromDesign(n: StampNode, d: CookieDesign): Artwork {
  const gen = designArtwork(d);
  const problem = gen.issues.find((i) => i.severity === 'error');
  if (problem) throw new Error(problem.message);
  const heights = n.artwork.design || n.artwork.detailHeights ? { detailHeights: gen.detailHeights } : {};
  return { detail: gen.detail, silhouette: gen.silhouette, source: n.artwork.source, text: n.artwork.design ? n.artwork.text : null, ...heights, ...(n.artwork.design ? { design: d } : {}), ...(n.artwork.drawing ? { drawing: n.artwork.drawing } : {}) };
}

/**
 * Make the artwork for one size. `targetMm` is the finished stamp's longest side, or the height of a
 * capital letter for words. Null when `live` says the answer is no longer wanted.
 */
export async function makeSize(n: StampNode, targetMm: number, o: { now: FinishedSize; thickenLetters: boolean; live: () => boolean }): Promise<MadeSize | null> {
  const text = sizedByLetters(n);
  if (text) {
    const k = targetMm / text.capHeightMm;
    const spec = scaleText(text, k);
    if (o.thickenLetters) spec.thicken = { ...spec.thicken, enabled: true };
    const r = await fonts().outlines(spec.fontId, spec);
    if (!o.live()) return null;
    const artwork: Artwork = { detail: r.regions, silhouette: r.regions, source: null, text: spec };
    const settings = scaleSettings(n.settings, k);
    const size = await measure(n, artwork, settings);
    return o.live() ? { artwork, settings, size, thickened: spec.thicken.enabled && !text.thicken.enabled, stillThin: false, narrowGaps: false, notes: r.notes } : null;
  }

  const base = designOf(n);
  const b = designBounds(base);
  if (!b) throw new Error('There is no picture on this stamp.');
  const own = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]);
  // What the stamp adds around the picture does not grow with it, so the first try is nearly always right.
  const around = n.settings.backing.sizing === 'manual' ? null : o.now.stamp - own;
  const scale = (mm: number) => (around === null ? mm / o.now.stamp : Math.max(0.01, (mm - around) / own));
  const resized = (k: number) => {
    const d = structuredClone(base);
    resizeDesign(d, own * k);
    return d;
  };
  // Thicker lines can reach past the old edge, so they are made before the stamp is measured.
  const thicken = (await designChecks().thinPieces(resized(scale(targetMm)))).length > 0;
  let thickened = false, stillThin = false;
  // Thickening is the slow part. A last correction of the size is far too small to make a line thin
  // again, so it moves the thickened picture instead of thickening once more.
  let last: { k: number; design: CookieDesign } | null = null;
  const made = await reachSize(targetMm, async (mm) => {
    if (!o.live()) return null;
    const k = scale(mm);
    let d: CookieDesign;
    if (last && Math.abs(k / last.k - 1) < SAME_LINES) {
      d = structuredClone(last.design);
      const at = designBounds(d)!;
      resizeDesign(d, Math.max(at.max[0] - at.min[0], at.max[1] - at.min[1]) * (k / last.k));
    } else d = resized(k);
    if (thicken && !(last && Math.abs(k / last.k - 1) < SAME_LINES)) {
      const r = await designChecks().fixThin(d, null, 'thicken');
      if (!o.live()) return null;
      d = r.design;
      thickened = r.changed.length > 0;
      stillThin = r.stillThin.length > 0;
      last = { k, design: d };
    }
    const artwork = fromDesign(n, d), settings = scaleSettings(n.settings, k);
    return { artwork, settings, size: await measure(n, artwork, settings) };
  });
  if (!made || !o.live()) return null;
  const narrowGaps = await designChecks().hasNarrowGaps(made.artwork.detail);
  return o.live() ? { artwork: made.artwork, settings: made.settings, size: made.size, thickened, stillThin, narrowGaps, notes: [] } : null;
}

/** The thinnest line a size is made with, for "Details". */
export const thinnestLineMm = contourDefaults.minFeatureWidthMm;

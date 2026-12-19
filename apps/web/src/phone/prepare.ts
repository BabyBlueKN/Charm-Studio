import { mapRegions } from '@charm-studio/contours';
import { setPartDefaults, stampDefaults } from '@charm-studio/defaults';
import { defaultTextSpec, designFromOutlines, stampSettingsForMount, type TextSpec } from '@charm-studio/document';
import { designChecks } from '../state/artworkSources';
import { ContourClient } from '../contours/client';
import { kernel } from '../state/app';
import { libraryFile, type LibraryShape } from '../state/cookieLibrary';
import { solveSize } from '@charm-studio/kernel/browser';
import { scaleText } from '../state/setScale';
import { fonts } from '../text/fonts';
import { initialSettings, mountOf, processArtwork } from '../ui/artworkImport';
import { boundsOfRegions } from '../ui/StartParts';

export interface Choice { shape: LibraryShape | null; name: string; mm: number }

export async function prepare({ shape, name, mm }: Choice, signal: AbortSignal) {
  const live = () => !signal.aborted;
  const defaults = stampSettingsForMount('deboss', mountOf(setPartDefaults.hole, setPartDefaults.lock));
  if (shape) {
    const file = await libraryFile(shape.id);
    if (!live()) return;
    const client = new ContourClient();
    const dispose = () => client.dispose();
    signal.addEventListener('abort', dispose);
    try {
      const { kind } = await client.load(file);
      if (!live()) return;
      const trial = await processArtwork({ client, settings: { ...initialSettings(), longestMm: mm }, live });
      if (!trial?.size || !live()) return;
      const { detail, artwork } = trial.result;
      return { settings: defaults, artwork: { detail, silhouette: artwork.silhouette, source: { kind, fileName: file.name } } };
    } finally {
      signal.removeEventListener('abort', dispose);
      if (live()) dispose();
    }
  }

  // Regenerate the letters at each trial. The backing and the handle seat don't scale.
  const settings = { ...defaults, backing: { ...defaults.backing, shape: 'pill' as const } };
  const base = defaultTextSpec(name);
  const sample = await fonts().outlines(base.fontId, base);
  const bounds = boundsOfRegions(sample.regions);
  if (!bounds) throw new Error('Try a name with letters or numbers.');
  const width = Math.max(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
  const plain = await solveSize('stamp', mm, async (target) => {
    if (!live()) return null;
    const text = scaleText(base, target / width);
    const { regions, notes } = await fonts().outlines(text.fontId, text);
    if (!live()) return null;
    const error = notes.find(n => n.severity === 'error');
    if (error) throw new Error(error.message);
    const artwork = { detail: regions, silhouette: regions, text, source: null };
    const size = await kernel.measureSet(artwork, settings);
    return { artwork, settings, size };
  });
  if (!plain || !live()) return null;
  const thin = (regions: typeof sample.regions) => designChecks().thinPieces(designFromOutlines(regions, {
    heightMm: settings.detailMm, draftDeg: settings.draftDeg, crownMm: stampDefaults.debossing.minTopWidthMm, origin: 'text',
  }));
  // Growth varies in steps. Fit one set of thickened outlines instead of repeating
  // the expensive growth at every trial, then check the actual fitted pieces.
  async function fit(spec: TextSpec) {
    spec.thicken = { ...spec.thicken, enabled: true };
    const grown = await fonts().outlines(spec.fontId, spec);
    if (!live() || grown.notes.some(n => n.severity === 'error')) return null;
    const fitted = await solveSize('stamp', mm, async target => {
      if (!live()) return null;
      const k = target / mm;
      const detail = mapRegions(grown.regions, ([x, y]) => [x * k, y * k]);
      const artwork = { detail, silhouette: detail, text: scaleText(spec, k), source: null };
      return { artwork, settings, size: await kernel.measureSet(artwork, settings) };
    });
    // Only enlarge the grown artwork, so the fit cannot squeeze protected gaps.
    if (!fitted || !live() || fitted.artwork.text.capHeightMm < spec.capHeightMm) return null;
    return (await thin(fitted.artwork.detail)).length ? null : fitted;
  }
  try {
    if (!(await thin(plain.artwork.detail)).length) return plain;
    if (!live()) return null;
    // Allow a little room for growth. If script joins still crowd one another,
    // try once with extra tracking and more room for growth and accents.
    const normal = await fit(scaleText(plain.artwork.text, 0.98));
    if (normal || !live()) return normal;
    const spaced = scaleText(plain.artwork.text, 0.85);
    spaced.letterSpacingMm = spaced.thicken.minGapMm * 0.9;
    const retry = await fit(spaced);
    return live() ? retry ?? plain : null;
  } catch {
    return live() ? plain : null;
  }
}

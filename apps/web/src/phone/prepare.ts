import { mapRegions, type AreaEdit, type Region } from '@charm-studio/contours';
import { setPartDefaults, stampDefaults, textDefaults } from '@charm-studio/defaults';
import { defaultTextSpec, designFromOutlines, stampSettingsForMount, type StampSettings, type TextSpec } from '@charm-studio/document';
import { designChecks } from '../state/artworkSources';
import { ContourClient } from '../contours/client';
import { kernel } from '../state/app';
import { libraryFile, type LibraryShape } from '../state/cookieLibrary';
import { solveSize } from '@charm-studio/kernel/browser';
import { scaleText } from '../state/setScale';
import { fonts, FontService } from '../text/fonts';
import { initialSettings, mountOf, processArtwork, type ArtworkSettings } from '../ui/artworkImport';
import { plainNotes, type PlainNote } from '../ui/plainIssues';
import { boundsOfRegions } from '../ui/StartParts';

export interface Choice {
  shape: LibraryShape | null;
  name: string;
  mm: number;
  /** A drawing of the person's own, instead of a ready-made shape or a name. */
  picture?: () => Promise<File>;
  /** How the picture is read, where that is not the usual way. */
  reading?: Partial<Pick<ArtworkSettings, 'removeThin' | 'smoothing' | 'extraOutlineMm'>>;
  /** Areas taken out of the picture or filled in. */
  edits?: AreaEdit[];
  /** The settings of the stamp that gets the drawing, when there is one: the size is the size it will have. */
  stamp?: StampSettings;
}

/** `onQuick` gets the drawing as it is, before thin lines are made thicker and the size is worked out. */
export async function prepare({ shape, name, mm, picture, reading, edits = [], stamp }: Choice, signal: AbortSignal, onQuick?: (q: { detail: Region[]; silhouette: Region[]; settings: StampSettings }) => void) {
  const live = () => !signal.aborted;
  const defaults = stamp ?? stampSettingsForMount('deboss', mountOf(setPartDefaults.hole, setPartDefaults.lock));
  if (picture || shape) {
    const file = await (picture ? picture() : libraryFile(shape!.id));
    if (!live()) return;
    const client = new ContourClient();
    const dispose = () => client.dispose();
    signal.addEventListener('abort', dispose);
    try {
      const { kind } = await client.load(file);
      if (!live()) return;
      const trial = await processArtwork({ client, signal, settings: { ...initialSettings(), longestMm: mm, ...reading }, edits, stampSettings: defaults, live, onQuick: (r) => onQuick?.({ detail: r.detail, silhouette: r.artwork.silhouette, settings: defaults }) });
      if (!trial?.size || !live()) return;
      const { detail, artwork, added, thin, issues, alternatives } = trial.result;
      const notes = plainNotes(issues, { of: 'picture', thickened: added.length > 0, stillThin: thin.length > 0, canRemoveThin: alternatives.some((a) => a.code === 'remove-thin') });
      return { settings: defaults, artwork: { detail, silhouette: artwork.silhouette, source: { kind, fileName: file.name } }, notes, thin, traced: { result: trial.result, file, kind } };
    } finally {
      signal.removeEventListener('abort', dispose);
      if (live()) dispose();
    }
  }

  // Regenerate the letters at each trial. The backing and the handle seat don't scale.
  const settings = stamp ?? { ...defaults, backing: { ...defaults.backing, shape: 'pill' as const } };
  const base = defaultTextSpec(name);
  const sample = await fonts().outlines(base.fontId, base, 'layout');
  const bounds = boundsOfRegions(sample.regions);
  if (!bounds) throw new Error('Try a name with letters or numbers.');
  // A phone's keyboard has pictures that no font can draw.
  const notes: PlainNote[] = sample.notes.some((n) => n.code === 'text-missing-glyphs') ? [{ tone: 'look', text: 'Some of what you typed cannot be drawn on a cookie, so it is left out. Letters and numbers work.' }] : [];
  const width = Math.max(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
  const plain = await solveSize('stamp', mm, async (target) => {
    if (!live()) return null;
    const text = scaleText(base, target / width);
    const { regions, notes } = await fonts().outlines(text.fontId, text, 'layout');
    if (!live()) return null;
    const error = notes.find(n => n.severity === 'error');
    if (error) throw new Error(error.message);
    const artwork = { detail: regions, silhouette: regions, text, source: null };
    const size = await kernel.measureSet(artwork, settings);
    return { artwork, settings, size };
  });
  if (!plain || !live()) return null;
  onQuick?.({ ...plain.artwork, settings });
  const thin = (regions: typeof sample.regions) => designChecks().thinPieces(designFromOutlines(regions, {
    heightMm: settings.detailMm, draftDeg: settings.draftDeg, crownMm: stampDefaults.debossing.minTopWidthMm, origin: 'text',
  }));
  // Growth varies in steps. Fit one set of thickened outlines instead of repeating
  // the expensive growth at every trial, then check the actual fitted pieces.
  async function fit(spec: TextSpec, by: FontService) {
    spec.thicken = { ...spec.thicken, enabled: true };
    const grown = await by.outlines(spec.fontId, spec);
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
    return { fitted, left: (await thin(fitted.artwork.detail)).length };
  }
  try {
    const before = (await thin(plain.artwork.detail)).length;
    if (!before) return { ...plain, notes };
    if (!live()) return null;
    // Allow a little room for growth. If script joins still crowd one another,
    // try once with extra tracking and more room for growth and accents.
    // Growing takes seconds, so the second try is begun beside the first and counts only when that one does not fit.
    const spaced = scaleText(plain.artwork.text, 0.85);
    spaced.letterSpacingMm = spaced.thicken.minGapMm * 0.9;
    const beside = new FontService();
    try {
      const second = fit(spaced, beside);
      second.catch(() => undefined); // Told below, and only when it is needed.
      const normal = await fit(scaleText(plain.artwork.text, 0.98), fonts());
      if (!live()) return null;
      if (normal && !normal.left) return { ...normal.fitted, notes };
      const retry = await second;
      if (!live()) return null;
      // Thicker letters with a thin place left print better than thin ones, unless they are so small that they run together. What is left is told.
      const [best] = [normal, retry].filter((x) => x && (!x.left || (x.left < before && x.fitted.artwork.text.capHeightMm >= textDefaults.thickenReadableMm))).sort((a, b) => a!.left - b!.left);
      return { ...(best?.fitted ?? plain), notes };
    } finally {
      beside.dispose();
    }
  } catch {
    return live() ? { ...plain, notes } : null;
  }
}

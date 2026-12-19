import { setPartDefaults } from '@charm-studio/defaults';
import { defaultTextSpec, stampSettingsForMount } from '@charm-studio/document';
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
  return solveSize('stamp', mm, async (target) => {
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
}

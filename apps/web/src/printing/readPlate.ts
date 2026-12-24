/** Fetches the G-code of a plate and reads it piece by piece as it comes in, so that the whole file is never kept (W-65). */
import { LAYER_LIMITS, LayerReader, LayersError, type PlateArea, type SlicedPlate } from '@charm-studio/bambu3mf/layers';

/** As much as the server gives at most for one plate. */
export const MOST_BYTES = 600 * 2 ** 20;

export async function readPlate(url: string, headers: Record<string, string>, get: typeof fetch = fetch, most = MOST_BYTES, pieces: readonly PlateArea[] = [], /** Fewer than the reader takes, for a phone. */ mostLines = LAYER_LIMITS.lines): Promise<SlicedPlate> {
  const r = await get(url, { headers, redirect: 'error', cache: 'no-store' });
  if (!r.ok || !r.body || r.headers.get('content-type') !== 'application/octet-stream') throw new Error('The sliced plate could not be fetched.');
  const reader = new LayerReader({ ...LAYER_LIMITS, lines: Math.min(mostLines, LAYER_LIMITS.lines) }, pieces), from = r.body.getReader();
  let size = 0;
  for (let piece = await from.read(); !piece.done; piece = await from.read()) {
    if ((size += piece.value.length) > most) { await from.cancel(); throw new LayersError('too-large', 'This plate is too large to show.'); }
    reader.push(piece.value);
  }
  // Half a file would look like a print that ends early.
  if (size !== Number(r.headers.get('content-length'))) throw new LayersError('broken', 'The sliced plate did not arrive whole.');
  return reader.end();
}

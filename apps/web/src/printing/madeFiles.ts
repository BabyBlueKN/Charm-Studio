/** Files that are made but not saved yet, so that what is looked at layer by layer and what is saved are the same bytes (W-65). */
import { downloadBytes } from '@charm-studio/io';
import type { PieceArea } from '@charm-studio/bambu3mf';
import type { PrintSide } from '@charm-studio/document';

export interface MadeFile {
  file: string;
  bytes: Uint8Array;
  type?: string;
  /** Where its purge pieces stand. */
  pieces?: readonly PieceArea[];
  /** Stamps and cutters apart are a file each. */
  side?: PrintSide;
}
export interface Made {
  files: MadeFile[];
  /** Says that they were saved, and what is in them. */
  told: () => void;
}
/** Saves them and says so. The names, or null when nothing was made. */
export async function saveMade(made: Made | null): Promise<string[] | null> {
  if (!made) return null;
  for (const [i, m] of made.files.entries()) {
    // Browsers can drop a download that starts in the same moment as another.
    if (i) await new Promise((r) => setTimeout(r, 400));
    downloadBytes(m.bytes, m.file, m.type ?? 'model/3mf');
  }
  made.told();
  return made.files.map((m) => m.file);
}

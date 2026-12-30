/** Files that are made but not saved yet, so that what is looked at layer by layer and what is saved are the same bytes (W-65). */
import { downloadBytes } from '@charm-studio/io';
import type { FilamentNeed, PieceArea } from '@charm-studio/bambu3mf';
import type { PrintFacts } from '../state/learnedUse';
import type { PrintSide, Project } from '@charm-studio/document';

/** What printing a file takes. `subject`: the design or the model it is of. `printer`: where a figure is saved for several, each with a file that is printed. `about`: not from the slicer. */
export interface MadeJob { subject: string; printer?: { id: string; name: string }; name: string; about: boolean; uses: readonly FilamentNeed[]; /** How its parts stand on the plate, for learning from how the print comes out. */ facts?: PrintFacts }
export interface MadeFile {
  file: string;
  bytes: Uint8Array;
  type?: string;
  /** Where its purge pieces stand. */
  pieces?: readonly PieceArea[];
  /** Stamps and cutters apart are a file each. */
  side?: PrintSide;
  /** None for shapes without print settings. */
  job?: MadeJob;
}
export interface Made {
  files: MadeFile[];
  /** The design they were made from, as it was then: it may have changed since. */
  of?: Project;
  /** Says that they were saved, and what is in them. */
  told: () => void;
}
/** Told of every file that was saved: it waits in the Inventory until it is printed (inventory/waiting.ts). */
export const madeOutside = { saved: (_job: MadeJob, _side: PrintSide | undefined): void => undefined };
/** Saves them and says so. The names, or null when nothing was made. */
export async function saveMade(made: Made | null): Promise<string[] | null> {
  if (!made) return null;
  for (const [i, m] of made.files.entries()) {
    // Browsers can drop a download that starts in the same moment as another.
    if (i) await new Promise((r) => setTimeout(r, 400));
    downloadBytes(m.bytes, m.file, m.type ?? 'model/3mf');
  }
  made.told();
  for (const m of made.files) if (m.job) madeOutside.saved(m.job, m.side);
  return made.files.map((m) => m.file);
}

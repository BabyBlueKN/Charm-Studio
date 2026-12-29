/** Files that are made but not saved yet, so that what is looked at layer by layer and what is saved are the same bytes (W-65). */
import { downloadBytes } from '@charm-studio/io';
import type { FilamentNeed, PieceArea } from '@charm-studio/bambu3mf';
import type { PrintFacts } from '../state/learnedUse';
import type { PrintSide } from '@charm-studio/document';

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
  /** Says that they were saved, and what is in them. */
  told: () => void;
}
/** Told of every file that was saved: it waits in the Inventory until it is printed (inventory/waiting.ts). */
export const madeOutside = { saved: (_job: MadeJob, _side: PrintSide | undefined): void => undefined };
/** Set for one save by "Open on the computer" (printers/studio.ts): it takes the projects, says itself what became of them, and answers whether they got there. Then nothing goes into the downloads. */
export const madeTo: { take: ((files: readonly MadeFile[]) => Promise<boolean>) | null } = { take: null };
/** Saves them and says so. The names, or null when nothing was made. */
export async function saveMade(made: Made | null): Promise<string[] | null> {
  if (!made) return null;
  const { take } = madeTo;
  if (take && made.files.every((m) => (m.type ?? 'model/3mf') === 'model/3mf')) {
    madeTo.take = null;
    if (!(await take(made.files))) return null;
    for (const m of made.files) if (m.job) madeOutside.saved(m.job, m.side);
    return made.files.map((m) => m.file);
  }
  for (const [i, m] of made.files.entries()) {
    // Browsers can drop a download that starts in the same moment as another.
    if (i) await new Promise((r) => setTimeout(r, 400));
    downloadBytes(m.bytes, m.file, m.type ?? 'model/3mf');
  }
  made.told();
  for (const m of made.files) if (m.job) madeOutside.saved(m.job, m.side);
  return made.files.map((m) => m.file);
}

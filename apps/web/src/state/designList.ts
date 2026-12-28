/** The list of My designs when some are in the folder on the owner's computer (W-27, `sharedDesigns.ts`). */
import type { DesignCard } from '@charm-studio/persistence';

export type ListedDesign = DesignCard & { /** Not in the folder yet. */ waiting?: boolean; /** The version in this browser, when the one in the folder is shown. */ here?: string };

/** One list from both, newest first. A design that is newer in the folder is shown as it is there. */
export function mergeDesigns(here: readonly DesignCard[], folder: ReadonlyMap<string, DesignCard>, leaving: Readonly<Record<string, string>> = {}): ListedDesign[] {
  const mine = new Set(here.map((c) => c.id));
  return [
    ...here.map((c): ListedDesign => (c.version !== c.copied ? { ...c, waiting: true } : { ...(folder.get(c.id) ?? c), here: c.version })),
    ...[...folder.values()].filter((c) => !mine.has(c.id) && leaving[c.id] !== c.version),
  ].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** The next name of a design that was changed on both. */
export function apartName(name: string, phone: boolean): string {
  const from = phone ? ' (from the phone)' : ' (from the computer)';
  // As long as a name may be (`setProjectName`).
  return name.endsWith(from) ? name : `${name.slice(0, 120 - from.length).trim()}${from}`;
}

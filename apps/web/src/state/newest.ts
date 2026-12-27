/**
 * Which state of a design is opened as the app starts: its last snapshot, or the one in My designs. Always the newest. The other is only
 * let go when it is the same design at an earlier step; when another window wrote it, it is kept beside it and that is said.
 */
import { parseProject, serializeProject, type Project } from '@charm-studio/document';
import type { KeptLink, RecoveryInfo } from '@charm-studio/persistence';
import { toast } from './app';
import { aboutDesign, designName, designs } from './designs';
import { shownBefore, turnedSince, type Saved } from './tabs';

export interface Opened { project: Project; kept?: KeptLink }

/** `s`: a snapshot, with the entry of My designs it belongs to. */
export async function newest(s: RecoveryInfo): Promise<Opened> {
  if (!s.kept) return s;
  try {
    const d = await designs.read(s.kept.id);
    // Each step is in the snapshot first and in My designs after it, but the last ones of a page that closed can be only in one of them.
    if (!d || d.card.savedAt <= s.savedAt) return s;
    const project = parseProject(d.text), kept = { id: d.card.id, version: d.card.version };
    if (!project.rootIds.length) return s;
    if (kept.version !== s.kept.version && serializeProject(s.project) !== serializeProject(project)) {
      // Another window went on with it: nobody can say whether what is in the snapshot is in there.
      await designs.keep(s.project, { name: designName(s.project), about: aboutDesign(s.project), picture: null }, s.kept);
      toast(`“${d.card.name}” was changed in another window. The newest is open, and the one from here is in My designs too.`, 'info', 9000);
    }
    return { project, kept };
  } catch {
    return s; // My designs cannot be read or written: what is in it stays, and the snapshot is what is left
  }
}

/** What was on screen in this window before a reload. `own`: its snapshot, if there is one; `row`: its tabs. */
export async function onScreenBefore(own: RecoveryInfo | null, row: Saved | null): Promise<Opened | null> {
  // The snapshot can be from the tab before this one, when the page closed before the next was stored.
  if (own && !turnedSince(row, own)) return newest(own);
  const d = await shownBefore(row);
  return d ? { project: d.project, kept: d.link } : own && newest(own);
}

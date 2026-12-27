/** The start of the app: what was open comes back. Until that is done, nothing that is stored is deleted or replaced (`ProjectStorage.startRestoring`). */
import type { RecoveryInfo } from '@charm-studio/persistence';
import { fitWhenReady, restoreSnapshot } from './actions';
import { docStore, initialRevision, storage, toast, useApp } from './app';
import { keepSafe, onScreenBefore } from './newest';
import { leaveTabs, restoreTabs, rowWithDrawing, savedTabs } from './tabs';

/** `stopped`: the page that asked is not there any more. */
export async function startUp(stopped: () => boolean = () => false): Promise<void> {
  storage.startRestoring();
  try {
    await bringBack(stopped);
  } catch (e) {
    void restoreTabs(null);
    toast(`Local storage unavailable: ${e instanceof Error ? e.message : String(e)}. Autosave is disabled.`, 'warning', 8000);
  }
  if (stopped()) return;
  storage.restored();
  void keepLeftovers();
}

async function bringBack(stopped: () => boolean): Promise<void> {
  // Never replace work the user started while storage was loading.
  const untouched = (): boolean => docStore.revision === initialRevision;
  // beginSession is idempotent (React StrictMode runs effects twice in development).
  const recovery = await storage.beginSession();
  if (stopped()) return;
  // This tab's own snapshot (a reload) always comes back, even when another tab's crashed
  // snapshot is offered for recovery: otherwise declining the offer would leave this tab
  // empty and its next autosave would drop its own design.
  const last = await storage.loadAutosave();
  // The other tabs: those of this window before a reload, or of the window whose design is reopened.
  const mine = savedTabs(storage.sessionId), before = last ? savedTabs(last.sessionId) : null;
  const more = !!mine && (mine.tabs.length > 1 || mine.tabs.some((t) => t.draw));
  if (stopped()) return;
  const own = last && last.sessionId === storage.sessionId && last.project.rootIds.length > 0 ? last : null;
  // Its last state may not have been stored before the reload: the newest there is, also from My designs, never an empty plate.
  const shown = await onScreenBefore(own, mine);
  if (stopped()) return;
  if (shown && untouched()) {
    restoreSnapshot(shown);
    void fitWhenReady();
  } else if (own && !untouched()) await keepSafe(own);
  if (recovery && recovery.project.rootIds.length > 0) {
    // Read now: this window writes its own row over it.
    savedTabs(recovery.sessionId);
    useApp.setState({ recovery });
  } else if (!own && !shown && !more) {
    // Reopen the last autosaved project of a closed tab, like a desktop app.
    if (!last || last.project.rootIds.length === 0 || !untouched()) return restoreTabs(await rowWithDrawing());
    const newer = await onScreenBefore(last, before);
    if (stopped()) return;
    // A closed tab's snapshot is copied into this tab before its original is removed.
    if (last.sessionId !== storage.sessionId && !(await storage.adopt(last))) {
      toast('Your last design is open again. An earlier copy of it was kept too.', 'info', 7000);
    }
    if (!untouched()) return keepAdopted(last);
    if (newer) restoreSnapshot(newer);
    await restoreTabs(before);
    await fitWhenReady();
    return;
  }
  await restoreTabs(mine);
}
async function keepAdopted(last: RecoveryInfo): Promise<void> {
  await keepSafe(last);
  await restoreTabs(null);
}

/** Windows that were closed before this one, whose last changes did not get into My designs. */
async function keepLeftovers(): Promise<void> {
  for (const s of await storage.leftovers().catch(() => [])) await keepSafe(s);
}

/** The page is about to close, and the last changes would be nowhere: then the browser has to ask. */
export const wouldLose = (): boolean => storage.unsaved && docStore.project.rootIds.length > 0 && !storage.backUp(docStore.project, true);

/** The page closes or reloads. */
export function leavePage(): void {
  leaveTabs();
  storage.endSession(docStore.project);
}

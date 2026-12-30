/** The start of the app: what was open comes back. Until that is done, nothing that is stored is deleted or replaced (`ProjectStorage.startRestoring`). */
import type { RecoveryInfo } from '@charm-studio/persistence';
import { fitWhenReady, restoreSnapshot } from './actions';
import { docStore, initialRevision, storage, toast, useApp } from './app';
import './closedPlates';
import { keptState } from './designs';
import { keepLeftovers, keepSafe, onScreenBefore } from './newest';
import { flushes, outstanding } from './outstanding';
import { leaveTabs, notNoted, restoreTabs, rowWithDrawing, savedTabs, turnedSince, unkept } from './tabs';
import { takeWordsLeft } from './textEdit';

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
  takeWordsLeft();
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
    if (own && shown.project === own.project) storage.took(own);
    void fitWhenReady();
  } else if (!own && untouched() && notNoted(mine)) {
    toast('There was no room to keep what was open here. What was saved is in My designs.', 'info', 8000);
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
    // Deleted in another window since that one closed.
    if (newer?.gone) return restoreTabs(await rowWithDrawing());
    // A closed tab's snapshot is copied into this tab before its original is removed. When another tab was on screen there, it is not seen yet.
    if (last.sessionId !== storage.sessionId && !(await storage.adopt(last, undefined, !turnedSince(before, last)))) {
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

/** The page is about to close, and changes would be nowhere, in any tab or in the 3D Splitter: then the browser has to ask. What there is room for goes to the small store. */
export function wouldLose(): boolean {
  const set = unkept().map(({ project, link }) => storage.backUp(project, true, link)); // each of them, before the one on screen
  const shown = !storage.unsaved || !docStore.project.rootIds.length || keptState().safe === docStore.project || storage.backUp(docStore.project, true);
  return !shown || set.includes(false) || outstanding.some((f) => f());
}

const flushAll = (): void => flushes.forEach((f) => { try { f(); } catch (e) { console.warn('Not kept while the page was left:', e); } });
/** The page is hidden: another app on a phone, another tab. It may never be heard of again, so nothing waits any longer. */
export function hidePage(): void {
  // First what goes into the design, so that it is stored with it.
  flushAll();
  leaveTabs();
  storage.flush();
}

/** The page closes or reloads. */
export function leavePage(): void {
  flushAll();
  leaveTabs();
  storage.endSession(docStore.project);
}

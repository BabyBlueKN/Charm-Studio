/** The Print page can be about several files from the computer (`print/sheet.ts`) and not about what is open above it (W-82). */
import { openSheet, undoArrange, useSheet } from '../print/sheet';
import { useModel } from '../split/model';
import { useTabs } from '../state/tabs';
import { useAppTab, useUiMode } from '../state/uiMode';

/** Whether the files are what is on screen. */
export const filesShown = (): boolean => useSheet.getState().on && useUiMode.getState().tab === 'print';
export function useFilesShown(): boolean {
  const on = useSheet((s) => s.on), place = useAppTab();
  return on && place === 'print';
}
/** The page is about the open design or model. The files wait. */
export const hideFiles = (): void => { if (useSheet.getState().on) openSheet(false); };
// Another design or model was opened: that is what Print is about then.
useTabs.subscribe((s, was) => { if (s.active !== was.active) hideFiles(); });
useModel.subscribe((s, was) => { if (s.phase === 'opening' && was.phase !== 'opening') hideFiles(); });

/** Only the last way of arranging them can be taken back there. What is behind the page stays as it is. */
export const undoFiles = (): void => { if (filesShown()) undoArrange(); };
export const useFilesUndo = (): boolean => useSheet((s) => !!s.before);

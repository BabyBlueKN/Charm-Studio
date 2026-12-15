/**
 * Selecting something brings up its properties: a closed panel opens when a new part or a new piece
 * of the picture is selected. Closing it again stays the user's choice until the next selection.
 */
import { useApp } from '../state/app';
import { setPrefs, useWorkspace } from '../state/workspace';

const open = () => { if (!useWorkspace.getState().rightOpen) setPrefs({ rightOpen: true }); };
/** True when `now` holds something `before` did not. */
const grew = (now: readonly string[], before: readonly string[]) => now.some((id) => !before.includes(id));

export function openPanelOnSelect(): () => void {
  const offApp = useApp.subscribe((s, o) => { if (s.selection !== o.selection && grew(s.selection, o.selection)) open(); });
  const offPieces = useWorkspace.subscribe((s, o) => { if (s.pieceSel !== o.pieceSel && grew(s.pieceSel.ids, o.pieceSel.ids)) open(); });
  return () => { offApp(); offPieces(); };
}

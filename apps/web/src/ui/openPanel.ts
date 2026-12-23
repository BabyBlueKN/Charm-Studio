/**
 * Selecting something brings up its properties: a closed panel opens when a new part or a new piece
 * of the picture is selected. Closing it again stays the user's choice until the next selection.
 */
import { useApp } from '../state/app';
import { useFace } from '../state/face';
import { setPrefs, useWorkspace } from '../state/workspace';

const open = () => { if (!useWorkspace.getState().rightOpen) setPrefs({ rightOpen: true }); };
/** True when `now` holds something `before` did not. */
const grew = (now: readonly string[], before: readonly string[]) => now.some((id) => !before.includes(id));

/** From a row of the object list to the first thing that can be changed about it, and back with Escape. */
export function focusProperties(): void {
  open();
  requestAnimationFrame(() => document.querySelector<HTMLElement>('.props :is(input, select, button):not(:disabled)')?.focus());
}
export function backToList(e: { key: string; target: EventTarget; stopPropagation: () => void }): void {
  const row = document.querySelector<HTMLElement>('.parts-window .tree-row[tabindex="0"]');
  // Escape first ends what is going on: a line cut, chosen pieces, a tool.
  const w = useWorkspace.getState();
  if (e.key !== 'Escape' || !row || w.lineCut || w.pieceSel.ids.length || useFace.getState().face || useApp.getState().tool !== 'select') return;
  e.stopPropagation();
  row.focus();
}

export function openPanelOnSelect(): () => void {
  const offApp = useApp.subscribe((s, o) => { if (s.selection !== o.selection && grew(s.selection, o.selection)) open(); });
  const offPieces = useWorkspace.subscribe((s, o) => { if (s.pieceSel !== o.pieceSel && grew(s.pieceSel.ids, o.pieceSel.ids)) open(); });
  const offFace = useFace.subscribe((s) => { if (s.face) open(); });
  return () => { offApp(); offPieces(); offFace(); };
}

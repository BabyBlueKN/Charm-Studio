/**
 * Selecting something brings up its properties: a closed panel opens when a new part or a new piece
 * of the picture is selected. Closing it again stays the user's choice until the next selection.
 */
import { useApp } from '../state/app';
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
  const row = document.querySelector<HTMLElement>('.sidebar-right .tree-row[tabindex="0"]');
  if (e.key !== 'Escape' || !row) return;
  e.stopPropagation();
  row.focus();
}

export function openPanelOnSelect(): () => void {
  const offApp = useApp.subscribe((s, o) => { if (s.selection !== o.selection && grew(s.selection, o.selection)) open(); });
  const offPieces = useWorkspace.subscribe((s, o) => { if (s.pieceSel !== o.pieceSel && grew(s.pieceSel.ids, o.pieceSel.ids)) open(); });
  return () => { offApp(); offPieces(); };
}

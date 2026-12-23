/** The workspaces at the top left (owner, 2026-12-16): Cookie Cutter, 3D Editor, 3D Splitter. Each has its own row of open designs (`DocTabs`). */
import { useLayoutEffect, useRef } from 'react';
import { leaveDrawing } from '../state/drawings';
import { closePages } from '../state/pages';
import { enterWorkspace, goToPlace } from '../state/tabs';
import { APP_TABS, useUiMode, useWorkspaceId, workspaceOf, type AppTab } from '../state/uiMode';

/** Show a workspace, or a place inside one. An open page belongs to the workspace it was opened in. */
export function goToTab(tab: AppTab): void {
  const from = useUiMode.getState().tab;
  if (from === tab) return;
  // To another workspace the drawing page goes along with its tab; to another place it is closed.
  if (workspaceOf(from) === workspaceOf(tab)) leaveDrawing();
  closePages();
  goToPlace(tab);
  if (workspaceOf(from) !== workspaceOf(tab)) enterWorkspace(workspaceOf(tab));
}

/** The workspaces have the keyboard: the next bar is another component, so its open one takes the focus over. */
let keepFocus = false;

export function AppTabs() {
  const space = useWorkspaceId();
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (keepFocus) host.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    keepFocus = false;
  }, [space]);
  return (
    <div className="app-tabs" role="tablist" aria-label="Workspaces" ref={host}
      onKeyDown={(e) => {
        const i = APP_TABS.findIndex((t) => t.id === space), n = APP_TABS.length;
        const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
        if (to < 0) return;
        // Arrow keys also nudge the selected object: here they only choose a workspace.
        e.preventDefault();
        e.stopPropagation();
        keepFocus = APP_TABS[to]!.id !== space;
        goToTab(APP_TABS[to]!.id);
      }}>
      {APP_TABS.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={space === t.id} tabIndex={space === t.id ? 0 : -1} className="app-tab" title={t.hint} data-testid={`tab-${t.id}`} onClick={() => { keepFocus = t.id !== space; goToTab(t.id); }}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

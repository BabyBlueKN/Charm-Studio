/** The workspaces at the top left (owner, 2026-12-16): Cookie Cutter, 3D Editor, 3D Splitter. Each has its own row of open designs (`DocTabs`). */
import { useLayoutEffect, useRef } from 'react';
import { useApp } from '../state/app';
import * as A from '../state/actions';
import { closePages } from '../state/pages';
import { enterWorkspace } from '../state/tabs';
import { useWorkspace } from '../state/workspace';
import { APP_TABS, modeOf, setAppTab, useUiMode, useWorkspaceId, workspaceOf, type AppTab } from '../state/uiMode';

/** Show a workspace, or a place inside one. An open page belongs to the workspace it was opened in. */
export function goToTab(tab: AppTab): void {
  const from = useUiMode.getState().tab;
  if (from === tab) return;
  closePages();
  if (modeOf(tab) === 'simple') {
    // These have no controls to end these.
    useApp.setState({ tool: 'select', detailOpen: false });
    if (useApp.getState().renderMode === 'photoreal') A.setRenderMode('quality');
  }
  // The Add panel lies over the view; only the 3D Editor can keep it open, pinned.
  if (!useWorkspace.getState().addPinned) useWorkspace.setState({ addOpen: false });
  setAppTab(tab);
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

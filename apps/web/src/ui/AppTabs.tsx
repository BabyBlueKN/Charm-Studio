/** The tabs at the top left (W-20a): Cookie Cutter, Handles, Sketch, 3D Editor. One design runs through all of them. */
import { useLayoutEffect, useRef } from 'react';
import { useApp } from '../state/app';
import * as A from '../state/actions';
import { closePages } from '../state/pages';
import { APP_TABS, modeOf, setAppTab, useAppTab, useUiMode, type AppTab } from '../state/uiMode';

/** Show a tab. The design, its undo steps and the selection stay; an open page belongs to the tab it was opened in. */
export function goToTab(tab: AppTab): void {
  if (useUiMode.getState().tab === tab) return;
  closePages();
  if (modeOf(tab) === 'simple') {
    // These tabs have no controls to end these.
    useApp.setState({ tool: 'select', detailOpen: false });
    if (useApp.getState().renderMode === 'photoreal') A.setRenderMode('quality');
  }
  setAppTab(tab);
}

/** The tabs have the keyboard: the next bar is another component, so its open tab takes the focus over. */
let keepFocus = false;

export function AppTabs() {
  const tab = useAppTab();
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (keepFocus) host.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    keepFocus = false;
  }, [tab]);
  return (
    <div className="app-tabs" role="tablist" aria-label="What to work on" ref={host}
      onKeyDown={(e) => {
        const i = APP_TABS.findIndex((t) => t.id === tab), n = APP_TABS.length;
        const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
        if (to < 0) return;
        // Arrow keys also nudge the selected object: here they only choose a tab.
        e.preventDefault();
        e.stopPropagation();
        keepFocus = APP_TABS[to]!.id !== tab;
        goToTab(APP_TABS[to]!.id);
      }}>
      {APP_TABS.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} className="app-tab" title={t.hint} data-testid={`tab-${t.id}`} onClick={() => { keepFocus = t.id !== tab; goToTab(t.id); }}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

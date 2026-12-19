/**
 * The workspaces at the top of the app (owner, 2026-12-16): Cookie Cutter, 3D Editor and 3D Splitter.
 * Cookie Cutter is what everyone starts with: the cookie path, plain words and nothing a first-time
 * user does not need ("simple"); 3D Splitter is as plain. 3D Editor shows the whole modeller ("full").
 * Handles and Sketch are places inside a workspace, opened from its tools. Each workspace has its own
 * row of open designs (`tabs.ts`). See docs/design/FRIENDLY_UI.md.
 */
import { create } from 'zustand';

export const APP_TABS = [
  { id: 'cookie', label: 'Cookie Cutter', hint: 'Make cookie cutters and stamps' },
  { id: 'editor', label: '3D Editor', hint: 'Build and change any 3D shape' },
  { id: 'splitter', label: '3D Splitter', hint: 'Cut a part into pieces' },
] as const;
export type WorkspaceId = (typeof APP_TABS)[number]['id'];
/** What fills the window: a workspace, or a place inside one. */
export type AppTab = WorkspaceId | 'handles' | 'sketch';
const WORKSPACE_OF: Record<AppTab, WorkspaceId> = { cookie: 'cookie', handles: 'cookie', editor: 'editor', sketch: 'editor', splitter: 'splitter' };
export const workspaceOf = (tab: AppTab): WorkspaceId => WORKSPACE_OF[tab];
export type UiMode = 'simple' | 'full';
/** Kept apart from the workspace preferences, so a saved layout never changes the tab. */
export const UI_MODE_STORAGE_KEY = 'charm-studio:mode';

/** Also reads the two values stored before there were tabs. */
export function parseAppTab(raw: string | null | undefined): AppTab {
  if (raw === 'full') return 'editor';
  return raw && Object.hasOwn(WORKSPACE_OF, raw) ? (raw as AppTab) : 'cookie';
}
export const modeOf = (tab: AppTab): UiMode => (workspaceOf(tab) === 'editor' ? 'full' : 'simple');

function stored(): AppTab {
  try {
    return parseAppTab(globalThis.localStorage?.getItem(UI_MODE_STORAGE_KEY));
  } catch {
    return 'cookie';
  }
}

const first = stored();
export const useUiMode = create<{ tab: AppTab; mode: UiMode }>(() => ({ tab: first, mode: modeOf(first) }));
export const useAppTab = (): AppTab => useUiMode((s) => s.tab);
export const useWorkspaceId = (): WorkspaceId => useUiMode((s) => workspaceOf(s.tab));
/** True when only the simple set of controls should show. */
export const useSimple = (): boolean => useUiMode((s) => s.mode === 'simple');

export function setAppTab(tab: AppTab): void {
  useUiMode.setState({ tab, mode: modeOf(tab) });
  try {
    globalThis.localStorage?.setItem(UI_MODE_STORAGE_KEY, tab);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}
/** For code that only cares about simple or full. */
export const setUiMode = (mode: UiMode): void => setAppTab(mode === 'simple' ? 'cookie' : 'editor');

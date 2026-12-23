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
/** Beside the workspaces: where what is in one of them is made ready to print (W-65). It has no designs of its own. */
export const PRINT_TAB = { id: 'print', label: 'Print', hint: 'Colours, print quality and the file for Bambu Studio' } as const;
/** What fills the window: a workspace, a place inside one, or the print page for one. */
export type AppTab = WorkspaceId | 'handles' | 'sketch' | 'print';
const WORKSPACE_OF: Record<Exclude<AppTab, 'print'>, WorkspaceId> = { cookie: 'cookie', handles: 'cookie', editor: 'editor', sketch: 'editor', splitter: 'splitter' };
/** The print page is about the workspace one came from. */
export const workspaceOf = (tab: AppTab): WorkspaceId => (tab === 'print' ? useUiMode.getState().from : WORKSPACE_OF[tab]);
export type UiMode = 'simple' | 'full';
/** Kept apart from the workspace preferences, so a saved layout never changes the tab. */
export const UI_MODE_STORAGE_KEY = 'charm-studio:mode';
const FROM_KEY = 'charm-studio:print-from';

/** Also reads the two values stored before there were tabs. */
export function parseAppTab(raw: string | null | undefined): AppTab {
  if (raw === 'full') return 'editor';
  return raw && (raw === 'print' || Object.hasOwn(WORKSPACE_OF, raw)) ? (raw as AppTab) : 'cookie';
}
export const modeOf = (tab: AppTab): UiMode => (tab !== 'print' && workspaceOf(tab) === 'editor' ? 'full' : 'simple');

function stored(key: string): AppTab {
  try {
    return parseAppTab(globalThis.localStorage?.getItem(key));
  } catch {
    return 'cookie';
  }
}

const first = stored(UI_MODE_STORAGE_KEY), cameFrom = stored(FROM_KEY);
/** `from`: the workspace whose work the print page shows. */
export const useUiMode = create<{ tab: AppTab; mode: UiMode; from: WorkspaceId }>(() => ({ tab: first, mode: modeOf(first), from: cameFrom === 'print' ? 'cookie' : WORKSPACE_OF[cameFrom] }));
export const useAppTab = (): AppTab => useUiMode((s) => s.tab);
export const useWorkspaceId = (): WorkspaceId => useUiMode((s) => workspaceOf(s.tab));
/** True when only the simple set of controls should show. */
export const useSimple = (): boolean => useUiMode((s) => s.mode === 'simple');

export function setAppTab(tab: AppTab): void {
  const from = workspaceOf(tab === 'print' ? useUiMode.getState().tab : tab);
  useUiMode.setState({ tab, mode: modeOf(tab), from });
  try {
    globalThis.localStorage?.setItem(UI_MODE_STORAGE_KEY, tab);
    globalThis.localStorage?.setItem(FROM_KEY, from);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}
/** For code that only cares about simple or full. */
export const setUiMode = (mode: UiMode): void => setAppTab(mode === 'simple' ? 'cookie' : 'editor');

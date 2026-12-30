/**
 * The workspaces at the top of the app (owner, 2026-12-16; one 3D Editor since 2026-12-28, W-82): Cookie Cutter and 3D Editor.
 * The 3D Editor has two places inside, one tab: 'editor' (its tile Edit) and 'splitter' (its other tiles, `tiles.ts`). Both names are in what people have stored.
 * Cookie Cutter is what everyone starts with: the cookie path, plain words and nothing a first-time
 * user does not need ("simple"); 'splitter' is as plain. 'editor' shows the whole modeller ("full").
 * Handles and Sketch are places inside a workspace, opened from its tools. Each workspace has its own
 * row of open designs (`tabs.ts`). See docs/design/FRIENDLY_UI.md.
 */
import { create } from 'zustand';
import { useWorkspace } from './workspace';

/** What the tab for all 3D work is called (owner, 2026-12-28, for now). Every text takes it from here. */
export const EDITOR_NAME = '3D Imagine';

export const APP_TABS = [
  { id: 'cookie', label: 'Cookie Cutter', hint: 'Make cookie cutters and stamps' },
  { id: 'editor', label: EDITOR_NAME, hint: 'Build and change any 3D shape' },
  { id: 'splitter', label: EDITOR_NAME, hint: 'Cut a part into pieces' },
] as const;
export type WorkspaceId = (typeof APP_TABS)[number]['id'];
/** The two places of the 3D Editor are one to the person: one tab, one row of open designs. */
export const inEditor = (space: string): space is 'editor' | 'splitter' => space === 'editor' || space === 'splitter';
/** One tab for cookie cutters and 3D models (W-82), when the person switched that on in Settings. */
export const isJoined = (): boolean => useWorkspace.getState().joined;
export const sameTab = (a: string, b: string): boolean => a === b || (inEditor(a) && inEditor(b));
/** What someone has at home (W-71). */
export const INVENTORY_TAB = { id: 'inventory', label: 'Inventory', hint: 'What you have at home' } as const;
/** How the printers at home are (W-85). It is shown only where printers were added. */
export const PRINTERS_TAB = { id: 'printers', label: 'Printers', hint: 'How your printers are' } as const;
/** `print` is where what is in a workspace is made ready to print (W-65): the last tile of the 3D Editor and the last step of the Cookie Cutter (W-82), no tab of its own. */
type Beside = 'print' | 'inventory' | 'printers';
/** What fills the window: a workspace, a place inside one, the print page for one, the inventory, or the printers. */
export type AppTab = WorkspaceId | 'handles' | 'sketch' | Beside;
export const isBeside = (tab: AppTab): tab is Beside => tab === 'print' || tab === 'inventory' || tab === 'printers';
const WORKSPACE_OF: Record<Exclude<AppTab, Beside>, WorkspaceId> = { cookie: 'cookie', handles: 'cookie', editor: 'editor', sketch: 'editor', splitter: 'splitter' };
/** The print page is about the workspace one came from, and the inventory and the printers lead back there. */
export const workspaceOf = (tab: AppTab): WorkspaceId => (isBeside(tab) ? useUiMode.getState().from : WORKSPACE_OF[tab]);
/** The place whose work is on screen: on the Print page the one it was opened from. */
export const placeNow = (): AppTab => { const { tab, from } = useUiMode.getState(); return tab === 'print' ? from : tab; };
export type UiMode = 'simple' | 'full';
/** Kept apart from the workspace preferences, so a saved layout never changes the tab. */
export const UI_MODE_STORAGE_KEY = 'charm-studio:mode';
const FROM_KEY = 'charm-studio:print-from';
/** Which of the two places of the 3D Editor was shown last: its tab leads back there. */
const EDITOR_KEY = 'charm-studio:editor-place';

/** Also reads the two values stored before there were tabs. */
export function parseAppTab(raw: string | null | undefined): AppTab {
  if (raw === 'full') return 'editor';
  return raw && (isBeside(raw as AppTab) || Object.hasOwn(WORKSPACE_OF, raw)) ? (raw as AppTab) : 'cookie';
}
export const modeOf = (tab: AppTab): UiMode => (!isBeside(tab) && workspaceOf(tab) === 'editor' ? 'full' : 'simple');

function stored(key: string): AppTab {
  try {
    return parseAppTab(globalThis.localStorage?.getItem(key));
  } catch {
    return 'cookie';
  }
}

const first = stored(UI_MODE_STORAGE_KEY), cameFrom = stored(FROM_KEY);
let lastInEditor: 'editor' | 'splitter' = [first, cameFrom, stored(EDITOR_KEY)].find(inEditor) ?? 'editor';
export const editorPlace = (): 'editor' | 'splitter' => lastInEditor;
/** `from`: the workspace whose work the print page shows. */
export const useUiMode = create<{ tab: AppTab; mode: UiMode; from: WorkspaceId; /** Printing was looked at before the inventory or the printers: the way back leads there. */ printing: boolean }>(() => ({ printing: first === 'print', tab: first, mode: modeOf(first), from: isBeside(cameFrom) ? 'cookie' : WORKSPACE_OF[cameFrom] }));
export const useAppTab = (): AppTab => useUiMode((s) => s.tab);
export const useWorkspaceId = (): WorkspaceId => useUiMode((s) => workspaceOf(s.tab));
/** True when only the simple set of controls should show. */
export const useSimple = (): boolean => useUiMode((s) => s.mode === 'simple');

export function setAppTab(tab: AppTab): void {
  const from = workspaceOf(isBeside(tab) ? useUiMode.getState().tab : tab);
  if (inEditor(from)) lastInEditor = from;
  useUiMode.setState((s) => ({ tab, mode: modeOf(tab), from, printing: tab === 'print' || ((tab === 'inventory' || tab === 'printers') && s.printing) }));
  try {
    globalThis.localStorage?.setItem(UI_MODE_STORAGE_KEY, tab);
    globalThis.localStorage?.setItem(FROM_KEY, from);
    globalThis.localStorage?.setItem(EDITOR_KEY, lastInEditor);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}
/** For code that only cares about simple or full. */
export const setUiMode = (mode: UiMode): void => setAppTab(mode === 'simple' ? 'cookie' : 'editor');

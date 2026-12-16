/**
 * The tabs at the top of the app (owner, 2026-12-15 and 16): Cookie Cutter, Handles, Sketch and 3D Editor.
 * Cookie Cutter is what everyone starts with: the cookie path, plain words and nothing a first-time
 * user does not need ("simple"); Handles is as plain. Sketch and 3D Editor show the whole modeller ("full"). A tab only
 * changes what is shown, never the document or an export. See docs/design/FRIENDLY_UI.md.
 */
import { create } from 'zustand';

export const APP_TABS = [
  { id: 'cookie', label: 'Cookie Cutter', hint: 'Make cookie cutters and stamps' },
  { id: 'handles', label: 'Handles', hint: 'Print many handles at once, to glue to your stamps' },
  { id: 'sketch', label: 'Sketch', hint: 'Draw a flat shape with exact sizes, then turn it into 3D' },
  { id: 'editor', label: '3D Editor', hint: 'Build and change any 3D shape' },
] as const;
export type AppTab = (typeof APP_TABS)[number]['id'];
export type UiMode = 'simple' | 'full';
/** Kept apart from the workspace preferences, so a saved layout never changes the tab. */
export const UI_MODE_STORAGE_KEY = 'charm-studio:mode';

/** Also reads the two values stored before there were tabs. */
export function parseAppTab(raw: string | null | undefined): AppTab {
  if (raw === 'full') return 'editor';
  return APP_TABS.find((t) => t.id === raw)?.id ?? 'cookie';
}
export const modeOf = (tab: AppTab): UiMode => (tab === 'cookie' || tab === 'handles' ? 'simple' : 'full');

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

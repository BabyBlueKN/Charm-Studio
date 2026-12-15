/**
 * Simple or all tools (W-16). Simple is what everyone starts with: the cookie path, plain words and
 * nothing a first-time user does not need. "All tools" shows the whole modeller. It only changes
 * what is shown, never the document or an export. See docs/design/FRIENDLY_UI.md.
 */
import { create } from 'zustand';

export type UiMode = 'simple' | 'full';
/** Kept apart from the workspace preferences, so a saved layout never changes the mode. */
export const UI_MODE_STORAGE_KEY = 'charm-studio:mode';

export const parseUiMode = (raw: string | null | undefined): UiMode => (raw === 'full' ? 'full' : 'simple');

function stored(): UiMode {
  try {
    return parseUiMode(globalThis.localStorage?.getItem(UI_MODE_STORAGE_KEY));
  } catch {
    return 'simple';
  }
}

export const useUiMode = create<{ mode: UiMode }>(() => ({ mode: stored() }));
/** True when only the simple set of controls should show. */
export const useSimple = (): boolean => useUiMode((s) => s.mode === 'simple');

export function setUiMode(mode: UiMode): void {
  useUiMode.setState({ mode });
  try {
    globalThis.localStorage?.setItem(UI_MODE_STORAGE_KEY, mode);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

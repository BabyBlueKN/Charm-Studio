/** Light and dark themes: the choice is a browser preference; "system" follows the OS setting. */
import { useEffect, useSyncExternalStore } from 'react';
import { viewportRef } from '../state/app';
import { resolveTheme, useWorkspace } from '../state/workspace';

const query = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);

export function useSystemDark(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const q = query();
      q?.addEventListener('change', notify);
      return () => q?.removeEventListener('change', notify);
    },
    () => query()?.matches ?? false,
    () => false,
  );
}

/** Apply the theme to the document and the 3D viewport. */
export function useTheme(): void {
  const choice = useWorkspace((s) => s.theme);
  const theme = resolveTheme(choice, useSystemDark());
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    viewportRef.current?.setTheme(theme);
  }, [theme]);
}

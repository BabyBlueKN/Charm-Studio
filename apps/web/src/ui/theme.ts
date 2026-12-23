/** Light and dark themes: the choice is a browser preference; "system" follows the OS setting. */
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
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

/** The theme now shown. Canvases list it as an effect dependency, so they repaint when it changes. */
export function useShownTheme(): 'light' | 'dark' {
  const choice = useWorkspace((s) => s.theme);
  return resolveTheme(choice, useSystemDark());
}

/**
 * Apply the theme to the document and the 3D viewport. The document first, in a layout effect: it
 * runs before every passive effect, so a canvas repainting for the new theme reads the new tokens.
 * The viewport in a passive effect: on the first render it exists only after its own effect ran.
 */
export function useTheme(): void {
  const theme = useShownTheme();
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    // The phone's own bar above the page takes the colour of the theme that is chosen here.
    const bar = getComputedStyle(document.documentElement).getPropertyValue('--panel').trim();
    if (bar) document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => { m.content = bar; });
  }, [theme]);
  useEffect(() => {
    viewportRef.current?.setTheme(theme);
  }, [theme]);
}

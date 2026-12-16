/** Keys on a tab that shows a page instead of the design (Sketch, Handles). */
import { useEffect } from 'react';
import { useApp } from '../state/app';

/** Keys that still work on this page; the rest would act on a design that is not on screen. */
const keeps = (e: KeyboardEvent): boolean =>
  ['Tab', 'Enter', ' ', 'Escape', '?', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)
  || ((e.ctrlKey || e.metaKey) && ['z', 'y', 's', 'o'].includes(e.key.toLowerCase()))
  // Arrow keys choose a tab, and only there.
  || (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) && e.target instanceof HTMLElement && e.target.getAttribute('role') === 'tab')
  || (e.target instanceof HTMLElement && !!e.target.closest('input, [role="menu"], [role="dialog"], .ctx-menu'));

export function usePageKeys(): void {
  useEffect(() => {
    const guard = (e: KeyboardEvent) => { if (!useApp.getState().sketchDialog && !keeps(e)) e.stopPropagation(); };
    window.addEventListener('keydown', guard, true);
    return () => window.removeEventListener('keydown', guard, true);
  }, []);
}

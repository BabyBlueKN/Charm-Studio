/**
 * The drawing a cookie is being made from (W-63), on the page with the size. The drawing itself stays
 * among the unfinished ones of its tab (`state/drawings.ts`), so going back loses nothing. It is not
 * part of the design: once the cookie is made it is gone, and the page says so before.
 */
import { create } from 'zustand';
import type { SketchData } from '@charm-studio/sketch';
import { useApp } from '../state/app';
import { dropDrawing, useDrawings } from '../state/drawings';
import { openPage } from '../state/pages';
import { useUiMode } from '../state/uiMode';
import { goToTab } from '../ui/AppTabs';
import type { CookieOutline } from './cookieOutline';

export interface DrawnCookie extends CookieOutline { sketch: SketchData; tab: number; slot: string }

const useHanded = create<{ drawn: DrawnCookie | null; shown: number }>(() => ({ drawn: null, shown: 0 }));

/** The drawing handed over in the tab on screen. `shown` counts the times one was: the page then shows it. */
export function useDrawnCookie(): { drawn: DrawnCookie | null; shown: number } {
  const { drawn, shown } = useHanded(), tab = useDrawings((s) => s.tab);
  return { drawn: drawn?.tab === tab ? drawn : null, shown };
}

export function showDrawnCookie(sketch: SketchData, o: CookieOutline, slot: string): void {
  useHanded.setState((s) => ({ drawn: { ...o, sketch, slot, tab: useDrawings.getState().tab }, shown: s.shown + 1 }));
  // From the drawing tools of the 3D Editor the set is added to the open design: show it there.
  if (useUiMode.getState().tab === 'sketch') goToTab('editor');
  openPage('studio');
}

/** Back from the page with the size. */
export function changeDrawnCookie(): void {
  const { drawn } = useHanded.getState();
  if (drawn) useApp.setState({ sketchDialog: { kind: 'sketch', id: null, cookie: drawn.slot === 'cookie', slot: drawn.slot } });
}

export function forgetDrawnCookie(): void {
  const { drawn } = useHanded.getState();
  if (drawn) dropDrawing(drawn.slot, drawn.tab);
  useHanded.setState({ drawn: null });
}

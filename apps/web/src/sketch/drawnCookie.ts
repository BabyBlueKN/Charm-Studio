/**
 * The drawing a cookie is being made from (W-63). It lives between the drawing window and the page
 * with the size, so going back loses nothing. It is not part of the design: once the cookie is made
 * it is gone, and the page says so before.
 */
import { create } from 'zustand';
import type { SketchData } from '@charm-studio/sketch';
import { openPage } from '../state/pages';
import { useUiMode } from '../state/uiMode';
import { goToTab } from '../ui/AppTabs';
import type { CookieOutline } from './cookieOutline';

export interface DrawnCookie extends CookieOutline { sketch: SketchData }

export const useDrawnCookie = create<{ drawn: DrawnCookie | null; /** Counts the times a drawing was handed over: the page then shows it. */ shown: number }>(() => ({ drawn: null, shown: 0 }));

export function showDrawnCookie(sketch: SketchData, o: CookieOutline): void {
  useDrawnCookie.setState((s) => ({ drawn: { ...o, sketch }, shown: s.shown + 1 }));
  // From the drawing tools of the 3D Editor the set is added to the open design: show it there.
  if (useUiMode.getState().tab === 'sketch') goToTab('editor');
  openPage('studio');
}

export const forgetDrawnCookie = (): void => useDrawnCookie.setState({ drawn: null });

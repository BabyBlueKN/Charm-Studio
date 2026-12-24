import type { Page } from '@playwright/test';

/** Light or dark as Settings does it: the button for it leaves the top bar in the narrowest windows with wide letters (welcome.css, fit-4). */
export const setTheme = (page: Page, theme: 'light' | 'dark') => page.evaluate(async (theme) => {
  const at = '/src/state/workspace.ts';
  ((await import(at)) as { setPrefs(p: object): void }).setPrefs({ theme });
}, theme);

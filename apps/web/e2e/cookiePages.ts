import type { Page } from '@playwright/test';
import { openInEditor } from './openIn';

/**
 * The start page of a cookie in the 3D Editor, with every field. The 3D Editor is for 3D models: it offers this page only in a design
 * with a stamp, or with the cookie cutter steps switched on. Those ways have their own checks (editor-tab.spec.ts, flow.spec.ts); the
 * tests of the page itself open it directly.
 */
export async function openStudio(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const path = '/src/state/pages.ts';
    ((await import(/* @vite-ignore */ path)) as { openPage: (p: string) => void }).openPage('studio');
  });
}

type File = Parameters<ReturnType<Page['getByTestId']>['setInputFiles']>[0];
/** A cookie made of a picture the way everyone makes it, in the Cookie Cutter, and then shown in the 3D Editor with its stamp chosen. */
export async function pictureSet(page: Page, file: File): Promise<void> {
  await page.getByTestId('tab-cookie').click();
  await page.getByTestId('new-menu').click();
  await page.getByTestId('create-picture').click();
  await page.getByTestId('import-file').setInputFiles(file);
  await makeAndShowInEditor(page);
}

/** From the page with the picture of a cookie: make it, show it in the 3D Editor and choose its stamp. */
export async function makeAndShowInEditor(page: Page): Promise<void> {
  await page.getByTestId('import-add').click({ timeout: 120_000 });
  await page.getByTestId('import-add').waitFor({ state: 'hidden' });
  await openInEditor(page);
  await page.locator('.parts-window .tree-row', { hasText: / stamp/ }).first().locator('.tree-label').click();
}

/** Words on a stamp whose "Flip picture" is off: said beside the switch and before a file is saved, with a button that puts it right. */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';

type Hook = { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; settings: { mirror?: boolean } }> } }; commands: Record<string, (...a: unknown[]) => { stampId: string }>; actions: { setSelection(ids: string[]): void }; kernel: { whenIdle(): Promise<boolean> } } };

/** A cookie with one piece that is words, its stamp chosen. */
const words = async (page: Page) => {
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toHaveClass(/kernel-ready/, { timeout: 90_000 });
  await page.evaluate(async () => {
    const w = (window as unknown as Hook).__charmStudio;
    const ring = (id: string, x: number, y: number) => ({ id, segments: ([[-x, -y], [x, -y], [x, y], [-x, y]] as const).map((start, i) => ({ id: `${id}${i}`, start })) });
    const flat = (x: number, y: number) => ({ outer: [[-x, -y], [x, -y], [x, y], [-x, y]], holes: [] });
    const design = { version: 1, treatments: [{ id: 't', mode: 'raised', heightMm: 3, crownMm: 1, draftDeg: 5 }], entities: [{ id: 'e', treatmentId: 't', source: { origin: 'text' }, outer: ring('c', 12, 4), holes: [] }], outline: [ring('o', 20, 15)] };
    const { stampId } = w.commands.addCookieSet!(w.docStore, { name: 'Mia', artwork: { detail: [flat(12, 4)], silhouette: [flat(20, 15)], source: null } });
    w.commands.setStampDesign!(w.docStore, stampId, design, { generated: { detail: [flat(12, 4)], silhouette: [flat(20, 15)], detailHeights: [3] } });
    w.commands.setStampSettings!(w.docStore, stampId, { mirror: false });
    w.actions.setSelection([stampId]);
    await w.kernel.whenIdle();
  });
};
const flipped = (page: Page) => page.evaluate(() => Object.values((window as unknown as Hook).__charmStudio.docStore.project.nodes).find((n) => n.kind === 'stamp')!.settings.mirror);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const note = (page: Page) => page.getByTestId('words-backwards');

for (const all of [false, true]) test.describe(all ? 'with all tools' : 'in simple mode', () => {
  test.use(all ? { viewport: { width: 1024, height: 800 }, colorScheme: 'dark' } : { viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [] } });
  test('is said beside the switch and before saving', async ({ page }) => {
    test.setTimeout(240_000);
    await words(page);
    const mirror = page.getByTestId('stamp-mirror');
    await expect(mirror).not.toBeChecked();
    await mirror.scrollIntoViewIfNeeded();
    await expect(note(page)).toContainText('would read backwards on the cookie');
    await shot(page, `switch-${all}`);
    await page.evaluate(async () => { const at = '/src/state/pages.ts'; ((await import(at)) as { openPage(p: string): void }).openPage('export'); });
    const dialog = page.getByTestId('export-dialog');
    await expect(dialog.getByTestId('words-backwards')).toContainText('Mia stamp');
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="words-backwards"]').analyze();
    expect(violations).toEqual([]);
    await shot(page, `save-${all}`);
    // Nothing is flipped by itself; the button does it, also with the keyboard.
    expect(await flipped(page)).toBe(false);
    await dialog.getByRole('button', { name: 'Flip the picture' }).focus();
    await page.keyboard.press('Enter');
    await expect(note(page)).toHaveCount(0);
    expect(await flipped(page)).toBe(true);
  });
});

/**
 * W-72a: what the person decides about the lines of a picture is kept in this browser and offered for a new picture, which stays as it
 * was imported until the person takes it, for this one or always; with one press back, and Settings shows and forgets it. The decisions put in beforehand are made up. Each safeguard on its
 * own is in `src/state/pictureLines.test.ts`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { axe, reach, settle, textSize } from './reach';
import { toPrint } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(400_000);

const id = (page: Page, t: string) => page.getByTestId(t);
const KEY = 'charm-studio:learning';
interface Entry { about: string; situation: Record<string, unknown>; usual: number; proposed: number; kept: number }
interface Hook { docStore: { undoLabel: () => string | undefined; project: { nodes: Record<string, { id: string; kind: string }> } }; actions: { setSelection: (ids: string[]) => void }; kernel: { whenIdle: () => Promise<unknown> } }

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
});
test.afterEach(() => expect(errors, 'errors on the page').toEqual([]));

const kept = (page: Page, about: string): Promise<Entry[]> => page.evaluate(([k, a]) => (JSON.parse(localStorage.getItem(k!) ?? '{"decisions":[]}') as { decisions: Entry[] }).decisions.filter((d) => d.about === a), [KEY, about]);
const widths = (page: Page) => kept(page, 'picture-line-width'), smooths = (page: Page) => kept(page, 'picture-line-smooth');
const numbers = (e: Entry[]) => e.map((d) => [d.usual, d.proposed, d.kept]);

/** Open the app with decisions about pictures that came with lines of 0.8 mm. */
async function open(page: Page, width: number[] = [], smooth: number[] = []) {
  await page.goto('/');
  if (width.length + smooth.length) {
    await page.evaluate(([k, w, s]) => {
      const entry = (about: string, usual: number) => (v: number, i: number) => ({ about, of: `p-s${i}`, when: 1000 + i, app: '1.0.0', situation: { kind: 'photo', stamp: 'deboss', sizeMm: 65 }, usual, proposed: usual, kept: v });
      localStorage.setItem(k, JSON.stringify({ version: 1, on: true, decisions: [...w.map(entry('picture-line-width', 0.8)), ...s.map(entry('picture-line-smooth', 0))] }));
    }, [KEY, width, smooth] as const);
    await page.reload();
  }
  await expect(id(page, 'kernel-status')).toContainText('Ready', { timeout: 60_000 });
}
const built = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.kernel.whenIdle());
const undoLabel = (page: Page) => page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.docStore.undoLabel());
async function goat(page: Page) {
  await id(page, 'import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url)));
  await expect(id(page, 'import-add')).toBeEnabled({ timeout: 120_000 });
  await id(page, 'import-add').click();
  await expect(id(page, 'piece-line-width')).toHaveValue(/\d/, { timeout: 90_000 });
  await built(page);
}
/** The lines of the picture that was just imported are measured, so it is watched from now on. */
const watched = (page: Page) => expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('charm-studio:learning-open') ?? '[]') as unknown[]).length), { timeout: 60_000 });
async function type(page: Page, field: string, value: string) {
  await id(page, field).fill(value);
  await id(page, field).press('Enter');
}
const openLearned = (page: Page) => page.evaluate(async () => {
  const at = '/src/state/settingsUi.ts';
  ((await import(at)) as { openSettings: (s?: string) => void }).openSettings('learned');
});

test('a saved design is one decision, whatever was tried before; one that is closed is none', async ({ page }) => {
  await open(page);
  await id(page, 'welcome-picture').click();
  await goat(page);
  await watched(page).toBe(1);
  await expect(id(page, 'from-pictures')).toHaveCount(0);
  const usual = Number(await id(page, 'piece-line-width').inputValue());
  await type(page, 'piece-line-width', '1.2');
  await expect.poll(() => undoLabel(page), { timeout: 60_000 }).toBe('Line thickness');
  await type(page, 'piece-smooth', '40');
  await expect.poll(() => undoLabel(page), { timeout: 60_000 }).toBe('Smooth lines');
  expect(await widths(page), 'moving a slider decides nothing').toEqual([]);
  await id(page, 'save').click();
  await expect.poll(async () => numbers(await widths(page)), { timeout: 60_000 }).toEqual([[usual, usual, 1.2]]);
  expect(numbers(await smooths(page))).toEqual([[0, 0, 40]]);

  // The same design again, now bigger: its entry is replaced, and the usual lines would have grown with it.
  await type(page, 'cookie-size', '80');
  await expect(id(page, 'piece-smooth')).toHaveValue('0', { timeout: 60_000 });
  await built(page);
  await id(page, 'save').click();
  await expect.poll(async () => (await widths(page)).map((d) => Number(d.situation['sizeMm']) > 72), { timeout: 60_000 }).toEqual([true]);
  const [big] = await widths(page);
  expect(big!.usual).toBeGreaterThan(usual * 1.15);
  expect(big!.kept).toBeGreaterThan(1.35);
  expect((await smooths(page)).map((d) => d.kept), 'lines that were smoothed and then made bigger are still smoothed').toEqual([40]);

  // Another picture that is closed without keeping it.
  await page.evaluate(async () => { const at = '/src/state/pages.ts'; ((await import(at)) as { openPage: (p: string) => void }).openPage('picture'); });
  await goat(page);
  await watched(page).toBe(2);
  await type(page, 'piece-line-width', '1.6');
  await expect.poll(() => undoLabel(page), { timeout: 60_000 }).toBe('Line thickness');
  await page.evaluate(async () => { const at = '/src/state/tabs.ts'; const t = (await import(at)) as { closeTab: (k: number) => Promise<void>; useTabs: { getState: () => { active: number } } }; await t.closeTab(t.useTabs.getState().active); });
  await built(page);
  expect(await widths(page)).toHaveLength(1);
});

test('what the last pictures say is offered in one line, used in one press, and goes back in one press', async ({ page }) => {
  await open(page, [1.4, 1.5, 1.4, 1.4, 1.3, 1.4], [40, 50, 40, 40, 45, 40]);
  await id(page, 'welcome-picture').click();
  await goat(page);
  const offer = id(page, 'lines-offer');
  await expect(offer).toContainText(/1\.20? mm, (smooth )?25 %/, { timeout: 60_000 });
  await offer.getByRole('button', { name: 'What is Suggested lines?' }).click();
  await expect(page.locator('[popover]:popover-open')).toContainText('for every next picture, photo or drawing, without asking');
  await page.keyboard.press('Escape');
  // Nothing has changed.
  await expect(id(page, 'piece-line-width')).toHaveValue(/^0\.80?$/);
  await expect(id(page, 'piece-smooth')).toHaveValue('0');
  expect(await undoLabel(page)).not.toBe('Lines from your last pictures');
  await id(page, 'use-lines').click();
  const note = id(page, 'from-pictures'), lines = id(page, 'section-simple-picture').locator('xpath=ancestor::section[1]');
  // With wide letters the line says it shorter (FromPictures.tsx).
  await expect(note).toContainText(/From (your last )?6 pictures/, { timeout: 60_000 });
  // (4 × 0.8 + 6 × 1.4) / 10 = 1.16, and (4 × 0 + 6 × 42.5) / 10 = 25.5
  await expect(id(page, 'piece-line-width')).toHaveValue(/^1\.20?$/);
  await expect(id(page, 'piece-smooth')).toHaveValue('25');
  expect(await undoLabel(page)).toBe('Lines from your last pictures');
  await built(page);
  await expect(page.getByText('No problems found').first()).toBeVisible();
  // The explanation that would stand in a line of its own is behind the "?".
  await expect(id(page, 'piece-lines-note')).toHaveCount(0);
  const high = async () => Math.round((await lines.boundingBox())!.height), withNote = await high();
  await note.getByRole('button').first().click();
  await expect(page.locator('[popover]:popover-open')).toContainText('Filled areas, such as eyes, keep their size.');
  await page.keyboard.press('Escape');

  // One Undo is the picture as it was imported, Redo brings the learned lines again, with the note.
  await id(page, 'undo').click();
  await expect(id(page, 'piece-line-width')).toHaveValue(/^0\.80?$/, { timeout: 60_000 });
  await expect(id(page, 'piece-smooth')).toHaveValue('0');
  await expect(note).toHaveCount(0);
  await built(page);
  await expect(id(page, 'piece-inside-drawn')).toBeVisible();
  await expect.poll(async () => { const h = withNote - (await high()); return h > 40 ? `${h} px more` : 'one line at most'; }).toBe('one line at most');
  await id(page, 'redo').click();
  await expect(note).toBeVisible({ timeout: 60_000 });

  // One that is moved is the person's own; the other one is still from the pictures.
  await type(page, 'piece-smooth', '60');
  await expect.poll(() => undoLabel(page), { timeout: 60_000 }).toBe('Smooth lines');
  await expect(note).toBeVisible();
  await id(page, 'usual-lines').click();
  await expect(id(page, 'piece-line-width')).toHaveValue(/^0\.80?$/, { timeout: 60_000 });
  await expect(id(page, 'piece-smooth')).toHaveValue('60');
  await expect(note).toHaveCount(0);
  // The thickness is the usual one again, so it can be had again; the other one is the person's own.
  await expect(offer).not.toContainText('smooth');

  // Going on to printing keeps what it is now.
  await toPrint(page);
  await expect.poll(async () => numbers((await widths(page)).slice(6)), { timeout: 60_000 }).toEqual([[0.8, 1.2, 0.8]]);
  expect(numbers((await smooths(page)).slice(6))).toEqual([[0, 25, 60]]);
});

test('Always uses it for the next picture too, until Settings says to ask first', async ({ page }) => {
  await open(page, [1.4, 1.4, 1.4, 1.4, 1.4, 1.4]);
  await id(page, 'welcome-picture').click();
  await goat(page);
  await id(page, 'always-lines').click({ timeout: 60_000 });
  await expect(id(page, 'from-pictures')).toBeVisible({ timeout: 60_000 });
  const again = async () => { await page.evaluate(async () => { const at = '/src/state/pages.ts'; ((await import(at)) as { openPage: (p: string) => void }).openPage('picture'); }); await goat(page); };
  await again();
  await expect(id(page, 'from-pictures')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'lines-offer')).toHaveCount(0);
  await openLearned(page);
  await expect(id(page, 'option-picture-line-width')).toContainText('The next one starts at about 1.2 mm.');
  await id(page, 'ask-picture-line-width').click();
  await expect(id(page, 'ask-picture-line-width')).toHaveCount(0);
  await expect(id(page, 'forget-picture-line-width')).toBeFocused();
  await expect(id(page, 'option-picture-line-width')).toContainText('For the next one the app offers about 1.2 mm.');
});

test('What I learned: read it, forget one, forget all after a question', async ({ page }) => {
  await open(page, [1.4, 1.4, 1.4, 1.4, 1.4, 1.4], [30, 30]);
  await openLearned(page);
  const width = id(page, 'option-picture-line-width'), smooth = id(page, 'option-picture-line-smooth');
  await expect(width).toContainText('You usually choose 1.4 mm. For the next one the app offers about 1.2 mm. From 6 pictures.');
  await expect(smooth).toContainText('Not enough to go by yet. From 2 pictures.');
  await id(page, 'forget-picture-line-smooth').click();
  await expect(smooth).toHaveCount(0);
  await expect(id(page, 'settings-status')).toContainText('Forgotten');
  expect([(await widths(page)).length, (await smooths(page)).length]).toEqual([6, 0]);

  // All of it asks first; pressing twice in the same place forgets nothing.
  await id(page, 'learned-forget-all').dblclick();
  await expect(id(page, 'learned-forget-all')).toBeVisible();
  expect(await widths(page)).toHaveLength(6);
  await id(page, 'learned-forget-all').focus();
  await page.keyboard.press('Enter');
  await expect(id(page, 'learned-keep')).toBeFocused();
  await id(page, 'learned-forget-sure').click();
  await expect(id(page, 'option-learned-none')).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();
});

test('switched off, nothing learned is used and nothing new is kept', async ({ page }) => {
  await open(page, [1.4, 1.4, 1.4, 1.4, 1.4, 1.4]);
  await openLearned(page);
  await page.getByRole('switch', { name: 'Learn from what I do' }).click();
  await id(page, 'settings-done').click();
  await id(page, 'welcome-picture').click();
  await goat(page);
  await id(page, 'save').click();
  await expect(page.getByText('Your project is saved.')).toBeVisible();
  // As long as the learned lines take when it is on.
  await page.waitForTimeout(8000);
  await expect(id(page, 'from-pictures').or(id(page, 'lines-offer'))).toHaveCount(0);
  await expect(id(page, 'piece-line-width')).toHaveValue(/^0\.80?$/);
  expect(await widths(page)).toHaveLength(6);
  expect(await page.evaluate(() => localStorage.getItem('charm-studio:learning-open'))).toBeNull();
});

test('what an earlier version stored is still there, and what cannot be read is said and kept', async ({ page }) => {
  // Written by the code of that version, with one picture that has lines of 0.4 mm.
  const { storage } = JSON.parse(readFileSync(new URL('../../../tools/fixtures/learned-before/626872cb.json', import.meta.url), 'utf8')) as { storage: Record<string, string> };
  const record = JSON.parse(storage[KEY]!) as { decisions: unknown[] };
  await page.goto('/');
  await page.evaluate(([k, all, text]) => { for (const [key, v] of Object.entries(all)) localStorage.setItem(key, v); localStorage.setItem(k, text); }, [KEY, storage, JSON.stringify({ ...record, decisions: [...record.decisions, { about: 'later kind' }] })] as const);
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(id(page, 'kernel-status')).toContainText('Ready', { timeout: 60_000 });
    await openLearned(page);
    await expect(id(page, 'learned-each')).toHaveText('Show each one (6)');
    await expect(id(page, 'learned-unread')).toHaveText('1 result could not be read. It is kept, but not used.');
    expect((await widths(page)).map((d) => d.kept).sort()).toEqual([0.4, 1.2, 1.4]);
  }
  await id(page, 'learned-each').click();
  await expect(id(page, 'learned-entries')).toContainText('0.4 mm chosen');
  if (process.env.LEARNING_PICTURES) await page.screenshot({ path: `${process.env.LEARNING_PICTURES}/an-older-record.png` });
  expect((await axe(page)).map((f) => `${f.what}: ${f.why}`)).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) test(`the note and the page can be read and reached in small windows, with a wide font and larger letters, ${theme}`, async ({ page }) => {
  await page.addInitScript((t) => localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })), theme);
  await open(page, [1.4, 1.5, 1.4, 1.4, 1.3, 1.4], [40, 50, 40, 40, 45, 40]);
  await id(page, 'welcome-picture').click();
  await goat(page);
  await expect(id(page, 'lines-offer')).toBeVisible({ timeout: 60_000 });
  await built(page);
  const about = /from-pictures|usual-lines|lines-offer|use-lines|always-lines|ask-picture|learned|forget-|picture-line|set-learn|the whole page/;
  const looks = async (where: string, line = 'from-pictures') => {
    for (const wide of [false, true]) {
      const font = wide ? await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' }) : null;
      for (const scale of [1, 1.25]) {
        await textSize(page, scale);
        for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024]] as const) {
          await page.setViewportSize({ width, height });
          // The panel is opened with these letters.
          if (where.startsWith('the note')) await page.evaluate(async () => {
            const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio, stamp = Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'stamp')!;
            cs.actions.setSelection([]);
            await new Promise((r) => setTimeout(r, 100));
            cs.actions.setSelection([stamp.id]);
          });
          if (line && where.startsWith('the note') && width > 1000) await expect(id(page, line)).toBeVisible({ timeout: 30_000 });
          await settle(page);
          const say = `${where}: ${width} x ${height}${wide ? ', Verdana' : ''}, letters ${100 * scale} %`;
          expect.soft((await reach(page)).filter((f) => about.test(f.what)).map((f) => `${f.kind}: ${f.what}: ${f.why}`), say).toEqual([]);
          const note = id(page, line);
          if (where.startsWith('the note') && (await note.isVisible())) expect.soft((await note.boundingBox())!.height, `${say}: on one line`).toBeLessThanOrEqual(36);
        }
      }
      if (wide && process.env.LEARNING_PICTURES) {
        await page.setViewportSize({ width: 1024, height: 768 });
        await settle(page);
        await page.screenshot({ path: `${process.env.LEARNING_PICTURES}/wide-125-${where.replaceAll(' ', '-')}-${theme}.png` });
      }
      await textSize(page, 1);
      await font?.evaluate((e) => (e as Element).remove());
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page);
    if (process.env.LEARNING_PICTURES) await page.screenshot({ path: `${process.env.LEARNING_PICTURES}/${where.replaceAll(' ', '-')}-${theme}.png` });
    expect.soft((await axe(page)).map((f) => `${f.what}: ${f.why}`), where).toEqual([]);
  };
  await looks('the note with the offer', 'lines-offer');
  await id(page, 'always-lines').click();
  await expect(id(page, 'from-pictures')).toBeVisible({ timeout: 60_000 });
  await built(page);
  await looks('the note');
  await openLearned(page);
  await looks('the page');
  await id(page, 'learned-forget-all').click();
  await looks('the question');
});

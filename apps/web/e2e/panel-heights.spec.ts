/**
 * No panel grows back (W-69, "as little scrolling as possible"): the height of what is in each panel at 1440 x 900, and a limit a
 * tenth above what was measured on 2026-12-23 with normal and with wide letters. A new setting goes into a card that is folded, a new
 * explanation behind "?"; only when neither will do does the number here change, and the pull request says why.
 *
 * The part panel of the Cookie Cutter is measured twice (owner, 2026-12-24: "I should still be able to scroll to see additional
 * settings"): the everyday settings on top, which must stay in view, and all of it, where the rarer ones follow open.
 *
 * The Print page likewise: all its settings are in one column, 1190 px in place of 496, and 1352 since "Before you print" (2026-12-24), whose four
 * lines are to be read and so are not folded away; it stands below what is used often. So what is used often has a limit of its own there: how
 * it should print, colours, order and support are in sight without scrolling.
 *
 * Split went from 357 to 672 px with the tiles (W-82, 2026-12-28): the four tools that floated over the model are rows in it. It does not scroll at 1440 x 900.
 * With Natural parts or Every colour its own part, the first choice of Split it for me, 52 px more: it decides what is planned, so it is in sight.
 *
 * With nothing chosen 350 became 390 px (2026-12-31): without a handle in the set its kind and size stand in the box of the hole, below. It needs no scrolling.
 */
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { split } from './balls';
import { side } from './side';
import { toEdit, toPrint } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);

/** Height of the content, px. */
const MEASURED = {
  'cookie: nothing chosen': 390, 'cookie: stamp': 611, 'cookie: cutter': 444, 'cookie: words': 914, 'cookie: stamp, all': 1958, 'cookie: cutter, all': 1593, 'cookie: saving': 447,
  'print: a cookie': 1352, 'editor: a box': 790, 'settings: look': 513,
  'splitter: prepare': 248, 'splitter: cut': 724, 'splitter: a joint': 707, 'splitter: print': 184,
};
const id = (page: Page, t: string) => page.getByTestId(t);
/** The height of all that is in the box, also where it is lower than the box. */
async function within(page: Page, what: keyof typeof MEASURED, box: string, everyday = false) {
  const height = () => page.locator(box).first().evaluate((e, everyday) => {
    const rare = everyday && e.querySelector('[data-testid="section-simple-stamp"], [data-testid="part-all-settings"]');
    if (rare) return Math.round(rare.getBoundingClientRect().top - e.getBoundingClientRect().top + e.scrollTop);
    const top = e.getBoundingClientRect().top - e.scrollTop, bottoms = [...e.querySelectorAll('*')].filter((c) => c.checkVisibility() && !c.closest('[popover], .sr-only')).map((c) => c.getBoundingClientRect().bottom - top);
    return Math.round(e.scrollHeight > e.clientHeight ? e.scrollHeight : Math.max(...bottoms));
  }, everyday);
  let last = -1;
  await expect.poll(async () => { const h = await height(), same = h === last; last = h; return same; }, { intervals: [500] }).toBe(true);
  if (process.env.HEIGHTS) console.log(what, last);
  expect.soft(last, `${what}: it was ${MEASURED[what]} px`).toBeLessThanOrEqual(MEASURED[what] * 1.1);
}
interface Hook { docStore: { project: { nodes: Record<string, { id: string; kind: string }> } }; actions: { setSelection: (ids: string[]) => void; addPrimitive: (k: string) => Promise<unknown> }; kernel: { whenIdle: () => Promise<unknown> } }
const choose = (page: Page, kind: string | null) => page.evaluate(async (k) => {
  const cs = (window as unknown as { __charmStudio: Hook }).__charmStudio;
  cs.actions.setSelection(Object.values(cs.docStore.project.nodes).filter((n) => n.kind === k).slice(0, 1).map((n) => n.id));
  await cs.kernel.whenIdle();
}, kind);
async function start(page: Page) {
  if (process.env.FONT) await page.addInitScript((f) => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontFamily = f; }), process.env.FONT);
  await page.goto('/');
  await expect(id(page, 'kernel-status')).toContainText('Ready', { timeout: 60_000 });
}

test('Cookie Cutter, saving, Print and Settings', async ({ page }) => {
  await start(page);
  await id(page, 'welcome-picture').click();
  await id(page, 'import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/goat.png', import.meta.url)));
  await expect(id(page, 'import-add')).toBeEnabled({ timeout: 90_000 });
  await id(page, 'import-add').click();
  await expect(id(page, 'flow-export')).toContainText('Next step', { timeout: 60_000 });
  await choose(page, 'stamp');
  await expect(id(page, 'piece-smooth')).toHaveValue(/\d/, { timeout: 60_000 });
  await within(page, 'cookie: stamp', '.props', true);
  await within(page, 'cookie: stamp, all', '.props');
  await choose(page, 'cutter');
  await within(page, 'cookie: cutter', '.props', true);
  await within(page, 'cookie: cutter, all', '.props');
  await choose(page, null);
  await within(page, 'cookie: nothing chosen', '.props');
  await id(page, 'flow-export').click();
  await expect(id(page, 'export-3mf')).toBeEnabled({ timeout: 90_000 });
  await within(page, 'cookie: saving', '.finish-body');
  await page.keyboard.press('Escape');
  await toPrint(page);
  await expect(id(page, 'print-save')).toBeEnabled({ timeout: 90_000 });
  await within(page, 'print: a cookie', '.print-choices');
  const [often, seen] = await page.locator('.print-choices').evaluate((e) => [e.querySelector('[data-testid="print-first"]')!.getBoundingClientRect().top - e.getBoundingClientRect().top, e.clientHeight]);
  expect.soft(often, 'what is used often on the Print page is in sight').toBeLessThan(seen!);
  await page.evaluate(async () => { const at = '/src/state/settingsUi.ts'; ((await import(/* @vite-ignore */ at)) as { openSettings: (s?: string) => void }).openSettings('look'); });
  await within(page, 'settings: look', '.set-main');
});
test('words, and a box in the 3D Editor', async ({ page }) => {
  await start(page);
  await id(page, 'welcome-name').click();
  await id(page, 'text-content').fill('Mia');
  await id(page, 'text-apply').click();
  await expect(id(page, 'words-content')).toHaveValue('Mia', { timeout: 30_000 });
  await choose(page, 'stamp');
  await within(page, 'cookie: words', '.props', true);
  await toEdit(page);
  await page.evaluate(() => (window as unknown as { __charmStudio: Hook }).__charmStudio.actions.addPrimitive('box'));
  await choose(page, 'primitive');
  await within(page, 'editor: a box', '.props');
});
test('3D Splitter: the four steps', async ({ page }) => {
  await start(page);
  await split(page);
  await side(page, 'ready');
  await within(page, 'splitter: prepare', '.side-scroll');
  await side(page, 'cut', 'model-auto');
  await within(page, 'splitter: cut', '.side-scroll');
  expect.soft(await page.locator('.side-scroll').evaluate((e) => e.scrollHeight - e.clientHeight), 'cutting needs no scrolling').toBeLessThanOrEqual(0);
  await side(page, 'join', 'model-pegs');
  await id(page, 'join-all-peg').click();
  await expect(id(page, 'peg-joints')).toHaveAttribute('aria-busy', 'false', { timeout: 90_000 });
  await id(page, 'peg-joint').first().click();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/joint.png' });
  await within(page, 'splitter: a joint', '.side-scroll');
  await side(page, 'save');
  await within(page, 'splitter: print', '.side-scroll');
});

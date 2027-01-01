/** One Undo and one Redo over editing and splitting (W-82): the last step goes first, whichever tile it was made in and whichever is open. On a made-up figure. */
import { expect, test, type Page } from '@playwright/test';
import { split } from './balls';
import { tile } from './places';

const id = (page: Page, name: string) => page.getByTestId(name);
interface Hook { docStore: { project: { rootIds: string[]; nodes: Record<string, { transform: { position: number[] } }> }; transact(label: string, change: (d: Hook['docStore']['project']) => void): boolean } }
const hook = 'window.__charmStudio';
const xs = (page: Page) => page.evaluate((h) => { const { project: p } = (eval(h) as Hook).docStore; return p.rootIds.map((i) => Math.round(p.nodes[i]!.transform.position[0]!)); }, hook);
const move = (page: Page) => page.evaluate((h) => { (eval(h) as Hook).docStore.transact('Move', (d) => { d.nodes[d.rootIds[1]!]!.transform.position[0]! += 30; }); }, hook);
const calm = async (page: Page) => { for (const t of ['shared-busy', 'model-busy']) await expect(id(page, t)).toHaveCount(0, { timeout: 60_000 }); };
const rows = (page: Page, n: number) => expect(page.locator('.tree-row')).toHaveCount(n, { timeout: 60_000 });
const parts = (page: Page, n: number) => expect(id(page, 'model-part')).toHaveCount(n, { timeout: 60_000 });

test.beforeEach(async ({ page }) => { test.setTimeout(180_000); await page.goto('/'); await split(page); });

test('in Edit: the move goes first, then the cut that was made in Split; Redo brings both back', async ({ page }) => {
  await tile(page, 'edit');
  await rows(page, 2);
  await calm(page);
  const before = await xs(page);
  await move(page);
  const moved = await xs(page);
  await id(page, 'undo').click();
  await expect.poll(() => xs(page)).toEqual(before);
  await rows(page, 2);
  // Only the cut is left, and it was made elsewhere.
  await expect(id(page, 'undo')).toBeEnabled();
  await id(page, 'undo').click();
  await rows(page, 1);
  await expect(id(page, 'tile-edit')).toHaveAttribute('aria-selected', 'true');
  await calm(page);
  await id(page, 'redo').click();
  await rows(page, 2);
  await expect.poll(() => xs(page)).toEqual(before);
  await id(page, 'redo').click();
  await expect.poll(() => xs(page)).toEqual(moved);
  await expect(id(page, 'redo')).toBeDisabled();
  await expect(page.locator('.doc-tab')).toHaveCount(1);
});

test('in Split: a move made in Edit is there without a question, and Undo brings the split back with its cut', async ({ page }) => {
  await tile(page, 'edit');
  await rows(page, 2);
  await calm(page);
  const before = await xs(page);
  await move(page);
  await tile(page, 'split');
  await expect(id(page, 'model-split')).toBeVisible({ timeout: 60_000 });
  await calm(page);
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await expect(id(page, 'undo')).toBeEnabled();
  await page.keyboard.press('Control+z');
  await parts(page, 2);
  await calm(page);
  await expect(id(page, 'tile-split')).toHaveAttribute('aria-selected', 'true');
  // The cut is a step again, and the design in Edit is as before the move.
  await id(page, 'undo').click();
  await expect(id(page, 'model-part')).toHaveCount(0, { timeout: 60_000 });
  await id(page, 'redo').click();
  await parts(page, 2);
  await tile(page, 'edit');
  await rows(page, 2);
  await expect.poll(() => xs(page)).toEqual(before);
});

test('a height set in Prepare is a step before the cut: Undo puts the old one back, Redo brings the height and the cut', async ({ page }) => {
  const tall = async (mm: RegExp) => { await tile(page, 'prepare'); await expect(id(page, 'model-height')).toHaveValue(mm, { timeout: 60_000 }); };
  await calm(page);
  await id(page, 'undo').click();
  await expect(id(page, 'model-part')).toHaveCount(0, { timeout: 60_000 });
  await calm(page);
  await tall(/^40$/);
  await expect(id(page, 'undo')).toHaveAccessibleName(/^Put the size back/);
  await id(page, 'undo').click();
  await expect(id(page, 'model-height')).not.toHaveValue(/^40$/, { timeout: 60_000 });
  await calm(page);
  await expect(id(page, 'undo')).toBeDisabled();
  await id(page, 'redo').click();
  await tall(/^40$/);
  await calm(page);
  await id(page, 'redo').click();
  await calm(page);
  await tile(page, 'split');
  await parts(page, 2);
  // Its parts are really there, in the worker that waited.
  await tile(page, 'edit');
  await rows(page, 2);
});

test('a new step ends what could be done again, also on the other side', async ({ page }) => {
  await tile(page, 'edit');
  await rows(page, 2);
  await calm(page);
  await id(page, 'undo').click();
  await rows(page, 1);
  await calm(page);
  await expect(id(page, 'redo')).toBeEnabled();
  await page.evaluate((h) => { (eval(h) as Hook).docStore.transact('Move', (d) => { d.nodes[d.rootIds[0]!]!.transform.position[0]! += 10; }); }, hook);
  await expect(id(page, 'redo')).toBeDisabled();
});

test('the list of Edit: a color, hide and delete for each part, and Group for several', async ({ page }) => {
  await tile(page, 'edit');
  await rows(page, 2);
  await calm(page);
  const row = page.locator('.tree-row');
  await row.nth(0).locator('.tree-label').click();
  await expect(id(page, 'chosen-parts')).toHaveCount(0);
  await row.nth(1).locator('.tree-label').click({ modifiers: ['Shift'] });
  await expect(id(page, 'chosen-parts')).toContainText('2 chosen');
  await id(page, 'chosen-group').click();
  await rows(page, 1);
  await id(page, 'undo').click();
  await rows(page, 2);
  await row.nth(1).getByRole('button', { name: /^Delete/ }).click();
  await rows(page, 1);
  await id(page, 'undo').click();
  await rows(page, 2);
});

test('a part deleted in Edit is deleted in Split too, and one Undo brings it back in both', async ({ page }) => {
  await tile(page, 'edit');
  await rows(page, 2);
  await calm(page);
  await page.locator('.tree-row').nth(1).getByRole('button', { name: /^Delete/ }).click();
  await rows(page, 1);
  await tile(page, 'split');
  await expect(id(page, 'model-split')).toBeVisible({ timeout: 60_000 });
  await calm(page);
  await expect(id(page, 'shared-ask')).toHaveCount(0);
  await expect(id(page, 'model-part')).toHaveCount(0);
  await id(page, 'undo').click();
  await parts(page, 2);
  await calm(page);
  await tile(page, 'edit');
  await rows(page, 2);
});

test('a split that was kept beside a changed design: Undo in Split takes back the cut only, and Redo brings it back', async ({ page }) => {
  await tile(page, 'edit');
  await rows(page, 2);
  await calm(page);
  await page.evaluate((h) => { const w = eval(h) as { commands: { addPrimitive(s: unknown, kind: string, o: object): void }; docStore: unknown }; for (const x of [100, 140]) w.commands.addPrimitive(w.docStore, 'box', { offset: [x, 0, 0] }); }, hook);
  await rows(page, 4);
  await tile(page, 'split');
  await expect(id(page, 'shared-ask')).toBeVisible({ timeout: 60_000 });
  await id(page, 'shared-keep').click();
  await parts(page, 2);
  await calm(page);
  await id(page, 'undo').click();
  await parts(page, 0);
  await expect(id(page, 'tile-split')).toHaveAttribute('aria-selected', 'true');
  // Only the height set before the cut is left; the shapes added in Edit are not taken back from here.
  await calm(page);
  await expect(id(page, 'undo')).toHaveAccessibleName(/^Put the size back/);
  await id(page, 'undo').click();
  await calm(page);
  await expect(id(page, 'undo')).toBeDisabled();
  await id(page, 'redo').click();
  await calm(page);
  await id(page, 'redo').click();
  await parts(page, 2);
  await expect(id(page, 'redo')).toBeDisabled();
  await tile(page, 'edit');
  await rows(page, 4);
});

test('a bend with the same bounds warns before replacing cuts and Undo restores them', async ({ page }) => {
  await tile(page, 'edit');
  await rows(page, 2);
  await calm(page);
  await page.evaluate(() => {
    (window.__charmStudio as unknown as Hook).docStore.transact('Bend', (d) => {
      const part = d.nodes[d.rootIds[0]!]! as unknown as { positions: string };
      const bytes = Uint8Array.from(atob(part.positions), (c) => c.charCodeAt(0));
      const xyz = new Float32Array(bytes.buffer);
      for (let i = 0; i < xyz.length; i += 3) {
        if (Math.abs(xyz[i]!) < 5) xyz[i]! += 0.1;
      }
      part.positions = btoa(Array.from(bytes, (v) => String.fromCharCode(v)).join(''));
    });
  });
  await tile(page, 'split');
  await expect(id(page, 'shared-ask')).toContainText('Undo');
  await parts(page, 2);
  await id(page, 'shared-use').click();
  await parts(page, 0);
  await calm(page);
  await id(page, 'undo').click();
  await parts(page, 2);
  await calm(page);
  await expect(id(page, 'shared-ask')).toHaveCount(0);
});

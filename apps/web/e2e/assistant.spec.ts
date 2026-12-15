import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test('assistant previews exact geometry, applies, undoes and switches providers', async ({ page, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:4173', 'Local preview only');
  await page.route('**/__charm', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.summary).not.toContain('teddy');
    if (body.review) {
      expect(JSON.parse(body.summary).volumeMm3).toBeGreaterThan(0);
      await route.fulfill({ json: { reply: 'Read-only review completed', usage: { input: 40, output: 10 }, remaining: 3 } });
      return;
    }
    const value = body.provider === 'OpenAI' ? 2 : 2.5;
    await route.fulfill({ json: { args: { changes: [{ field: 'detailMm', value }] }, usage: { input: 40, output: 30 }, remaining: 4 } });
  });
  await page.route('**/__charm_status', route => route.fulfill({ json: { mcp: false, providers: ['OpenAI', 'Claude'] } }));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/teddy-bear.svg', import.meta.url)));
  await page.getByTestId('import-add').click();
  const info = page.getByTestId('stamp-info');
  await expect(info).toContainText('× 7 mm');
  await page.getByText('Charm design assistant').click();
  for (const provider of ['OpenAI', 'Claude']) {
    await page.getByLabel('Provider', { exact: true }).selectOption(provider);
    await page.getByLabel('Model', { exact: true }).fill('test-model');
    await page.getByLabel('Request', { exact: true }).fill('Set relief height to ' + (provider === 'OpenAI' ? 2 : 2.5));
    await page.getByText('Send to ' + provider).click();
    await expect(page.getByText(/Draft rebuilt/)).toBeVisible({ timeout: 60000 });
    await expect(info).toContainText(provider === 'OpenAI' ? '× 7 mm' : '× 6 mm');
    if (provider === 'OpenAI') {
      await page.getByLabel('Reviewer model').fill('second-model');
      await page.getByText('Review with Claude').click();
      await expect(page.getByText('Read-only review completed')).toBeVisible();
      await expect(info).toContainText('× 7 mm');
    }
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(info).toContainText(provider === 'OpenAI' ? '× 6 mm' : '× 6.5 mm');
  }
  await page.getByTestId('undo').click();
  await expect(info).toContainText('× 6 mm');
  await page.getByTestId('redo').click();
  await expect(info).toContainText('× 6.5 mm');
});

test('region selection drives manual and reviewed CAD changes in readable coordinates', async ({ page, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:4173', 'Local preview only');
  await page.route('**/__charm', async (route) => {
    const body = route.request().postDataJSON();
    expect(JSON.parse(body.summary)).toMatchObject({ kind: 'region', ordinal: 1, dimensions: { centerXMm: 0.25 } });
    await route.fulfill({ json: { args: { changes: [{ field: 'centerXMm', value: 0.5 }] }, usage: { input: 11, output: 9 }, remaining: 2 } });
  });
  await page.route('**/__charm_status', route => route.fulfill({ json: { mcp: false, providers: ['OpenAI', 'Claude'] } }));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles({ name: 'frame.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><path fill-rule="evenodd" d="M0 0H60V60H0Z M6 6H54V54H6Z M25 25H35V35H25Z"/></svg>') });
  await page.getByTestId('import-add').click();
  await expect(page.getByTestId('stamp-info')).toContainText('× 7 mm');
  await page.getByText(/Artwork regions/).click();
  await expect(page.getByLabel('Readable artwork').locator('path[fill-rule]')).toHaveCount(2);
  await page.getByLabel('Artwork region', { exact: true }).selectOption('0');
  const x = page.getByTestId('region-x');
  await x.click();
  await x.fill('0.25');
  await expect(x).toHaveValue('0.25');
  await x.press('Tab');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await expect(x).toHaveValue('0.25');
  await page.getByText('Charm design assistant').click();
  // On a slow machine the region's re-evaluation can rebuild the panel while the test types, and
  // keystrokes sent to the outgoing input are lost (CI printed model "" with the request intact).
  // Type again until the panel shows both.
  await expect(async () => {
    const model = page.getByLabel('Model', { exact: true }), request = page.getByLabel('Request', { exact: true });
    if (await model.inputValue() !== 'mock') await model.fill('mock');
    if (await request.inputValue() !== 'Move right another quarter millimetre') await request.fill('Move right another quarter millimetre');
    await expect(page.getByText('Send to OpenAI')).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await page.getByText('Send to OpenAI').click();
  await expect(page.getByText(/Draft rebuilt/)).toBeVisible({ timeout: 45000 });
  await expect(x).toHaveValue('0.25');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(x).toHaveValue('0.5');
  await page.getByTestId('undo').click();
  await expect(x).toHaveValue('0.25');
  await page.getByTestId('redo').click();
  await expect(x).toHaveValue('0.5');
});

test('assistant edits design pieces from a request: preview, apply as one step, undo', async ({ page, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:4173', 'Local preview only');
  let seen: { pieces: { ref: string; holes: number; selected?: boolean }[] } | undefined;
  await page.route('**/__charm', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.kind).toBe('design');
    seen = JSON.parse(body.summary);
    const blank = { pieces: [], dxMm: null, dyMm: null, centerXMm: null, centerYMm: null, widthMm: null, heightMm: null, rotateDeg: null, raisedMm: null, longestMm: null, shape: null, axis: null, x1Mm: null, y1Mm: null, x2Mm: null, y2Mm: null, side: null, savedShape: null };
    const chosen = seen!.pieces.filter((p) => p.selected).map((p) => p.ref);
    // A canned model answer: raise the selected piece, add a heart beside the design.
    await route.fulfill({ json: { usage: { input: 900, output: 120 }, remaining: 4, args: { operations: [
      { ...blank, op: 'set_height', pieces: chosen, raisedMm: 1.5 },
      { ...blank, op: 'add_shape', shape: 'heart', centerXMm: 0, centerYMm: 0, widthMm: 8 },
    ] } } });
  });
  await page.route('**/__charm_status', route => route.fulfill({ json: { mcp: false, providers: ['Claude'] } }));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('import-artwork').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/cow-face.svg', import.meta.url)));
  await page.getByTestId('import-add').click();
  await page.getByTestId('design-make-pieces').click();
  const list = page.getByTestId('design-pieces').locator('li');
  await expect(list.first()).toBeVisible({ timeout: 60000 });
  const count = await list.count();
  await page.getByTestId('design-piece-0').locator('input[type=checkbox]').check();
  await page.getByText('Charm design assistant').click();
  await expect(page.getByText(/pieces · .* mm · 1 selected/)).toBeVisible();
  await page.getByLabel('Model', { exact: true }).fill('test-model');
  await page.getByLabel('Request', { exact: true }).fill('Make the selected piece 1.5 mm high and add a small heart in the middle');
  await expect(page.getByText('Send to Claude')).toBeEnabled();
  await page.getByText('Send to Claude').click();
  await expect(page.getByText(/Draft rebuilt/)).toBeVisible({ timeout: 60000 });
  expect(seen!.pieces).toHaveLength(count);
  expect(seen!.pieces[0]!.selected).toBe(true);
  const ops = page.getByTestId('assistant-ops');
  await expect(ops).toContainText('Raise p1 to 1.5 mm');
  await expect(ops).toContainText('Add a heart 8 mm wide');
  await expect(list).toHaveCount(count); // nothing applied yet
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(list).toHaveCount(count + 1);
  await expect(page.getByTestId('design-height-0')).toHaveValue('1.5');
  await page.getByTestId('undo').click();
  await expect(list).toHaveCount(count);
  await expect(page.getByTestId('design-height-0')).not.toHaveValue('1.5');
  await page.getByTestId('redo').click();
  await expect(list).toHaveCount(count + 1);
  // Manual mirror on the same selection: in place, one undo step.
  const x = await page.getByTestId('design-sel-x').inputValue();
  await page.getByTestId('design-mirror-h').click();
  await expect(page.getByText('Applied. Use Undo')).toBeHidden();
  await expect(page.getByTestId('design-sel-x')).toHaveValue(x);
  await expect(list).toHaveCount(count + 1);
  // Solid to outline on the added heart: same outer size, now an outline.
  await page.getByTestId('design-piece-0').locator('input[type=checkbox]').uncheck();
  await page.getByTestId(`design-piece-${count}`).locator('input[type=checkbox]').check();
  const w = await page.getByTestId('design-sel-width').inputValue();
  await page.getByTestId('design-outline').click();
  await expect(page.getByTestId(`design-piece-${count}`)).toContainText('heart outline');
  await expect(page.getByTestId('design-sel-width')).toHaveValue(w);
  // Duplicate it (the copy overlaps, 5 mm over), choose both, merge into one piece.
  await page.getByTestId('design-duplicate').click();
  await expect(list).toHaveCount(count + 2);
  await page.getByTestId(`design-piece-${count}`).locator('input[type=checkbox]').check();
  await expect(page.getByTestId('design-sel-size')).toContainText('2 selected');
  await page.getByTestId('design-union').click();
  await expect(list).toHaveCount(count + 1);
  await page.getByTestId('undo').click();
  await expect(list).toHaveCount(count + 2);
});

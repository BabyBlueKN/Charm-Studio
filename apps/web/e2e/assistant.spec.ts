import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test('assistant previews exact geometry, applies, undoes and switches providers', async ({ page, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:4173', 'Local preview only');
  await page.route('**/__charm', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.summary).not.toContain('goat');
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
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)));
  await page.getByTestId('import-add').click();
  const info = page.getByTestId('stamp-info');
  await expect(info).toContainText('× 7 mm');
  await page.getByTestId('open-assistant').click();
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
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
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
  await page.getByTestId('open-assistant').click();
  // On CI the model field has come back empty with the request intact (cause not found; it never
  // happens locally). Type again until the panel shows both.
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
    const blank = { pieces: [], dxMm: null, dyMm: null, centerXMm: null, centerYMm: null, widthMm: null, heightMm: null, rotateDeg: null, raisedMm: null, longestMm: null, shape: null, axis: null, x1Mm: null, y1Mm: null, x2Mm: null, y2Mm: null, side: null, savedShape: null, text: null };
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
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/cow-face.svg', import.meta.url)));
  await page.getByTestId('import-add').click();
  await page.getByTestId('design-make-pieces').click();
  await page.getByTestId(/^tree-pieces-toggle-/).first().click();
  const list = page.locator('.piece-row');
  await expect(list.first()).toBeVisible({ timeout: 60000 });
  const count = await list.count();
  await page.getByTestId('tree-piece-0').locator('.tree-name').click();
  await page.getByTestId('open-assistant').click();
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
  await page.getByTestId(`tree-piece-${count}`).locator('.tree-name').click();
  // The heart was added 8 mm wide; wait for the selection to reach the fields before reading them.
  await expect(page.getByTestId('design-sel-width')).toHaveValue('8');
  const w = await page.getByTestId('design-sel-width').inputValue();
  await page.getByTestId('design-outline').click();
  await expect(page.getByTestId(`tree-piece-${count}`)).toContainText('heart outline');
  await expect(page.getByTestId('design-sel-width')).toHaveValue(w);
  // Duplicate it (the copy overlaps, 5 mm over), choose both, merge into one piece.
  await page.getByTestId('design-duplicate').click();
  await expect(list).toHaveCount(count + 2);
  await page.getByTestId(`tree-piece-${count}`).locator('.tree-name').click({ modifiers: ['Shift'] });
  await expect(page.getByTestId('design-sel-size')).toContainText('2 selected');
  await page.getByTestId('design-union').click();
  await expect(list).toHaveCount(count + 1);
  await page.getByTestId('undo').click();
  await expect(list).toHaveCount(count + 2);
});

test('assistant adds lettering made by the text worker at the asked letter height', async ({ page, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:4173', 'Local preview only');
  await page.route('**/__charm', async (route) => {
    const blank = { pieces: [], dxMm: null, dyMm: null, centerXMm: null, centerYMm: null, widthMm: null, heightMm: null, rotateDeg: null, raisedMm: null, longestMm: null, shape: null, axis: null, x1Mm: null, y1Mm: null, x2Mm: null, y2Mm: null, side: null, savedShape: null, text: null };
    await route.fulfill({ json: { usage: { input: 900, output: 60 }, remaining: 4, args: { operations: [
      { ...blank, op: 'add_text', text: 'MIA', centerXMm: 0, centerYMm: -34, heightMm: 6, raisedMm: 2 },
    ] } } });
  });
  await page.route('**/__charm_status', route => route.fulfill({ json: { mcp: false, providers: ['Claude'] } }));
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready');
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/cow-face.svg', import.meta.url)));
  await page.getByTestId('import-add').click();
  await page.getByTestId('design-make-pieces').click();
  await page.getByTestId(/^tree-pieces-toggle-/).first().click();
  const list = page.locator('.piece-row');
  await expect(list.first()).toBeVisible({ timeout: 60000 });
  const count = await list.count();
  await page.getByTestId('open-assistant').click();
  await expect(async () => {
    const model = page.getByLabel('Model', { exact: true }), request = page.getByLabel('Request', { exact: true });
    if (await model.inputValue() !== 'test-model') await model.fill('test-model');
    if (await request.inputValue() !== 'Add MIA under the face') await request.fill('Add MIA under the face');
    await expect(page.getByText('Send to Claude')).toBeEnabled({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await page.getByText('Send to Claude').click();
  await expect(page.getByTestId('assistant-ops')).toContainText('Add the text "MIA" (6 mm letters) at 0, -34, 2 mm high', { timeout: 60000 });
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(list).toHaveCount(count + 3);
  // Measured from the document: three letters, 6 mm capitals (the font's cap height), centred where asked.
  const letters = await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: { nodes: Record<string, { kind: string; artwork?: { design?: { entities: { name?: string; outer: { segments: { start: [number, number] }[] } }[] } } }> } } } };
    const n = Object.values(w.__charmStudio.docStore.project.nodes).find((x) => x.kind === 'stamp')!;
    return n.artwork!.design!.entities.filter((e) => e.name?.startsWith('"MIA"')).flatMap((e) => e.outer.segments.map((q) => q.start));
  });
  const ys = letters.map((q) => q[1]), xs = letters.map((q) => q[0]);
  // Capitals are 6 mm (the font's cap height, as in the text tool); the script font's swashes and the
  // 0.5 mm minimum-stroke thickening reach past them, so the lettering is somewhat taller.
  expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(6);
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(9);
  expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(0, 6);
  expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(-34, 6);
  await page.getByTestId('undo').click();
  await expect(list).toHaveCount(count);
});

test('the top bar opens the assistant and Escape keeps the stamp selected', async ({ page, baseURL }) => {
  test.skip(baseURL === 'http://127.0.0.1:4173', 'Checks the dev companion instructions');
  await page.goto('/');
  await page.getByTestId('new-menu').click();
  await page.getByTestId('open-studio').click();
  await page.getByTestId('studio-picture').click();
  await page.getByTestId('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/goat.svg', import.meta.url)));
  await page.getByTestId('import-add').click();
  await expect(page.locator('.props .assistant')).toHaveCount(0);
  await page.getByRole('button', { name: 'Charm design assistant' }).click();
  await expect(page.locator('.assistant')).toContainText('open it in the companion window');
  await expect(page.locator('.assistant')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.assistant')).toBeHidden();
  await expect(page.getByTestId('stamp-info')).toBeVisible();
});

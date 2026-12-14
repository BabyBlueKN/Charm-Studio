import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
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
  // Wait for the V6 seat boolean on every committed revision, including undo and redo.
  const info = page.getByTestId('stamp-info');
  const measured = expect.configure({ timeout: 30_000 });
  await measured(info).toContainText('× 7 mm');
  await page.getByText('Charm design assistant').click();
  for (const provider of ['OpenAI', 'Claude']) {
    await page.getByLabel('Provider', { exact: true }).selectOption(provider);
    await page.getByLabel('Model', { exact: true }).fill('test-model');
    await page.getByLabel('Request', { exact: true }).fill('Set relief height to ' + (provider === 'OpenAI' ? 2 : 2.5));
    await page.getByText('Send to ' + provider).click();
    await expect(page.getByText(/Draft rebuilt/)).toBeVisible({ timeout: 60000 });
    await measured(info).toContainText(provider === 'OpenAI' ? '× 7 mm' : '× 6 mm');
    if (provider === 'OpenAI') {
      await page.getByLabel('Reviewer model').fill('second-model');
      await page.getByText('Review with Claude').click();
      await expect(page.getByText('Read-only review completed')).toBeVisible();
      await measured(info).toContainText('× 7 mm');
    }
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await measured(info).toContainText(provider === 'OpenAI' ? '× 6 mm' : '× 6.5 mm');
  }
  await page.getByTestId('undo').click();
  await measured(info).toContainText('× 6 mm');
  await page.getByTestId('redo').click();
  await measured(info).toContainText('× 6.5 mm');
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
  await page.getByLabel('Model', { exact: true }).fill('mock');
  await page.getByLabel('Request', { exact: true }).fill('Move right another quarter millimetre');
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

for (const file of ['benchmark-teddy-jumpsuit.png', 'benchmark-baby-goat.webp']) for (const provider of ['OpenAI','Claude','MCP']) {
  test('review ' + file + ' sizing proposal via ' + provider, async ({ page, baseURL }) => {
    test.skip(baseURL !== 'http://127.0.0.1:4173', 'Paired preview only');
    test.setTimeout(150_000);
    const changes = [{ field: 'boreMm', value: 81 }];
    if (provider !== 'MCP') {
      await page.route('**/__charm_status', r => r.fulfill({ json: { providers: [provider], mcp: false } }));
      await page.route('**/__charm', async r => {
        const data = r.request().postDataJSON();
        expect(data.kind).toBe('artwork');
        expect(data.provider).toBe(provider);
        expect(data.summary).not.toMatch(/teddy|goat|base64/i);
        expect(JSON.parse(data.summary)).toMatchObject({ revision: 'R23.5', mode: 'deboss' });
        await r.fulfill({ json: { args: { changes } } });
      });
    }
    await page.goto('/');
    const ui = (id: string) => page.getByTestId(id);
    await expect(ui('kernel-status')).toContainText('Kernel ready', { timeout: 60000 });
    await ui('import-artwork').click();
    await ui('import-file').setInputFiles(fileURLToPath(new URL('../../../fixtures/artwork/' + file,import.meta.url)));
    await expect(ui('import-size-proof')).toBeVisible({ timeout: 45000 });
    await page.getByText('Propose size or outline with AI / MCP').click();
    if (provider === 'MCP') {
      await page.getByLabel('Import pairing code').fill(process.env.CHARM_TEST_PAIRING!);
      const pending = page.waitForRequest('**/__charm_mcp');
      await page.getByText('Share import with paired MCP').click();
      await pending;
      const child = spawn(process.execPath, [fileURLToPath(new URL('../../../tools/charm-mcp.mjs',import.meta.url))],
        { env: { ...process.env, CHARM_MCP_TOKEN: process.env.CHARM_TEST_CLIENT! }, windowsHide: true });
      try {
        const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
        const call = async (id: number, method: string, params: object) => {
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
          return JSON.parse((await lines.next()).value!).result;
        };
        await call(1,'initialize',{});
        const inspect = await call(2,'tools/call',{ name: 'inspect_selection' });
        const { ticket, selection } = JSON.parse(inspect.content[0].text);
        expect(selection).toMatchObject({ kind: 'artwork', revision: 'R23.5' });
        expect(JSON.stringify(selection)).not.toContain('teddy');
        const params = { name: 'set_dimensions', arguments: { ticket, changes } };
        expect((await call(3,'tools/call',params)).isError).toBe(false);
        expect((await call(4,'tools/call',params)).isError).toBe(true);
      } finally { child.stdin.end(); child.kill(); }
    } else {
      await page.getByLabel('Import model').fill('mock');
      await page.getByLabel('Import request').fill('81 mm cutter');
      await page.getByText('Request from ' + provider).click();
    }
    await expect(ui('import-basis')).toHaveValue('stamp');
    await page.getByText('Rebuild import preview').click();
    await expect(ui('import-basis')).toHaveValue('bore');
    await expect(ui('import-size-proof')).toContainText(/Inside bore 8(1|0\.99)/, { timeout: 30000 });
    await ui('import-add').click();
    // Wait for the exact matched set, including the V6 tool cut. Reject
    // missing geometry or a stale default-sized stamp even on slower builds.
    await expect(ui('stamp-info')).toContainText('× 7 mm', { timeout: 90_000 });
    await expect(page.getByText('Original bore target 81 mm (explicit)', { exact: true })).toBeVisible();
  });
}

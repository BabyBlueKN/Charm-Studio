/**
 * AI feature labelling of the relief draft, on the production preview: through the real local
 * stdio MCP adapter (as a Claude or Codex app on the person's own plan would use it) and through a
 * simulated provider reply. No live model is called; the tool calls below stand in for the model.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

type Entity = { id: string; excluded?: boolean; treatmentId: string; holes: unknown[]; source?: { label?: string; colour?: string } };
type Relief = { treatments: { id: string; mode: string; transfer?: { colour: string } }[]; entities: Entity[] };
type W = { __charmStudio: { docStore: { project: { relief?: Relief }; undo: () => boolean } } };
const relief = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.project.relief ?? null);

/** A red frame with one window and two blue discs, converted offline into a three-feature relief draft. */
async function convert(page: Page) {
  await page.goto('/?relief');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(320, 200), g = c.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 320, 200);
    g.fillStyle = '#c83232'; g.fillRect(20, 30, 160, 140);
    g.fillStyle = '#ffffff'; g.fillRect(70, 70, 60, 60); // a window, so the frame has one hole
    g.fillStyle = '#2846c8';
    for (const [x, y] of [[200, 70], [200, 130]]) { g.beginPath(); g.arc(x, y, 14, 0, 2 * Math.PI); g.fill(); }
    const input = document.querySelector<HTMLInputElement>('[data-testid="relief-file"]')!;
    const dt = new DataTransfer();
    dt.items.add(new File([await c.convertToBlob({ type: 'image/png' })], 'shapes.png', { type: 'image/png' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByLabel(/^Role of #/)).toHaveCount(2);
  await page.getByTestId('relief-convert').click();
  await expect.poll(async () => (await relief(page))?.entities.length).toBe(3);
  return (await relief(page))!;
}

const rows = (draft: Relief) => {
  const red = draft.entities.findIndex((e) => e.source?.colour?.startsWith('#c') || e.source?.colour?.startsWith('#d'));
  const blue = draft.entities.map((_, i) => i).filter((i) => i !== red);
  return {
    red, blue,
    features: [
      { feature: red + 1, label: 'frame', role: 'primary', confidence: 'high', reason: 'Main outline' },
      { feature: blue[0]! + 1, label: 'upper button', role: 'transfer', confidence: 'medium', reason: 'Solid colour patch' },
      { feature: blue[1]! + 1, label: 'lower button', role: 'exclude', confidence: 'low', reason: 'Unclear' },
    ],
  };
};

async function review(page: Page, before: Relief, plan: ReturnType<typeof rows>) {
  await expect(page.locator('.ai-label-rows li')).toHaveCount(3);
  // Low-confidence rows start unchecked; the person checks it after looking.
  const low = page.getByLabel(`Use row ${plan.blue[1]! + 1}`);
  await expect(low).not.toBeChecked();
  await expect(page.getByLabel(`Use row ${plan.red + 1}`)).toBeChecked();
  await low.check();
  // Turning the frame into a transfer cavity would fill its window: that row needs its own
  // confirmation before Apply is allowed, and the holes can be shown first.
  const frame = page.getByLabel(`Treatment for row ${plan.red + 1}`);
  await frame.selectOption('transfer');
  await expect(page.getByTestId(`fill-loss-${plan.red + 1}`)).toContainText('fills 1 hole (');
  const applyButton = page.getByRole('button', { name: 'Apply 3 checked rows' });
  await expect(applyButton).toBeDisabled();
  await page.getByTestId(`fill-loss-${plan.red + 1}`).getByRole('button', { name: 'Show the holes' }).click();
  await page.getByLabel(`Fill the holes of row ${plan.red + 1}`).check();
  await expect(applyButton).toBeEnabled();
  const fillA11y = await new AxeBuilder({ page }).include('.ai-labels').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(fillA11y.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  await frame.selectOption('primary');
  await expect(page.getByTestId(`fill-loss-${plan.red + 1}`)).toHaveCount(0);
  // The review table meets WCAG 2.1 A/AA (axe rules).
  const a11y = await new AxeBuilder({ page }).include('.ai-labels').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  if (process.env.LABEL_SHOT) await page.locator('.ai-labels').screenshot({ path: process.env.LABEL_SHOT });
  await page.getByRole('button', { name: 'Apply 3 checked rows' }).click();
  await expect(page.getByText('Applied 3 rows as one edit')).toBeVisible();
  const after = (await relief(page))!;
  const e = (i: number) => after.entities[i]!;
  expect(e(plan.red).source?.label).toBe('frame');
  expect(after.treatments.find((t) => t.id === e(plan.blue[0]!).treatmentId)).toMatchObject({ mode: 'hollow', transfer: { colour: e(plan.blue[0]!).source!.colour } });
  expect(e(plan.blue[1]!)).toMatchObject({ excluded: true, source: { label: 'lower button' } });
  // One history entry: a single undo restores the draft exactly.
  await page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undo());
  expect(await relief(page)).toEqual(before);
}

test('labels relief features through the paired local MCP client, reviewed and undoable', async ({ page, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:4173', 'Paired preview only');
  test.setTimeout(150_000);
  const before = await convert(page);
  const plan = rows(before);
  await page.getByText('AI labels · experimental').click();
  await page.getByLabel('Local pairing code').fill(process.env.CHARM_TEST_PAIRING!);
  await page.getByLabel('Include a numbered map picture of the traced features').check();
  const shared = page.waitForRequest('**/__charm_mcp_label');
  await page.getByRole('button', { name: 'Share draft with local MCP · 3 min' }).click();
  const body = (await shared).postDataJSON();
  expect(body).toMatchObject({ count: 3 });
  expect(body.picture).toMatch(/^data:image\/png;base64,/);
  expect(body.summary).not.toMatch(/shapes\.png/);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../../../tools/charm-mcp.mjs', import.meta.url))],
    { env: { ...process.env, CHARM_MCP_TOKEN: process.env.CHARM_TEST_CLIENT! }, windowsHide: true });
  try {
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    const call = async (id: number, method: string, params: object) => {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      return JSON.parse((await lines.next()).value!).result;
    };
    await call(1, 'initialize', {});
    const listed = (await call(2, 'tools/list', {})).tools.map((t: { name: string }) => t.name);
    expect(listed).toEqual(expect.arrayContaining(['inspect_selection', 'set_dimensions', 'inspect_relief', 'label_features']));
    const inspect = await call(3, 'tools/call', { name: 'inspect_relief' });
    const { ticket, draft } = JSON.parse(inspect.content[0].text);
    expect(draft.features).toHaveLength(3);
    expect(inspect.content[1]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    const bad = await call(4, 'tools/call', { name: 'label_features', arguments: { ticket, features: [{ ...plan.features[0], feature: 9 }], notes: '' } });
    expect(bad.isError).toBe(true);
    const params = { name: 'label_features', arguments: { ticket, features: plan.features, notes: 'Check the lower button.' } };
    expect((await call(5, 'tools/call', params)).isError).toBe(false);
    expect((await call(6, 'tools/call', params)).isError).toBe(true);
  } finally { child.stdin.end(); child.kill(); }
  await expect(page.getByText('Model notes: Check the lower button.')).toBeVisible();
  await review(page, before, plan);
});

test('labels relief features from a simulated provider reply', async ({ page, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:4173', 'Paired preview only');
  test.setTimeout(150_000);
  await page.route('**/__charm_status', (r) => r.fulfill({ json: { mcp: false, providers: ['OpenAI', 'Claude'] } }));
  const state: { plan?: ReturnType<typeof rows> } = {};
  await page.route('**/__charm_label', async (r) => {
    const body = r.request().postDataJSON();
    expect(body).toMatchObject({ provider: 'Claude', model: 'mock-model', count: 3 });
    expect(body.picture).toBeUndefined();
    await r.fulfill({ json: { proposal: { rows: state.plan!.features, notes: '' }, usage: { input: 1200, output: 400 }, remaining: 9 } });
  });
  const before = await convert(page);
  const plan = state.plan = rows(before);
  await page.getByText('AI labels · experimental').click();
  await expect(page.getByText('Share draft with local MCP')).toHaveCount(0);
  await page.getByLabel('Local pairing code').fill('not-used-by-the-mock');
  await page.getByLabel('Label provider').selectOption('Claude');
  await page.getByLabel('Label model').fill('mock-model');
  await page.getByRole('button', { name: 'Ask Claude for labels' }).click();
  await expect(page.getByText('1200 input · 400 output tokens · 9 requests left')).toBeVisible();
  await review(page, before, plan);
});

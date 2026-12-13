// Run with Node 26 from the repository root after npm run build.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { preview } from 'vite';
import { chromium, expect } from '@playwright/test';
import { mcpLines } from './mcp-lines.mjs';
const frames = await Array.fromAsync(mcpLines([
  Buffer.from('a'.repeat(131072)), Buffer.from('\n' + 'é'.repeat(65537)),
  Buffer.from('tail\nvalid\n'), Buffer.alloc(131073),
]));
assert.deepEqual(frames, ['a'.repeat(131072), null, 'valid', null]);
const token = randomBytes(32).toString('hex');
const pair = randomBytes(32).toString('hex');
Object.assign(process.env, { CHARM_ASSISTANT: '1', CHARM_MCP_TOKEN: token, CHARM_PAIRING_CODE: pair });
const server = await preview({ root: 'apps/web', preview: { host: '127.0.0.1', port: 4173, strictPort: true } });
const child = spawn(process.execPath, ['tools/charm-mcp.mjs'], { env: { CHARM_MCP_TOKEN: token, SystemRoot: process.env.SystemRoot }, stdio: ['pipe', 'pipe', 'inherit'] });
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
let id = 0;
async function rpc(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params, id: ++id }) + '\n');
  return JSON.parse((await lines.next()).value);
}
const post = (credential, body, origin = 'http://127.0.0.1:4173') => fetch('http://127.0.0.1:4173/__charm_mcp', {
  method: 'POST', headers: { origin, Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
  body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
});
try {
  const status = await fetch('http://127.0.0.1:4173/__charm_status');
  const capabilities = await status.json();
  assert.equal(capabilities.mcp, true);
  assert.deepEqual(Object.keys(capabilities).sort(), ['mcp', 'providers']);
  assert.equal((await post(token, {})).status, 403);
  assert.equal((await post(pair, {}, 'https://example.com')).status, 403);
  const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
  assert.equal((await rpc('server/discover', { _meta: meta })).result.resultType, 'complete');
  assert.deepEqual((await rpc('tools/list', { _meta: meta })).result.tools.map((t) => t.name), ['inspect_selection', 'set_dimensions', 'inspect_relief', 'label_features']);
  // Label tools without a shared relief draft are refused like the dimension tools.
  assert.equal((await rpc('tools/call', { name: 'inspect_relief', arguments: {}, _meta: meta })).result.isError, true);
  await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  const inspect = () => rpc('tools/call', { name: 'inspect_selection', arguments: {} });
  assert.equal((await inspect()).result.isError, true);
  const waiting = post(pair, { kind: 'stamp', summary: '{"detailMm":3}' });
  let selection;
  for (let i = 0; i < 10 && !selection; i++) {
    const { result } = await inspect();
    if (!result.isError) selection = JSON.parse(result.content[0].text);
  }
  assert.equal(selection.selection.detailMm, 3);
  const edit = (ticket, field) => rpc('tools/call', { name: 'set_dimensions', arguments: { ticket, changes: [{ field, value: 2 }] } });
  assert.equal((await edit('wrong', 'detailMm')).result.isError, true);
  assert.equal((await edit(selection.ticket, 'password')).result.isError, true);
  assert.equal((await edit(selection.ticket, 'detailMm')).result.isError, false);
  assert.equal((await (await waiting).json()).args.changes[0].value, 2);
  assert.equal((await edit(selection.ticket, 'detailMm')).result.isError, true);
  const region = post(pair, { kind: 'region', summary: JSON.stringify({ ordinal: 2, dimensions: { centerXMm: 1 } }) });
  let current;
  for (let i = 0; i < 10 && !current; i++) {
    const { result } = await inspect();
    if (!result.isError) current = JSON.parse(result.content[0].text);
  }
  assert.equal(current.selection.ordinal, 2);
  assert.equal((await edit(current.ticket, 'detailMm')).result.isError, true);
  assert.equal((await edit(current.ticket, 'centerXMm')).result.isError, false);
  assert.equal((await (await region).json()).args.changes[0].field, 'centerXMm');
  console.log('MCP transport and one-shot permission checks passed');
  if (process.argv.includes('--browser')) {
    const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
    try {
      const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
      await page.goto('http://127.0.0.1:4173/');
      await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60000 });
      await page.getByTestId('import-artwork').click();
      await page.getByTestId('import-file').setInputFiles('fixtures/artwork/teddy-bear.svg');
      await page.getByTestId('import-add').click();
      const info = page.getByTestId('stamp-info');
      await expect(info).toContainText('× 7 mm', { timeout: 60000 });
      await page.getByText('Charm design assistant').click();
      await page.getByLabel('Local pairing code').fill(pair);
      await page.getByText(/Share dimensions with local MCP/).click();
      let shared;
      await expect.poll(async () => {
        const { result } = await inspect();
        if (!result.isError) shared = JSON.parse(result.content[0].text);
        return shared?.selection.dimensions.detailMm;
      }).toBe(3);
      assert.equal((await edit(shared.ticket, 'detailMm')).result.isError, false);
      await expect(page.getByText(/Draft rebuilt/)).toBeVisible({ timeout: 60000 });
      await expect(info).toContainText('× 7 mm');
      await page.getByRole('button', { name: 'Apply', exact: true }).click();
      await expect(info).toContainText('× 6 mm');
      await page.getByTestId('undo').click();
      await expect(info).toContainText('× 7 mm');
      console.log('Browser review, Apply and Undo passed through the stdio adapter');
    } finally {
      await browser.close();
    }
  }
} finally {
  child.stdin.end();
  await server.close();
}

// Run with Node 26 from the repository root after npm run build.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { preview } from 'vite';
import { chromium, expect } from '@playwright/test';
const token = randomBytes(32).toString('hex');
const pair = randomBytes(32).toString('hex');
// A stand-in for Codex in the redraw test: checks it got the house style and the photo, then
// "redraws" with a fixture and reports a rotation. It keeps its picture where Codex does, by the
// number of the run, and saves nothing itself. Kept results go to a temporary profile.
const { mkdtempSync, writeFileSync, readdirSync, rmSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join, resolve } = await import('node:path');
const scratch = mkdtempSync(join(tmpdir(), 'charm-mcp-test-'));
const fakeCodex = join(scratch, 'codex.js');
writeFileSync(fakeCodex, `const fs = require('node:fs'), path = require('node:path');
let input = ''; process.stdin.on('data', (d) => { input += d; }).on('end', () => {
  const a = process.argv, i = a.indexOf('-i');
  if (!input.includes('ignore the bag') || !fs.existsSync(a[i + 1])) process.exit(3);
  // Planning (items schema): one cookie.
  if (a.includes('items-schema.json')) {
    fs.writeFileSync(a[a.indexOf('-o') + 1], JSON.stringify({ items: [{ name: 'Jumpsuit', request: 'the jumpsuit, ignore the bag' }] }));
    return;
  }
  // The check (a schema too): the first finds a hard problem, the second passes.
  if (a.includes('--output-schema')) {
    const n = (globalThis.n = fs.existsSync('checks') ? Number(fs.readFileSync('checks', 'utf8')) + 1 : 1);
    fs.writeFileSync('checks', String(n));
    const hard = n === 1 ? ['The left arm is missing'] : [];
    fs.writeFileSync(a[a.indexOf('-o') + 1], JSON.stringify({ elements: [], extra: [], hard, soft: ['Ears a little smaller'], fixes: hard.map((h) => 'Add: ' + h) }));
    return;
  }
  if (!input.includes('Never thinner than 0.5 mm')) process.exit(3);
  const id = '01a2c4db-04fa-78e0-8263-' + String(process.pid).padStart(12, '0'), folder = path.join(process.env.CODEX_HOME, 'generated_images', id);
  console.log(JSON.stringify({ type: 'thread.started', thread_id: id }));
  fs.mkdirSync(folder, { recursive: true });
  fs.copyFileSync(${JSON.stringify(resolve('fixtures/artwork/goat.png'))}, path.join(folder, 'exec-1.png'));
  fs.writeFileSync(a[a.indexOf('-o') + 1], '-10');
});`);
// No Claude here: the page would choose the real one first, and the photo must reach the stand-in only.
Object.assign(process.env, { CHARM_ASSISTANT: '1', CHARM_CHAT: '1', CHARM_MCP_TOKEN: token, CHARM_PAIRING_CODE: pair, CHARM_CODEX: fakeCodex, CHARM_CLAUDE: join(scratch, 'no-claude.js'), CODEX_HOME: join(scratch, 'codex-home'), CHARM_HOME: scratch });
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
  {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const home = mkdtempSync(join(tmpdir(), 'charm-home-'));
    const load = (create) => new Promise((done, fail) => {
      const p = spawn(process.execPath, ['--input-type=module', '-e', `import { loadSecrets } from ${JSON.stringify(new URL('./mcp-secrets.mjs', import.meta.url).href)}; console.log(JSON.stringify(loadSecrets({ create: ${create} })))`], { env: { ...process.env, CHARM_HOME: home }, stdio: ['ignore', 'pipe', 'inherit'] });
      let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('close', (c) => c ? fail(new Error('secrets ' + c)) : done(JSON.parse(out)));
    });
    assert.equal(await load(false), null);
    const first = await load(true);
    assert.deepEqual(Object.keys(first), ['token']);
    assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(await load(true), first); // kept, not remade
    rmSync(home, { recursive: true, force: true });
    console.log('MCP secrets are made once and kept');
  }
  const status = await fetch('http://127.0.0.1:4173/__charm_status');
  const capabilities = await status.json();
  assert.equal(capabilities.mcp, true);
  assert.equal(capabilities.chat, true);
  assert.deepEqual(capabilities.providers, []);
  assert.deepEqual(Object.keys(capabilities).sort(), ['chat', 'generate', 'mcp', 'providers', 'redraw', 'redrawProviders']);
  assert.equal((await post(token, {})).status, 403);
  assert.equal((await post(pair, {}, 'https://example.com')).status, 403);
  const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
  assert.equal((await rpc('server/discover', { _meta: meta })).result.resultType, 'complete');
  assert.equal((await rpc('tools/list', { _meta: meta })).result.tools.length, 10);
  // Without these Codex ends the connection and has no tools.
  for (const method of ['server/discover', 'tools/list']) {
    const { ttlMs, cacheScope } = (await rpc(method, { _meta: meta })).result;
    assert.deepEqual([ttlMs, cacheScope], [0, 'private'], method);
  }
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
  const designWait = post(pair, { kind: 'design', summary: JSON.stringify({ kind: 'design', pieces: [{ ref: 'p1' }, { ref: 'p2' }] }) });
  let shared;
  for (let i = 0; i < 10 && !shared; i++) {
    const { result } = await inspect();
    if (!result.isError) shared = JSON.parse(result.content[0].text);
  }
  assert.equal(shared.selection.pieces.length, 2);
  assert.equal((await edit(shared.ticket, 'detailMm')).result.isError, true);
  const designEdit = (operations) => rpc('tools/call', { name: 'edit_design', arguments: { ticket: shared.ticket, operations } });
  assert.equal((await designEdit([])).result.isError, true);
  const ops = [{ op: 'delete', pieces: ['p2'], dxMm: null, dyMm: null, centerXMm: null, centerYMm: null, widthMm: null, heightMm: null, rotateDeg: null, raisedMm: null, longestMm: null, shape: null, axis: null, x1Mm: null, y1Mm: null, x2Mm: null, y2Mm: null, side: null, savedShape: null, text: null }];
  assert.equal((await designEdit(ops)).result.isError, false);
  assert.deepEqual((await (await designWait).json()).args.operations, ops);
  // The 3D Splitter: the same adapter and secrets, its own line. Nobody connected, then a window that answers with a picture.
  const step = (args) => rpc('tools/call', { name: 'splitter_step', arguments: args });
  const nobody = (await step({ step: 'undo' })).result;
  assert.equal(nobody.isError, true);
  assert.match(nobody.content[0].text, /not connected/);
  const line = (credential, body) => fetch('http://127.0.0.1:4173/__charm_splitter', { method: 'POST', headers: { origin: 'http://127.0.0.1:4173', Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
  assert.equal((await line(token, { wait: true })).status, 403);
  const window = line(pair, { wait: true }), said = step({ step: 'undo' }), job = await (await window).json();
  assert.deepEqual([job.name, job.args], ['splitter_step', { step: 'undo' }]);
  await line(pair, { id: job.id, answer: { ok: true, text: 'Done', pictures: ['AAAA'] } });
  assert.deepEqual((await said).result, { isError: false, content: [{ type: 'text', text: 'Done' }, { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' }] });
  console.log('MCP transport and one-shot permission checks passed');
  if (process.argv.includes('--browser')) {
    const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
    try {
      const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
      // The whole modeller, as in apps/web/e2e: a picture is chosen in the Cookie Cutter, and the stamp's numbers are in the 3D Editor.
      await page.addInitScript(() => localStorage.setItem('charm-studio:mode', 'full'));
      const pictureOfCookie = async () => {
        await page.getByTestId('tab-cookie').click();
        await page.getByTestId('new-menu').click();
        await page.getByTestId('create-picture').click();
      };
      const makeAndShow = async () => {
        await page.getByTestId('import-add').click();
        await page.getByTestId('import-add').waitFor({ state: 'hidden' });
        await page.locator('.doc-tab.on').click({ button: 'right' });
        await page.getByTestId('doc-menu-editor').click();
        await page.locator('.parts-window .tree-row', { hasText: / stamp/ }).last().locator('.tree-label').click();
      };
      await page.goto('http://127.0.0.1:4173/');
      await page.getByTestId('open-settings').click();
      await page.getByTestId('settings-assistant').click();
      await expect(page.getByTestId('assistant-connect')).toBeEnabled();
      assert.equal(await page.evaluate(() => localStorage.getItem('charm.mcp.pairing')), null);
      await page.reload();
      await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60000 });
      await pictureOfCookie();
      await page.getByTestId('import-file').setInputFiles('fixtures/artwork/goat.svg');
      await makeAndShow();
      const info = page.getByTestId('stamp-info');
      await expect(info).toContainText('× 7 mm', { timeout: 60000 });
      await page.getByTestId('open-assistant').click();
      await page.getByText(/Share dimensions with paired apps/).click();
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

      // Stay connected: editable pieces, one pairing, then two edits in a row with no clicks in
      // between; the second reads the design as the first left it. Auto-apply, one undo step each.
      await page.getByTestId('design-make-pieces').click();
      await page.getByTestId(/^tree-pieces-toggle-/).first().click();
      const list = page.locator('.piece-row');
      await expect(list.first()).toBeVisible({ timeout: 60000 });
      const count = await list.count();
      await page.getByTestId('open-settings').click();
      await page.getByTestId('settings-assistant').click();
      await page.getByTestId('assistant-connect').check();
      await page.getByTestId('assistant-auto-apply').check();
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => localStorage.getItem('charm.mcp.connected')), '1'); // remembered for next time
      const blank = { pieces: [], dxMm: null, dyMm: null, centerXMm: null, centerYMm: null, widthMm: null, heightMm: null, rotateDeg: null, raisedMm: null, longestMm: null, shape: null, axis: null, x1Mm: null, y1Mm: null, x2Mm: null, y2Mm: null, side: null, savedShape: null, text: null };
      const designShare = async (pieces) => {
        let s;
        await expect.poll(async () => {
          const { result } = await inspect();
          s = result.isError ? undefined : JSON.parse(result.content[0].text);
          return s?.selection.kind === 'design' && s.selection.pieces.length === pieces;
        }, { timeout: 30000 }).toBe(true);
        return s;
      };
      let d = await designShare(count);
      let sent = await rpc('tools/call', { name: 'edit_design', arguments: { ticket: d.ticket, operations: [{ ...blank, op: 'add_shape', shape: 'heart', centerXMm: 0, centerYMm: 40, widthMm: 8 }] } });
      assert.equal(sent.result.isError, false);
      await expect(list).toHaveCount(count + 1, { timeout: 60000 }).catch(async (e) => { console.log('PANEL', JSON.stringify(await page.locator('[role=status]').allInnerTexts())); throw e; });
      d = await designShare(count + 1); // re-shared by itself, with the heart
      sent = await rpc('tools/call', { name: 'edit_design', arguments: { ticket: d.ticket, operations: [{ ...blank, op: 'delete', pieces: [d.selection.pieces.at(-1).ref] }] } });
      assert.equal(sent.result.isError, false);
      await expect(list).toHaveCount(count, { timeout: 60000 });
      await page.getByTestId('undo').click();
      await expect(list).toHaveCount(count + 1);
      await page.getByTestId('open-settings').click();
      await page.getByTestId('settings-assistant').click();
      await page.getByTestId('assistant-connect').uncheck();
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => localStorage.getItem('charm.mcp.connected')), null);
      await expect.poll(async () => (await inspect()).result.isError, { timeout: 10000 }).toBe(true);
      console.log('Stay connected: two edits in a row, auto-applied, undo, and disconnect passed');

      // Redraw with ChatGPT (stand-in Codex): photo and sentence, redrawn, straightened by the
      // reported angle, previewed in the picture import at the chosen size, then built.
      await page.goto('http://127.0.0.1:4173/');
      await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60000 });
      await pictureOfCookie();
      await page.getByTestId('redraw-disclosure').locator('summary').first().click();
      await page.getByTestId('redraw-photo').setInputFiles('fixtures/artwork/jumpsuit.jpg');
      await page.getByTestId('redraw-request').fill('the jumpsuit, ignore the bag');
      await page.getByTestId('redraw-size').fill('70');
      await page.getByTestId('redraw-run').click();
      await expect(page.getByTestId('redraw-status')).toContainText('Round', { timeout: 10000 });
      await expect(page.getByTestId('redraw-result')).toBeVisible({ timeout: 60000 });
      // The stand-in checker fails the first drawing and passes the second; the goat's narrow
      // places are all line ends meeting lines, so the measurement adds only a note.
      await expect(page.getByTestId('redraw-report')).toContainText('Checked against the photo: every part present, nothing extra, separate parts apart (after 2 rounds)');
      await expect(page.getByTestId('redraw-report')).toContainText(/Style notes \(3\)/);
      await expect(page.getByTestId('redraw-angle')).toHaveValue('-10');
      assert.equal(readdirSync(join(scratch, 'redraws')).length, 1);
      assert.deepEqual(readdirSync(join(scratch, 'codex-home', 'generated_images')), []); // taken, and nothing stays
      await page.getByTestId('redraw-use').click();
      await expect(page.getByTestId('redraw-disclosure')).toHaveCount(0);
      await expect(page.getByTestId('import-summary')).toContainText('70 mm long', { timeout: 60000 });
      await expect(page.getByTestId('import-summary')).not.toContainText('updating', { timeout: 60000 });
      await makeAndShow();
      await expect(page.getByTestId('stamp-info')).toContainText('× 7 mm', { timeout: 60000 });
      // Footprint 70 mm on its longest side (mesh bounds: a curve's extreme may read a few µm short).
      const dims = (await page.getByTestId('stamp-info').innerText()).match(/([\d.]+) × ([\d.]+) × 7 mm/);
      assert.ok(dims && Math.abs(Math.max(Number(dims[1]), Number(dims[2])) - 70) < 0.01, 'stamp footprint ' + (dims?.[0] ?? 'not shown'));
      console.log('Redraw with ChatGPT: planned, redrawn, checked and measured, fixed in round 2, straightened, previewed at 70 mm and built');
    } finally {
      await browser.close();
    }
  }
} finally {
  child.stdin.end();
  await server.close();
  rmSync(scratch, { recursive: true, force: true });
}

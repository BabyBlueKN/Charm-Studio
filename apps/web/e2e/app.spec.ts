import { expect, test, type Page } from '@playwright/test';
import { openCard } from './open';
import { readFile } from 'node:fs/promises';
import { ribbonTool } from './ribbon';
const openAdd = async (p: import('@playwright/test').Page) => { if (!(await p.getByTestId('add-panel').isVisible())) await p.getByTestId('add-panel-open').click(); };

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  // Force the download fallback for saving (the native file picker cannot be driven here).
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  });
  await page.goto('/');
  await clearProject(page);
});

test.afterEach(() => {
  expect(errors, 'console errors').toEqual([]);
});

async function kernelReady(page: Page) {
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
}

/** Start each test from an empty project with no stored autosave. */
async function clearProject(page: Page) {
  await kernelReady(page);
  // Each test runs in a fresh browser context, so storage starts empty; this is a safeguard.
  await page.getByTestId('viewport').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect.poll(() => rootCount(page)).toBe(0);
}

function rootCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[] } } } }).__charmStudio.docStore.project.rootIds.length);
}

async function setField(page: Page, testId: string, value: string) {
  const f = page.getByTestId(testId);
  await f.click();
  await f.fill(value);
  await f.press('Enter');
}

async function idle(page: Page) {
  await page.evaluate(() => (window as unknown as { __charmStudio: { kernel: { whenIdle: () => Promise<void> } } }).__charmStudio.kernel.whenIdle());
}

/** Signed volume of a binary STL (mm³) and its triangle count. */
function stlVolume(buf: Buffer): { volume: number; triangles: number } {
  const n = buf.readUInt32LE(80);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50 + 12;
    const p = (k: number) => buf.readFloatLE(o + k * 4);
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [p(0), p(1), p(2), p(3), p(4), p(5), p(6), p(7), p(8)];
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return { volume: v, triangles: n };
}

test('loads with a ready kernel and no console errors', async ({ page }) => {
  await expect(page.getByRole('toolbar', { name: 'Main toolbar' })).toBeVisible();
  await expect(page.getByTestId('viewport')).toBeVisible();
});

test('adds primitives and edits dimensions numerically with expressions', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await expect.poll(() => rootCount(page)).toBe(1);
  await setField(page, 'param-width', '30+2.5');
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('32.5 × 20 × 20 mm');
  // Invalid input is rejected inline and not committed.
  await setField(page, 'param-depth', '-4');
  await expect(page.getByText(/Minimum is/)).toBeVisible();
  await page.getByTestId('param-depth').press('Escape');
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('32.5 × 20 × 20 mm');
  for (const k of ['cylinder', 'sphere', 'torus'] as const) { await openAdd(page); await page.getByTestId(`add-${k}`).press('Enter'); }
  await expect.poll(() => rootCount(page)).toBe(4);
});

function selectionCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __charmStudio: { useApp: { getState: () => { selection: string[] } } } }).__charmStudio.useApp.getState().selection.length);
}

test('viewport click, shift-click, Escape and box selection', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  // Adding is asynchronous (it waits for exact bounds to find free space): wait for both boxes
  // to exist before waiting for the kernel, or the view may be fitted to the first box only.
  await expect.poll(() => rootCount(page)).toBe(2);
  await idle(page);
  await page.evaluate(() => (window as unknown as { __charmStudio: { actions: { viewFrom: (d: number[]) => void } } }).__charmStudio.actions.viewFrom([0, 0, 1]));
  await page.keyboard.press('Escape');
  await expect.poll(() => selectionCount(page)).toBe(0);

  // Project each box centre to screen space to click it.
  const pts = await page.evaluate(() => {
    const w = (window as unknown as { __charmStudio: { docStore: { project: { rootIds: string[]; nodes: Record<string, { transform: { position: number[] } }> } }; viewport: { camera: { matrixWorldInverse: unknown }; } } }).__charmStudio;
    const vp = w.viewport as unknown as { camera: { updateMatrixWorld: () => void; projectionMatrix: { elements: number[] }; matrixWorldInverse: { elements: number[] } } };
    vp.camera.updateMatrixWorld();
    const canvas = document.querySelector('[data-testid="viewport"] canvas')!.getBoundingClientRect();
    const mul = (m: number[], v: number[]) => [0, 1, 2, 3].map((r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]! + m[12 + r]! * v[3]!);
    return w.docStore.project.rootIds.map((id) => {
      const p = w.docStore.project.nodes[id]!.transform.position;
      const c = mul(vp.camera.projectionMatrix.elements, mul(vp.camera.matrixWorldInverse.elements, [p[0]!, p[1]!, p[2]! + 10, 1]));
      return { x: canvas.left + ((c[0]! / c[3]! + 1) / 2) * canvas.width, y: canvas.top + ((1 - c[1]! / c[3]!) / 2) * canvas.height };
    });
  });
  await page.mouse.click(pts[0]!.x, pts[0]!.y);
  await expect.poll(() => selectionCount(page)).toBe(1);
  await page.keyboard.down('Shift');
  await page.mouse.click(pts[1]!.x, pts[1]!.y);
  await page.keyboard.up('Shift');
  await expect.poll(() => selectionCount(page)).toBe(2);
  await page.keyboard.press('Escape');
  await expect.poll(() => selectionCount(page)).toBe(0);

  // Box-select: a rectangle around only the first box selects just it; the whole canvas selects both.
  const r = (await page.locator('[data-testid="viewport"] canvas').boundingBox())!;
  const drag = async (x0: number, y0: number, x1: number, y1: number) => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 5 });
    await page.mouse.move(x1, y1, { steps: 5 });
    await page.mouse.up();
  };
  const mid = (pts[0]!.x + pts[1]!.x) / 2;
  // Start right of the floating tool rail (it covers the viewport's left edge since 1.1).
  const x0 = Math.min(r.x + 72, Math.min(pts[0]!.x, pts[1]!.x) - 20);
  await drag(x0, r.y + 15, mid, r.y + r.height - 15);
  await expect.poll(() => selectionCount(page)).toBe(1);
  await page.keyboard.press('Escape');
  await drag(x0, r.y + 15, r.x + r.width - 15, r.y + r.height - 15);
  await expect.poll(() => selectionCount(page)).toBe(2);
});

test('undo and redo restore exact state', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await setField(page, 'param-height', '12');
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('20 × 20 × 12 mm');
  await page.getByTestId('undo').click();
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('20 × 20 × 20 mm');
  await page.getByTestId('redo').click();
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('20 × 20 × 12 mm');
});

test('a hole in a group is subtracted and the STL volume matches the analytic value', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await openAdd(page);
  await page.getByTestId('add-cylinder').press('Enter');
  await setField(page, 'param-width', '10');
  await setField(page, 'param-depth', '10');
  await setField(page, 'param-height', '30');
  await openCard(page, 'Position');
  await setField(page, 'pos-x', '0');
  await setField(page, 'pos-y', '0');
  await ribbonTool(page, 'combine', 'rb-hole');
  await page.keyboard.press('Control+a');
  await ribbonTool(page, 'combine', 'rb-group');
  await expect.poll(() => rootCount(page)).toBe(1);
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('20 × 20 × 20 mm');

  await page.getByTestId('export-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-stl').click()]);
  const { volume, triangles } = stlVolume(await readFile((await download.path())!));
  const expected = 20 ** 3 - Math.PI * 5 ** 2 * 20;
  expect(triangles).toBeGreaterThan(0);
  // Tessellation sits within 0.005 mm of the true surface; allow 0.05 %.
  expect(Math.abs(volume - expected)).toBeLessThan(expected * 5e-4);
});

test('STEP export produces an AP214 file in millimetres', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await idle(page);
  await page.getByTestId('export-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-step').click()]);
  const text = await readFile((await download.path())!, 'utf8');
  expect(text.startsWith('ISO-10303-21;')).toBe(true);
  expect(text).toMatch(/MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS/);
  expect(text).toMatch(/SI_UNIT\(\.MILLI\.,\.METRE\.\)/);
});

test('save then open round-trips the project', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await setField(page, 'param-width', '42');
  await openAdd(page);
  await page.getByTestId('add-sphere').press('Enter');
  await idle(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]);
  const path = (await download.path())!;
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect.poll(() => rootCount(page)).toBe(0);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByTestId('open-input').setInputFiles({ name: 'roundtrip.wcad', mimeType: 'application/json', buffer: await readFile(path) });
  await expect.poll(() => rootCount(page)).toBe(2);
  await page.getByTestId('tree-Box').click();
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('42 × 20 × 20 mm');
});

/** A browser without room for My designs: only then is the user asked before a design is replaced. */
const noRoom = (page: Page) => page.addInitScript(() => {
  const open = indexedDB.open.bind(indexedDB);
  indexedDB.open = (name: string, v?: number) => { if (name === 'web-cad-designs') throw new DOMException('no room', 'QuotaExceededError'); return open(name, v); };
});

test('opening a file never touches the design that is open: it gets a tab of its own', async ({ page }) => {
  await noRoom(page);
  await page.reload();
  await kernelReady(page);
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await setField(page, 'param-width', '42');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]);
  const file = { name: 'box.wcad', mimeType: 'application/json', buffer: await readFile(await download.path()) };
  await openAdd(page);
  await page.getByTestId('add-sphere').press('Enter');
  await page.getByTestId('open-input').setInputFiles(file);
  await expect(page.getByTestId('doc-tab')).toHaveCount(2);
  await expect.poll(() => rootCount(page)).toBe(1);
  await expect(page.getByTestId('undo')).toBeDisabled();
  await expect(page.locator('.dirty-dot')).toHaveCount(0);
  await page.getByTestId('doc-name').first().click();
  await expect.poll(() => rootCount(page)).toBe(2);
  await expect(page.locator('.dirty-dot')).toHaveCount(1);
  await page.getByTestId('undo').click();
  await expect.poll(() => rootCount(page)).toBe(1);
  await page.getByTestId('redo').click();
  await expect.poll(() => rootCount(page)).toBe(2);
});

test('a reloaded design remains unsaved, and closing it asks when it cannot be kept', async ({ page }) => {
  await noRoom(page);
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await expect(page.getByText(/Saved by itself/)).toBeVisible();
  await page.reload();
  await kernelReady(page);
  await expect(page.getByTestId('tree-Box')).toBeVisible();
  await expect(page.locator('.dirty-dot')).toHaveCount(1);
  await expect(page.getByText(/Saved by itself/)).toBeVisible();
  // The question comes when keeping the design has failed, a moment after the press; a second press meanwhile does not ask again.
  let asked = 0, yes = false;
  page.on('dialog', (dialog) => { asked++; void (yes ? dialog.accept() : dialog.dismiss()); });
  await page.getByTestId('doc-close').dblclick();
  await expect.poll(() => asked).toBe(1);
  await page.waitForTimeout(600);
  expect(asked).toBe(1);
  await expect(page.getByTestId('tree-Box')).toBeVisible();
  await expect(page.getByText(/Saved by itself/)).toBeVisible();
  yes = true;
  await page.getByTestId('doc-close').click();
  await expect.poll(() => asked).toBe(2);
  await expect.poll(() => rootCount(page)).toBe(0);
  await expect(page.getByText('Not saved yet')).toBeVisible();
  await expect(page.locator('.dirty-dot')).toHaveCount(0);
});

test('reload reopens the autosave; an unclean exit offers recovery', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await setField(page, 'param-width', '33');
  await expect(page.getByText(/Saved by itself/)).toBeVisible();
  await page.waitForTimeout(1500); // autosave debounce

  await page.reload();
  await kernelReady(page);
  await expect.poll(() => rootCount(page)).toBe(1);
  await expect(page.getByTestId('recover')).toHaveCount(0);

  // Simulate a crashed tab: it never runs its clean shutdown, its heartbeat is long stale, and the
  // page that opens next is a different tab (new session id).
  await page.getByTestId('tree-Box').click();
  await setField(page, 'param-width', '34');
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    (window as unknown as { __charmStudio: { storage: { endSession: () => void } } }).__charmStudio.storage.endSession = () => {};
  });
  await page.addInitScript(() => {
    sessionStorage.removeItem('web-cad:session-id');
    for (const k of Object.keys(localStorage)) if (k.startsWith('web-cad:heartbeat:')) localStorage.setItem(k, '0');
  });
  await page.reload();
  await kernelReady(page);
  await page.getByTestId('recover').click();
  await expect.poll(() => rootCount(page)).toBe(1);
  await expect(page.locator('.dirty-dot')).toHaveCount(1);
  await page.getByTestId('tree-Box').click();
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('34 × 20 × 20 mm');
});

test('numeric fields keep full precision, Escape discards, and locked objects are read-only', async ({ page }) => {
  type W = { __charmStudio: { docStore: { revision: number; project: { rootIds: string[]; nodes: Record<string, { params: Record<string, number> }> } } } };
  const width = () => page.evaluate(() => { const p = (window as unknown as W).__charmStudio.docStore.project; return p.nodes[p.rootIds[0]!]!.params.width; });
  const revision = () => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.revision);
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  // More decimals than the 4-decimal display format: must be stored and shown exactly.
  await setField(page, 'param-width', '12.3456789');
  expect(await width()).toBe(12.3456789);
  await expect(page.getByTestId('param-width')).toHaveValue('12.3456789');
  // Blurring after Enter commits nothing (no second, identical edit).
  const afterEnter = await revision();
  await page.getByTestId('param-depth').click();
  expect(await revision()).toBe(afterEnter);
  expect(await width()).toBe(12.3456789);

  // Escape discards the draft, and the blur it causes does not commit it.
  const f = page.getByTestId('param-width');
  await f.click();
  await expect(f).toHaveValue('12.3456789'); // focused text is the exact stored value
  await f.fill('99');
  await f.press('Escape');
  expect(await width()).toBe(12.3456789);
  expect(await revision()).toBe(afterEnter);

  // Arrow keys step from the exact value without rounding it.
  await f.click();
  await f.press('ArrowUp');
  expect(await width()).toBe(12.8456789); // step 0.5
  await f.press('Escape');

  // Lock from the object list: dimension fields become read-only.
  await page.getByTestId('tree-Box').getByRole('button', { name: 'Lock' }).click();
  await expect(page.getByTestId('param-width')).toBeDisabled();
});

/**
 * Fake File System Access picker: each call returns a new handle (A.wcad, B.wcad, ...). Writes are
 * recorded and every close() waits until the test releases it, so save timing is controlled.
 */
async function installFakePicker(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const log: string[] = [];
    const releases: Array<() => void> = [];
    let n = 0;
    w.__saveLog = log;
    w.__releaseClose = () => releases.shift()?.();
    w.showSaveFilePicker = async () => {
      const name = `${String.fromCharCode(65 + n++)}.wcad`;
      log.push(`pick ${name}`);
      return {
        name,
        async createWritable() {
          let text = '';
          return {
            async write(b: Blob) {
              text = await b.text();
              log.push(`write ${name} ${JSON.parse(text).project.name}`);
            },
            close() {
              log.push(`closing ${name}`);
              return new Promise<void>((r) => releases.push(() => {
                log.push(`closed ${name}`);
                r();
              }));
            },
          };
        },
      };
    };
  });
  await page.reload();
  await kernelReady(page);
}
const saveLog = (page: Page) => page.evaluate(() => (window as unknown as { __saveLog: string[] }).__saveLog.slice());
const releaseClose = (page: Page) => page.evaluate(() => (window as unknown as { __releaseClose: () => void }).__releaseClose());

test('a save that finishes after another design was opened never links that design to the old file (round 2, critical)', async ({ page }) => {
  await installFakePicker(page);
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await idle(page);
  // Save the first design; the write stays open.
  await page.getByTestId('save').click();
  await expect.poll(async () => (await saveLog(page)).includes('closing A.wcad')).toBe(true);
  // Open a copy of the same project (same project id) while that save is still running.
  const copy = await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: unknown } } };
    return JSON.stringify({ format: 'web-cad-project', schemaVersion: 1, project: { ...(w.__charmStudio.docStore.project as object), name: 'Opened copy' } });
  });
  await page.getByTestId('open-input').setInputFiles({ name: 'copy.wcad', mimeType: 'application/json', buffer: Buffer.from(copy) });
  await expect(page.locator('.doc-tab.on')).toContainText('Opened copy');
  await releaseClose(page);
  await expect(page.getByText(/not linked to that file/)).toBeVisible();
  // Saving the opened design asks for a new file instead of overwriting A.wcad.
  await page.getByTestId('save').click();
  await expect.poll(async () => (await saveLog(page)).includes('closing B.wcad')).toBe(true);
  await releaseClose(page);
  await expect.poll(async () => (await saveLog(page)).includes('closed B.wcad')).toBe(true);
  const log = await saveLog(page);
  expect(log.filter((l) => l.startsWith('write A.wcad'))).toHaveLength(1); // A.wcad was written once, by the first save
  expect(log.filter((l) => l.startsWith('write A.wcad'))[0]).not.toContain('Opened copy');
  expect(log).toContain('write B.wcad Opened copy');
  // Back to the first one: it has its own file, and Save writes that one again without asking.
  await page.getByTestId('doc-name').first().click();
  await page.getByTestId('save').click();
  await expect.poll(async () => (await saveLog(page)).slice(log.length)).toContain('closing A.wcad');
  await releaseClose(page);
});

test('overlapping saves run in order, so an older write never lands last (round 2)', async ({ page }) => {
  await installFakePicker(page);
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await idle(page);
  const firstName = await page.evaluate(() => (window as unknown as { __charmStudio: { docStore: { project: { name: string } } } }).__charmStudio.docStore.project.name);
  await page.getByTestId('save').click(); // picks A.wcad, write held open
  await expect.poll(async () => (await saveLog(page)).includes('closing A.wcad')).toBe(true);
  await page.getByTestId('doc-rename').click();
  await page.getByLabel('Project name').fill('Second version');
  await page.getByLabel('Project name').press('Enter');
  await page.getByTestId('save').click(); // queued behind the first
  await page.waitForTimeout(300);
  expect((await saveLog(page)).filter((l) => l.startsWith('write'))).toHaveLength(1);
  await releaseClose(page);
  await expect.poll(async () => (await saveLog(page)).filter((l) => l.startsWith('closing')).length).toBe(2);
  await releaseClose(page);
  await expect.poll(async () => (await saveLog(page)).filter((l) => l.startsWith('closed')).length).toBe(2);
  const log = await saveLog(page);
  expect(log).toEqual(['pick A.wcad', `write A.wcad ${firstName}`, 'closing A.wcad', 'closed A.wcad', 'write A.wcad Second version', 'closing A.wcad', 'closed A.wcad']);
  await expect(page.locator('.dirty-dot')).toHaveCount(0);
});

test('a duplicated tab gets its own autosave and never overwrites the original tab (round 2, critical)', async ({ page, context }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await setField(page, 'param-width', '31');
  await page.waitForTimeout(1500); // autosave debounce
  type S = { __charmStudio: { storage: { sessionId: string } } };
  const sid = await page.evaluate(() => (window as unknown as S).__charmStudio.storage.sessionId);

  // A duplicated tab inherits sessionStorage, including the session id.
  const dup = await context.newPage();
  await dup.addInitScript((id) => sessionStorage.setItem('web-cad:session-id', id), sid);
  await dup.goto('/');
  await kernelReady(dup);
  expect(await dup.evaluate(() => (window as unknown as S).__charmStudio.storage.sessionId)).not.toBe(sid);
  await expect.poll(() => rootCount(dup)).toBe(1); // starts as a copy of the original
  await dup.getByTestId('tree-Box').click();
  await setField(dup, 'param-width', '45');
  await dup.waitForTimeout(1500);
  await dup.close();

  // The original tab's snapshot still holds its own design.
  await page.reload();
  await kernelReady(page);
  await dismissClosedTabOffer(page);
  await page.getByTestId('tree-Box').click();
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('31 × 20 × 20 mm');
});

test('a second tab neither offers recovery for a live tab nor overwrites its autosave', async ({ page, context }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await setField(page, 'param-width', '27');
  await page.waitForTimeout(1500); // autosave debounce

  const second = await context.newPage();
  await second.goto('/');
  await kernelReady(second);
  await expect(second.getByTestId('recover')).toHaveCount(0);
  await expect.poll(() => rootCount(second)).toBe(0); // the live tab's project stays with that tab
  await openAdd(second);
  await second.getByTestId('add-cylinder').press('Enter');
  await second.waitForTimeout(1500);
  await second.close();

  // The first tab's own snapshot is intact: reloading it brings back the 27 mm box only.
  await page.reload();
  await kernelReady(page);
  await expect.poll(() => rootCount(page)).toBe(1);
  await dismissClosedTabOffer(page);
  await page.getByTestId('tree-Box').click();
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('27 × 20 × 20 mm');
});

test('reloading a tab reopens its own design even when another tab crashed (Phase 10 regression)', async ({ page, context }) => {
  // Found in WebKit, where closing a tab does not always run its clean shutdown: the reload showed
  // only the other tab's recovery offer, and declining it left this tab empty.
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await setField(page, 'param-width', '29');
  await page.waitForTimeout(1500); // autosave debounce

  const other = await context.newPage();
  await other.goto('/');
  await kernelReady(other);
  await openAdd(other);
  await other.getByTestId('add-cylinder').press('Enter');
  await other.waitForTimeout(1500);
  await other.evaluate(() => {
    (window as unknown as { __charmStudio: { storage: { endSession: () => void } } }).__charmStudio.storage.endSession = () => {};
  });
  await other.close(); // looks like a crash: no clean shutdown

  await page.reload();
  await kernelReady(page);
  await expect(page.getByTestId('recover')).toBeVisible();
  await expect.poll(() => rootCount(page)).toBe(1);
  await page.getByRole('button', { name: 'Delete the copy' }).click();
  await page.getByTestId('tree-Box').click();
  await idle(page);
  await expect(page.getByTestId('part-size')).toHaveText('29 × 20 × 20 mm');
  await page.waitForTimeout(1500);
  // The design survives another reload (its snapshot was not dropped).
  await page.reload();
  await kernelReady(page);
  await expect.poll(() => rootCount(page)).toBe(1);
});

/**
 * Playwright's WebKit closes a page without running pagehide, so the closed tab looks crashed and
 * its snapshot is offered for recovery (correct for a real crash). Chromium runs pagehide.
 */
async function dismissClosedTabOffer(page: Page): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'webkit') return;
  await expect(page.getByTestId('recover')).toBeVisible();
  await page.getByRole('button', { name: 'Delete the copy' }).click();
}

// Regression (review round 2, 2026-12-11): opening an empty project left the previous design as
// this tab's autosave, so a reload without a clean shutdown brought it back.
test('after opening an empty project, a reload does not bring back the previous design', async ({ page }) => {
  await openAdd(page);
  await page.getByTestId('add-box').press('Enter');
  await expect(page.getByText(/Saved by itself/)).toBeVisible();
  await page.waitForTimeout(1500);
  const empty = await page.evaluate(() => {
    const w = window as unknown as { __charmStudio: { docStore: { project: Record<string, unknown> } } };
    return JSON.stringify({ format: 'web-cad-project', schemaVersion: 1, project: { ...w.__charmStudio.docStore.project, name: 'Empty', nodes: {}, rootIds: [] } });
  });
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByTestId('open-input').setInputFiles({ name: 'empty.wcad', mimeType: 'application/json', buffer: Buffer.from(empty) });
  await expect(page.getByText('Not saved yet')).toBeVisible();
  await expect.poll(() => rootCount(page)).toBe(0);
  await page.waitForTimeout(300);
  // No clean shutdown: whatever autosave this tab holds is what the reload reopens.
  await page.evaluate(() => {
    (window as unknown as { __charmStudio: { storage: { endSession: () => void } } }).__charmStudio.storage.endSession = () => {};
  });
  await page.reload();
  await kernelReady(page);
  await page.waitForTimeout(500);
  expect(await rootCount(page)).toBe(0);
});

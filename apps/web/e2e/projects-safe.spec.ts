/** Saving, closing and opening again, with real files of the browser (brief 73): a large design, two designs and one file, and a copy that does not open. */
import { expect, test, type Page } from '@playwright/test';
import { reloadForLibrary, toSplit } from './places';

test.setTimeout(240_000);
/** More than the 256 million characters that could not be opened again before. LARGE_MB: another size, to look for the limit of a browser. */
const LARGE_MB = Number(process.env.LARGE_MB ?? 288);

type Node = Record<string, unknown> & { id: string; name: string };
type Project = { id: string; name: string; rootIds: string[]; nodes: Record<string, Node> };
type Cs = {
  docStore: { project: Project; load(p: Project): void };
  kernel: { whenIdle(): Promise<unknown> };
  storage: { unsaved: boolean; error: string | null; saveNow(p: Project): Promise<string | null> };
  actions: { renameProject(n: string): void; saveProject(): Promise<void>; newProject(): void; openProjectFile(f: File): Promise<void> };
  commands: { addPrimitive(s: unknown, kind: string, o: object): string };
};
type W = Window & { __charmStudio: Cs; picks: string[]; picked: number; was: string };

/** The files are real ones, in the folder that a browser has for each site: their handles compare as those of the computer do. */
async function start(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.picks = []; w.picked = 0;
    Object.assign(window, { showSaveFilePicker: async () => {
      w.picked++;
      const handle = await (await navigator.storage.getDirectory()).getFileHandle(w.picks.shift()!, { create: true });
      // Chrome empties the chosen file before the page gets it.
      await (await handle.createWritable()).close();
      return handle;
    } });
  });
  await page.goto('/');
  await ready(page);
  return problems;
}
const ready = (page: Page) => page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
const toasts = (page: Page) => page.locator('.toast');
const open = (page: Page) => page.evaluate(() => { const p = (window as unknown as W).__charmStudio.docStore.project; return { name: p.name, parts: p.rootIds.length }; });
/** The name of the design in each file. */
const inFiles = (page: Page, ...names: string[]) => page.evaluate(async (all) => {
  const dir = await navigator.storage.getDirectory(), out: string[] = [];
  for (const n of all) out.push((JSON.parse(await (await (await dir.getFileHandle(n)).getFile()).text()) as { project: Project }).project.name);
  return out;
}, names);
const save = (page: Page, ...picks: string[]) => page.evaluate(async (p) => { const w = window as unknown as W; w.picks.push(...p); await w.__charmStudio.actions.saveProject(); return w.picked; }, picks);
const design = (page: Page, name: string) => page.evaluate((n) => { const cs = (window as unknown as W).__charmStudio; cs.actions.newProject(); cs.commands.addPrimitive(cs.docStore, 'box', { params: { width: 20 } }); cs.actions.renameProject(n); }, name);

test('a design of more than 256 MB is saved, opens again from its file, and is there after a reload', async ({ page }) => {
  const problems = await start(page);
  await design(page, 'Large');
  // Hidden parts with very many points and one triangle: a long text, and nothing to draw.
  await page.evaluate((mb) => {
    const w = window as unknown as W, { docStore } = w.__charmStudio, p = docStore.project, box = p.nodes[p.rootIds[0]!]!, nodes = { ...p.nodes }, rootIds = [...p.rootIds];
    const { params: _, ...rest } = box, positions = 'AACAPwAAgD8AAIA/'.repeat((mb * 2 ** 20) / 3 / 16);
    for (let i = 0; i < 3; i++) { const id = `large${i}`; nodes[id] = { ...rest, id, name: id, kind: 'mesh', visible: false, positions, indices: 'AAAAAAEAAAACAAAA' }; rootIds.push(id); }
    w.was = positions;
    docStore.load({ ...p, nodes, rootIds });
  }, LARGE_MB);
  const same = () => page.evaluate((mb) => {
    const w = window as unknown as W, p = w.__charmStudio.docStore.project, n = p.nodes['large2'], text = (n?.['positions'] ?? '') as string;
    // After a reload there is nothing to compare with but what was put in.
    return { parts: p.rootIds.length, long: text.length === (mb * 2 ** 20) / 3, same: w.was ? text === w.was : text === 'AACAPwAAgD8AAIA/'.repeat(text.length / 16) };
  }, LARGE_MB);
  expect(await save(page, 'large.wcad')).toBe(1);
  await expect(toasts(page).filter({ hasText: 'Your project is saved.' })).toBeVisible();
  await page.evaluate(async () => {
    const { actions } = (window as unknown as W).__charmStudio;
    actions.newProject();
    await actions.openProjectFile(await (await (await navigator.storage.getDirectory()).getFileHandle('large.wcad')).getFile());
  });
  await expect(toasts(page).filter({ hasText: 'Opened large.wcad' })).toBeVisible();
  expect(await same()).toEqual({ parts: 4, long: true, same: true });
  // Keeping and saving it again does not hold the page up. How long that would be: writing the same design as one text here.
  const { held, one } = await page.evaluate(async () => {
    const { docStore, storage, actions } = (window as unknown as W).__charmStudio, p = docStore.project;
    await storage.saveNow(p);
    let last = performance.now(), most = 0;
    const beat = setInterval(() => { most = Math.max(most, performance.now() - last); last = performance.now(); }, 5);
    await new Promise((r) => setTimeout(r, 200));
    most = 0;
    await storage.saveNow(p);
    (window as unknown as W).picks.push('large.wcad');
    await actions.saveProject();
    await new Promise((r) => setTimeout(r, 50));
    clearInterval(beat);
    const t = performance.now();
    const text = JSON.stringify(p, null, 2);
    return { held: Math.round(most), one: text.length ? Math.round(performance.now() - t) : 0 };
  });
  console.log(`held up for ${held} ms; as one text ${one} ms`);
  expect(held).toBeLessThan(one / 2);
  // Changed after it was opened, so that this state is only what the browser keeps by itself.
  await page.evaluate(() => (window as unknown as W).__charmStudio.actions.renameProject('Large 2'));
  await expect.poll(() => page.evaluate(() => { const { storage } = (window as unknown as W).__charmStudio; return [storage.unsaved, storage.error]; }), { timeout: 90_000 }).toEqual([false, null]);
  await page.reload();
  await ready(page);
  await expect.poll(() => open(page), { timeout: 90_000 }).toEqual({ name: 'Large 2', parts: 4 });
  expect(await same()).toEqual({ parts: 4, long: true, same: true });
  expect(problems).toEqual([]);
});

test('a design does not take the file of another open one without a yes, and after it the first asks where to save', async ({ page }) => {
  const problems = await start(page), asked: string[] = [];
  let yes = false;
  page.on('dialog', (d) => { asked.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  const tab = (name: string) => page.getByTestId('doc-tabs').getByRole('button', { name, exact: true });
  await design(page, 'Cat');
  expect(await save(page, 'cat.wcad')).toBe(1);
  await design(page, 'Dog');
  expect(await save(page, 'cat.wcad')).toBe(2);
  expect(asked).toEqual(['“cat.wcad” is the file of “Cat”, which is open in another tab. Save “Dog” over it?']);
  await expect(toasts(page).filter({ hasText: 'Nothing was saved.' })).toBeVisible();
  expect(await inFiles(page, 'cat.wcad')).toEqual(['Cat']);
  yes = true;
  expect(await save(page, 'cat.wcad')).toBe(3);
  expect(await inFiles(page, 'cat.wcad')).toEqual(['Dog']);
  await tab('Cat').click();
  await expect.poll(() => open(page)).toEqual({ name: 'Cat', parts: 1 });
  expect(await save(page, 'cat 2.wcad')).toBe(4);
  expect(await inFiles(page, 'cat.wcad', 'cat 2.wcad')).toEqual(['Dog', 'Cat']);
  expect(asked).toHaveLength(2);
  expect(problems).toEqual([]);
});

test('a kept copy that does not open is told, and can be saved as a file', async ({ page }) => {
  await start(page);
  const text = '{"format":"charm-studio-project","schemaVersion":9999,"project":{}}';
  await page.evaluate((data) => new Promise<void>((ok, no) => {
    const r = indexedDB.open('web-cad');
    r.onerror = () => no(r.error!);
    r.onsuccess = () => {
      const tx = r.result.transaction('autosave', 'readwrite');
      tx.objectStore('autosave').put({ key: 'gone', savedAt: '2026-12-29T10:00:00.000Z', projectId: 'p1', name: 'Bear', data, clean: false, step: 3, tick: 4 });
      tx.oncomplete = () => { r.result.close(); ok(); };
    };
  }), text);
  await page.reload();
  const told = toasts(page).filter({ hasText: 'A copy of “Bear” that was not saved before could not be opened. It is still in this browser.' });
  await expect(told).toBeVisible({ timeout: 30_000 });
  const file = page.waitForEvent('download');
  await told.getByRole('button', { name: 'Save it as a file' }).click();
  expect((await file).suggestedFilename()).toBe('Bear.wcad');
  const chunks: Buffer[] = [];
  for await (const c of await (await file).createReadStream()) chunks.push(c as Buffer);
  expect(Buffer.concat(chunks).toString('utf8')).toBe(text);
  // It is not told again.
  await page.reload();
  await ready(page);
  await page.waitForTimeout(3000);
  await expect(told).toHaveCount(0);
});

/** Chooses a model file of 160 MB: a small box, with as many remarks beside it as that takes. */
const giveLarge = (page: Page, into: string): Promise<number> => page.evaluate((into) => {
  const at = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${i & 1 ? 20 : 0} ${i & 4 ? 40 : 0} ${i & 2 ? 0 : 20}`), box = `${at.join('\n')}\nf 1 3 4 2\nf 5 6 8 7\nf 1 2 6 5\nf 3 7 8 4\nf 1 5 7 3\nf 2 4 8 6\n`;
  const line = `# ${'remark '.repeat(9000)}\n`, file = new File([box, line.repeat(Math.ceil((160 * 2 ** 20) / line.length))], 'large.obj'), give = new DataTransfer(), input = document.querySelector<HTMLInputElement>(`[data-testid="${into}"]`)!;
  give.items.add(file);
  input.files = give.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return file.size;
}, into);

test('a model file of more than 127 MB is still there after a reload, the same to the last byte', async ({ page }) => {
  const problems = await start(page);
  await toSplit(page);
  const bytes = await giveLarge(page, 'model-input');
  expect(bytes).toBeGreaterThan(160 * 2 ** 20);
  await expect(page.getByTestId('model-kept')).toBeVisible({ timeout: 90_000 });
  await reloadForLibrary(page);
  await toSplit(page);
  await page.getByTestId('kept-model').click();
  await expect(page.getByTestId('model-kept')).toBeVisible({ timeout: 90_000 });
  expect(await page.evaluate(async () => {
    const at = '/src/split/model.ts', { modelLibrary } = await import(/* @vite-ignore */ at) as typeof import('../src/split/model'), [card] = await modelLibrary.list(), kept = (await modelLibrary.open(card!.id))!, text = new TextDecoder().decode(kept.data.slice(-20));
    return [card!.bytes, kept.data.byteLength, text];
  })).toEqual([bytes, bytes, expect.stringMatching(/remark \n$/)]);
  // What a step made of it is only a shortcut: too large for one value it is not kept, and the page goes on.
  expect(await page.evaluate(async () => {
    const at = '/src/split/splitResults.ts', { splitResults } = await import(/* @vite-ignore */ at) as typeof import('../src/split/splitResults'), of = (mb: number) => splitResults.put(`${mb}`, 'file', 'cut', { positions: new Float32Array(mb * 2 ** 18) });
    return [await of(119), await of(140)];
  })).toEqual([true, false]);
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('model-kept')).toBeVisible();
  expect(problems).toEqual([]);
});

test('the Generate tab brings a model file of more than 127 MB to its size, and the page goes on', async ({ page }) => {
  const problems = await start(page);
  await toSplit(page);
  await page.getByTestId('generate-open').first().click();
  await page.getByTestId('generate-way-own-file').click();
  const bytes = await giveLarge(page, 'generate-input-model');
  await page.getByTestId('generate-propose').uncheck();
  await page.getByTestId('generate-start').click();
  await expect(page.getByTestId('generate-page')).toHaveCount(0, { timeout: 90_000 });
  await expect(page.getByTestId('model-kept')).toBeVisible({ timeout: 90_000 });
  expect(await page.evaluate(async () => {
    const at = '/src/split/model.ts', { modelLibrary } = await import(/* @vite-ignore */ at) as typeof import('../src/split/model');
    return (await modelLibrary.list()).map((c) => c.bytes);
  })).toEqual([bytes]);
  expect(problems).toEqual([]);
});

/** The list shows the newer version of the folder, and only the earlier one is here: it opens, and it is said which one it is (brief 73, fault 4). */
import 'fake-indexeddb/auto';
import { commands, createProject, DocumentStore, serializeProject, type Project } from '@charm-studio/document';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newProject, openDesign } from './actions';
import { docStore, storage, useApp } from './app';
import { designs, keepDesign, openDesignId } from './designs';
import { copyDesigns, startSharing, useShared } from './sharedDesigns';
import { closeTab, tabOfDesign } from './tabs';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} whenIdle() { return Promise.resolve(true); } } }));

const V1 = 'n_00000000000001', V2 = 'n_00000000000002', ID = 'n_0000000000000a';
const made = (width: number): Project => { const s = new DocumentStore(createProject('Cat')); commands.addPrimitive(s, 'box', { params: { width, depth: 5, height: 5 } }); return s.project; };
const card = (version: string, savedAt: string) => ({ id: ID, version, name: 'Cat', about: '1 part', savedAt, picture: null });
let answer: () => { ok: boolean; status: number; json: () => Promise<unknown> } = () => { throw new TypeError('no connection'); }, stop = (): void => undefined;
/** The version that the folder's list says. */
let listed = V2;
const good = (json: unknown) => ({ ok: true, status: 200, json: () => Promise.resolve(json) });

beforeEach(async () => {
  listed = V2;
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('window', { addEventListener: () => undefined, matchMedia: () => ({ matches: true }) });
  vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' });
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); }, key: () => null, length: 0 });
  vi.stubGlobal('fetch', async (path: string) => (path === '/__charm_status' ? good({ designs: true }) : path === '/__charm_designs' ? good({ designs: [card(listed, '2026-12-29T12:00:00.000Z')], deleted: [], most: 1e9 }) : answer()));
  useApp.setState({ toasts: [] });
  if (!(await designs.has(ID))) await designs.take(card(V1, '2026-12-28T12:00:00.000Z'), serializeProject(made(10)), null);
  newProject();
  stop = startSharing();
  await vi.waitFor(() => expect(useShared.getState().folder?.get(ID)?.version).toBe(V2));
});
afterEach(async () => { stop(); await storage.clearAutosave(); vi.unstubAllGlobals(); });
const width = () => (Object.values(docStore.project.nodes)[0] as unknown as { params: { width: number } } | undefined)?.params.width;
/** Only the earlier version is here, and in no tab. */
async function onlyEarlier(): Promise<void> {
  const open = tabOfDesign(ID);
  if (open !== null) await closeTab(open);
  if (await designs.has(ID)) await designs.remove(ID, (await designs.read(ID))!.card.version);
  await designs.take(card(V1, '2026-12-28T12:00:00.000Z'), serializeProject(made(10)), null);
  useApp.setState({ toasts: [] });
}
const said = (text: string) => useApp.getState().toasts.filter((t) => t.text.includes(text));
const told = () => useApp.getState().toasts.filter((t) => t.text.includes('is here as it was on'));

it('says that it is the earlier one, tries again on request, and then shows the newer one', async () => {
  answer = () => { throw new TypeError('no connection'); };
  await openDesign(ID);
  expect(width()).toBe(10);
  expect(told()).toHaveLength(1);
  expect(told()[0]!.text).toMatch(/^“Cat” is here as it was on .*28.*\. A newer one is on your computer, which cannot be reached now\.$/);
  expect(told()[0]!.action?.label).toBe('Try again');
  // Still away: it is said again.
  told()[0]!.action!.run();
  await vi.waitFor(() => expect(told()).toHaveLength(2));
  expect(width()).toBe(10);
  // It comes, and is on screen under the same entry.
  answer = () => good({ card: card(V2, '2026-12-29T12:00:00.000Z'), design: serializeProject(made(20)) });
  told()[1]!.action!.run();
  await vi.waitFor(() => expect(width()).toBe(20));
  expect(openDesignId()).toBe(ID);
  // What is here is the newest: nothing to say.
  newProject();
  useApp.setState({ toasts: [] });
  await openDesign(ID);
  expect([width(), told().length]).toEqual([20, 0]);
});

it.each([ID, 'n_0000000000000b'])('warns when the folder sends the old version or a different design (%s)', async (id) => {
  await onlyEarlier();
  answer = () => good({ card: { ...card(V1, '2026-12-28T12:00:00.000Z'), id }, design: serializeProject(made(10)) });
  await openDesign(ID);
  expect(width()).toBe(10);
  expect(told()).toHaveLength(1);
  expect(told()[0]!.action?.label).toBe('Try again');
});

it('says nothing when only the list was old: what is here is what the folder has', async () => {
  await onlyEarlier();
  listed = V1;
  answer = () => good({ card: card(V1, '2026-12-28T12:00:00.000Z'), design: serializeProject(made(10)) });
  await openDesign(ID);
  expect([width(), told().length]).toEqual([10, 0]);
});

it('one that the browser does not take is told too, with the reason', async () => {
  await onlyEarlier();
  answer = () => good({ card: card(V2, '2026-12-29T12:00:00.000Z'), design: '{"format":"charm-studio-project","schemaVersion":9999,"project":{}}' });
  await openDesign(ID);
  expect(width()).toBe(10);
  expect(told()).toHaveLength(1);
  expect(told()[0]!.text).toMatch(/but it did not open here\.[^]*newer version/);
});

it.each([['still away', false], ['back', true]])('changed here since: Try again leaves it alone with its steps for Undo, and says so, with the computer %s', async (_, back) => {
  answer = () => { throw new TypeError('no connection'); };
  await onlyEarlier();
  await openDesign(ID);
  commands.addPrimitive(docStore, 'box', { params: { width: 3, depth: 3, height: 3 } });
  await keepDesign();
  const before = docStore.project;
  if (back) answer = () => good({ card: card(V2, '2026-12-29T12:00:00.000Z'), design: serializeProject(made(20)) });
  told()[0]!.action!.run();
  await vi.waitFor(() => expect(said('was changed here, so it stays as it is')).toHaveLength(1));
  expect(docStore.project).toBe(before);
  docStore.undo();
  expect(docStore.project.rootIds).toHaveLength(1);
});

it('the newest one is not opened over itself: what was done on it stays', async () => {
  answer = () => { throw new TypeError('no connection'); };
  await onlyEarlier();
  await openDesign(ID);
  const again = told()[0]!.action!;
  answer = () => good({ card: card(V2, '2026-12-29T12:00:00.000Z'), design: serializeProject(made(20)) });
  again.run();
  await vi.waitFor(() => expect(width()).toBe(20));
  commands.addPrimitive(docStore, 'box', { params: { width: 3, depth: 3, height: 3 } });
  docStore.undo();
  const before = docStore.project;
  again.run();
  await vi.waitFor(() => expect(said('is the newest one now')).toHaveLength(1));
  expect(docStore.project).toBe(before);
  docStore.redo();
  expect(docStore.project.rootIds).toHaveLength(2);
});

it('one that was deleted on the other device is not told as a newer one', async () => {
  await onlyEarlier();
  answer = () => ({ ok: false, status: 404, json: () => Promise.resolve({}) });
  await openDesign(ID);
  expect([width(), useApp.getState().toasts.length]).toEqual([10, 0]);
});

it('a full folder is told once for all that wait, and they are tried again later', async () => {
  let asked = 0, full = true;
  await onlyEarlier();
  vi.stubGlobal('XMLHttpRequest', class {
    status = 0; responseText = '{}'; responseURL = ''; upload = {}; onload?: () => void;
    open(): void { /* nothing goes anywhere */ }
    setRequestHeader(): void { /* not looked at */ }
    abort(): void { /* never waits */ }
    send(): void { asked++; this.status = full ? 507 : 200; queueMicrotask(() => this.onload?.()); }
  });
  await designs.keep(made(1), { name: 'One', about: '', picture: null }, null);
  await designs.keep(made(2), { name: 'Two', about: '', picture: null }, null);
  await copyDesigns();
  expect([said('folder on your computer is full').length, asked]).toEqual([1, 2]);
  await copyDesigns(false);
  expect(asked).toBe(2);
  full = false;
  await copyDesigns();
  expect([said('folder on your computer is full').length, asked]).toEqual([1, 4]);
  expect((await designs.list()).filter((c) => /One|Two/.test(c.name)).every((c) => c.copied === c.version)).toBe(true);
});

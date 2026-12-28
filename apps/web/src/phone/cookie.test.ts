import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { commands, createProject, defaultTextSpec, stampSettingsForMount, type CutterNode, type StampNode } from '@charm-studio/document';
import { docStore } from '../state/app';
import { designs } from '../state/designs';
import { useTabs } from '../state/tabs';
import { canUndo, changeCookie, commit, madeFrom, makeCookie, usualReading, wasSaved, near, onlyCookie, sorry, source, type Draft } from './cookie';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} } }));
vi.stubGlobal('cancelAnimationFrame', () => undefined);

const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });
const settings = stampSettingsForMount('deboss', 'none');
const drawing = (r: number): Draft => ({ artwork: { detail: [square(r / 2)], silhouette: [square(r)], source: { kind: 'svg', fileName: 'bunny.svg' } }, settings, notes: [], thin: [] });
const parts = (kind: string) => Object.values(docStore.project.nodes).filter((n) => n.kind === kind);

beforeEach(() => docStore.load(createProject()));

it('makes a cookie in a design with its name', () => {
  const id = makeCookie('Bunny', drawing(30));
  expect(docStore.project.name).toBe('Bunny');
  expect(onlyCookie(docStore.project)?.id).toBe(id);
  expect(parts('cutter')).toHaveLength(1);
});

it('leaves one design open: the one before is in My designs, unless nobody changed or saved it', async () => {
  makeCookie('Pumpkin', drawing(30));
  makeCookie('Snowman', drawing(30));
  wasSaved();
  const id = makeCookie('Bunny', drawing(30));
  commands.setColor(docStore, [id], '#123456');
  makeCookie('Dinosaur', drawing(30));
  await vi.waitFor(() => expect(useTabs.getState().tabs.map((t) => t.name)).toEqual(['Dinosaur']));
  await vi.waitFor(async () => expect((await designs.list()).map((d) => d.name).sort()).toEqual(['Bunny', 'Snowman']));
});

it('always keeps a picture or a name of one’s own, also when the next cookie is begun at once', async () => {
  const picture = () => Promise.reject(new Error('not read here')), want = (from: Parameters<typeof source>[0]) => ({ from: source(from), mm: 65, reading: usualReading() });
  for (const d of await designs.list()) await designs.remove(d.id, d.version);
  commit(want({ name: 'Photo', own: true, picture }), drawing(30), null);
  commit(want({ name: 'Mia' }), drawing(30), null);
  // One of the ready-made shapes, which is only looked at.
  commit(want({ name: 'Bunny', picture }), drawing(30), null);
  commit(want({ name: 'Pumpkin', picture }), drawing(30), null);
  await vi.waitFor(async () => expect((await designs.list()).map((d) => d.name).sort()).toEqual(['Mia', 'Photo']));
});

it('gives the same cookie another size in the same design, with its cutter, its colour and its name', () => {
  const id = makeCookie('Bunny', drawing(30)), epoch = docStore.loadEpoch, [cutter] = parts('cutter') as CutterNode[];
  commands.setColor(docStore, [id], '#123456');
  changeCookie(id, drawing(40));
  const stamp = onlyCookie(docStore.project)!;
  expect(stamp).toMatchObject({ id, name: docStore.project.nodes[id]!.name, color: '#123456' });
  expect(stamp.artwork.silhouette).toEqual([square(40)]);
  expect(parts('cutter')).toEqual([cutter]);
  expect(docStore.loadEpoch).toBe(epoch);
});

it('changes a name with its letters', () => {
  const text = { ...defaultTextSpec('Mia'), capHeightMm: 10 }, words = (r: number, capHeightMm: number): Draft => ({ artwork: { detail: [square(r)], silhouette: [square(r)], source: null, text: { ...text, capHeightMm } }, settings: { ...settings, backing: { ...settings.backing, shape: 'pill' } }, notes: [], thin: [] });
  const id = makeCookie('Mia', words(10, 10));
  changeCookie(id, words(15, 15));
  const { artwork, settings: s } = docStore.project.nodes[id] as StampNode;
  expect(artwork.text?.capHeightMm).toBe(15);
  expect(artwork.detail).toEqual([square(15)]);
  expect(s.backing.shape).toBe('pill');
});

it('goes back to a design exactly as it was opened', () => {
  const id = makeCookie('Bunny', drawing(30)), was = onlyCookie(docStore.project)!;
  changeCookie(id, { ...drawing(40), changed: { backing: { ...was.settings.backing, sizing: 'manual', widthMm: 80, heightMm: 80 } } });
  expect(onlyCookie(docStore.project)!.settings.backing).not.toEqual(was.settings.backing);
  changeCookie(id, { artwork: was.artwork, settings: was.settings, changed: { backing: was.settings.backing, recess: was.settings.recess }, notes: [], thin: [] });
  expect(onlyCookie(docStore.project)).toEqual(was);
});

it('takes another size back in one step, also when that was the size it was opened with', () => {
  const id = makeCookie('Bunny', drawing(30)), was = onlyCookie(docStore.project)!;
  changeCookie(id, drawing(40));
  const large = onlyCookie(docStore.project);
  changeCookie(id, { artwork: was.artwork, settings: was.settings, changed: { backing: was.settings.backing, recess: was.settings.recess }, notes: [], thin: [] });
  expect(onlyCookie(docStore.project)).toEqual(was);
  docStore.undo();
  expect(onlyCookie(docStore.project)).toEqual(large);
});

it('leaves designs alone that a phone cannot change', () => {
  expect(onlyCookie(createProject())).toBeNull();
  const id = makeCookie('Bunny', drawing(30));
  commands.setLocked(docStore, [id], true);
  expect(onlyCookie(docStore.project)).toBeNull();
  commands.setLocked(docStore, [id], false);
  expect(onlyCookie(docStore.project)).not.toBeNull();
  commands.addCookieSet(docStore, { name: 'Mia', artwork: { ...drawing(20).artwork, text: null } });
  expect(onlyCookie(docStore.project)).toBeNull();
});

it('tells a size that is there from one that is not', () => {
  expect([near(65, 65.004), near(65, 65.5), near(null, 65), near(null, null)]).toEqual([true, false, false, true]);
});

it('says in plain words why a cookie cannot be made', () => {
  const picture = async () => new File([], 'a');
  expect(sorry(source({ name: 'a', picture, own: true }), new Error('This file is not a picture. Choose a photo or a drawing.'))).toBe('This file is not a picture. Choose a photo or a drawing.');
  expect(sorry(source({ name: 'a', picture, own: true }), new Error('No artwork found'))).toMatch(/^We could not find a drawing/);
  expect(sorry(source({ name: 'a', picture }), new TypeError('x is undefined'))).toMatch(/^Something went wrong/);
  expect(sorry(source({ name: '☃' }), new Error('Try a name with letters or numbers.'))).toBe('Try a name with letters or numbers.');
  expect(sorry(source({ name: 'Mia' }), new TypeError('x is undefined'))).toMatch(/shorter name/);
});

it('takes back every change, but not the making of the cookie', () => {
  const id = makeCookie('Bunny', drawing(30));
  expect(canUndo()).toBe(false);
  commands.setStampSettings(docStore, id, { mirror: false });
  expect(canUndo()).toBe(true);
  docStore.undo();
  expect(canUndo()).toBe(false);
});

it('knows what a drawing was made from, also after Undo and after another command changed it', () => {
  const from = source({ name: 'Bunny', picture: async () => new File([], 'a') }), now = () => onlyCookie(docStore.project)!, want = { from, mm: 65, reading: usualReading() };
  commit(want, drawing(30), null);
  expect(madeFrom(now())).toMatchObject({ from, mm: 65 });
  commit({ ...want, mm: 80 }, drawing(40), now());
  expect(madeFrom(now())?.mm).toBe(80);
  docStore.undo();
  expect(madeFrom(now())?.mm).toBe(65);
  // A drawing that nobody told this page about: the picture it came from is still the same.
  commands.replaceStampArtwork(docStore, now().id, { detail: [square(12)], silhouette: [square(30)], source: null });
  expect(madeFrom(now())?.from).toBe(from);
  docStore.load(createProject());
  makeCookie('Other', drawing(20));
  expect(madeFrom(now())).toBeUndefined();
});

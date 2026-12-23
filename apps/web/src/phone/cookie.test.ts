import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { commands, createProject, defaultTextSpec, stampSettingsForMount, type CutterNode, type StampNode } from '@charm-studio/document';
import { docStore } from '../state/app';
import { designs } from '../state/designs';
import { useTabs } from '../state/tabs';
import { asItIs, changeCookie, makeCookie, near, onlyCookie, sorry, source, type Draft } from './cookie';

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

it('leaves one design open: the one before is in My designs', async () => {
  makeCookie('Bunny', drawing(30));
  makeCookie('Dinosaur', drawing(30));
  await vi.waitFor(() => expect(useTabs.getState().tabs.map((t) => t.name)).toEqual(['Dinosaur']));
  expect((await designs.list()).map((d) => d.name)).toContain('Bunny');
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
  changeCookie(id, asItIs(was));
  expect(onlyCookie(docStore.project)).toEqual(was);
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

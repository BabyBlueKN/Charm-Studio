/** Two designs, one file: the second never takes the file of the first without asking (brief 73, fault 3). */
import 'fake-indexeddb/auto';
import { commands, createProject, parseProject } from '@charm-studio/document';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newProject, saveProject } from './actions';
import { docStore, storage, useApp } from './app';
import { linkFile, showTab, useTabs } from './tabs';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} whenIdle() { return Promise.resolve(true); } } }));

/** The files on a pretended computer. Every choice gives a handle of its own and empties the file at once, as Chrome does. `shut`: how many times from now on no file can be written. */
const disk = new Map<string, string>();
let picks: string[] = [], picked = 0, asked: string[] = [], yes = true, shut = 0;
const handleOf = (name: string) => ({
  name, path: name,
  isSameEntry: async (o: { path?: string }) => o.path === name,
  createWritable: async () => { if (shut-- > 0) throw new Error('in use'); let text = ''; return { write: async (b: Blob) => { text = await b.text(); }, close: async () => { disk.set(name, text); } }; },
});
const nameIn = (file: string) => parseProject(disk.get(file)!).name;
const start = (name: string) => { newProject(); commands.addPrimitive(docStore, 'box'); commands.setProjectName(docStore, name); return useTabs.getState().active; };

beforeEach(() => {
  disk.clear(); picks = []; picked = 0; asked = []; yes = true; shut = 0;
  vi.stubGlobal('confirm', (text: string) => { asked.push(text); return yes; });
  vi.stubGlobal('window', { showSaveFilePicker: async () => { picked++; const name = picks.shift()!; disk.set(name, ''); return handleOf(name); } });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  docStore.load(createProject());
  linkFile(null);
  useApp.setState({ toasts: [], fileName: null });
});
afterEach(async () => { await storage.clearAutosave(); vi.unstubAllGlobals(); });

it('asks before a design takes the file of another one that is open; without a yes nothing is written', async () => {
  picks = ['cat.wcad', 'cat.wcad', 'dog.wcad'];
  const a = start('Cat');
  await saveProject();
  const b = start('Dog');
  yes = false;
  await saveProject();
  expect(asked).toEqual([expect.stringMatching(/“cat\.wcad”.*“Cat”/)]);
  expect(nameIn('cat.wcad')).toBe('Cat');
  expect(useApp.getState().dirty).toBe(true);
  // It asks for a file again the next time, and the first still has its own.
  await saveProject();
  expect([nameIn('cat.wcad'), nameIn('dog.wcad'), picked]).toEqual(['Cat', 'Dog', 3]);
  await showTab(a);
  commands.setProjectName(docStore, 'Cat 2');
  await saveProject();
  await showTab(b);
  await saveProject();
  expect([nameIn('cat.wcad'), nameIn('dog.wcad'), picked, asked.length]).toEqual(['Cat 2', 'Dog', 3, 1]);
});

it('after a yes the file is that of the second only: the first asks where to save', async () => {
  picks = ['owl.wcad', 'owl.wcad', 'owl again.wcad'];
  const a = start('Cat');
  await saveProject();
  const b = start('Dog');
  await saveProject();
  expect([nameIn('owl.wcad'), asked.length]).toEqual(['Dog', 1]);
  await showTab(a);
  // Its file is not on the computer any more: that is no saved design.
  expect(useApp.getState()).toMatchObject({ dirty: true, fileName: null });
  await saveProject();
  expect([nameIn('owl.wcad'), nameIn('owl again.wcad'), picked]).toEqual(['Dog', 'Cat', 3]);
  await showTab(b);
  await saveProject();
  expect([nameIn('owl.wcad'), picked, asked.length]).toEqual(['Dog', 3, 1]);
});

it('saving the same design under its own name again asks nothing', async () => {
  picks = ['fox.wcad', 'fox.wcad'];
  start('Cat');
  await saveProject();
  await saveProject(true);
  expect([asked, picked]).toEqual([[], 2]);
});

const said = () => useApp.getState().toasts.map((t) => t.text).join(' ');
it('without a yes the other design is written back as it is now, and is saved', async () => {
  picks = ['cat.wcad', 'cat.wcad'];
  const a = start('Cat');
  await saveProject();
  commands.setProjectName(docStore, 'Cat 2');
  start('Dog');
  yes = false;
  await saveProject();
  expect(nameIn('cat.wcad')).toBe('Cat 2');
  await showTab(a);
  expect(useApp.getState()).toMatchObject({ dirty: false, fileName: 'cat.wcad' });
});

it.each([['No', false, 9], ['Yes', true, 9]])('when the file stays empty after %s, the other design is not saved any more, and that is said', async (_, answer, times) => {
  picks = ['cat.wcad', 'cat.wcad', 'cat again.wcad'];
  const a = start('Cat');
  await saveProject();
  start('Dog');
  yes = answer; shut = times;
  await saveProject();
  expect(said()).toMatch(/“cat\.wcad” is empty now.*“Cat”/);
  expect(useApp.getState().dirty).toBe(true);
  shut = 0;
  await showTab(a);
  expect(useApp.getState()).toMatchObject({ dirty: true, fileName: null });
  await saveProject();
  expect(nameIn('cat again.wcad')).toBe('Cat');
});

it('after a yes and a write that fails the other design has its file back', async () => {
  picks = ['cat.wcad', 'cat.wcad'];
  const a = start('Cat');
  await saveProject();
  start('Dog');
  shut = 1;
  await saveProject();
  expect(nameIn('cat.wcad')).toBe('Cat');
  expect(said()).toMatch(/was not saved/);
  await showTab(a);
  expect(useApp.getState()).toMatchObject({ dirty: false, fileName: 'cat.wcad' });
});

it('a design whose own file was chosen again and could not be written is not saved any more', async () => {
  picks = ['cat.wcad', 'cat.wcad', 'cat 2.wcad'];
  start('Cat');
  await saveProject();
  shut = 1;
  await saveProject(true);
  expect([disk.get('cat.wcad'), useApp.getState().dirty]).toEqual(['', true]);
  // Another file that fails takes nothing from its own.
  await saveProject();
  expect([nameIn('cat.wcad'), useApp.getState().dirty]).toEqual(['Cat', false]);
  shut = 1;
  await saveProject(true);
  expect(useApp.getState()).toMatchObject({ dirty: false, fileName: 'cat.wcad' });
});

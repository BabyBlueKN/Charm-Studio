/** What is said when shapes are saved: words that would read backwards, and a design changed while the file was made. */
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { commands, createProject, defaultTextSpec, type CookieDesign, type StampNode } from '@charm-studio/document';

const saved = vi.hoisted(() => ({ during: null as (() => void) | null, names: [] as string[] }));
vi.mock('@charm-studio/kernel/browser', () => ({
  KernelClient: class {
    update() {}
    exportStl() { saved.during?.(); return Promise.resolve({ bytes: new Uint8Array(1), objects: 3 }); }
    exportStep() { saved.during?.(); return Promise.resolve(new Uint8Array(1)); }
  },
}));
vi.mock('@charm-studio/io', async (real) => ({ ...(await real<object>()), downloadBytes: (_: Uint8Array, name: string) => { saved.names.push(name); } }));

const { docStore, useApp } = await import('./app');
const { exportStep, exportStl, flipRight, setSelection } = await import('./actions');
const { flowIssues } = await import('./flow');
const { stampsBackwards, WORDS_BACKWARDS } = await import('./backwards');

const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });
/** A stamp with words, or with a picture only. */
const cookie = (words: boolean) => commands.addCookieSet(docStore, { name: 'Mia', artwork: { detail: [square(8)], silhouette: [square(10)], source: null, text: words ? defaultTextSpec('Mia') : null } }).stampId;
const stamp = (id: string) => docStore.project.nodes[id] as StampNode;
const flip = (id: string, mirror: boolean) => commands.setStampSettings(docStore, id, { mirror });
const last = () => useApp.getState().toasts.at(-1)!;

beforeEach(() => {
  docStore.load(createProject());
  useApp.setState({ toasts: [] });
  Object.assign(saved, { during: null, names: [] });
});

it('says it wherever a design is checked, and only of words that read backwards', () => {
  const words = cookie(true), picture = cookie(false), results = new Map([words, picture].map((id) => [id, { id, geomKey: 'g', meshKey: 'm', bounds: null, localBounds: null, volume: 1 }]));
  const said = () => flowIssues(docStore.project, results, [words, picture]).filter((i) => i.message === WORDS_BACKWARDS).map((i) => i.nodeId);
  expect(said()).toEqual([]);
  flip(words, false);
  flip(picture, false);
  expect(said()).toEqual([words]);
  // The button puts it right in one step that can be undone, and leaves the picture alone.
  flipRight([words]);
  expect([stamp(words).settings.mirror, stamp(picture).settings.mirror]).toEqual([true, false]);
  expect(said()).toEqual([]);
  docStore.undo();
  expect(said()).toEqual([words]);
});

it('knows a stamp that is mirrored itself: there the flip has to be off', () => {
  const id = cookie(true), turn = (x: boolean) => commands.setTransform(docStore, id, { ...stamp(id).transform, mirror: [x, false, false] });
  turn(true);
  expect(stampsBackwards(docStore.project)).toEqual([id]);
  flipRight([id]);
  expect(stamp(id).settings.mirror).toBe(false);
  expect(stampsBackwards(docStore.project)).toEqual([]);
  turn(false);
  expect(stampsBackwards(docStore.project)).toEqual([id]);
});

it('looks at the pieces of an edited picture, without those left out, and not at hidden stamps', () => {
  const id = cookie(false);
  flip(id, false);
  const entity = (excluded: boolean) => ({ id: 'e', treatmentId: 't', source: { origin: 'text' as const }, excluded, outer: { id: 'c', segments: square(5).outer.map((start, i) => ({ id: `s${i}`, start })) }, holes: [] });
  const design = (excluded: boolean): CookieDesign => ({ version: 1, treatments: [{ id: 't', mode: 'raised', heightMm: 3, crownMm: 1, draftDeg: 5 }], entities: [entity(excluded)] });
  const withDesign = (excluded: boolean) => ({ ...docStore.project, nodes: { ...docStore.project.nodes, [id]: { ...stamp(id), artwork: { ...stamp(id).artwork, design: design(excluded) } } } });
  expect(stampsBackwards(withDesign(false))).toEqual([id]);
  expect(stampsBackwards(withDesign(true))).toEqual([]);
  expect(stampsBackwards({ ...withDesign(false), nodes: { [id]: { ...withDesign(false).nodes[id]!, visible: false } } })).toEqual([]);
});

it.each([['STL', exportStl], ['STEP', exportStep]] as const)('never saves a %s file with words that read backwards without saying so', async (_, save) => {
  const words = cookie(true), picture = cookie(false);
  await save(false);
  expect(last().text).not.toContain('backwards');
  flip(words, false);
  await save(false);
  expect(last()).toMatchObject({ kind: 'warning', text: expect.stringContaining('backwards') });
  expect(stamp(words).settings.mirror).toBe(false);
  // Only of what is in the file.
  setSelection([picture]);
  await save(true);
  expect(last().text).not.toContain('backwards');
  useApp.getState().toasts.find((t) => t.action)!.action!.run();
  expect(stamp(words).settings.mirror).toBe(true);
});

it.each([['STL', exportStl], ['STEP', exportStep]] as const)('says that a change made while the %s file was made is not in it', async (_, save) => {
  const id = cookie(false);
  await save(false);
  expect(last()).toMatchObject({ kind: 'success', text: expect.not.stringContaining('changed') });
  saved.during = () => { saved.during = null; commands.setStampSettings(docStore, id, { backingMm: 6 }); };
  await save(false);
  expect(last()).toMatchObject({ kind: 'warning', text: expect.stringContaining('changed the design') });
  expect(saved.names).toHaveLength(2);
});

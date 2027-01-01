import { commands, createProject, DocumentStore, triangles } from '@charm-studio/document';
import { writeBinaryStl } from '@charm-studio/io';
import { loadEngine } from '@charm-studio/mesh';
import { create } from 'zustand';
import { beforeEach, expect, it, vi } from 'vitest';

// Run the workers in memory and use a single open design.
type Jobs = Record<string, (...args: unknown[]) => unknown>;
const jobs = vi.hoisted(() => ({} as Record<string, Jobs>));
vi.mock('comlink', () => ({
  expose: (api: Jobs) => { jobs[api.file ? 'shared' : api.make ? 'pegs' : 'model'] = api; },
  transfer: <T>(v: T) => v, proxy: <T>(v: T) => v,
  wrap: ({ kind }: { kind: string }) => jobs[kind],
}));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
vi.mock('./app', () => ({ docStore: new DocumentStore(createProject()), useApp: create(() => ({ selection: [] })), viewportRef: {}, toast: vi.fn() }));
vi.mock('./actions', () => ({ fitWhenReady: vi.fn() }));
vi.mock('./pages', () => ({ closePages: vi.fn() }));
vi.mock('./designs', () => ({ openedDesign: vi.fn() }));
vi.mock('./placement', () => ({ handPlaced: new Set() }));
vi.mock('./drawings', () => ({ leaveDrawing: vi.fn() }));
vi.mock('./joined', () => ({}));
vi.mock('./phoneLayout', () => ({}));
vi.mock('../printers/printers', () => ({}));
vi.mock('../printing/printing', () => ({}));
vi.mock('../split/inkChoice', () => ({ filamentsNow: async () => null }));
vi.mock('../split/side', () => ({ useSide: create(() => ({ step: 'save' })), goToStep: vi.fn() }));

vi.mock('./tabs', () => ({
  useTabs: create(() => ({ active: 1, tabs: [] })), docOfTab: () => docStore, stepsOfTab: () => docStore.steps(), showTab: async () => {}, tabOfProject: async (id: string) => id === docStore.project.id ? 1 : null,
  openProjects: () => [docStore.project], roomForDesign: vi.fn(), onlyIn: vi.fn(), ownTab: vi.fn(), ownWorkspace: vi.fn(),
  goToPlace: (tab: 'editor' | 'splitter' | 'print') => useUiMode.setState({ tab }),
}));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Worker', class {
  kind: string;
  constructor(url: URL) { this.kind = String(url).includes('shared.worker') ? 'shared' : String(url).includes('pegs.worker') ? 'pegs' : 'model'; }
  terminate(): void {}
});
await import('../split/worker');
await import('../split/pegs.worker');
await import('./shared.worker');
const { docStore, toast } = await import('./app');
const { useUiMode } = await import('./uiMode');
const { deletePart, inksOfModel, lockPart, modelLibrary, openKeptModel, partsToPrint, quiet, useModel } = await import('../split/model');
const { bringModel, goToTab, printFromEdit } = await import('../ui/AppTabs');
const { arrived, useShared } = await import('./sharedModel');
const { undoOne, redoOne } = await import('./oneUndo');
const state = useModel.getState;
const visit = async (tab: 'editor' | 'splitter') => {
  useUiMode.setState({ tab });
  await bringModel(tab, null);
  expect(toast).not.toHaveBeenCalledWith(expect.anything(), 'error', expect.anything());
};
beforeEach(async () => {
  vi.clearAllMocks();
  const { Manifold } = await loadEngine(), box = Manifold.cube([12, 12, 30]).getMesh();
  const data = writeBinaryStl([{ positions: Float32Array.from(box.vertProperties), indices: box.triVerts }]).slice().buffer;
  const flat = (part: string, z: number) => ({ part, plane: { normal: [0, 0, 1], point: [0, 0, z] }, at: null });
  const recipe = { version: 2, checked: 1, tallMm: 30, turns: 0, cuts: [flat('0', 20), flat('0.1', 10)], names: { '0.1.1': 'Bottom', '0.1.2': 'Middle', '0.2': 'Top' }, pegs: { on: false, gapMm: 0.15 } };
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ card: { name: 'Test' }, fileName: 'test.stl', data, recipe } as never);
  vi.spyOn(modelLibrary, 'keep').mockResolvedValue(true);
  await openKeptModel(crypto.randomUUID());
  await quiet();
  expect(state().now.parts).toHaveLength(3);
  await visit('editor');
  expect(docStore.project.rootIds).toHaveLength(3);
});

it('prints the edited shape after keeping the older split apart', async () => {
  const id = docStore.project.rootIds[0]!;
  docStore.transact('Mirror', (p) => { p.nodes[id]!.transform.mirror = [true, false, false]; });
  const stop = useShared.subscribe(({ ask }) => ask?.answer(false));
  await visit('splitter');
  await visit('editor');
  useModel.setState({ info: { ...state().info!, coloured: true } });

  const places: string[] = [];
  const unsub = useUiMode.subscribe(({ tab }) => places.push(tab));
  await printFromEdit();
  unsub();
  stop();
  expect(places).toEqual(['print']);
});

it('asks before opening Print from an older split and respects Cancel', async () => {
  const id = docStore.project.rootIds[0]!;
  docStore.transact('Mirror', (p) => { p.nodes[id]!.transform.mirror = [true, false, false]; });
  const stop = useShared.subscribe(({ ask }) => ask?.answer(false));
  try { await visit('splitter'); } finally { stop(); }
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal('confirm', confirm);
  goToTab('print');
  expect(useUiMode.getState().tab).toBe('splitter');
  goToTab('print');
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(useUiMode.getState().tab).toBe('print');
});

it('sends the assigned color and filament to Split without repainting the source', async () => {
  const id = docStore.project.rootIds[0]!;
  docStore.transact('Paint', (p) => {
    const n = p.nodes[id]!;
    if (n.kind !== 'mesh') throw new Error();
    p.printing.filaments.push({ id: 'a', custom: null, productId: 'a', name: 'Blue', vendor: 'Test', type: 'PLA', colourName: 'Blue', colourCode: null, hex: '#0000ff', extruder: 1 });
    n.paint = { of: '0'.repeat(triangles(n).indices.length / 3), colours: [{ hex: '#ff0000', filamentId: 'a' }] };
  });
  const file = vi.spyOn(jobs.shared!, 'file');
  const open = vi.spyOn(await import('../split/model'), 'openWith').mockResolvedValue(null);
  const stop = useShared.subscribe(({ ask }) => ask?.answer(true));
  try {
    await visit('splitter');
    expect(file.mock.results[0]?.value).toMatchObject({ inks: expect.arrayContaining([{ hex: '#0000ff', filamentId: 'a' }]) });
    expect(docStore.project.nodes[id]).toMatchObject({ paint: { colours: [{ hex: '#ff0000' }] } });
  } finally { stop(); open.mockRestore(); file.mockRestore(); }
});

it('checks the last lock before deleting any of the parts', async () => {
  await lockPart('0.1.2', true);
  const { now, past } = state();
  docStore.transact('Delete', (p) => { for (const id of p.rootIds.splice(0, 2)) delete p.nodes[id]; });
  const stop = useShared.subscribe(({ ask }) => ask?.answer(false));
  try { await visit('splitter'); } finally { stop(); }
  expect(state().now.parts.map((p) => p.key)).toEqual(['0.1.1', '0.1.2', '0.2']);
  expect(state().problem).toBe('“Middle” is locked, so nothing was changed.');
  expect(state().now).toBe(now);
  expect(state().past).toBe(past);
});

it('deletes the whole batch in one step and reopens it with the same parts', async () => {
  const { past } = state();
  docStore.transact('Delete', (p) => { for (const id of p.rootIds.splice(0, 2)) delete p.nodes[id]; });
  await visit('splitter');
  expect(state().past).toHaveLength(past.length + 1);
  expect(state().now.parts.map((p) => p.key)).toEqual(['0.2']);
  const { stepsNow, undoModel, redoModel } = await import('../split/model');
  const recipe = stepsNow().steps;
  undoModel();
  expect(state().now.parts).toHaveLength(3);
  redoModel();
  expect(state().now.parts).toHaveLength(1);
  vi.spyOn(modelLibrary, 'open').mockResolvedValue({ ...await modelLibrary.open(state().id!), recipe } as never);
  await openKeptModel(crypto.randomUUID());
  await quiet();
  expect(state().now.parts.map((p) => p.key)).toEqual(['0.2']);
  undoModel();
  expect(state().now.parts).toHaveLength(3);
});

it.each([false, true])('keeps visibility %s in step through Undo and Redo in Split', async (shown) => {
  const id = docStore.project.rootIds[0]!;
  if (shown) docStore.transact('Hide', (p) => { p.nodes[id]!.visible = false; });
  docStore.transact(shown ? 'Show' : 'Hide', (p) => { p.nodes[id]!.visible = shown; });
  await visit('splitter');
  expect(state().hidden.includes('0.1.1')).toBe(!shown);
  for (const [go, visible] of [[undoOne, !shown], [redoOne, shown]] as const) {
    go();
    await vi.waitFor(() => expect(docStore.project.nodes[id]!.visible).toBe(visible));
    await arrived();
    expect(state().hidden.includes('0.1.1')).toBe(!visible);
    await visit('editor');
    expect(docStore.project.nodes[id]!.visible).toBe(visible);
    await visit('splitter');
  }
});

it('uses the last part’s new name for Print', async () => {
  await visit('splitter');
  await deletePart('0.1.1', 'Bottom');
  expect(state().problem).toBeNull();
  await deletePart('0.1.2', 'Middle');
  expect(state().problem).toBeNull();
  await visit('editor');
  expect(docStore.project.rootIds).toHaveLength(1);
  commands.rename(docStore, docStore.project.rootIds[0]!, 'New top');
  await visit('splitter');
  const colours = (await inksOfModel(8))!.map((ink) => ink.hex);
  const print = await partsToPrint({ catalog: null, printerId: '', filaments: [], most: 8, to: colours.map((_, i) => i + 1), colours, painted: false } as never);
  expect(print?.list.map((p) => p.name)).toEqual(['New top']);
});

it('returns the full name to Edit', async () => {
  const name = 'Long '.repeat(18) + 'label', id = docStore.project.rootIds[0]!;
  commands.rename(docStore, id, name);
  await visit('splitter');
  await visit('editor');
  expect(docStore.project.nodes[id]!.name).toBe(name);
});

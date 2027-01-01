/** What a file says of itself when it is added to the list of several files. */
import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { slicerSample } from '../printing/slicerSample';
import type { ExportWorkerApi } from './worker';

let api!: ExportWorkerApi;
vi.mock('comlink', () => ({ expose: (a: ExportWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({}) }));
vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update(): void { /* none */ } } }));
vi.stubGlobal('Worker', class { terminate(): void { /* none */ } });
await import('./worker');
const { SheetList } = await import('../print/SheetList'), { NO_SHEET } = await import('../print/sheet');

it('offers to print as its designer set it, and only for a file that has settings', async () => {
  const file = (name: string, text: BlobPart): File => new File([text], name), read = (f: File) => api.sheetAdd({ id: f.name, file: f, others: [], triangles: 1e6 });
  const stl = 'solid a\nfacet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 5\nendloop\nendfacet\nendsolid a\n';
  const [project, plain] = [await read(file('boat.3mf', slicerSample() as BlobPart)), await read(file('a.stl', stl))];
  expect([project.notTaken !== undefined, plain.notTaken, plain.parts[0]!.file]).toEqual([true, undefined, undefined]);
  // An STL file does not say its unit: where it lies in its own numbers goes along.
  expect([project.box, plain.box]).toEqual([undefined, { low: [0, 0, 0], high: [20, 20, 5] }]);
  const page = (a: typeof project): string => renderToStaticMarkup(createElement(SheetList, { sheet: { ...NO_SHEET, files: [{ id: 'f', name: 'f', ...a, ...(a.notTaken !== undefined && { maker: { on: true, notTaken: a.notTaken } }) }] }, plates: 1, placeOf: () => ({ plate: 0, name: null, held: false }), open: null, onOpen: () => undefined, tall: new Set<string>(), sides: null, plateNames: null, disabled: false } as never));
  expect([page(project), page(plain)].map((t) => t.includes('Print as its designer set it'))).toEqual([true, false]);
});

async function heldShapes() {
  const { bambuCatalog: catalog } = await import('@charm-studio/catalog/bambu'), { slotFor } = await import('@charm-studio/catalog');
  const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  const filaments = basic.colours.slice(0, 2).map((c) => slotFor(basic, c)), hexes = filaments.map((f) => f.hex);
  const parts = [1, 2].map((filament) => ({ name: String(filament), filament, positions: [0, 0, 0, 20, 0, 0, 0, 20, 0, 0, 0, filament === 1 ? 10 : 40], indices: [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3] }));
  const ask = { key: 'A', plain: true };
  await api.figureLook({ ...ask, printerId: 'N2S', catalog, title: 'Shapes', filaments, parts });
  const added = api.sheetHeld({ ...ask, id: 'a', hexes })!;
  return { added, catalog, filaments, hexes };
}

it('keeps only the active color after turning and undoing', async () => {
  const { added, hexes } = await heldShapes();
  const first = added.parts[0]!, turned = api.sheetLay({ [first.id]: [1, 0, 0] }), back = api.sheetLaidBack([first.id]);
  expect([first, turned[0], back[0]].map((p) => p?.hexes)).toEqual([[hexes[0]], [hexes[0]], [hexes[0]]]);
});

it('applies hand order only to copies on the selected plate', async () => {
  const { turnKey } = await import('./sheetRuns');
  const { added, catalog, filaments, hexes } = await heldShapes();
  const items = [1, 2].flatMap((copy) => added.parts.map(({ id }) => ({ id, copy, stay: { plate: copy - 1 } })));
  const hows = Object.fromEntries(items.slice(0, 2).map((item, i) => [turnKey(item, 0, 0), { own: { print_turn: String(2 - i) } }]));
  const job = { title: 'Shapes', printerId: 'N2S', catalog, filaments, items, byColour: true, arrange: 'plates' as const,
    filamentOf: Object.fromEntries(hexes.map((h, i) => [h, i + 1])), hows };
  const { look } = (await api.sheetLook(job)).runs[0]!;
  expect(look.ok && look.objects?.map((o) => o.parts)).toEqual([[1], [0], [2], [3]]);
  const moved = items.map((item) => ({ ...item, stay: { plate: 1 - item.stay.plate } }));
  const other = (await api.sheetLook({ ...job, items: moved })).runs[0]!.look;
  expect(other.ok && other.objects?.map((o) => o.parts)).toEqual([[2], [3], [0], [1]]);
});

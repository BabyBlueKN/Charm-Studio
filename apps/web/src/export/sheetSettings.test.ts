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

it('says that the print settings of a file are not used, and only of a file that has some', async () => {
  const file = (name: string, text: BlobPart): File => new File([text], name), read = (f: File) => api.sheetAdd({ id: f.name, file: f, others: [], triangles: 1e6 });
  const stl = 'solid a\nfacet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 5\nendloop\nendfacet\nendsolid a\n';
  const [project, plain] = [await read(file('boat.3mf', slicerSample() as BlobPart)), await read(file('a.stl', stl))];
  expect([project.settings, plain.settings]).toEqual([true, undefined]);
  // An STL file does not say its unit: where it lies in its own numbers goes along.
  expect([project.box, plain.box]).toEqual([undefined, { low: [0, 0, 0], high: [20, 20, 5] }]);
  const page = (a: typeof project): string => renderToStaticMarkup(createElement(SheetList, { sheet: { ...NO_SHEET, files: [{ id: 'f', name: 'f', ...a }] }, plates: 1, placeOf: () => ({ plate: 0, name: null, held: false }), open: null, onOpen: () => undefined, tall: new Set<string>(), sides: null, plateNames: null, disabled: false } as never));
  expect([page(project), page(plain)].map((t) => t.includes('print settings and painted support are not used here'))).toEqual([true, false]);
});

import { expect, it, vi } from 'vitest';
import type { Project } from '@charm-studio/document';

vi.mock('./designShapes', () => ({
  shapesOfDesign: ({ rootIds }: Project) => {
    if (!rootIds.length) throw new Error('No parts');
    return { shapes: rootIds, nodes: rootIds, left: [], own: { all: {}, parts: {} }, spools: {} };
  },
}));
vi.mock('../export/client', () => ({
  sheetDropInWorker: vi.fn(),
  sheetShapesInWorker: ({ id, shapes }: { id: string; shapes: string[] }) => ({
    parts: shapes.map((name, i) => ({ id: id + i, name, hexes: [name === 'Bar' ? '#112233' : '#445566'] })),
  }),
}));
const { addOpenDesign, choose, setHow, giveSpool, useSheet, NO_SHEET } = await import('./sheet');
const read = (...rootIds: string[]) => addOpenDesign('Shapes', { id: 'p', rootIds, printing: {} } as Project, []);
const sheet = useSheet.getState;

it('keeps choices by part and color after a reorder and reports lost choices', async () => {
  useSheet.setState(NO_SHEET, true);
  await read('Bar', 'Ball');
  const id = sheet().files[0]!.parts[0]!.id, spool = { productId: '1', colour: 'Blue' };
  choose(id, { copies: 3 });
  setHow(id, { foot: true });
  giveSpool('#112233', spool);
  await read('Ball', 'Bar');
  const next = sheet().files[0]!.parts[1]!.id;
  expect(sheet().choices[next]?.copies).toBe(3);
  expect(sheet().hows[next]?.foot).toBe(true);
  expect(sheet().chosen['#112233']).toEqual(spool);
  await read('Ball');
  expect(sheet().problems.join(' ')).toMatch(/Bar.*copies.*foot.*#112233/);
  expect(sheet().chosen['#112233']).toBeUndefined();
});

it('names both nozzle sizes beside the printer even after another file arrives', async () => {
  useSheet.setState(NO_SHEET, true);
  await addOpenDesign('Shapes', { id: 'p', rootIds: ['Bar'], printing: { printer: {
    modelName: 'Printer', nozzles: [{ diameterMm: 0.2 }, { diameterMm: 0.4 }],
  } } } as unknown as Project, []);
  await addOpenDesign('More', { id: 'q', rootIds: ['Ball'], printing: {} } as Project, []);
  expect(sheet().files[0]!.printerNote).toMatch(/Shapes.*Printer.*0.2.*0.4.*one nozzle/);
  expect(sheet().nozzle).toBeNull();
});

it('refreshes the right design after another one was added', async () => {
  useSheet.setState(NO_SHEET, true);
  await read('Bar');
  choose(sheet().files[0]!.parts[0]!.id, { copies: 4 });
  await addOpenDesign('More', { id: 'q', rootIds: ['Bar'], printing: {} } as Project, []);
  await read('Bar');
  expect(sheet().files).toHaveLength(2);
  const bar = sheet().files.find((f) => f.name === 'Shapes')!.parts[0]!;
  expect(sheet().choices[bar.id]?.copies).toBe(4);
});

it('keeps the previous entry if the replacement fails', async () => {
  useSheet.setState(NO_SHEET, true);
  await read('Bar');
  const files = sheet().files;
  await read();
  expect(sheet().files).toEqual(files);
});

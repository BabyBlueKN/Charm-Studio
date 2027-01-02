import { expect, it, vi } from 'vitest';
import type { Project } from '@charm-studio/document';

vi.mock('./designShapes', () => ({
  shapesOfDesign: ({ rootIds, printing }: Project) => {
    if (!rootIds.length) throw new Error('No parts');
    return { shapes: rootIds, nodes: rootIds, left: [], own: { all: {}, parts: {} }, spools: {}, ...printing };
  },
}));
vi.mock('../export/client', () => ({
  sheetScaleInWorker: () => [],
  sheetDropInWorker: vi.fn(),
  sheetShapesInWorker: ({ id, shapes }: { id: string; shapes: string[] }) => ({
    heightMm: 10, parts: shapes.map((name, i) => ({ id: id + i, name, flat: false, hexes: [name === 'Bar' ? '#112233' : '#445566'] })),
  }),
}));
const { setHeight, changed, setSupport, addOpenDesign, choose, setHow, giveSpool, useSheet, NO_SHEET } = await import('./sheet');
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

it('uses changed and removed Edit settings while keeping list choices', async () => {
  useSheet.setState(NO_SHEET, true);
  const visit = (walls: string, fill: string) => addOpenDesign('Shapes', {
    id: 'p', rootIds: ['Bar'], printing: {
      own: { all: { wall_loops: walls, sparse_infill_density: fill }, parts: {} },
      spools: { '#112233': { productId: walls, colour: 'Blue' } },
    },
  } as unknown as Project, []);
  const how = () => sheet().hows[sheet().files.find((f) => f.name === 'Shapes')!.parts[0]!.id];
  await visit('3', '15%');
  setHow(sheet().files[0]!.parts[0]!.id, { foot: true });
  await addOpenDesign('More', { id: 'q', rootIds: ['Bar'], printing: {} } as Project, []);
  await visit('5', '40%');
  expect(how()).toMatchObject({ walls: 5, own: { sparse_infill_density: '40%' }, foot: true });
  expect(sheet().chosen['#112233']?.productId).toBe('5');
  await read('Bar');
  expect(how()).toEqual({ foot: true });
  expect(sheet().chosen).toEqual({});
  expect(sheet().problems.join(' ')).toContain('was changed in Edit, so it was taken again');
});

it('keeps settings off across visits and names each removal that conflicts with Edit', async () => {
  useSheet.setState(NO_SHEET, true);
  const visit = (walls: string, fill: string) => addOpenDesign('Shapes', {
    id: 'p', rootIds: ['Bar'], printing: { own: { all: { wall_loops: walls, sparse_infill_density: fill, layer_height: '0.2' }, parts: {} } },
  } as unknown as Project, []);
  const id = () => sheet().files[0]!.parts[0]!.id;
  await visit('3', '15%');
  setHow(id(), { walls: undefined, own: { layer_height: '0.2' } });
  await visit('3', '15%');
  expect(sheet().hows[id()]).toEqual({ own: { layer_height: '0.2' } });
  expect(sheet().problems.join(' ')).not.toContain('could not keep');
  await visit('5', '40%');
  expect(sheet().hows[id()]).toEqual({ walls: 5, own: { sparse_infill_density: '40%', layer_height: '0.2' } });
  expect(sheet().problems.join(' ')).toMatch(/Bar.*walls.*filling/i);
});

it('releases automatic support exclusions and names lost choices', async () => {
  useSheet.setState({ ...NO_SHEET, support: true, fileSupport: [] }, true);
  await read('Bar');
  const file = sheet().files[0]!, part = file.parts[0]!, key = part.id + ' 1';
  await setHeight(file.id, 20);
  changed([{ ...part, flat: true, support: { here: true, turned: false, times: 1 } }]);
  useSheet.setState({ sent: { [part.id]: 1 }, held: new Set([key]), stays: { [key]: { plate: 1 } } });
  await read('Bar');
  setSupport(true);
  expect(sheet().hows[sheet().files[0]!.parts[0]!.id]?.support).toBeUndefined();
  for (const word of ['plate', 'hold', 'printer', 'turn', 'painted support', 'height']) expect(sheet().problems.join(' ')).toContain(word);
});

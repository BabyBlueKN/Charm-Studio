import { expect, it, vi } from 'vitest';

vi.mock('../export/client', () => ({ paintAreaInWorker: vi.fn(), paintStrokeInWorker: vi.fn() }));
const { paintAreaInWorker, paintStrokeInWorker } = await import('../export/client');
const { strokesOf } = await import('./strokes');

it('paints with the brush of the moment of the click, however long that has to wait', () => {
  const waits: (() => unknown)[] = [];
  let brush = { how: 'none' as 'none' | 'here' | 'off', wide: 8 };
  const on = strokesOf(() => brush, (does) => { waits.push(does); });
  on.area([0, 0, 9], [0, 0, -1]);
  on.stroke([0, 0, 9], [[0, 0, -1]]);
  // Another brush is chosen before their turn comes.
  brush = { how: 'here', wide: 20 };
  on.area([0, 0, 9], [0, 0, -1]);
  for (const does of waits) does();
  expect(vi.mocked(paintAreaInWorker).mock.calls.map((c) => c[2])).toEqual(['none', 'here']);
  expect(vi.mocked(paintStrokeInWorker).mock.calls[0]!.slice(2)).toEqual([4, 'none']);
});

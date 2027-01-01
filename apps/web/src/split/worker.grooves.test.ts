/** Give each area its own color, in the worker's own code: a file without colors is painted by its grooves, shown, counted and saved in those filaments. */
import { beforeAll, expect, it, vi } from 'vitest';
import { groovedFigure } from '../../../../packages/mesh/test/groovedFigure';
import type { HandNow } from './handPaint';
import type { ModelWorkerApi } from './worker';

let api!: ModelWorkerApi;
vi.stubGlobal('Worker', class { terminate(): void { /* none */ } });
vi.mock('comlink', () => ({ expose: (a: ModelWorkerApi) => { api = a; }, transfer: <T>(v: T) => v, proxy: <T>(v: T) => v, wrap: () => ({}) }));
vi.mock('manifold-3d/manifold.wasm?url', () => ({ default: undefined }));
await import('./worker');

const pool = ['#d9d2c5', '#cc0000', '#0033cc', '#118833', '#ffcc00', '#7a2f8f', '#111111', '#ff8800', '#00aacc', '#884422'].map((hex, i) => ({ productId: 'p', colour: `Color ${i}`, hex }));
beforeAll(async () => {
  const { mesh: m } = groovedFigure(), v: string[] = [], f: string[] = [];
  for (let i = 0; i < m.positions.length; i += 3) v.push(`v ${m.positions[i]} ${m.positions[i + 2]} ${-m.positions[i + 1]!}`);
  for (let t = 0; t < m.indices.length; t += 3) f.push(`f ${m.indices[t]! + 1} ${m.indices[t + 1]! + 1} ${m.indices[t + 2]! + 1}`);
  await api.open('egg.obj', new TextEncoder().encode([...v, ...f].join('\n')).buffer as ArrayBuffer);
  api.settle(1, 1);
  await api.check();
}, 60_000);

it('gives a plain figure filaments that are counted, shown and saved', async () => {
  // Without colors it prints in one filament, gray, until it is painted.
  expect(await api.inks(['0'], 12)).toEqual([{ hex: '#cccccc', share: 1, parts: { 0: 1 } }]);
  const r = api.grooveColours('0', { count: null, evenMm: 1, pool })!;
  expect(r.count).toBeGreaterThanOrEqual(6);
  expect(r.most).toBeGreaterThanOrEqual(r.count);
  expect(r.hand.coats).toHaveLength(r.count);
  // The body, which the areas came off, has the first one.
  expect(r.hand.coats[0]!.colour).toBe('Color 0');
  const hand: HandNow = { 0: [{ key: '0', paint: r.hand }] }, inks = (await api.inks(['0'], 12, hand))!, painted = inks.filter((i) => i.share > 0);
  expect(painted).toHaveLength(r.count);
  expect(painted.reduce((n, i) => n + i.share, 0)).toBeCloseTo(1, 3);
  const colours = inks.map((i) => i.hex), look = await api.paintLook(['0'], false, 12, colours.map((_, i) => i + 1), colours, true, hand, null);
  expect(new Set(look.parts[0]!.of).size).toBe(r.count);
  // In the file for the slicer all of them are there, each on its own triangles; the finest edges may take the filament beside them.
  const saved = (await api.painted([{ key: '0', name: 'egg' }], false, 12, colours.map((_, i) => i + 1), colours, true, hand))[0]!;
  expect(new Set(saved.paint).size).toBe(r.count);
}, 60_000);
it('has fewer areas when that is asked for, in the same filaments', () => {
  const all = api.grooveColours('0', { count: null, evenMm: 0, pool })!, few = api.grooveColours('0', { count: 3, evenMm: 0, pool })!;
  expect(few.count).toBe(3);
  expect(all.hand.coats.map((c) => c.colour)).toEqual(expect.arrayContaining(few.hand.coats.map((c) => c.colour)));
}, 60_000);

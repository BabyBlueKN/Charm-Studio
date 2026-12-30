/** The picture, the figures and the shares of a figure are asked for with the same job as its file. */
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';

// The choices of the page come with the app, which starts its workers: none is asked anything here.
vi.hoisted(() => { globalThis.Worker = class { addEventListener() {} postMessage() {} terminate() {} } as unknown as typeof Worker; });

import type { FigureLook } from '../export/shownPart';
import type { PrintJob } from '../split/model';
import { whyWords } from './HoldCheck';
import { platesOf, wayOf } from './useSplitPlates';

it('takes the places of the purge pieces along, in the order of the parts', () => {
  const job = { catalog: {}, printerId: 'N2S', filaments: [], painted: true, purgeMm3: 90, pieceAt: { b: [3, 4] } } as unknown as PrintJob;
  expect(wayOf(job, '7', ['a', 'b'])).toMatchObject({ key: '7', plain: false, spots: [undefined, [3, 4]], inTurn: true, purgeMm3: 90 });
});
it('leaves out what is printed already, and the loose pegs unless they are asked for, by their place among the parts', () => {
  const job = (leave: PrintJob['leave']) => ({ catalog: {}, printerId: 'N2S', filaments: [], byColour: true, leave }) as unknown as PrintJob;
  expect(wayOf(job({ keys: ['b', 'gone'], pegs: true }), '7', ['a', 'b', 'c'])).toMatchObject({ byColour: true, plain: true, skip: [1, 3] });
  expect(wayOf(job({ keys: [], pegs: false }), '7', ['a', 'b', 'c'])).not.toHaveProperty('skip');
});
it('takes along where parts stay, the loose pegs after the parts', () => {
  const job = { catalog: {}, printerId: 'N2S', filaments: [], byColour: true, stays: { b: { plate: 1, by: 'plate' }, 'loose pegs': { plate: 0 } } } as unknown as PrintJob;
  expect(wayOf(job, '7', ['a', 'b']).stays).toEqual([undefined, { plate: 1, by: 'plate' }, { plate: 0 }]);
});
it('names the parts of a share by their place among all parts', () => {
  const shape = { positions: new Float32Array([0, 0, 2]), normals: new Float32Array(3), indices: new Uint32Array(0), cut: { positions: new Float32Array(0), indices: new Uint32Array(0) } };
  const look = { ok: true, issues: [], plates: [[1]], parts: [{ name: 'B', plate: 0, by: [1, 2, 0], shape, tint: '#ffffff' }], blocks: [], posts: [], feet: [], holds: [], cradles: [], tiny: [], given: [1] } as unknown as FigureLook & { ok: true };
  expect(platesOf(look, { keys: ['a', 'b'], hexes: ['#ffffff'], places: {}, widthMm: 256, depthMm: 256, only: [1] }).plates[0]!.parts).toMatchObject([{ id: '1', name: 'B', at: [1, 2, -2] }]);
});
it('says why a part may come off, in plain words', () => {
  const hold = { areaMm2: 36, heightMm: 60, places: 1, lever: 10, need: 'foot', has: { brimMm: 0, foot: false }, fine: false } as const;
  expect(whyWords({ name: 'Post', hold })).toBe('Post: 60 mm tall, on about 6 mm of width under its weight.');
  expect(whyWords({ name: 'Arm', hold: { ...hold, lever: 60 } })).toBe('Arm: 60 mm tall, and its weight is not over what it stands on.');
});

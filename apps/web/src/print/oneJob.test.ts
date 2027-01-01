/** The picture, the figures and the shares of a figure are asked for with the same job as its file. */
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';

// The choices of the page come with the app, which starts its workers: none is asked anything here.
vi.hoisted(() => { globalThis.Worker = class { addEventListener() {} postMessage() {} terminate() {} } as unknown as typeof Worker; });

import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { buildFigureProject, type FigurePart } from '@charm-studio/bambu3mf';
import { shownPart, type FigureLook } from '../export/shownPart';
import type { PrintJob } from '../split/model';
import { whyWords } from './HoldCheck';
import { lookParts } from './plates';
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
  // The tines of the fins it stands on go all the way to the check of its layers, and a part without fins has none.
  const tines = { layerMm: 0.2, wideMm: 0.6, holds: true, list: [{ from: [3, 1], at: [2, 1], topMm: 4, layers: 2 }] }, of = (l: FigureLook & { ok: true }) => lookParts(platesOf(l, { keys: ['a'], hexes: ['#ffffff'], places: {}, widthMm: 256, depthMm: 256 }).plates[0]!, { widthMm: 256, depthMm: 256 })[0]!;
  expect(of({ ...look, tines: [tines] } as unknown as FigureLook & { ok: true })).toMatchObject({ tines, by: [129, 130, -2] });
  expect(of(look).tines).toBeUndefined();
});
it('shows each plate, its purge pieces and its posts in the colors of the file, where not every filament is used', () => {
  const basic = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 5).map((c) => slotFor(basic, c)), hexes = filaments.map((f) => f.hex);
  const faces = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], box = (a: number, b: number) => [a, 0, 0, b, 0, 0, b, 20, 0, a, 20, 0, a, 0, 20, b, 0, 20, b, 20, 20, a, 20, 20];
  // Two halves beside each other, each in its own filament.
  const parts: FigurePart[] = ['A', 'B'].map((name) => ({ name, filament: 2, positions: [...box(0, 10), ...box(10, 20)], indices: [...faces, ...faces.map((v) => v + 8)], paint: new Uint8Array(24).fill(4, 12), support: false })), r = buildFigureProject({ title: '', catalog: bambuCatalog, presets: bambuPresets, printerId: 'N2S', filaments, parts, inTurn: true, purgeMm3: 90, layoutOnly: true });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join());
  const { plates, places, given, blocks = [], posts = [], feet = [] } = r, look = { ok: true, issues: [], plates, given, blocks, posts, feet, parts: parts.map((p, i) => ({ name: p.name, ...places![i]!, ...shownPart(p, hexes) })), holds: [], cradles: [] } as unknown as FigureLook & { ok: true };
  expect([given, plates, blocks.length]).toEqual([[2, 4], [[1, 2]], 2]);
  const { plates: [plate] } = platesOf(look, { keys: ['a', 'b'], hexes, places: {}, widthMm: 256, depthMm: 256 }), theirs = [hexes[1], hexes[3]];
  expect(plate).toMatchObject({ colours: theirs, uses: [1, 2] });
  const piece = plate!.pieces![0]!, seen = piece.shape.colours!, of = (h: string): string => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)).join(), all = new Set(Array.from({ length: seen.length / 3 }, (_, i) => [...seen.slice(3 * i, 3 * i + 3)].join()));
  expect([...all].sort()).toEqual(theirs.map((h) => of(h!)).sort());
});
it('hands the joined foot of a part to the check of its layers as what holds it, and the smooth support below it as what does not', () => {
  const basic = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [slotFor(basic, basic.colours[0]!)], hexes = filaments.map((f) => f.hex), faces = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  // A post 4 mm wide and 40 mm high with a plate 20 mm wide on top of it.
  const box = (a: number, b: number, lo: number, hi: number) => [a, a, lo, b, a, lo, b, b, lo, a, b, lo, a, a, hi, b, a, hi, b, b, hi, a, b, hi], part: FigurePart = { name: 'A', filament: 1, positions: [...box(8, 12, 0, 40), ...box(0, 20, 39, 44)], indices: [...faces, ...faces.map((v) => v + 8)], noSlicer: true };
  const own = (joined_foot: '0' | '1') => {
    const r = buildFigureProject({ title: '', catalog: bambuCatalog, presets: bambuPresets, printerId: 'N2S', filaments, parts: [{ ...part, own: { joined_foot } }], layoutOnly: true });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join());
    const { plates, places, given, blocks = [], posts = [], feet = [] } = r, look = { ok: true, issues: [], plates, given, blocks, posts, feet, parts: [{ name: 'A', ...places![0]!, ...shownPart(part, hexes) }], holds: [], cradles: [] } as unknown as FigureLook & { ok: true };
    return lookParts(platesOf(look, { keys: ['a'], hexes, places: {}, widthMm: 256, depthMm: 256 }).plates[0]!, { widthMm: 256, depthMm: 256 })[0]!.own!;
  }, highest = ({ positions, indices }: ReturnType<typeof own>, from: number): number => Math.max(...Array.from(indices.slice(from), (i) => positions[3 * i + 2]!));
  const without = own('0'), withIt = own('1');
  expect(without.holds ?? 0).toBe(0);
  expect(highest(without, 0)).toBeGreaterThan(30);
  // Only the foot, which is low and comes last.
  expect(withIt.holds).toBeGreaterThan(0);
  expect(withIt.holds).toBeLessThan(withIt.indices.length);
  expect(highest(withIt, withIt.indices.length - withIt.holds!)).toBeLessThan(2);
});
it('says why a part may come off, in plain words', () => {
  const hold = { areaMm2: 36, heightMm: 60, places: 1, lever: 10, need: 'foot', has: { brimMm: 0, foot: false }, fine: false } as const;
  expect(whyWords({ name: 'Post', hold })).toBe('Post: 60 mm tall, on about 6 mm of width under its weight.');
  expect(whyWords({ name: 'Arm', hold: { ...hold, lever: 60 } })).toBe('Arm: 60 mm tall, and its weight is not over what it stands on.');
});

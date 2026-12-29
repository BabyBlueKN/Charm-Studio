import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LAYER_LIMITS, readLayers } from '@charm-studio/bambu3mf/layers';
import type { Made } from '../printing/madeFiles';
import { sampleCode } from '../printing/layersSample';
import { showPlate } from '../printing/shownLayers';
import type { SliceTools } from '../printing/sliceClient';
import { flushedPairs, forgetLayers, gramWords, progressWords, PROBLEM_WORDS, sameOf, showLayers, slicedOf, stopLayers, thrownList, timeWords, useLayers, type LayersSource } from './layers';

const plate = showPlate(readLayers(new TextEncoder().encode(sampleCode({ layers: 3 })), LAYER_LIMITS)), JOB = 'b'.repeat(32);
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
/** A server that slices at once, `plates` for each project; or says `state`. */
function tools(plates: number, state?: object): SliceTools & { sent: Uint8Array[] } {
  const sent: Uint8Array[] = [];
  return { sent, pauseMs: 1, read: () => Promise.resolve(plate), fetch: ((url: string, init: RequestInit = {}) => {
    if (url === '/__charm_status') return Promise.resolve(json({ slicer: true }));
    if (init.method === 'POST') { if (init.body) sent.push(init.body as Uint8Array); return Promise.resolve(json({ job: JOB }, 202)); }
    return Promise.resolve(json(state ?? { state: 'done', of: plates, plates: Array.from({ length: plates }, (_, k) => ({ plate: k + 1 })) }));
  }) as typeof fetch };
}
const made = (...files: Made['files']): Made => ({ files, told: vi.fn() }), bytes = new Uint8Array([1, 2, 3]);
const source = (o: Partial<LayersSource> = {}): LayersSource => ({ subject: 'a', of: [1], make: () => Promise.resolve(made({ file: 'x.3mf', bytes })), plates: [{ key: 'p1', plate: 1 }, { key: 'p2', plate: 2 }], ...o });
beforeEach(() => { forgetLayers(); useLayers.setState({ there: true }); });

describe('showLayers', () => {
  it('slices the very bytes that are kept for saving, and gives each plate of the page its layers', async () => {
    const t = tools(2), file = made({ file: 'x.3mf', bytes });
    await showLayers(source({ make: () => Promise.resolve(file) }), t);
    const { kept, run, open } = useLayers.getState();
    expect([[...kept!.plates.keys()], run, open]).toEqual([['p1', 'p2'], null, true]);
    expect(t.sent[0]).toBe(bytes);
    expect(kept!.made).toBe(file);
    expect(file.told).not.toHaveBeenCalled();
  });
  it('weighs each filament for the Inventory: the slicer takes the place of the estimate, of all plates of the file', async () => {
    const of = { productId: null, vendor: 'Example', name: 'PLA', colourName: 'Blue', hex: '#1F79E5' }, uses = plate.filaments.map(() => ({ of, grams: 999 })), one = (at: number) => plate.filaments.reduce((n, f) => (f.at === at ? n + f.grams : n), 0);
    await showLayers(source({ make: () => Promise.resolve(made({ file: 'x.3mf', bytes, job: { subject: 'a', name: 'A', about: true, uses } })) }), tools(2));
    const job = useLayers.getState().kept!.made.files[0]!.job!;
    expect(job.about).toBe(false);
    expect(one(0)).toBeGreaterThan(0);
    expect(job.uses.map((u) => u.grams)).toEqual(uses.map((_, i) => expect.closeTo(2 * one(i), 6)));
  });
  it('slices stamps and cutters apart one after the other', async () => {
    const t = tools(1);
    await showLayers(source({ make: () => Promise.resolve(made({ file: 's.3mf', bytes, side: 'stamps' }, { file: 'c.3mf', bytes, side: 'cutters' })), plates: [{ key: 's', plate: 1, side: 'stamps' }, { key: 'c', plate: 1, side: 'cutters' }] }), t);
    expect([t.sent.length, [...useLayers.getState().kept!.plates.keys()]]).toEqual([2, ['s', 'c']]);
  });
  it('two printers: a file for each, both with a plate 1; to be saved, the page stays as it is', async () => {
    const t = tools(1), end = await showLayers(source({ make: () => Promise.resolve(made({ file: 'a.3mf', bytes }, { file: 'b.3mf', bytes })), plates: [{ key: '0 0', plate: 1, file: 0 }, { key: '1 0', plate: 1, file: 1 }] }), t, true), { kept, open } = useLayers.getState();
    expect([end, t.sent.length, [...kept!.plates.keys()], open]).toEqual(['done', 2, ['0 0', '1 0'], false]);
  });
  it('says how it ended', async () => {
    const going = showLayers(source(), tools(1, { state: 'slicing', of: 1, plates: [] }));
    await vi.waitFor(() => expect(useLayers.getState().run).toMatchObject({ all: 2 }));
    expect(await showLayers(source(), tools(1))).toBe('busy');
    stopLayers();
    expect(await going).toBe('stopped');
    expect(await showLayers(source({ make: () => Promise.resolve(null) }), tools(1))).toBe('nothing');
    expect(await showLayers(source(), tools(1, { state: 'failed', why: 'too-long' }))).toBe('too-long');
    expect(await showLayers(source(), { ...tools(1), fetch: (() => Promise.resolve(json({}))) as typeof fetch })).toBe('not-there');
  });
  it('keeps nothing when it is stopped, when the file cannot be made, or when it goes wrong', async () => {
    const going = showLayers(source(), tools(1, { state: 'slicing', of: 2, plates: [{ plate: 1 }] }));
    await vi.waitFor(() => expect(useLayers.getState().run).toMatchObject({ ready: 1, all: 2, says: expect.stringContaining('1 of 2 plates') }));
    stopLayers();
    await going;
    expect(useLayers.getState()).toMatchObject({ run: null, kept: null, problem: null });
    await showLayers(source({ make: () => Promise.resolve(null) }), tools(1));
    expect(useLayers.getState()).toMatchObject({ run: null, kept: null, problem: null });
    await showLayers(source({ make: () => Promise.reject(new Error('no')) }), tools(1));
    expect(useLayers.getState().problem).toBe(PROBLEM_WORDS.failed);
    await showLayers(source(), tools(1, { state: 'failed', why: 'not-sliced' }));
    expect(useLayers.getState()).toMatchObject({ run: null, kept: null, problem: PROBLEM_WORDS['not-sliced'] });
  });
  it('is not there any more when the server says so', async () => {
    await showLayers(source(), { ...tools(1), fetch: (() => Promise.resolve(json({}))) as typeof fetch });
    expect(useLayers.getState()).toMatchObject({ there: false, run: null, problem: null });
  });
});

describe('in words', () => {
  it('says between which colours most is flushed, all changes together', () => {
    const [a, b] = plate.filaments, changing = { ...plate.changing, flushes: [{ from: 0, to: 1, count: 10, grams: 0.8 }, { from: 1, to: 0, count: 1, grams: 0.1 }, { from: 1, to: 2, count: 1, grams: 0.01 }] };
    expect(flushedPairs({ ...plate, changing }, new Map([[a!.colour.toUpperCase(), 'Black'], [b!.colour.toUpperCase(), 'Green']]))).toEqual([{ grams: 8, what: 'Black to Green, 10 times' }, { grams: 0.1, what: 'Green to Black, once' }]);
    expect(flushedPairs({ ...plate, changing }, new Map())[0]!.what).toBe('Filament 1 to Filament 2, 10 times');
  });
  it('says time, grams and what is thrown away', () => {
    expect([timeWords(43_740), timeWords(3600), timeWords(20), timeWords(3599)]).toEqual(['12 h 9 min', '1 h', '1 min', '1 h']);
    expect([gramWords(125.6), gramWords(4.66), gramWords(0), gramWords(9.96)]).toEqual(['126 g', '4.7 g', '0 g', '10 g']);
    expect(thrownList({ flushed: 3, tower: 5, piece: 0, support: 0.01, brim: 0.3 }).map((l) => l.what)).toEqual(['tower for the changes', 'flushed at filament changes', 'brim']);
  });
  it('says how far it is', () => {
    expect(progressWords({ state: 'slicing', ready: 0, of: 0 }, 3)).toContain('opening');
    expect(progressWords({ state: 'slicing', ready: 2, of: 3 }, 3)).toContain('2 of 3 plates done');
    expect(progressWords({ state: 'slicing', ready: 0, of: 1 }, 1)).toBe('Bambu Studio is working out the layers…');
  });
  it('compares what the layers are of', () => {
    // A part put in one colour, with the same filaments as before: other layers.
    const model = { now: {}, pegs: {}, hollow: {}, lay: {}, names: {}, name: 'm', tidyColours: { on: true, one: [] } } as never as Parameters<typeof slicedOf>[0];
    expect([sameOf(slicedOf(model), slicedOf(model)), sameOf(slicedOf(model), slicedOf({ ...model, tidyColours: { on: true, one: ['0.1'] } }))]).toEqual([true, false]);
    expect([sameOf([1, 'a'], [1, 'a']), sameOf([1], [1, 2]), sameOf([1], undefined)]).toEqual([true, false, false]);
  });
});

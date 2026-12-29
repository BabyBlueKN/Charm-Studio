import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { LayersError } from '@charm-studio/bambu3mf/layers';
import { readPlate } from './readPlate';
import { showPlate, type ShownPlate } from './shownLayers';
import { MOST_PROJECT, sliceProject, slicerThere, SLICER_AT, type SliceState, type SliceTools } from './sliceClient';

const JOB = 'a'.repeat(32), PROJECT = new Uint8Array([1, 2, 3]);
/** A small plate, written the way Bambu Studio writes. */
const CODE = '; BambuStudio 02.09.02.65\n; total layer number: 1\n; filament_colour = #FF0000\n; EXECUTABLE_BLOCK_START\nM83\n; CHANGE_LAYER\n; Z_HEIGHT: 0.2\n; LAYER_HEIGHT: 0.2\n; FEATURE: Outer wall\n; LINE_WIDTH: 0.42\nG1 X10 Y10 F6000\nG1 X20 Y10 E.4\nG1 X20 Y20 E.4\n';
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
/** Stands in for the server: says these states in turn, the last one again and again. */
function server(states: object[], { there = true, post = json({ job: JOB }, 202) }: { there?: boolean; post?: Response } = {}) {
  const asked: string[] = [];
  const fetch = ((url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET', path = new URL(url, 'http://x').pathname;
    asked.push(`${method} ${path.replace(JOB, 'JOB')}`);
    if (path === '/__charm_status') return Promise.resolve(json(there ? { slicer: true } : {}));
    if ((init.headers as Record<string, string>)['X-Charm-Slicer'] !== '1') return Promise.resolve(json({ error: 'not-allowed' }, 403));
    if (method === 'POST') return Promise.resolve(path === SLICER_AT ? post : json({ state: 'stopped' }));
    if (path.endsWith('/1')) return Promise.resolve(new Response(CODE, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(CODE.length) } }));
    const s = states.length > 1 ? states.shift()! : states[0]!;
    return s instanceof Error ? Promise.reject(s) : Promise.resolve(json(s));
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}
async function run(states: object[], how: Parameters<typeof server>[1] = {}, stopAt?: SliceState['state'], tools: SliceTools = {}) {
  const s = server(states, how), told: SliceState[] = [], stop = new AbortController();
  const last = await sliceProject(PROJECT, (t) => { told.push(t); if (t.state === stopAt) stop.abort(); }, stop.signal, { fetch: s.fetch, pauseMs: 1, read: async (url) => showPlate(await readPlate(url, { 'X-Charm-Slicer': '1' }, s.fetch)), ...tools });
  expect(told.at(-1)).toBe(last);
  return { last, told: told.map((t) => t.state), all: told, asked: s.asked };
}

describe('sliceProject', () => {
  it('waits, tells how far it is, and gives the lines of each plate', async () => {
    const plates = [{ plate: 1, bytes: CODE.length }], { last, all, asked } = await run([{ state: 'waiting' }, { state: 'slicing', of: 0, plates: [] }, { state: 'slicing', of: 1, plates: [] }, { state: 'slicing', of: 1, plates: [] }, { state: 'done', of: 1, plates }]);
    expect(all.slice(0, -1)).toEqual([{ state: 'waiting' }, { state: 'waiting' }, { state: 'slicing', ready: 0, of: 0 }, { state: 'slicing', ready: 0, of: 1 }, { state: 'reading', ready: 0, of: 1 }]);
    const sliced: ShownPlate = (last as Extract<SliceState, { state: 'done' }>).plates[0]!.sliced;
    expect([sliced.count, sliced.layers.length, sliced.filaments[0]!.colour, [...sliced.lines.xy.slice(0, 4)]]).toEqual([2, 1, '#FF0000', [10, 10, 20, 10]]);
    // What has been fetched is thrown away there.
    expect(asked.slice(-2)).toEqual([`GET ${SLICER_AT}/JOB/1`, `POST ${SLICER_AT}/JOB/stop`]);
  });

  it('says that it is not there, and sends nothing', async () => {
    const { told, asked } = await run([], { there: false });
    expect([told, asked]).toEqual([['not-there'], ['GET /__charm_status']]);
    expect((await run([], { post: json({ error: 'no-slicer' }, 503) })).last).toEqual({ state: 'not-there' });
    const large = server([]);
    expect(await sliceProject(new Uint8Array(MOST_PROJECT + 1), () => undefined, new AbortController().signal, { fetch: large.fetch })).toEqual({ state: 'failed', why: 'too-big' });
    expect(large.asked).toEqual([]);
    expect(await slicerThere(() => Promise.reject(new Error('offline')))).toBe(false);
  });

  it('stops there too, whenever it is stopped', async () => {
    for (const at of ['waiting', 'slicing'] as const) {
      const { last, asked } = await run([{ state: 'slicing', of: 1, plates: [] }], {}, at);
      expect(last).toEqual({ state: 'stopped' });
      expect(asked.at(-1)).toBe(`POST ${SLICER_AT}/JOB/stop`);
    }
  });

  it('gives a word for what went wrong, and none that it does not know', async () => {
    expect((await run([{ state: 'failed', why: 'starts-programs' }])).last).toEqual({ state: 'failed', why: 'starts-programs' });
    expect((await run([{ state: 'failed', why: 'C:\\secret' }])).last).toEqual({ state: 'failed', why: 'failed' });
    expect((await run([], { post: json({ error: 'busy' }, 429) })).last).toEqual({ state: 'failed', why: 'busy' });
    expect((await run([], { post: json({ job: '../x' }, 202) })).last).toEqual({ state: 'failed', why: 'failed' });
  });

  it('says when there is more than can be shown, on one plate or on all together', async () => {
    const done = [{ state: 'done', of: 1, plates: [{ plate: 1, bytes: 1 }] }];
    expect((await run([...done], {}, undefined, { read: () => Promise.reject(new LayersError('too-large', 'x')) })).last).toEqual({ state: 'failed', why: 'too-much' });
    expect((await run([...done], {}, undefined, { mostLines: 1 })).last).toEqual({ state: 'failed', why: 'too-much' });
    expect((await run([...done], {}, undefined, { read: () => Promise.reject(new LayersError('broken', 'x')) })).last).toEqual({ state: 'failed', why: 'failed' });
  });

  it('hands the reader the purge pieces of its own plate', async () => {
    const piece = { x0: 1, y0: 1, x1: 2, y1: 2 }, got: unknown[] = [];
    await run([{ state: 'done', of: 1, plates: [{ plate: 1, bytes: 1 }] }], {}, undefined, { pieces: [{ ...piece, plate: 0 }, { ...piece, plate: 1 }], read: (_, __, p) => { got.push(...p); return Promise.reject(new Error('enough')); } });
    expect(got).toEqual([{ ...piece, plate: 0 }]);
  });

  it('hands the reader the names of the objects in the file by their labels, and none for a file without', async () => {
    const got: unknown[] = [], read: SliceTools['read'] = (...[, , , , , labels]) => { got.push(labels); return Promise.reject(new Error('enough')); };
    const project = zipSync({ 'Metadata/model_settings.config': strToU8('<config><object id="2"><metadata key="name" value="Chest"/></object><plate><model_instance><metadata key="object_id" value="2"/><metadata key="identify_id" value="1001"/></model_instance></plate></config>') });
    for (const bytes of [project as Uint8Array<ArrayBuffer>, PROJECT]) await sliceProject(bytes, () => undefined, new AbortController().signal, { fetch: server([{ state: 'done', of: 1, plates: [{ plate: 1, bytes: 1 }] }]).fetch, pauseMs: 1, read });
    expect(got).toEqual([new Map([[1001, ['Chest']]]), new Map()]);
  });

  it('forgives a connection that is gone for a moment, not for long', async () => {
    const gone = new Error('offline');
    expect((await run([gone, gone, { state: 'stopped' }])).last).toEqual({ state: 'stopped' });
    expect((await run([gone])).last).toEqual({ state: 'failed', why: 'failed' });
  });
});

describe('readPlate', () => {
  const from = (r: Response, most?: number) => readPlate('http://x/1', {}, () => Promise.resolve(r), most);
  const type = { 'content-type': 'application/octet-stream' };
  it('refuses a page, a mistake, half a file and one that is too large', async () => {
    await expect(from(new Response(CODE, { headers: { 'content-type': 'text/html' } }))).rejects.toThrow('fetched');
    await expect(from(new Response(CODE, { status: 404, headers: type }))).rejects.toThrow('fetched');
    await expect(from(new Response(CODE.slice(0, 200), { headers: { ...type, 'content-length': String(CODE.length) } }))).rejects.toMatchObject({ code: 'broken' });
    await expect(from(new Response(CODE, { headers: { ...type, 'content-length': String(CODE.length) } }), 100)).rejects.toMatchObject({ code: 'too-large' });
  });
});

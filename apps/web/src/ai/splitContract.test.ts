import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { splitterBridge } from '../../splitterBridge';
import { checkArgs, shopLink } from './splitContract';

describe('what an assistant may send', () => {
  it('takes what fits the schema', () => {
    expect(checkArgs('splitter_step', { step: 'choose', at: [{ picture: 1, x: 0.5, y: 0.25 }] })).toMatchObject({ step: 'choose' });
    expect(checkArgs('splitter_step', { step: 'join', part: '0.1', to: '0.2', connector: 'magnet', acrossMm: 5, thickMm: 2, magnets: 'two' })).toMatchObject({ connector: 'magnet' });
    expect(checkArgs('splitter_step', { step: 'join', part: '0.1', to: '0.2', connector: 'ball', ballMm: 6, tight: 2 })).toMatchObject({ connector: 'ball', ballMm: 6, tight: 2 });
    expect(checkArgs('splitter_state', undefined)).toEqual({});
    expect(checkArgs('splitter_step', { step: 'plan_change', object: 1, shellSeam: 'rim' })).toMatchObject({ shellSeam: 'rim' });
  });
  it.each([
    ['splitter_save', {}, 'no such tool'],
    ['splitter_step', {}, 'needs "step"'],
    ['splitter_step', { step: 'delete' }, 'must be one of'],
    ['splitter_step', { step: 'undo', path: 'C:/x' }, 'has no "path"'],
    ['splitter_step', { step: 'choose', at: [{ picture: 1, x: 1.5, y: 0 }] }, 'from 0 to 1'],
    ['splitter_step', { step: 'choose', at: [] }, 'list of 1 to 12'],
    ['splitter_step', { step: 'plan_change', object: 1, shellSeam: 'top' }, 'must be one of'],
    ['splitter_step', { step: 'smooth', radiusMm: NaN }, 'must be a number'],
    ['splitter_step', { step: 'constructor' }, 'must be one of'],
    ['splitter_step', { step: 'join', connector: 'glue' }, 'must be one of'],
    ['splitter_step', { step: 'join', connector: 'magnet', magnets: 'three' }, 'must be one of'],
    ['splitter_step', { step: 'join', connector: 'ball', tight: 4 }, 'from 1 to 3'],
    ['splitter_step', JSON.parse('{"step":"undo","__proto__":{}}'), 'has no "__proto__"'],
    ['splitter_advice', { filaments: [{ colour: 'red', name: 'x', have: true }] }, 'must look like'],
  ])('refuses %s %j', (name, args, says) => { expect(() => checkArgs(name, args)).toThrow(says); });
  it('links only to encrypted pages', () => {
    expect(shopLink('https://shop.example/a?b=1')).toBe('https://shop.example/a?b=1');
    for (const s of ['http://shop.example', 'javascript:alert(1)', 'https://user:word@shop.example', 'shop.example', undefined]) expect(shopLink(s)).toBeNull();
  });
});

describe('the bridge between an assistant and the Splitter', () => {
  const PAIR = 'p'.repeat(40), CLIENT = 'c'.repeat(40);
  let server: Server | null = null;
  afterEach(() => { server?.closeAllConnections(); server?.close(); server = null; });
  async function start(times = {}) {
    const go = splitterBridge(PAIR, CLIENT, { comeBackMs: 50, ...times });
    server = createServer((req, res) => {
      req.headers.host = '127.0.0.1:4173'; // what the real server is called
      void go(req, res, () => undefined);
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const send = (body: object, headers: Record<string, string>) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { app: (body: object) => send(body, { authorization: `Bearer ${PAIR}`, origin: 'http://127.0.0.1:4173' }), client: (body: object) => send(body, { authorization: `Bearer ${CLIENT}` }), send };
  }
  const ask = { name: 'splitter_state', args: {} };

  it('passes a request on and its answer back, also when the window comes a little late', async () => {
    const { app, client } = await start({ comeBackMs: 2000 }), said = client(ask), job = await (await app({ wait: true })).json() as { id: string; name: string };
    expect(job.name).toBe('splitter_state');
    expect((await app({ id: 'another', answer: {} })).status).toBe(410);
    expect((await client(ask)).status).toBe(429);
    expect((await app({ id: job.id, answer: { ok: true, text: 'hello' } })).status).toBe(200);
    expect(await (await said).json()).toEqual({ ok: true, text: 'hello' });
  });
  it('says when nobody is there, or the answer does not come', async () => {
    const { app, client } = await start({ answerMs: 60 });
    expect((await client(ask)).status).toBe(409);
    const waits = app({ wait: true });
    await new Promise((r) => setTimeout(r, 30));
    expect((await client(ask)).status).toBe(504);
    await waits;
    expect((await client(ask)).status).toBe(409);
  });
  it('is for one window, and only for those with a secret and a known tool', async () => {
    const { app, client, send } = await start(), first = app({ wait: true });
    await new Promise((r) => setTimeout(r, 30));
    const second = app({ wait: true });
    expect((await first).status).toBe(409);
    expect((await client({ name: 'splitter_save' })).status).toBe(400);
    expect((await client({ name: 'splitter_state', args: 'x'.repeat(20_000) })).status).toBe(413);
    expect((await send(ask, { authorization: 'Bearer no' })).status).toBe(403);
    expect((await send({ wait: true }, { authorization: `Bearer ${PAIR}`, origin: 'https://example.com' })).status).toBe(403);
    expect((await send(ask, { authorization: `Bearer ${CLIENT}`, origin: 'http://127.0.0.1:4173' })).status).toBe(403);
    server!.closeAllConnections();
    await second.catch(() => undefined);
  });
});

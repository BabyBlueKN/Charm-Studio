// @vitest-environment node
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readModel } from '@charm-studio/io';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { askRental, checkGateway, countedRental, fetchModel, fingerprint, forgetJob, makeModel, newToken, podUrl, readOptions, readRent, readRentals, wantRental, withdrawAsks, LOAD_MINUTES, MODEL_MINUTES } from './image-to-3d.mjs';
import { generateDefaults } from '@charm-studio/defaults/generate';

const token = 'a'.repeat(40);
const gateway = { url: 'https://abc123xyz-8000.proxy.runpod.net', token };
const glb = new Uint8Array([...new TextEncoder().encode('glTF'), 2, 0, 0, 0, 20, 0, 0, 0, ...new Array(12).fill(0)]);
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A gateway that answers like workers/image-to-3d/server.py. */
function fakeGateway(script: { done?: boolean; fail?: string; model?: Uint8Array; token?: string } = {}) {
  const seen: { url: string; method: string; auth: string | null; body?: unknown }[] = [];
  let polls = 0;
  const id = 'f'.repeat(32);
  const send = async (url: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get('Authorization');
    seen.push({ url, method: init.method ?? 'GET', auth, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (auth !== 'Bearer ' + (script.token ?? token)) return json(401, { error: 'unauthorised' });
    if (url.endsWith('/jobs') && init.method === 'POST') return json(202, { id });
    if (url.endsWith(`/jobs/${id}`) && init.method === 'DELETE') return json(200, { deleted: id });
    if (url.endsWith(`/jobs/${id}`)) {
      polls++;
      if (script.fail) return json(200, { status: 'failed', error: script.fail });
      return json(200, polls < 2 ? { status: 'working' } : { status: 'done', seconds: 41.5, info: { triangles: 60000, model: 'm' } });
    }
    if (url.endsWith(`/jobs/${id}/model.glb`)) return new Response(script.model ?? glb, { status: 200 });
    return json(404, {});
  };
  return { send, seen };
}

/** The records of a folder of the test, never the real ones. */
function within<T>(dir: string, work: () => T): T {
  const before = process.env.CHARM_I23D_SETTINGS;
  process.env.CHARM_I23D_SETTINGS = join(dir, 'computer.json');
  try { return work(); } finally { if (before === undefined) delete process.env.CHARM_I23D_SETTINGS; else process.env.CHARM_I23D_SETTINGS = before; }
}
describe('image-to-3d client', () => {
  it('works out until when an amount lasts, and rents nothing without a price, an amount and a card', () => {
    const now = Date.parse('2026-12-28T10:00:00Z'), yes = ['--approval', 'abcdef123456'];
    expect(readRent(['--price', '0.60', '--limit', '0.30', '--gpu', 'A40', '--for', 'gen_1', ...yes], now)).toEqual({ approval: 'abcdef123456', run: 'gen_1', pricePerHour: 0.6, limitUsd: 0.3, gpu: 'A40', startedAt: '2026-12-28T10:00:00.000Z', stopAt: '2026-12-28T10:30:00.000Z', readyBy: '2026-12-28T10:23:00.000Z' });
    // The weights never take so long that no model fits into the amount any more, and with a large one not longer than they may.
    expect(readRent(['--price', '0.60', '--limit', '3', '--gpu', 'A40', ...yes], now)).toMatchObject({ run: null, readyBy: '2026-12-28T10:45:00.000Z' });
    expect(() => readRent(['--price', '0.60', '--limit', '0.05', '--gpu', 'A40', ...yes], now)).toThrow(/too short for a model/);
    expect(() => readRent(['--price', '0.60', '--limit', '0.30', '--gpu', 'A40', '--for', 'gen_1'], now)).toThrow(/number of the request that the owner said yes to/);
    expect([LOAD_MINUTES, MODEL_MINUTES]).toEqual([generateDefaults.loadMinutes, generateDefaults.modelMinutes]);
    for (const bad of [[], ['--price', '0.6', '--gpu', 'A40'], ['--price', 'free', '--limit', '1', '--gpu', 'A40'], ['--price', '0', '--limit', '1', '--gpu', 'A40'], ['--price', '1', '--limit', '1', '--gpu', '<b>'], ['--price', '1', '--limit', '1'], ['--price', '1', '--limit', '1', '--gpu', 'A40', '--for', '../x'], [token]]) expect(() => readRent(bad, now)).toThrow();
  });

  it('keeps a rental before its Pod is there, finds it again, and prints no key and no address', () => {
    const dir = mkdtempSync(join(tmpdir(), 'charm-rentals-')), folder = join(dir, 'computer-rentals');
    let printed = '';
    const run = (...args: string[]): string => {
      try { return (printed += execFileSync(process.execPath, [fileURLToPath(new URL('./image-to-3d.mjs', import.meta.url)), ...args], { env: { ...process.env, CHARM_I23D_SETTINGS: join(dir, 'computer.json') }, stdio: ['ignore', 'pipe', 'pipe'] }).toString()); } catch (e) { const said = String((e as { stderr: Buffer }).stderr); printed += said; throw new Error(said, { cause: e }); }
    };
    /** Asked by the app for a run, or by hand. */
    const yes = (of: string | null) => ['--approval', within(dir, () => askRental(of, 0.5))!];
    const kept = () => readdirSync(folder).map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')) as { id: string; token: string; url?: string; pricePerHour: number; run: string; startedAt: string; stopAt: string });
    try {
      expect(run('rentals')).toContain('None.');
      expect(() => run('connect', 'abc123xyz')).toThrow(/"rent" comes first/);
      const out = run('rent', '--price', '0.59', '--limit', '0.50', '--gpu', 'A40', '--for', 'gen_abc', ...yes('gen_abc')), [r] = kept();
      expect([r!.run, out.includes('for no run')]).toEqual(['gen_abc', false]);
      // The answer of RunPod is lost now: its name is here, and it is the name there too.
      const { body, 'Idempotency-Key': once } = JSON.parse(out.slice(out.indexOf('{'))) as { body: { name: string; env: object; restarts: object; mounts?: object }; 'Idempotency-Key': string };
      expect([body.name, once]).toEqual([r!.id, r!.id]);
      expect(body.env).toEqual({ CHARM_GATEWAY_KEY_SHA256: fingerprint(r!.token), CHARM_READY_BY: expect.stringMatching(/^\d{4}-.*Z$/) });
      // Nothing of it goes on costing money when it has only stopped.
      expect([body.restarts, body.mounts]).toEqual([{ policy: 'NEVER', terminateOnExit: true }, undefined]);
      expect(run('rentals')).toContain(`${r!.id}: A40, $0.59 an hour`);
      expect(() => run('rent', '--price', '0.59', '--limit', '0.50', '--gpu', 'A40', '--approval', 'abcdef123456')).toThrow(/not known to be gone/);
      expect(() => run('ask', '--limit', '0.50')).toThrow(/not known to be gone/);
      expect(kept()).toHaveLength(1);
      const dearer = run('connect', 'abc123xyz', '--price', '0.61');
      expect(dearer).toContain('tell the owner');
      // The Pod was created with the stop of the lower price: it has to come earlier there, so that the amount still holds.
      const { body: change } = JSON.parse(dearer.slice(dearer.lastIndexOf('{\n  "body"'))) as { body: { stopAt: string } };
      expect((Date.parse(change.stopAt) - Date.parse(r!.startedAt)) / 3_600_000).toBeCloseTo(0.5 / 0.61);
      expect(Date.parse(change.stopAt)).toBeLessThan(Date.parse(r!.stopAt));
      expect(kept()).toEqual([expect.objectContaining({ id: r!.id, token: r!.token, url: 'https://abc123xyz-8000.proxy.runpod.net', pricePerHour: 0.61 })]);
      run('rentals');
      // One that was never connected and is not there any more: whether it ever ran has to be said, and one that did is counted before another is rented.
      rmSync(join(folder, `${r!.id}.json`));
      const again = (run_: string, number = yes(run_)) => run('rent', '--price', '0.59', '--limit', '0.50', '--gpu', 'A40', '--for', run_, ...number);
      for (const ran of ['no', 'yes']) {
        again('gen_abc');
        const { id } = kept()[0]!;
        expect(() => run('forget', id)).toThrow(/Was its Pod ever created\?/);
        expect(() => run('forget', id, '--ran', 'perhaps')).toThrow(/yes or no/);
        expect(kept()).toHaveLength(1);
        expect(run('forget', id, '--ran', ran).includes('counts the most')).toBe(ran === 'yes');
        expect(kept()).toHaveLength(0);
        // The app has counted the one that never was.
        if (ran === 'no') within(dir, () => countedRental(id, 'gen_abc'));
      }
      expect(within(dir, () => askRental('gen_abc', 0.5))).toBeNull();
      expect(() => again('gen_abc', ['--approval', 'abcdef123456'])).toThrow(/not counted yet/);
      expect(kept()).toHaveLength(0);
      again('gen_other');
      run('connect', 'abc123xyz');
      expect(() => run('forget', kept()[0]!.id, '--ran', 'no')).toThrow(/it did run/);
      expect(printed).not.toContain(r!.token);
      expect(printed).not.toMatch(/abc123xyz|https?:/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 60_000);

  describe('one yes is one rental', () => {
    let dir = '';
    const folder = (what: string) => join(dir, `computer-${what}`), names = (what: string) => (existsSync(folder(what)) ? readdirSync(folder(what)) : []);
    const rent = (approval: string, more: string[] = ['--for', 'gen_1'], limit = '0.50') => ['rent', '--price', '0.59', '--limit', limit, '--gpu', 'A40', '--approval', approval, ...more];
    const run = (...args: string[]) => new Promise<{ ok: boolean; said: string }>((done) => {
      let said = '';
      const p = spawn(process.execPath, [fileURLToPath(new URL('./image-to-3d.mjs', import.meta.url)), ...args], { env: { ...process.env, CHARM_I23D_SETTINGS: join(dir, 'computer.json') } });
      for (const out of [p.stdout, p.stderr]) out.on('data', (d: Buffer) => { said += d.toString(); });
      p.on('close', (c) => done({ ok: c === 0, said }));
    });
    const asks = (of: string | null, limit = 0.5) => within(dir, () => askRental(of, limit));
    const over = () => within(dir, () => { for (const r of readRentals().rentals) rmSync(r.file); });
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'charm-rentals-')); });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('also when the same command is run in several terminals at once', async () => {
      for (let round = 0; round < 3; round++) {
        const number = asks('gen_1')!, all = await Promise.all(Array.from({ length: 5 }, () => run(...rent(number))));
        expect(all.filter((r) => r.ok)).toHaveLength(1);
        expect(names('rentals')).toHaveLength(1);
        over();
      }
      // Two that were asked for apart, for a run and by hand, are not rented side by side either.
      const app = asks('gen_1')!, hand = asks(null)!, both = await Promise.all([run(...rent(app)), run(...rent(hand, []))]);
      expect(both.filter((r) => r.ok)).toHaveLength(1);
      expect(names('rentals')).toHaveLength(1);
      expect(names('lock')).toEqual([]);
    }, 60_000);

    it('and never again after it: not when that one is gone and counted, nor when it never was created', async () => {
      const number = asks('gen_1')!;
      expect((await run(...rent(number))).ok).toBe(true);
      const { id } = within(dir, () => readRentals().rentals[0]!);
      expect((await run('forget', id, '--ran', 'yes')).ok).toBe(true);
      within(dir, () => countedRental(id, 'gen_1'));
      expect((await run(...rent(number)))).toMatchObject({ ok: false, said: expect.stringMatching(/used already.*needs a new request/) });
      const next = asks('gen_1', 0.3)!;
      expect(next).not.toBe(number);
      expect((await run(...rent(next, undefined, '0.30'))).ok).toBe(true);
      expect((await run('forget', within(dir, () => readRentals().rentals[0]!.id), '--ran', 'no')).ok).toBe(true);
      expect((await run(...rent(next, undefined, '0.30'))).said).toMatch(/used already/);
      expect(names('rentals')).toEqual([]);
    }, 60_000);

    it('for this run, for no more than was asked, and only while it is still asked for', async () => {
      const first = asks('gen_1', 2)!;
      expect(asks('gen_1', 2)).toBe(first);
      expect((await run(...rent(first, ['--for', 'gen_2']))).said).toMatch(/for the run gen_1/);
      expect((await run(...rent(first, []))).said).toMatch(/for the run gen_1/);
      expect((await run(...rent(first, undefined, '2.01'))).said).toMatch(/for \$2 at most/);
      // Less is left now: a yes to the older request does not count any more.
      const second = asks('gen_1', 0.5)!;
      expect((await run(...rent(first))).said).toMatch(/does not count any more/);
      within(dir, () => withdrawAsks(['gen_1']));
      expect((await run(...rent(second))).said).toMatch(/does not count any more/);
      expect(names('rentals')).toEqual([]);
      const made = (await run('ask', '--limit', '0.50')).said.slice(0, 12);
      expect((await run(...rent(made))).said).toMatch(/for no run/);
      expect((await run(...rent(made, []))).ok).toBe(true);
    }, 60_000);

    it('is not written down beside another one, and a rental that broke off is looked at first', async () => {
      const number = asks('gen_1')!;
      mkdirSync(folder('lock'));
      utimesSync(folder('lock'), new Date(Date.now() - 120_000), new Date(Date.now() - 120_000));
      expect(await run(...rent(number))).toMatchObject({ ok: false, said: expect.stringMatching(/broke off.*list-pods/) });
      expect(names('rentals')).toEqual([]);
      expect(names('asked')).toEqual([`${number}.json`]);
    }, 60_000);

    it('says so when the run was stopped before its computer was there', async () => {
      await run(...rent(asks('gen_1')!));
      within(dir, () => wantRental(readRentals().rentals[0]!, false));
      expect((await run('connect', 'abc123xyz')).said).toMatch(/run was stopped meanwhile.*delete-pod/);
    }, 60_000);
  });

  it('sends the picture as base64 with the options, polls, then downloads the GLB once', async () => {
    const g = fakeGateway();
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const out = await makeModel(gateway, picture, { heightMm: 80 }, { send: g.send, poll: 1 });
    expect(out.glb).toEqual(glb);
    expect(out.seconds).toBe(41.5);
    expect(out.info.triangles).toBe(60000);
    expect(g.seen[0]).toMatchObject({ url: gateway.url + '/jobs', method: 'POST', body: { image: Buffer.from(picture).toString('base64'), options: { heightMm: 80 } } });
    expect(g.seen.every((s) => s.auth === 'Bearer ' + token)).toBe(true);
    expect(g.seen.filter((s) => s.url.endsWith('model.glb'))).toHaveLength(1);
    expect(g.seen[0].body).not.toHaveProperty('views');
    // Nothing is dropped on the Pod until the client has saved the model.
    expect(g.seen.some((s) => s.method === 'DELETE')).toBe(false);
    expect(out.id).toBe('f'.repeat(32));
    expect(await forgetJob(gateway, out.id, { send: g.send })).toBe(true);
    expect(g.seen.at(-1)).toMatchObject({ url: `${gateway.url}/jobs/${out.id}`, method: 'DELETE' });
  });

  it('fetches the model of a job sent earlier, and stops at once when the Pod has no such job', async () => {
    const g = fakeGateway();
    const out = await fetchModel(gateway, 'f'.repeat(32), { send: g.send, poll: 1 });
    expect(out.glb).toEqual(glb);
    expect(g.seen.some((s) => s.method === 'POST')).toBe(false);
    let polls = 0;
    const gone = async () => { polls++; return json(404, { error: 'no such job' }); };
    await expect(fetchModel(gateway, 'e'.repeat(32), { send: gone, poll: 1 })).rejects.toThrow(/has no job e{32}/);
    expect(polls).toBe(1);
    expect(() => fetchModel(gateway, '../x')).toThrow(/job id/);
  });

  it('keeps the job on the Pod when the download breaks, and says how to fetch it', async () => {
    const g = fakeGateway();
    const broken = async (url: string, init: RequestInit) => (url.endsWith('model.glb') ? Promise.reject(new Error('socket hang up')) : g.send(url, init));
    await expect(makeModel(gateway, new Uint8Array([1]), {}, { send: broken, poll: 1 })).rejects.toThrow(/still has it.*fetch f{32}/);
    expect(g.seen.some((s) => s.method === 'DELETE')).toBe(false);
  });

  it('sends back and side pictures as extra views, and only those', async () => {
    const g = fakeGateway();
    const picture = new Uint8Array([1, 2, 3]);
    const back = new Uint8Array([4, 5]);
    await makeModel(gateway, picture, {}, { send: g.send, poll: 1, views: { back } });
    expect(g.seen[0].body).toMatchObject({ views: { back: Buffer.from(back).toString('base64') } });
    await expect(makeModel(gateway, picture, {}, { send: g.send, poll: 1, views: { top: back } })).rejects.toThrow(/back, left and right/);
    await expect(makeModel(gateway, picture, {}, { send: g.send, poll: 1, views: { left: new Uint8Array() } })).rejects.toThrow(/left picture/);
  });

  it('says plainly when the token is wrong, the job failed, or the answer is not a model', async () => {
    const picture = new Uint8Array([1]);
    await expect(makeModel(gateway, picture, {}, { send: fakeGateway({ token: 'b'.repeat(40) }).send, poll: 1 })).rejects.toThrow(/did not accept the token/);
    await expect(makeModel(gateway, picture, {}, { send: fakeGateway({ fail: 'The picture could not be read' }).send, poll: 1 })).rejects.toThrow('The picture could not be read');
    await expect(makeModel(gateway, picture, {}, { send: fakeGateway({ model: new Uint8Array(40) }).send, poll: 1 })).rejects.toThrow(/did not send a GLB/);
  });

  it('gives up after the wait, saying the job may still run', async () => {
    let t = 0;
    const g = fakeGateway();
    const stuck = async (url: string, init: RequestInit) => (url.includes('/jobs/') ? json(200, { status: 'working' }) : g.send(url, init));
    await expect(makeModel(gateway, new Uint8Array([1]), {}, { send: stuck, poll: 1, wait: 50, now: () => (t += 20) })).rejects.toThrow(/f{32} may still be running.*fetch f{32}/);
  });

  it('accepts only HTTPS (or this computer) and a long token; refuses an empty or huge picture', async () => {
    expect(() => checkGateway({ url: 'http://example.com', token })).toThrow(/HTTPS/);
    expect(() => checkGateway({ url: 'https://x.proxy.runpod.net/?t=1', token })).toThrow(/query/);
    expect(() => checkGateway({ url: gateway.url, token: 'short' })).toThrow(/token/);
    expect(checkGateway({ url: 'http://127.0.0.1:8000/', token }).url).toBe('http://127.0.0.1:8000');
    await expect(makeModel(gateway, new Uint8Array(), {})).rejects.toThrow(/15 MB/);
    await expect(makeModel(gateway, new Uint8Array(15_000_001), {})).rejects.toThrow(/15 MB/);
  });

  it('makes Pod addresses and tokens, and reads the options', () => {
    expect(podUrl('abc123xyz')).toBe('https://abc123xyz-8000.proxy.runpod.net');
    expect(() => podUrl('../evil')).toThrow(/Pod id/);
    expect(checkGateway({ url: gateway.url, token: newToken() }).token).toHaveLength(48);
    expect(newToken()).not.toBe(newToken());
    expect(readOptions(['--height', '75', '--faces', '40000', '--no-colour'])).toEqual({ heightMm: 75, faces: 40000, texture: false });
    expect(() => readOptions(['--height', 'tall'])).toThrow(/number/);
    expect(() => readOptions(['--colour'])).toThrow(/Unknown option/);
    expect(readOptions(['--quality', 'fast'])).toEqual({ quality: 'fast' });
    expect(readOptions(['--quality', 'full'])).toEqual({ quality: 'full' });
    expect(() => readOptions(['--quality', 'ultra'])).toThrow(/best, full or fast/);
    expect(readOptions(['--tries', '3'])).toEqual({ tries: 3 });
    expect(readOptions(['--no-project'])).toEqual({ project: false });
    expect(() => readOptions(['--tries', '9'])).toThrow(/1 to 8/);
  });
});

describe('the worker\'s model in Charm Studio', () => {
  it('opens at its real size, standing on the ground, with its picture', () => {
    // Made by workers/image-to-3d/make_fixture.py with the worker's own place() and GLB export.
    const m = readModel('image-to-3d-box.glb', readFileSync(new URL('./fixtures/image-to-3d-box.glb', import.meta.url)));
    expect(m.unitMm).toBe(1000);
    expect(m.up).toBe('y');
    const ys = Array.from(m.positions.filter((_, i) => i % 3 === 1)).map((y) => y * m.unitMm);
    expect(Math.min(...ys)).toBeCloseTo(0, 6);
    expect(Math.max(...ys)).toBeCloseTo(60, 4);
    expect(m.coloured).toBe(true);
    expect(m.pictures).toHaveLength(1);
    expect(m.uv?.length).toBe((m.positions.length / 3) * 2);
    expect(m.indices.length / 3).toBe(12);
  });
});

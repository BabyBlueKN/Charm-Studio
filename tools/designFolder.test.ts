/** The folder for designs (W-27). Each point of the threat list in docs/design/PHONE_AND_COMPUTER.md has its test here, with its letter. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, createProject, DocumentStore, parseProject, serializeProject } from '@charm-studio/document';
import { DESIGNS_PATH as AT, DesignFolder, designRequests, designSettings, LIMITS, type Limits } from './designFolder';
// @ts-expect-error plain JavaScript, run by node as it is
import { appServer } from './host.mjs';

const LOGIN = 'owner@example.com', HOST = 'pc.example.ts.net', SITE = `https://${HOST}`;
const id = (c: string) => `n_${c.repeat(14)}`;
const A = id('a'), B = id('b'), V1 = id('1'), V2 = id('2'), V3 = id('3');
const design = (width = 10, name = 'Bunny') => {
  const s = new DocumentStore(createProject(name));
  commands.addPrimitive(s, 'box', { params: { width } });
  return serializeProject(s.project);
};
const card = (over: object = {}) => ({ id: A, version: V1, name: 'Bunny', about: '1 part', savedAt: '2026-12-23T10:00:00.000Z', picture: null, ...over });
const word = (w: string) => expect.objectContaining({ word: w });

let root = '', folder = '', servers: Server[] = [];
beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'charm-designs-')));
  folder = join(root, 'Charm Studio');
});
afterEach(async () => {
  for (const s of servers) { s.closeAllConnections(); await new Promise((done) => { s.close(done); }); }
  servers = [];
  rmSync(root, { recursive: true, force: true });
});
const files = () => readdirSync(folder).filter((f) => f !== 'deleted').sort();
const gone = () => readdirSync(join(folder, 'deleted'));

describe('the folder', () => {
  it('saves a design as a file the app opens, lists it, gives it back and replaces the version that is named', async () => {
    const f = await DesignFolder.open(folder), picture = { kind: 'cookie', box: '0 0 10 10', size: 10, outline: 'M0 0L1 1Z', detail: '' };
    await f.save(card({ picture }), null, design());
    expect(files()).toEqual([`${A}.wcad`]);
    expect(parseProject(readFileSync(join(folder, `${A}.wcad`), 'utf8')).name).toBe('Bunny');
    expect((await f.list()).designs).toEqual([card({ picture })]);
    await f.save(card({ version: V2, name: 'Bunny 2' }), V1, design(20));
    const back = await f.get(A);
    expect([back.card.name, back.card.version, back.design.includes('"width": 20')]).toEqual(['Bunny 2', V2, true]);
    // Read again after a restart.
    expect((await (await DesignFolder.open(folder)).list()).designs.map((c) => c.version)).toEqual([V2]);
  });

  it('F: never replaces a version that was not named, also with two writers at once; the same save sent twice is one', async () => {
    const f = await DesignFolder.open(folder);
    await f.save(card(), null, design());
    await expect(f.save(card({ version: V2 }), null, design(20))).rejects.toEqual(word('changed'));
    const two = await Promise.allSettled([f.save(card({ version: V2 }), V1, design(20)), f.save(card({ version: V3 }), V1, design(30))]);
    expect(two.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect((await f.get(A)).card.version).toBe(V2);
    expect(await f.save(card({ version: V2 }), V1, design(20))).toEqual({ version: V2 });
    expect(files()).toHaveLength(1);
  });

  it('A: takes no path or odd name for an id', async () => {
    const f = await DesignFolder.open(folder);
    writeFileSync(join(root, 'secret.wcad'), 'secret');
    for (const bad of ['../secret', '..\\secret', `${A}/../../secret`, `${A}.wcad`, `${A}:stream`, `${A}\0`, `${A}\n`, 'CON', '', '.', A.toUpperCase(), null, 7, [A], {}]) {
      expect(() => f.save(card({ id: bad }), null, design()), String(bad)).toThrow('not-a-design');
      expect(() => f.save(card({ version: bad }), null, design()), String(bad)).toThrow('not-a-design');
      expect(() => f.remove(bad, V1), String(bad)).toThrow('not-a-design');
      expect(() => f.remove(A, bad), String(bad)).toThrow('not-a-design');
      await expect(f.get(bad as string), String(bad)).rejects.toEqual(word('not-here'));
    }
    expect([files(), gone(), readdirSync(root).sort()]).toEqual([[], [], ['Charm Studio', 'secret.wcad']]);
  });

  it('B: does not go through links: not as the folder, not as "deleted", not as a design', async () => {
    const outside = join(root, 'outside');
    mkdirSync(outside);
    symlinkSync(outside, folder, 'junction');
    await expect(DesignFolder.open(folder)).rejects.toThrow();
    rmSync(folder, { recursive: true });
    // The folder is swapped for a link while the server runs.
    const f = await DesignFolder.open(folder);
    await f.save(card(), null, design());
    rmSync(join(folder, 'deleted'), { recursive: true });
    symlinkSync(outside, join(folder, 'deleted'), 'junction');
    await expect(f.remove(A, V1)).rejects.toThrow();
    rmSync(folder, { recursive: true });
    symlinkSync(outside, folder, 'junction');
    await expect(f.save(card(), null, design())).rejects.toThrow();
    await expect(f.list()).rejects.toThrow();
    expect(readdirSync(outside)).toEqual([]);
    // A link with the name of a design (a junction works without rights to make file links).
    rmSync(folder, { recursive: true });
    const g = await DesignFolder.open(folder);
    symlinkSync(outside, join(folder, `${A}.wcad`), 'junction');
    expect((await g.list()).designs).toEqual([]);
    await expect(g.get(A)).rejects.toEqual(word('not-here'));
    await expect(g.save(card(), null, design())).rejects.toEqual(word('changed'));
    expect(readdirSync(outside)).toEqual([]);
  });

  it('C: takes only designs the app can read, and leaves out a picture that is something else', async () => {
    const f = await DesignFolder.open(folder);
    const newer = JSON.stringify({ ...JSON.parse(design()), schemaVersion: 9999 });
    for (const bad of ['', 'x', '{}', '<html></html>', design().slice(0, -20), newer, null, {}]) expect(() => f.save(card(), null, bad), String(bad).slice(0, 20)).toThrow('not-a-design');
    for (const bad of [{ name: '' }, { name: 'a\nb' }, { name: 'x'.repeat(201) }, { savedAt: 'today' }, { about: 5 }]) expect(() => f.save(card(bad), null, design()), JSON.stringify(bad)).toThrow('not-a-design');
    expect(files()).toEqual([]);
    for (const picture of [{ kind: 'image', url: 'https://example.com/x.png' }, { kind: 'image', url: 'data:image/svg+xml;base64,AAAA' }, { kind: 'cookie', box: '0', size: 1, outline: '"><script>', detail: '' }]) {
      await f.save(card({ picture, version: V2 }), V1, design());
      expect((await f.get(A)).card.picture).toBeNull();
      await f.remove(A, V2);
    }
  });

  it('D: a limit for one design, for the whole folder with what was deleted, and for the number of designs', async () => {
    const size = Buffer.byteLength(design()), tight = (l: Partial<Limits>) => DesignFolder.open(folder, { ...LIMITS, ...l });
    expect(() => DesignFolder.prototype.save.call({ limits: { ...LIMITS, file: size - 1 } }, card(), null, design())).toThrow('too-big');
    const f = await tight({ folder: size * 2.6 });
    await f.save(card(), null, design());
    await f.remove(A, V1);
    await f.save(card({ id: B }), null, design());
    await expect(f.save(card(), null, design())).rejects.toEqual(word('full'));
    await expect((await tight({ designs: 2 })).save(card(), null, design())).rejects.toEqual(word('full'));
    expect(files()).toEqual([`${B}.wcad`]);
  });

  it('E: what a crash left half written is not a design, and goes at the next start', async () => {
    const f = await DesignFolder.open(folder);
    await f.save(card(), null, design());
    writeFileSync(join(folder, `${B}.0123456789abcdef.tmp`), '{"card":');
    writeFileSync(join(folder, `${B}.wcad`), '{"card":{"id"'); // broken by something else: not listed, not replaced
    writeFileSync(join(folder, 'mine.txt'), 'of the owner');
    expect((await f.list()).designs.map((c) => c.id)).toEqual([A]);
    await expect(f.save(card({ id: B }), null, design())).rejects.toEqual(word('changed'));
    await DesignFolder.open(folder);
    expect(files()).toEqual([`${A}.wcad`, `${B}.wcad`, 'mine.txt'].sort());
  });

  it('keeps what was deleted for 30 days, each version, and never deletes a newer one', async () => {
    let now = Date.parse('2026-12-23T12:00:00Z');
    const f = await DesignFolder.open(folder, LIMITS, () => now), day = 86_400_000;
    await f.save(card(), null, design());
    await expect(f.remove(A, V2)).rejects.toEqual(word('changed'));
    await f.remove(A, V1);
    expect(await f.remove(A, V1)).toEqual({}); // again: nothing to do
    expect((await f.list())).toMatchObject({ designs: [], deleted: [{ id: A, version: V1, at: now }] });
    expect(parseProject(readFileSync(join(folder, 'deleted', gone()[0]!), 'utf8')).name).toBe('Bunny');
    writeFileSync(join(folder, 'deleted', 'mine.txt'), 'of the owner');
    now += 29 * day;
    await f.list();
    expect(gone()).toHaveLength(2);
    now += 2 * day;
    await f.list();
    expect(gone()).toEqual(['mine.txt']);
  });
});

type Answer = { code: number; headers: IncomingHttpHeaders; body: string };
async function serve(limits: Partial<Limits> = {}, on = true) {
  const designs = on ? await designRequests({ folder, login: LOGIN, site: SITE }, { ...LIMITS, ...limits }) : null;
  const server = appServer({ files: new Map(), rules: '' }, designs) as Server;
  servers.push(server);
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  const port = (server.address() as AddressInfo).port;
  const good = { Host: HOST, 'Tailscale-User-Login': LOGIN, 'X-Forwarded-For': '100.64.0.2', 'Sec-Fetch-Site': 'same-origin', 'X-Charm-Designs': '1' };
  const writes = { ...good, Origin: SITE, 'Content-Type': 'application/json' };
  const ask = (method: string, path: string, headers: Record<string, string | undefined>, body = '') => new Promise<Answer>((done, fail) => {
    const set = Object.fromEntries(Object.entries(headers).filter(([, v]) => v !== undefined)) as Record<string, string>;
    request({ host: '127.0.0.1', port, path, method, headers: { ...set, ...(method === 'POST' && { 'Content-Length': String(Buffer.byteLength(body)) }) } }, (r) => {
      let text = '';
      r.setEncoding('utf8').on('data', (d: string) => { text += d; }).on('end', () => done({ code: r.statusCode!, headers: r.headers, body: text }));
    }).on('error', fail).end(body);
  });
  const save = (headers: Record<string, string | undefined> = {}, c = card(), from: string | null = null) => ask('POST', `${AT}/save`, { ...writes, ...headers }, JSON.stringify({ card: c, from, design: design() }));
  return { port, ask, save, good, writes };
}

describe('who may ask', () => {
  it('the owner, at the address of the app: saves, lists, reads, deletes', async () => {
    const { ask, save, good, writes } = await serve();
    expect((await ask('GET', '/__charm_status', { Host: HOST, 'Tailscale-User-Login': LOGIN })).body).toBe('{"designs":true}');
    expect((await save()).code).toBe(200);
    expect((await save({}, card({ version: V2 }))).code).toBe(409);
    expect(JSON.parse((await ask('GET', AT, good)).body).designs).toHaveLength(1);
    expect(JSON.parse((await ask('GET', `${AT}/${A}`, good)).body).card.name).toBe('Bunny');
    expect((await ask('POST', `${AT}/delete`, writes, JSON.stringify({ id: A, version: V1 }))).code).toBe(200);
    expect([files(), gone().length]).toEqual([[], 1]);
  });

  it('G: nobody without the sign-in of the owner, for reading too, and nobody from Funnel', async () => {
    const { ask, save, good } = await serve();
    await save();
    for (const headers of [{ 'Tailscale-User-Login': undefined }, { 'Tailscale-User-Login': 'other@example.com' }, { 'Tailscale-User-Login': `${LOGIN}, other@example.com` }, { 'Tailscale-User-Login': '' }, { 'Tailscale-Funnel-Request': '?1' }]) {
      expect((await ask('GET', AT, { ...good, ...headers })).code, JSON.stringify(headers)).toBe(403);
      expect((await ask('GET', `${AT}/${A}`, { ...good, ...headers })).code).toBe(403);
      expect((await save(headers, card({ id: B }))).code).toBe(403);
      const status = await ask('GET', '/__charm_status', { ...good, ...headers });
      expect(status.body).not.toContain('designs');
    }
    // This PC itself, without Tailscale: the app opens, the folder does not.
    expect((await ask('GET', AT, { ...good, Host: '127.0.0.1', 'Tailscale-User-Login': undefined, 'X-Forwarded-For': undefined })).code).toBe(403);
    expect(files()).toEqual([`${A}.wcad`]);
  });

  it('H: not another website in the browser of the owner', async () => {
    const { ask, save, good, writes } = await serve();
    const wrong = [{ Origin: 'https://evil.example' }, { Origin: 'null' }, { Origin: undefined }, { Origin: `http://${HOST}` }, { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' }, { 'Sec-Fetch-Site': undefined },
      { 'X-Charm-Designs': undefined }, { Host: 'evil.example' }, { Host: `${HOST}:8443` }, { Host: '127.0.0.1' }];
    for (const headers of wrong) expect((await save(headers)).code, JSON.stringify(headers)).toBe(403);
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', undefined]) expect((await save({ 'Content-Type': type })).code).toBe(415);
    for (const headers of [{ Origin: 'https://evil.example' }, { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'none' }, { 'X-Charm-Designs': undefined }]) expect((await ask('GET', AT, { ...good, ...headers })).code).toBe(403);
    // The browser asks first if it may send the header. It is never told yes.
    const may = await ask('OPTIONS', `${AT}/save`, { Host: HOST, 'Tailscale-User-Login': LOGIN, Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'x-charm-designs' });
    expect(may.code).toBe(403);
    for (const a of [may, await ask('GET', AT, good)]) expect(Object.keys(a.headers).filter((h) => h.startsWith('access-control'))).toEqual([]);
    for (const method of ['PUT', 'DELETE', 'PATCH']) expect((await ask(method, `${AT}/${A}`, writes)).code).toBe(405);
    expect(files()).toEqual([]);
  });

  it('A: no path in the address or the body leads out of the folder', async () => {
    const { ask, save, good } = await serve();
    writeFileSync(join(root, 'secret.wcad'), 'secret');
    for (const p of ['/../secret', '/..%2fsecret', '/..%5csecret', `/${A}%00`, `/${A}/../../secret`, '/deleted', '/']) {
      const r = await ask('GET', `${AT}${p}`, good);
      expect([r.code, r.body.includes('secret')], p).toEqual([404, false]);
    }
    expect((await save({}, card({ id: '../secret' }))).code).toBe(422);
    expect(readFileSync(join(root, 'secret.wcad'), 'utf8')).toBe('secret');
  });

  it('D: too much at once, and too much in one go', async () => {
    const small = await serve({ file: 1000, card: 1000 });
    expect((await small.save()).code).toBe(413);
    // Without telling the length before.
    const long = await new Promise<string>((done) => {
      const s = connect(small.port, '127.0.0.1', () => {
        s.write(`POST ${AT}/save HTTP/1.1\r\n${Object.entries(small.writes).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\nTransfer-Encoding: chunked\r\n\r\n`);
        for (let i = 0; i < 10; i++) s.write(`400\r\n${'x'.repeat(1024)}\r\n`);
      });
      let got = '';
      s.on('data', (d) => { got += d; }).on('error', () => undefined).on('close', () => done(got));
    });
    expect(long).toContain(' 413 ');
    const few = await serve({ requestsPerMinute: 3 }), codes = [];
    for (let i = 0; i < 8; i++) codes.push((await few.ask('GET', AT, few.good)).code);
    expect(codes).toContain(429);
    // Others cannot use up the owner's share.
    const fresh = await serve({ requestsPerMinute: 3 });
    for (let i = 0; i < 8; i++) await fresh.ask('GET', AT, { ...fresh.good, 'Tailscale-User-Login': 'other@example.com' });
    expect((await fresh.ask('GET', AT, fresh.good)).code).toBe(200);
  });

  it('E: a connection that breaks halfway leaves nothing', async () => {
    const { port, ask, writes, good } = await serve(), body = JSON.stringify({ card: card(), from: null, design: design() });
    await new Promise<void>((done) => {
      const s = connect(port, '127.0.0.1', () => {
        s.write(`POST ${AT}/save HTTP/1.1\r\n${Object.entries({ ...writes, 'Content-Length': body.length }).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n${body.slice(0, body.length / 2)}`, () => setTimeout(() => { s.destroy(); done(); }, 100));
      });
    });
    expect(JSON.parse((await ask('GET', AT, good)).body).designs).toEqual([]);
    expect(files()).toEqual([]);
  });

  it('I and J: answers are data only, and neither they nor the log hold a path, a name or the login', async () => {
    const logs = (['log', 'info', 'warn', 'error'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
    const { ask, save, good, writes } = await serve();
    await save({}, card({ name: 'Secret bunny' }));
    const read = await ask('GET', `${AT}/${A}`, good);
    expect(read.headers).toMatchObject({ 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' });
    expect(read.headers['content-disposition']).toContain('attachment');
    const bad = [await save({}, card({ name: 'Secret bunny', version: V2 })), await ask('POST', `${AT}/save`, writes, '{"a'), await ask('GET', `${AT}/${B}`, good), await save({ 'Tailscale-User-Login': 'x' })];
    rmSync(folder, { recursive: true });
    bad.push(await ask('GET', AT, good), await save());
    expect(bad.map((r) => [r.code, r.body])).toEqual([[409, '{"error":"changed"}'], [422, '{"error":"not-a-design"}'], [404, '{"error":"not-here"}'], [403, '{"error":"not-allowed"}'], [500, '{"error":"failed"}'], [500, '{"error":"failed"}']]);
    expect(logs.flatMap((l) => l.mock.calls)).toEqual([]);
    logs.forEach((l) => l.mockRestore());
  });

  it('K: is off unless it is switched on completely', async () => {
    const { ask, save, good } = await serve({}, false);
    expect((await ask('GET', '/__charm_status', good)).body).toBe('{}');
    expect((await ask('GET', AT, good)).code).toBe(404);
    expect((await save()).code).toBe(405);
    expect(existsSync(folder)).toBe(false);
    const all = { CHARM_DESIGNS_FOLDER: folder, CHARM_DESIGNS_LOGIN: 'Owner@Example.com', CHARM_DESIGNS_SITE: SITE };
    expect(designSettings({})).toBeNull();
    expect(designSettings(all)).toEqual({ folder, login: LOGIN, site: SITE });
    for (const k of Object.keys(all)) expect(() => designSettings({ ...all, [k]: ' ' })).toThrow(k);
    for (const site of [`http://${HOST}`, `${SITE}/`, 'pc', 'http://127.0.0.1.example.com']) expect(() => designSettings({ ...all, CHARM_DESIGNS_SITE: site })).toThrow('CHARM_DESIGNS_SITE');
    expect(() => designSettings({ ...all, CHARM_DESIGNS_FOLDER: 'designs' })).toThrow('full path');
  });
});

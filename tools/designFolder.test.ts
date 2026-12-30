/** The folder for designs (W-27). Each point of the threat list in docs/design/PHONE_AND_COMPUTER.md has its test here, with its letter. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, createProject, DocumentStore, makePrimitiveNode, packed, parseProject, serializeProject } from '@charm-studio/document';
import { DESIGNS_PATH as AT, DesignFolder, designRequests, designSettings, LIMITS, LISTS, listsSetting, type Limits } from './designFolder';
import { FILAMENTS, NEW_FILAMENT, type Filament } from '../apps/web/src/inventory/filaments';
import { jobOf, JOBS, type Job } from '../apps/web/src/inventory/jobs';
import { readSent, toSend } from '../apps/web/src/inventory/table';
import { readShapesFile } from '../apps/web/src/state/shapesFile';
/** Before a file gets its name: may do something, and refuse as Windows does while another program holds the file. */
const naming = vi.hoisted(() => ({ before: null as null | ((to: string) => void) }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  return { ...real, rename: async (from: string, to: string) => { naming.before?.(to); return real.rename(from, to); } };
});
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
  naming.before = null;
  for (const s of servers) { s.closeAllConnections(); await new Promise((done) => { s.close(done); }); }
  servers = [];
  rmSync(root, { recursive: true, force: true });
});
const files = () => readdirSync(folder).filter((f) => f !== 'deleted').sort();
const gone = () => readdirSync(join(folder, 'deleted'));

describe('the folder', () => {
  it('a design that is deleted while a save of it waits for its file is a conflict: the save does not decide that it comes back', async () => {
    const f = await DesignFolder.open(folder), file = join(folder, `${A}.wcad`);
    await f.save(card(), null, design());
    let once = true;
    naming.before = (to) => { if (!once || to !== file) return; once = false; rmSync(file); throw Object.assign(new Error('held'), { code: 'EBUSY' }); };
    await expect(f.save(card({ version: V2 }), V1, design(20))).rejects.toEqual(word('changed'));
    expect(files()).toEqual([]);
    // The app asks once more, now knowing that it is gone: what was made since is kept.
    await f.save(card({ version: V2 }), V1, design(20));
    expect(files()).toEqual([`${A}.wcad`]);
  });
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

  it('D: a design with a large model goes there and back (more than the 32 MB that was the limit)', { timeout: 60_000 }, async () => {
    const { ask, good, writes } = await serve(), p = createProject('Large'), box = makePrimitiveNode('box', 'Model', '#abcdef');
    const mesh = { ...box, kind: 'mesh' as const, positions: packed(new Float32Array(6_600_000).fill(1)), indices: packed(Uint32Array.of(0, 1, 2)) };
    p.nodes[box.id] = mesh; p.rootIds.push(box.id);
    const text = serializeProject(p);
    expect(text.length).toBeGreaterThan(33_554_433);
    expect((await ask('POST', `${AT}/save`, writes, JSON.stringify({ card: card(), from: null, design: text }))).code).toBe(200);
    const back = JSON.parse((await ask('GET', `${AT}/${A}`, good)).body) as { design: string };
    expect(serializeProject(parseProject(back.design)) === text).toBe(true);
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
async function serve(limits: Partial<Limits> = {}, on = true, lists = false) {
  const designs = on ? await designRequests({ folder, login: LOGIN, site: SITE }, { ...LIMITS, ...limits }, lists) : null;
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

// ---------------------------------------------------------------- My filaments and My shapes

const T = Date.parse('2026-12-24T10:00:00Z'), S1 = `s_${'1'.repeat(14)}`, S2 = `s_${'2'.repeat(14)}`;
const plain = (over: Partial<Filament>): Filament => ({ ...NEW_FILAMENT, brand: 'Acme', product: 'PLA Glow', material: 'PLA', ...over });
const roll = (colour: string, rolls = 1, at = T, over: Partial<Filament> = {}) => { const item = plain({ colour, rolls, ...over }); return { key: FILAMENTS.keyOf(item), at, item }; };
const goneRoll = (colour: string, at = T) => ({ key: roll(colour).key, at });
const rolls = (rows: object[], removed: object[] = []) => ({ format: 'charm-studio-inventory', version: 1, kind: 'filaments', rows, removed });
/** What the folder says of the filaments: colour and rolls. */
const inside = async (f: DesignFolder) => { const s = await f.filaments() as { rows?: { item: Filament }[] }; return s.rows?.map((r) => `${r.item.colour} ${r.item.rolls}`).sort(); };
const square = (w = 5) => [{ outer: [[0, 0], [w, 0], [w, 5], [0, 5]], holes: [] }];
const shape = (over: object = {}) => ({ id: S1, at: T, name: 'Star', kind: 'pieces', savedAt: '2026-12-24T10:00:00.000Z', drawing: square(), ...over });
const send = (shapes: object[], removed: object[] = []) => ({ shapes, removed });
const fits = (tests: object[], removed: object[] = []) => ({ format: 'charm-studio-fit-tests', version: 1, tests, removed });
const fit = (over: object = {}) => ({ printerId: 'N2S', nozzleMm: 0.4, productId: 'GFA10', gaps: { peg: 0.18 }, at: T, ...over });
const at = (kind: keyof typeof LISTS) => join(folder, LISTS[kind]);
const kept = (kind: keyof typeof LISTS) => JSON.parse(readFileSync(at(kind), 'utf8')) as Record<string, { id: string; name: string; colour: string }[]>;

describe('my filaments and my shapes in the folder', () => {
  it('are files that the app also opens by hand, and are there after a restart', async () => {
    const f = await DesignFolder.open(folder);
    expect([await f.filaments(), await f.shapes()]).toEqual([{ mark: 'none none none', ...rolls([]), bad: [] }, { shapes: [], removed: [] }]);
    expect(files()).toEqual([]); // looking makes no file
    await f.joinFilaments(rolls([roll('Plum', 2), roll('Mint')], [goneRoll('Sand')]));
    await f.joinShapes(send([shape()], [{ id: S2, at: T }]));
    expect(files()).toEqual(['Filaments.csv', 'filaments-times.json', 'my-shapes.json']);
    expect(csv().split('\r\n')).toEqual(['\uFEFFBrand,Product,Material,Colour,Hex,Code,Rolls,Grams per roll,Grams left,Price,Bought on,Shop,Notes', 'Acme,PLA Glow,PLA,Plum,,,2,1000,,,,,', 'Acme,PLA Glow,PLA,Mint,,,1,1000,,,,,', '']);
    expect(readShapesFile(readFileSync(at('shapes'), 'utf8'), new Date()).shapes.map((s) => s.name)).toEqual(['Star']);
    const g = await DesignFolder.open(folder);
    expect(await g.filaments()).toEqual(await f.filaments());
    expect(await g.shapes()).toEqual({ shapes: [{ id: S1, at: T, name: 'Star' }], removed: [{ id: S2, at: T }] });
    expect((await g.readShapes([S1, S2])).shapes.map((s) => [s.name, s.text])).toEqual([['Star', JSON.stringify(square())]]);
    // They are not designs, and designs are not touched by them.
    expect((await g.list()).designs).toEqual([]);
  });

  it('A: only these names: nothing that is sent is part of a path', async () => {
    const f = await DesignFolder.open(folder);
    for (const id of ['../secret', `${S1}/../../secret`, 'my-shapes', `${S1}\0`, `${S1}\n`, 'old-1-\n', 'old-x-a', 'CON', '__proto__', '', null, 7]) {
      expect(() => f.joinShapes(send([shape({ id })])), String(id)).toThrow('not-a-design');
      expect(() => f.joinShapes(send([], [{ id, at: T }])), String(id)).toThrow('not-a-design');
      expect(() => f.readShapes([id]), String(id)).toThrow('not-a-design');
    }
    // An id from before may hold any name; it stays inside the file.
    await f.joinShapes(send([shape({ id: 'old-5-../../secret' })]));
    await f.joinFilaments(rolls([roll('C:\\secret', 1, T, { product: '../../secret' })]));
    expect([files(), readdirSync(root)]).toEqual([['Filaments.csv', 'filaments-times.json', 'my-shapes.json'], ['Charm Studio']]);
  });

  it('B: a link in the place of a file is not read and not written through', async () => {
    const outside = join(root, 'outside');
    mkdirSync(outside);
    const f = await DesignFolder.open(folder);
    for (const kind of ['filaments', 'shapes'] as const) symlinkSync(outside, at(kind), 'junction');
    await expect(f.filaments()).rejects.toEqual(word('broken'));
    await expect(f.joinFilaments(rolls([roll('Plum')]))).rejects.toEqual(word('broken'));
    await expect(f.shapes()).rejects.toEqual(word('broken'));
    await expect(f.joinShapes(send([shape()]))).rejects.toEqual(word('broken'));
    expect(readdirSync(outside)).toEqual([]);
    // The folder itself is swapped while the server runs.
    rmSync(folder, { recursive: true });
    symlinkSync(outside, folder, 'junction');
    await expect(f.joinFilaments(rolls([roll('Plum')]))).rejects.toThrow();
    expect(readdirSync(outside)).toEqual([]);
  });

  it('C: takes only lists and drawings the app can read, and writes only what was read', async () => {
    const f = await DesignFolder.open(folder);
    for (const bad of [null, [], {}, { ...rolls([]), format: 'x' }, { ...rolls([]), version: 2 }, rolls([roll('', 1, T, { product: '', material: '' })]), rolls([roll('a\nb')]), rolls([roll('x'.repeat(201))]), rolls([roll('Plum', -1)]), rolls([roll('Plum', 1.5)]), rolls([roll('Plum', 100)]),
      rolls([roll('Plum', 1, 0)]), rolls([roll('Plum', 1, 1e15)]), rolls([roll('Plum', 1, NaN)]), rolls([{ ...roll('Plum'), key: 5 }]), rolls([{ ...roll('Plum'), key: 'another' }]), rolls([], [{ key: 'a' }]), rolls([roll('Plum'), 5 as unknown as object])]) {
      expect(() => f.joinFilaments(bad), JSON.stringify(bad)).toThrow('not-a-design');
    }
    for (const bad of [{}, { shapes: [], removed: 1 }, send([5 as unknown as object]), send([], [{ id: S1, at: 0 }]), send([], [{ id: S1, at: '5' }])]) expect(() => f.joinShapes(bad), JSON.stringify(bad)).toThrow('not-a-design');
    expect(files()).toEqual([]);
    // One drawing that is none is named and left out; the others are taken.
    const wrong = [{ drawing: '<svg onload="x"/>' }, { drawing: [] }, { drawing: [{ outer: [[0, 0], [1, 1]], holes: [] }] }, { kind: 'cookie' }, { kind: 'script' }, { name: 'a\u0000b' }, { name: 'x'.repeat(61) }, { savedAt: 'today' }, { at: 1.5 }];
    expect(await f.joinShapes(send([...wrong.map((w, i) => shape({ id: `s_${String(i).padStart(14, 'a')}`, ...w })), shape()]))).toMatchObject({ shapes: [{ id: S1 }], refused: wrong.map((_, i) => `s_${String(i).padStart(14, 'a')}`) });
    await f.joinFilaments(rolls([{ ...roll('Plum'), note: 'more', item: { ...roll('Plum').item, script: 'more' } }]));
    await f.joinShapes(send([shape({ id: S2, name: 'Moon', picture: { outline: '"><script>' }, more: 'x' })]));
    for (const kind of ['filaments', 'shapes'] as const) expect(readFileSync(at(kind), 'utf8')).not.toMatch(/note|more|script|picture/);
    expect(readFileSync(at('times'), 'utf8')).not.toMatch(/"note"|script/);
    // The picture is drawn here, never taken from the device.
    expect((await f.readShapes([S2])).shapes[0]!.picture.outline).toMatch(/^[-MLZ0-9. ]+$/);
  });

  it('D: limits for each list, for one answer and for the folder; what does not fit changes nothing', async () => {
    const f = await DesignFolder.open(folder);
    const many = Array.from({ length: 1200 }, (_, i) => roll(`Colour ${i}`));
    await f.joinFilaments(rolls(many));
    const was = readFileSync(at('filaments'), 'utf8');
    await expect(f.joinFilaments(rolls(many.map((r) => roll(`${r.item.colour} b`))))).rejects.toEqual(word('full'));
    expect(() => f.joinFilaments(rolls(Array.from({ length: 2001 }, (_, i) => roll(`${i}`))))).toThrow('not-a-design');
    expect(readFileSync(at('filaments'), 'utf8')).toBe(was);
    const more = Array.from({ length: 300 }, (_, i) => shape({ id: `s_${String(i).padStart(14, '0')}`, name: `Shape ${i}`, drawing: square(i + 1) }));
    await f.joinShapes(send(more));
    await expect(f.joinShapes(send(more.map((s, i) => ({ ...s, id: `s_${String(i).padStart(14, 'b')}`, name: `Other ${i}` }))))).rejects.toEqual(word('full'));
    expect(kept('shapes').shapes).toHaveLength(300);
    // One answer holds a part; the rest is asked for again.
    const small = await DesignFolder.open(folder, { ...LIMITS, answer: 100 }), ids = more.map((s) => s.id), got = await small.readShapes(ids);
    expect([got.shapes.length > 0, got.shapes.length + got.left.length]).toEqual([true, 300]);
    const tight = await DesignFolder.open(folder, { ...LIMITS, folder: 1000 });
    await expect(tight.joinFilaments(rolls([roll('Plum')]))).rejects.toEqual(word('full'));
    await expect((await DesignFolder.open(folder, { ...LIMITS, shapes: 40_000 })).joinShapes(send([shape({ id: S2, name: 'Big' })]))).rejects.toThrow();
    expect(kept('shapes').shapes).toHaveLength(300);
  });

  it('E: a file that is broken, half or from something else is not read in part and never replaced; what a crash left goes', async () => {
    const f = await DesignFolder.open(folder);
    await f.joinFilaments(rolls([roll('Plum'), roll('Mint')]));
    await f.joinShapes(send([shape()], [{ id: S2, at: T }]));
    const good = { shapes: readFileSync(at('shapes'), 'utf8') };
    // A CSV that is no list of filaments: told why, and not touched.
    const list = csv();
    for (const [bad, why] of [['', 'empty'], ['{"a":1}', 'head'], [`${list}Acme,"PLA`, 'quote'], ['one\r\ntwo', 'head'], [`Brand,Product\n${'a,b\n'.repeat(2001)}`, 'long'], ['x'.repeat(LIMITS.filaments + 1), 'long']]) {
      writeFileSync(at('filaments'), bad!);
      expect(await f.filaments(), why).toMatchObject({ fault: why });
      await expect(f.joinFilaments(rolls([roll('Sky')]))).rejects.toEqual(word('broken'));
      expect(readFileSync(at('filaments'), 'utf8') === bad, why).toBe(true);
    }
    writeFileSync(at('filaments'), list);
    for (const kind of ['shapes'] as const) {
      const one = (JSON.parse(good[kind]) as Record<string, object[]>)[kind]![0]!;
      for (const bad of ['', '{', good[kind].slice(0, -8), 'null', '[]', good[kind].replace('"version": 1', '"version": 2').replace('"version":1', '"version":2'), good[kind].replace(/"at": ?\d+/, '"at":"x"'), JSON.stringify({ ...JSON.parse(good[kind]), [kind]: [one, 5] })]) {
        writeFileSync(at(kind), bad);
        await expect(f.shapes(), bad.slice(0, 40)).rejects.toEqual(word('broken'));
        await expect(f.joinShapes(send([shape({ at: T + 5, name: 'New' })]))).rejects.toEqual(word('broken'));
        expect(readFileSync(at(kind), 'utf8')).toBe(bad);
      }
      writeFileSync(at(kind), good[kind]);
    }
    // Whole again, it goes on. The designs never stopped.
    expect(await inside(f)).toEqual(['Mint 1', 'Plum 1']);
    await f.save(card(), null, design());
    for (const half of ['Filaments.0123456789abcdef.tmp', 'filaments-times.0123456789abcdef.tmp', 'my-shapes.0123456789abcdef.tmp']) writeFileSync(join(folder, half), '{');
    writeFileSync(join(folder, 'my-notes.0123456789abcdef.tmp'), 'of the owner');
    await DesignFolder.open(folder);
    expect(files()).toEqual(['Filaments.csv', 'filaments-times.json', 'my-notes.0123456789abcdef.tmp', 'my-shapes.json', `${A}.wcad`].sort());
  });

  it('F: two devices at once lose nothing, and the same sent twice counts once', async () => {
    const f = await DesignFolder.open(folder), colours = Array.from({ length: 20 }, (_, i) => `Colour ${i}`);
    await Promise.all(colours.map((c) => f.joinFilaments(rolls([roll(c)]))));
    await Promise.all(colours.map((c, i) => f.joinShapes(send([shape({ id: `s_${String(i).padStart(14, '0')}`, name: c, drawing: square(i + 1) })]))));
    expect([(await inside(f))!.length, kept('shapes').shapes!.length]).toEqual([20, 20]);
    const was = readFileSync(at('shapes'), 'utf8');
    await f.joinShapes(send([shape({ id: `s_${'0'.repeat(14)}`, name: 'Colour 0', drawing: square(1) })]));
    expect(readFileSync(at('shapes'), 'utf8')).toBe(was);
  });

  it('L: an empty or an earlier list takes nothing away, and a drawing is never replaced under its id', async () => {
    const f = await DesignFolder.open(folder);
    await f.joinFilaments(rolls([roll('Plum', 3)]));
    await f.joinShapes(send([shape()]));
    await f.joinFilaments(rolls([]));
    await f.joinFilaments(rolls([roll('Plum', 1, T - 1)], [goneRoll('Plum', T - 1)]));
    await f.joinShapes(send([]));
    await f.joinShapes(send([shape({ at: T + 1, name: 'New name', drawing: square(99) })], [{ id: S1, at: T - 1 }]));
    expect(await inside(f)).toEqual(['Plum 3']);
    expect((await f.readShapes([S1])).shapes.map((s) => [s.name, s.text])).toEqual([['New name', JSON.stringify(square())]]);
  });

  it('M: a shape that was removed stays in the file for 30 days', async () => {
    let now = T;
    const f = await DesignFolder.open(folder, LIMITS, () => now), day = 86_400_000;
    await f.joinShapes(send([shape()]));
    await f.joinShapes(send([], [{ id: S1, at: T + 5 }]));
    expect(kept('shapes')).toMatchObject({ shapes: [], removed: [{ id: S1, was: { name: 'Star', drawing: square() } }] });
    expect(await f.shapes()).toEqual({ shapes: [], removed: [{ id: S1, at: T + 5 }] });
    now += 29 * day;
    await (await DesignFolder.open(folder, LIMITS, () => now)).joinShapes(send([shape({ id: S2, at: now })]));
    expect(kept('shapes').removed![0]).toHaveProperty('was');
    now += 2 * day;
    await (await DesignFolder.open(folder, LIMITS, () => now)).joinShapes(send([], [{ id: S2, at: now }]));
    expect(kept('shapes').removed).toEqual([{ id: S1, at: T + 5 }, expect.objectContaining({ id: S2 })]);
  });
});

describe('the fit tests in the folder (W-70b)', () => {
  it('are one small file of a fixed name, joined with what is there, and nothing that is sent is part of a path', async () => {
    const f = await DesignFolder.open(folder);
    expect([await f.fits(), files()]).toEqual([fits([]), []]);
    await f.joinFits(fits([fit(), fit({ printerId: '../../secret', productId: 'C:\\secret' })]));
    await f.joinFits(fits([fit({ at: T - 1, gaps: { peg: 0.3 } })]));
    await f.joinFits(fits([]));
    expect([files(), readdirSync(root)]).toEqual([['my-fit-tests.json'], ['Charm Studio']]);
    expect(kept('fits').tests).toHaveLength(2);
    expect(kept('fits').tests![0]).toEqual(fit());
    expect(await (await DesignFolder.open(folder)).fits()).toEqual(await f.fits());
    // Fields that are none of a test are not kept.
    await f.joinFits(fits([fit({ at: T + 1, note: 'more', gaps: { peg: 0.2, script: 1 } })]));
    expect(readFileSync(at('fits'), 'utf8')).not.toMatch(/note|script/);
    expect((await f.list()).designs).toEqual([]);
  });
  it('refuses what is no test, a link in its place, a damaged file, and one that would get too big', async () => {
    const f = await DesignFolder.open(folder), good = async () => f.joinFits(fits([fit()]));
    for (const bad of [null, [], {}, fits([fit({ gaps: { peg: 9 } })]), fits([fit({ gaps: {} })]), fits([fit({ printerId: 'x'.repeat(61) })]), fits(Array.from({ length: 501 }, (_, i) => fit({ productId: `p${i}` })))]) expect(() => f.joinFits(bad), JSON.stringify(bad)?.slice(0, 80)).toThrow('not-a-design');
    expect(files()).toEqual([]);
    for (const from of [0, 300]) await f.joinFits(fits(Array.from({ length: from ? 200 : 300 }, (_, i) => fit({ productId: `p${from + i}` }))));
    await expect(f.joinFits(fits([fit()]))).rejects.toEqual(word('full'));
    writeFileSync(at('fits'), '{"format":"charm-studio-fit-tests"');
    await expect(good()).rejects.toEqual(word('broken'));
    rmSync(at('fits'));
    mkdirSync(join(root, 'outside'));
    symlinkSync(join(root, 'outside'), at('fits'), 'junction');
    await expect(good()).rejects.toEqual(word('broken'));
    expect(readdirSync(join(root, 'outside'))).toEqual([]);
  });
});

const csv = () => readFileSync(at('filaments'), 'utf8');

describe('Filaments.csv, changed by hand (W-71)', () => {
  /** Saved by Excel or an editor, at this time. */
  const byHand = (text: string, time: number) => { writeFileSync(at('filaments'), text); utimesSync(at('filaments'), time / 1000, time / 1000); };
  const old = (filaments: object[], removed: object[] = []) => JSON.stringify({ format: 'charm-studio-filaments', version: 1, filaments, removed });

  it('what was changed, added or taken out by hand is in the answer and stays; a copy of what was taken out is kept', async () => {
    const f = await DesignFolder.open(folder, LIMITS, () => T + 100_000);
    await f.joinFilaments(rolls([roll('Plum', 2), roll('Mint'), roll('Sand')]));
    byHand(`${csv().replace('Plum,,,2', 'Plum,,,5').replace(/Acme.*Mint.*\r\n/, '')}Other;x\r\nBrandless,PETG,PETG,Sky,#1F79E5,,1,750,300,,,,\r\n`, T + 50_000);
    const said = await f.filaments() as unknown as { rows: { at: number; item: Filament }[]; removed: object[]; bad: object[] };
    expect(await inside(f)).toEqual(['Plum 5', 'Sand 1', 'Sky 1']);
    expect(said.removed).toEqual([goneRoll('Mint', T + 50_000)]);
    expect(said.rows.map((r) => [r.item.colour, r.at])).toEqual([['Plum', T + 50_000], ['Sand', T], ['Sky', T + 50_000]]);
    expect(said.bad).toHaveLength(1);
    expect(gone().filter((n) => /^Filaments\.\d{13}\.csv$/.test(n))).toHaveLength(1);
    expect(readFileSync(join(folder, 'deleted', gone().find((n) => n.startsWith('Filaments'))!), 'utf8')).toContain('Mint');
    // A later change of a device counts, an earlier one does not; the line nobody can read is still there.
    await f.joinFilaments(rolls([roll('Plum', 1, T + 10), roll('Sand', 7, T + 90_000)]));
    expect(await inside(f)).toEqual(['Plum 5', 'Sand 7', 'Sky 1']);
    expect(csv()).toContain('\r\nOther;x\r\n');
    // The same after a restart.
    expect(await inside(await DesignFolder.open(folder))).toEqual(['Plum 5', 'Sand 7', 'Sky 1']);
  });

  it.each(['filaments', 'times'] as const)('a change by hand while the app still writes is seen, and nothing goes over it (right after %s)', async (after) => {
    const f = await DesignFolder.open(folder, LIMITS, () => T + 100_000), own = f as unknown as { write: (id: string, name: string, ...a: unknown[]) => Promise<string> }, write = own.write.bind(f);
    const written = at(after).slice(folder.length + 1);
    let once = true;
    own.write = async (id, name, ...a) => { const mark = await write(id, name, ...a); if (name === written && once) { once = false; byHand(csv().replace('Plum,,,2', 'Plum,,,5'), T + 50_000); } return mark; };
    const { mark } = await f.joinFilaments(rolls([roll('Plum', 2)]));
    expect(once).toBe(false);
    expect(await f.joinFilaments({ ...rolls([]), mark })).not.toHaveProperty('same');
    await f.joinFilaments(rolls([roll('Mint', 1, T + 60_000)]));
    expect(await inside(f)).toEqual(['Mint 1', 'Plum 5']);
    expect(csv()).toContain('Plum,,,5');
  });

  /** The first try for this file is refused, and a person saves it before the next. */
  const heldOnce = (file: string, change: () => void): (() => boolean) => {
    let once = true;
    naming.before = (to) => { if (!once || to !== file) return; once = false; change(); throw Object.assign(new Error('held'), { code: 'EBUSY' }); };
    return () => !once;
  };
  it('a change by hand while the file was held is read first, not written over', async () => {
    const f = await DesignFolder.open(folder, LIMITS, () => T + 100_000);
    await f.joinFilaments(rolls([roll('Plum', 2)]));
    const was = heldOnce(at('filaments'), () => byHand(csv().replace('Plum,,,2', 'Plum,,,5'), T + 50_000));
    await f.joinFilaments(rolls([roll('Mint', 1, T + 60_000)]));
    expect(was()).toBe(true);
    expect(await inside(f)).toEqual(['Mint 1', 'Plum 5']);
    expect(csv()).toContain('Plum,,,5');
  });
  it('nor is a design, or another list', async () => {
    const f = await DesignFolder.open(folder), file = join(folder, `${A}.wcad`);
    await f.save(card(), null, design());
    const other = design(33), text = `{"card":${JSON.stringify(card({ version: V3 }))},\n${other.slice(1)}`, was = heldOnce(file, () => writeFileSync(file, text));
    await expect(f.save(card({ version: V2 }), V1, design(20))).rejects.toEqual(word('changed'));
    expect(was()).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe(text);
    await f.joinPrints(toSend(JOBS, []) as unknown as Record<string, unknown>);
    await f.joinFits(fits([fit()]));
    const before = readFileSync(at('fits'), 'utf8'), again = heldOnce(at('fits'), () => { writeFileSync(at('fits'), `${before}\n\n`); });
    await f.joinFits(fits([fit({ at: T + 1000 })]));
    expect(again()).toBe(true);
    expect(readFileSync(at('fits'), 'utf8')).not.toBe(before);
  });

  it('a change made by hand in the moment the folder has just written or read the file is seen, and not written over', async () => {
    const f = await DesignFolder.open(folder, LIMITS, () => T + 100_000), inner = f as unknown as { write(id: string, ...more: unknown[]): Promise<unknown> }, own = inner.write.bind(f);
    // Between the list and its times.
    let then: (() => void) | null = null;
    inner.write = (id, ...more) => { if (id === 'filaments-times') { then?.(); then = null; } return own(id, ...more); };
    then = () => byHand(csv().replace('Plum,,,2', 'Plum,,,5'), T + 50_000);
    await f.joinFilaments(rolls([roll('Plum', 2), roll('Mint')]));
    expect(then).toBeNull();
    expect(await inside(f)).toEqual(['Mint 1', 'Plum 5']);
    // The same just after a change made by hand was read.
    byHand(csv().replace('Mint,,,1', 'Mint,,,3'), T + 60_000);
    then = () => byHand(csv().replace('Plum,,,5', 'Plum,,,8'), T + 70_000);
    await f.filaments();
    expect(then).toBeNull();
    await f.joinFilaments(rolls([roll('Sand')]));
    expect(await inside(f)).toEqual(['Mint 3', 'Plum 8', 'Sand 1']);
    expect(csv()).toContain('Plum,,,8');
  });

  it('a device that has seen it hears only that; nothing is written when nothing is new', async () => {
    const f = await DesignFolder.open(folder);
    const { mark } = await f.joinFilaments(rolls([roll('Plum', 2)])), was = statSync(at('filaments')).mtimeMs;
    expect(await f.joinFilaments({ ...rolls([]), mark })).toEqual({ mark, same: true });
    await f.joinFilaments(rolls([roll('Plum', 2)]));
    expect(statSync(at('filaments')).mtimeMs).toBe(was);
    byHand(csv().replace(',2,', ',3,'), T + 60_000);
    expect(await f.joinFilaments({ ...rolls([]), mark })).not.toHaveProperty('same');
  });

  it('the times lost or broken: the rows stay, and the broken file is kept', async () => {
    const f = await DesignFolder.open(folder);
    await f.joinFilaments(rolls([roll('Plum', 2)]));
    writeFileSync(at('times'), '{"half');
    expect(await inside(f)).toEqual(['Plum 2']);
    expect(gone().some((n) => n.startsWith('filaments-times.'))).toBe(true);
    rmSync(at('times'));
    expect(await inside(f)).toEqual(['Plum 2']);
    // The CSV itself lost: made again.
    rmSync(at('filaments'));
    expect(await inside(f)).toEqual(['Plum 2']);
    expect(csv()).toContain('Plum');
  });

  it('open in Excel: says so, changes nothing, and takes it when it is closed', async () => {
    const f = await DesignFolder.open(folder);
    await f.joinFilaments(rolls([roll('Plum')]));
    const was = csv();
    // What Windows answers when another program holds the file.
    const held = vi.spyOn(f as unknown as { write: (...a: unknown[]) => Promise<void> }, 'write').mockRejectedValue(Object.assign(new Error('held'), { code: 'EBUSY' }));
    await expect(f.joinFilaments(rolls([roll('Sky')]))).rejects.toMatchObject({ code: 423, word: 'open' });
    expect(csv()).toBe(was);
    held.mockRestore();
    const shut = vi.spyOn(f as unknown as { bytes: (...a: unknown[]) => Promise<Buffer> }, 'bytes').mockRejectedValue(Object.assign(new Error('held'), { code: 'EBUSY' }));
    writeFileSync(at('filaments'), was.replace('Plum', 'Plum red'));
    await expect(f.filaments()).rejects.toMatchObject({ code: 423, word: 'open' });
    shut.mockRestore();
    writeFileSync(at('filaments'), was);
    await f.joinFilaments(rolls([roll('Sky')]));
    expect(await inside(f)).toEqual(['Plum 1', 'Sky 1']);
  });

  it('takes the list of before over once, by the names of the catalogue, and keeps its file for good', async () => {
    let now = T;
    mkdirSync(folder);
    writeFileSync(at('before'), old([{ productId: 'GFA00', colour: 'Jade White', rolls: 2, at: T - 5 }, { productId: 'v:gone', colour: 'Sky', rolls: 1, at: 1 }], [{ productId: 'GFA00', colour: 'Black', at: T - 9 }]));
    const f = await DesignFolder.open(folder, LIMITS, () => now);
    expect(await inside(f)).toEqual(['Jade White 2', 'Sky 1']);
    expect(csv()).toContain('Bambu Lab,PLA Basic,PLA,Jade White,#FFFFFF,10100,2,1000,,');
    expect([existsSync(at('before')), gone().filter((n) => n.startsWith('my-filaments.'))]).toEqual([false, [`my-filaments.${T}.json`]]);
    now += 400 * 86_400_000;
    await DesignFolder.open(folder, LIMITS, () => now);
    expect(gone()).toContain(`my-filaments.${T}.json`);
    // One that cannot be read stays where it is.
    writeFileSync(at('before'), '{"half');
    expect(await inside(f)).toEqual(['Jade White 2', 'Sky 1']);
    expect(existsSync(at('before'))).toBe(true);
  });

  it('nothing that a device sends runs in Excel', async () => {
    const f = await DesignFolder.open(folder);
    await f.joinFilaments(rolls([roll('=1+1', 1, T, { notes: '=HYPERLINK("http://x")', shop: '@SUM(A1)', more: { '=cmd': '+1' } })]));
    expect(csv().replace(/^\uFEFF/, '').split(/\r\n|,/).filter((c) => /^"?[=+@-]/.test(c))).toEqual([]);
    expect(await inside(f)).toEqual(['=1+1 1']);
  });
});

describe('saved prints that wait (W-71)', () => {
  const job = (id: string, grams: number): Job => jobOf({ id, name: 'Bunny', about: true, uses: [{ of: { productId: null, vendor: 'Example', name: 'PLA Test', colourName: 'Blue', hex: '#1F79E5' }, grams }] })!;
  const sent = (rows: [Job, number][], removed: { key: string; at: number }[] = []) => ({ ...toSend(JOBS, []), rows: rows.map(([item, at]) => ({ key: item.id, at, item })), removed }) as unknown as Record<string, unknown>;

  it('are joined from two devices, each design once, and stay after a restart', async () => {
    const f = await DesignFolder.open(folder);
    await Promise.all([f.joinPrints(sent([[job('design a', 84), 10]])), f.joinPrints(sent([[job('design a', 90), 20], [job('design b', 12), 5]]))]);
    await f.joinPrints(sent([], [{ key: 'design b', at: 30 }]));
    // An earlier list takes nothing away and brings nothing back.
    await f.joinPrints(sent([[job('design a', 84), 10], [job('design b', 12), 5]]));
    const there = readSent(JOBS, await (await DesignFolder.open(folder)).prints())!;
    expect([...there.values()].map((e) => [e.key, e.at, e.item?.uses[0]!.grams])).toEqual([['design a', 20, 90], ['design b', 30, undefined]]);
    expect(files()).toEqual(['saved-prints.json']);
  });

  it('C, D and E: only what the app can read, not too many, and a broken file is never replaced', async () => {
    const f = await DesignFolder.open(folder), good = job('design a', 84);
    for (const bad of [{}, { ...sent([]), kind: 'filaments' }, sent([[{ ...good, id: '../a\n' } as Job, 1]]), sent([[{ ...good, uses: [{ of: { ...good.uses[0]!.of, hex: 'url(x)' }, grams: 1 }] }, 1]]), sent([[{ ...good, uses: [{ ...good.uses[0]!, grams: -1 }] }, 1]]), sent([[{ ...good, uses: [{ ...good.uses[0]!, more: 1 }] } as unknown as Job, 1]])]) {
      expect(() => f.joinPrints(bad), JSON.stringify(bad)).toThrow('not-a-design');
    }
    await f.joinPrints(sent(Array.from({ length: JOBS.most }, (_, i): [Job, number] => [job(`design ${i}`, 1), 1])));
    await expect(f.joinPrints(sent([[good, 1]]))).rejects.toEqual(word('full'));
    writeFileSync(join(folder, LISTS.prints), '{"format":');
    await expect(f.joinPrints(sent([[good, 1]]))).rejects.toEqual(word('broken'));
    expect(readFileSync(join(folder, LISTS.prints), 'utf8')).toBe('{"format":');
  });
});

describe('what was learned in the folder (W-72)', () => {
  const fact = (over: object = {}) => ({ about: 'print-minutes', of: 'e-1', when: T, app: '1.0.0', situation: { colours: 'one' }, usual: 10, proposed: 10, kept: 12, from: 'slice', by: 'd-pc', n: 1, ...over });
  /** `seen`: up to which number this device has seen the entries of `d-pc`, on which all of them are made. */
  const learned = (decisions: object[], seen = decisions.length) => ({ format: 'charm-studio-learned', version: 1, seen: seen ? { 'd-pc': seen } : {}, decisions });
  it('is one small file of a fixed name, joined with what is there; what is forgotten on one device stays gone', async () => {
    const f = await DesignFolder.open(folder);
    expect([await f.learned(), files()]).toEqual([learned([]), []]);
    const both = learned([fact(), fact({ of: 'e-2', n: 2 })]);
    await f.joinLearned(both);
    await f.joinLearned({ ...both, seen: { ...both.seen, 'd-phone': 5 }, decisions: [...both.decisions, fact({ by: 'd-phone', n: 5, when: T - 1, kept: 99 })] });
    // Removed there; a device that was away still has it.
    await f.joinLearned(learned([fact()], 2));
    await f.joinLearned(both);
    expect([files(), readdirSync(root)]).toEqual([['what-i-learned.json'], ['Charm Studio']]);
    expect(await (await DesignFolder.open(folder)).learned()).toEqual({ ...learned([fact()]), seen: { 'd-pc': 2, 'd-phone': 5 } });
    expect((await f.list()).designs).toEqual([]);
  });
  it('refuses what is no entry, a name or a path in one, a link in its place and a damaged file', async () => {
    const f = await DesignFolder.open(folder), good = async () => f.joinLearned(learned([fact()]));
    for (const bad of [null, [], {}, learned([fact({ about: '../../secret' })]), learned([fact({ situation: { model: 'My Figure.3mf' } })]), learned([fact({ from: 'guess' })]), { ...learned([]), seen: { 'C:\\x': 1 } }, learned([fact()], 0), learned([fact({ by: undefined })])]) expect(() => f.joinLearned(bad), JSON.stringify(bad)?.slice(0, 80)).toThrow('not-a-design');
    expect(files()).toEqual([]);
    writeFileSync(at('learned'), '{"format":"charm-studio-learned"');
    await expect(good()).rejects.toEqual(word('broken'));
    expect(readFileSync(at('learned'), 'utf8')).toBe('{"format":"charm-studio-learned"');
    rmSync(at('learned'));
    mkdirSync(join(root, 'outside'));
    symlinkSync(join(root, 'outside'), at('learned'), 'junction');
    await expect(good()).rejects.toEqual(word('broken'));
    expect(readdirSync(join(root, 'outside'))).toEqual([]);
  });
});

describe('who may ask for my filaments and my shapes', () => {
  const paths = [['GET', '/filaments'], ['GET', '/shapes'], ['GET', '/prints'], ['POST', '/filaments'], ['POST', '/shapes'], ['POST', '/shapes/read'], ['POST', '/prints'], ['GET', '/fits'], ['POST', '/fits'], ['GET', '/learned'], ['POST', '/learned']] as const;
  const all = async (s: Awaited<ReturnType<typeof serve>>, over: Record<string, string | undefined>) => {
    const codes = [];
    for (const [method, p] of paths) codes.push((await s.ask(method, `${AT}${p}`, { ...(method === 'POST' ? s.writes : s.good), ...over }, method === 'GET' ? '' : JSON.stringify(p === '/learned' ? { format: 'charm-studio-learned', version: 1, seen: { d: 1 }, decisions: [{ about: 'x', of: 'y', when: 1, app: '1.0.0', situation: {}, usual: 1, proposed: 1, kept: 1, by: 'd', n: 1 }] } : p === '/fits' ? fits([fit()]) : p === '/filaments' ? rolls([roll('Plum')]) : p === '/shapes' ? send([shape()]) : p === '/prints' ? toSend(JOBS, [{ key: 'design a', at: 1, item: jobOf({ id: 'design a', name: 'Bunny', about: true, uses: [{ of: { productId: null, vendor: '', name: 'PLA Test', colourName: 'Blue', hex: '#1F79E5' }, grams: 84 }] }) }]) : { ids: [S1] }))).code);
    return codes;
  };

  it('the owner, at the address of the app', async () => {
    const s = await serve({}, true, true);
    expect((await s.ask('GET', '/__charm_status', s.good)).body).toBe('{"designs":true,"lists":true}');
    expect(await all(s, {})).toEqual(paths.map(() => 200));
    expect(files()).toEqual(['Filaments.csv', 'filaments-times.json', 'my-fit-tests.json', 'my-shapes.json', 'saved-prints.json', 'what-i-learned.json']);
    // The designs work beside them.
    expect((await s.save()).code).toBe(200);
  });

  it('G and H: nobody else, nobody from Funnel, and no other website', async () => {
    const s = await serve({}, true, true), no = paths.map(() => 403);
    for (const over of [{ 'Tailscale-User-Login': undefined }, { 'Tailscale-User-Login': 'other@example.com' }, { 'Tailscale-Funnel-Request': '?1' }, { Origin: 'https://evil.example' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': undefined }, { 'X-Charm-Designs': undefined }, { Host: 'evil.example' }]) {
      expect(await all(s, over), JSON.stringify(over)).toEqual(no);
    }
    expect((await s.ask('GET', '/__charm_status', { ...s.good, 'Tailscale-User-Login': 'other@example.com' })).body).toBe('{}');
    expect(await all(s, { 'Content-Type': 'text/plain' })).toEqual(paths.map(([method]) => (method === 'GET' ? 200 : 415)));
    for (const method of ['PUT', 'DELETE', 'PATCH']) expect((await s.ask(method, `${AT}/filaments`, s.writes)).code).toBe(405);
    expect(files()).toEqual([]);
  });

  it('D: too much in one go is not read to its end', async () => {
    const s = await serve({ filaments: 1000, prints: 1000, shapes: 1000 }, true, true), long = 'x'.repeat(5000);
    for (const p of ['/filaments', '/prints', '/shapes', '/shapes/read']) expect((await s.ask('POST', `${AT}${p}`, s.writes, JSON.stringify({ long }))).code, p).toBe(413);
  });

  it('I and J: answers are data only, and neither they nor the log hold a path, a name or the login', async () => {
    const logs = (['log', 'info', 'warn', 'error'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
    const s = await serve({}, true, true);
    expect(await all(s, {})).toEqual(paths.map(() => 200));
    const read = await s.ask('GET', `${AT}/filaments`, s.good);
    expect(read.headers).toMatchObject({ 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' });
    expect(read.headers['content-disposition']).toContain('attachment');
    writeFileSync(at('filaments'), '{"secret');
    writeFileSync(at('shapes'), '{"secret');
    const bad = [await s.ask('GET', `${AT}/filaments`, s.good), await s.ask('GET', `${AT}/shapes`, s.good), await s.ask('POST', `${AT}/filaments`, s.writes, '{"secret'), await s.ask('POST', `${AT}/shapes`, s.writes, '{"shapes":["secret"],"removed":[]}')];
    expect(JSON.parse(bad[0]!.body)).toEqual({ mark: expect.any(String) as unknown, fault: 'head', line: 1 });
    expect(bad.slice(1).map((r) => [r.code, r.body])).toEqual([[409, '{"error":"broken"}'], [422, '{"error":"not-a-design"}'], [422, '{"error":"not-a-design"}']]);
    expect(logs.flatMap((l) => l.mock.calls)).toEqual([]);
    logs.forEach((l) => l.mockRestore());
  });

  it('K: off unless its own switch says so, also when the designs are on', async () => {
    const s = await serve();
    expect((await s.ask('GET', '/__charm_status', s.good)).body).toBe('{"designs":true}');
    expect(await all(s, {})).toEqual(paths.map(() => 404));
    expect(files()).toEqual([]);
    expect([listsSetting({}), listsSetting({ CHARM_DESIGNS_LISTS: ' ' }), listsSetting({ CHARM_DESIGNS_LISTS: 'on' })]).toEqual([false, false, true]);
    for (const wrong of ['1', 'true', 'off', 'ON']) expect(() => listsSetting({ CHARM_DESIGNS_LISTS: wrong })).toThrow('CHARM_DESIGNS_LISTS');
    // It switches nothing on by itself.
    expect(designSettings({ CHARM_DESIGNS_LISTS: 'on' })).toBeNull();
  });
});

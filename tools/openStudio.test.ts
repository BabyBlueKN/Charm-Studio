/** "Open on the computer" (W-85): who may ask, what gets into the folder, and what the program is given. The program is a stand-in: no Bambu Studio is started. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectConfig, writeBambu3mf } from '@charm-studio/bambu3mf';
import { resolvePreset } from '@charm-studio/catalog';
import { bambuPresets } from '@charm-studio/catalog/presets';
// @ts-expect-error plain JavaScript, run by node as it is
import { appServer } from './host.mjs';
import { fileName, LIMITS, STUDIO_PATH as AT, studioRequests, studioSettings } from './openStudio';

const LOGIN = 'owner@example.com', HOST = 'pc.example.ts.net', SITE = `https://${HOST}`;
// The stand-in writes down what it was given, and stays open for a moment as a window does.
const FAKE = `
import { writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
const here = process.argv[2], to = join(here, 'given-' + process.pid + '.json');
writeFileSync(to + '.tmp', JSON.stringify({ args: process.argv.slice(3), charm: Object.keys(process.env).filter((k) => /^charm_/i.test(k)) }));
renameSync(to + '.tmp', to);`;
let root = '', folder = '', project: Uint8Array;
const servers: Server[] = [];
beforeAll(() => {
  const preset = (kind: 'machine' | 'process' | 'filament', name: string) => resolvePreset(bambuPresets, kind, name), square = { positions: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10], indices: [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3] };
  project = writeBambu3mf({ objects: [{ name: 'Bunny', mesh: square, position: [100, 100, 0], filament: 1, settings: {}, ranges: [] }], plates: [{ name: 'Plate 1', objects: [0] }], bambuVersion: '02.09.02.65', title: 'Bunny',
    projectSettings: projectConfig({ machine: preset('machine', 'Bambu Lab A1 0.4 nozzle'), machineName: 'Bambu Lab A1 0.4 nozzle', process: preset('process', '0.20mm Standard @BBL A1'), processName: '0.20mm Standard @BBL A1', processOverrides: {}, bedType: 'Textured PEI Plate', bambuVersion: '02.09.02.65',
      filaments: [{ preset: preset('filament', 'Bambu PLA Basic @BBL A1'), presetName: 'Bambu PLA Basic @BBL A1', filamentId: 'GFA00', colour: '#FF0000', extruder: 1, overrides: {} }] }) });
});
beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'charm-open-test-')));
  folder = join(root, 'files');
  mkdirSync(folder);
  writeFileSync(join(root, 'fake.mjs'), FAKE);
});
afterEach(async () => {
  for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise((done) => { s.close(done); }); }
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
async function serve(limits: Partial<typeof LIMITS> = {}, program = process.execPath) {
  const studio = studioRequests({ folder, login: LOGIN, site: SITE }, { program, before: [join(root, 'fake.mjs'), root], limits: { ...LIMITS, ...limits } }), server = appServer({ files: new Map(), rules: '' }, null, null, null, studio) as Server;
  servers.push(server);
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  const good = { Host: HOST, 'Tailscale-User-Login': LOGIN, 'X-Forwarded-For': '100.64.0.2', 'Sec-Fetch-Site': 'same-origin' };
  const ask = (method: string, path: string, headers: Record<string, string | undefined>, body: Uint8Array = new Uint8Array()) => new Promise<{ code: number; body: string }>((done, fail) => {
    const set = Object.fromEntries(Object.entries({ ...good, ...headers }).filter(([, v]) => v !== undefined)) as Record<string, string>;
    request({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path, method, headers: { ...set, ...(method === 'POST' && { 'Content-Length': String(body.length) }) } }, (r) => {
      let text = '';
      r.setEncoding('utf8').on('data', (d: string) => { text += d; }).on('end', () => done({ code: r.statusCode!, body: text }));
    }).on('error', fail).end(body);
  });
  const send = (body = project, headers: Record<string, string | undefined> = {}, path = AT) => ask('POST', path, { Origin: SITE, 'Content-Type': 'model/3mf', 'X-Charm-Studio': '1', 'X-Charm-Name': encodeURIComponent('Bunny.3mf'), ...headers }, body);
  return { ask, send };
}
const given = () => readdirSync(root).filter((f) => /^given-\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(root, f), 'utf8')) as { args: string[]; charm: string[] });
const opened = async (n: number) => { await vi.waitFor(() => expect(given()).toHaveLength(n), { timeout: 10_000 }); return given(); };

describe('a file for Bambu Studio on this computer', () => {
  it('is put into the folder, and the program gets that file and nothing else', async () => {
    vi.stubEnv('CHARM_PRINTERS', 'secret');
    const { send } = await serve();
    expect(await send()).toEqual({ code: 200, body: '{"opened":true}' });
    expect(await opened(1)).toEqual([{ args: [join(folder, 'Bunny.3mf')], charm: [] }]);
    // Written anew by the check, with everything that was in it.
    const was = unzipSync(project), now = unzipSync(readFileSync(join(folder, 'Bunny.3mf')));
    expect(Object.keys(now).sort()).toEqual(Object.keys(was).sort());
    expect(strFromU8(now['3D/3dmodel.model']!)).toBe(strFromU8(was['3D/3dmodel.model']!));
  });
  it('never takes the place of another one', async () => {
    writeFileSync(join(folder, 'Bunny.3mf'), 'mine');
    const { send } = await serve();
    expect([(await send()).code, (await send()).code]).toEqual([200, 200]);
    await opened(2);
    expect(readdirSync(folder).sort()).toEqual(['Bunny (2).3mf', 'Bunny (3).3mf', 'Bunny.3mf']);
    expect(readFileSync(join(folder, 'Bunny.3mf'), 'utf8')).toBe('mine');
  });
  it('is refused when it is no project of ours, and nothing is written or started', async () => {
    const { send } = await serve(), files = unzipSync(project), at = 'Metadata/project_settings.config';
    const bad = zipSync({ ...files, [at]: strToU8(JSON.stringify({ ...JSON.parse(strFromU8(files[at]!)) as object, post_process: ['calc.exe'] })) });
    expect(await send(strToU8('no project'))).toEqual({ code: 422, body: '{"error":"not-a-project"}' });
    expect(await send(bad)).toEqual({ code: 422, body: '{"error":"starts-programs"}' });
    expect((await send(project, { 'Content-Type': 'text/plain' })).code).toBe(415);
    expect([readdirSync(folder), given()]).toEqual([[], []]);
  });
  it('is refused when it is too large, while another one is opened, and after too many', async () => {
    expect((await (await serve({ file: project.length - 1 })).send()).body).toBe('{"error":"too-big"}');
    const { send } = await serve({ requestsPerMinute: 3 }), both = await Promise.all([send(), send()]);
    expect(both.map((r) => r.code).sort()).toEqual([200, 429]);
    await send();
    expect((await send()).code).toBe(429);
    await opened(2);
  });
  it('is not taken without the program or the folder, and the page is not told that it can be', async () => {
    const gone = await serve({}, join(root, 'nothing.exe')), status = '/__charm_status';
    expect([(await gone.send()).body, (await gone.ask('GET', status, {})).body]).toEqual(['{"error":"no-studio"}', '{}']);
    const here = await serve();
    expect((await here.ask('GET', status, {})).body).toBe('{"studio":true}');
    rmSync(folder, { recursive: true });
    expect([(await here.send()).body, (await here.ask('GET', status, {})).body]).toEqual(['{"error":"no-studio"}', '{}']);
    expect(existsSync(folder)).toBe(false);
  });
});

describe('who may ask', () => {
  it('only the owner, from the app itself', async () => {
    const { ask, send } = await serve();
    for (const wrong of [{ 'Tailscale-User-Login': 'someone@example.com' }, { 'Tailscale-User-Login': undefined }, { Host: 'elsewhere.example.ts.net' }, { 'Tailscale-Funnel-Request': '?1' }, { 'Sec-Fetch-Site': 'cross-site' }, { Origin: 'https://elsewhere.example' }, { Origin: undefined }, { 'X-Charm-Studio': undefined }]) expect((await send(project, wrong)).code, JSON.stringify(wrong)).toBe(403);
    expect((await ask('GET', AT, { 'X-Charm-Studio': '1' })).code).toBe(405);
    expect((await send(project, {}, `${AT}/x`)).code).toBe(404);
    expect((await ask('GET', '/__charm_status', { 'Tailscale-User-Login': 'someone@example.com' })).body).toBe('{}');
    expect([readdirSync(folder), given()]).toEqual([[], []]);
  });
  it('is nobody when nothing is set, and it is never half on', () => {
    const all = { CHARM_OPEN: join(root, 'files'), CHARM_OPEN_LOGIN: LOGIN, CHARM_OPEN_SITE: SITE };
    expect(studioSettings({})).toBeNull();
    expect(studioSettings(all)).toEqual({ folder, login: LOGIN, site: SITE });
    for (const k of Object.keys(all)) expect(() => studioSettings({ ...all, [k]: '' })).toThrow(k);
    expect(() => studioSettings({ ...all, CHARM_OPEN: 'files' })).toThrow('full path');
    expect(() => studioSettings({ ...all, CHARM_OPEN: join(root, 'files', 'x') }, root)).toThrow('folder of the app');
  });
});

it('a name stays a plain name', () => {
  const of = (s: string) => fileName(encodeURIComponent(s));
  expect(of('Häschen, 11 cm (A1).3mf')).toBe('Häschen, 11 cm (A1)');
  expect(of('..\\..\\Windows/x:y|"z".3mf')).toBe('Windows x y z');
  expect(of('--slice 0')).toBe('slice 0');
  for (const none of ['', '...', 'CON', 'nul.3mf', 'com1.txt']) expect(of(none), none).toBe('Charm Studio print');
  expect([fileName(undefined), fileName('%'), fileName(['a'])]).toEqual(Array(3).fill('Charm Studio print'));
  expect(of('a'.repeat(300))).toHaveLength(80);
});

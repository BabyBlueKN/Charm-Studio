/** Slicing on the owner's PC (W-65). Each line of "Security" in docs/design/PRINT_WORKSPACE.md has its test here. The program is a stand-in: no Bambu Studio is started. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectConfig, writeBambu3mf, type Config, type ProjectInput } from '@charm-studio/bambu3mf';
import { resolvePreset } from '@charm-studio/catalog';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { CODE_NAMES, FILAMENT_CODE_NAMES, FILAMENT_SETTINGS, PRINT_SETTINGS } from '@charm-studio/printopt';
// @ts-expect-error plain JavaScript, run by node as it is
import { appServer } from './host.mjs';
import { LIMITS, SLICER_PATH as AT, slicerRequests, slicerSettings, type Limits, type SlicerRequests, warnedOf } from './slicer';

const LOGIN = 'owner@example.com', HOST = 'pc.example.ts.net', SITE = `https://${HOST}`;
let root = '', program = '', base = '';
const running: { server: Server; slicer: SlicerRequests }[] = [];

// The stand-in: does what `mode` says, and writes down what it was given.
const FAKE = `
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
const here = process.argv[2], args = process.argv.slice(3), out = args[args.indexOf('--outputdir') + 1], mode = readFileSync(join(here, 'mode'), 'utf8');
writeFileSync(join(here, 'given.json'), JSON.stringify({ args, env: process.env, cwd: process.cwd(), files: readdirSync('.') }));
writeFileSync(join(here, 'in.3mf'), readFileSync(args.at(-1)));
console.log('secret ' + out); console.error('secret ' + out);
if (mode === 'hang') {
  const beat = "setInterval(() => require('node:fs').appendFileSync(" + JSON.stringify(join(here, 'beat')) + ", 'x'), 50)";
  writeFileSync(join(out, 'plate_1.gcode'), 'first');
  spawn(process.execPath, ['-e', beat], { stdio: 'ignore' });
  setInterval(() => {}, 1000);
} else if (mode === 'fail') process.exit(3);
else if (mode === 'memory') { globalThis.kept = Buffer.alloc(400 * 2 ** 20, 1); setInterval(() => {}, 1000); }
else if (mode === 'big') { writeFileSync(join(out, 'plate_1.gcode'), Buffer.alloc(5000)); setInterval(() => {}, 1000); }
else if (mode !== 'nothing') {
  writeFileSync(join(out, 'plate_1.gcode'), '<script>alert(1)</script>');
  writeFileSync(join(out, 'plate_2.gcode'), 'G1 X1');
  writeFileSync(join(out, 'result.json'), mode === 'warns' ? JSON.stringify({ sliced_plates: [{ id: 1, warning_message: 'It seems object secret has floating regions. Please re-orient' }, { id: 2, warning_message: '' }] }) : 'secret');
  writeFileSync(join(out, 'plate_x.gcode'), 'secret');
}`;
const mode = (m: string) => writeFileSync(join(root, 'mode'), m);
beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'charm-slicer-test-')));
  base = join(root, 'jobs');
  program = join(root, 'fake.mjs');
  writeFileSync(program, FAKE);
  mode('ok');
});
afterEach(async () => {
  for (const { server, slicer } of running.splice(0)) {
    await slicer.close();
    server.closeAllConnections();
    await new Promise((done) => { server.close(done); });
  }
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

type Answer = { code: number; headers: IncomingHttpHeaders; body: string };
async function serve(limits: Partial<Limits> = {}, before = [program, root], exe = process.execPath) {
  const slicer = slicerRequests({ login: LOGIN, site: SITE }, { program: exe, before, base, limits: { ...LIMITS, ...limits } });
  const server = appServer({ files: new Map(), rules: '' }, null, slicer) as Server;
  running.push({ server, slicer });
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  const port = (server.address() as AddressInfo).port;
  const good = { Host: HOST, 'Tailscale-User-Login': LOGIN, 'X-Forwarded-For': '100.64.0.2', 'Sec-Fetch-Site': 'same-origin', 'X-Charm-Slicer': '1' };
  const writes = { ...good, Origin: SITE, 'Content-Type': 'model/3mf' };
  const ask = (method: string, path: string, headers: Record<string, string | undefined>, body: Uint8Array | string = '') => new Promise<Answer>((done, fail) => {
    const set = Object.fromEntries(Object.entries(headers).filter(([, v]) => v !== undefined)) as Record<string, string>;
    request({ host: '127.0.0.1', port, path, method, headers: { ...set, ...(method === 'POST' && { 'Content-Length': String(Buffer.byteLength(body)) }) } }, (r) => {
      let text = '';
      r.setEncoding('utf8').on('data', (d: string) => { text += d; }).on('end', () => done({ code: r.statusCode!, headers: r.headers, body: text }));
    }).on('error', fail).end(body);
  });
  const get = (path: string, headers = {}) => ask('GET', `${AT}${path}`, { ...good, ...headers });
  const send = (project: Uint8Array | string = plainProject, headers = {}) => ask('POST', AT, { ...writes, ...headers }, project);
  const stop = (id: string) => ask('POST', `${AT}/${id}/stop`, writes);
  const state = async (id: string) => JSON.parse((await get(`/${id}`)).body) as { state: string; why?: string; of: number; plates: { plate: number; bytes: number }[] };
  const until = async (id: string, ...states: string[]) => { let s = await state(id); await vi.waitFor(async () => { s = await state(id); expect(states).toContain(s.state); }, { timeout: 20_000, interval: 50 }); return s; };
  /** Sends a project and waits for how it ends. */
  const run = async (project?: Uint8Array | string) => { const id = (JSON.parse((await send(project)).body) as { job: string }).job; return { id, ...(await until(id, 'done', 'failed', 'stopped')) }; };
  return { port, ask, get, send, stop, state, until, run, good, writes, slicer };
}
const left = () => (existsSync(base) ? readdirSync(base) : []);
/** The page is told at once; the folder goes right after that. */
const empty = () => vi.waitFor(() => expect(left()).toEqual([]), { timeout: 10_000 });
const given = () => JSON.parse(readFileSync(join(root, 'given.json'), 'utf8')) as { args: string[]; env: Record<string, string>; cwd: string; files: string[] };

const SQUARE = { positions: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10], indices: [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3] };
const preset = (kind: 'machine' | 'process' | 'filament', name: string) => resolvePreset(bambuPresets, kind, name);
let settings: Config, plainProject: Uint8Array, fullProject: Uint8Array;
beforeAll(() => {
  settings = projectConfig({ machine: preset('machine', 'Bambu Lab A1 0.4 nozzle'), machineName: 'Bambu Lab A1 0.4 nozzle', process: preset('process', '0.20mm Standard @BBL A1'), processName: '0.20mm Standard @BBL A1', processOverrides: { wall_loops: '3' },
    filaments: [{ preset: preset('filament', 'Bambu PLA Basic @BBL A1'), presetName: 'Bambu PLA Basic @BBL A1', filamentId: 'GFA00', colour: '#FF0000', extruder: 1, overrides: {} }], bedType: 'Textured PEI Plate', bambuVersion: '02.09.02.65' });
  const one: ProjectInput = { objects: [{ name: 'Bunny', mesh: SQUARE, position: [100, 100, 0], filament: 1, settings: {}, ranges: [] }], plates: [{ name: 'Plate 1', objects: [0] }], projectSettings: settings, bambuVersion: '02.09.02.65', title: 'Bunny' };
  plainProject = writeBambu3mf(one);
  // Everything that the writer can write.
  fullProject = writeBambu3mf({ ...one, title: 'Hase & "Igel" <3 ../é', objects: [
    { ...one.objects[0]!, name: 'C:\\x & <y> \'é\'', mesh: { ...SQUARE, paint: [1, 0, 0, 0], marks: new Map([['paint_supports', new Map([[1, '4']])]]), mirrored: true }, settings: { wall_loops: '2', enable_support: '1' }, partSettings: { sparse_infill_density: '15%' },
      ranges: [{ minZ: 0, maxZ: 2, settings: { layer_height: '0.12', extruder: '1' } }], extra: [{ name: 'Purge piece', mesh: SQUARE, filament: 1, settings: { wall_loops: '2' } }, { name: 'No', mesh: SQUARE, filament: 0, settings: {}, kind: 'support_blocker' }],
      layers: '0;0.2;1;0.2', ears: [[1, 2, 0, 5]] },
    { ...one.objects[0]!, copyOf: 0, position: [150, 100, 0] }],
  plates: [{ name: 'A/B', objects: [0], filamentMapMode: 'Manual', filamentMaps: [1], printSequence: 'by object', more: { bed_type: 'Textured PEI Plate', spiral_mode: 'true', first_layer_print_sequence: '1', other_layers_print_sequence: '2 3 1', other_layers_print_sequence_nums: '1' }, events: [{ z: 1, type: 4, filament: 1, colour: '', extra: 'a', code: 'M400\n;"é"' }] }, { name: 'B', objects: [1] }] });
});
/** The project with some of its files changed, or taken out. */
function changed(files: Record<string, string | ((was: string) => string) | null>, from = plainProject, how: object = {}): Uint8Array {
  const z: Zippable = { ...unzipSync(from) };
  for (const [name, to] of Object.entries(files)) {
    if (to === null) delete z[name];
    else z[name] = [strToU8(typeof to === 'string' ? to : to(strFromU8(z[name] as Uint8Array))), how];
  }
  return zipSync(z);
}
const CFG = 'Metadata/project_settings.config', PARTS = 'Metadata/model_settings.config', MAIN = '3D/3dmodel.model', MESH = '3D/Objects/object_1.model';
const withSettings = (more: object) => changed({ [CFG]: (t) => JSON.stringify({ ...JSON.parse(t) as object, ...more }) });
/** The same bytes with one name in place of another of the same length, in the list and at the file. */
function renamed(zip: Uint8Array, from: string, to: string): Uint8Array {
  const b = Buffer.from(zip);
  for (let i = b.indexOf(from); i >= 0; i = b.indexOf(from, i + 1)) b.write(to, i, 'latin1');
  return b;
}

describe('who may ask', () => {
  it('is off unless it is switched on completely', async () => {
    const server = appServer({ files: new Map(), rules: '' }) as Server;
    await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    expect([(await fetch(at + AT)).status, (await fetch(at + AT, { method: 'POST' })).status, await (await fetch(`${at}/__charm_status`)).text()]).toEqual([404, 405, '{}']);
    await new Promise((done) => { server.close(done); });
    const all = { CHARM_SLICER: 'on', CHARM_SLICER_LOGIN: 'Owner@Example.com', CHARM_SLICER_SITE: SITE };
    expect(slicerSettings({})).toBeNull();
    // The settings of the folder for designs do not switch this on.
    expect(slicerSettings({ CHARM_DESIGNS_FOLDER: 'C:\\x', CHARM_DESIGNS_LOGIN: LOGIN, CHARM_DESIGNS_SITE: SITE })).toBeNull();
    expect(slicerSettings(all)).toEqual({ program: 'C:\\Program Files\\Bambu Studio\\bambu-studio.exe', login: LOGIN, site: SITE });
    expect(slicerSettings({ ...all, CHARM_SLICER: 'D:\\Bambu\\bambu-studio.exe' })?.program).toBe('D:\\Bambu\\bambu-studio.exe');
    for (const k of Object.keys(all)) expect(() => slicerSettings({ ...all, [k]: ' ' })).toThrow(k);
    for (const p of ['true', 'bambu-studio.exe', 'C:\\Windows\\System32\\cmd.exe', '\\\\server\\share\\bambu-studio.exe', 'C:\\bambu-studio.exe --x']) expect(() => slicerSettings({ ...all, CHARM_SLICER: p }), p).toThrow('CHARM_SLICER must be');
    for (const site of [`http://${HOST}`, `${SITE}/`, 'pc']) expect(() => slicerSettings({ ...all, CHARM_SLICER_SITE: site })).toThrow('CHARM_SLICER_SITE');
  });

  it('only the sign-in of the owner, at the address of the app, from the app itself, and never through Funnel', async () => {
    const { ask, get, send, good, writes, run } = await serve();
    expect((await ask('GET', '/__charm_status', good)).body).toBe('{"slicer":true}');
    const { id } = await run();
    const wrong: Record<string, string | undefined>[] = [{ 'Tailscale-User-Login': undefined }, { 'Tailscale-User-Login': 'other@example.com' }, { 'Tailscale-Funnel-Request': '?1' }, { Host: 'evil.example' }, { Host: '127.0.0.1' }, { Host: `${HOST}:8443` },
      { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' }, { 'Sec-Fetch-Site': undefined }, { 'X-Charm-Slicer': undefined }, { Origin: 'https://evil.example' }, { Origin: 'null' }];
    for (const headers of wrong) {
      const name = JSON.stringify(headers);
      expect((await send(plainProject, headers)).code, name).toBe(403);
      for (const path of [`/${id}`, `/${id}/1`]) expect((await get(path, headers)).code, name).toBe(403);
      expect((await ask('POST', `${AT}/${id}/stop`, { ...writes, ...headers })).code, name).toBe(403);
    }
    expect((await send(plainProject, { Origin: undefined })).code).toBe(403);
    // The mark of the folder for designs does not open this.
    expect((await get(`/${id}`, { 'X-Charm-Slicer': undefined, 'X-Charm-Designs': '1' })).code).toBe(403);
    expect((await ask('GET', '/__charm_status', { ...good, 'Tailscale-User-Login': 'other@example.com' })).body).toBe('{}');
    // Another website is never told that it may ask.
    const may = await ask('OPTIONS', AT, { Host: HOST, 'Tailscale-User-Login': LOGIN, Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'x-charm-slicer' });
    expect([may.code, Object.keys(may.headers).filter((h) => h.startsWith('access-control'))]).toEqual([403, []]);
    expect((await get(`/${id}`)).code).toBe(200);
  });

  it('not too often', async () => {
    const { get } = await serve({ requestsPerMinute: 3 }), codes = [];
    for (let i = 0; i < 8; i++) codes.push((await get('/x')).code);
    expect(codes).toContain(429);
  });
});

describe('what may be asked', () => {
  it('a project in, its plates out: with a random number, fixed words for the program, and its own folder that is gone afterwards', async () => {
    vi.stubEnv('CHARM_SECRET', 'x');
    const { run, get, stop, state } = await serve(), a = await run();
    expect(a).toMatchObject({ state: 'done', of: 1, plates: [{ plate: 1, bytes: 25 }, { plate: 2, bytes: 5 }] });
    expect(a.id).toMatch(/^[0-9a-f]{32}$/);
    const job = join(base, a.id), g = given();
    expect(g.args).toEqual(['--datadir', join(job, 'data'), '--outputdir', join(job, 'out'), '--slice', '0', join(job, 'in.3mf')]);
    expect(g.cwd).toBe(job);
    // The program gets none of the settings of the server (its secrets, what node is told); some that Windows needs are always there.
    expect(process.env.CHARM_SECRET).toBe('x');
    const names = Object.keys(g.env).map((k) => k.toUpperCase()), windows = ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'PATH', 'SYSTEMDRIVE', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR', 'USERDOMAIN', 'USERNAME', 'USERPROFILE', 'WINDIR'];
    expect(names.filter((k) => !windows.includes(k))).toEqual([]);
    expect(Object.entries(g.env).find(([k]) => k.toUpperCase() === 'PATH')![1]).toMatch(/^([A-Z]:\\Windows\\System32|\/usr\/bin:\/bin)$/i);
    expect([g.env.TEMP, g.env.TMP]).toEqual([join(job, 'tmp'), join(job, 'tmp')]);
    expect((await get(`/${a.id}/2`)).body).toBe('G1 X1');
    const b = await run();
    expect(b.id).not.toBe(a.id);
    // One result at a time is kept.
    expect(left()).toEqual([b.id]);
    expect((await get(`/${a.id}/1`)).code).toBe(404);
    expect((await stop(b.id)).code).toBe(200);
    expect([left(), await state(b.id)]).toEqual([[], { state: 'stopped', of: 1, plates: [] }]);
  });

  it('gives G-code as data that no browser runs, keeps or shows', async () => {
    const { run, get } = await serve(), { id } = await run(), r = await get(`/${id}/1`);
    expect(r.body).toBe('<script>alert(1)</script>');
    expect(r.headers).toMatchObject({ 'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'content-length': '25' });
    expect(r.headers['content-disposition']).toContain('attachment');
  });

  it('no name of a file, a program or an option in the address leads anywhere', async () => {
    const { run, get, ask, good, writes } = await serve(), { id } = await run();
    for (const p of ['', '/', '/..', `/${id}/`, `/${id}/0`, `/${id}/3`, `/${id}/01`, `/${id}/1/x`, `/${id}/result.json`, `/${id}/..%2f..%2fin.3mf`, `/${id}/1%00`, `/${id}/..%5cin.3mf`, `/${id.toUpperCase()}x`, `/${id.slice(1)}`, `/${'0'.repeat(32)}`]) {
      const r = await get(p);
      expect([r.code, r.body], p).toEqual([404, '{"error":"not-here"}']);
    }
    // What is written in a query is not read at all.
    expect((await ask('POST', `${AT}?printer=x&program=cmd.exe&--load-settings=x`, writes, plainProject)).code).toBe(202);
    for (const method of ['PUT', 'DELETE', 'PATCH', 'HEAD']) expect((await ask(method, `${AT}/${id}`, { ...good, Origin: SITE })).code).toBe(405);
  });

  it('a body of another kind, or one that is too large, is not read', async () => {
    const { send, port, writes } = await serve({ file: 1000 });
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', 'application/json', undefined]) expect((await send(plainProject, { 'Content-Type': type })).code, type).toBe(415);
    expect((await send(plainProject, { 'Content-Encoding': 'gzip' })).code).toBe(415);
    expect((await send()).code).toBe(413);
    // Without telling the length before.
    const long = await new Promise<string>((done) => {
      const s = connect(port, '127.0.0.1', () => {
        s.write(`POST ${AT} HTTP/1.1\r\n${Object.entries(writes).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\nTransfer-Encoding: chunked\r\n\r\n`);
        for (let i = 0; i < 10; i++) s.write(`400\r\n${'x'.repeat(1024)}\r\n`);
      });
      let got = '';
      s.on('data', (d) => { got += d; }).on('error', () => undefined).on('close', () => done(got));
    });
    expect(long).toContain(' 413 ');
    expect((await send('small')).code).toBe(202);
  });
});

describe('the project is opened first', () => {
  it('takes all that our writer writes, and gives the slicer only what was read', async () => {
    const { run } = await serve();
    expect(await run(fullProject)).toMatchObject({ state: 'done', of: 2 });
    const sent = unzipSync(fullProject), got = unzipSync(readFileSync(join(root, 'in.3mf')));
    expect(Object.keys(got).sort()).toEqual(Object.keys(sent).sort());
    for (const n of Object.keys(sent)) if (!/\.rels$|Types|project_settings/.test(n)) expect(strFromU8(got[n]!) === strFromU8(sent[n]!), n).toBe(true);
    expect(JSON.parse(strFromU8(got[CFG]!))).toEqual(JSON.parse(strFromU8(sent[CFG]!)));
    // Every setting that the app offers, or keeps from an opened file, may be in it.
    const every = Object.fromEntries([PRINT_SETTINGS, FILAMENT_SETTINGS, CODE_NAMES, FILAMENT_CODE_NAMES].flatMap((o) => Object.keys(o)).map((k) => [k, '1']));
    expect((await run(withSettings(every))).state).toBe('done');
  });

  it('refuses what starts programs, also in a part, a range of heights, a preset or in another spelling', async () => {
    const { run } = await serve(), out = 'C:/x.exe';
    const wicked = [withSettings({ post_process: [out] }), withSettings({ post_process: out }), withSettings({ post_process: ['', out] }), withSettings({ post_process: 1 }), withSettings({ post_process: { a: out } }), withSettings({ 'Post-Process': [out] }), withSettings({ postprocess: out }), withSettings({ ' post_process ': out }),
      changed({ [CFG]: (t) => t.replace('{', `{"post\\u005fprocess":["${out}"],`) }),
      changed({ [PARTS]: (t) => t.replace('<part ', `<metadata key="post_process" value="${out}"/><part `) }),
      changed({ 'Metadata/layer_config_ranges.xml': (t) => t.replace('opt_key="layer_height"', 'opt_key="post_process"') }, fullProject)];
    for (const [i, p] of wicked.entries()) expect(await run(p), String(i)).toMatchObject({ state: 'failed', why: 'starts-programs' });
    // Presets in files of their own are not taken at all.
    for (const n of ['Metadata/process_settings_1.config', 'Metadata/machine_settings_1.config', 'Metadata/filament_settings_1.config']) expect(await run(changed({ [n]: `{"post_process":["${out}"]}` }))).toMatchObject({ why: 'not-a-project' });
    expect(existsSync(join(root, 'given.json'))).toBe(false);
    // An empty one does nothing, and is left out.
    expect((await run(withSettings({ post_process: [] }))).state).toBe('done');
    expect(strFromU8(unzipSync(readFileSync(join(root, 'in.3mf')))[CFG]!)).not.toContain('post_process');
  });

  it('refuses every other setting that leads out of the project, and all that it does not know', async () => {
    const { run } = await serve();
    for (const k of ['bed_custom_texture', 'bed_custom_model', 'print_host', 'print_host_webui', 'printhost_apikey', 'printhost_cafile', 'thumbnails', 'host_type', 'inherits', 'include', 'load_settings', 'constructor', '__proto__x'])
      expect(await run(withSettings({ [k]: 'x' })), k).toMatchObject({ state: 'failed', why: 'not-a-project' });
    for (const more of [{ printer_model: '..\\..\\x' }, { printer_model: 'a/b' }, { printer_settings_id: '../x' }, { filename_format: 'C:/x.gcode' }, { filename_format: 'a/b.gcode' }, { default_print_profile: '\\\\server\\x' }, { print_settings_id: 'http://x' }, { filament_settings_id: ['/etc/x'] }, { wall_loops: 3 }, { wall_loops: { a: 1 } }])
      expect(await run(withSettings(more)), JSON.stringify(more)).toMatchObject({ why: 'not-a-project' });
    // The number that names an object in the sliced lines is a number, and nothing else.
    for (const v of ['x', '-1', '1e3', '../1', '1 2', '1234567890', '']) expect(await run(changed({ [PARTS]: (p) => p.replace(/(key="identify_id" value=")\d+/, (_, k: string) => k + v) })), `identify_id ${v}`).toMatchObject({ why: 'not-a-project' });
    expect(existsSync(join(root, 'given.json'))).toBe(false);
  });

  it('refuses names that are not on the list, paths, links, folders, doubled names and passwords', async () => {
    const { run } = await serve();
    for (const n of ['../x.model', '/3D/x.model', 'C:/x', '3D\\Objects\\object_2.model', '3D/Objects/../object_2.model', '3D/Objects/object_2.model/x', '3D/Objects/object_2.MODEL', 'Metadata/plate_1.gcode', 'Metadata/plate_1.png', 'Metadata/model_settings.config ', '3D/Objects/'])
      expect(await run(changed({ [n]: 'x' })), n).toMatchObject({ state: 'failed', why: 'not-a-project' });
    const mesh = strFromU8(unzipSync(plainProject)[MESH]!);
    // A link of Unix, a folder of Windows.
    expect(await run(changed({ [MESH]: mesh }, plainProject, { os: 3, attrs: 0o120777 * 65536 }))).toMatchObject({ why: 'not-a-project' });
    expect(await run(changed({ [MESH]: mesh }, plainProject, { attrs: 0x10 }))).toMatchObject({ why: 'not-a-project' });
    expect((await run(changed({ [MESH]: mesh }, plainProject, { os: 3, attrs: 0o100644 * 65536 }))).state).toBe('done');
    // Another file under a name that is there already.
    const two = changed({ '3D/Objects/object_2.model': mesh });
    expect((await run(two)).state).toBe('done');
    expect(await run(renamed(two, 'object_2.model', 'object_1.model'))).toMatchObject({ why: 'not-a-project' });
    // The list says one name and the file another.
    const b = Buffer.from(plainProject);
    b.write('9', b.indexOf('object_1.model') + 7, 'latin1');
    expect(await run(b)).toMatchObject({ why: 'not-a-project' });
    // With a password.
    const locked = Buffer.from(plainProject);
    locked[locked.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 8]! |= 1;
    expect(await run(locked)).toMatchObject({ why: 'not-a-project' });
  });

  it('stops unpacking at the limit, whatever size the file says it has', async () => {
    const { run } = await serve({ project: { ...LIMITS.project, unpacked: 200_000 } }), bomb = changed({ [MESH]: ' '.repeat(5_000_000) });
    expect(await run()).toMatchObject({ state: 'done' });
    expect(bomb.length).toBeLessThan(40_000);
    expect(await run(bomb)).toMatchObject({ state: 'failed', why: 'too-big' });
    // It says that it is small.
    const lies = Buffer.from(bomb), at = lies.lastIndexOf(MESH) - 46;
    expect(lies.readUInt32LE(at + 24)).toBe(5_000_000);
    lies.writeUInt32LE(100, at + 24);
    expect(await run(lies)).toMatchObject({ state: 'failed', why: 'too-big' });
    const many = await serve({ project: { ...LIMITS.project, files: 5 } });
    expect(await many.run()).toMatchObject({ why: 'too-big' });
  });

  it('takes no large settings: reading them took all the memory, and could not be stopped', async () => {
    const { run } = await serve(), t = performance.now();
    // 0.1 MB as it is sent. With 390 MB of it, it was 18 GB, and the time for opening it did not end it.
    for (const more of [{ [CFG]: '['.repeat(100 * 2 ** 20) }, { [PARTS]: ' '.repeat(33 * 2 ** 20) }]) expect(await run(changed(more))).toMatchObject({ state: 'failed', why: 'too-big' });
    expect(performance.now() - t).toBeLessThan(15_000);
    // Elements in each other without end.
    expect(await run(changed({ [MESH]: (x) => x.replace('<build/>', '<object>'.repeat(50) + '</object>'.repeat(50) + '<build/>') }))).toMatchObject({ why: 'not-a-project' });
  });

  it('refuses numbers that are none, or that no slicer can hold', async () => {
    const { run } = await serve(), main = (a: RegExp, b: string) => changed({ [MAIN]: (x) => x.replace(a, b) }), parts = (a: string, b: string) => changed({ [PARTS]: (x) => x.replace(a, b) }), mesh = (a: string, b: string) => changed({ [MESH]: (x) => x.replace(a, b) }), nan = (n: number) => Array(n).fill('nan').join(' ');
    // The first of these made Bambu Studio 02.09.02.65 crash (0xC0000005).
    const wicked = [withSettings({ layer_height: 'nan' }), ...['-inf', '0,infinity', '1e99', '9'.repeat(12), 'NaN%'].map((v) => withSettings({ wall_loops: v })), withSettings({ nozzle_diameter: ['0.4', 'nan'] }),
      main(/(<item [^>]*transform=")[^"]*/, `$1${nan(12)}`), main(/(<item [^>]*transform=")[^"]*/, '$11 0 0 0 1 0 0 0 1 1e30 0 0'), main(/(<component [^>]*transform=")[^"]*/, '$11 0 0'), main(/objectid="2"/, 'objectid="-2"'), main(/printable="1"/, 'printable="x"'),
      parts('key="extruder" value="1"', 'key="extruder" value="-5"'), parts('key="extruder" value="1"', 'key="extruder" value="99999"'), parts('key="plater_id" value="1"', 'key="plater_id" value="2000000000"'), parts('key="matrix" value="1 ', 'key="matrix" value="nan '), parts('key="object_id" value="2"', 'key="object_id" value="99999999999"'),
      mesh('x="10"', 'x="1e30"'), mesh('x="10"', `x="${'9'.repeat(30)}"`), changed({ 'Metadata/layer_config_ranges.xml': (x) => x.replace('max_z="2"', 'max_z="inf"') }, fullProject), changed({ 'Metadata/layer_config_ranges.xml': (x) => x.replace('>0.12<', '>nan<') }, fullProject)];
    for (const [i, p] of wicked.entries()) expect(await run(p), String(i)).toMatchObject({ state: 'failed', why: 'not-a-project' });
    expect(existsSync(join(root, 'given.json'))).toBe(false);
  });

  it('takes every value of the profiles in the catalogue', async () => {
    const { run } = await serve(), all = new Map<string, Set<string>>();
    // As the export writes them: with these left out or made anew.
    const not = new Set(['inherits', 'include', 'instantiation', 'type', 'setting_id', 'filament_id', 'description', 'compatible_printers', 'compatible_printers_condition', 'compatible_prints', 'compatible_prints_condition', 'renamed_from']);
    for (const kind of ['machine', 'process', 'filament'] as const) for (const p of Object.values(bambuPresets[kind])) for (const [k, v] of Object.entries(p as Record<string, string | string[]>)) if (!not.has(k)) for (const x of [v].flat()) all.set(k, (all.get(k) ?? new Set()).add(x));
    const leads = /^(post_process|bed_custom_|thumbnail|print_?host|host_type)/;
    expect(await run(withSettings(Object.fromEntries([...all].filter(([k]) => !leads.test(k)).map(([k, v]) => [k, [...v]]))))).toMatchObject({ state: 'done' });
  });

  it('refuses files that are broken or of another kind', async () => {
    const { run } = await serve(), cut = plainProject.slice(0, -30), hurt = Buffer.from(plainProject);
    hurt[200]! ^= 255;
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(100)]);
    for (const p of ['', 'x', png, cut, hurt, Buffer.concat([Buffer.from('MZ'), plainProject]), Buffer.concat([plainProject, Buffer.from('more')]), zipSync({}), ...[CFG, PARTS, MAIN, MESH].map((n) => changed({ [n]: null })), changed({ [CFG]: '[]' }), changed({ [CFG]: '{' }), changed({ [CFG]: 'null' })])
      expect(await run(p)).toMatchObject({ state: 'failed', why: 'not-a-project' });
  });

  it('refuses XML with entities, declarations or anything that our writer does not write', async () => {
    const { run } = await serve(), head = '<?xml version="1.0" encoding="UTF-8"?>\n';
    const mesh = (f: (t: string) => string) => changed({ [MESH]: f }), main = (f: (t: string) => string) => changed({ [MAIN]: f });
    const wicked = [mesh((t) => t.replace(head, `${head}<!DOCTYPE model [<!ENTITY a "b">]>`)), mesh((t) => t.replace(head, `${head}<!-- x -->`)), mesh((t) => t.replace('<vertices>', '<vertices><![CDATA[x]]>')), mesh((t) => t.replace(head, head.replace('UTF-8', 'UTF-7'))), mesh((t) => t.replace(head, `${head}<?x y?>`)),
      main((t) => t.replace('>Bunny<', '>&a;<')), main((t) => t.replace('>Bunny<', '>&#x41;<')), main((t) => t.replace('>Bunny<', '>& <')), main((t) => t.replace('name="Title"', 'name="Thumbnail"')), main((t) => t.replace('unit=', 'xmlns:x="y" unit=')), main((t) => t.replace('</resources>', '</build>')), main((t) => `${t}<model/>`),
      ...['/../x.model', 'C:/x.model', '/3D/Objects/object_9.model', '\\\\server\\x'].map((p) => main((t) => t.replace('p:path="/3D/Objects/object_1.model"', `p:path="${p}"`))), main((t) => t.replace(/ p:path="[^"]*"/, '')),
      mesh((t) => t.replace('v1="0"', 'v1="4"')), mesh((t) => t.replace('v1="0"', 'v1="-1"')), mesh((t) => t.replace('x="10"', 'x="nan"')), mesh((t) => t.replace('<build/>', '<components/><build/>')),
      changed({ [PARTS]: (t) => t.replace('<part ', '<metadata key="source_file" value="C:/x.stl"/><part ') }), changed({ [PARTS]: (t) => t.replace('<part ', '<BambuStudioShape filepath="C:/x.svg"/><part ') }), changed({ [PARTS]: (t) => t.replace('<plate>', '<plate><metadata key="thumbnail_file" value="x"/>') }),
      changed({ 'Metadata/layer_heights_profile.txt': 'object_id=1|<x>' })];
    for (const [i, p] of wicked.entries()) expect(await run(p), String(i)).toMatchObject({ state: 'failed', why: 'not-a-project' });
    expect(existsSync(join(root, 'given.json'))).toBe(false);
  });
});

describe('one program at a time, for a short time', () => {
  /** It and what it started are still there. */
  const beats = async () => { const n = () => (existsSync(join(root, 'beat')) ? readFileSync(join(root, 'beat')).length : 0), a = n(); await new Promise((r) => { setTimeout(r, 400); }); return n() > a; };

  it('one is sliced and one waits, a third is refused; stopping ends all that the program started', async () => {
    mode('hang');
    const { send, until, stop, state, get } = await serve(), job = async () => (JSON.parse((await send()).body) as { job: string }).job;
    const a = await job(), b = await job();
    await vi.waitFor(() => expect(existsSync(join(root, 'beat'))).toBe(true), { timeout: 20_000 });
    expect([(await send()).code, (await state(a)).state, (await state(b)).state]).toEqual([429, 'slicing', 'waiting']);
    // Also a large one hears that, and not only that the connection broke.
    expect(await send(Buffer.alloc(20 * 2 ** 20))).toMatchObject({ code: 429, body: '{"error":"busy"}' });
    // The plates that are ready are counted, but not given before the end.
    await vi.waitFor(async () => expect((await state(a)).plates).toEqual([{ plate: 1, bytes: 5 }]), { timeout: 5000 });
    expect((await get(`/${a}/1`)).code).toBe(404);
    expect(await beats()).toBe(true);
    // The one that waits never starts.
    await stop(b);
    await stop(a);
    expect([(await until(a, 'stopped')).plates, (await state(b)).state]).toEqual([[], 'stopped']);
    await empty();
    expect(await beats()).toBe(false);
    mode('ok');
    expect((await send()).code).toBe(202);
  });

  it('a program that hangs is stopped with all that it started, when its time is over', async () => {
    mode('hang');
    const { run } = await serve({ sliceMs: 1500 });
    expect(await run()).toMatchObject({ state: 'failed', why: 'too-long', plates: [] });
    await empty();
    expect(await beats()).toBe(false);
  });

  it('a plate that is too large ends it', async () => {
    mode('big');
    const { run } = await serve({ plate: 4000 });
    expect(await run()).toMatchObject({ state: 'failed', why: 'too-big' });
    await empty();
  });

  it('a program that takes too much memory is stopped', async () => {
    mode('memory');
    // Watched on Windows only, where Bambu Studio is; elsewhere its time ends it, soon: asking 20 times a second for 15 seconds is more than the server allows in a minute.
    const { run } = await serve({ memory: 300 * 2 ** 20, sliceMs: process.platform === 'win32' ? 15_000 : 2000 });
    expect(await run()).toMatchObject({ state: 'failed', why: process.platform === 'win32' ? 'too-big' : 'too-long' });
    await empty();
  }, 30_000);

  it('opening a project has its time too', async () => {
    const { run } = await serve({ checkMs: 1 });
    expect(await run()).toMatchObject({ state: 'failed', why: 'too-long' });
  });

  it('what is ready goes by itself after a while', async () => {
    const { run, state } = await serve({ keepMs: 300 }), { id } = await run();
    await vi.waitFor(() => expect(left()).toEqual([]), { timeout: 5000 });
    expect((await state(id)).state).toBe('stopped');
  });

  it('a broken connection gives its place back', async () => {
    const { port, writes, run } = await serve({ jobs: 1 });
    await new Promise<void>((done) => {
      const s = connect(port, '127.0.0.1', () => { s.write(`POST ${AT} HTTP/1.1\r\n${Object.entries({ ...writes, 'Content-Length': 5000 }).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\nPK`, () => setTimeout(() => { s.destroy(); done(); }, 100)); });
    });
    await new Promise((r) => { setTimeout(r, 100); });
    expect((await run()).state).toBe('done');
  });

  it('what a crash left is deleted at the next start, and only that', async () => {
    mkdirSync(join(base, 'old', 'out'), { recursive: true });
    writeFileSync(join(base, 'old', 'in.3mf'), 'x');
    writeFileSync(join(root, 'mine.txt'), 'x');
    // Links in it go, and what they lead to stays.
    mkdirSync(join(root, 'elsewhere'));
    writeFileSync(join(root, 'elsewhere', 'mine.txt'), 'x');
    for (const at of [join(base, 'link'), join(base, 'old', 'out', 'link')]) symlinkSync(join(root, 'elsewhere'), at, 'junction');
    const { run } = await serve(), { id } = await run();
    expect([left(), existsSync(join(root, 'mine.txt')), readdirSync(join(root, 'elsewhere'))]).toEqual([[id], true, ['mine.txt']]);
  });

  it('nothing is done in a folder that is a link to somewhere else', async () => {
    mkdirSync(join(root, 'other'));
    writeFileSync(join(root, 'other', 'mine.txt'), 'x');
    symlinkSync(join(root, 'other'), base, 'junction');
    const { run } = await serve();
    expect(await run()).toMatchObject({ state: 'failed', why: 'failed' });
    expect(readdirSync(join(root, 'other'))).toEqual(['mine.txt']);
  });

  it('nothing is left when the server ends', async () => {
    mode('hang');
    const { send, slicer } = await serve();
    await send();
    await vi.waitFor(() => expect(existsSync(join(root, 'beat'))).toBe(true), { timeout: 20_000 });
    await slicer.close();
    expect([left(), await beats()]).toEqual([[], false]);
  });
});

describe('what is said', () => {
  it('fixed words only: no path, no text of the program, and nothing in the log', async () => {
    const logs = (['log', 'info', 'warn', 'error'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
    const { run, get, ask, writes } = await serve(), said: string[] = [];
    for (const m of ['fail', 'nothing', 'ok']) {
      mode(m);
      const { id, state, why } = await run();
      expect([state, why]).toEqual(m === 'ok' ? ['done', undefined] : ['failed', 'not-sliced']);
      said.push((await get(`/${id}`)).body);
      // Its file is gone.
      if (m === 'ok') { rmSync(join(base, id), { recursive: true }); const r = await get(`/${id}/1`); expect([r.code, r.body]).toEqual([500, '{"error":"failed"}']); }
    }
    said.push((await ask('POST', AT, writes, 'x')).body);
    for (const s of said) expect(s).not.toMatch(/secret|[\\/]|gcode|fake/);
    expect(logs.flatMap((l) => l.mock.calls)).toEqual([]);
    logs.forEach((l) => l.mockRestore());
  });

  it('what the program warns of is told in a word of ours, never in its own text', async () => {
    mode('warns');
    const { run } = await serve(), done = await run();
    expect(done).toMatchObject({ state: 'done', plates: [{ plate: 1, words: ['floating'] }, { plate: 2 }] });
    expect(JSON.stringify(done)).not.toContain('secret');
    const of = (...list: unknown[]) => [...warnedOf(JSON.stringify({ sliced_plates: list }))];
    expect(of({ id: 1, warning_message: "It seems object a has floating cantilever. Please" }, { id: 2, warning_message: "Object can't be printed for empty layer between 1 and 2" }, { id: 3, warning_message: 'Unsupported overhangs were detected.\nModel a' }, { id: 4, warning_message: 'Something new' }, { id: 5, warning_message: ' ' }))
      .toEqual([[1, ['leans-out']], [2, ['empty-layer']], [3, ['unsupported']], [4, ['other']]]);
    for (const bad of ['', 'x', 'null', '[]', '{"sliced_plates":5}', '{"sliced_plates":[null,{"id":"1","warning_message":"x"},{"id":1,"warning_message":7}]}']) expect([...warnedOf(bad)], bad).toEqual([]);
  });

  it('without Bambu Studio: the page is not told that it is there, and nothing is taken', async () => {
    const { ask, send, good } = await serve({}, [], join(root, 'none', 'bambu-studio.exe'));
    expect((await ask('GET', '/__charm_status', good)).body).toBe('{}');
    const r = await send();
    expect([r.code, r.body]).toEqual([503, '{"error":"no-slicer"}']);
  });

  it('a program that cannot be started', async () => {
    const { run } = await serve({}, [], program);
    expect(await run()).toMatchObject({ state: 'failed', why: expect.stringMatching(/^(not-sliced|failed)$/) as string });
  });
});

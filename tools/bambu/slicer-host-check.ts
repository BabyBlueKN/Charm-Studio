/**
 * Slicing through the real server with the installed Bambu Studio, asked by a real Chrome with the app's own client (W-65), and then what
 * must not work. It starts its own server on a free port and stops it again; nothing is sent to a printer. Needs a built app.
 *
 *   node --import tsx tools/bambu/slicer-host-check.ts <file.3mf ...>
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { unzipSync, zipSync } from 'fflate';

const files = process.argv.slice(2).map((f) => resolve(f)), LOGIN = 'owner@example.com', web = createRequire(resolve('apps/web/package.json'));
const port = await new Promise<number>((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => done(p)); }); });
const site = `http://127.0.0.1:${port}`, base = join(tmpdir(), `charm-slicer-${port}`), home = join(process.env.APPDATA ?? '', 'BambuStudio');
const host = async (more: Record<string, string> = {}): Promise<ChildProcess> => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CHARM_')));
  const s = spawn(process.execPath, ['tools/host.mjs'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...env, CHARM_HOST_PORT: String(port), CHARM_SLICER: 'on', CHARM_SLICER_LOGIN: LOGIN, CHARM_SLICER_SITE: site, ...more } });
  await new Promise<void>((done) => { s.stdout!.on('data', (d: Buffer) => { if (String(d).includes('Slicing is switched on')) { console.log(`  server: ${String(d).trim().split('\n').at(-1)}`); done(); } }); });
  return s;
};
const end = (s: ChildProcess) => new Promise((done) => { s.once('exit', done); s.kill(); });
const studios = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq bambu-studio.exe', '/FO', 'CSV', '/NH']).toString().split('\n').filter((l) => l.startsWith('"bambu')).length;
const left = () => (existsSync(base) ? readdirSync(base).length : 0);
const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
/** When each file of the owner's own settings was last written, and last read. */
const own = () => new Map(readdirSync(home, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const p = join(e.parentPath, e.name), s = statSync(p); return [p, [s.mtimeMs, s.atimeMs, s.size]] as const; }));
const good: Record<string, string> = { Host: `127.0.0.1:${port}`, 'Tailscale-User-Login': LOGIN, 'Sec-Fetch-Site': 'same-origin', 'X-Charm-Slicer': '1', Origin: site };
const ask = (method: string, path: string, body: Uint8Array | string = '', headers: Record<string, string | undefined> = {}) => new Promise<{ code: number; body: string }>((done, fail) => {
  const all = Object.fromEntries(Object.entries({ ...good, 'Content-Type': 'model/3mf', 'Content-Length': String(Buffer.byteLength(body)), ...headers }).filter(([, v]) => v !== undefined)) as Record<string, string>;
  // What is refused is not read to its end; the connection may then close before the answer is heard.
  request({ host: '127.0.0.1', port, method, path: `/__charm_slicer${path}`, headers: all }, (r) => { let t = ''; r.on('data', (d) => { t += String(d); }).on('end', () => done({ code: r.statusCode!, body: t })); }).on('error', (e) => ((e as { code?: string }).code === 'ECONNRESET' ? done({ code: 0, body: 'connection closed' }) : fail(e))).end(body);
});
const send = async (p: Uint8Array | string) => { const r = await ask('POST', '', p); return r.code === 202 ? (JSON.parse(r.body) as { job: string }).job : `${r.code} ${r.body}`; };
const ends = async (id: string) => { for (;;) { const { body } = await ask('GET', `/${id}`); if (!/"(waiting|slicing)"/.test(body)) return body; await wait(300); } };

let server = await host();
const before = own();
// The app's own client in Chrome, at the address of the server. The Print page has it inside; here it is added by itself (the page: layers-page-check.ts).
const bundle = async (entry: string) => (await build({ entryPoints: [entry], bundle: true, format: 'esm', write: false, define: { 'import.meta.url': 'location.href' }, alias: { comlink: web.resolve('comlink') } })).outputFiles[0]!.text.replaceAll('./sliceClient.worker.ts', '/slice-worker.js');
const client = await bundle('apps/web/src/printing/sliceClient.ts'), worker = await bundle('apps/web/src/printing/sliceClient.worker.ts');
const chrome = await chromium.launch({ channel: 'chrome' }), page = await (await chrome.newContext({ extraHTTPHeaders: { 'Tailscale-User-Login': LOGIN } })).newPage();
page.on('pageerror', (e) => console.log('  PAGE ERROR', e.message));
await page.route('**/slice-*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: r.request().url().includes('worker') ? worker : client }));
await page.goto(site);
for (const [i, f] of files.entries()) {
  const t = performance.now(), bytes = readFileSync(f).toString('base64');
  const said = await page.evaluate(async (b64) => {
    const { sliceProject } = await import('/slice-client.js' as string) as typeof import('../../apps/web/src/printing/sliceClient');
    const told: string[] = [], project = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    let longest = 0, last = performance.now();
    const beat = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 20);
    const r = await sliceProject(project, (s) => told.push(s.state === 'slicing' ? `slicing ${s.ready}/${s.of}` : s.state), new AbortController().signal);
    clearInterval(beat);
    return { told: told.join(', '), why: r.state === 'failed' ? r.why : '', longest: Math.round(longest), plates: r.state === 'done' ? r.plates.map(({ plate, sliced: s }) => `plate ${plate}: ${s.count} lines, ${s.layers.length} layers (slicer ${s.slicerLayers}), ${s.grams.toFixed(1)} g, ${Math.round(s.seconds / 60)} min, ${s.unknown.length} unknown kinds`) : [] };
  }, bytes);
  console.log(`project ${i + 1}: ${((performance.now() - t) / 1000).toFixed(1)} s; ${said.told} ${said.why}; page held up ${said.longest} ms at most\n  ${said.plates.join('\n  ')}`);
  await wait(500);
  console.log(`  left: ${left()} folders, ${studios()} programs`);
}
await chrome.close();

console.log('What must not work:');
const project = readFileSync(files[0]!), changed = (how: (z: Record<string, Uint8Array>) => void) => { const z = unzipSync(project); how(z); return zipSync(z); };
const CFG = 'Metadata/project_settings.config', set = (z: Record<string, Uint8Array>, more: object) => { z[CFG] = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(z[CFG]!).toString()) as object, ...more })); };
for (const [name, h] of Object.entries({ 'wrong origin': { Origin: 'https://evil.example' }, 'no sign-in': { 'Tailscale-User-Login': undefined }, 'other sign-in': { 'Tailscale-User-Login': 'x@example.com' }, Funnel: { 'Tailscale-Funnel-Request': '?1' }, 'other address': { Host: 'evil.example' }, 'other site': { 'Sec-Fetch-Site': 'cross-site' }, 'no mark': { 'X-Charm-Slicer': undefined }, 'wrong kind of body': { 'Content-Type': 'text/plain' } } as Record<string, Record<string, string | undefined>>)) {
  const r = await ask('POST', '', project, h);
  console.log(`  ${name}: ${r.code} ${r.body}`);
}
const bad: Record<string, () => Uint8Array | string> = {
  'a picture': () => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(5000)]),
  'a bomb of 450 MB': () => changed((z) => { z['3D/Objects/object_1.model'] = Buffer.alloc(450 * 2 ** 20, 32); }),
  'a path in a name': () => changed((z) => { z['../../evil.model'] = Buffer.from('x'); }),
  'post_process': () => changed((z) => set(z, { post_process: ['C:/Windows/System32/calc.exe'] })),
  'a profile with a path': () => changed((z) => set(z, { printer_settings_id: '..\\..\\x' })),
  '65 MB': () => Buffer.alloc(65 * 2 ** 20),
};
for (const [name, make] of Object.entries(bad)) { const p = make(), t = performance.now(), id = await send(p); console.log(`  ${name} (${(Buffer.byteLength(p) / 2 ** 20).toFixed(2)} MB): ${/^[0-9a-f]{32}$/.test(id) ? await ends(id) : id} in ${((performance.now() - t) / 1000).toFixed(1)} s`); }
{
  // Names that look like paths are only shown: the program writes nowhere else.
  const id = await send(changed((z) => { for (const n of ['3D/3dmodel.model', 'Metadata/model_settings.config']) z[n] = Buffer.from(Buffer.from(z[n]!).toString().replace(/(<metadata key="(?:name|plater_name)" value=")[^"]*/g, '$1..\\..\\..\\evil').replace(/(name="Title">)[^<]*/, '$1..\\..\\evil')); }));
  console.log(`  names that are paths: ${await ends(id)}; found outside: ${[base, tmpdir()].flatMap((d) => readdirSync(d)).filter((n) => n.startsWith('evil')).length}`);
  await ask('POST', `/${id}/stop`);
}
{
  const a = await send(project), b = await send(project), c = await send(project);
  while (!studios()) await wait(100);
  await wait(3000);
  console.log(`  three at once: ${(await ask('GET', `/${a}`)).body} ${(await ask('GET', `/${b}`)).body} ${c}; programs ${studios()}`);
  await ask('POST', `/${b}/stop`);
  await ask('POST', `/${a}/stop`);
  await wait(1500);
  console.log(`  stopped in the middle: ${(await ask('GET', `/${a}`)).body}; programs ${studios()}, folders ${left()}`);
}
{
  await send(project);
  while (!studios()) await wait(100);
  await wait(1500);
  await end(server);
  console.log(`  server ended hard while slicing: programs ${studios()}, folders ${left()}`);
  server = await host();
  while (left()) await wait(200);
  console.log(`  after its next start: programs ${studios()}, folders ${left()}`);
  await end(server);
}
server = await host({ CHARM_SLICER: 'C:\\none\\bambu-studio.exe' });
console.log(`  program missing: ${await send(project)}`);
await end(server);
const after = own(), diff = (k: number) => [...new Set([...before.keys(), ...after.keys()])].filter((p) => before.get(p)?.[k] !== after.get(p)?.[k]).length;
console.log(`The owner's own settings of Bambu Studio (${before.size} files): ${diff(0) + diff(2)} written, ${diff(1)} read by anyone meanwhile`);

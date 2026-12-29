/**
 * Hands out the built app (apps/web/dist) to the owner's own devices, behind Tailscale (docs/DEPLOYMENT.md).
 *
 *     npm run build
 *     npm run host            # http://127.0.0.1:4180, another port with CHARM_HOST_PORT
 *
 * Only finished files, only for reading: no assistant, no MCP, no keys. It listens on this PC only; `tailscale serve` passes on
 * requests from devices signed in to the owner's private network and names who asks. A request that comes by any other name
 * without that is refused, so the app does not become public if someone turns on Tailscale Funnel by mistake.
 *
 * Only when it is switched on (CHARM_DESIGNS_..., docs/DEPLOYMENT.md) it also keeps designs in one folder: tools/designFolder.ts; and
 * only with one more switch (CHARM_DESIGNS_LISTS) My filaments and My shapes.
 * Only when it is switched on (CHARM_SLICER..., the same document) it also slices projects with Bambu Studio on this PC: tools/slicer.ts.
 * Only when it is switched on (CHARM_PRINTERS..., the same document) it also reads what the printers at home say: tools/printers.ts.
 * Only when it is switched on (CHARM_OPEN..., the same document) it also opens a project in Bambu Studio on this PC: tools/openStudio.ts.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const zip = promisify(gzip);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const PACKED = new Set(['.png', '.jpg', '.webp', '.woff2']);
const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Every file that may be asked for, by its address. Read once: a build made meanwhile is served after a restart, never half of it. */
export async function readApp(folder) {
  const files = new Map();
  for (const e of existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }) : []) {
    const path = join(e.parentPath, e.name), kind = extname(e.name).toLowerCase();
    if (!e.isFile() || kind === '.map' || e.name.startsWith('.')) continue;
    const body = readFileSync(path), small = PACKED.has(kind) ? null : await zip(body);
    files.set(`/${relative(folder, path).split(sep).join('/')}`, {
      body, small: small && small.length < body.length ? small : null, type: TYPES[kind] ?? 'application/octet-stream', tag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`,
    });
  }
  const page = files.get('/index.html');
  if (!page) throw new Error(`There is no built app in ${folder}. Run "npm run build" first.`);
  // The page's own rules, as a header too, where they can also forbid showing it inside another site.
  const rules = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(page.body.toString('utf8'))?.[1];
  if (!rules) throw new Error('The built page has no Content-Security-Policy.');
  files.set('/', page);
  return { files, rules: `${rules}; frame-ancestors 'none'` };
}

/** The name in the address, without its port. */
const nameOf = (host) => /^(\[[^\]]+\]|[^:]*)(:\d+)?$/.exec(host ?? '')?.[1]?.toLowerCase() ?? '';

/**
 * Asked on this PC itself, or passed on by Tailscale for someone it names. The name in the address alone does not tell: it is what the
 * visitor sent, so one from the internet could write 127.0.0.1 there. What was passed on carries the marks of that, and Tailscale takes
 * away a login the visitor wrote.
 */
function allowed(headers) {
  if (headers['tailscale-funnel-request'] !== undefined) return false;
  const passedOn = Object.keys(headers).some((k) => k === 'forwarded' || k.startsWith('x-forwarded-') || k.startsWith('tailscale-'));
  return (!passedOn && LOCAL.has(nameOf(headers.host))) || !!headers['tailscale-user-login'];
}

/** `designs`: the folder for designs (tools/designFolder.ts), `slicer`: what slices (tools/slicer.ts), `printers`: what the printers say (tools/printers.ts), `studio`: what opens Bambu Studio (tools/openStudio.ts), each when it is switched on. */
export function appServer({ files, rules }, designs = null, slicer = null, printers = null, studio = null) {
  return createServer(async (req, res) => {
    const end = (code, headers = {}, body = '') => {
      res.writeHead(code, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (!allowed(req.headers)) return end(403, { 'Content-Type': TYPES['.txt'] }, 'Sign in to Tailscale to open Charm Studio.');
    let path;
    try {
      path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    } catch {
      return end(400);
    }
    if (designs && (path === '/__charm_designs' || path.startsWith('/__charm_designs/'))) return void designs.answer(req, res, path);
    if (slicer && (path === '/__charm_slicer' || path.startsWith('/__charm_slicer/'))) return void slicer.answer(req, res, path);
    if (printers && (path === '/__charm_printers' || path.startsWith('/__charm_printers/'))) return void printers.answer(req, res, path);
    if (studio && (path === '/__charm_studio' || path.startsWith('/__charm_studio/'))) return void studio.answer(req, res, path);
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, { Allow: 'GET, HEAD' });
    // The app asks if its AI helper is here. An empty answer is a no, without an error in the browser's log.
    if (path === '/__charm_status') return end(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' }, JSON.stringify({ ...(designs?.isOwner(req) && { designs: true, ...(designs.lists && { lists: true }) }), ...(slicer?.isOwner(req) && (await slicer.there()) && { slicer: true }), ...(printers?.isOwner(req) && { printers: true }), ...(studio?.isOwner(req) && (await studio.there()) && { studio: true }) }));
    const file = files.get(path);
    if (!file) return end(404, { 'Content-Type': TYPES['.txt'], 'Cache-Control': 'no-store' }, 'Not found');
    // The rules go with the page only: a worker takes them from its own file, and the geometry kernel's needs to make functions from text.
    // Names in assets/ change with what is in them; everything else is asked for again, and answered shortly when it is the same.
    const headers = { ETag: file.tag, Vary: 'Accept-Encoding', 'Cache-Control': path.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'no-cache', ...(file.type === TYPES['.html'] && { 'Content-Security-Policy': rules }) };
    if (req.headers['if-none-match']?.split(/,\s*/).some((t) => t.replace(/^W\//, '') === file.tag)) return end(304, headers);
    const packed = file.small && /\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/.test(req.headers['accept-encoding'] ?? ''), body = packed ? file.small : file.body;
    end(200, { ...headers, 'Content-Type': file.type, 'Content-Length': body.length, ...(packed && { 'Content-Encoding': 'gzip' }) }, body);
  });
}

const here = fileURLToPath(import.meta.url);
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(here)) {
  const port = Number(process.env.CHARM_HOST_PORT ?? 4180);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('CHARM_HOST_PORT must be a port from 1024 to 65535');
  const app = await readApp(resolve(dirname(here), '../apps/web/dist')).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
  // A mistake in these settings leaves the folder off; the app itself still opens. The message never holds a path.
  let designs = null;
  if (process.env.CHARM_DESIGNS_FOLDER || process.env.CHARM_DESIGNS_LOGIN || process.env.CHARM_DESIGNS_SITE) {
    try {
      // It checks designs with the app's own reader, which is TypeScript.
      const { tsImport } = await import('tsx/esm/api'), { designRequests, designSettings, listsSetting, LIMITS } = await tsImport('./designFolder.ts', import.meta.url);
      let settings, lists = false;
      try {
        settings = designSettings(process.env);
      } catch (e) {
        console.error(`Designs are NOT kept in a folder: ${e.message}.`);
      }
      // A mistake in this one leaves only the lists off.
      try {
        lists = listsSetting(process.env);
      } catch (e) {
        console.error(`My filaments and My shapes are NOT kept in the folder: ${e.message}.`);
      }
      if (settings) designs = await designRequests(settings, LIMITS, lists);
    } catch {
      console.error('Designs are NOT kept in a folder: the folder could not be opened. The folder above it must exist, and it may not be a link.');
    }
  }
  let printers = null;
  if (process.env.CHARM_PRINTERS || process.env.CHARM_PRINTERS_LOGIN || process.env.CHARM_PRINTERS_SITE) {
    try {
      const { tsImport } = await import('tsx/esm/api'), { printerRequests, printersSettings } = await tsImport('./printers.ts', import.meta.url);
      try {
        const settings = printersSettings(process.env);
        if (settings) printers = await printerRequests(settings);
      } catch (e) {
        console.error(`The printers are NOT read: ${e.message}.`);
      }
    } catch {
      console.error('The printers are NOT read: it could not be started.');
    }
  }
  let studio = null;
  if (process.env.CHARM_OPEN || process.env.CHARM_OPEN_LOGIN || process.env.CHARM_OPEN_SITE) {
    try {
      const { tsImport } = await import('tsx/esm/api'), { studioRequests, studioSettings } = await tsImport('./openStudio.ts', import.meta.url), { PROGRAM } = await tsImport('./slicer.ts', import.meta.url);
      try {
        const settings = studioSettings(process.env);
        if (settings) studio = studioRequests(settings, { program: PROGRAM });
      } catch (e) {
        console.error(`Opening in Bambu Studio is NOT switched on: ${e.message}.`);
      }
    } catch {
      console.error('Opening in Bambu Studio is NOT switched on: it could not be started.');
    }
  }
  let slicer = null, makeSlicer = null;
  if (process.env.CHARM_SLICER || process.env.CHARM_SLICER_LOGIN || process.env.CHARM_SLICER_SITE) {
    try {
      const { tsImport } = await import('tsx/esm/api'), { slicerRequests, slicerSettings } = await tsImport('./slicer.ts', import.meta.url);
      let settings;
      try {
        settings = slicerSettings(process.env);
      } catch (e) {
        console.error(`Slicing is NOT switched on: ${e.message}.`);
      }
      if (settings) makeSlicer = () => slicerRequests(settings, { program: settings.program, base: join(tmpdir(), `charm-slicer-${port}`) });
    } catch {
      console.error('Slicing is NOT switched on: it could not be started.');
    }
  }
  const server = appServer(app, designs, makeSlicer && { isOwner: (req) => !!slicer?.isOwner(req), there: async () => !!slicer && slicer.there(), answer: (req, res, path) => slicer.answer(req, res, path) }, printers, studio);
  server.listen(port, '127.0.0.1', async () => {
    // Only now: it clears its folder, which belongs to the server on this port.
    slicer = makeSlicer?.() ?? null;
    console.info(`Charm Studio is ready on this PC: http://127.0.0.1:${port}${designs ? '. Designs are kept in the folder that was set.' : ''}${designs?.lists ? ' My filaments and My shapes too.' : ''}${printers ? ' The printers at home are read.' : ''}`);
    if (studio) console.info((await studio.there()) ? 'Opening in Bambu Studio is switched on.' : 'Opening in Bambu Studio is switched on, but the program or the folder is not there.');
    if (slicer) console.info((await slicer.there()) ? 'Slicing is switched on.' : 'Slicing is switched on, but Bambu Studio is not there.');
  });
  // Nothing goes on slicing without the server. After a hard end the next start does this.
  if (makeSlicer) for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, () => void Promise.resolve(slicer?.close()).finally(() => process.exit(0)));
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is Charm Studio already running?` : e.message);
    process.exit(1);
  });
}

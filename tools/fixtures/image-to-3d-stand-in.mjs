/**
 * Stands in for the graphics computer of workers/image-to-3d (W-74): it answers like server.py, costs nothing and gives back a stored model.
 * For the tests, and to look at "Make a 3D model from pictures" without renting anything:
 *   node tools/fixtures/image-to-3d-stand-in.mjs <model.glb> <settings.json> [run]
 * writes the address into the settings file. `run`: the number behind --for in the request of the app, as only that run uses it. Start the app with CHARM_I23D_SETTINGS set to that file.
 */
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** `loadMs`, `workMs`: how long it gets ready and works. `fail`: what every model ends with. `old`: without /until and /remove. */
export async function standIn({ model, loadMs = 0, workMs = 0, fail = '', old = false }) {
  const token = randomBytes(36).toString('base64url'), began = Date.now(), jobs = new Map(), keys = new Map(), seen = [];
  const how = { silent: false, refuse: false, meanwhile: null, gone: false, until: null, workMs, fail };
  const server = createServer((req, res) => {
    const reply = (code, body, kind = 'application/json') => { res.writeHead(code, { 'Content-Type': kind }); res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body)); }, body = [];
    if (how.silent) return req.socket.destroy();
    req.on('data', (d) => body.push(d)).on('end', () => {
      const [, what, id, file] = req.url.split('/'), sent = body.length ? JSON.parse(Buffer.concat(body)) : {}, ready = Date.now() - began >= loadMs, job = jobs.get(id);
      seen.push({ method: req.method, url: req.url, sent });
      if (req.headers.authorization !== 'Bearer ' + token) return reply(401, { error: 'unauthorised' });
      if (what === 'health') return reply(200, { model: 'stand-in', loaded: ready, busy: false });
      if (what === 'until' && !old) { how.until = how.until === null || sent.more === true ? sent.seconds : Math.min(how.until, sent.seconds); return reply(200, { seconds: how.until }); }
      if (what === 'remove' && !old) { how.meanwhile?.(); reply(200, { removed: !how.refuse }); return how.refuse ? undefined : void end(); }
      if (what === 'jobs' && !id && req.method === 'POST') { const made = keys.get(sent.key) ?? randomBytes(16).toString('hex'); if (!jobs.has(made)) jobs.set(made, Date.now()); if (sent.key) keys.set(sent.key, made); return reply(202, { id: made }); }
      if (what !== 'jobs' || !job) return reply(404, { error: what === 'jobs' ? 'no such job' : 'not found' });
      if (req.method === 'DELETE') { jobs.delete(id); return reply(200, { deleted: id }); }
      if (file) return reply(200, Buffer.from(model), 'model/gltf-binary');
      if (Date.now() - job < how.workMs) return reply(200, { status: 'working' });
      reply(200, how.fail ? { status: 'failed', error: how.fail } : { status: 'done', seconds: how.workMs / 1000, info: {} });
    });
  });
  const end = () => new Promise((done) => { if (how.gone) return done(); how.gone = true; server.close(() => done()); setTimeout(() => server.closeAllConnections(), 50); });
  await new Promise((go) => server.listen(0, '127.0.0.1', go));
  const settings = { url: `http://127.0.0.1:${server.address().port}`, token, pricePerHour: 0.59, gpu: 'Stand-in', startedAt: new Date(began).toISOString() };
  return { settings, seen, how, end };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [model, file, run] = process.argv.slice(2), { settings } = await standIn({ model: readFileSync(model), loadMs: 20_000, workMs: 20_000 });
  writeFileSync(file, JSON.stringify({ ...settings, run }), { mode: 0o600 });
  console.log(`Stands in at ${settings.url}. Start the app with CHARM_I23D_SETTINGS=${file}`);
}

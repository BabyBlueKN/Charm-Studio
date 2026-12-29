#!/usr/bin/env node
// Picture to 3D model through the private image-to-3D gateway on a RunPod GPU Pod
// (workers/image-to-3d/server.py). Claude Code starts and removes the Pod with the RunPod MCP
// tools; this script carries the picture and the model, which those tools cannot.
//
//   node tools/image-to-3d.mjs token
//       Prints a new random gateway token, for CHARM_GATEWAY_TOKEN when the Pod is created.
//   node tools/image-to-3d.mjs connect <pod id> [--price 0.59] [--gpu "A40"] [--started 2026-12-28T10:00:00Z]
//       Remembers the Pod for this computer in ~/.charm-studio/image-to-3d.json (never in the repo).
//       The token comes from CHARM_I23D_TOKEN or standard input, never the command line (which other
//       programs and the shell history can see). The price per hour, disks included, the graphics card
//       and when the Pod was created are for the Generate page: without a price it cannot keep a limit.
//   node tools/image-to-3d.mjs make <picture> <model.glb> [--quality best|full|fast] [--tries 1-8] [--height 60] [--faces] [--detail] [--seed 1234] [--no-colour]
//                                  [--back <picture>] [--left <picture>] [--right <picture>] [--no-project]
//   The picture's own colours are laid onto the model (--no-project keeps only the paint model's);
//   --back, --left and --right add pictures of the same character from those sides.
//       Sends the picture, waits, saves the GLB and prints the timings as JSON. The Pod keeps the
//       model until it is saved here, then is told to drop it.
//   node tools/image-to-3d.mjs fetch <job id> <model.glb>
//       Waits for and saves the model of a job sent earlier (after a timeout or a broken download).
//
// The GLB is in metres, Y up, standing on the ground and as tall as asked, so the 3D Editor opens
// it at its real size with its colours.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PICTURE_TYPES = { png: 'PNG', jpg: 'JPEG', jpeg: 'JPEG', webp: 'WebP' };
const MAX_PICTURE = 15_000_000;
const VIEW_NAMES = ['back', 'left', 'right'];
const MAX_MODEL = 300_000_000;
const CALL_TIMEOUT = 90_000;
const DOWNLOAD_TIMEOUT = 15 * 60_000; // a 50 MB model through the proxy on a slow line
export const settingsFile = () => process.env.CHARM_I23D_SETTINGS || join(homedir(), '.charm-studio', 'image-to-3d.json');

export const newToken = () => randomBytes(36).toString('base64url');

/** RunPod's HTTPS proxy address for port 8000 of a Pod. */
export function podUrl(pod) {
  if (!/^[a-z0-9]{6,40}$/.test(pod)) throw new Error('That is not a RunPod Pod id');
  return `https://${pod}-8000.proxy.runpod.net`;
}

export function checkGateway({ url, token }) {
  let u;
  try { u = new URL(url); } catch { throw new Error('The gateway address is not a web address'); }
  const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !local) throw new Error('The gateway must use HTTPS');
  if (u.username || u.password || u.search || u.hash) throw new Error('The gateway address must not carry a name, password or query');
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error('The gateway token must be 32 to 128 letters, digits, - or _');
  return { url: u.origin + u.pathname.replace(/\/$/, ''), token };
}

export function readOptions(args) {
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const flag = args[i], number = () => {
      const n = Number(args[++i]);
      if (!Number.isFinite(n)) throw new Error(`${flag} needs a number`);
      return n;
    };
    if (flag === '--height') options.heightMm = number();
    else if (flag === '--faces') options.faces = number();
    else if (flag === '--detail') options.detail = number();
    else if (flag === '--seed') options.seed = number();
    else if (flag === '--no-colour') options.texture = false;
    else if (flag === '--no-project') options.project = false;
    else if (flag === '--tries') {
      const n = Number(args[++i]);
      if (!Number.isInteger(n) || n < 1 || n > 8) throw new Error('--tries is 1 to 8');
      options.tries = n;
    } else if (flag === '--quality') {
      const q = args[++i];
      if (q !== 'fast' && q !== 'full' && q !== 'best') throw new Error('--quality is best, full or fast');
      options.quality = q;
    }
    else throw new Error(`Unknown option ${flag}`);
  }
  return options;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function caller(gateway, send) {
  const { url, token } = checkGateway(gateway);
  return async (path, init = {}, timeout = CALL_TIMEOUT) => {
    const response = await send(url + path, { redirect: 'error', referrerPolicy: 'no-referrer', ...init, headers: { Authorization: 'Bearer ' + token, ...init.headers }, signal: AbortSignal.timeout(timeout) });
    if (response.status === 401) throw new Error('The gateway did not accept the token');
    return response;
  };
}

/**
 * Sends one picture and returns the GLB and what the gateway reported. `send` is fetch (tests pass
 * their own); `wait` is how long to wait in all, including loading the models on a fresh Pod. The
 * job stays on the Pod until `forgetJob` is called, so a model that was paid for is not lost to a
 * broken download.
 */
export async function makeModel(gateway, picture, options = {}, { send = fetch, wait = 30 * 60_000, poll = 3000, now = Date.now, views = {} } = {}) {
  const call = caller(gateway, send);
  if (!picture.length || picture.length > MAX_PICTURE) throw new Error('The picture must be at most 15 MB');
  for (const [name, view] of Object.entries(views)) {
    if (!VIEW_NAMES.includes(name)) throw new Error('Extra views are back, left and right');
    if (!view.length || view.length > MAX_PICTURE) throw new Error(`The ${name} picture must be at most 15 MB`);
  }
  const extra = Object.fromEntries(Object.entries(views).map(([name, view]) => [name, Buffer.from(view).toString('base64')]));
  const began = now();
  const posted = await call('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: Buffer.from(picture).toString('base64'), options, ...(Object.keys(extra).length ? { views: extra } : {}) }) });
  const { id, error } = await posted.json();
  if (posted.status !== 202 || typeof id !== 'string' || !JOB_ID.test(id)) throw new Error(error || `The gateway refused the picture (${posted.status})`);
  return waitForModel(call, id, { wait, poll, now, began });
}

const JOB_ID = /^[a-f0-9]{32}$/;

/** Waits for a job sent earlier and returns its model (the `fetch` command). */
export function fetchModel(gateway, id, { send = fetch, wait = 30 * 60_000, poll = 3000, now = Date.now } = {}) {
  if (!JOB_ID.test(id ?? '')) throw new Error('That is not a job id');
  return waitForModel(caller(gateway, send), id, { wait, poll, now, began: now() });
}

/** Tells the Pod the model is saved, so it drops the job. A failure only leaves it there until it expires. */
export async function forgetJob(gateway, id, { send = fetch } = {}) {
  const response = await caller(gateway, send)(`/jobs/${id}`, { method: 'DELETE' });
  return response.ok;
}

async function waitForModel(call, id, { wait, poll, now, began }) {
  const later = `Fetch it later with: node tools/image-to-3d.mjs fetch ${id} <model.glb>`;
  for (;;) {
    if (now() - began > wait) throw new Error(`No model after waiting; job ${id} may still be running on the Pod. ${later}`);
    await pause(poll);
    let response, state;
    try {
      response = await call(`/jobs/${id}`);
      if (response.status === 404) throw new Error(`The Pod has no job ${id} (it restarted, or the model was already dropped)`);
      state = await response.json();
    } catch (e) {
      if (e instanceof Error && /token|has no job/.test(e.message)) throw e;
      continue; // The proxy can drop one read while the Pod is busy.
    }
    if (state.status === 'failed') throw new Error(state.error || 'The model could not be made');
    if (state.status !== 'done') continue;
    let glb;
    try {
      const download = await call(`/jobs/${id}/model.glb`, {}, DOWNLOAD_TIMEOUT);
      if (!download.ok) throw new Error(`status ${download.status}`);
      glb = new Uint8Array(await download.arrayBuffer());
    } catch (e) {
      if (e instanceof Error && /token/.test(e.message)) throw e;
      throw new Error(`The model could not be downloaded (${e instanceof Error ? e.message : e}); the Pod still has it. ${later}`);
    }
    if (glb.length < 20 || glb.length > MAX_MODEL || new TextDecoder().decode(glb.subarray(0, 4)) !== 'glTF') throw new Error('The gateway did not send a GLB model');
    return { id, glb, info: state.info ?? {}, seconds: state.seconds, totalSeconds: Math.round((now() - began) / 100) / 10 };
  }
}

/** The options of `connect`: what the Generate page needs to keep a limit and to write the receipt. */
export function readConnect(args, now = Date.now()) {
  const facts = { startedAt: new Date(now).toISOString() };
  for (let i = 0; i < args.length; i += 2) {
    const [flag, value] = [args[i], args[i + 1]];
    if (flag === '--price') {
      facts.pricePerHour = Number(value);
      if (!(facts.pricePerHour > 0 && facts.pricePerHour < 100)) throw new Error('--price is dollars per hour');
    } else if (flag === '--gpu') {
      if (!/^[\w .+-]{1,40}$/.test(value ?? '')) throw new Error('--gpu is the name of the graphics card');
      facts.gpu = value;
    } else if (flag === '--started') {
      const at = Date.parse(value ?? '');
      if (!(at <= now + 60_000 && at > now - 86_400_000)) throw new Error('--started is when the Pod was created, within the last day');
      facts.startedAt = new Date(at).toISOString();
    } else throw new Error('Unknown option. Give the token in CHARM_I23D_TOKEN or on standard input, not on the command line');
  }
  // It is paid from its creation on: counted from now, the limit would be passed by as long as it took to get here.
  if (facts.pricePerHour && !args.includes('--started')) throw new Error('With --price also give --started, when the Pod was created');
  return facts;
}

/** The token from CHARM_I23D_TOKEN, or else from standard input when it is piped in. */
async function readToken() {
  if (process.env.CHARM_I23D_TOKEN) return process.env.CHARM_I23D_TOKEN.trim();
  if (process.stdin.isTTY) throw new Error('Give the token in CHARM_I23D_TOKEN or on standard input, not on the command line');
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text.trim();
}

async function save(gateway, out, result) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, result.glb);
  const dropped = await forgetJob(gateway, result.id).catch(() => false);
  return console.log(JSON.stringify({ saved: out, bytes: result.glb.length, seconds: result.seconds, totalSeconds: result.totalSeconds, droppedOnPod: dropped, ...result.info }, null, 2));
}

function saved() {
  try { return JSON.parse(readFileSync(settingsFile(), 'utf8')); } catch { return {}; }
}

const chosenGateway = () => (process.env.CHARM_I23D_URL ? { url: process.env.CHARM_I23D_URL, token: process.env.CHARM_I23D_TOKEN } : saved());

async function main([command, ...args]) {
  if (command === 'token') return console.log(newToken());
  if (command === 'connect') {
    const [pod, ...rest] = args, facts = readConnect(rest);
    const gateway = { ...checkGateway({ url: podUrl(pod ?? ''), token: await readToken() }), ...facts }, before = saved();
    if (before.url && before.url !== gateway.url) console.log(`Another computer, started ${before.startedAt ?? 'earlier'}, was connected until now (${before.url}). Look with list-pods whether it still runs.`);
    mkdirSync(dirname(settingsFile()), { recursive: true });
    writeFileSync(settingsFile(), JSON.stringify(gateway, null, 2), { mode: 0o600 });
    return console.log(`Saved the Pod ${pod} for this computer.`);
  }
  if (command === 'make') {
    const [pictureFile, out, ...rest] = args;
    if (!pictureFile || !out || !out.toLowerCase().endsWith('.glb')) throw new Error('Usage: make <picture> <model.glb> [options]');
    const kind = /\.([a-z]+)$/i.exec(pictureFile)?.[1]?.toLowerCase();
    if (!kind || !(kind in PICTURE_TYPES)) throw new Error('Choose a PNG, JPEG or WebP picture');
    const views = {};
    const others = [];
    for (let i = 0; i < rest.length; i++) {
      const name = /^--(back|left|right)$/.exec(rest[i])?.[1];
      if (!name) { others.push(rest[i]); continue; }
      const file = rest[++i];
      const type = /\.([a-z]+)$/i.exec(file ?? '')?.[1]?.toLowerCase();
      if (!type || !(type in PICTURE_TYPES)) throw new Error(`Choose a PNG, JPEG or WebP picture for --${name}`);
      views[name] = readFileSync(file);
    }
    const gateway = chosenGateway();
    return save(gateway, out, await makeModel(gateway, readFileSync(pictureFile), readOptions(others), { views }));
  }
  if (command === 'fetch') {
    const [id, out] = args;
    if (!id || !out || !out.toLowerCase().endsWith('.glb')) throw new Error('Usage: fetch <job id> <model.glb>');
    const gateway = chosenGateway();
    return save(gateway, out, await fetchModel(gateway, id));
  }
  throw new Error('Commands: token, connect <pod id>, make <picture> <model.glb> [options], fetch <job id> <model.glb>');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  });
}

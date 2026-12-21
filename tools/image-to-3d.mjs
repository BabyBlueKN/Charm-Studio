#!/usr/bin/env node
// Picture to 3D model through the private image-to-3D gateway on a RunPod GPU Pod
// (workers/image-to-3d/server.py). Claude Code starts and removes the Pod with the RunPod MCP
// tools; this script carries the picture and the model, which those tools cannot.
//
//   node tools/image-to-3d.mjs token
//       Prints a new random gateway token, for CHARM_GATEWAY_TOKEN when the Pod is created.
//   node tools/image-to-3d.mjs connect <pod id> <token>
//       Remembers the Pod for this computer in ~/.charm-studio/image-to-3d.json (never in the repo).
//   node tools/image-to-3d.mjs make <picture> <model.glb> [--quality best|full|fast] [--tries 1-8] [--height 60] [--faces] [--detail] [--seed 1234] [--no-colour]
//                                  [--back <picture>] [--left <picture>] [--right <picture>] [--no-project]
//   The picture's own colours are laid onto the model (--no-project keeps only the paint model's);
//   --back, --left and --right add pictures of the same character from those sides.
//       Sends the picture, waits, saves the GLB and prints the timings as JSON.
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
const settingsFile = () => process.env.CHARM_I23D_SETTINGS || join(homedir(), '.charm-studio', 'image-to-3d.json');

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

/**
 * Sends one picture and returns the GLB and what the gateway reported. `send` is fetch (tests pass
 * their own); `wait` is how long to wait in all, including loading the models on a fresh Pod.
 */
export async function makeModel(gateway, picture, options = {}, { send = fetch, wait = 30 * 60_000, poll = 3000, now = Date.now, views = {} } = {}) {
  const { url, token } = checkGateway(gateway);
  if (!picture.length || picture.length > MAX_PICTURE) throw new Error('The picture must be at most 15 MB');
  for (const [name, view] of Object.entries(views)) {
    if (!VIEW_NAMES.includes(name)) throw new Error('Extra views are back, left and right');
    if (!view.length || view.length > MAX_PICTURE) throw new Error(`The ${name} picture must be at most 15 MB`);
  }
  const extra = Object.fromEntries(Object.entries(views).map(([name, view]) => [name, Buffer.from(view).toString('base64')]));
  const headers = { Authorization: 'Bearer ' + token };
  const call = async (path, init = {}) => {
    const response = await send(url + path, { redirect: 'error', referrerPolicy: 'no-referrer', ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(90_000) });
    if (response.status === 401) throw new Error('The gateway did not accept the token');
    return response;
  };
  const began = now();
  const posted = await call('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: Buffer.from(picture).toString('base64'), options, ...(Object.keys(extra).length ? { views: extra } : {}) }) });
  const { id, error } = await posted.json();
  if (posted.status !== 202 || typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) throw new Error(error || `The gateway refused the picture (${posted.status})`);
  for (;;) {
    if (now() - began > wait) throw new Error('No model after waiting; the job may still be running on the Pod');
    await pause(poll);
    let state;
    try {
      state = await (await call(`/jobs/${id}`)).json();
    } catch (e) {
      if (e instanceof Error && /token/.test(e.message)) throw e;
      continue; // The proxy can drop one read while the Pod is busy.
    }
    if (state.status === 'failed') throw new Error(state.error || 'The model could not be made');
    if (state.status !== 'done') continue;
    const response = await call(`/jobs/${id}/model.glb`);
    if (!response.ok) throw new Error(`The model could not be downloaded (${response.status})`);
    const glb = new Uint8Array(await response.arrayBuffer());
    if (glb.length < 20 || glb.length > MAX_MODEL || new TextDecoder().decode(glb.subarray(0, 4)) !== 'glTF') throw new Error('The gateway did not send a GLB model');
    return { glb, info: state.info ?? {}, seconds: state.seconds, totalSeconds: Math.round((now() - began) / 100) / 10 };
  }
}

function saved() {
  try { return JSON.parse(readFileSync(settingsFile(), 'utf8')); } catch { return {}; }
}

async function main([command, ...args]) {
  if (command === 'token') return console.log(newToken());
  if (command === 'connect') {
    const [pod, token] = args;
    const gateway = checkGateway({ url: podUrl(pod ?? ''), token });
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
    const gateway = { url: process.env.CHARM_I23D_URL, token: process.env.CHARM_I23D_TOKEN };
    const result = await makeModel(gateway.url ? gateway : saved(), readFileSync(pictureFile), readOptions(others), { views });
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, result.glb);
    return console.log(JSON.stringify({ saved: out, bytes: result.glb.length, seconds: result.seconds, totalSeconds: result.totalSeconds, ...result.info }, null, 2));
  }
  throw new Error('Commands: token, connect <pod id> <token>, make <picture> <model.glb> [options]');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  });
}

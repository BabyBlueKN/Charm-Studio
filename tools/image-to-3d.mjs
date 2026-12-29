#!/usr/bin/env node
// Picture to 3D model through the private image-to-3D gateway on a RunPod GPU Pod
// (workers/image-to-3d/server.py). Claude Code starts and removes the Pod with the RunPod MCP
// tools; this script carries the picture and the model, which those tools cannot.
//
//   node tools/image-to-3d.mjs rent --price 0.59 --limit 0.50 --gpu "A40" [--for <run>]
//       After the owner's yes and right before the Pod is created: keeps a record of the rental on this
//       computer and prints what goes into create-pod. The record is there before the Pod is, under a
//       name of its own, so a Pod whose answer was lost is found again by that name in list-pods. The
//       key of its gateway is made here and never printed: the Pod gets only its fingerprint.
//       --price is dollars per hour, disk included; --limit is the most it may cost. --for is the number of
//       the run in the app, as its request gives it: only that run uses this computer and has it removed.
//       Without it the app only shows it.
//   node tools/image-to-3d.mjs connect <pod id> [--name <rental>] [--price 0.61]
//       Right after create-pod: which Pod it became. --price when RunPod's answer names another one; when
//       that is higher it prints the earlier stop that the Pod has to get with update-pod.
//   node tools/image-to-3d.mjs rentals
//       The rentals that are not known to be gone.
//   node tools/image-to-3d.mjs forget <rental> [--ran yes|no]
//       After list-pods has shown that no Pod of this name is there. Refused while it still answers. One that
//       was never connected needs --ran: "yes" when its Pod was created at any time, also when nobody knows;
//       "no" only when it surely never was. The run that it was rented for counts what it can have cost.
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
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

/**
 * The rentals kept on this computer (never in the repository), one file each, so that ending one can never touch another. Beside that folder
 * `settingsFile()` itself may hold one: that is where the stand-in of the tests is.
 */
const rentalsFolder = () => settingsFile().replace(/\.json$/, '') + '-rentals';
/** The words left for the runs of those that are gone (`endRental`), one file each. */
const overFolder = () => settingsFile().replace(/\.json$/, '') + '-over';
const NAME = /^charm-3d-[a-z0-9]{6}$/, RUN = /^[\w-]{1,40}$/;
/**
 * So long the weights may take to load at most, and so long a model takes with the removal after it, in minutes (packages/defaults, generate.ts).
 * A computer that is not ready in time for a model within its amount removes itself: it could only cost more.
 */
export const LOAD_MINUTES = 45, MODEL_MINUTES = 7;
/** What a Pod is told of its key. */
export const fingerprint = (key) => createHash('sha256').update(key).digest('hex');
function readRental(file) {
  const r = JSON.parse(readFileSync(file, 'utf8')), { url, token } = r.url ? checkGateway(r) : { url: null, token: String(r.token) };
  const time = (v) => (Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null), more = (v) => (v > 0 ? Number(v) : null);
  // One without a name is known by its key: another one in the same file is another computer.
  const id = NAME.test(r.id) ? r.id : `other-${fingerprint(token).slice(0, 12)}`;
  return { id, run: RUN.test(r.run ?? '') ? r.run : null, file, url, token, pricePerHour: more(r.pricePerHour), gpu: typeof r.gpu === 'string' ? r.gpu : null, limitUsd: more(r.limitUsd), startedAt: time(r.startedAt) ?? new Date().toISOString(), stopAt: time(r.stopAt) };
}
/** All that are not known to be gone, the last first. `unsure`: a record is there that cannot be read. */
export function readRentals() {
  const files = existsSync(settingsFile()) ? [settingsFile()] : [], rentals = [];
  let unsure = false;
  try {
    for (const f of readdirSync(rentalsFolder())) if (f.endsWith('.json')) files.push(join(rentalsFolder(), f));
  } catch (e) { unsure = e.code !== 'ENOENT'; }
  for (const file of files) try { rentals.push(readRental(file)); } catch (e) { if (e.code !== 'ENOENT') unsure = true; }
  return { rentals: rentals.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)), unsure };
}
/** It is for another run from now on. */
export function giveRental({ id, file }, run) {
  if (!RUN.test(run)) throw new Error('That is not the number of a run');
  if (readRental(file).id === id) writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), run }, null, 2), { mode: 0o600 });
}
/** It is gone: its record goes, and only its own. */
export function dropRental({ id, file }) {
  try { if (readRental(file).id === id) rmSync(file); } catch { /* It is not there any more. */ }
}
/**
 * It is gone, on the word of somebody who has looked. The run that it was rented for is left a word of it, which stays until that run has counted
 * it (`countedRental`): its page may have been closed all the while. `ran`: whether it was ever created; one that was connected was.
 */
export function endRental(rental, ran = true) {
  const { id, run, gpu, pricePerHour, startedAt, stopAt, url } = rental;
  if (run) {
    mkdirSync(overFolder(), { recursive: true, mode: 0o700 });
    writeFileSync(join(overFolder(), `${id}.json`), JSON.stringify({ id, run, gpu, pricePerHour, startedAt, stopAt, goneAt: new Date().toISOString(), ran: !!url || ran }, null, 2), { mode: 0o600 });
  }
  dropRental(rental);
}
/** What was left for a run and is not counted yet. `unsure`: a word is there that cannot be read. */
export function overRentals(run) {
  let names = [], unsure = false;
  try { names = readdirSync(overFolder()).filter((f) => f.endsWith('.json')); } catch (e) { unsure = e.code !== 'ENOENT'; }
  const over = names.flatMap((f) => {
    try {
      const o = JSON.parse(readFileSync(join(overFolder(), f), 'utf8'));
      if (`${o.id}.json` !== f || !Number.isFinite(Date.parse(o.startedAt)) || !Number.isFinite(Date.parse(o.goneAt))) throw new Error('This word cannot be read');
      return o.run === run ? [o] : [];
    } catch (e) { if (e.code !== 'ENOENT') unsure = true; return []; }
  });
  // One whose own record is still there is not over: the word is written first.
  const { rentals } = readRentals();
  return { over: over.filter((o) => !rentals.some((r) => r.id === o.id)), unsure };
}
/** Its run has it on the receipt. */
export function countedRental(id, run) {
  if (overRentals(run).over.some((o) => o.id === id)) rmSync(join(overFolder(), `${id}.json`), { force: true });
}

const flags = (args, known) => {
  const out = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!known.includes(args[i])) throw new Error(`The options are ${known.join(', ')}`);
    out[args[i].slice(2)] = args[i + 1] ?? '';
  }
  return out;
};
const perHour = (v) => {
  if (!(Number(v) > 0 && Number(v) < 100)) throw new Error('--price is dollars per hour, disk included');
  return Number(v);
};
/** The options of `rent`, and until when the amount lasts. */
export function readRent(args, now = Date.now()) {
  const o = flags(args, ['--price', '--limit', '--gpu', '--for']), pricePerHour = perHour(o.price), limitUsd = Number(o.limit);
  if (!(limitUsd > 0 && limitUsd < 100)) throw new Error('--limit is the most it may cost, in dollars');
  if (!/^[\w .+-]{1,40}$/.test(o.gpu ?? '')) throw new Error('--gpu is the name of the graphics card');
  if (o.for !== undefined && !RUN.test(o.for)) throw new Error('--for is the number of the run, as the request of the app gives it');
  const minutes = (60 * limitUsd) / pricePerHour, at = (m) => new Date(now + m * 60_000).toISOString();
  if (minutes <= MODEL_MINUTES) throw new Error(`$${limitUsd} last ${Math.floor(minutes)} minutes at this price: that is too short for a model.`);
  // Counted from now: the Pod is created a moment later, so this is never less than what is paid.
  return { run: o.for ?? null, pricePerHour, limitUsd, gpu: o.gpu, startedAt: at(0), stopAt: at(minutes), readyBy: at(Math.min(LOAD_MINUTES, minutes - MODEL_MINUTES)) };
}
function rent(args) {
  const { readyBy, ...facts } = readRent(args), { rentals, unsure } = readRentals();
  if (unsure) throw new Error('A record of an earlier rental cannot be read. Look in list-pods what is there before another one is rented.');
  if (rentals.length) throw new Error(`${rentals[0].id}, started ${rentals[0].startedAt}, is not known to be gone. Look for it in list-pods first; "forget" takes its record away.`);
  const { over, unsure: lost } = overRentals(facts.run), ran = over.find((o) => o.ran);
  if (lost) throw new Error('The word of an earlier rental cannot be read, so it is not known what is left of the amount.');
  // The amount in this request does not know of it yet.
  if (facts.run && ran) throw new Error(`${ran.id} has run for this one too, and that is not counted yet. Open the app and take the run up again: its new request names what is left.`);
  const id = `charm-3d-${Array.from(randomBytes(6), (b) => (b % 36).toString(36)).join('')}`, token = newToken();
  mkdirSync(rentalsFolder(), { recursive: true, mode: 0o700 });
  writeFileSync(join(rentalsFolder(), `${id}.json`), JSON.stringify({ id, token, ...facts }, null, 2), { mode: 0o600, flag: 'wx' });
  console.log(`Kept on this computer as ${id}. At $${facts.pricePerHour} an hour, $${facts.limitUsd} last ${Math.floor((60 * facts.limitUsd) / facts.pricePerHour)} minutes. For create-pod, beside the image, the command, the graphics card and the data centers:`);
  // Its own disk only, no volume: that costs nothing once the Pod is stopped, and a Pod whose gateway ends is removed.
  console.log(JSON.stringify({ 'Idempotency-Key': id, body: { name: id, disk: 80, stopAt: facts.stopAt, restarts: { policy: 'NEVER', terminateOnExit: true }, env: { CHARM_GATEWAY_KEY_SHA256: fingerprint(token), CHARM_READY_BY: readyBy } } }, null, 2));
  if (!facts.run) console.log('It is for no run of the app (--for), so the app only shows it.');
}
function connect([pod, ...args]) {
  const url = podUrl(pod ?? ''), o = flags(args, ['--name', '--price']), open = readRentals().rentals.filter((r) => !r.url && (!o.name || r.id === o.name));
  if (open.length !== 1) throw new Error(open.length ? 'More than one rental waits for its Pod: say which with --name' : 'No rental waits for its Pod. "rent" comes first, before the Pod is created.');
  const [{ file, id, pricePerHour, limitUsd, startedAt }] = open, price = o.price ? perHour(o.price) : pricePerHour;
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), url, pricePerHour: price }, null, 2), { mode: 0o600 });
  console.log(`${id} is connected. The app goes on by itself.`);
  if (price > pricePerHour) {
    console.log(`It costs $${price} an hour and not $${pricePerHour}: tell the owner. The amount stays the same, so it lasts shorter.`);
    // The Pod was created with the stop of the lower price. The record keeps that one: it is the last stop until it is changed there.
    if (limitUsd) console.log(`Its stop has to come earlier. Right now, with update-pod for this Pod:\n${JSON.stringify({ body: { stopAt: new Date(Date.parse(startedAt) + (limitUsd / price) * 3_600_000).toISOString() } }, null, 2)}`);
  }
}
async function forget([name, ...args]) {
  const r = readRentals().rentals.find((x) => x.id === name), { ran } = flags(args, ['--ran']);
  if (!r) throw new Error('There is no rental of this name');
  if (ran !== undefined && ran !== 'yes' && ran !== 'no') throw new Error('--ran is yes or no');
  if (!r.url && !ran) throw new Error(`${name} was never connected. Was its Pod ever created? Then it cost money, and the app has to count that: add "--ran yes", also when you do not know it. Add "--ran no" only when it surely never was.`);
  if (r.url && ran === 'no') throw new Error(`${name} was connected, so it did run.`);
  // Any answer in our gateway's own words, also a refused key, comes from a Pod that runs.
  const said = r.url && await caller(r, fetch)(`/jobs/${'0'.repeat(32)}`, {}, 15_000).then((a) => a.json(), (e) => (/token/.test(e.message) ? {} : null)).catch(() => null);
  if (said) throw new Error(`${name} still answers, so it is still running. Have it deleted first.`);
  endRental(r, ran !== 'no');
  console.log(`The record of ${name} is taken away.${r.run && ran !== 'no' ? ' The app counts the most that it can have cost. For another one take the new request of the app: it names what is left.' : ''}`);
}

async function save(gateway, out, result) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, result.glb);
  const dropped = await forgetJob(gateway, result.id).catch(() => false);
  return console.log(JSON.stringify({ saved: out, bytes: result.glb.length, seconds: result.seconds, totalSeconds: result.totalSeconds, droppedOnPod: dropped, ...result.info }, null, 2));
}

const chosenGateway = () => (process.env.CHARM_I23D_URL ? { url: process.env.CHARM_I23D_URL, token: process.env.CHARM_I23D_TOKEN } : readRentals().rentals.find((r) => r.url) ?? {});

async function main([command, ...args]) {
  if (command === 'rent') return rent(args);
  if (command === 'connect') return connect(args);
  if (command === 'forget') return forget(args);
  if (command === 'rentals') {
    const { rentals, unsure } = readRentals();
    for (const r of rentals) console.log(`${r.id}: ${r.gpu ?? 'graphics card not known'}, ${r.pricePerHour === null ? 'price not known' : `$${r.pricePerHour} an hour`}, since ${r.startedAt}, ${r.run ? `for ${r.run}, ` : ''}${r.url ? 'connected' : 'not known whether its Pod was created'}`);
    if (unsure) console.log('A record is there that cannot be read.');
    else if (!rentals.length) console.log('None.');
    return;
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
  throw new Error('Commands: rent, connect <pod id>, rentals, forget <rental>, make <picture> <model.glb> [options], fetch <job id> <model.glb>');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  });
}

/**
 * The browser tests of one machine of the CI, in two lanes side by side: two shares of tools/ci-share.mjs, each with a server, a store of
 * prepared libraries and a folder for pictures of its own, so that neither sees the other.
 *   node tools/ci-lanes.mjs 3/8    the third of eight machines takes the shares 5/16 and 6/16
 * In each lane one test runs at a time, as before. One lane leaves about half of a machine idle (measured 2026-12-29: two shares together took
 * as long as one alone).
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { LONG, shareOf } from './ci-share.mjs';

export const LANES = 2;
const web = fileURLToPath(new URL('../apps/web', import.meta.url));

/** The shares of a machine, "5/16" and "6/16" for the third of eight. */
export const lanesOf = (n, of) => Array.from({ length: LANES }, (_, i) => `${(n - 1) * LANES + i + 1}/${of * LANES}`);

/** What Playwright is asked for, one call after the other: the files of the share, then its part of the longest file. */
export function callsOf(share) {
  const { files, part } = shareOf('browser', share), short = (f) => f.replace('apps/web/', '');
  return [...(files.length ? [files.map(short)] : []), ...(part ? [[short(LONG), '--fully-parallel', `--shard=${part}`]] : [])];
}

async function lane(share, port) {
  const start = Date.now(), say = (text) => console.log(`[${share}] ${text}`);
  let bad = 0;
  for (const [i, call] of callsOf(share).entries()) {
    const child = spawn('npx', ['playwright', 'test', ...call, '--trace', 'off', `--output=test-results/${port}-${i}`], {
      cwd: web, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CHARM_DEV_PORT: String(port), CHARM_DEV_CACHE: `node_modules/.vite-${port}`, FORCE_COLOR: '0' } });
    for (const out of [child.stdout, child.stderr]) createInterface({ input: out }).on('line', say);
    const code = await new Promise((done) => { child.on('error', (e) => { say(String(e)); done(1); }); child.on('close', (c) => done(c ?? 1)); });
    if (code) bad = code;
  }
  say(`${bad ? 'FAILED' : 'passed'} after ${Math.round((Date.now() - start) / 1000)} s`);
  return bad;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [n, of] = (process.argv[2] ?? '').split('/').map(Number);
  if (!(n >= 1 && n <= of)) throw new Error('Usage: ci-lanes.mjs <machine>/<machines>');
  const ends = await Promise.all(lanesOf(n, of).map((share, i) => lane(share, 5173 + 100 * i)));
  process.exitCode = ends.some(Boolean) ? 1 : 0;
}

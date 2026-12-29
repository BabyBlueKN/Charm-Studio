/**
 * The browser tests of one machine of the CI: its share of tools/ci-share.mjs, one test at a time.
 *   node tools/ci-browser.mjs 3/13    the third of thirteen machines
 * Two shares side by side on one machine were tried (2026-12-29): each test then took 1.65 times as long, so a machine did only a fifth more,
 * and cuts that a test waits for no longer came in time.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LONG, shareOf } from './ci-share.mjs';

/** What Playwright is asked for, one call after the other: the files of the share, then its part of the longest file. */
export function callsOf(share) {
  const { files, part } = shareOf('browser', share), short = (f) => f.replace('apps/web/', '');
  return [...(files.length ? [files.map(short)] : []), ...(part ? [[short(LONG), '--fully-parallel', `--shard=${part}`]] : [])];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Both are run, also when the first one fails, and each keeps what its pages showed in a folder of its own.
  const ends = callsOf(process.argv[2] ?? '').map((call, i) => spawnSync('npx', ['playwright', 'test', ...call, '--trace', 'off', `--output=test-results/${i}`], { cwd: fileURLToPath(new URL('../apps/web', import.meta.url)), stdio: 'inherit' }).status);
  process.exitCode = ends.every((e) => e === 0) ? 0 : 1;
}

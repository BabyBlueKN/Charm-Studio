/**
 * Shares the test files out over the machines of the CI by how long they take, so that all of them finish at about the same time.
 *   node tools/ci-share.mjs unit 1/3      the unit tests of the first of three machines
 *   node tools/ci-share.mjs browser 2/15  the browser tests of the second of fifteen
 *   node tools/ci-share.mjs long 2/15     the part of the longest file that machine takes, "3/3", or nothing
 * ci-times.json has the seconds measured in real runs; `node tools/ci-times.mjs <run>` renews it. A file it does not know counts as a middling
 * one: it runs all the same, and the shares only become less even with time. The files come from git, so a new one takes part by itself.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** As in vitest.config.ts, and the browser tests on the development server. The two shared- files need the finished build. */
export const KINDS = {
  unit: /^(packages\/[^/]+\/(src|test)|apps\/web\/src|tools)\/(.+\/)?[^/]+\.test\.ts$/,
  browser: /^apps\/web\/e2e\/(?!shared-folder\.|shared-lists\.)[^/]+\.spec\.ts$/,
};

/** One file longer than a machine's share. Its tests stand alone, so it is cut into parts, each shared out like a file. */
export const LONG = 'apps/web/e2e/model-split.spec.ts', LONG_PARTS = 3;
const PART = `${LONG}#`;

/** A file nobody has timed yet, seconds. */
const UNKNOWN_S = 20;

export const filesOf = (kind) => execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((f) => KINDS[kind].test(f));

/** The files of a kind, the long one as its parts. */
export const piecesOf = (kind) => filesOf(kind).flatMap((f) => (f === LONG ? Array.from({ length: LONG_PARTS }, (_, i) => `${PART}${i + 1}/${LONG_PARTS}`) : [f]));

/** The longest first, each to the machine with the least to do. */
export function share(files, times, parts) {
  const took = (f) => (f.startsWith(PART) ? (times[LONG] ?? UNKNOWN_S) / LONG_PARTS : times[f] ?? UNKNOWN_S), out = Array.from({ length: parts }, () => ({ seconds: 0, files: [] }));
  for (const f of [...files].sort((a, b) => took(b) - took(a) || (a < b ? -1 : 1))) {
    const to = out.reduce((least, o) => (o.seconds < least.seconds ? o : least));
    to.files.push(f);
    to.seconds += took(f);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, part = ''] = process.argv.slice(2), kind = what === 'long' ? 'browser' : what, [n, of] = part.split('/').map(Number);
  if (!Object.hasOwn(KINDS, kind) || !(n >= 1 && n <= of)) throw new Error('Usage: ci-share.mjs unit|browser|long <part>/<parts>');
  const files = share(piecesOf(kind), JSON.parse(readFileSync(new URL('ci-times.json', import.meta.url), 'utf8')), of)[n - 1].files;
  // Playwright runs in apps/web and looks for these in the whole path.
  if (what === 'long') console.log(files.find((f) => f.startsWith(PART))?.slice(PART.length) ?? '');
  else console.log(files.filter((f) => !f.startsWith(PART)).map((f) => (kind === 'browser' ? f.replace('apps/web/', '') : f)).join(' '));
}

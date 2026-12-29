/**
 * Shares the test files out over the machines of the CI by how long they take, so that all of them finish at about the same time.
 *   node tools/ci-share.mjs unit 1/3      the unit tests of the first of three machines
 *   node tools/ci-share.mjs browser 2/12  the browser tests of the second of twelve
 * ci-times.json has the seconds measured in one run of main. A file it does not know counts as a middling one: it runs all the same, and the
 * shares only become less even with time. The files come from git, so a new one takes part by itself.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** As in vitest.config.ts, and the browser tests on the development server. The splitter's long files are shared out test by test instead (ci.yml). */
export const KINDS = {
  unit: /^(packages\/[^/]+\/(src|test)|apps\/web\/src|tools)\/(.+\/)?[^/]+\.test\.ts$/,
  browser: /^apps\/web\/e2e\/(?!(model|clean)-split|quick-reopen|shared-folder\.|shared-lists\.)[^/]+\.spec\.ts$/,
};

/** A file nobody has timed yet, seconds. */
const UNKNOWN_S = 20;

export const filesOf = (kind) => execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((f) => KINDS[kind].test(f));

/** The longest first, each to the machine with the least to do. */
export function share(files, times, parts) {
  const took = (f) => times[f] ?? UNKNOWN_S, out = Array.from({ length: parts }, () => ({ seconds: 0, files: [] }));
  for (const f of [...files].sort((a, b) => took(b) - took(a) || (a < b ? -1 : 1))) {
    const to = out.reduce((least, o) => (o.seconds < least.seconds ? o : least));
    to.files.push(f);
    to.seconds += took(f);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [kind, part = ''] = process.argv.slice(2), [n, of] = part.split('/').map(Number);
  if (!Object.hasOwn(KINDS, kind) || !(n >= 1 && n <= of)) throw new Error('Usage: ci-share.mjs unit|browser <part>/<parts>');
  const files = share(filesOf(kind), JSON.parse(readFileSync(new URL('ci-times.json', import.meta.url), 'utf8')), of)[n - 1].files;
  // Playwright runs in apps/web and looks for these in the whole path.
  console.log(files.map((f) => (kind === 'browser' ? f.replace('apps/web/', '') : f)).join(' '));
}

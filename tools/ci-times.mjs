/**
 * Renews tools/ci-times.json, by which the test files are shared out over the machines, from full runs that passed:
 *   node tools/ci-times.mjs <run id> [<run id> ...]     (needs the GitHub command line, signed in)
 * A file gets the mean of the runs. A file they do not have keeps its time; one that is no longer in the project is taken out.
 */
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

/** Seconds of each test file in the log of one job: the lines of Vitest for whole files, those of Playwright for single tests. */
export function timesIn(log) {
  const out = {}, add = (f, s) => { out[f] = (out[f] ?? 0) + s; }, UNITS = { ms: 0.001, s: 1, m: 60, h: 3600 };
  for (const line of log.replace(/\x1b\[[0-9;]*m/g, '').split('\n')) {
    const unit = /^(?:\S+Z)?\s+✓ (\S+\.test\.ts) \(.*\) ([\d.]+)ms\s*$/.exec(line);
    if (unit) { add(unit[1], unit[2] / 1000); continue; }
    const browser = /✓\s+\d+ .*?(e2e\/[\w.-]+\.spec\.ts):\d+.*\(([\d.]+)(ms|s|m|h)\)\s*$/.exec(line);
    if (browser) add(`apps/web/${browser[1]}`, browser[2] * UNITS[browser[3]]);
  }
  return out;
}

/** The old times with the new ones put in, for the files there are, in order. */
export function renewed(old, runs, files) {
  const all = {};
  for (const f of [...files].sort()) {
    const seen = runs.map((r) => r[f]).filter((s) => s !== undefined);
    if (seen.length) all[f] = Math.max(1, Math.round(seen.reduce((a, b) => a + b, 0) / seen.length));
    else if (old[f] !== undefined) all[f] = old[f];
  }
  return all;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = process.argv.slice(2), file = new URL('ci-times.json', import.meta.url), root = fileURLToPath(new URL('..', import.meta.url));
  if (!ids.length || ids.some((i) => !/^\d+$/.test(i))) throw new Error('Usage: ci-times.mjs <run id> [<run id> ...]');
  const gh = async (...args) => (await promisify(execFile)('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })).stdout;
  const runs = await Promise.all(ids.map(async (id) => {
    const { jobs } = JSON.parse(await gh(`repos/{owner}/{repo}/actions/runs/${id}/jobs?per_page=100`)), total = {};
    const logs = await Promise.all(jobs.filter((j) => j.conclusion === 'success').map(async (j) => [/build/.test(j.name), timesIn(await gh('--allow-escape-sequences', `repos/{owner}/{repo}/actions/jobs/${j.id}/logs`))]));
    const sum = (built) => { for (const [b, t] of logs) if (b === built) for (const [f, s] of Object.entries(t)) total[f] = (total[f] ?? 0) + s; };
    sum(false);
    // The finished build runs some of the same files again, on another server: only those that run nowhere else count.
    const seen = new Set(Object.keys(total));
    for (const [b, t] of logs) if (b) for (const f of Object.keys(t)) if (seen.has(f)) delete t[f];
    sum(true);
    return total;
  }));
  const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((f) => /\.(test|spec)\.ts$/.test(f));
  const all = renewed(JSON.parse(readFileSync(file, 'utf8')), runs, files);
  writeFileSync(file, `${JSON.stringify(all, null, 1)}\n`);
  console.log(`${Object.keys(all).length} files, ${Math.round(Object.values(all).reduce((a, b) => a + b, 0) / 60)} minutes`);
}

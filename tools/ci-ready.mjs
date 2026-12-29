/**
 * May this branch be merged? Looks at the full run of its newest commit and answers as soon as the last machine is done, without waiting for the
 * closing job "All checks passed": that one says the same, but has to stand in line for a machine of its own.
 *   node tools/ci-ready.mjs <branch>          the answer now
 *   node tools/ci-ready.mjs <branch> --wait   waits for it, looking every two minutes
 * Only "OK TO MERGE" at the start of the line, and exit code 0, mean that everything ran and passed. Reads through the GitHub CLI; changes nothing.
 */
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const FULL = 'Full run / ', CLOSING = `${FULL}All checks passed`, NEEDED = ['test', 'build', 'browser'];

/** What the jobs of one run say: 'ok', 'failed' (with names), 'waiting' (with names) or 'short'. Every machine of every part must be there: "browser (3/13)" asks for all thirteen. */
export function verdictOf(jobs) {
  const full = jobs.filter((j) => j.name.startsWith(FULL)), closing = full.find((j) => j.name === CLOSING);
  if (!full.some((j) => j.conclusion !== 'skipped')) return { is: 'short', names: [] };
  if (closing?.conclusion === 'success') return { is: 'ok', names: [] };
  const work = full.filter((j) => j !== closing && j.name !== `${FULL}release`), name = (j) => j.name.slice(FULL.length);
  const bad = work.filter((j) => j.conclusion && j.conclusion !== 'success' && j.conclusion !== 'skipped').map(name);
  if (bad.length || (closing?.conclusion && closing.conclusion !== 'cancelled')) return { is: 'failed', names: bad.length ? bad : ['All checks passed'] };
  const green = new Set(work.filter((j) => j.conclusion === 'success').map(name)), missing = work.filter((j) => !j.conclusion).map(name);
  for (const part of NEEDED) {
    const all = work.map(name).map((n) => /^(.+) \(\d+\/(\d+)\)$/.exec(n)).filter((m) => m?.[1] === part);
    if (!all.length) missing.push(part);
    for (const of of new Set(all.map((m) => Number(m[2])))) for (let i = 1; i <= of; i++) if (!green.has(`${part} (${i}/${of})`)) missing.push(`${part} (${i}/${of})`);
  }
  return { is: missing.length ? 'waiting' : 'ok', names: [...new Set(missing)] };
}

const gh = (path, q) => JSON.parse(execFileSync('gh', ['api', `repos/{owner}/{repo}/${path}`, '-q', q], { encoding: 'utf8', maxBuffer: 1 << 26 }));

/** The answer for the newest commit of a branch, from its newest run that is not a short one. */
function look(branch) {
  const sha = gh(`git/ref/heads/${branch}`, '.object.sha | tojson');
  const runs = gh(`actions/runs?head_sha=${sha}&per_page=50`, '[.workflow_runs[] | select(.name == "CI" or (.path | endswith("/ci.yml"))) | {id, status}]');
  for (const run of runs) {
    const jobs = gh(`actions/runs/${run.id}/jobs?per_page=100`, '[.jobs[] | {name, conclusion}]'), v = verdictOf(jobs);
    if (v.is !== 'short' || (jobs.length === 0 && run.status !== 'completed')) return { sha, id: run.id, ended: run.status === 'completed', ...v };
  }
  return { sha, is: 'none', names: [] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const branch = process.argv[2], wait = process.argv.includes('--wait');
  if (!branch) throw new Error('Usage: ci-ready.mjs <branch> [--wait]');
  let at = look(branch);
  // A run that ended without all of its machines was stopped: nothing more will come.
  while (wait && at.is === 'waiting' && !at.ended) { await sleep(120_000); at = look(branch); }
  const words = { ok: 'OK TO MERGE', failed: 'FAILED', waiting: at.ended ? 'STOPPED before the end' : 'NOT YET', none: 'NO FULL RUN: mark the pull request ready, or start one by hand' };
  console.log(`${words[at.is]} ${at.sha.slice(0, 8)}${at.id ? ` run ${at.id}` : ''}${at.names.length ? `: ${at.names.join(', ')}` : ''}`);
  process.exitCode = at.is === 'ok' ? 0 : 1;
}

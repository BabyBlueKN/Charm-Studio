/**
 * Draws the built-in library shapes with ChatGPT's image model through Codex (the owner's ChatGPT
 * sign-in; no API key), one `codex exec` per shape, in the house style of docs/ARTWORK_STYLE.md, drawn cute
 * for babies and young children (owner, 2026-12-15).
 * Drawings go to a local folder outside the repository (default ~/.charm-studio/library-src); shapes
 * already drawn are skipped, so the run can stop and resume. Before each shape the Codex usage is
 * read (tools/agents/usage.ps1) and the run stops when the 5-hour or weekly limit is close.
 *
 * Usage: node tools/library/generate.mjs [--only id,id] [--max N] [--out dir] [--account 1|2] [--max-five %] [--max-week %]
 * The caps default to 90 % of the 5-hour window and 99 % of the week; account 1 is run with 70 and 60 (owner).
 */
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('--out', join(homedir(), '.charm-studio', 'library-src'));
const only = arg('--only', '')?.split(',').filter(Boolean) ?? [];
const max = Number(arg('--max', '999'));
const account = arg('--account', '1');
const maxFive = Number(arg('--max-five', '90'));
const maxWeek = Number(arg('--max-week', '99'));
mkdirSync(out, { recursive: true });

const catalog = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8'));
const style = readFileSync(new URL('../../docs/ARTWORK_STYLE.md', import.meta.url), 'utf8');
const body = /^## Rules\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(style)?.[1] ?? '';
// Rules about tracing a photographed item do not apply to drawing from a description.
const photoOnly = ['Trace the photographed', 'Do not make it symmetrical', 'Change only what', 'Rebuild parts cut off', 'View straight from above', 'Draw the item in the same orientation'];
const rules = body.split('\n').map((l) => /^\s*[-*]\s+(.*\S)\s*$/.exec(l)?.[1]).filter((r) => r && !photoOnly.some((p) => r.startsWith(p)));

export function libraryPrompt(id, draw) {
  return [
    'Use your image generation tool.',
    `Draw original cookie-cutter line art of ${draw}. A classic cookie shape that bakes well: a compact outline without thin protruding parts.`,
    'The cookies are for babies, toddlers and young children, so make it cute: soft rounded chunky shapes, slightly big head and short limbs for animals and characters, a small happy face (two dot eyes, a small smile, optional round cheeks) on animals, characters and objects where a face suits them (a pumpkin, a ghost, a cloud, the sun), nothing scary, sharp or spiky. Halloween shapes are friendly and sweet, not spooky.',
    'Keep the inner detail simple and large enough to stamp clearly into dough: a few bold lines, no fine hatching or texture.',
    'Make it your own design; do not copy any existing cookie cutter, brand or character.',
    "The cookie's longest side will be 75 mm. Follow every rule below exactly; they are the owner's standard.",
    ...rules.map((r) => '- ' + r),
    '',
    'Printable sizes at that final size (hard limits):',
    '- Draw every line about 0.8 mm (1/94 of the longest side) wide, evenly. Never thinner than 0.5 mm (1/150).',
    '- Keep separate lines and shapes at least 0.6 mm (1/125 of the longest side) apart.',
    '- Square image, high resolution, the item upright and filling about 90% of the height.',
    `Save the generated image in the current folder as ${id}.png. Do not create or change any other file. Print only the path.`,
  ].join('\n');
}

function usage() {
  const r = spawnSync('powershell', ['-NoProfile', '-File', new URL('../agents/usage.ps1', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '-Account', account], { encoding: 'utf8' });
  const n = (k) => Number(new RegExp(`${k}\\s*:\\s*(\\d+)`).exec(r.stdout)?.[1] ?? NaN);
  return { five: n('fiveHourPercent'), week: n('weeklyPercent') };
}

const codexJs = join(process.env.APPDATA ?? '', 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
const env = { ...process.env, ...(account === '2' ? { CODEX_HOME: join(homedir(), '.codex-account2') } : {}) };
const todo = catalog.groups.flatMap((g) => g.shapes).filter((s) => (!only.length || only.includes(s.id)) && !existsSync(join(out, s.id + '.png'))).slice(0, max);
console.log(`${todo.length} to draw into ${out}`);
for (const s of todo) {
  const u = usage();
  if (!(u.five < maxFive && u.week < maxWeek)) { console.log(`stop: usage 5h ${u.five}% week ${u.week}%`); break; }
  const t0 = Date.now();
  const code = await new Promise((done) => {
    const c = spawn(existsSync(codexJs) ? process.execPath : 'codex', [...(existsSync(codexJs) ? [codexJs] : []), 'exec', '--skip-git-repo-check', '-C', out, '-s', 'workspace-write', '-'], { env, stdio: ['pipe', 'ignore', 'ignore'] });
    c.stdin.end(libraryPrompt(s.id, s.draw));
    const timer = setTimeout(() => c.kill(), 6 * 60_000);
    c.on('exit', (k) => { clearTimeout(timer); done(k); });
  });
  const ok = existsSync(join(out, s.id + '.png'));
  console.log(`${s.id} ${ok ? 'drawn' : 'FAILED'} exit ${code} ${Math.round((Date.now() - t0) / 1000)} s (usage 5h ${u.five}% week ${u.week}%)`);
}

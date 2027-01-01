/**
 * The test set of the automatic split (docs/development/SPLIT_TEST_SET.md): made-up figures, split as the app does it, and scored.
 *   node tools/split-set.mjs run [1/6] [figure,figure]   runs all, a share of them, or these; then prints their table
 *   node tools/split-set.mjs table [folder]              prints the table of what is there, as Markdown
 * The results are files in split-set/ (SPLIT_SET_OUT: another folder). A bad score is no failure, only a run that broke.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), SET = new URL('../packages/mesh/test/figures.ts', import.meta.url);

/** The figures by their order in the set, as its file says them: read as text, so that this needs nothing built. */
export const figureIds = () => [...readFileSync(SET, 'utf8').matchAll(/^ {4}id: '([a-z-]+)'/gm)].map((m) => m[1]);
/** Every so many-th of them: neighbors in the list are alike, and take about as long. */
export function shareOf(ids, part) {
  const [n, of] = part.split('/').map(Number);
  if (!(n >= 1 && n <= of)) throw new Error('A share is given as 2/6.');
  return ids.filter((_, i) => i % of === n - 1);
}

const CUTS = { taper: 'tapered', straight: 'straight', flat: 'flat', follows: 'no floor' };
const mm = (v) => (v === null ? '-' : v.toFixed(1)), names = (list) => (list.length ? list.join(', ') : '-');
/** What of a result is counted. Ways of cutting, flat sides and seams only for the parts that are right; closed for all. */
export function countsOf({ wanted, right, parts, body, also = [] }) {
  const good = parts.filter((p) => p.want && p.got), made = [...parts.filter((p) => p.got), ...also, ...(body ? [body] : [])], seams = good.map((p) => p.seamMm).filter((v) => v !== null).sort((a, b) => a - b), asked = good.filter((p) => p.wantsFlat), laid = made.filter((p) => p.supportMm3 !== null);
  return {
    wanted, right, missing: parts.filter((p) => !p.got).map((p) => p.want), extra: parts.filter((p) => !p.want).map((p) => p.got),
    seam: seams.length ? seams[seams.length >> 1] : null, worst: seams.length ? seams.at(-1) : null,
    tapered: good.filter((p) => p.cut === 'taper').length, flatCut: good.filter((p) => p.cut === 'flat').map((p) => p.want), cut: good.filter((p) => p.cut).length,
    flat: asked.filter((p) => p.flat).length, asked: asked.length, closed: made.filter((p) => !p.openEdges).length, made: made.length, free: laid.filter((p) => p.supportMm3 < 10).length, laid: laid.length,
  };
}
const HEAD = ['Figure', 'Wanted', 'Right', 'Missing', 'Too many', 'Seam off, mm (middle, worst)', 'Tapered', 'Flat side', 'Closed', 'No support'];
const row = (name, c, short) => `| ${[name, c.wanted, c.right, short ? c.missing.length : names(c.missing), short ? c.extra.length : names(c.extra), `${mm(c.seam)}, ${mm(c.worst)}`, `${c.tapered} of ${c.cut}`, `${c.flat} of ${c.asked}`, `${c.closed} of ${c.made}`, c.laid ? `${c.free} of ${c.laid}` : '-'].join(' | ')} |`;
function together(list) {
  const all = list.map((r) => r.counts), sum = (k) => all.reduce((s, c) => s + c[k], 0), flat = (k) => all.flatMap((c) => c[k]), seams = list.flatMap((r) => r.parts.filter((p) => p.want && p.got && p.seamMm !== null).map((p) => p.seamMm)).sort((a, b) => a - b);
  return { ...Object.fromEntries(['wanted', 'right', 'tapered', 'cut', 'flat', 'asked', 'closed', 'made', 'free', 'laid'].map((k) => [k, sum(k)])), missing: flat('missing'), extra: flat('extra'), seam: seams.length ? seams[seams.length >> 1] : null, worst: seams.length ? seams.at(-1) : null };
}
/** `gone`: figures that have no result. */
export function tableOf(results, gone = []) {
  const list = results.map((r) => ({ ...r, counts: countsOf(r) })), out = ['## The automatic split on made-up figures', ''];
  const part = (title, rows) => { if (rows.length) out.push(`### ${title}`, '', `| ${HEAD.join(' | ')} |`, `|${HEAD.map(() => '---').join('|')}|`, ...rows.map((r) => row(r.id, r.counts)), row('**Together**', together(rows), true), ''); };
  part('For working on the split', list.filter((r) => !r.aside));
  part('Kept aside: never used to choose a rule or a number', list.filter((r) => r.aside));
  if (gone.length) out.push(`**Without a result:** ${gone.join(', ')}. The run of these broke.`, '');
  const notes = list.flatMap((r) => [...(r.faults?.length ? [`- ${r.id}: could not be cut as it came (${r.faults.join(', ')}), so "Do it all for me" came first`] : []), ...(r.planned?.length === 0 ? [`- ${r.id}: no plan was made${r.said?.length ? `: ${r.said.at(-1)}` : ''}`] : []), ...(r.counts.flatCut.length ? [`- ${r.id}: cut flat through the seam: ${r.counts.flatCut.join(', ')}`] : []), ...(r.open.length ? [`- ${r.id}: planned, but not cut: ${r.open.join('; ')}`] : []), ...(r.problem ? [`- ${r.id}: ${r.problem}`] : []), ...(r.lost > 0.02 ? [`- ${r.id}: ${Math.round(100 * r.lost)} % of the skin is on no part`] : [])]);
  if (notes.length) out.push('### Notes', '', ...notes, '');
  const how = new Map();
  for (const p of list.flatMap((r) => r.parts)) if (p.want && p.cut) how.set(p.cut, (how.get(p.cut) ?? 0) + 1);
  if (how.size) out.push(`Cuts of the parts that are right: ${[...how].map(([k, n]) => `${n} ${CUTS[k]}`).join(', ')}.`, '');
  return out.join('\n');
}

function read(folder) {
  const got = new Map((existsSync(folder) ? readdirSync(folder) : []).filter((f) => f.endsWith('.json') && !f.endsWith('.parts.json')).map((f) => JSON.parse(readFileSync(`${folder}/${f}`, 'utf8'))).map((r) => [r.id, r]));
  return { results: figureIds().flatMap((id) => got.get(id) ?? []), has: (id) => got.has(id) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, ...rest] = process.argv.slice(2), folder = (what === 'table' && rest[0]) || process.env.SPLIT_SET_OUT || 'split-set';
  if (what === 'run') {
    const share = rest.find((a) => a.includes('/')), named = rest.find((a) => !a.includes('/')), ids = named ? named.split(',') : share ? shareOf(figureIds(), share) : figureIds();
    const { status } = spawnSync(process.execPath, [`${root}node_modules/vitest/vitest.mjs`, 'run', '-c', 'vitest.split-set.config.ts'], { cwd: root, stdio: 'inherit', env: { ...process.env, SPLIT_SET_IDS: ids.join(','), SPLIT_SET_OUT: folder } });
    const { results, has } = read(folder);
    console.log(tableOf(results.filter((r) => ids.includes(r.id)), ids.filter((id) => !has(id))));
    process.exitCode = status ?? 1;
  } else if (what === 'table') {
    const { results, has } = read(folder);
    console.log(tableOf(results, figureIds().filter((id) => !has(id))));
  } else {
    console.error('Usage: node tools/split-set.mjs run [1/6] [figure,figure] | table [folder]');
    process.exitCode = 2;
  }
}

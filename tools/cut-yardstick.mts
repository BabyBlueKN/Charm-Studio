// npx tsx tools/cut-yardstick.mts [doll|braid|turtle] [--clean|--rough] [--json | --compare kept.json | --pictures]
import { keptScores, scoreDelta, type Row } from '../packages/mesh/test/yardstick/kept';
import { views } from '../packages/mesh/test/yardstick/views';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { connectors, measure } from '../packages/mesh/test/yardstick/measures';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, cutPull, loadEngine, MeshError } from '../packages/mesh/src/index';
import { dark, figure, figures } from '../packages/mesh/test/yardstick/figures';

const args = process.argv.slice(2);
// A synchronous WASM cut cannot be interrupted by a timer on its own thread.
if (!args.includes('--child')) {
  const run = spawnSync(process.execPath, ['--import', 'tsx', process.argv[1]!, ...args, '--child'],
    { stdio: 'inherit', timeout: 270_000 });
  if (run.error) console.error('Cut interrupted.');
  process.exit(run.status ?? 1);
}
const previous = args.indexOf('--compare');
const file = previous < 0 ? undefined : args.splice(previous, 2)[1];
if (previous >= 0 && (!file || file.startsWith('--'))) throw Error('Supply a JSON file after --compare.');
const options: readonly string[] = [...figures, '--child', '--clean', '--rough', '--json', '--pictures'];
for (const arg of args) if (!options.includes(arg)) throw Error('Unknown yardstick argument ' + arg);
const pictures = args.includes('--pictures');
if (pictures) console.log('<!doctype html><meta charset="utf-8"><title>Cut yardstick</title><style>body{font:16px system-ui}section{display:grid;grid-template-columns:repeat(3,288px)}figure{margin:4px;text-align:center}</style><h1>Cut yardstick</h1>Red shows transferred skin. Blue shows new faces.');
const kept = file ? readFileSync(file) : null;
const baseline: Row[] = kept ? JSON.parse(kept.toString(kept[0] === 255 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '')) : keptScores;
const selected = figures.filter(f => args.includes(f));
if (selected.length > 1 || (args.includes('--rough') && args.includes('--clean'))) {
  throw Error('Choose one figure and one finish per call.');
}
const kind = selected[0] ?? 'doll';
const rough = args.includes('--rough');
const engine = await loadEngine();
const sizes = { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm };
runCut();

function runCut() {
  const input = figure(kind, rough);
  const health = checkMesh(engine, input);
  const label = kind + (rough ? '-rough' : '-clean');
  if (!health.ready || health.shells !== 1 || health.issues.length) throw Error(label + ' ' + health.issues.map(i => i.kind));
  const pick = Uint8Array.from(input.truth, (_, t) => Number(dark(input.rgb, t)));
  const rows: Row[] = [];
  const start = process.cpuUsage();
  const seconds = () => {
    const { user, system } = process.cpuUsage(start);
    return (user + system) / 1e6;
  };
  try {
    const cut = cutPull(engine, input, pick, sizes);
    const cpu = seconds();
    if (cut.parts.length !== 2) {
      rows.push({ label, cpu, status: 'parts=' + cut.parts.length });
      return;
    }
    const pegs = connectors(cut.pegs, cut.parts.find(p => !p.chosen)!.mesh, cut.way);
    for (const { mesh, chosen } of cut.parts) {
      const other = cut.parts.find(p => p.chosen !== chosen)!.mesh;
      const way = chosen ? cut.way : cut.way.map(x => -x) as typeof cut.way;
      if (pictures) console.log(views(label + (chosen ? ' pick' : ' rest'), input, mesh, chosen));
      const checked = checkMesh(engine, mesh);
      rows.push({
        label, part: chosen ? 'pick' : 'rest', cpu, sound: checked.ready && !checked.issues.length,
        ...measure(input, mesh, other, chosen, way), ...pegs
      });
    }
  } catch (error) {
    if (!(error instanceof MeshError)) throw error;
    rows.push({ label, cpu: seconds(), status: error.code });
  } finally {
    if (rows.length) report(rows);
  }
}

function report(rows: Row[]) {
  if (!rows.every(row => Object.values(row).every(x => typeof x !== 'number' || Number.isFinite(x)))) throw Error('Non-finite score');
  if (pictures) console.log('<pre>' + JSON.stringify(rows, null, 2) + '</pre>');
  else if (args.includes('--json')) console.log(JSON.stringify(rows));
  else {
    const rounded = (row: Row) => Object.fromEntries(Object.entries(row).map(([k, x]) => [k, typeof x === 'number' ? (+x.toFixed(4) || 0) : x]));
    console.table(rows.map(rounded));
    if (baseline.length) {
      console.log(kept ? 'Change from supplied rows' : 'Change from cf9e03bd with corrected yardstick (current minus kept)');
      console.table(rows.map(row => {
        const old = baseline.find(b => b.label === row.label && b.part === row.part);
        return rounded(scoreDelta(row, old));
      }));
    }
  }
}

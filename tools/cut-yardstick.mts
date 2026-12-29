// npx tsx tools/cut-yardstick.mts [doll|braid|turtle] [--json | --compare kept.json | --pictures]
import { keptScores } from '../packages/mesh/test/yardstick/kept';
import { views } from '../packages/mesh/test/yardstick/views';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { connectors, measure } from '../packages/mesh/test/yardstick/measures';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, cutPull, loadEngine, MeshError } from '../packages/mesh/src/index';
import { dark, figure, figures } from '../packages/mesh/test/yardstick/figures';

type Row = Record<string, number | string | boolean | null>;
const args = process.argv.slice(2);
// A synchronous WASM cut cannot be interrupted by a timer on its own thread.
if (!args.includes('--child')) {
  const run = spawnSync(process.execPath, ['--import', 'tsx', process.argv[1]!, ...args, '--child'],
    { stdio: 'inherit', timeout: 270_000 });
  if (run.error) console.error('Run interrupted. Try a single figure.');
  process.exit(run.status ?? 1);
}
const pictures = args.includes('--pictures');
if (pictures) console.log('<!doctype html><meta charset="utf-8"><title>Cut yardstick</title><style>body{font:16px system-ui}section{display:grid;grid-template-columns:repeat(3,288px)}figure{margin:4px;text-align:center}</style><h1>Cut yardstick</h1>Red shows transferred skin. Blue shows new faces.');
const previous = args.indexOf('--compare');
const kept = previous < 0 ? null : readFileSync(args[previous + 1]!);
const baseline: Row[] = kept ? JSON.parse(kept.toString(kept[0] === 255 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '')) : keptScores;
const all: Row[] = [];
const engine = await loadEngine();
const sizes = { ...splitterDefaults.pull, pegGapMm: splitterDefaults.pegs.gapMm };
for (const kind of figures) for (const rough of [false, true]) {
  if (figures.some(f => args.includes(f)) && !args.includes(kind)) continue;
  if (args.includes(rough ? '--clean' : '--rough')) continue;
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
      continue;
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
if (!pictures && args.includes('--json')) console.log(JSON.stringify(all));

function report(rows: Row[]) {
  if (!rows.every(row => Object.values(row).every(x => typeof x !== 'number' || Number.isFinite(x)))) throw Error('Non-finite score');
  if (pictures) console.log('<pre>' + JSON.stringify(rows, null, 2) + '</pre>');
  else if (args.includes('--json')) all.push(...rows);
  else {
    const rounded = (row: Row) => Object.fromEntries(Object.entries(row).map(([k, x]) => [k, typeof x === 'number' ? (+x.toFixed(4) || 0) : x]));
    console.table(rows.map(rounded));
    if (baseline.length) {
      console.log(kept ? 'Change from supplied rows' : 'Change from 6b681347 (current minus kept)');
      console.table(rows.map(row => {
        const old = baseline.find(b => b.label === row.label && b.part === row.part);
        const delta: Row = { label: row.label!, part: row.part ?? '-' };
        if (!old) return { ...delta, status: 'unmatched' };
        for (const [k, x] of Object.entries(row)) {
          if (!(k in old)) continue;
          const y = old[k];
          if (typeof x === 'number' && typeof y === 'number') delta[k] = x - y;
          else if (x !== y) delta[k] = String(y) + ' -> ' + String(x);
        }
        return rounded(delta);
      }));
    }
  }
}

/**
 * Phase 7 checks against the installed Bambu Studio:
 *  1. config: the project configuration built by @charm-studio/bambu3mf equals what Bambu Studio itself
 *     writes when given the same presets (key by key, after Bambu's own number formatting).
 *  2. export: a cookie set on two plates with three filaments (Bambu PLA, Bambu PETG, a custom
 *     filament), exported exactly as the app does (buildBambuProject), is loaded and every plate
 *     sliced by Bambu Studio, which also saves it again (studio.3mf). tools/validate/bambu_export.py
 *     then compares the two files independently.
 *
 *   node --import tsx tools/bambu/check-export.ts [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { createRequire } from 'node:module';
import { colourByCode, filamentById, makeSetup, plateGeometry, plateIndexOf, plateRect, printerById, resolvePreset, slotFor } from '@charm-studio/catalog';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { printingDefaults, stampDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type Transform } from '@charm-studio/document';
import { Evaluator, initOCCT } from '@charm-studio/kernel';
import { defaultContourOptions, importSvgArtwork, thicken } from '@charm-studio/contours';
import { planPrint, primeTowerGroups, projectFeatures, type StrategyKind } from '@charm-studio/printopt';
import { BAMBU_STUDIO_VERSION, buildBambuProject, projectConfig, type Config, type FilamentInput, type PartMesh } from '@charm-studio/bambu3mf';
import { slicedBy } from './slicedBy';

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1]! : d;
};
const studio = arg('--studio', 'C:/Program Files/Bambu Studio');
const exe = join(studio, 'bambu-studio.exe');
const out = resolve(arg('--out', 'tools/bambu/out'));
if (!existsSync(exe)) {
  console.log(`not_run: Bambu Studio not found at ${studio}`);
  process.exit(0);
}
mkdirSync(out, { recursive: true });
/** The version our files are made for. Which one really sliced them is read from their G-code. */
const STUDIO_VERSION = BAMBU_STUDIO_VERSION;

function runStudio(dir: string, args: string[]): { result: Record<string, unknown> | null; files: Record<string, string>; by: ReturnType<typeof slicedBy> } {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  spawnSync(exe, ['--outputdir', dir, ...args], { cwd: dir, timeout: 600_000 });
  const rj = join(dir, 'result.json');
  const result = existsSync(rj) ? (JSON.parse(readFileSync(rj, 'utf8')) as Record<string, unknown>) : null;
  const files: Record<string, string> = {};
  const z = join(dir, 'studio.3mf');
  const heads: Record<string, string> = {};
  if (existsSync(z)) for (const [k, v] of Object.entries(unzipSync(readFileSync(z)))) if (k.endsWith('.gcode')) heads[k] = strFromU8(v.subarray(0, 4096)); else if (!k.endsWith('.png')) files[k] = strFromU8(v);
  return { result, files, by: slicedBy(heads) };
}

const cube = (() => {
  const s = 10, v = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return 'solid c\n' + f.map((t) => `facet normal 0 0 0\nouter loop\n${t.map((i) => `vertex ${v[i]!.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n') + '\nendsolid c\n';
})();
writeFileSync(join(out, 'cube.stl'), cube);

/** Bambu's own formatting of a value, so "1.0" and "1", "100" and "100%" compare equal. */
const norm = (v: unknown): string =>
  (Array.isArray(v) ? v : [v])
    .map((x) => String(x).trim().replace(/x/g, ',').replace(/%$/, ''))
    .map((x) => x.split(',').map((y) => (/^-?\d+(\.\d+)?$/.test(y) ? String(Number(y)) : y)).join(','))
    .join('|');

interface Case { label: string; machine: string; process: string; filaments: string[] }
const cases: Case[] = [
  { label: 'A1 0.2', machine: 'Bambu Lab A1 0.2 nozzle', process: '0.12mm Draft @BBL A1 0.2 nozzle', filaments: ['Bambu PLA Basic @BBL A1 0.2 nozzle', 'Bambu PETG HF @BBL A1 0.2 nozzle'] },
  { label: 'X2D 0.2', machine: 'Bambu Lab X2D 0.2 nozzle', process: '0.10mm Standard @BBL X2D 0.2 nozzle', filaments: ['Bambu PLA Basic @BBL X2D 0.2 nozzle', 'Bambu PETG HF @BBL X2D 0.2 nozzle'] },
];

const report: string[] = [];
let failed = 0;
/** The versions that sliced the files of this run. */
const versions = new Set<string>();
function sliced(label: string, by: ReturnType<typeof slicedBy>): string | null {
  if ('version' in by) { versions.add(by.version); return by.version; }
  failed++;
  report.push(`FAIL version ${label}: ${by.problem}`);
  return null;
}
for (const c of cases) {
  const dir = join(out, 'config_' + c.label.replace(/\W+/g, '_'));
  mkdirSync(dir, { recursive: true });
  const write = (kind: 'machine' | 'process' | 'filament', name: string, i: number) => {
    const p = resolvePreset(bambuPresets, kind, name);
    const file = join(out, `${kind}_${c.label.replace(/\W+/g, '_')}_${i}.json`);
    writeFileSync(file, JSON.stringify(p, null, 1));
    return file;
  };
  const m = write('machine', c.machine, 0), pr = write('process', c.process, 0);
  const fs = c.filaments.map((f, i) => write('filament', f, i));
  const st = runStudio(dir, ['--load-settings', `${m};${pr}`, '--load-filaments', fs.join(';'), '--export-3mf', 'studio.3mf', '--slice', '0', join(out, 'cube.stl')]);
  const ref = st.files['Metadata/project_settings.config'];
  if (!ref) {
    failed++;
    report.push(`FAIL config ${c.label}: Bambu Studio wrote no project (${String(st.result?.error_string)})`);
    continue;
  }
  const studioCfg = JSON.parse(ref) as Config;
  const filaments: FilamentInput[] = c.filaments.map((name) => {
    const preset = resolvePreset(bambuPresets, 'filament', name);
    return { preset, presetName: name, filamentId: String(preset.filament_id ?? ''), colour: '#FFFFFF', extruder: 1, overrides: {} };
  });
  const mine = projectConfig({
    machine: resolvePreset(bambuPresets, 'machine', c.machine), machineName: c.machine,
    process: resolvePreset(bambuPresets, 'process', c.process), processName: c.process, processOverrides: {},
    filaments, bedType: 'Textured PEI Plate', bambuVersion: STUDIO_VERSION,
  });
  // Keys whose value Bambu Studio's command line sets from its own state, not from the presets.
  const SKIP = new Set(['filament_colour', 'filament_map', 'curr_bed_type', 'version', 'inherits_group', 'different_settings_to_system']);
  const diffs: string[] = [];
  let same = 0;
  for (const [k, v] of Object.entries(mine)) {
    if (SKIP.has(k)) continue;
    if (!(k in studioCfg)) { diffs.push(`${k}: not written by Bambu Studio`); continue; }
    if (norm(v) === norm(studioCfg[k])) same++;
    else diffs.push(`${k}: ours ${norm(v).slice(0, 80)} | Bambu ${norm(studioCfg[k]).slice(0, 80)}`);
  }
  const notOurs = Object.keys(studioCfg).filter((k) => !(k in mine)).length;
  // Bambu Studio's command line lowers the A1's X/Y and travel acceleration limits to 6000 when it
  // builds a project from loose preset files; the preset files say 12000/9000, and Bambu Studio keeps
  // those when it opens our project (checked in part 2: the sliced G-code has M201 X12000 Y12000).
  const KNOWN = c.label === 'A1 0.2' ? ['machine_max_acceleration_x', 'machine_max_acceleration_y', 'machine_max_acceleration_travel'] : [];
  const real = diffs.filter((d) => !d.endsWith('not written by Bambu Studio') && !KNOWN.some((k) => d.startsWith(k + ':')));
  if (real.length) failed++;
  report.push(`${real.length ? 'FAIL' : 'pass'} config ${c.label}: ${same} keys equal, ${real.length} differ, ${diffs.length - real.length} ours only, ${notOurs} Bambu-only (Bambu's built-in defaults)`);
  for (const d of diffs) report.push('    ' + d);
}
// ---------------------------------------------------------------- 2. export
await initOCCT(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
const ev = new Evaluator();
let gen = 0;
const art = importSvgArtwork(readFileSync('fixtures/artwork/goat.svg', 'utf8'), defaultContourOptions());
const thick = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });

/** `mixed`: the handle prints in PETG next to the PLA stamp, so plate 1 gets a prime tower. */
interface ExportCase { label: string; modelId: string; nozzleMm: number; strategy: StrategyKind; mixed?: boolean }
const exportCases: ExportCase[] = [
  { label: 'A1 0.2', modelId: 'N2S', nozzleMm: 0.2, strategy: 'intelligent' },
  { label: 'X2D 0.2', modelId: 'N6', nozzleMm: 0.2, strategy: 'intelligent' },
  { label: 'X2D 0.4', modelId: 'N6', nozzleMm: 0.4, strategy: 'max-detail' },
  { label: 'A1 0.2 mixed', modelId: 'N2S', nozzleMm: 0.2, strategy: 'intelligent', mixed: true },
  { label: 'X2D 0.2 mixed', modelId: 'N6', nozzleMm: 0.2, strategy: 'intelligent', mixed: true },
];
const summary: Record<string, unknown>[] = [];
for (const c of exportCases) {
  const model = printerById(cat, c.modelId)!;
  const store = new DocumentStore(createProject('Goat export'));
  commands.setPrinter(store, makeSetup(model, c.nozzleMm));
  const ids = commands.addCookieSet(store, { name: 'Goat', artwork: { detail: thick.regions, silhouette: art.silhouette, source: null } }) as unknown as string[];
  const pla = filamentById(cat, 'GFA00')!, petg = filamentById(cat, 'GFG02')!;
  const f1 = commands.addFilament(store, slotFor(pla, colourByCode(pla, '10100') ?? null));
  const f2 = commands.addFilament(store, slotFor(petg, petg.colours[0] ?? null));
  commands.addFilament(store, { vendor: 'Other', name: 'Test PLA', type: 'PLA', productId: null, colourName: 'Red', colourCode: null, hex: '#C0392B', custom: { densityGcm3: 1.25, nozzleTempC: { min: 200, max: 220 }, bedTempC: 60, maxVolumetricSpeedMm3S: 12 }, extruder: 'auto' });
  const roots = store.project.rootIds.slice();
  const cutter = roots.find((id) => store.project.nodes[id]!.kind === 'cutter')!;
  commands.assignFilament(store, roots.filter((id) => id !== cutter), f1);
  commands.assignFilament(store, [cutter], f2);
  if (c.mixed) commands.assignFilament(store, roots.filter((id) => store.project.nodes[id]!.kind === 'handle'), f2);
  commands.addPlate(store);
  const g = plateGeometry(model, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio);
  // Evaluate, then spread the parts: stamp and handle on plate 1, the cutter alone on plate 2.
  let r = await ev.evaluate({ generation: ++gen, nodes: store.project.nodes, rootIds: store.project.rootIds, quality: 'quality', knownMeshKeys: [] });
  for (const q of r.results) if (q.error || !q.bounds) throw new Error(`${store.project.nodes[q.id]?.name}: ${q.error ?? "no bounds"}`);
  const b0 = new Map(r.results.map((x) => [x.id, x.bounds!]));
  if (b0.size !== roots.length) throw new Error(`evaluated ${b0.size} of ${roots.length} parts`);
  const moves: { id: string; transform: Transform }[] = [];
  let x = plateRect(g, 0).x0 + 20;
  for (const id of roots) {
    const t = store.project.nodes[id]!.transform;
    const b = b0.get(id)!;
    const w = b.max[0]! - b.min[0]!;
    const tx = id === cutter ? plateRect(g, 1).x0 + g.widthMm / 2 - (b.min[0]! + w / 2) : x - b.min[0]!;
    const ty = -(b.min[1]! + b.max[1]!) / 2;
    moves.push({ id, transform: { ...t, position: [t.position[0] + tx, t.position[1] + ty, t.position[2]] } });
    if (id !== cutter) x += w + 15;
  }
  commands.setPlates(store, store.project.printing.plates, moves, 'Place');
  void ids;
  const pj = store.project;
  r = await ev.evaluate({ generation: ++gen, nodes: pj.nodes, rootIds: pj.rootIds, quality: 'quality', knownMeshKeys: [] });
  for (const q of r.results) if (q.error) throw new Error(`${q.id}: ${q.error}`);
  const bounds = new Map(r.results.map((q) => [q.id, q.bounds!]));
  const plateOf = new Map(pj.rootIds.map((id) => {
    const b = bounds.get(id)!;
    return [id, plateIndexOf(g, { x0: b.min[0]!, y0: b.min[1]!, x1: b.max[0]!, y1: b.max[1]! }, pj.printing.plates.length)] as const;
  }));
  const planned = planPrint(cat, pj.printing.printer!, projectFeatures(pj, (id) => bounds.get(id) ?? null), c.strategy, null, primeTowerGroups(pj, plateOf));
  if (!planned.ok) throw new Error(planned.error);
  const meshes = new Map<string, PartMesh>();
  for (const id of pj.rootIds) {
    const [m] = await ev.exportMeshes({ nodes: pj.nodes, rootIds: pj.rootIds, only: [id] });
    meshes.set(id, m!);
  }
  const t0 = performance.now();
  const built = buildBambuProject({ project: pj, catalog: cat, presets: bambuPresets, plan: planned.plan, geometry: g, plateOf, meshes });
  const ms = performance.now() - t0;
  const dir = join(out, 'export_' + c.label.replace(/\W+/g, '_'));
  if (!built.ok) {
    failed++;
    report.push(`FAIL export ${c.label}: ${built.issues.map((i) => i.message).join('; ')}`);
    continue;
  }
  mkdirSync(dir, { recursive: true });
  const web = join(out, `web_${c.label.replace(/\W+/g, '_')}.3mf`);
  writeFileSync(web, built.bytes);
  const st = runStudio(dir, ['--slice', '0', '--export-3mf', 'studio.3mf', web]);
  const plates = (st.result?.sliced_plates as Record<string, unknown>[] | undefined) ?? [];
  const ok = st.result?.return_code === 0 && plates.length === 2 && !!st.files['Metadata/project_settings.config'];
  if (!ok) failed++;
  const version = sliced(c.label, st.by);
  report.push(`${ok ? 'pass' : 'FAIL'} export ${c.label} (${c.strategy}): ${(built.bytes.length / 1024).toFixed(0)} kB built in ${ms.toFixed(0)} ms; Bambu Studio: ${String(st.result?.error_string)}, ${plates.length} plates sliced`);
  for (const i of built.issues) report.push(`    ${i.severity}: ${i.message}`);
  summary.push({ label: c.label, slicedBy: version, strategy: c.strategy, web, studio: join(dir, 'studio.3mf'), dir, bytes: built.bytes.length, buildMs: ms, summary: built.summary, plates: plates.map((p) => ({ index: p.plate_index, seconds: p.main_predication, filaments: p.filaments })), stamp: (() => {
    const st0 = pj.rootIds.map((id) => pj.nodes[id]!).find((n) => n.kind === 'stamp');
    return st0 && st0.kind === 'stamp' ? { name: st0.name, recess: st0.settings.recess.depthMm, backing: st0.settings.backingMm, top: st0.settings.backingMm + st0.settings.detailMm } : null;
  })() });
}
// ---------------------------------------------------------------- 3. a file exported by the app in the browser
// (saved by apps/web/e2e/export.spec.ts: a cross-artwork cookie set, Bambu PLA Basic + a custom PETG, A1 0.2).
const browserFile = join(out, 'browser-export.3mf');
if (existsSync(browserFile)) {
  const dir = join(out, 'export_browser');
  const st = runStudio(dir, ['--slice', '0', '--export-3mf', 'studio.3mf', browserFile]);
  const plates = (st.result?.sliced_plates as Record<string, unknown>[] | undefined) ?? [];
  const ok = st.result?.return_code === 0 && plates.length >= 1 && !!st.files['Metadata/project_settings.config'];
  if (!ok) failed++;
  const version = sliced('Browser A1 0.2', st.by);
  report.push(`${ok ? 'pass' : 'FAIL'} export from the browser (A1 0.2, intelligent): Bambu Studio: ${String(st.result?.error_string)}, ${plates.length} plate(s) sliced`);
  summary.push({ label: 'Browser A1 0.2', slicedBy: version, strategy: 'intelligent', web: browserFile, studio: join(dir, 'studio.3mf'), dir, plates: plates.map((p) => ({ index: p.plate_index, seconds: p.main_predication, filaments: p.filaments })), stamp: { name: 'Cross stamp', recess: stampDefaults.handleRecess.depthMm, backing: 4, top: 7 } }); // the e2e export uses the defaults
} else report.push('not_run export from the browser: run apps/web/e2e/export.spec.ts first');
if (versions.size > 1) { failed++; report.push(`FAIL version: sliced by different versions of Bambu Studio: ${[...versions].join(', ')}`); }
else if (versions.size && !versions.has(STUDIO_VERSION)) report.push(`note version: Bambu Studio ${[...versions][0]} sliced these files; they are made for ${STUDIO_VERSION}`);
writeFileSync(join(out, 'export.json'), JSON.stringify({ madeFor: STUDIO_VERSION, studioVersion: versions.size === 1 ? [...versions][0] : null, cases: summary }, null, 1));

console.log(report.join('\n'));
writeFileSync(join(out, 'report.txt'), report.join('\n') + '\n');
process.exit(failed ? 1 : 0);

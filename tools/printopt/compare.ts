/**
 * Phase 6 gate: slice the teddy cookie set with every strategy on the priority printers using the
 * installed Bambu Studio's command line, and record its own time estimates and layer heights.
 *
 *   node --import tsx tools/printopt/compare.ts [--studio "C:/Program Files/Bambu Studio"] [--out dir]
 *
 * The project settings come from the installed Bambu Studio's system presets (resolved here,
 * independently of the catalog extractor); the plan's per-object and height-range settings come
 * from @webcad/printopt; the 3MF from @webcad/bambu3mf.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { commands, createProject, DocumentStore } from '@webcad/document';
import { Evaluator, initOCCT } from '@webcad/kernel';
import { defaultContourOptions, importSvgArtwork, thicken } from '@webcad/contours';
import { bambuCatalog as cat } from '@webcad/catalog/bambu';
import { makeSetup, printerById } from '@webcad/catalog';
import { planPrint, projectFeatures, type PrintPlan, type StrategyKind } from '@webcad/printopt';
import { weld, writeBambu3mf, type Config, type ObjectInput } from '@webcad/bambu3mf';

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1]! : d;
};
const studio = arg('--studio', 'C:/Program Files/Bambu Studio');
const outDir = resolve(arg('--out', 'tools/printopt/out'));
const exe = join(studio, 'bambu-studio.exe');
if (!existsSync(exe)) {
  console.log(`not_run: Bambu Studio not found at ${studio}`);
  process.exit(0);
}
mkdirSync(outDir, { recursive: true });

// ---------- Bambu Studio system presets (own resolver)
const bbl = join(studio, 'resources', 'profiles', 'BBL');
type Raw = Record<string, unknown>;
function presets(kind: string) {
  const raw = new Map<string, Raw>();
  for (const f of readdirSync(join(bbl, kind))) if (f.endsWith('.json')) {
    const d = JSON.parse(readFileSync(join(bbl, kind, f), 'utf8')) as Raw;
    raw.set(String(d.name ?? f.slice(0, -5)), d);
  }
  const resolveName = (n: string): Raw => {
    const own = raw.get(n);
    if (!own) throw new Error(`No ${kind} preset "${n}"`);
    const merged: Raw = {};
    const parents = [...((own.include as string[]) ?? []), ...(own.inherits ? [String(own.inherits)] : [])];
    for (const p of parents) Object.assign(merged, resolveName(p));
    Object.assign(merged, own);
    return merged;
  };
  return resolveName;
}
const machine = presets('machine');
const process_ = presets('process');
const filament = presets('filament');
const META = new Set(['name', 'inherits', 'include', 'from', 'instantiation', 'type', 'setting_id', 'filament_id', 'compatible_printers', 'compatible_printers_condition', 'compatible_prints', 'compatible_prints_condition', 'description', 'version']);
const strip = (d: Raw) => Object.fromEntries(Object.entries(d).filter(([k]) => !META.has(k))) as Config;

function projectSettings(machineName: string, processName: string, filamentName: string, extruders: number): Config {
  const m = machine(machineName), p = process_(processName), f = filament(filamentName);
  const cfg: Config = { ...strip(m), ...strip(p) };
  // Filament settings are per filament: one filament here, repeated for each extruder slot Bambu expects.
  for (const [k, v] of Object.entries(strip(f))) cfg[k] = v;
  cfg.printer_settings_id = machineName;
  cfg.print_settings_id = processName;
  cfg.filament_settings_id = [filamentName];
  cfg.filament_ids = [String(f.filament_id ?? '')];
  cfg.printer_model = String(m.printer_model);
  // Bambu Studio refuses a project without filament colours (found by bisecting the keys of a saved project).
  cfg.filament_colour = ['#FFFFFF'];
  void extruders;
  return cfg;
}

// ---------- the teddy cookie set, exact geometry, exported meshes
await initOCCT(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
const ev = new Evaluator();
const art = importSvgArtwork(readFileSync('fixtures/artwork/teddy-bear.svg', 'utf8'), defaultContourOptions());
const thick = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
const store = new DocumentStore(createProject('teddy'));
commands.addCookieSet(store, { name: 'Teddy', artwork: { detail: thick.regions, silhouette: art.silhouette, source: null } });
const pj = store.project;
const r = await ev.evaluate({ generation: 1, nodes: pj.nodes, rootIds: pj.rootIds, quality: 'quality', knownMeshKeys: [] });
const bounds = new Map(r.results.map((x) => [x.id, x.bounds ?? null]));
for (const x of r.results) if (x.error) throw new Error(`${x.id}: ${x.error}`);
const features = projectFeatures(pj, (id) => bounds.get(id) ?? null);
const meshes = new Map<string, { positions: number[]; indices: number[]; w: number; d: number }>();
for (const f of features) {
  const [m] = await ev.exportMeshes({ nodes: pj.nodes, rootIds: pj.rootIds, only: [f.id] });
  const b = bounds.get(f.id)!;
  const cx = (b.min[0]! + b.max[0]!) / 2, cy = (b.min[1]! + b.max[1]!) / 2, z0 = b.min[2]!;
  const pos = Array.from(m!.positions, (v, i) => (i % 3 === 0 ? v - cx : i % 3 === 1 ? v - cy : v - z0));
  const w = weld(pos, m!.indices);
  meshes.set(f.id, { positions: w.positions as number[], indices: w.indices as number[], w: b.max[0]! - b.min[0]!, d: b.max[1]! - b.min[1]! });
}

// ---------- slice every setup × strategy
const setups = [
  { label: 'A1 0.2', setup: makeSetup(printerById(cat, 'N2S')!, 0.2), filament: 'Bambu PLA Basic @BBL A1 0.2 nozzle' },
  { label: 'X2D 0.2', setup: makeSetup(printerById(cat, 'N6')!, 0.2), filament: 'Bambu PLA Basic @BBL X2D 0.2 nozzle' },
  { label: 'X2D 0.4', setup: makeSetup(printerById(cat, 'N6')!, 0.4), filament: 'Bambu PLA Basic @BBL X2D 0.4 nozzle' },
];
const kinds: StrategyKind[] = ['max-speed', 'balanced', 'intelligent', 'max-detail'];

interface Row {
  setup: string;
  strategy: StrategyKind;
  process: string;
  seconds: number | null;
  grams: number | null;
  layers: number | null;
  detailLayerMm: number | null;
  detailOuterWallMmS: number | null;
  backingOuterWallMmS: number | null;
  backingLayerMm: number | null;
  zAt: Record<string, boolean>;
  gcodeBytes: number | null;
  error: string | null;
}
const rows: Row[] = [];

function place(plan: PrintPlan, bedW: number, bedD: number): ObjectInput[] {
  // Left to right along the plate centre line, 10 mm apart.
  const total = features.reduce((s, f) => s + meshes.get(f.id)!.w, 0) + 10 * (features.length - 1);
  let x = (bedW - total) / 2;
  return features.map((f) => {
    const m = meshes.get(f.id)!;
    const po = plan.objects.find((o) => o.id === f.id)!;
    const obj: ObjectInput = {
      name: f.name,
      mesh: { positions: m.positions, indices: m.indices },
      position: [x + m.w / 2, bedD / 2, 0],
      filament: 1,
      settings: po.settings,
      ranges: po.ranges.map((g) => ({ minZ: g.minZ, maxZ: g.maxZ, settings: g.settings })),
    };
    x += m.w + 10;
    return obj;
  });
}

/** Fastest outer-wall feed (mm/s) in the layers whose top lies in (lo, hi]. */
function outerWallMax(gcode: string, lo: number, hi: number): number | null {
  let z = 0, feature = '', f = 0, best: number | null = null;
  for (const line of gcode.split('\n')) {
    if (line.startsWith('; Z_HEIGHT: ')) z = Number.parseFloat(line.slice(12));
    else if (line.startsWith('; FEATURE: ')) feature = line.slice(11).trim();
    else if (line.startsWith('G1') || line.startsWith('G2') || line.startsWith('G3')) {
      const m = /F([\d.]+)/.exec(line);
      if (m) f = Number.parseFloat(m[1]!);
      // Extrusion moves only (travel moves carry no E).
      if (feature === 'Outer wall' && / E[\d.]/.test(line) && z > lo + 1e-3 && z <= hi + 1e-3) best = Math.max(best ?? 0, f / 60);
    }
  }
  return best;
}

/** Layer tops of one object, from a slice of that object alone. */
function zHeights(gcode: string): number[] {
  return [...gcode.matchAll(/^; Z_HEIGHT: ([\d.]+)/gm)].map((m) => Number.parseFloat(m[1]!));
}

function slice(file: string, dir: string): { result: Raw | null; gcode: string | null; log: string } {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const p = spawnSync(exe, ['--slice', '0', '--outputdir', dir, '--export-3mf', 'sliced.3mf', file], { cwd: dir, encoding: 'utf8', timeout: 600_000 });
  const rj = join(dir, 'result.json');
  const result = existsSync(rj) ? (JSON.parse(readFileSync(rj, 'utf8')) as Raw) : null;
  const g = readdirSync(dir).find((f) => f.endsWith('.gcode'));
  return { result, gcode: g ? readFileSync(join(dir, g), 'utf8') : null, log: (p.stdout ?? '') + (p.stderr ?? '') + (p.error ? String(p.error) : '') };
}

for (const s of setups) {
  const model = printerById(cat, s.setup.modelId)!;
  const bedW = Math.max(...model.bed.area.map((q) => q[0])), bedD = Math.max(...model.bed.area.map((q) => q[1]));
  for (const kind of kinds) {
    const res = planPrint(cat, s.setup, features, kind);
    const row: Row = { setup: s.label, strategy: kind, process: '', seconds: null, grams: null, layers: null, detailLayerMm: null, detailOuterWallMmS: null, backingOuterWallMmS: null, backingLayerMm: null, zAt: {}, gcodeBytes: null, error: null };
    rows.push(row);
    if (!res.ok) {
      row.error = res.error;
      continue;
    }
    const plan = res.plan;
    row.process = plan.process.name;
    const cfg = projectSettings(plan.machinePreset.name, plan.process.name, s.filament, model.extruders.length);
    Object.assign(cfg, plan.globalSettings);
    const name = `${s.label.replace(/\W+/g, '_')}_${kind}`;
    const objects = place(plan, bedW, bedD);
    const file = join(outDir, `${name}.3mf`);
    writeFileSync(file, writeBambu3mf({ objects, plates: [{ name: 'Teddy', objects: objects.map((_, i) => i) }], projectSettings: cfg, bambuVersion: '02.09.02.62', title: 'Teddy' }));
    const out = slice(file, join(outDir, name));
    if (!out.result || out.result.return_code !== 0 || !out.gcode) {
      row.error = `slice failed: ${String(out.result?.error_string ?? out.log.slice(-400))}`;
      continue;
    }
    const plate = (out.result.sliced_plates as Raw[])[0]!;
    row.seconds = Number(plate.main_predication);
    row.grams = (plate.filaments as Raw[]).reduce((t, f) => t + Number(f.total_used_g), 0);
    row.gcodeBytes = out.gcode.length;
    // The stamp alone: its layer tops show where the slicer put layer boundaries.
    const stampIdx = features.findIndex((f) => f.role === 'stamp');
    const solo = join(outDir, `${name}_stamp.3mf`);
    writeFileSync(solo, writeBambu3mf({ objects: [objects[stampIdx]!], plates: [{ name: 'Stamp', objects: [0] }], projectSettings: cfg, bambuVersion: '02.09.02.62' }));
    const so = slice(solo, join(outDir, `${name}_stamp`));
    if (so.gcode) {
      const zs = zHeights(so.gcode);
      row.layers = zs.length;
      const near = (z: number) => zs.some((q) => Math.abs(q - z) < 0.0015);
      const st = pj.nodes[features[stampIdx]!.id]!;
      if (st.kind === 'stamp') {
        const b = st.settings.backingMm, d = st.settings.detailMm;
        row.zAt = { [`recess ${st.settings.recess.depthMm}`]: near(st.settings.recess.depthMm), [`backing top ${b}`]: near(b), [`top ${b + d}`]: near(b + d) };
        const step = (lo: number, hi: number) => {
          const inside = zs.filter((q) => q > lo + 1e-3 && q <= hi + 1e-3);
          if (inside.length < 2) return null;
          return Math.round(((inside[inside.length - 1]! - inside[0]!) / (inside.length - 1)) * 1e4) / 1e4;
        };
        row.detailLayerMm = step(b, b + d);
        row.backingLayerMm = step(st.settings.recess.depthMm, b - 0.2);
        row.detailOuterWallMmS = outerWallMax(so.gcode, b, b + d);
        row.backingOuterWallMmS = outerWallMax(so.gcode, st.settings.recess.depthMm, b - 0.2);
      }
    }
    console.log(`${s.label.padEnd(8)} ${kind.padEnd(12)} ${row.process.padEnd(44)} ${row.seconds != null ? (row.seconds / 60).toFixed(1) + ' min' : row.error}`);
  }
}
writeFileSync(join(outDir, 'compare.json'), JSON.stringify({ studio, profiles: cat.source.profilesVersion, rows }, null, 1));
for (const r of rows) console.log(JSON.stringify(r));

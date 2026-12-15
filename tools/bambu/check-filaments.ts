/**
 * Do a filament's settings arrive in Bambu Studio? For a sample of filaments from every settings
 * source, builds the project file the app would save (one 20 mm block), lets the installed Bambu
 * Studio open and slice it, and reads back (a) every filament setting from the project Bambu
 * Studio saved again and (b) the temperatures in the G-code. Nothing is printed.
 *
 *   node --import tsx tools/bambu/check-filaments.ts [--studio "C:/Program Files/Bambu Studio"] [--only text]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { catalogFor, checkFilament, makeSetup, mergeVendors, plateGeometry, plateRect, presetFor, slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { vendorData } from '@charm-studio/catalog/vendors';
import { vendorPresets } from '@charm-studio/catalog/vendor-presets';
import { rect } from '@charm-studio/contours';
import { printingDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type FilamentSlot } from '@charm-studio/document';
import { featuresOf, planPrint } from '@charm-studio/printopt';
import { buildBambuProject, type PartMesh } from '@charm-studio/bambu3mf';

const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1]! : d;
};
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe');
const out = resolve(arg('--out', 'tools/bambu/out'), 'filaments');
if (!existsSync(exe)) {
  console.log('not_run: Bambu Studio not found');
  process.exit(0);
}
const cat = mergeVendors(bambuCatalog, vendorData);
const only = arg('--only', '');

type Sample = [filament: string | Omit<FilamentSlot, 'id'>, printer: string, nozzleMm: number];
const customAsa: Omit<FilamentSlot, 'id'> = { vendor: 'Other', name: 'Custom ASA', type: 'ASA', productId: null, colourName: 'Grey', colourCode: null, hex: '#808080', custom: { densityGcm3: 1.07, nozzleTempC: { min: 240, max: 260 }, bedTempC: 90, maxVolumetricSpeedMm3S: 10 }, extruder: 'auto' };
const samples: Sample[] = [
  ['PolyLite PLA', 'Bambu Lab A1', 0.4],
  ['SUNLU PLA+ 2.0', 'Bambu Lab P1S', 0.4],
  ['Polymaker G-Flex PETG', 'Bambu Lab A1', 0.4],
  ['Polymaker G-Flex PETG', 'Bambu Lab A1', 0.2],
  ['Polymaker G-Flex PETG', 'Bambu Lab X2D', 0.4],
  ['Panchroma Matte PLA', 'Bambu Lab A1 mini', 0.4],
  ['VOXELPLA+', 'Bambu Lab P1S', 0.4],
  ['VOXELPETG+ HS', 'Bambu Lab X2D', 0.4],
  ['Elegoo PLA+', 'Bambu Lab A1', 0.4],
  ['Elegoo Rapid PETG', 'Bambu Lab X1 Carbon', 0.4],
  ['3D-Fuel Pro PCTG', 'Bambu Lab P1S', 0.6],
  ['Hatchbox PLA', 'Bambu Lab A1', 0.2],
  ['eSUN PLA-CF', 'Bambu Lab H2D', 0.4],
  ['Hatchbox TPU', 'Bambu Lab A1', 0.4],
  ['Hatchbox ABS', 'Bambu Lab P1S', 0.4],
  ['3D-Fuel Standard PLA+ Glow', 'Bambu Lab A1', 0.4],
  ['Prusament PETG', 'Bambu Lab P2S', 0.4],
  ['Creality PLA', 'Bambu Lab A1', 0.4],
  ['eSUN PETG', 'Bambu Lab H2S', 0.4],
  ['Bambu ABS', 'Bambu Lab X1 Carbon', 0.4],
  ['Bambu Support For PLA/PETG', 'Bambu Lab A1', 0.4],
  [customAsa, 'Bambu Lab P1S', 0.4],
];

/** A block with its footprint centred at (cx, cy). */
function block(cx: number, cy: number, w: number, h: number): PartMesh {
  const v = [0, h].flatMap((z) => [[cx - w / 2, cy - w / 2, z], [cx + w / 2, cy - w / 2, z], [cx + w / 2, cy + w / 2, z], [cx - w / 2, cy + w / 2, z]]);
  const f = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return { positions: new Float32Array(v.flat()), indices: new Uint32Array(f.flat()) };
}

const config = (z: Record<string, Uint8Array>) => JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, string | string[]>;
const norm = (v: string | string[] | undefined) => [v ?? []].flat().map((x) => (/^-?\d+(\.\d+)?%?$/.test(x) ? String(Number(x.replace('%', ''))) : x)).join('|');
// Bambu Studio's command line raises this purge amount to at least 45 in any project, Bambu's own presets included.
const STUDIO_SETS = new Set(['filament_prime_volume']);
const settingKeys = Object.keys(Object.assign({}, ...Object.values(bambuPresets.filament)) as Record<string, unknown>);

let failed = 0;
for (const [what, printerName, nozzle] of samples) {
  const product = typeof what === 'string' ? cat.filaments.find((f) => f.name === what) : undefined;
  if (typeof what === 'string' && !product) throw new Error(`No filament ${what}`);
  const label = `${typeof what === 'string' ? what : what.name}, ${printerName} ${nozzle} mm`;
  if (!label.includes(only)) continue;
  const model = cat.printers.find((p) => p.name === printerName)!;
  const printer = makeSetup(model, nozzle, 'hardened_steel');
  const store = new DocumentStore(createProject('Filament check'));
  commands.setPrinter(store, printer);
  commands.addCookieSet(store, { name: 'Block', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
  commands.addFilament(store, typeof what === 'string' ? slotFor(product!, product!.colours[0] ?? null) : what);
  const p = store.project;
  const id = p.rootIds[0]!;
  const errors = checkFilament(cat, printer, p.printing.filaments[0]!).issues.filter((i) => i.severity === 'error');
  if (errors.length) throw new Error(`${label}: ${errors[0]!.message}`);
  const g = plateGeometry(model, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio);
  const r = plateRect(g, 0);
  const plan = planPrint(cat, printer, [featuresOf(p, p.nodes[id]!, 5)], 'intelligent', null, []);
  if (!plan.ok) throw new Error(`${label}: ${plan.error}`);
  const built = buildBambuProject({
    project: p, catalog: catalogFor(cat, p.printing.filaments.map((f) => f.productId)), presets: bambuPresets, vendorPresets, plan: plan.plan, geometry: g,
    plateOf: new Map([[id, 0]]), meshes: new Map([[id, block((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 20, 5)]]),
  });
  if (!built.ok) throw new Error(`${label}: ${built.issues.map((i) => i.message).join('; ')}`);
  const dir = join(out, label.replace(/[^\w.]+/g, '_'));
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'charm.3mf');
  writeFileSync(file, built.bytes);
  spawnSync(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'studio.3mf', file], { cwd: dir, timeout: 300_000 });
  const problems: string[] = [];
  const again = join(dir, 'studio.3mf');
  const result = existsSync(join(dir, 'result.json')) ? (JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { return_code: number; error_string: string }) : null;
  if (result?.return_code !== 0) problems.push(`Bambu Studio: ${result?.error_string ?? 'no result'}`);
  let same = 0;
  let temps = '';
  if (existsSync(again)) {
    const ours = config(unzipSync(built.bytes));
    const z = unzipSync(readFileSync(again));
    const theirs = config(z);
    for (const k of ['filament_settings_id', ...settingKeys]) {
      if (ours[k] === undefined || STUDIO_SETS.has(k) || k === 'compatible_printers' || k.startsWith('inherits')) continue;
      if (theirs[k] === undefined) continue; // not a setting this Bambu Studio version saves
      if (norm(ours[k]) === norm(theirs[k])) same++;
      else problems.push(`${k}: saved ${norm(ours[k]).slice(0, 60)}, Bambu Studio has ${norm(theirs[k]).slice(0, 60)}`);
    }
    const gcode = Object.entries(z).find(([n]) => n.endsWith('.gcode'))?.[1];
    const text = gcode ? strFromU8(gcode) : existsSync(join(dir, 'plate_1.gcode')) ? readFileSync(join(dir, 'plate_1.gcode'), 'utf8') : '';
    const body = text.slice(text.indexOf('; EXECUTABLE_BLOCK_START'));
    const nozzles = new Set([...body.matchAll(/^\s*M10[49] (?:T\d+ )?S(\d+)/gm)].map((m) => m[1]!));
    const beds = new Set([...body.matchAll(/^\s*M1[49]0 S(\d+)/gm)].map((m) => m[1]!));
    const want = product ? presetFor(product, plan.plan.machinePreset.name)!.nozzleTempC : 250;
    temps = `nozzle ${want} °C`;
    if (!text) problems.push('no G-code');
    else if (!nozzles.has(String(want))) problems.push(`the G-code never sets the nozzle to ${want} °C (${[...nozzles].join(', ')})`);
    const bed = [ours.textured_plate_temp].flat()[0]!;
    temps += `, bed ${bed} °C in the G-code`;
    if (text && !beds.has(bed)) problems.push(`the G-code never sets the bed to ${bed} °C (${[...beds].join(', ')})`);
  } else problems.push('Bambu Studio saved no project');
  if (problems.length) failed++;
  const use = built.summary.filaments[0]!;
  console.log(`${problems.length ? 'FAIL' : 'pass'} ${label} [${product ? (presetFor(product, plan.plan.machinePreset.name)!.settings?.kind ?? 'bambu') : 'custom'}] "${use.preset}": ${same} settings read back, ${temps}`);
  for (const x of problems) console.log(`    ${x}`);
}
process.exit(failed ? 1 : 0);

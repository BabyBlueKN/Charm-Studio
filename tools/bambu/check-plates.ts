/**
 * Does Bambu Studio slice our projects for the build plate that was chosen? It reads a plate name it does not know as a Cool Plate and
 * says nothing, so a wrong word prints with the wrong bed temperature. One block on every plate of three printers is saved the way the
 * app does it and sliced with the installed Bambu Studio; its G-code has to name the plate and set the bed to the temperature the
 * filament has for that plate. Nothing is sent to a printer.
 *
 *   node --import tsx tools/bambu/check-plates.ts [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { buildBambuProject, type PartMesh } from '@charm-studio/bambu3mf';
import { makeSetup, plateGeometry, plateRect, plateTypesFor, PLATE_TYPES, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { rect } from '@charm-studio/contours';
import { printingDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { featuresOf, planPrint } from '@charm-studio/printopt';

const at = process.argv.indexOf('--studio'), exe = join(at > 0 ? process.argv[at + 1]! : 'C:/Program Files/Bambu Studio', 'bambu-studio.exe'), out = resolve('tools/bambu/out/plates');
if (!existsSync(exe)) {
  console.log('not_run: Bambu Studio not found');
  process.exit(0);
}
rmSync(out, { recursive: true, force: true });
/** The field with a filament's bed temperature, by plate. */
const FIELD: Record<string, string> = { coolPlate: 'cool_plate_temp', engineeringPlate: 'eng_plate_temp', smoothPei: 'hot_plate_temp', texturedPei: 'textured_plate_temp' };
const jobs = ['Bambu Lab A1', 'Bambu Lab A1 mini', 'Bambu Lab X2D'].flatMap((name) => { const model = cat.printers.find((p) => p.name === name)!; return plateTypesFor(model).map((plate) => ({ model, plate })); });
let failed = 0;
async function check({ model, plate }: (typeof jobs)[number]): Promise<void> {
  const printer = { ...makeSetup(model, 0.4), bedType: plate }, store = new DocumentStore(createProject('Plate check')), product = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
  commands.setPrinter(store, printer);
  commands.addCookieSet(store, { name: 'Block', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
  commands.addFilament(store, slotFor(product, product.colours[0] ?? null));
  const p = store.project, id = p.rootIds[0]!, g = plateGeometry(model, { width: 180, depth: 180, height: 180 }, printingDefaults.plateGapRatio), r = plateRect(g, 0), x = (r.x0 + r.x1) / 2, y = (r.y0 + r.y1) / 2;
  const plan = planPrint(cat, printer, [featuresOf(p, p.nodes[id]!, 5)], 'intelligent', null, []);
  if (!plan.ok) throw new Error(plan.error);
  const corners = [0, 5].flatMap((z) => [[x - 10, y - 10, z], [x + 10, y - 10, z], [x + 10, y + 10, z], [x - 10, y + 10, z]]), faces = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const mesh: PartMesh = { positions: new Float32Array(corners.flat()), indices: new Uint32Array(faces.flat()) };
  const built = buildBambuProject({ project: p, catalog: cat, presets, plan: plan.plan, geometry: g, plateOf: new Map([[id, 0]]), meshes: new Map([[id, mesh]]) }), label = `${model.name}, ${plate}`;
  if (!built.ok) throw new Error(`${label}: ${built.issues.map((i) => i.message).join('; ')}`);
  const dir = join(out, label.replace(/[^\w]+/g, '_'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'charm.3mf'), built.bytes);
  await new Promise<void>((done) => { spawn(exe, ['--outputdir', dir, '--slice', '0', join(dir, 'charm.3mf')], { cwd: dir, stdio: 'ignore', timeout: 120_000 }).on('close', () => done()); });
  const ours = JSON.parse(strFromU8(unzipSync(built.bytes)['Metadata/project_settings.config']!)) as Record<string, string | string[]>, want = [ours[FIELD[PLATE_TYPES.find((t) => t.name === plate)!.temp]!]!].flat()[0]!;
  const file = join(dir, 'plate_1.gcode'), code = existsSync(file) ? readFileSync(file, 'utf8') : '', named = /^; curr_bed_type = (.*)$/m.exec(code)?.[1]?.trim() ?? 'nothing', body = code.slice(code.indexOf('; EXECUTABLE_BLOCK_START')), beds = [...new Set([...body.matchAll(/^\s*M1[49]0 S(\d+)/gm)].map((m) => m[1]!))];
  const ok = !!code && named === ours.curr_bed_type && beds.includes(want);
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'} ${label}: saved as "${String(ours.curr_bed_type)}", sliced for "${named}", bed ${beds.join(', ') || 'never set'} °C, the filament asks for ${want} °C`);
}
await Promise.all([0, 1, 2].map(async (k) => { for (let i = k; i < jobs.length; i += 3) await check(jobs[i]!); }));
console.log(`${jobs.length - failed} of ${jobs.length} plates right`);
process.exit(failed ? 1 : 0);

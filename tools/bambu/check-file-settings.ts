/**
 * Print settings of an opened file (W-26d), checked with the installed Bambu Studio:
 *  1. a small project with changed settings, made in code, is loaded and saved by Bambu Studio, so what is read is a
 *     file it wrote itself;
 *  2. that file is opened, its settings are used, and it is saved the way the app does, once without and once with its
 *     start-up code turned on;
 *  3. Bambu Studio slices both. The settings must be in the sliced G-code and in the project it saves again;
 *  4. each value in PRINT_SETTINGS is given to Bambu Studio for a whole object, which must keep it.
 * Nothing is sent to a printer.
 *
 *   node --import tsx tools/bambu/check-file-settings.ts [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { resolvePreset } from '@charm-studio/catalog';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { BAMBU_STUDIO_VERSION, projectConfig } from '@charm-studio/bambu3mf';
import { PRINT_SETTINGS } from '@charm-studio/printopt';
import { openFile, planFile, openWithSettings } from '../../apps/web/src/printing/fileSettingsHarness';
import { slicerSample } from '../../apps/web/src/printing/slicerSample';

const i = process.argv.indexOf('--studio');
const exe = join(i > 0 ? process.argv[i + 1]! : 'C:/Program Files/Bambu Studio', 'bambu-studio.exe');
const out = resolve('tools/bambu/out/file-settings');
if (!existsSync(exe)) {
  console.log(`not_run: Bambu Studio not found at ${exe}`);
  process.exit(0);
}
mkdirSync(out, { recursive: true });

function studio(name: string, bytes: Uint8Array, slice = true): Record<string, string> {
  const dir = join(out, name), input = join(out, `${name}.3mf`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(input, bytes);
  const r = spawnSync(exe, ['--outputdir', dir, ...(slice ? ['--slice', '0'] : []), '--export-3mf', 'studio.3mf', input], { cwd: dir, timeout: 600_000 });
  const saved = join(dir, 'studio.3mf');
  if (!existsSync(saved)) throw new Error(`${name}: Bambu Studio saved nothing (exit ${r.status}). ${existsSync(join(dir, 'result.json')) ? readFileSync(join(dir, 'result.json'), 'utf8').slice(0, 400) : ''}`);
  return Object.fromEntries(Object.entries(unzipSync(readFileSync(saved))).filter(([k]) => !k.endsWith('.png')).map(([k, v]) => [k, strFromU8(v)]));
}
let failed = 0;
const check = (what: string, ok: boolean, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${what}${ok || !detail ? '' : `: ${detail}`}`);
};

// 1. A project with changed settings, saved by Bambu Studio.
const M = 'Bambu Lab A1 0.4 nozzle', P = '0.20mm Standard @BBL A1', F = 'Bambu PLA Basic @BBL A1';
const machine = resolvePreset(bambuPresets, 'machine', M);
const filament = (colour: string, overrides = {}) => { const preset = resolvePreset(bambuPresets, 'filament', F); return { preset, presetName: F, filamentId: 'GFA00', colour, extruder: 1, overrides }; };
const CHANGED = {
  wall_loops: '4', sparse_infill_density: '25%', sparse_infill_pattern: 'gyroid', brim_type: 'outer_only', brim_width: '4', enable_support: '1', support_type: 'tree(auto)',
  seam_position: 'back', top_shell_layers: '6', ironing_type: 'top', outer_wall_speed: ['111'], prime_tower_brim_width: '7', xy_hole_compensation: '0.05',
};
const settings = projectConfig({ machine, machineName: M, process: resolvePreset(bambuPresets, 'process', P), processName: P, processOverrides: CHANGED, filaments: [filament('#FFFFFF', { nozzle_temperature: ['225'] }), filament('#C12E1F')], bedType: 'Textured PEI Plate', bambuVersion: BAMBU_STUDIO_VERSION });
settings.machine_start_gcode = `; MARK-OF-THE-FILE\n${String(machine.machine_start_gcode)}`;
settings.wipe_tower_x = ['165', '165'];
settings.wipe_tower_y = ['200', '200'];
const first = studio('made', slicerSample({ settings }), false);
const theirs = new Uint8Array(readFileSync(join(out, 'made', 'studio.3mf')));
check('Bambu Studio saved the project itself', first['3D/3dmodel.model']!.includes('BambuStudio-'));

// 2. Opened, used and saved here.
const { found } = openFile(theirs);
console.log(JSON.stringify(found.view, (k, v: unknown) => (k === 'text' && typeof v === 'string' && v.length > 200 ? `${v.slice(0, 60)}… (${v.length})` : v), 1));
check('the start-up code is noticed', found.view.code.some((c) => c.id === 'machine_start_gcode' && c.text.startsWith('; MARK-OF-THE-FILE')) && found.view.code.length === 1, found.view.code.map((c) => c.id).join());
check('what cannot be used is listed', found.view.left.some((l) => l.label === 'Prime tower brim width'));

const save = (code: string[]) => { const { project, made } = openWithSettings(theirs, code), p = planFile(project, made); return p.save(); };
const without = studio('used', save([]).bytes), withCode = studio('used-with-code', save(['machine_start_gcode']).bytes);

// 3. What arrived.
const code = without['Metadata/plate_1.gcode'] ?? '', cfg = JSON.parse(without['Metadata/project_settings.config']!) as Record<string, string | string[]>, model = without['Metadata/model_settings.config']!;
check('both plates were sliced', !!code && !!without['Metadata/plate_2.gcode']);
const inCode = (key: string) => new RegExp(`^; ${key} = (.*)$`, 'm').exec(code)?.[1]?.trim();
for (const [k, v] of Object.entries(CHANGED)) {
  if (k === 'prime_tower_brim_width') continue;
  const want = Array.isArray(v) ? v[0]! : v;
  check(`${k} = ${want} in the G-code`, (inCode(k) ?? '').split(',')[0] === want, inCode(k));
  check(`${k} = ${want} in the project`, [cfg[k]].flat()[0] === want, String(cfg[k]));
}
check('a setting that is not used stays at the standard', inCode('prime_tower_brim_width') !== '7');
check('225 °C for filament 1 and 220 °C for filament 2', inCode('nozzle_temperature') === '225,220', inCode('nozzle_temperature'));
check('the nozzle is heated to 225 °C', /^M10[49] S225/m.test(code));
const base = /<object id[\s\S]*?value="Base"[\s\S]*?<\/object>/.exec(model)?.[0] ?? '', lid = /<object id[^>]*>\s*<metadata key="name" value="Lid"[\s\S]*?<\/object>/.exec(model)?.[0] ?? '';
check('two objects, the first with two parts', (model.match(/<object id/g) ?? []).length === 2 && (base.match(/<part /g) ?? []).length === 2);
check('5 walls for one object', /key="wall_loops" value="5"/.test(base.split('<part')[0]!));
check('50% filling for one part', /value="Top"[\s\S]*key="sparse_infill_density" value="50%"/.test(base.split('<part')[2] ?? ''));
check('no brim and no support for the other object', /key="brim_type" value="no_brim"/.test(lid) && /key="enable_support" value="0"/.test(lid));
const heights = [...code.matchAll(/^; Z_HEIGHT: ([\d.]+)\r?\n; LAYER_HEIGHT: ([\d.]+)/gm)].map((m) => [Number(m[1]), Number(m[2])] as const);
const inside = heights.filter(([z]) => z > 2.2 && z < 4.9), outside = heights.filter(([z]) => z < 1.9 || z > 5.3);
check('0.08 mm layers from 2 to 5 mm, 0.2 mm elsewhere', inside.length > 25 && inside.every(([, h]) => Math.abs(h - 0.08) < 0.021) && outside.filter(([, h]) => Math.abs(h - 0.2) < 0.001).length > 30, JSON.stringify(heights.slice(0, 40)));
check('the part on top is still on top: printed up to 15 mm', Math.abs(Math.max(...heights.map(([z]) => z)) - 15) < 0.11, String(Math.max(...heights.map(([z]) => z))));
check('brim and support are drawn as the file asks', /FEATURE: Brim/.test(code) && !/FEATURE: Brim/.test(without['Metadata/plate_2.gcode']!));
check('ironing is drawn', /FEATURE: Ironing/.test(code));
check('plate 2 is printed by object, plate 1 by layer', /plater_id" value="2"[\s\S]*print_sequence" value="by object"/.test(model) && /plater_id" value="1"[\s\S]*print_sequence" value="by layer"/.test(model));
check('the code of the file is left out', !JSON.stringify(cfg).includes('MARK-OF-THE-FILE') && !code.includes('MARK-OF-THE-FILE'));
check('the code of the file is there once it is turned on', (withCode['Metadata/plate_1.gcode'] ?? '').includes('MARK-OF-THE-FILE'));
check('Bambu Studio lists what was changed', /wall_loops/.test(cfg.different_settings_to_system![0]!), String(cfg.different_settings_to_system));

// 4. Every setting and every word this app writes is one Bambu Studio keeps.
const files = unzipSync(theirs), before = strFromU8(files['Metadata/model_settings.config']!);
const keys = Object.keys(PRINT_SETTINGS).filter((k) => k !== 'extruder');
const words = Math.max(...keys.map((k) => Object.keys(PRINT_SETTINGS[k]!.choices ?? {}).length));
const refused = new Set<string>();
for (let n = 0; n < words; n++) {
  const give = Object.fromEntries(keys.map((k) => {
    const s = PRINT_SETTINGS[k]!, w = Object.keys(s.choices ?? {});
    return [k, s.kind === 'choice' ? w[n % w.length]! : s.kind === 'yesno' ? String(n % 2) : s.kind === 'filament' ? '2' : s.percent === 'only' ? '33%' : s.kind === 'whole' ? '3' : k === 'layer_height' ? '0.16' : s.max! < 1.01 ? '0.3' : s.max! <= 2 ? '0.5' : '7'];
  }));
  // Taken out of the object first: it has some of them already.
  const text = before.replace(/(<metadata key="name" value="Lid"\/>)([\s\S]*?)(?=<part)/, (_, name: string, rest: string) => name + (/<metadata key="extruder"[^>]*>/.exec(rest)?.[0] ?? '') + Object.entries(give).map(([k, v]) => `<metadata key="${k}" value="${v}"/>`).join(''));
  const kept = studio('words', zipSync({ ...files, 'Metadata/model_settings.config': strToU8(text) }), false)['Metadata/model_settings.config']!;
  const own = /<metadata key="name" value="Lid"\/>([\s\S]*?)<part/.exec(kept)?.[1] ?? '';
  for (const [k, v] of Object.entries(give)) if (!own.includes(`key="${k}" value="${v}"`)) refused.add(`${k}=${v} → ${new RegExp(`key="${k}" value="([^"]*)"`).exec(own)?.[1] ?? 'nothing'}`);
}
check(`Bambu Studio keeps all ${keys.length} settings and every word of the lists`, !refused.size, [...refused].join('; '));

console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);

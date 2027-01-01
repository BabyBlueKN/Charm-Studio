/** Print settings of an opened Bambu Studio or OrcaSlicer file: what is shown, used, listed as not used, and saved (W-26d). */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { makeSetup, printerById, resolvePreset } from '@charm-studio/catalog';
import { rect } from '@charm-studio/contours';
import { commands, DocumentStore, parseProject, serializeProject } from '@charm-studio/document';
import { allowedValue, FILAMENT_SETTINGS, fileInUse, PRINT_SETTINGS } from '@charm-studio/printopt';
import { isHelper } from '../state/read3mf';
import { cat, openFile, planFile, openWithSettings } from './fileSettingsHarness';
import type { FoundSettings } from './fromFile';
import { slicerSample, type SampleOptions } from './slicerSample';

const open = (o: SampleOptions = {}) => openFile(slicerSample(o));
const chosen = (o: SampleOptions = {}, code: string[] = []) => openWithSettings(slicerSample(o), code);
const row = (f: FoundSettings, label: string) => f.view.rows.find((r) => r.label === label)?.text;
const left = (f: FoundSettings) => f.view.left.map((l) => `${l.label}: ${l.text}`).join('\n');
const block = (model: string, name: string) => new RegExp(`<(object|part) id="[^>]*>(?:(?!</?(?:object|part)\\b)[\\s\\S])*?key="name" value="${name}"[\\s\\S]*?(?=<part |</part>|</object>)`).exec(model)?.[0] ?? '';

describe('what a Bambu Studio file says', () => {
  const { found } = open();
  it('names printer, nozzle, plates, filaments and the main settings in plain words', () => {
    expect(found.view.app).toBe('Bambu Studio 02.09.02.65');
    expect(row(found, 'Printer')).toBe('Bambu Lab A1, 0.4 mm nozzle, Textured PEI Plate');
    expect(row(found, 'Layers')).toBe('0.2 mm thick, the first one 0.2 mm (0.20mm Standard)');
    expect(row(found, 'Walls')).toBe('4 walls, 5 solid layers on top, 3 at the bottom');
    expect(row(found, 'Filling')).toBe('25 %, gyroid (wavy)');
    expect(row(found, 'Supports')).toBe('Tree, placed automatically');
    expect(row(found, 'Brim')).toBe('A ring around the outside, 4 mm wide');
    expect(row(found, 'Plates')).toBe('2: First, Second & last');
    expect(row(found, 'Order')).toBe('One part after another on Second & last');
    expect(found.view.filaments.map((f) => [f.hex, f.text])).toEqual([['#FFFFFF', 'Bambu PLA Basic, Jade White'], ['#C12E1F', 'Bambu PLA Basic, Red']]);
    expect(found.view.filaments[0]!.note).toBe('With nozzle temperature 225 °C.');
  });
  it('says what holds for one object, one part or some heights only', () => {
    expect(found.view.parts).toEqual([
      { label: 'Base', text: '5 walls' },
      { label: 'Base, 2 to 5 mm high', text: '0.08 mm layers, 6 walls' },
      { label: 'Top, a part of Base', text: '50 % filling' },
      { label: 'Lid', text: 'brim: none, no supports' },
    ]);
  });
  it('lists what its maker changed and this app cannot use', () => {
    expect(found.view.left).toEqual([]);
    expect(open({ settings: { slowdown_end_height: ['300'], different_settings_to_system: ['slowdown_end_height', '', '', ''] } }).found.view.left).toEqual([{ label: 'Slowdown end height', text: '300' }]);
  });
  it('shows code as text and leaves it out', () => {
    expect(found.view.code.map((c) => [c.id, c.title, c.canUse])).toEqual([['machine_start_gcode', 'Start-up code (before the print)', true]]);
    expect(found.view.code[0]!.text).toContain('M104 S999 ; not ours <b>bold</b>');
    expect(chosen().project.printing.fromFile!.code).toBeUndefined();
  });
});

describe('every setting ends up used or listed', () => {
  it('accounts for each setting that differs from the standard profile, known or not', () => {
    const base = resolvePreset(bambuPresets, 'process', '0.20mm Standard @BBL A1');
    const odd: Record<string, unknown> = {}, keys = Object.keys(base).filter((k) => !/^(name|from|inherits|type|instantiation|setting_id|description|compatible_|print_settings_id|version|include|print_extruder_|filename_format|smooth_coefficient$)/.test(k));
    for (const k of keys) odd[k] = Array.isArray(base[k]) ? base[k].map(() => 'odd value') : 'odd value';
    const { found } = open({ settings: { ...odd, different_settings_to_system: [keys.join(';'), '', '', ''] } });
    const shown = found.view.left.filter((l) => l.text.startsWith('odd value')).length;
    expect(shown).toBe(keys.filter((k) => !k.endsWith('_gcode') && k !== 'post_process').length);
    expect(keys.length).toBeGreaterThan(100);
    expect(Object.keys(found.settings).filter((k) => k in base)).toEqual([]);
  });
  it('names a value it has never heard of, marked as changed or not', () => {
    const { found } = open({ settings: { brand_new_setting: '1', other_new_setting: '2', different_settings_to_system: ['other_new_setting', '', '', ''] } });
    expect(found.view.unknown).toContain('Brand new setting');
    expect(left(found)).toContain('Other new setting: 2');
  });
  it('never passes on a value it does not know, though the setting is known', () => {
    const { found } = open({ settings: { sparse_infill_pattern: 'tpmsd', wall_loops: '4; M104 S300', brim_width: '1e9' } });
    expect(found.settings).not.toHaveProperty('sparse_infill_pattern');
    expect(found.settings).not.toHaveProperty('wall_loops');
    expect(found.settings).not.toHaveProperty('brim_width');
    for (const label of ['Filling pattern: tpmsd', 'Walls: 4; M104 S300', 'Width of the brim: 1e9']) expect(left(found)).toContain(label);
  });
  it('lists helper shapes, painting and pauses as used, and what is damaged or in other files as not used', () => {
    const { found, shapes } = open({
      topKind: 'modifier_part', triangle: ' paint_supports="4" paint_seam="4"',
      files: {
        'Metadata/custom_gcode_per_layer.xml': '<custom_gcodes_per_layer><plate><plate_info id="1"/><layer top_z="3.2" type="1" gcode="M400 U1"/><layer top_z="4.2" type="4" gcode="M117 hi"/></plate></custom_gcodes_per_layer>',
        'Metadata/layer_heights_profile.txt': 'object_id=1|0;0.2', 'Metadata/brim_ear_points.txt': 'x', 'Metadata/plate_1.gcode': 'G1',
      },
    });
    const text = left(found), used = [...found.view.parts, ...found.view.more].map((l) => `${l.label}: ${l.text}`).join('\n');
    for (const part of ['Helper shape “Top” in Base: It changes the settings inside it, 50 % filling, filament 2', 'Painted by hand: where supports go, where layers start', 'First: a pause at 3.2 mm']) expect(used).toContain(part);
    for (const part of ['Layer heights that follow the shape', 'Brim ears placed by hand', 'already sliced']) expect(text).toContain(part);
    expect(found.view.code.find((c) => c.text === 'M117 hi')).toMatchObject({ id: 'height/1', canUse: true, title: 'Code at 4.2 mm on First' });
    expect(shapes.filter(isHelper)).toHaveLength(1);
  });
  it('says when it is saved that a part was moved partly under the plate, and leaves it where it was put', async () => {
    const of = async (down: number) => {
      const { project } = chosen(), lid = project.rootIds[2]!, n = project.nodes[lid]!, [x, y, z] = n.transform.position;
      project.nodes[lid] = { ...n, transform: { ...n.transform, position: [x, y, z - down] } };
      const { issues, bytes } = (await planFile(project)).save();
      return { said: issues.filter((i) => /would lie|would start|reaches over/.test(i.message)), z: [...strFromU8(unzipSync(bytes)['3D/3dmodel.model']!).matchAll(/<item [^>]*transform="([^"]+)"/g)].map((m) => Number(m[1]!.split(' ')[11])) };
    };
    const whole = await of(0), sunk = await of(1);
    expect(whole.said).toEqual([]);
    expect(sunk.said).toMatchObject([{ severity: 'warning', message: expect.stringContaining('would lie partly under plate 2') as string }]);
    expect(sunk.z[1]! - whole.z[1]!).toBeCloseTo(-1, 6);
  });
  it('names an object that stands below the plate and one beside the plates', () => {
    const model = strFromU8(unzipSync(slicerSample())['3D/3dmodel.model']!);
    const { found, project } = chosen({ files: { '3D/3dmodel.model': model.replace('100 120 5"', '100 120 3"'), 'Metadata/model_settings.config': '<config><plate><model_instance><metadata key="object_id" value="3"/><metadata key="instance_id" value="0"/></model_instance></plate></config>' } });
    expect(left(found)).toContain('stands 2 mm below the plate');
    expect(left(found)).toContain('Parts beside the plates: 1 object');
    const lid = project.nodes[project.rootIds[2]!]!;
    expect(lid.transform.position[1]).toBeGreaterThan(128);
  });
});

describe('other files', () => {
  it('reads an OrcaSlicer file: its names for the same things, single values in place of lists', () => {
    const { found } = open({ app: 'OrcaSlicer-2.3.1', settings: { sparse_infill_pattern: 'rectilinear', support_style: 'organic', outer_wall_speed: '120', seam_position: 'aligned_back', wall_loops: 3, extra_perimeters_on_overhangs: '1', different_settings_to_system: ['extra_perimeters_on_overhangs;seam_position', '', '', ''] } });
    expect(found.view.app).toBe('OrcaSlicer 2.3.1');
    expect(found.settings).toMatchObject({ sparse_infill_pattern: 'zig-zag', support_style: 'tree_organic', outer_wall_speed: ['120'], wall_loops: '3' });
    expect(left(found)).toContain('Where each layer starts: aligned_back');
    expect(left(found)).toContain('Extra perimeters on overhangs: 1');
  });
  it('says so when the printer is unknown, and uses only what fits every printer', async () => {
    const { project, found } = chosen({ settings: { printer_model: 'Voron 2.4 350', printer_settings_id: 'Voron 2.4 350 0.4 nozzle', printable_area: ['0x0', '350x0', '350x350', '0x350'], outer_wall_speed: '300', inherits_group: ['', '', '', ''] } }, ['machine_start_gcode']);
    expect(row(found, 'Printer')).toBe('Voron 2.4 350, 0.4 mm nozzle');
    expect(left(found)).toContain('does not know this printer');
    expect(found.view.code.every((c) => !c.canUse)).toBe(true);
    expect(project.printing.printer!.modelId).toBe('N2S');
    expect(project.printing.fromFile).toMatchObject({ machine: null, settings: { wall_loops: '4' } });
    expect(project.printing.fromFile!.settings).not.toHaveProperty('outer_wall_speed');
    expect(project.printing.fromFile!.code).toBeUndefined();
    // The app's first printer has a 0.2 mm nozzle, which cannot print the 0.2 mm layers of the file: said, not changed.
    const { result } = await planFile(project);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('asks for 0.2') });
  });
  it('finds nothing in a plain 3MF', () => {
    expect(open({ settings: null, files: { 'Metadata/model_settings.config': null, 'Metadata/layer_config_ranges.xml': null } }).found).toBeNull();
  });
  it('opens the shapes of a file with broken or huge settings, and says so', () => {
    const broken = open({ files: { 'Metadata/project_settings.config': '{"layer_height":' } });
    expect(broken.shapes).toHaveLength(3);
    expect(left(broken.found)).toContain('damaged');
    const huge = open({ files: { 'Metadata/project_settings.config': `{"a":"${'x'.repeat(16e6)}"}` } });
    expect(huge.shapes).toHaveLength(3);
    expect(left(huge.found)).toContain('too big');
  });
});

describe('using the settings', () => {
  it('puts the parts on the plates of the file, stacked as they were, and keeps the project valid', () => {
    const { project, made } = chosen();
    expect(project.printing.printer).toMatchObject({ modelId: 'N2S', nozzles: [{ diameterMm: 0.4, material: 'hardened_steel' }] });
    expect(project.printing.plates.map((p) => p.name)).toEqual(['First', 'Second & last']);
    const [base, top, lid] = made.map((m) => m.node.transform.position.map((v) => Math.round(v * 1000) / 1000));
    expect(base).toEqual([-28, -8, 0]);
    expect(top).toEqual([-28, -8, 10]);
    expect(lid).toEqual([307.2, 0, 0]);
    expect(made.map((m) => project.printing.filaments.findIndex((f) => f.id === m.node.filamentId))).toEqual([0, 1, 1]);
    expect(made.map((m) => m.node.support)).toEqual(['tree', 'tree', undefined]);
    expect(parseProject(serializeProject(project)).printing.fromFile).toEqual(project.printing.fromFile);
  });

  it('writes them into the saved file: whole print, object, part, height range, filament and order', async () => {
    const { project } = chosen();
    const { cfg, model, ranges } = (await planFile(project)).save();
    expect(cfg).toMatchObject({ printer_settings_id: 'Bambu Lab A1 0.4 nozzle', wall_loops: '4', sparse_infill_density: '25%', sparse_infill_pattern: 'gyroid', brim_type: 'outer_only', brim_width: '4', enable_support: '1' });
    expect((cfg.nozzle_temperature as string[]).slice(0, 2)).toEqual(['225', '220']);
    // Only what differs from Bambu Studio's own profile is marked as changed. "support_type" is as the profile has it.
    expect((cfg.different_settings_to_system as string[])[0]).toBe('brim_type;brim_width;enable_support;prime_tower_brim_width;sparse_infill_density;sparse_infill_pattern;wall_loops');
    expect(model.match(/<object id=/g)).toHaveLength(2);
    expect(block(model, 'Base')).toContain('key="wall_loops" value="5"');
    expect(block(model, 'Top')).toContain('key="sparse_infill_density" value="50%"');
    expect(block(model, 'Top')).toContain('key="extruder" value="2"');
    expect(block(model, 'Lid')).toContain('key="brim_type" value="no_brim"');
    expect(block(model, 'Lid')).toContain('key="enable_support" value="0"');
    expect(ranges).toContain('min_z="2" max_z="5"');
    expect(ranges).toMatch(/layer_height">0\.08<[\s\S]*wall_loops">6</);
    expect(model.match(/print_sequence" value="([^"]*)"/g)).toEqual(['print_sequence" value="by layer"', 'print_sequence" value="by object"']);
    expect(JSON.stringify(cfg)).not.toContain('S999');
  });

  it('saves a plate of two filaments and different heights with a warning, and without one when the file has no prime tower', async () => {
    const model = strFromU8(unzipSync(slicerSample())['Metadata/model_settings.config']!), onOne = { 'Metadata/model_settings.config': model.replace(/<\/plate>\s*<plate>[\s\S]*?(?=<model_instance>)/, ''), '3D/3dmodel.model': strFromU8(unzipSync(slicerSample())['3D/3dmodel.model']!).replace('435.2 128 2', '200 128 2') };
    const messages = async (settings: Record<string, unknown>, files = {}) => { const { project } = chosen({ settings, files: { ...onOne, ...files } }); return (await planFile(project)).save().issues.map((i) => i.message).join(); };
    expect(await messages({})).toContain('have different layer heights');
    expect(await messages({ enable_prime_tower: '0' })).not.toContain('layer heights');
    // A range with more walls only leaves the layers alike.
    expect(await messages({}, { 'Metadata/layer_config_ranges.xml': '<objects><object id="1"><range min_z="2" max_z="5"><option opt_key="wall_loops">6</option></range></object></objects>' })).not.toContain('layer heights');
  });

  it('writes code only when it was turned on, says so, and can leave it out again', async () => {
    const { project } = chosen({}, ['machine_start_gcode', 'no_such_code']);
    const on = await planFile(project);
    expect(on.save().cfg.machine_start_gcode).toContain('M104 S999');
    expect(on.result.ok && on.result.plan.fromFile!.warnings.join()).toContain('Start-up code');
    const store = new DocumentStore(project);
    commands.dropFileCode(store);
    expect(store.project.printing.fromFile!.code).toBeUndefined();
    expect(JSON.stringify((await planFile(store.project)).save().cfg)).not.toContain('S999');
  });

  it('shows programs to run after slicing, and never saves them, also when they are asked for or put in by hand', async () => {
    const { project, found } = chosen({ settings: { post_process: ['C:/tools/run.exe --all'] } }, ['post_process']);
    expect(found.view.code.find((c) => c.id === 'post_process')).toMatchObject({ canUse: false, title: 'Programs to run after slicing', text: 'C:/tools/run.exe --all', why: expect.stringMatching(/starts programs/) as string });
    expect(project.printing.fromFile!.code).toBeUndefined();
    project.printing.fromFile!.code = { post_process: ['C:/tools/run.exe --all'] };
    const saved = (await planFile(project)).save();
    expect(saved.cfg.post_process ?? []).toEqual([]);
    expect(JSON.stringify(saved.cfg)).not.toContain('run.exe');
  });

  it('checks a project file again: values and code that were put in by hand do not pass', async () => {
    const { project } = chosen();
    Object.assign(project.printing.fromFile!, { settings: { ...project.printing.fromFile!.settings, wall_loops: '2\nM104', machine_end_gcode: 'M112', layer_height: '0.2' }, code: { evil_gcode: 'M112' } });
    const { cfg } = (await planFile(project)).save();
    expect(cfg.wall_loops).toBe(resolvePreset(bambuPresets, 'process', '0.20mm Standard @BBL A1').wall_loops);
    expect(cfg.machine_end_gcode).not.toBe('M112');
    expect(cfg).not.toHaveProperty('evil_gcode');
  });

  it('leaves out speeds, filament changes and code after another printer was chosen', async () => {
    const { project } = chosen({ settings: { outer_wall_speed: ['111'] } }, ['machine_start_gcode']);
    project.printing.printer = makeSetup(printerById(cat, 'C12')!, 0.4);
    const p = await planFile(project);
    expect(p.result.ok && p.result.plan.globalSettings).toMatchObject({ wall_loops: '4' });
    expect(p.result.ok && p.result.plan.globalSettings).not.toHaveProperty('outer_wall_speed');
    expect(p.result.ok && [p.result.plan.fromFile!.code, p.result.plan.fromFile!.filaments]).toEqual([{}, {}]);
    expect(p.result.ok && p.result.plan.fromFile!.warnings.join()).toContain('were made for Bambu Lab A1');
  });

  it('leaves out height ranges once the part is turned, and says so', async () => {
    const { project, made } = chosen();
    made[0]!.node.transform.rotation[0] = 90;
    const { result } = await planFile(project);
    expect(result.ok && result.plan.objects[0]!.ranges).toEqual([]);
    expect(result.ok && result.plan.fromFile!.warnings.join()).toContain('was turned, resized or taken apart');
  });

  it('measures heights from the part that is left when an object is taken apart', async () => {
    const { project, made } = chosen({ files: { 'Metadata/layer_config_ranges.xml': '<objects><object id="1"><range min_z="8" max_z="12"><option opt_key="layer_height">0.12</option></range></object></objects>' } });
    const ranges = async () => { const { result } = await planFile(project); return result.ok ? result.plan.objects.map((o) => o.ranges.map((r) => [r.minZ, r.maxZ])) : result.error; };
    expect(await ranges()).toEqual([[[8, 12]], [[0, 2]], []]);
    // "Top" alone on the second plate: 10 to 12 mm of the object are its first 2 mm.
    made[1]!.node.transform.position = [250, 40, 0];
    expect(await ranges()).toEqual([[[8, 12]], [[0, 2]], []]);
    expect((await planFile(project)).save().ranges).toMatch(/min_z="0" max_z="2"/);
    // Moved up inside the object: the heights no longer fit.
    made[1]!.node.transform.position = [-28, -8, 11];
    expect(await ranges()).toEqual([[], [[0, 2]], []]);
  });

  it("follows what the user chooses on a part afterwards", async () => {
    const { project, made } = chosen();
    delete made[0]!.node.support;
    delete made[1]!.node.support;
    expect(block((await planFile(project)).save().model, 'Base')).toContain('key="enable_support" value="0"');
  });

  it('is not used with cookie parts, nor after another strategy was chosen', () => {
    const store = new DocumentStore(chosen().project);
    commands.setOptimisation(store, { strategy: 'intelligent', custom: null });
    expect(fileInUse(store.project)).toBeNull();
    commands.setFileSettings(store, true);
    expect(fileInUse(store.project)).not.toBeNull();
    commands.addCookieSet(store, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
    expect(fileInUse(store.project)).toBeNull();
  });
});

describe('the lists of settings', () => {
  it('rejects zero print speeds and shows the allowed range', () => {
    expect(allowedValue('outer_wall_speed', ['20', '0'])).toBeNull();
    // Bambu Studio: 0 is no slower over overhangs, and small walls by itself.
    for (const key of ['overhang_1_4_speed', 'overhang_2_4_speed', 'overhang_3_4_speed', 'overhang_4_4_speed', 'small_perimeter_speed']) expect(allowedValue(key, '0'), key).toBe('0');
    expect(allowedValue('small_perimeter_speed', '0%')).toBe('0%');
    expect(allowedValue('inner_wall_speed', '0')).toBeNull();
    expect(allowedValue('small_perimeter_speed', '1000%')).toBe('1000%');
    expect(allowedValue('outer_wall_speed', '0.5')).toBe('0.5');
    expect(allowedValue('outer_wall_speed', '2000')).toBe('2000');
    expect(allowedValue('outer_wall_speed', '2001')).toBeNull();
    const { found } = open({ settings: { outer_wall_speed: '0', small_perimeter_speed: '0', overhang_3_4_speed: '0', vertical_shell_speed: '0%' } });
    expect(found.settings).not.toHaveProperty('outer_wall_speed');
    expect(left(found)).toContain('Use a speed above 0 and up to 2000 mm/s.');
    expect(left(found)).toContain('Use a speed above 0 and up to 2000 mm/s or above 0% and up to 1000%.');
    expect(left(open({ settings: { small_perimeter_speed: '0', overhang_3_4_speed: '0' } }).found)).not.toContain('Use a speed');
    // Too many values for the nozzles is another matter.
    expect(left(open({ settings: { inner_wall_speed: Array(17).fill('200') } }).found)).not.toContain('Use a speed');
  });
  it('knows only settings of Bambu Studio, with values its own profiles have', () => {
    const keys = Object.keys(PRINT_SETTINGS).filter((k) => k !== 'extruder');
    const seen = new Set<string>(), refused: string[] = [];
    for (const p of bambuCatalog.processes) for (const [k, v] of Object.entries(resolvePreset(bambuPresets, 'process', p.name))) if (keys.includes(k)) {
      seen.add(k);
      if (PRINT_SETTINGS[k]!.kind !== 'filament' && allowedValue(k, v) === null) refused.push(`${k}=${String(v)}`);
    }
    expect([...new Set(refused)]).toEqual([]);
    expect(seen.size).toBeGreaterThan(80);
    expect(Object.keys(FILAMENT_SETTINGS).filter((k) => k in PRINT_SETTINGS)).toEqual([]);
  });
});

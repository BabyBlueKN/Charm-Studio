/** What is kept of an opened Bambu Studio project, what goes when a part changes, and values a stranger put in (W-26e). Sliced for real by `check-round-trip.ts`. */
import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { commands, DocumentStore, parseProject, serializeProject, type Project } from '@charm-studio/document';
import { openFile, openWithSettings, planFile } from '../../apps/web/src/printing/fileSettingsHarness';
import { renumberPaint } from '@charm-studio/io';
import { NO_CHANGES } from '@charm-studio/printopt';
import { packMarks } from '../../apps/web/src/state/marks';
import { caseFile, CASES } from './roundTripCases';

const file = (name: string) => { const c = CASES.find((x) => x.name === name)!; return { bytes: caseFile(c), code: c.code ?? [] }; };
const open = (name: string) => { const { bytes, code } = file(name); return openWithSettings(bytes, code); };
/** The case with one text of the package changed. */
const changed = (name: string, path: string, from: string | RegExp, to: string) => { const z = unzipSync(file(name).bytes), was = strFromU8(z[path]!), now = was.replace(from, to); expect(now).not.toBe(was); return zipSync({ ...z, [path]: strToU8(now) }); };
const save = async (p: Project) => {
  // As it comes back from the project file.
  const f = await planFile(parseProject(serializeProject(p)));
  if (!f.result.ok) throw new Error(f.result.error);
  const s = f.save(), z = unzipSync(s.bytes), text = (k: string) => (z[k] ? strFromU8(z[k]) : '');
  return { ...s, said: [...f.result.plan.fromFile!.warnings, ...s.issues.map((i) => i.message)].join('\n'), main: text('3D/3dmodel.model'), mesh: Object.keys(z).filter((k) => k.startsWith('3D/Objects/')).sort((a, b) => Number(/\d+/.exec(a.slice(10))![0]) - Number(/\d+/.exec(b.slice(10))![0])).map(text), events: text('Metadata/custom_gcode_per_layer.xml'), layers: text('Metadata/layer_heights_profile.txt'), ears: text('Metadata/brim_ear_points.txt') };
};
const attributes = (xml: string, name: string) => [...xml.matchAll(new RegExp(` ${name}="([^"]*)"`, 'g'))].map((m) => m[1]!);
const meshOf = (bytes: Uint8Array, k = 1) => strFromU8(unzipSync(bytes)[`3D/Objects/object_${k}.model`]!);
const node = (p: Project, name: string) => Object.values(p.nodes).find((n) => n.name === name)!;
const values = (xml: string, key: string) => [...xml.matchAll(new RegExp(`key="${key}" value="([^"]*)"`, 'g'))].map((m) => m[1]!);
const MODEL = 'Metadata/model_settings.config', EVENTS = 'Metadata/custom_gcode_per_layer.xml', PROJECT = 'Metadata/project_settings.config';

describe('an opened project that is not changed', () => {
  it.each(CASES.map((c) => c.name))('%s is saved without a word about what is lost', async (name) => {
    const { project } = open(name), { said } = await save(project);
    expect(said).not.toMatch(/was turned|cut, reshaped/);
    if (name !== 'not-printed') expect(said).not.toContain('Not saved from');
    else expect(said).toContain('Not saved from sample.3mf: parts that are not printed.');
  });
  it('keeps corners and triangles as they were, and the place of every object', async () => {
    const { bytes } = file('plates'), saved = await save(open('plates').project);
    const corners = (xml: string) => [...xml.matchAll(/<vertex x="([^"]*)" y="([^"]*)" z="([^"]*)"/g)].map((m) => m.slice(1).map(Number));
    expect(corners(saved.mesh[0]!)).toEqual(corners(meshOf(bytes).split('</object>')[0]!));
    // Two copies of "Disc" are one object that stands twice, and the third on another plate too.
    expect(saved.main.match(/<item objectid="\d+"/g)!.map((x) => x.match(/\d+/)![0])).toEqual(['2', '4', '4', '4', '10', '12']);
    expect(values(saved.model, 'instance_id')).toEqual(['0', '0', '1', '2', '0', '0']);
    expect(values(saved.model, 'print_sequence')).toEqual(['by layer', 'by object', 'by layer']);
    expect(saved.cfg.wipe_tower_x).toEqual(['165', '165', '165']);
  });
});

describe('painting', () => {
  it.each([['support-painted', 'paint_supports'], ['seam-painted', 'paint_seam'], ['fuzzy-painted', 'paint_fuzzy_skin'], ['fine-paint', 'paint_color'], ['painted', 'paint_color']])('%s: every mark is on its triangle again', async (name, attribute) => {
    const { bytes } = file(name), saved = await save(open(name).project);
    const triangles = (xml: string) => [...xml.matchAll(/<triangle [^>]*>/g)].map((m) => attributes(m[0], attribute)[0]?.toUpperCase() ?? '');
    const was = CASES.find((c) => c.name === name)!.objects.flatMap((_, k) => triangles(meshOf(bytes, k + 1)));
    expect(was.some(Boolean)).toBe(true);
    expect(saved.mesh.flatMap(triangles)).toEqual(was);
  });
  it('stays right on a mirrored part: the shape is written mirrored and turned back when it is placed', async () => {
    const saved = await save(open('fine-mirrored').project);
    expect(saved.main.match(/<component [^>]*transform="-1 0 0 0 1 0 0 0 1/g)).toHaveLength(2);
    expect(saved.model.match(/value="-1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/g)).toHaveLength(2);
  });
  it('follows a filament that is changed, and a part that is mirrored here', async () => {
    const { project } = open('fine-paint'), store = new DocumentStore(project), red = project.printing.filaments[1]!, tile = node(project, 'Tile');
    const marks = async () => { const s = await save(store.project); return { all: attributes(s.mesh.join(), 'paint_color').join(' '), main: s.main }; };
    const before = await marks();
    commands.updateFilament(store, red.id, { hex: '#00FF00' });
    expect((await marks()).all).toBe(before.all);
    commands.assignFilament(store, [tile.id], project.printing.filaments[0]!.id);
    const mirrored = structuredClone(project);
    mirrored.nodes[tile.id]!.transform.mirror = [true, false, false];
    expect((await save(mirrored)).main).toContain('transform="-1 0 0 0 1 0 0 0 1');
    // The second and third filament change places: so do their numbers in every piece.
    const swapped = structuredClone(project), n = swapped.nodes[tile.id]!;
    if (n.kind !== 'mesh') throw new Error('Not a mesh');
    const [, a, b] = n.paint!.colours;
    [a!.filamentId, b!.filamentId] = [b!.filamentId, a!.filamentId];
    const after = attributes((await save(swapped)).mesh.join(), 'paint_color'), was = before.all.split(' ');
    expect(after).toEqual(was.map((m) => renumberPaint(m, [0, 1, 3, 2])));
    expect(after).not.toEqual(was);
  });
  it('is named when it cannot be read, and never written', async () => {
    for (const bad of ['4&quot;/>', 'ZZ', '3', '4444', '8888888']) {
      const bytes = changed('support-painted', '3D/Objects/object_1.model', /paint_supports="4"/, `paint_supports="${bad}"`), { found, project } = openWithSettings(bytes);
      expect(found.view.left.map((l) => l.label)).toContain('Painted by hand: where supports go');
      expect((await save(project)).mesh[0]).not.toContain(`paint_supports="${bad}"`);
    }
  });
  it('that was put into a project by hand is checked again when it is saved', async () => {
    const { project } = open('support-painted'), n = node(project, 'Asked');
    n.filePrint!.marks = { support: packMarks(new Map([[5000, '4']])) };
    await expect(save(project)).rejects.toThrow();
    n.filePrint!.marks = { support: '"/><x' };
    expect(() => parseProject(serializeProject(project))).toThrow();
  });
});

describe('helper shapes', () => {
  it('go with their object, are not printed, and can be shown to print them', async () => {
    const { project } = open('helpers'), store = new DocumentStore(project), saved = await save(project);
    const kinds = (m: string) => [...m.matchAll(/subtype="([^"]*)"/g)].map((x) => x[1]).filter((x) => x !== 'normal_part').sort();
    const all = kinds(strFromU8(unzipSync(file('helpers').bytes)[MODEL]!));
    expect(all.length).toBeGreaterThan(4);
    expect(kinds(saved.model)).toEqual(all);
    expect(saved.model).toMatch(/value="Dense"[\s\S]*?sparse_infill_density" value="80%"/);
    const helper = node(project, 'No support here');
    expect(helper.visible).toBe(false);
    commands.setVisible(store, [helper.id], true);
    const shown = await save(store.project);
    expect(kinds(shown.model)).not.toContain('support_blocker');
    expect(shown.said).toContain('It is shown, so it is printed as a part');
  });
  it('are left out, and that is said, when their part is gone', async () => {
    const { project } = open('helpers'), store = new DocumentStore(project);
    commands.delete(store, [node(project, 'Blocked').id]);
    const saved = await save(store.project);
    expect(saved.model).not.toContain('support_blocker');
    expect(saved.said).toContain('the helper shape “No support here”, whose part is no longer printed');
  });
  it('follow a part that is moved and turned', async () => {
    const { project } = open('helpers'), at = (xml: string) => [...xml.matchAll(/<vertex x="([^"]*)" y="([^"]*)" z="([^"]*)"/g)].map((m) => m.slice(1).map((v) => Math.round(Number(v) * 1000) / 1000));
    const before = await save(project), block = node(project, 'Block');
    block.transform.position[0] += 12;
    expect((await save(project)).mesh).toEqual(before.mesh);
    block.transform.rotation[2] = 90;
    const after = await save(project);
    // The block, and the first of its helper shapes, which come after the three objects.
    for (const k of [0, 3]) expect(at(after.mesh[k]!)).toEqual(at(before.mesh[k]!).map(([x, y, z]) => [0 - y!, x, z]));
  });
});

describe('what belongs to heights and plates', () => {
  it('writes pauses and changes of filament, and drops them when a part is turned or a new one stands there', async () => {
    const { project } = open('change-at-height');
    expect((await save(project)).events).toMatch(/top_z="1.6" type="2" extruder="2" color="#C12E1F"[\s\S]*top_z="3" type="2" extruder="1"/);
    const turned = structuredClone(project);
    node(turned, 'Sign').transform.rotation[0] = 90;
    const saved = await save(turned);
    expect(saved.events).toBe('');
    expect(saved.said).toContain('pauses and changes at certain heights on Plate 1, because its parts are not the same any more');
    const more = new DocumentStore(project);
    const copy = structuredClone(node(project, 'Sign'));
    delete copy.filePrint;
    more.transact('Add', (d) => { d.nodes.x = { ...copy, id: 'x', name: 'New' }; d.rootIds.push('x'); });
    expect((await save(more.project)).said).toMatch(/was cut, reshaped or added after[\s\S]*pauses and changes at certain heights/);
    const less = new DocumentStore(project);
    commands.removeFilament(less, project.printing.filaments[1]!.id);
    expect((await save(less.project)).said).toContain('because one filament is gone');
  });
  it('takes the code of a pause from the printer, never from the file', async () => {
    const bytes = changed('pause', EVENTS, 'gcode="M400 U1"', 'gcode="M112 evil"'), { project, found } = openWithSettings(bytes), saved = await save(project);
    expect(saved.events).toContain('type="1" extruder="1" color="" extra="" gcode="M400 U1"');
    expect(JSON.stringify([project, saved.cfg, saved.events, found.view])).not.toContain('evil');
  });
  it('keeps code at a height off until it is turned on, and can leave it out again', async () => {
    const { bytes } = file('code-at-height'), off = openWithSettings(bytes).project;
    expect(serializeProject(off)).not.toContain('M117');
    const saved = await save(off);
    expect(saved.events).toBe('');
    expect(saved.said).toContain('the code in the file, which is off');
    const on = new DocumentStore(open('code-at-height').project);
    expect((await save(on.project)).events).toContain('type="4" extruder="1" color="" extra="M117 hello" gcode="M117 hello"');
    expect((await save(on.project)).said).toContain('will carry code from sample.3mf at certain heights');
    commands.dropFileCode(on);
    expect((await save(on.project)).events).toBe('');
  });
  it('writes code of several lines so that it comes back the same, and cannot leave its attribute', async () => {
    const text = 'M117 a &amp; b&#10;G1 X1 &quot;/&gt;&lt;evil/&gt;', bytes = changed('code-at-height', EVENTS, 'gcode="M117 hello"', `gcode="${text}"`);
    const saved = await save(openWithSettings(bytes, ['height/0']).project);
    expect(saved.events.match(/<[a-z_]+/g)).toEqual(['<custom_gcodes_per_layer', '<plate', '<plate_info', '<layer', '<mode']);
    expect(openFile(saved.bytes).found.view.code.find((c) => c.id === 'height/0')!.text).toBe('M117 a & b\nG1 X1 "/><evil/>');
  });
  it('names events that fit no plate, filament or height', () => {
    const labels = (from: string, to: string) => openFile(changed('change-at-height', EVENTS, from, to)).found.view.left.map((l) => l.label).join();
    expect(labels('extruder="2"', 'extruder="9"')).toContain('A change of filament at 1.6 mm');
    expect(labels('top_z="1.6"', 'top_z="-4"')).toContain('A change of filament at -4 mm');
    expect(labels('plate_info id="1"', 'plate_info id="7"')).toContain('A change of filament');
    expect(labels('type="2"', 'type="0"')).toContain('A change of filament at 1.6 mm');
  });
  it('writes layer heights that follow the shape while it stands as it was', async () => {
    const { project } = open('layers-follow');
    expect((await save(project)).layers).toBe('object_id=1|0;0.2;0.2;0.2;4;0.28;9;0.2;13;0.08;15;0.08\n');
    node(project, 'Dome').transform.rotation[1] = 180;
    const saved = await save(project);
    expect(saved.layers).toBe('');
    expect(saved.said).toContain('the layer heights that follow the shape of “Dome”, which was turned or taken apart');
  });
  it('starts its layer heights with another first layer when that is changed, else Bambu Studio drops them all', async () => {
    const at = async (mm: string) => { const f = await planFile(open('layers-follow').project, { ...NO_CHANGES, all: { initial_layer_print_height: mm } }), s = f.save(); return { first: s.cfg.initial_layer_print_height, list: strFromU8(unzipSync(s.bytes)['Metadata/layer_heights_profile.txt']!) }; };
    expect(await at('0.26')).toEqual({ first: '0.26', list: 'object_id=1|0;0.26;0.26;0.26;0.26;0.2013;4;0.28;9;0.2;13;0.08;15;0.08\n' });
    expect(await at('0.12')).toEqual({ first: '0.12', list: 'object_id=1|0;0.12;0.12;0.12;0.12;0.2;4;0.28;9;0.2;13;0.08;15;0.08\n' });
    expect(await at('0.2')).toMatchObject({ list: 'object_id=1|0;0.2;0.2;0.2;4;0.28;9;0.2;13;0.08;15;0.08\n' });
  });
  it('writes brim ears, turned with the part', async () => {
    const { project } = open('ears');
    expect((await save(project)).ears).toContain('object_id=1|-20.000000 -10.000000 -2.500000 8.000000 -1 20.000000 10.000000 -2.500000 8.000000 -1');
    node(project, 'Slab').transform.rotation[2] = 90;
    expect((await save(project)).ears).toContain('|10.000000 -20.000000 -2.500000 8.000000 -1 ');
    node(project, 'Slab').transform.rotation[0] = 90;
    expect(await save(project)).toMatchObject({ ears: '', said: expect.stringContaining('the brim ears of “Slab”') as string });
  });
  it('keeps the kind of plate, vase and order of filaments of one plate, and names what it does not know', async () => {
    expect(values((await save(open('plate-types').project)).model, 'bed_type')).toEqual(['High Temp Plate']);
    expect(values((await save(open('vase-one-plate').project)).model, 'spiral_mode')).toEqual(['true']);
    const { project } = open('first-layer-order'), saved = await save(project);
    expect([values(saved.model, 'first_layer_print_sequence'), values(saved.model, 'other_layers_print_sequence'), values(saved.model, 'other_layers_print_sequence_nums')]).toEqual([['2 1'], ['2 100 2 1'], ['1']]);
    const left = (name: string, from: string, to: string) => openFile(changed(name, MODEL, from, to)).found.view.left.map((l) => `${l.label}: ${l.text}`).join();
    expect(left('plate-types', 'High Temp Plate', 'Hot &lt;Plate&gt;')).toContain('Build plate of Plate 2: Hot <Plate>');
    expect(left('first-layer-order', '"2 1"', '"2 2"')).toContain('Order of the filaments on Plate 1');
    expect(left('first-layer-order', '"2 100 2 1"', '"2 100 7 1"')).toContain('Order of the filaments on Plate 1');
  });
  it('keeps what is flushed between colours and the place of the tower while filaments and parts are the same', async () => {
    const { project } = open('flushing'), saved = await save(project);
    expect(saved.cfg).toMatchObject({ flush_volumes_matrix: ['0', '150', '600', '0'], flush_multiplier: ['1.4'], wipe_tower_x: ['20'], wipe_tower_y: ['180'], prime_tower_brim_width: '7' });
    // Where the file says 0, Bambu Studio warns: there it is worked out, and the other amount stays.
    const none = structuredClone(project);
    Object.assign(none.printing.fromFile!.flush!, { matrix: ['0', '0', '600', '0'], multiplier: ['0'] });
    const mended = (await save(none)).cfg, [, there, back] = (mended.flush_volumes_matrix as string[]).map(Number);
    expect(there).toBeGreaterThan(50);
    expect(back).toBe(600);
    expect(mended.flush_multiplier).toEqual(['1']);
    const moved = structuredClone(project);
    Object.values(moved.nodes)[0]!.transform.position[0] += 5;
    expect((await save(moved)).cfg.wipe_tower_x).not.toEqual(['20']);
    const store = new DocumentStore(project);
    commands.updateFilament(store, project.printing.filaments[1]!.id, { hex: '#00FF00' });
    const other = await save(store.project);
    // Worked out from the new colours, not those of the file and never none: Bambu Studio would take 0.
    const amounts = (other.cfg.flush_volumes_matrix as string[]).map(Number);
    expect(amounts).not.toEqual([0, 150, 600, 0]);
    expect([amounts[0], amounts[3]]).toEqual([0, 0]);
    expect(Math.min(amounts[1]!, amounts[2]!)).toBeGreaterThan(0);
    expect(other.said).toContain('how much is flushed between two filaments');
    const bad = openFile(changed('flushing', PROJECT, '"600"', '"6e99"')).found;
    expect(bad.view.left.map((l) => l.label)).toContain('How much is flushed between two colors');
  });
});

describe('what is easy to miss', () => {
  it('layer heights hold for all parts of an object, not for some of them', async () => {
    const { project } = open('layers-follow'), dome = node(project, 'Dome');
    project.printing.fromFile!.objects![dome.filePrint!.source!]!.parts = 2;
    const saved = await save(project);
    expect(saved.layers).toBe('');
    expect(saved.said).toContain('the layer heights that follow the shape of “Dome”');
  });
  it('a copy painted in another way is an object of its own', async () => {
    const { project } = open('together'), items = async () => (await save(project)).main.match(/<item objectid="\d+"/g)!;
    expect(new Set(await items()).size).toBe(2);
    const pairs = Object.values(project.nodes).filter((n) => n.name === 'Pair');
    expect(pairs).toHaveLength(2);
    delete pairs[1]!.filePrint!.marks!.seam;
    expect(new Set(await items()).size).toBe(3);
  });
  it('the long name of a build plate in the catalogue is not written: Bambu Studio takes a Cool Plate for it', async () => {
    const { project } = open('plate-types');
    Object.values(project.printing.fromFile!.plates!)[1]!.bed = 'Smooth PEI Plate / High Temp Plate';
    expect(values((await save(project)).model, 'bed_type')).toEqual([]);
    project.printing.printer!.bedType = 'Smooth PEI Plate / High Temp Plate';
    expect((await save(project)).cfg.curr_bed_type).toBe('High Temp Plate');
  });
  it('with another printer, code at a height stays behind and a pause goes along', async () => {
    const { project } = open('code-at-height'), plate = Object.values(project.printing.fromFile!.plates!)[0]!;
    plate.events!.push({ z: 5, kind: 'pause' });
    project.printing.fromFile!.machine = 'Bambu Lab P1S 0.4 nozzle';
    const saved = await save(project);
    expect(saved.events).not.toContain('M117');
    expect(saved.events).toContain('top_z="5" type="1"');
  });
  it('painting that a repair replaced is named', async () => {
    const { project } = open('support-painted');
    node(project, 'Asked').filePrint!.marksLost = true;
    expect((await save(project)).said).toContain('some of the painting on “Asked”, which was repaired when it was opened');
  });
  it('flush amounts are numbers, or they are worked out from the colours', async () => {
    const { project } = open('flushing');
    project.printing.fromFile!.flush!.matrix[1] = '1;evil';
    const amounts = (await save(project)).cfg.flush_volumes_matrix as string[];
    expect(amounts).toHaveLength(4);
    expect(amounts.every((v) => /^\d+$/.test(v))).toBe(true);
    expect(Number(amounts[1])).toBeGreaterThan(0);
  });
  it('an order that names a filament that is gone is left out and named', async () => {
    const { project } = open('first-layer-order'), store = new DocumentStore(project);
    commands.removeFilament(store, project.printing.filaments[1]!.id);
    const saved = await save(store.project);
    expect(values(saved.model, 'first_layer_print_sequence')).toEqual([]);
    expect(saved.said).toContain('the order of the filaments on Plate 1, because one of them is gone');
  });
});

describe('the project file', () => {
  it('holds all of it, and refuses values that are no such thing', () => {
    for (const c of CASES) { const p = open(c.name).project; expect(parseProject(serializeProject(p))).toEqual(p); }
    const { project } = open('change-at-height'), file = project.printing.fromFile!, id = Object.keys(file.plates!)[0]!;
    const refuse = (change: (p: Project) => void) => { const p = structuredClone(project); change(p); expect(() => parseProject(serializeProject(p)), change.toString()).toThrow(); };
    refuse((p) => { p.printing.fromFile!.plates![id]!.events = [{ z: 1, kind: 'run' } as never]; });
    refuse((p) => { p.printing.fromFile!.plates![id]!.events = [{ z: Infinity, kind: 'pause' }]; });
    refuse((p) => { p.printing.fromFile!.plates![id]!.tower = [1e9, 0]; });
    refuse((p) => { p.printing.fromFile!.plates![id]!.first = 'x' as never; });
    refuse((p) => { p.printing.fromFile!.objects = { a: { parts: 1, layers: '0;0.2\nobject_id=2|0' } }; });
    refuse((p) => { p.printing.fromFile!.objects = { a: { parts: 1, ears: [[0, 0, 0] as never] } }; });
    refuse((p) => { p.printing.fromFile!.flush = { filaments: [], matrix: [1 as never] }; });
    refuse((p) => { node(p, 'Sign').filePrint!.helper = 'evil' as never; });
    refuse((p) => { node(p, 'Sign').filePrint!.at = [0, 0, NaN]; });
  });
  it('that says more than it may is still written safely', async () => {
    const { project } = open('plate-types'), plates = Object.values(project.printing.fromFile!.plates!);
    plates[1]!.bed = 'Evil"/>';
    const saved = await save(project);
    expect(values(saved.model, 'bed_type')).toEqual([]);
    expect(saved.said).toContain('the kind of build plate of Plate 2');
  });
});

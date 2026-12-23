/** Projects made in code for `check-round-trip.ts`: each holds one or a few of the things people keep in a Bambu Studio file (W-26e). */
import { strToU8, zipSync } from 'fflate';
import { resolvePreset } from '@charm-studio/catalog';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { BAMBU_STUDIO_VERSION, projectConfig, type Config } from '@charm-studio/bambu3mf';

type Point = [number, number, number];
export interface Shape3 { v: Point[]; f: Point[] }
/** What a triangle is painted with, by its middle. The text is Bambu Studio's own way to write it. */
type Marks = Partial<Record<'paint_color' | 'paint_supports' | 'paint_seam' | 'paint_fuzzy_skin', (middle: Point, t: number) => string | undefined>>;
export interface CasePart { name: string; shape: Shape3; kind?: string; settings?: Record<string, string>; marks?: Marks; at?: Point; /** 9 numbers in place of an unturned part. */ turn?: number[] }
export interface CaseObject { name: string; parts: CasePart[]; settings?: Record<string, string>; copies: { plate: number; x: number; y: number; z?: number; turn?: number[]; hidden?: true }[]; ranges?: { from: number; to: number; settings: Record<string, string> }[]; profile?: string; ears?: string }
export interface RoundTripCase {
  name: string;
  /** What it is there to show. */
  about: string;
  machine?: string; process?: string; filament?: string;
  colours?: string[];
  settings?: Config;
  filamentSettings?: Config[];
  objects: CaseObject[];
  plates?: Record<string, string>[];
  events?: string;
  code?: string[];
  /** Bambu Studio's command line cannot save this project so that it can slice it again: the project is used as it was made. */
  direct?: true;
  /** Bambu Studio draws this at random: the same file sliced twice differs as much. */
  random?: true;
}

export const box = (w: number, d: number, h: number): Shape3 => {
  const x = w / 2, y = d / 2;
  return { v: [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0], [-x, -y, h], [x, -y, h], [x, y, h], [-x, y, h]], f: [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]] };
};
/** A body turned around the upright axis from its outline (radius, height), first and last on the axis. */
export function turned(outline: [number, number][], n = 48): Shape3 {
  const v: Point[] = [[0, 0, outline[0]![1]]], f: Point[] = [], rings = outline.slice(1, -1);
  for (const [r, z] of rings) for (let i = 0; i < n; i++) v.push([Math.round(r * Math.cos((2 * Math.PI * i) / n) * 1e5) / 1e5, Math.round(r * Math.sin((2 * Math.PI * i) / n) * 1e5) / 1e5, z]);
  v.push([0, 0, outline.at(-1)![1]]);
  const at = (k: number, i: number) => 1 + k * n + (i % n), top = v.length - 1;
  for (let i = 0; i < n; i++) {
    f.push([0, at(0, i + 1), at(0, i)], [top, at(rings.length - 1, i), at(rings.length - 1, i + 1)]);
    for (let k = 0; k + 1 < rings.length; k++) f.push([at(k, i), at(k, i + 1), at(k + 1, i + 1)], [at(k, i), at(k + 1, i + 1), at(k + 1, i)]);
  }
  return { v, f };
}
export const cylinder = (r: number, h: number, steps = 1) => turned([[0, 0], ...Array.from({ length: steps + 1 }, (_, k): [number, number] => [r, (h * k) / steps]), [0, h]]);
/** A mushroom: a plate on a stem, which needs supports. */
const mushroom = () => turned([[0, 0], [6, 0], [6, 12], [18, 12], [18, 16], [0, 16]]);
/** A ball with a flat foot, for layers that follow the shape. */
const dome = () => turned([[0, 0], ...Array.from({ length: 13 }, (_, k): [number, number] => { const a = (k / 13) * (Math.PI / 2); return [15 * Math.cos(a), 15 * Math.sin(a)]; }), [0, 15]]);

/** A painted triangle as Bambu Studio writes it. A number is what the whole piece is painted with; a list is a triangle cut into two, three or four. */
export type Tree = number | { sides: 1 | 2 | 3; side: 0 | 1 | 2; of: Tree[] };
export function paintText(t: Tree): string {
  const out: number[] = [];
  const put = (x: Tree) => {
    if (typeof x === 'number') { if (x < 3) out.push(x << 2); else out.push(12, x - 3); return; }
    out.push(x.sides | (x.side << 2));
    for (let i = x.sides; i >= 0; i--) put(x.of[i]!);
  };
  put(t);
  return out.reverse().map((n) => n.toString(16).toUpperCase()).join('');
}
const four = (a: Tree, b: Tree, c: Tree, d: Tree): Tree => ({ sides: 3, side: 0, of: [a, b, c, d] });

const PACKAGE = 'http://schemas.openxmlformats.org/package/2006', SHAPES = 'http://schemas.microsoft.com/3dmanufacturing';
const MODEL = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="${SHAPES}/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="${SHAPES}/production/2015/06" requiredextensions="p">`;
const uuid = (n: number) => `p:UUID="${String(n).padStart(8, '0')}-61cb-4c03-9d28-80fed5dfa1dc"`;
const metadata = (values: Record<string, string>) => Object.entries(values).map(([k, v]) => `<metadata key="${k}" value="${v}"/>`).join('\n');
const LEVEL = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function caseFile(c: RoundTripCase): Uint8Array {
  const M = c.machine ?? 'Bambu Lab A1 0.4 nozzle', P = c.process ?? '0.20mm Standard @BBL A1', F = c.filament ?? 'Bambu PLA Basic @BBL A1';
  const machine = resolvePreset(bambuPresets, 'machine', M), preset = resolvePreset(bambuPresets, 'filament', F), colours = c.colours ?? ['#FFFFFF'];
  const settings = projectConfig({
    machine, machineName: M, process: resolvePreset(bambuPresets, 'process', P), processName: P, processOverrides: c.settings ?? {}, bedType: 'Textured PEI Plate', bambuVersion: BAMBU_STUDIO_VERSION,
    filaments: colours.map((colour, i) => ({ preset, presetName: F, filamentId: String(preset.filament_id ?? 'GFA00'), colour, extruder: Array.isArray(machine.nozzle_diameter) && machine.nozzle_diameter.length > 1 ? i + 1 : 1, overrides: c.filamentSettings?.[i] ?? {} })),
  });
  const plates = c.plates ?? [{}];
  settings.wipe_tower_x ??= plates.map(() => '165');
  settings.wipe_tower_y ??= plates.map(() => '200');
  if (c.settings?.wipe_tower_x) Object.assign(settings, { wipe_tower_x: c.settings.wipe_tower_x, wipe_tower_y: c.settings.wipe_tower_y });
  const cols = Math.ceil(Math.sqrt(plates.length) - 1e-9), files: Record<string, string> = {};
  let id = 0;
  const resources: string[] = [], items: string[] = [], config: string[] = [], on: string[][] = plates.map(() => []), ranges: string[] = [], profiles: string[] = [], ears: string[] = [], paths: string[] = [];
  c.objects.forEach((o, k) => {
    const meshes: string[] = [], components: string[] = [], parts: string[] = [], path = `3D/Objects/object_${k + 1}.model`;
    for (const p of o.parts) {
      id++;
      const { v, f } = p.shape, marks = Object.entries(p.marks ?? {});
      const triangles = f.map((t, i) => {
        const middle = [0, 1, 2].map((d) => (v[t[0]]![d]! + v[t[1]]![d]! + v[t[2]]![d]!) / 3) as Point;
        return `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"${marks.map(([key, of]) => { const m = of(middle, i); return m ? ` ${key}="${m}"` : ''; }).join('')}/>`;
      });
      meshes.push(`<object id="${id}" ${uuid(id)} type="model"><mesh><vertices>${v.map((q) => `<vertex x="${q[0]}" y="${q[1]}" z="${q[2]}"/>`).join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`);
      components.push(`<component p:path="/${path}" objectid="${id}" ${uuid(1000 + id)} transform="${(p.turn ?? LEVEL).join(' ')} ${(p.at ?? [0, 0, 0]).join(' ')}"/>`);
      parts.push(`<part id="${id}" subtype="${p.kind ?? 'normal_part'}">${metadata({ name: p.name, matrix: '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1', ...p.settings })}</part>`);
    }
    const own = ++id;
    files[path] = `${MODEL}<resources>${meshes.join('')}</resources><build/></model>`;
    paths.push(path);
    resources.push(`<object id="${own}" ${uuid(2000 + own)} type="model"><components>${components.join('')}</components></object>`);
    config.push(`<object id="${own}">${metadata({ name: o.name, extruder: '1', ...o.settings })}${parts.join('')}</object>`);
    o.copies.forEach((copy, n) => {
      const x = copy.x + (copy.plate % cols) * 256 * 1.2, y = copy.y - Math.floor(copy.plate / cols) * 256 * 1.2;
      items.push(`<item objectid="${own}" ${uuid(3000 + items.length)} transform="${(copy.turn ?? LEVEL).join(' ')} ${x} ${y} ${copy.z ?? 0}" printable="${copy.hidden ? 0 : 1}"/>`);
      on[copy.plate]!.push(`<model_instance>${metadata({ object_id: String(own), instance_id: String(n) })}</model_instance>`);
    });
    if (o.ranges) ranges.push(`<object id="${k + 1}">${o.ranges.map((r) => `<range min_z="${r.from}" max_z="${r.to}">${Object.entries({ extruder: '0', layer_height: '0.2', ...r.settings }).map(([key, v]) => `<option opt_key="${key}">${v}</option>`).join('')}</range>`).join('')}</object>`);
    if (o.profile) profiles.push(`object_id=${k + 1}|${o.profile}`);
    if (o.ears) ears.push(`object_id=${k + 1}|${o.ears}`);
  });
  const links = (targets: string[]) => `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="${PACKAGE}/relationships">${targets.map((t, i) => `<Relationship Target="/${t}" Id="rel-${i + 1}" Type="${SHAPES}/2013/01/3dmodel"/>`).join('')}</Relationships>`;
  Object.assign(files, {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`,
    '_rels/.rels': links(['3D/3dmodel.model']),
    '3D/_rels/3dmodel.model.rels': links(paths),
    '3D/3dmodel.model': `${MODEL}<metadata name="Application">BambuStudio-${BAMBU_STUDIO_VERSION}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>${resources.join('')}</resources><build ${uuid(9999)}>${items.join('')}</build></model>`,
    'Metadata/project_settings.config': JSON.stringify(settings),
    'Metadata/model_settings.config': `<?xml version="1.0" encoding="UTF-8"?>\n<config>${config.join('')}${plates.map((p, k) => `<plate>${metadata({ plater_id: String(k + 1), plater_name: `Plate ${k + 1}`, locked: 'false', ...p })}${on[k]!.join('')}</plate>`).join('')}</config>`,
    ...(ranges.length && { 'Metadata/layer_config_ranges.xml': `<?xml version="1.0" encoding="utf-8"?>\n<objects>${ranges.join('')}</objects>` }),
    ...(profiles.length && { 'Metadata/layer_heights_profile.txt': profiles.join('\n') + '\n' }),
    ...(ears.length && { 'Metadata/brim_ear_points.txt': `brim_points_format_version=1\n${ears.join('\n')}\n` }),
    ...(c.events && { 'Metadata/custom_gcode_per_layer.xml': `<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>${c.events}</custom_gcodes_per_layer>` }),
  });
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

const RED = '#C12E1F', BLUE = '#0A2989', middle = (plate = 0) => [{ plate, x: 110, y: 110 }];
const layer = (z: number, type: number, more = '') => `<layer top_z="${z}" type="${type}" extruder="1" color="" extra="" ${more}/>`;
const plateEvents = (plate: number, ...layers: string[]) => `<plate><plate_info id="${plate}"/>${layers.join('')}<mode value="MultiAsSingle"/></plate>`;
const down = (m: Point) => m[2] > 11.9 && m[2] < 12.1;

export const CASES: RoundTripCase[] = [
  { name: 'plain', about: 'one part, standard settings', objects: [{ name: 'Cup', parts: [{ name: 'Cup', shape: cylinder(15, 12) }], copies: middle() }] },
  { name: 'plates', about: 'three plates, two filaments, parts in one object, settings for object, part and height, one plate by object', colours: ['#FFFFFF', RED],
    settings: { wall_loops: '3', sparse_infill_density: '20%', brim_type: 'outer_only', brim_width: '4' }, filamentSettings: [{ nozzle_temperature: ['225'] }, {}],
    plates: [{ plater_name: 'First' }, { plater_name: 'Second', print_sequence: 'by object' }, { plater_name: 'Third' }],
    objects: [
      { name: 'Base', settings: { wall_loops: '5' }, parts: [{ name: 'Base', shape: box(30, 30, 10) }, { name: 'Top', shape: box(12, 12, 6), at: [0, 0, 10], settings: { extruder: '2', sparse_infill_density: '50%' } }], copies: middle(0), ranges: [{ from: 2, to: 5, settings: { layer_height: '0.12', wall_loops: '6' } }] },
      { name: 'Disc', settings: { extruder: '2' }, parts: [{ name: 'Disc', shape: cylinder(9, 4) }], copies: [{ plate: 1, x: 60, y: 110 }, { plate: 1, x: 190, y: 110 }, { plate: 2, x: 100, y: 100 }] },
      { name: 'Turned', parts: [{ name: 'Turned', shape: box(20, 8, 6) }], copies: [{ plate: 2, x: 60, y: 60, turn: [0.8, 0.6, 0, -0.6, 0.8, 0, 0, 0, 1] }, { plate: 2, x: 160, y: 60, turn: [-1.5, 0, 0, 0, 1.5, 0, 0, 0, 1.5] }] },
    ] },
  { name: 'painted', about: 'whole triangles painted with three filaments', colours: ['#FFFFFF', RED, BLUE], objects: [{ name: 'Drum', parts: [{ name: 'Drum', shape: cylinder(15, 6, 3), marks: { paint_color: (m) => (m[2] > 5.9 ? (m[0] > 0 ? '8' : '0C') : undefined) } }], copies: middle() }] },
  { name: 'fine-paint', about: 'colours painted finer than one triangle', colours: ['#FFFFFF', RED, BLUE], objects: [{ name: 'Tile', parts: [{ name: 'Tile', shape: box(40, 40, 3), marks: { paint_color: (m, t) => (t === 2 ? paintText(four(0, 2, 3, 0)) : t === 3 ? paintText(four(2, four(0, 3, 0, 2), 0, { sides: 1, side: 1, of: [2, 0] })) : undefined) } }], copies: middle() }] },
  { name: 'fine-mirrored', about: 'the same on a part that is mirrored, and one whose object is', colours: ['#FFFFFF', RED, BLUE], objects: ['part', 'object'].map((what, k) => ({ name: `Tile ${what}`, parts: [{ name: `Tile ${what}`, shape: box(40, 30, 3), ...(k === 0 && { turn: [-1, 0, 0, 0, 1, 0, 0, 0, 1] }), marks: { paint_color: (_m: Point, t: number) => (t === 2 ? paintText({ sides: 2, side: 1, of: [0, 2, 3] }) : undefined) } }], copies: [{ plate: 0, x: 60 + 60 * k, y: 100, ...(k === 1 && { turn: [-1, 0, 0, 0, 1, 0, 0, 0, 1] }) }] })) },
  { name: 'support-auto', about: 'supports: normal and tree, placed automatically', settings: { enable_support: '1', support_type: 'tree(auto)' }, objects: [
    { name: 'Tree', parts: [{ name: 'Tree', shape: mushroom() }], copies: [{ plate: 0, x: 60, y: 110 }] }, { name: 'Normal', settings: { support_type: 'normal(auto)' }, parts: [{ name: 'Normal', shape: mushroom() }], copies: [{ plate: 0, x: 140, y: 110 }] }] },
  { name: 'support-painted', about: 'supports only where painted, and kept away where painted', settings: { enable_support: '1', support_type: 'normal(manual)' }, objects: [
    { name: 'Asked', parts: [{ name: 'Asked', shape: mushroom(), marks: { paint_supports: (m) => (down(m) && m[0] > 0 ? '4' : undefined) } }], copies: [{ plate: 0, x: 60, y: 110 }] },
    { name: 'Fine', settings: { support_type: 'tree(manual)' }, parts: [{ name: 'Fine', shape: mushroom(), marks: { paint_supports: (m) => (down(m) && m[0] > 0 ? paintText(four(1, 1, 0, 1)) : undefined) } }], copies: [{ plate: 0, x: 110, y: 160 }] },
    { name: 'Kept away', settings: { support_type: 'tree(auto)' }, parts: [{ name: 'Kept away', shape: mushroom(), marks: { paint_supports: (m) => (down(m) && m[0] > 0 ? '8' : undefined) } }], copies: [{ plate: 0, x: 140, y: 60 }] }] },
  { name: 'seam-painted', about: 'the start of each layer, painted', objects: [{ name: 'Vase', parts: [{ name: 'Vase', shape: cylinder(15, 10, 2), marks: { paint_seam: (m) => (m[0] < -12 && m[2] > 0.1 && m[2] < 9.9 ? '4' : m[0] > 12 ? '8' : undefined) } }], copies: middle() }] },
  { name: 'fuzzy-painted', random: true, about: 'rough skin, painted', objects: [{ name: 'Grip', parts: [{ name: 'Grip', shape: cylinder(15, 10, 2), marks: { paint_fuzzy_skin: (m) => (m[1] > 0 && m[2] > 0.1 && m[2] < 9.9 ? '4' : undefined) } }], copies: middle() }] },
  { name: 'helpers', about: 'helper shapes: other settings inside, a hole, supports kept away and asked for', colours: ['#FFFFFF', RED], settings: { enable_support: '1', support_type: 'tree(auto)' }, objects: [
    { name: 'Block', parts: [{ name: 'Block', shape: box(40, 40, 10) }, { name: 'Dense', kind: 'modifier_part', shape: box(16, 16, 10), at: [-8, -8, 0], settings: { sparse_infill_density: '80%', wall_loops: '4' } }, { name: 'Red band', kind: 'modifier_part', shape: box(50, 50, 2), at: [0, 0, 6], settings: { extruder: '2' } }, { name: 'Hole', kind: 'negative_part', shape: cylinder(5, 20), at: [10, 10, -5] }], copies: [{ plate: 0, x: 60, y: 80 }] },
    { name: 'Blocked', parts: [{ name: 'Blocked', shape: mushroom() }, { name: 'No support here', kind: 'support_blocker', shape: box(40, 20, 14), at: [0, 14, 0] }], copies: [{ plate: 0, x: 130, y: 60 }] },
    { name: 'Asked for', settings: { support_type: 'normal(manual)' }, parts: [{ name: 'Asked for', shape: mushroom() }, { name: 'Support here', kind: 'support_enforcer', shape: box(40, 20, 14), at: [0, 14, 0] }], copies: [{ plate: 0, x: 130, y: 130 }] }] },
  { name: 'pause', about: 'a pause at a height', objects: [{ name: 'Box', parts: [{ name: 'Box', shape: box(25, 25, 8) }], copies: middle() }], events: plateEvents(1, layer(3.2, 1, 'gcode="M400 U1"')) },
  { name: 'change-at-height', about: 'a change of filament at two heights', colours: ['#FFFFFF', RED], objects: [{ name: 'Sign', parts: [{ name: 'Sign', shape: box(40, 25, 4) }], copies: middle() }], events: plateEvents(1, layer(1.6, 2, 'gcode="tool_change"').replace('extruder="1" color=""', `extruder="2" color="${RED}"`), layer(3, 2, 'gcode="tool_change"').replace('color=""', 'color="#FFFFFF"')) },
  { name: 'code-at-height', about: 'code at a height, turned on', objects: [{ name: 'Box', parts: [{ name: 'Box', shape: box(25, 25, 8) }], copies: middle() }], events: plateEvents(1, layer(3.2, 4, 'gcode="M117 hello"').replace('extra=""', 'extra="M117 hello"')), code: ['height/0'] },
  { name: 'layers-follow', about: 'layer heights that follow the shape', objects: [{ name: 'Dome', parts: [{ name: 'Dome', shape: dome() }], copies: middle(), profile: '0;0.2;0.2;0.2;4;0.28;9;0.2;13;0.08;15;0.08' }] },
  { name: 'ears', about: 'brim ears placed by hand', settings: { brim_type: 'brim_ears' }, objects: [{ name: 'Slab', parts: [{ name: 'Slab', shape: box(40, 20, 5) }], copies: middle(), ears: '-20 -10 -2.5 8 -1 20 10 -2.5 8 -1' }] },
  { name: 'plate-types', about: 'another kind of plate on the second plate', plates: [{}, { bed_type: 'High Temp Plate' }], objects: [{ name: 'Coin', parts: [{ name: 'Coin', shape: cylinder(12, 3) }], copies: [{ plate: 0, x: 110, y: 110 }, { plate: 1, x: 110, y: 110 }] }] },
  { name: 'vase', about: 'spiral vase for the whole print', settings: { spiral_mode: '1', wall_loops: '1', top_shell_layers: '0', sparse_infill_density: '0%', enable_support: '0' }, objects: [{ name: 'Vase', parts: [{ name: 'Vase', shape: cylinder(18, 25, 5) }], copies: middle() }] },
  { name: 'vase-one-plate', about: 'spiral vase on one of two plates', plates: [{}, { spiral_mode: 'true' }], objects: [{ name: 'Pot', parts: [{ name: 'Pot', shape: cylinder(18, 12, 2) }], copies: [{ plate: 0, x: 110, y: 110 }, { plate: 1, x: 110, y: 110 }] }] },
  { name: 'first-layer-order', about: 'the order of the filaments on the first and later layers, chosen by hand', colours: ['#FFFFFF', RED], plates: [{ first_layer_print_sequence: '2 1', other_layers_print_sequence: '2 100 2 1', other_layers_print_sequence_nums: '1' }], objects: [{ name: 'Two', parts: [{ name: 'Left', shape: box(15, 15, 3), at: [-7.5, 0, 0] }, { name: 'Right', shape: box(15, 15, 3), at: [7.5, 0, 0], settings: { extruder: '2' } }], copies: middle() }] },
  { name: 'flushing', about: 'how much is flushed between colours, and where the prime tower stands', colours: ['#FFFFFF', '#000000'], settings: { flush_volumes_matrix: ['0', '150', '600', '0'], flush_multiplier: ['1.4'], prime_tower_width: '45', prime_tower_brim_width: '7', wipe_tower_x: ['20'], wipe_tower_y: ['180'] }, objects: [{ name: 'Two', parts: [{ name: 'Left', shape: box(15, 15, 3), at: [-7.5, 0, 0] }, { name: 'Right', shape: box(15, 15, 3), at: [7.5, 0, 0], settings: { extruder: '2' } }], copies: middle() }] },
  { name: 'two-nozzles', direct: true, about: 'a printer with two nozzles, a filament for each', machine: 'Bambu Lab X2D 0.4 nozzle', process: '0.20mm Standard @BBL X2D', filament: 'Bambu PLA Basic @BBL X2D 0.4 nozzle', colours: ['#FFFFFF', RED], plates: [{ filament_map_mode: 'Manual', filament_maps: '1 2' }], objects: [{ name: 'Two', parts: [{ name: 'Left', shape: box(15, 15, 3), at: [-7.5, 0, 0] }, { name: 'Right', shape: box(15, 15, 3), at: [7.5, 0, 0], settings: { extruder: '2' } }], copies: middle() }] },
  { name: 'not-printed', about: 'one of two objects is turned off for printing', objects: [{ name: 'Ball', parts: [{ name: 'Ball', shape: dome() }], copies: [{ plate: 0, x: 60, y: 60 }, { plate: 0, x: 140, y: 60, hidden: true }] }] },
  { name: 'together', about: 'two copies of one object with painting, a helper shape, layers that follow the shape, a pause and a change of filament, on the second plate', colours: ['#FFFFFF', RED], settings: { enable_support: '1', support_type: 'normal(manual)' }, plates: [{}, { first_layer_print_sequence: '2 1' }],
    objects: [
      { name: 'First', parts: [{ name: 'First', shape: cylinder(10, 3) }], copies: [{ plate: 0, x: 90, y: 90 }] },
      { name: 'Pair', settings: { wall_loops: '3' }, parts: [
        { name: 'Pair', shape: mushroom(), marks: { paint_supports: (m) => (down(m) && m[0] > 0 ? '4' : undefined), paint_color: (m, t) => (m[2] > 15.9 && t % 3 === 0 ? paintText(four(2, 0, 2, 0)) : undefined), paint_seam: (m) => (m[0] < -15 ? '4' : undefined) } },
        { name: 'Dense', kind: 'modifier_part', shape: box(10, 10, 6), at: [0, 0, 1], settings: { sparse_infill_density: '70%' } }],
        copies: [{ plate: 1, x: 60, y: 60 }, { plate: 1, x: 130, y: 90 }], profile: '0;0.2;0.2;0.2;3;0.2;8;0.12;16;0.12' }],
    events: plateEvents(2, layer(2.2, 1, 'gcode="M400 U1"'), layer(5, 2, 'gcode="tool_change"').replace('extruder="1" color=""', `extruder="2" color="${RED}"`)) },
  { name: 'tilted', about: 'objects the file tilts, stretches and mirrors, and one that stands twice, with painting and a helper shape', colours: ['#FFFFFF', RED], settings: { enable_support: '1', support_type: 'tree(auto)' }, objects: ([
    ['Tilted', [{ plate: 0, x: 60, y: 60, z: 4.8, turn: [1, 0, 0, 0, 0.8, 0.6, 0, -0.6, 0.8] }]],
    ['Stretched', [{ plate: 0, x: 120, y: 60, turn: [-1.2, 0, 0, 0, 1.1, 0, 0, 0, 1.4] }]],
    ['Twice', [{ plate: 0, x: 90, y: 120, turn: [0, 1, 0, 1, 0, 0, 0, 0, 1] }, { plate: 0, x: 60, y: 120, turn: [0, -1, 0, 1, 0, 0, 0, 0, 1] }]],
  ] as const).map(([name, copies]) => ({ name, copies: copies.map((c) => ({ ...c, turn: [...c.turn] })), parts: [
    { name, shape: box(24, 16, 8), marks: { paint_color: (_: Point, t: number) => (t === 2 ? paintText(four(2, 0, 2, 0)) : t === 9 ? '8' : undefined), paint_supports: (_: Point, t: number) => (t < 2 ? '8' : undefined) } },
    { name: `Cut of ${name}`, kind: 'negative_part', shape: box(6, 30, 4), at: [0, 0, 6] as Point }] })) },
];

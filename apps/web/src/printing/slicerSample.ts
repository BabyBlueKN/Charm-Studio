/**
 * Test files only: a 3MF project written the way Bambu Studio 02.09 writes one (checked against a project it saved),
 * made in code so that no one's own file is needed. Not used by the app.
 */
import { strToU8, zipSync } from 'fflate';

const box = (w: number, d: number, h: number, more = '', fault = false) => {
  const x = w / 2, y = d / 2, z = h / 2;
  const v = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7], ...(fault ? [[3, 4, 7]] : [])];
  return `<mesh><vertices>${v.map(([a, b, c]) => `<vertex x="${a}" y="${b}" z="${c}"/>`).join('')}</vertices><triangles>${f.map(([a, b, c], i) => `<triangle v1="${a}" v2="${b}" v3="${c}"${i === 0 ? more : ''}/>`).join('')}</triangles></mesh>`;
};
const at = (x: number, y: number, z: number) => `transform="1 0 0 0 1 0 0 0 1 ${x} ${y} ${z}"`;
const metadata = (values: Record<string, string>) => Object.entries(values).map(([k, v]) => `<metadata key="${k}" value="${v}"/>`).join('\n');

/** Settings of a Bambu Lab A1 with a 0.4 mm nozzle and two filaments; everything not named is left out. */
export const sampleSettings = (): Record<string, unknown> => ({
  from: 'project', name: 'project_settings', version: '02.09.02.65',
  printer_model: 'Bambu Lab A1', printer_settings_id: 'Bambu Lab A1 0.4 nozzle', nozzle_diameter: ['0.4'], nozzle_type: ['hardened_steel'], nozzle_volume_type: ['Standard'],
  curr_bed_type: 'Textured PEI Plate', printable_area: ['0x0', '256x0', '256x256', '0x256'],
  print_settings_id: '0.20mm Standard @BBL A1', inherits_group: ['', '', '', ''],
  different_settings_to_system: ['brim_type;brim_width;prime_tower_brim_width;sparse_infill_density;sparse_infill_pattern;wall_loops', 'nozzle_temperature', '', 'machine_start_gcode'],
  filament_colour: ['#FFFFFF', '#C12E1F'], filament_type: ['PLA', 'PLA'], filament_vendor: ['Bambu Lab', 'Bambu Lab'], filament_ids: ['GFA00', 'GFA00'],
  filament_settings_id: ['Bambu PLA Basic @BBL A1', 'Bambu PLA Basic @BBL A1'], nozzle_temperature: ['225', '220'],
  layer_height: '0.2', initial_layer_print_height: '0.2', wall_loops: '4', top_shell_layers: '5', bottom_shell_layers: '3',
  sparse_infill_density: '25%', sparse_infill_pattern: 'gyroid', enable_support: '1', support_type: 'tree(auto)', brim_type: 'outer_only', brim_width: '4',
  prime_tower_brim_width: '7', print_sequence: 'by layer', machine_start_gcode: 'G28 ; home\nM104 S999 ; not ours <b>bold</b>', post_process: [],
});

const PACKAGE = 'http://schemas.openxmlformats.org/package/2006', SHAPES = 'http://schemas.microsoft.com/3dmanufacturing';
const MODEL = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="${SHAPES}/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="${SHAPES}/production/2015/06" requiredextensions="p">`;
const links = (...targets: string[]) => `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="${PACKAGE}/relationships">${targets.map((t, i) => `<Relationship Target="/${t}" Id="rel-${i + 1}" Type="${SHAPES}/2013/01/3dmodel"/>`).join('')}</Relationships>`;
/** A made-up number for each thing, as the format asks. */
const uuid = (n: number) => `p:UUID="${String(n).padStart(8, '0')}-61cb-4c03-9d28-80fed5dfa1dc"`;

export interface SampleOptions {
  settings?: Record<string, unknown> | null;
  app?: string;
  /** Text files to add or, with null, to leave out. */
  files?: Record<string, string | null>;
  triangle?: string;
  topKind?: string;
  /** Give the shape on top the same triangle twice: a fault that can be repaired. */
  fault?: boolean;
}

/**
 * "Base" (30 × 30 × 10 mm) carries "Top" (10 × 10 × 5 mm, filament 2) as one object on the first plate; "Lid"
 * (20 × 20 × 4 mm) stands on the second.
 */
export function slicerSample(o: SampleOptions = {}): Uint8Array {
  const files: Record<string, string | null> = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`,
    '_rels/.rels': links('3D/3dmodel.model'),
    '3D/_rels/3dmodel.model.rels': links('3D/Objects/a.model', '3D/Objects/b.model'),
    '3D/3dmodel.model': `${MODEL}<metadata name="Application">${o.app ?? 'BambuStudio-02.09.02.65'}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>
<object id="3" ${uuid(1)} type="model"><components><component p:path="/3D/Objects/a.model" objectid="1" ${uuid(11)} ${at(0, 0, 0)}/><component p:path="/3D/Objects/a.model" objectid="2" ${uuid(12)} ${at(0, 0, 7.5)}/></components></object>
<object id="5" ${uuid(2)} type="model"><components><component p:path="/3D/Objects/b.model" objectid="4" ${uuid(14)} ${at(0, 0, 0)}/></components></object></resources>
<build ${uuid(3)}><item objectid="3" ${uuid(4)} ${at(100, 120, 5)} printable="1"/><item objectid="5" ${uuid(5)} ${at(435.2, 128, 2)} printable="1"/></build></model>`,
    '3D/Objects/a.model': `${MODEL}<resources><object id="1" ${uuid(21)} type="model">${box(30, 30, 10)}</object><object id="2" ${uuid(22)} type="model">${box(10, 10, 5, o.triangle ?? '', o.fault)}</object></resources><build/></model>`,
    '3D/Objects/b.model': `${MODEL}<resources><object id="4" ${uuid(24)} type="model">${box(20, 20, 4)}</object></resources><build/></model>`,
    ...(o.settings === null ? {} : { 'Metadata/project_settings.config': JSON.stringify({ ...sampleSettings(), ...o.settings }) }),
    'Metadata/model_settings.config': `<?xml version="1.0"?><config>
<object id="3">${metadata({ name: 'Base', extruder: '1', wall_loops: '5' })}<metadata face_count="24"/>
<part id="1" subtype="normal_part">${metadata({ name: 'Base', matrix: '1 0 0 0', source_file: 'C:/not/ours.stl' })}<mesh_stat face_count="12"/></part>
<part id="2" subtype="${o.topKind ?? 'normal_part'}">${metadata({ name: 'Top', extruder: '2', sparse_infill_density: '50%' })}</part></object>
<object id="5">${metadata({ name: 'Lid', extruder: '2', brim_type: 'no_brim', enable_support: '0' })}<part id="4" subtype="normal_part">${metadata({ name: 'Lid' })}</part></object>
<plate>${metadata({ plater_id: '1', plater_name: 'First', print_sequence: 'by layer' })}<model_instance>${metadata({ object_id: '3', instance_id: '0' })}</model_instance></plate>
<plate>${metadata({ plater_id: '2', plater_name: 'Second &amp; last', print_sequence: 'by object' })}<model_instance>${metadata({ object_id: '5', instance_id: '0' })}</model_instance></plate></config>`,
    'Metadata/layer_config_ranges.xml': '<?xml version="1.0"?><objects><object id="1"><range min_z="2" max_z="5"><option opt_key="extruder">0</option><option opt_key="layer_height">0.08</option><option opt_key="wall_loops">6</option></range></object></objects>',
    ...o.files,
  };
  return zipSync(Object.fromEntries(Object.entries(files).flatMap(([k, v]) => (v === null ? [] : [[k, strToU8(v)]]))));
}

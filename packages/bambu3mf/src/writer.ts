/**
 * Bambu Studio project 3MF writer. The layout follows Bambu Studio's own exporter
 * (src/libslic3r/Format/bbs_3mf.cpp, v02.09) and a project saved by Bambu Studio 02.09.02.65:
 * one model file per object under 3D/Objects, a main model that places them, model_settings.config
 * for names, filaments, per-object and per-part settings and plates, layer_config_ranges.xml for
 * height-range settings, and project_settings.config for the project's full print configuration.
 */
import { strToU8, zipSync } from 'fflate';
import { joinPoints } from './joinPoints';
import { FIRST_LABEL } from './labels';

export type ConfigValue = string | string[];
export type Config = Record<string, ConfigValue>;

export interface Mesh {
  /** x, y, z per vertex, mm, in the object's frame (Z = 0 at the bottom of the object). */
  positions: ArrayLike<number>;
  /** Three vertex indices per triangle, counter-clockwise seen from outside. */
  indices: ArrayLike<number>;
  /** The filament each triangle is painted with (1 is the first), 0 for the object's own. */
  paint?: ArrayLike<number>;
  /** Places painted finer than whole triangles or for supports, seams and rough skin: attribute of the triangle and its text, by triangle. */
  marks?: ReadonlyMap<string, ReadonlyMap<number, string>>;
  /** Written the wrong way round and turned back when it is placed, so that `marks` meet the corners they were made for. The triangles are listed clockwise seen from outside. */
  mirrored?: boolean;
}

/** Attributes of a triangle a slicer keeps painting in. */
export const MARK_NAMES: ReadonlySet<string> = new Set(['paint_color', 'paint_supports', 'paint_seam', 'paint_fuzzy_skin']);
/** What a part of an object can be. */
export const PART_KINDS: ReadonlySet<string> = new Set(['normal_part', 'modifier_part', 'negative_part', 'support_blocker', 'support_enforcer']);

export interface HeightRange {
  minZ: number;
  maxZ: number;
  settings: Config;
}

export interface ObjectInput {
  name: string;
  mesh: Mesh;
  /** Position of the object's origin on the plate, in printer coordinates (mm, front-left corner = 0, 0). */
  position: [number, number, number];
  /** Filament number, 1-based. */
  filament: number;
  /** Per-object settings. */
  settings: Config;
  /** Settings of the first part alone, where the object has more (`extra`). */
  partSettings?: Config;
  /** What its main part is called, where not as the object. */
  volumeName?: string;
  ranges: HeightRange[];
  /** More parts of the same object, in its frame, each with settings of its own (a purge piece). */
  extra?: PartInput[];
  /** Another copy of an object before it: only `position` counts. */
  copyOf?: number;
  /** Heights and thicknesses in turn, mm, with ";" between them. */
  layers?: string;
  /** Brim ears placed by hand: x, y, z and radius in the object's frame, mm. */
  ears?: readonly (readonly [number, number, number, number])[];
}

export interface PartInput {
  name: string;
  mesh: Mesh;
  /** Filament number, 1-based; 0 for a helper shape that leaves the filament alone. */
  filament: number;
  settings: Config;
  /** One of `PART_KINDS`; printed when left out. */
  kind?: string;
  /** It touches its part nowhere and holds nothing up, as the smooth support: whether the part can stand is judged without it. Only the checks ask. */
  loose?: boolean;
  /** The part it is made for, by its place among the parts: what it adds to the plate is said by it (`addedBy` in estimate.ts). Support of ours, and the brim that only the support has. */
  helps?: number;
  /** A brim of ours, one layer round the foot (`ownBrim.ts`): it holds as a brim does, not as a foot. */
  brim?: true;
  /** A long even strip that lies against others, as in a purge piece that is a pot: only the estimate asks. */
  strip?: boolean;
  /** A place with a filling of its own: the room for filling in it, mm³, and how full its part is elsewhere, %. `to`: how full it is here, where that does not come from its density. `turnMm`: it is filled with round walls, so wide in the middle (radius); those take longer. Only the estimate asks. */
  fills?: { mm3: number; over: number; to?: number; turnMm?: number };
  /** A part of its own that shares the object with others of its colour, not something printed with a part: only the estimate asks. */
  own?: true;
}

export interface PlateInput {
  name: string;
  /** Indices into objects. */
  objects: number[];
  /** "Manual" or "Auto For Flush" (Bambu chooses each filament's extruder). */
  filamentMapMode?: string;
  /** Extruder (1-based) of each filament on this plate. */
  filamentMaps?: number[];
  /** "by object": each object is printed whole before the next, in their order here. The project's setting when left out. */
  printSequence?: 'by layer' | 'by object';
  /** More about the plate, as Bambu Studio names it. */
  more?: Readonly<Record<string, string>>;
  /** What happens when a height is reached: type, filament, colour and text as Bambu Studio writes them. */
  events?: { z: number; type: 1 | 2 | 4; filament: number; colour: string; extra: string; code: string }[];
}

export interface ProjectInput {
  objects: ObjectInput[];
  plates: PlateInput[];
  /** Complete print configuration (machine, process and filaments), Bambu Studio keys and string values. */
  projectSettings: Config;
  /** Bambu Studio version the file claims compatibility with, e.g. "02.09.02.65". */
  bambuVersion: string;
  title?: string;
  /** What to know about it, shown with the project. */
  note?: string;
}

const NS =
  'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"';

/** Half a sign (an emoji that was cut through) and control characters cannot stand in XML: a program would refuse the whole file for one name. */
// eslint-disable-next-line no-control-regex -- they are what is looked for
const NOT_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/gu;
export const xmlEscape = (s: string): string => s.replace(NOT_XML, '\ufffd').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Bambu Studio's opt_serialize: vectors are comma-separated. */
export const serialize = (v: ConfigValue): string => (Array.isArray(v) ? v.join(',') : v);

/** Shortest decimal that reads back as the same float32-precision value (Bambu stores meshes as floats). */
const num = (x: number): string => {
  const r = Math.round(x * 1e6) / 1e6;
  return Object.is(r, -0) ? '0' : String(r);
};

const uuid = (prefix: number, n: number) => `${prefix.toString(16).padStart(8, '0')}-${n.toString(16).padStart(4, '0')}-4c03-9d28-80fed5dfa1dc`;

/** Most filaments that can be painted on a surface. */
export const MOST_PAINTED = 16;
/** Bambu Studio's mark for a triangle painted whole with filament `n` (1 is the first). */
export const paintMark = (n: number): string => (n < 3 ? (n * 4).toString(16) : `${(n - 3).toString(16).toUpperCase()}C`);

function objectModel(id: number, mesh: Mesh): string {
  const out: string[] = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" ${NS}>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n`);
  out.push(`  <object id="${id}" p:UUID="${uuid(id << 16, id)}" type="model">\n   <mesh>\n    <vertices>\n`);
  appendTriangles(out, mesh);
  out.push('    </triangles>\n   </mesh>\n  </object>\n </resources>\n <build/>\n</model>\n');
  return out.join('');
}

/** The points and triangles of a mesh as the file has them. Points that lie at one place are written once (joinPoints.ts). */
export function appendTriangles(out: string[], given: Mesh) {
  const mesh = joinPoints(given), p = mesh.positions;
  const side = mesh.mirrored ? -1 : 1, marks = [...(mesh.marks ?? [])];
  for (let i = 0; i < p.length; i += 3) out.push(`     <vertex x="${num(side * p[i]!)}" y="${num(p[i + 1]!)}" z="${num(p[i + 2]!)}"/>\n`);
  out.push('    </vertices>\n    <triangles>\n');
  const t = mesh.indices;
  for (let i = 0; i < t.length; i += 3) {
    const paint = mesh.paint?.[i / 3], fine = mesh.marks?.get('paint_color')?.has(i / 3);
    let more = '';
    for (const [name, of] of marks) { const m = of.get(i / 3); if (m) more += ` ${name}="${m}"`; }
    out.push(`     <triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"${paint && !fine ? ` paint_color="${paintMark(paint)}"` : ''}${more}/>\n`);
  }
}

function validate(p: ProjectInput): void {
  if (p.objects.length === 0) throw new Error('Nothing to export: the project has no printable objects.');
  p.objects.forEach((o, i) => { if (o.copyOf !== undefined && !(o.copyOf >= 0 && o.copyOf < i && p.objects[o.copyOf]!.copyOf === undefined)) throw new Error(`Object ${i + 1} ("${o.name}") is a copy of a missing object.`); });
  const parts = p.objects.filter((o) => o.copyOf === undefined).flatMap((o): (Pick<ObjectInput, 'name' | 'mesh' | 'filament' | 'ranges'> & { kind?: string })[] => [{ name: o.name, mesh: o.mesh, filament: o.filament, ranges: o.ranges }, ...(o.extra ?? []).map((e) => ({ ...e, ranges: [] }))]);
  parts.forEach((o, i) => {
    if (o.mesh.positions.length % 3 || o.mesh.indices.length % 3 || o.mesh.indices.length === 0) throw new Error(`Object ${i + 1} ("${o.name}") has no valid mesh.`);
    const nv = o.mesh.positions.length / 3;
    for (let k = 0; k < o.mesh.indices.length; k++) if (!(o.mesh.indices[k]! >= 0 && o.mesh.indices[k]! < nv)) throw new Error(`Object ${i + 1} ("${o.name}") refers to a missing vertex.`);
    if (o.mesh.paint && (o.mesh.paint.length !== o.mesh.indices.length / 3 || Array.prototype.some.call(o.mesh.paint, (n: number) => !Number.isInteger(n) || n < 0 || n > MOST_PAINTED))) throw new Error(`Object ${i + 1} ("${o.name}") is painted with a filament that does not exist.`);
    for (const [name, of] of o.mesh.marks ?? []) if (!MARK_NAMES.has(name) || [...of].some(([t, m]) => !(t >= 0 && t < o.mesh.indices.length / 3) || !/^[0-9A-F]+$/.test(m))) throw new Error(`Object ${i + 1} ("${o.name}") has painting that cannot be written.`);
    if (o.kind !== undefined && !PART_KINDS.has(o.kind)) throw new Error(`Object ${i + 1} ("${o.name}") is of an unknown kind.`);
    if (!(o.filament >= 1 || (o.kind && o.kind !== 'normal_part'))) throw new Error(`Object ${i + 1} ("${o.name}") has no filament.`);
    for (const r of o.ranges) if (!(r.maxZ > r.minZ)) throw new Error(`Object ${i + 1} ("${o.name}") has an empty height range.`);
  });
  const placed = p.plates.flatMap((pl) => pl.objects);
  if (new Set(placed).size !== placed.length) throw new Error('An object is on more than one plate.');
  for (const i of placed) if (!(i >= 0 && i < p.objects.length)) throw new Error('A plate refers to a missing object.');
}

/** Build the 3MF archive. Object ids follow Bambu Studio: mesh object 2k-1, its wrapper 2k. */
export function writeBambu3mf(p: ProjectInput): Uint8Array {
  validate(p);
  const files: Record<string, Uint8Array> = {};
  const app = `BambuStudio-${p.bambuVersion}`;
  const today = new Date().toISOString().slice(0, 10);

  files['[Content_Types].xml'] = strToU8(
    '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
      ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
      ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n' +
      ' <Default Extension="png" ContentType="image/png"/>\n' +
      ' <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>\n',
  );
  files['_rels/.rels'] = strToU8(
    '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
      ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>\n',
  );

  const rels: string[] = [];
  const resources: string[] = [];
  const items: string[] = [];
  // Further parts of an object get the numbers after all objects.
  let next = 2 * p.objects.length + 1;
  const extraIds = p.objects.map((o) => (o.copyOf === undefined ? o.extra ?? [] : []).map(() => next++));
  const place = (objId: number, n: number, [x, y, z]: ObjectInput['position']) => items.push(`  <item objectid="${objId}" p:UUID="${uuid(objId, 2 + n)}" transform="1 0 0 0 1 0 0 0 1 ${num(x)} ${num(y)} ${num(z)}" printable="1"/>\n`);
  /** Which copy of its object each one is, from 0. */
  const copy = p.objects.map((o, i) => (o.copyOf === undefined ? 0 : p.objects.slice(0, i).filter((x) => x.copyOf === o.copyOf).length + 1));
  p.objects.forEach((o, i) => {
    if (o.copyOf !== undefined) { place(2 * o.copyOf + 2, copy[i]!, o.position); return; }
    const meshId = 2 * i + 1;
    const objId = 2 * i + 2;
    const components = [{ id: meshId, mesh: o.mesh }, ...(o.extra ?? []).map((e, k) => ({ id: extraIds[i]![k]!, mesh: e.mesh }))].map(({ id, mesh }, k) => {
      const path = `/3D/Objects/object_${id}.model`;
      files[path.slice(1)] = strToU8(objectModel(id, mesh));
      rels.push(` <Relationship Target="${path}" Id="rel-${k ? id : i + 1}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n`);
      return `    <component p:path="${path}" objectid="${id}" p:UUID="${uuid(id << 16, 1)}" transform="${mesh.mirrored ? '-1' : '1'} 0 0 0 1 0 0 0 1 0 0 0"/>\n`;
    });
    resources.push(
      `  <object id="${objId}" p:UUID="${uuid(objId, 0)}" type="model">\n   <components>\n${components.join('')}   </components>\n  </object>\n`,
    );
    place(objId, 0, o.position);
  });
  files['3D/_rels/3dmodel.model.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n${rels.join('')}</Relationships>\n`,
  );
  const meta = (name: string, value: string) => ` <metadata name="${name}">${xmlEscape(value)}</metadata>\n`;
  files['3D/3dmodel.model'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" ${NS}>\n` +
      meta('Application', app) +
      meta('BambuStudio:3mfVersion', '1') +
      meta('CreationDate', today) +
      (p.note ? meta('Description', p.note) : '') +
      meta('Designer', 'Charm Studio') +
      meta('ModificationDate', today) +
      meta('Title', p.title ?? '') +
      ` <resources>\n${resources.join('')} </resources>\n <build p:UUID="${uuid(0x2c7c17d8, 3)}">\n${items.join('')} </build>\n</model>\n`,
  );

  // model_settings.config: names, filaments, settings, plates.
  const ms: string[] = ['<?xml version="1.0" encoding="UTF-8"?>\n<config>\n'];
  const kv = (indent: string, key: string, value: string) => `${indent}<metadata key="${xmlEscape(key)}" value="${xmlEscape(value)}"/>\n`;
  const matrix = (m: Mesh) => `${m.mirrored ? '-1' : '1'} 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1`;
  p.objects.forEach((o, i) => {
    if (o.copyOf !== undefined) return;
    const meshId = 2 * i + 1;
    const objId = 2 * i + 2;
    ms.push(`  <object id="${objId}">\n`);
    ms.push(kv('    ', 'name', o.name));
    ms.push(kv('    ', 'extruder', String(o.filament)));
    for (const [k, v] of Object.entries(o.settings)) ms.push(kv('    ', k, serialize(v)));
    ms.push(`    <metadata face_count="${[o, ...(o.extra ?? [])].reduce((n, e) => n + e.mesh.indices.length / 3, 0)}"/>\n`);
    ms.push(`    <part id="${meshId}" subtype="normal_part">\n`);
    ms.push(kv('      ', 'name', o.volumeName ?? o.name));
    ms.push(kv('      ', 'matrix', matrix(o.mesh)));
    for (const [k, v] of Object.entries(o.partSettings ?? {})) ms.push(kv('      ', k, serialize(v)));
    ms.push(`    </part>\n`);
    (o.extra ?? []).forEach((e, k) => {
      ms.push(`    <part id="${extraIds[i]![k]!}" subtype="${e.kind ?? 'normal_part'}">\n`);
      ms.push(kv('      ', 'name', e.name));
      ms.push(kv('      ', 'matrix', matrix(e.mesh)));
      if (e.filament || !e.kind) ms.push(kv('      ', 'extruder', String(e.filament)));
      for (const [key, v] of Object.entries(e.settings)) ms.push(kv('      ', key, serialize(v)));
      ms.push(`    </part>\n`);
    });
    ms.push(`  </object>\n`);
  });
  p.plates.forEach((pl, k) => {
    ms.push('  <plate>\n');
    ms.push(kv('    ', 'plater_id', String(k + 1)));
    ms.push(kv('    ', 'plater_name', pl.name));
    ms.push(kv('    ', 'locked', 'false'));
    if (pl.filamentMapMode) ms.push(kv('    ', 'filament_map_mode', pl.filamentMapMode));
    if (pl.filamentMaps) ms.push(kv('    ', 'filament_maps', pl.filamentMaps.join(' ')));
    if (pl.printSequence) ms.push(kv('    ', 'print_sequence', pl.printSequence));
    for (const [key, v] of Object.entries(pl.more ?? {})) ms.push(kv('    ', key, v));
    for (const i of pl.objects) {
      ms.push('    <model_instance>\n');
      ms.push(kv('      ', 'object_id', String(2 * (p.objects[i]!.copyOf ?? i) + 2)));
      ms.push(kv('      ', 'instance_id', String(copy[i])));
      ms.push(kv('      ', 'identify_id', String(FIRST_LABEL + i)));
      ms.push('    </model_instance>\n');
    }
    ms.push('  </plate>\n');
  });
  ms.push('</config>\n');
  files['Metadata/model_settings.config'] = strToU8(ms.join(''));

  // Height-range settings (1-based object index in file order; a copy is no object of its own).
  const own = p.objects.filter((o) => o.copyOf === undefined).map((o, i) => ({ o, i }));
  const withRanges = own.filter(({ o }) => o.ranges.length > 0);
  if (withRanges.length) {
    const lr: string[] = ['<?xml version="1.0" encoding="utf-8"?>\n<objects>\n'];
    for (const { o, i } of withRanges) {
      lr.push(` <object id="${i + 1}">\n`);
      for (const r of o.ranges) {
        lr.push(`  <range min_z="${num(r.minZ)}" max_z="${num(r.maxZ)}">\n`);
        for (const [k, v] of Object.entries(r.settings)) lr.push(`   <option opt_key="${xmlEscape(k)}">${xmlEscape(serialize(v))}</option>\n`);
        lr.push('  </range>\n');
      }
      lr.push(' </object>\n');
    }
    lr.push('</objects>\n');
    files['Metadata/layer_config_ranges.xml'] = strToU8(lr.join(''));
  }

  const layers = own.filter(({ o }) => o.layers);
  if (layers.length) files['Metadata/layer_heights_profile.txt'] = strToU8(layers.map(({ o, i }) => `object_id=${i + 1}|${o.layers!}\n`).join(''));
  const ears = own.filter(({ o }) => o.ears?.length);
  if (ears.length) files['Metadata/brim_ear_points.txt'] = strToU8('brim_points_format_version=1\n' + ears.map(({ o, i }) => `object_id=${i + 1}|${o.ears!.map((e) => `${e.map((v) => v.toFixed(6)).join(' ')} -1`).join(' ')}\n`).join(''));
  if (p.plates.some((pl) => pl.events?.length)) {
    // A new line in an attribute is read as a space unless it is written as a number.
    const text = (t: string) => xmlEscape(t).replace(/\r?\n/g, '&#10;').replace(/\t/g, '&#9;');
    files['Metadata/custom_gcode_per_layer.xml'] = strToU8('<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n' + p.plates.map((pl, k) => (!pl.events?.length ? '' :
      `<plate>\n<plate_info id="${k + 1}"/>\n${pl.events.map((e) => `<layer top_z="${num(e.z)}" type="${e.type}" extruder="${e.filament || 1}" color="${text(e.colour)}" extra="${text(e.extra)}" gcode="${text(e.code)}"/>\n`).join('')}<mode value="MultiAsSingle"/>\n</plate>\n`)).join('') + '</custom_gcodes_per_layer>\n');
  }

  files['Metadata/project_settings.config'] = strToU8(JSON.stringify(p.projectSettings, null, 4) + '\n');
  files['Metadata/slice_info.config'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <header>\n    <header_item key="X-BBL-Client-Type" value="slicer"/>\n    <header_item key="X-BBL-Client-Version" value="${xmlEscape(p.bambuVersion)}"/>\n  </header>\n</config>\n`,
  );
  // Level 2: a figure of 67 MB takes 1.8 s instead of 4.4 and comes out 3 % larger (measured 2026-12-31). What is in the file is the same.
  return zipSync(files, { level: 2 });
}

/**
 * Merge vertices with identical coordinates (exported tessellations repeat a vertex for each face
 * it belongs to), so Bambu Studio receives a connected, closed mesh.
 */
export function weld(positions: ArrayLike<number>, indices: ArrayLike<number>): Mesh {
  const map = new Map<string, number>();
  const out: number[] = [];
  const remap = new Uint32Array(positions.length / 3);
  const f = new Float32Array(3);
  for (let i = 0; i < positions.length / 3; i++) {
    f[0] = positions[3 * i]!;
    f[1] = positions[3 * i + 1]!;
    f[2] = positions[3 * i + 2]!;
    const key = `${f[0]},${f[1]},${f[2]}`;
    let k = map.get(key);
    if (k === undefined) {
      k = out.length / 3;
      map.set(key, k);
      out.push(f[0], f[1], f[2]);
    }
    remap[i] = k;
  }
  const tri: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = remap[indices[i]!]!, b = remap[indices[i + 1]!]!, c = remap[indices[i + 2]!]!;
    if (a !== b && b !== c && a !== c) tri.push(a, b, c); // drop triangles that collapsed
  }
  return { positions: out, indices: tri };
}

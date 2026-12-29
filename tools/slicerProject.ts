/**
 * Opens a project before the slicer sees it (W-65, docs/design/PRINT_WORKSPACE.md, "Security"), and writes it anew: the slicer gets only
 * what was read and allowed here, never the file that was sent. Allowed is what our own writer (packages/bambu3mf/src/writer.ts) makes;
 * anything else is refused, so a new thing in the writer needs its name here, and tools/slicer.test.ts says so.
 *
 * It runs in a thread of its own, started by node as it is: only node and fflate here, and only types that node can leave out.
 */
import { crc32, inflateRawSync } from 'node:zlib';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { zipSync } from 'fflate';

export interface ProjectLimits { /** Of all that is in it, bytes. */ unpacked: number; /** Of the settings, and of each other file that is no mesh. */ settings: number; words: number; files: number; plates: number; items: number; parts: number }
export type ProjectWord = 'not-a-project' | 'starts-programs' | 'too-big';
export class ProjectRefused extends Error {
  readonly word: ProjectWord;
  constructor(word: ProjectWord) { super(word); this.word = word; }
}
const no = (word: ProjectWord = 'not-a-project'): never => { throw new ProjectRefused(word); };

const OBJECT = /^3D\/Objects\/object_[1-9]\d{0,5}\.model$/;
const NAMES = new Set(['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model', '3D/_rels/3dmodel.model.rels', 'Metadata/model_settings.config', 'Metadata/project_settings.config', 'Metadata/slice_info.config',
  'Metadata/layer_config_ranges.xml', 'Metadata/layer_heights_profile.txt', 'Metadata/brim_ear_points.txt', 'Metadata/custom_gcode_per_layer.xml']);

const SETTINGS = 'Metadata/project_settings.config';
/** The files in the zip, each unpacked no further than what is left of the limit. Only plain files: no links, folders, passwords or parts. */
export function unpack(zip: Uint8Array, limits: Pick<ProjectLimits, 'unpacked' | 'settings' | 'words' | 'files'>): Map<string, Buffer> {
  const b = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength), end = b.length - 22, out = new Map<string, Buffer>();
  // The list of contents ends the file, without a comment behind it: then there is only one way to read it.
  if (end < 0 || b.readUInt32LE(0) !== 0x04034b50 || b.readUInt32LE(end) !== 0x06054b50 || b.readUInt32LE(end + 4) !== 0 || b.readUInt16LE(end + 20) !== 0) return no();
  const count = b.readUInt16LE(end + 10);
  if (count !== b.readUInt16LE(end + 8)) return no();
  if (count > limits.files) return no('too-big');
  const seen = new Set<string>();
  let at = b.readUInt32LE(end + 16), left = limits.unpacked;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || b.readUInt32LE(at) !== 0x02014b50) return no();
    const flags = b.readUInt16LE(at + 8), method = b.readUInt16LE(at + 10), sum = b.readUInt32LE(at + 16), packed = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24), nameLength = b.readUInt16LE(at + 28);
    // What kind of file it is: 8 and 4 are a plain file and none said (Unix), 0x10 a folder (Windows).
    const kind = b.readUInt32LE(at + 38), unix = (kind >>> 28) & 15, from = b.readUInt32LE(at + 42), name = b.toString('latin1', at + 46, at + 46 + nameLength);
    if ((unix !== 0 && unix !== 8) || kind & 0x10 || flags & ~0x800 || (method !== 0 && method !== 8)) return no();
    if ((!NAMES.has(name) && !OBJECT.test(name)) || seen.has(name.toLowerCase())) return no();
    seen.add(name.toLowerCase());
    if (from + 30 > b.length || b.readUInt32LE(from) !== 0x04034b50 || b.toString('latin1', from + 30, from + 30 + b.readUInt16LE(from + 26)) !== name) return no();
    const start = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28), raw = b.subarray(start, start + packed);
    if (raw.length !== packed) return no();
    // Reading settings of 400 MB took 18 GB of memory, and nothing can stop it halfway: node stops a thread only between steps of its own.
    if (size > left || (!OBJECT.test(name) && size > (name === SETTINGS ? limits.settings : limits.words))) return no('too-big');
    let data: Buffer;
    try {
      // The size it says is not believed: unpacking stops at one byte more than that.
      data = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: size + 1 });
    } catch (e) {
      return no((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' ? 'too-big' : 'not-a-project');
    }
    if (data.length !== size || crc32(data) !== sum) return no();
    left -= size;
    out.set(name, data);
    at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return at === end ? out : no();
}

const textOf = (b: Uint8Array): string => {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b); } catch { return no(); }
};

/** Elements and what may stand in them. An element with `text: true` may hold words. */
type Allowed = Readonly<Record<string, { attributes?: string; text?: true }>>;
/** No part is larger than a kilometre, and the slicer is given no number that it could not hold. */
const NUMBER = String.raw`-?\d{1,6}(?:\.\d+)?(?:e-\d{1,2})?`;
const VERTEX = new RegExp(String.raw`\s*<vertex x="${NUMBER}" y="${NUMBER}" z="${NUMBER}"/>`, 'y');
const TRIANGLE = /\s*<triangle v1="(\d{1,9})" v2="(\d{1,9})" v3="(\d{1,9})"((?: paint_(?:color|supports|seam|fuzzy_skin)="[0-9A-Fa-f]+")*)\/>/y;
const TAG = /\s*<(\/?)([A-Za-z_]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>([^<]*)/y;
const some = (n: number): RegExp => new RegExp(String.raw`^${NUMBER}(?: ${NUMBER}){${n - 1}}$`);
/** How a value must look, whatever element it stands in: the slicer reads these as numbers, and bad ones made it crash. */
const FORMS: Readonly<Record<string, RegExp>> = { id: /^\d{1,9}$/, objectid: /^\d{1,9}$/, face_count: /^\d{1,9}$/, extruder: /^\d{1,3}$/, printable: /^[01]$/, transform: some(12), min_z: some(1), max_z: some(1), top_z: some(1), type: /^\w{1,20}$/, subtype: /^\w{1,30}$/, 'p:UUID': /^[\da-fA-F-]{1,40}$/ };
/** Deeper than this our writer never goes. */
const DEEPEST = 8;
/** What `&` may begin. No others: each would need a list in the file that says what it means, and there is none. */
const WORDS: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#9': '\t', '#10': '\n', '#13': '\r' };
const plain = (t: string): string => {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(t)) return no();
  return t.includes('&') ? t.replace(/&([^;&]{0,5};)?/g, (_, w: string | undefined) => WORDS[w?.slice(0, -1) ?? ''] ?? no()) : t;
};

/** Reads XML of the simple kind our writer makes: no declarations, comments, processing or entities of its own. Calls `found` for each element. */
function readXml(xml: string, root: string, allowed: Allowed, found: (name: string, attributes: Record<string, string>, text: string) => void): void {
  const open: string[] = [];
  let at = /^<\?xml version="1\.0" encoding="utf-8"\?>/i.exec(xml)?.[0].length ?? no(), vertices = 0, highest = -1, done = false;
  while (!done) {
    if (open.at(-1) === 'vertices') { VERTEX.lastIndex = at; while (VERTEX.test(xml)) { at = VERTEX.lastIndex; vertices++; } }
    if (open.at(-1) === 'triangles') {
      TRIANGLE.lastIndex = at;
      for (let m = TRIANGLE.exec(xml); m; m = TRIANGLE.exec(xml)) { at = TRIANGLE.lastIndex; highest = Math.max(highest, Number(m[1]), Number(m[2]), Number(m[3])); }
    }
    TAG.lastIndex = at;
    const m = TAG.exec(xml) ?? no(), [, closes, name, inside, empty, text] = m as unknown as [string, string, string, string, string, string];
    at = TAG.lastIndex;
    if (closes) {
      if (open.pop() !== name || inside || empty || text.trim()) return no();
      // A triangle with a corner that is not there.
      if (name === 'mesh') { if (highest >= vertices) return no(); vertices = 0; highest = -1; }
    } else {
      const may = Object.hasOwn(allowed, name) ? allowed[name]! : no(), attributes: Record<string, string> = Object.create(null) as Record<string, string>;
      if (open.length === 0 && name !== root) return no();
      for (const a of inside.matchAll(/([\w:]+)="([^"]*)"/g)) {
        if (a[1]! in attributes || !` ${may.attributes ?? ''} `.includes(` ${a[1]!} `)) return no();
        const value = attributes[a[1]!] = plain(a[2]!);
        if (Object.hasOwn(FORMS, a[1]!) && !FORMS[a[1]!]!.test(value)) return no();
      }
      if (text.trim() && (!may.text || empty)) return no();
      if (!empty && open.push(name) > DEEPEST) return no();
      found(name, attributes, plain(text));
    }
    done = open.length === 0;
  }
  if (xml.slice(at).trim()) no();
}

const MODEL = 'unit xml:lang xmlns xmlns:BambuStudio xmlns:p requiredextensions';
const MESH_FILE: Allowed = { model: { attributes: MODEL }, metadata: { attributes: 'name', text: true }, resources: {}, object: { attributes: 'id p:UUID type' }, mesh: {}, vertices: {}, triangles: {}, build: {} };
// Parts are always in files of their own, and those hold no parts again: nothing here can be made of itself a thousand times.
const MAIN_FILE: Allowed = { model: { attributes: MODEL }, metadata: { attributes: 'name', text: true }, resources: {}, object: { attributes: 'id p:UUID type' }, components: {}, component: { attributes: 'p:path objectid p:UUID transform' }, build: { attributes: 'p:UUID' }, item: { attributes: 'objectid p:UUID transform printable' } };
const ABOUT = new Set(['Application', 'BambuStudio:3mfVersion', 'CreationDate', 'Designer', 'ModificationDate', 'Title']);
const PARTS_FILE: Allowed = { config: {}, object: { attributes: 'id' }, metadata: { attributes: 'key value face_count' }, part: { attributes: 'id subtype' }, plate: {}, model_instance: {} };
/** Words for a part or a plate that are not settings. The names are only shown. */
const ABOUT_PARTS = new Set(['name', 'extruder', 'matrix', 'plater_id', 'plater_name', 'locked', 'filament_map_mode', 'filament_maps', 'print_sequence', 'bed_type', 'spiral_mode', 'first_layer_print_sequence', 'other_layers_print_sequence', 'other_layers_print_sequence_nums', 'object_id', 'instance_id', 'identify_id']);
const WORD = /^[\w ,.()+-]{0,1000}$/;
/** How those must look that are not a name. */
const PART_FORMS: Readonly<Record<string, RegExp>> = { extruder: /^\d{1,3}$/, matrix: some(16), plater_id: /^[1-9]\d?$/, filament_maps: /^[\d ]{0,1000}$/, object_id: /^\d{1,9}$/, instance_id: /^\d{1,9}$/, identify_id: /^\d{1,9}$/, locked: WORD, filament_map_mode: WORD, print_sequence: WORD, bed_type: WORD, spiral_mode: WORD, first_layer_print_sequence: WORD, other_layers_print_sequence: WORD, other_layers_print_sequence_nums: WORD };
/** Not a number, without end, or larger than the slicer can hold: such a height of a layer made it crash. */
const NO_NUMBER = /(?:^|[\s,;:x%])[-+]?(?:nan|inf(?:inity)?|\d{10,}(?:\.\d*)?|[\d.]+e\+?\d{2,})(?=$|[\s,;:x%])/i;
const RANGES_FILE: Allowed = { objects: {}, object: { attributes: 'id' }, range: { attributes: 'min_z max_z' }, option: { attributes: 'opt_key', text: true } };
const EVENTS_FILE: Allowed = { custom_gcodes_per_layer: {}, plate: {}, plate_info: { attributes: 'id' }, layer: { attributes: 'top_z type extruder color extra gcode' }, mode: { attributes: 'value' } };
const INFO_FILE: Allowed = { config: {}, header: {}, header_item: { attributes: 'key value' } };

/**
 * Settings of Bambu Studio that lead out of the project: they start programs, name files to load, or say where to send something. Our writer
 * sets none of them. One of these that is empty is left out; with anything in it, the project is refused. All other settings that our
 * writer cannot make are refused too, by `settings`.
 */
const LEADS_OUT = new Set(['post_process', 'bed_custom_texture', 'bed_custom_model', 'thumbnails', 'thumbnail_size', 'print_host', 'print_host_webui', 'printhost_apikey', 'printhost_cafile', 'printhost_user', 'printhost_password',
  'printhost_port', 'printhost_path', 'printhost_group', 'printhost_ssl_ignore_revoke', 'printhost_authorization_type', 'host_type', 'inherits', 'include']);

export function checkProject(zip: Uint8Array, settings: ReadonlySet<string>, limits: ProjectLimits): { project: Uint8Array; plates: number } {
  const files = unpack(zip, limits), out: Record<string, Uint8Array> = {}, take = (name: string): string => textOf(files.get(name) ?? no());

  /** True when the setting may go on, false when it is left out. */
  const setting = (key: string, value: unknown): boolean => {
    const values = Array.isArray(value) ? value as unknown[] : [value], empty = values.every((v) => typeof v === 'string' && !v.trim());
    if (key.toLowerCase().replace(/[^a-z0-9]/g, '').includes('postprocess') && !empty) return no('starts-programs');
    if (LEADS_OUT.has(key)) return empty ? false : no();
    if (!settings.has(key)) return no();
    for (const v of values) {
      if (typeof v !== 'string') return no();
      // Code for the printer may hold anything: it is only copied. Elsewhere nothing may look like a path or an address, as names of profiles are used to find files.
      // eslint-disable-next-line no-control-regex
      if (!key.endsWith('_gcode') && (NO_NUMBER.test(v) || /[\\\u0000-\u001f]|:\/|\.\.|^\s*\//.test(v) || (/^(filename_format|printer_model)$/.test(key) && v.includes('/')))) return no();
    }
    return true;
  };

  const raw: unknown = (() => { try { return JSON.parse(take(SETTINGS)) as unknown; } catch (e) { if (e instanceof ProjectRefused) throw e; return no(); } })();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return no();
  out[SETTINGS] = Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(raw).filter(([k, v]) => setting(k, v))), null, 4));

  const objects = [...files.keys()].filter((n) => OBJECT.test(n));
  for (const name of objects) readXml(take(name), 'model', MESH_FILE, (n, a) => { if (n === 'metadata' && !ABOUT.has(a.name!)) no(); });
  let items = 0, parts = 0, plates = 0;
  readXml(take('3D/3dmodel.model'), 'model', MAIN_FILE, (n, a) => {
    if (n === 'metadata' && !ABOUT.has(a.name!)) no();
    if (n === 'component' && (!a['p:path']?.startsWith('/') || !objects.includes(a['p:path'].slice(1)))) no();
    if ((n === 'component' && ++parts > limits.parts) || (n === 'item' && ++items > limits.items)) no('too-big');
  });
  readXml(take('Metadata/model_settings.config'), 'config', PARTS_FILE, (n, a) => {
    if (n === 'plate' && ++plates > limits.plates) no('too-big');
    if (n !== 'metadata' || a.face_count !== undefined) return;
    // An empty one that would be left out is refused here: this file goes on as it is.
    if (a.key !== undefined && Object.hasOwn(PART_FORMS, a.key) && !PART_FORMS[a.key]!.test(a.value ?? '')) no();
    if (a.key === undefined || a.value === undefined || (!ABOUT_PARTS.has(a.key) && !setting(a.key, a.value))) no();
  });
  if (!plates || !objects.length) return no();
  if (files.has('Metadata/layer_config_ranges.xml')) readXml(take('Metadata/layer_config_ranges.xml'), 'objects', RANGES_FILE, (n, a, text) => { if (n === 'option' && a.opt_key !== 'extruder' && !setting(a.opt_key ?? '', text)) no(); });
  if (files.has('Metadata/custom_gcode_per_layer.xml')) readXml(take('Metadata/custom_gcode_per_layer.xml'), 'custom_gcodes_per_layer', EVENTS_FILE, () => undefined);
  if (files.has('Metadata/slice_info.config')) readXml(take('Metadata/slice_info.config'), 'config', INFO_FILE, () => undefined);
  for (const name of ['Metadata/layer_heights_profile.txt', 'Metadata/brim_ear_points.txt']) if (files.has(name) && !/^[\w=|;. \-+\n]*$/.test(take(name))) no();

  for (const [name, data] of files) if (!(name in out)) out[name] = data;
  // These three only say which file is which, and the answer is known: written anew, whatever stood in them.
  const model = 'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel', links = (targets: string[]) => Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n${targets.map((t, i) => ` <Relationship Target="/${t}" Id="rel-${i + 1}" Type="${model}"/>\n`).join('')}</Relationships>\n`);
  out['_rels/.rels'] = links(['3D/3dmodel.model']);
  out['3D/_rels/3dmodel.model.rels'] = links(objects);
  out['[Content_Types].xml'] = Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n</Types>\n');
  return { project: zipSync(out, { level: 1 }), plates };
}

/** What the thread is given, and what it answers. */
export interface CheckOrder { charmProject: Uint8Array; settings: string[]; limits: ProjectLimits }
export type CheckAnswer = { project: Uint8Array; plates: number } | { refused: ProjectWord };
const order = isMainThread ? null : workerData as Partial<CheckOrder> | null;
if (order?.charmProject) {
  let answer: CheckAnswer;
  try { answer = checkProject(order.charmProject, new Set(order.settings), order.limits!); } catch (e) { answer = { refused: e instanceof ProjectRefused ? e.word : 'not-a-project' }; }
  parentPort!.postMessage(answer);
}

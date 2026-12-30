/**
 * The print settings that Bambu Studio and OrcaSlicer keep beside the shapes in a 3MF file (W-26d).
 *
 * The file comes from a stranger. This only turns its texts into lists of names and values: sizes and counts are
 * limited, nothing is looked up, opened or run because the file names it, and what a value means is decided by
 * whoever uses it. A text that cannot be read is named in `problems`; the shapes do not depend on it.
 */

export const SLICER_LIMITS = {
  /** Unpacked size of one settings file, bytes. A file with 16 filaments takes about 0.2 MB. */
  fileBytes: 16e6,
  keys: 4000,
  listItems: 20000,
  /** Characters of one value. The longest start-up code seen is under 30,000. */
  text: 200_000,
  objects: 10000,
  parts: 20000,
  plates: 200,
  ranges: 5000,
  events: 5000,
  /** Numbers in the layer heights of one object, and brim ears of one object. */
  layerNumbers: 40000,
  ears: 5000,
} as const;

export type SlicerValue = string | string[];
export type SlicerValues = Map<string, SlicerValue>;

export interface SlicerPart {
  /** "normal_part", "modifier_part", "negative_part", "support_blocker" or "support_enforcer". */
  kind: string;
  settings: SlicerValues;
}
export interface SlicerObject { settings: SlicerValues; parts: Map<string, SlicerPart> }
export interface SlicerPlate { settings: SlicerValues; items: { object: string; instance: number }[] }
export interface SlicerRange { minZ: number; maxZ: number; settings: SlicerValues }
/** Something that happens at a height: a pause, another filament, code of the maker's own. `filament`: the one that prints from there. `message`: shown on the printer. */
export interface SlicerEvent { plate: number; z: number; kind: 'pause' | 'filament' | 'colour' | 'template' | 'code' | 'other'; code: string; filament: number; message: string }

export interface SlicerSettings {
  /** What the file says it was saved with, for example "BambuStudio-02.09.02.65". */
  app: string;
  project: SlicerValues;
  objects: Map<string, SlicerObject>;
  plates: SlicerPlate[];
  /** By place in the build list: 1 is the first object that is placed. */
  ranges: Map<number, SlicerRange[]>;
  events: SlicerEvent[];
  /** Layer heights that follow the shape: height and thickness in turn, mm. By the same number as `ranges`. */
  layers: Map<number, number[]>;
  /** Brim ears placed by hand: x, y, z and radius, mm, from the middle of the object. By the same number. */
  ears: Map<number, [number, number, number, number][]>;
  /** Files in the package that hold more about printing, which are not read. */
  others: ('layer-profile' | 'brim-ears' | 'sliced' | 'prusa')[];
  problems: ('damaged' | 'large')[];
}

const FILES = {
  project: 'metadata/project_settings.config',
  model: 'metadata/model_settings.config',
  ranges: 'metadata/layer_config_ranges.xml',
  events: 'metadata/custom_gcode_per_layer.xml',
  layers: 'metadata/layer_heights_profile.txt',
  ears: 'metadata/brim_ear_points.txt',
} as const;
const READ: ReadonlySet<string> = new Set(Object.values(FILES));

/** Whether a file in the package is one this reader wants. */
export const isSlicerSettingsFile = (path: string): boolean => READ.has(path.toLowerCase());

export function slicerOther(path: string): SlicerSettings['others'][number] | null {
  const p = path.toLowerCase();
  if (/^metadata\/plate_\d+\.gcode$/.test(p)) return 'sliced';
  if (p === 'metadata/slic3r_pe.config' || p === 'metadata/slic3r_pe_model.config') return 'prusa';
  return null;
}

class Damaged extends Error {}

function projectValues(text: string): SlicerValues {
  const out: SlicerValues = new Map();
  let data: unknown;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Damaged(); }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Damaged();
  const entries = Object.entries(data);
  if (entries.length > SLICER_LIMITS.keys) throw new Damaged();
  for (const [k, v] of entries) {
    if (!/^[\w.-]{1,80}$/.test(k)) continue;
    const one = (x: unknown): string | null => (typeof x === 'string' ? x : typeof x === 'number' || typeof x === 'boolean' ? String(x) : null);
    if (Array.isArray(v)) {
      const list = v.map(one);
      if (list.length <= SLICER_LIMITS.listItems && list.every((x): x is string => x !== null)) out.set(k, list);
    } else {
      const x = one(v);
      if (x !== null) out.set(k, x);
    }
  }
  return out;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** Text of an XML file as it was typed: `&#233;` is é. Entities of a file's own stay as they are. */
export const xmlPlain = (s: string): string =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (all, dec: string, hex: string, name: string) => {
    if (name) return NAMED[name.toLowerCase()]!;
    const n = dec ? Number(dec) : parseInt(hex, 16);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });

interface Tag { name: string; end: boolean; closed: boolean; at: Record<string, string>; text: string }

/** The tags of a small XML file, one after another. "<!" is no tag, so a document type or an entity of the file's own ends the reading. A tag that does not end stops the reading, so the time grows with the size only. */
function* tags(xml: string): Generator<Tag> {
  const tag = /<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/y;
  for (let from = xml.indexOf('<'); from >= 0; ) {
    if (xml.startsWith('<!--', from) || xml.startsWith('<?', from)) {
      const stop = xml.startsWith('<?', from) ? '?>' : '-->', to = xml.indexOf(stop, from);
      if (to < 0) throw new Damaged();
      from = xml.indexOf('<', to + stop.length);
      continue;
    }
    tag.lastIndex = from;
    const m = tag.exec(xml);
    if (!m) throw new Damaged();
    const at: Record<string, string> = Object.create(null) as Record<string, string>;
    // One attribute straight after another, never a search: a very long tag must not take longer than its length.
    const attribute = /\s+([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
    for (let a = attribute.exec(m[3]!); a; a = attribute.exec(m[3]!)) at[a[1]!] = xmlPlain(a[2] ?? a[3]!);
    const next = xml.indexOf('<', tag.lastIndex);
    yield { name: m[2]!.toLowerCase(), end: m[1] === '/', closed: m[3]!.trimEnd().endsWith('/'), at, text: xmlPlain(xml.slice(tag.lastIndex, next < 0 ? undefined : next)) };
    from = next;
  }
}

function put(into: SlicerValues, key: string | undefined, value: string | undefined): void {
  if (key === undefined || value === undefined || !/^[\w.-]{1,80}$/.test(key) || into.size >= SLICER_LIMITS.keys) return;
  into.set(key, value);
}

function modelValues(xml: string, out: SlicerSettings): void {
  let object: SlicerObject | null = null, part: SlicerPart | null = null, plate: SlicerPlate | null = null;
  let item: { object: string; instance: number } | null = null, parts = 0;
  for (const t of tags(xml)) {
    if (t.end) {
      if (t.name === 'object') object = part = null;
      else if (t.name === 'part') part = null;
      else if (t.name === 'plate') plate = item = null;
      else if (t.name === 'model_instance') { if (item?.object) plate?.items.push(item); item = null; }
      continue;
    }
    if (t.name === 'object' && t.at.id !== undefined) {
      if (out.objects.size >= SLICER_LIMITS.objects) throw new Damaged();
      out.objects.set(t.at.id, object = { settings: new Map(), parts: new Map() });
      part = null;
      if (t.closed) object = null;
    } else if (t.name === 'part' && object && t.at.id !== undefined) {
      if (++parts > SLICER_LIMITS.parts) throw new Damaged();
      object.parts.set(t.at.id, part = { kind: t.at.subtype ?? 'normal_part', settings: new Map() });
      if (t.closed) part = null;
    } else if (t.name === 'plate') {
      if (out.plates.length >= SLICER_LIMITS.plates) throw new Damaged();
      out.plates.push(plate = { settings: new Map(), items: [] });
    } else if (t.name === 'model_instance' && plate) item = { object: '', instance: 0 };
    else if (t.name === 'metadata') {
      const { key, value } = t.at;
      if (item) {
        if (key === 'object_id') item.object = value ?? '';
        else if (key === 'instance_id') item.instance = Number(value) || 0;
      } else put((part ?? object ?? plate)?.settings ?? new Map(), key, value);
    }
  }
}

function rangeValues(xml: string, out: SlicerSettings): void {
  let list: SlicerRange[] | null = null, range: SlicerRange | null = null, count = 0;
  for (const t of tags(xml)) {
    if (t.name === 'object') {
      list = null;
      const n = Number(t.at.id);
      if (!t.end && Number.isInteger(n) && n > 0) out.ranges.set(n, list = []);
    } else if (t.name === 'range') {
      range = null;
      const minZ = Number(t.at.min_z), maxZ = Number(t.at.max_z);
      if (t.end || !list || !Number.isFinite(minZ) || !Number.isFinite(maxZ)) continue;
      if (++count > SLICER_LIMITS.ranges) throw new Damaged();
      list.push(range = { minZ, maxZ, settings: new Map() });
    } else if (t.name === 'option' && !t.end && range) put(range.settings, t.at.opt_key, t.text.trim());
  }
}

const EVENTS: Record<string, SlicerEvent['kind']> = { '0': 'colour', '1': 'pause', '2': 'filament', '3': 'template', '4': 'code' };
function eventValues(xml: string, out: SlicerSettings): void {
  let plate = 1;
  for (const t of tags(xml)) {
    if (t.end) continue;
    if (t.name === 'plate_info') plate = Number(t.at.id) || 1;
    else if (t.name === 'layer') {
      const z = Number(t.at.top_z);
      if (!Number.isFinite(z)) continue;
      if (out.events.length >= SLICER_LIMITS.events) throw new Damaged();
      const kind = EVENTS[t.at.type ?? ''] ?? 'other';
      const filament = Number(t.at.extruder);
      out.events.push({ plate, z, kind, code: kind === 'filament' || kind === 'colour' ? '' : t.at.gcode || t.at.extra || '', filament: Number.isInteger(filament) && filament > 0 ? filament : 0, message: kind === 'pause' ? t.at.extra ?? '' : '' });
    }
  }
}

/** Lines of the form "object_id=1|…": the numbers after the bar, by object. Anything that is not a number is damage. */
function numbersByObject(text: string, between: RegExp, most: number): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('brim_points_format_version')) continue;
    const m = /^object_id=(\d{1,6})\|/.exec(line);
    if (!m) throw new Damaged();
    const list = line.slice(m[0].length).trim().split(between, most + 2).filter(Boolean).map(Number);
    if (list.length > most || !list.every((n) => Number.isFinite(n) && Math.abs(n) < 100_000)) throw new Damaged();
    if (list.length) out.set(Number(m[1]), list);
  }
  return out;
}

/** Heights only climb, each layer has a thickness, and the numbers come in pairs. */
function layerValues(text: string, out: SlicerSettings): void {
  for (const [id, list] of numbersByObject(text, /;/, SLICER_LIMITS.layerNumbers)) {
    if (list.length < 4 || list.length % 2 || list.some((n, i) => (i % 2 ? n <= 0 : n < (list[i - 2] ?? 0)))) throw new Damaged();
    out.layers.set(id, list);
  }
}

/** Version 1 only. An older file measures the points in another way. */
function earValues(text: string, out: SlicerSettings): void {
  if (!/^brim_points_format_version=1\r?\n/.test(text)) { if (text.trim()) out.others.push('brim-ears'); return; }
  for (const [id, list] of numbersByObject(text, /\s+/, SLICER_LIMITS.ears * 5)) {
    if (list.length % 5) throw new Damaged();
    const ears: [number, number, number, number][] = [];
    for (let i = 0; i < list.length; i += 5) if (list[i + 3]! > 0) ears.push([list[i]!, list[i + 1]!, list[i + 2]!, list[i + 3]!]);
    out.ears.set(id, ears);
  }
}

/**
 * Reads what the package says about printing. `files`: the unpacked settings files (`isSlicerSettingsFile`), by
 * path. `others`: the paths of everything in the package. Null when it says nothing about printing.
 */
export function readSlicerSettings(files: ReadonlyMap<string, Uint8Array | 'large'>, others: Iterable<string>, app = ''): SlicerSettings | null {
  const out: SlicerSettings = { app: app.slice(0, 100), project: new Map(), objects: new Map(), plates: [], ranges: new Map(), events: [], layers: new Map(), ears: new Map(), others: [], problems: [] };
  const problem = (p: SlicerSettings['problems'][number]) => { if (!out.problems.includes(p)) out.problems.push(p); };
  for (const path of others) {
    const o = slicerOther(path);
    if (o && !out.others.includes(o)) out.others.push(o);
  }
  const byPath = new Map([...files].map(([path, bytes]) => [path.toLowerCase(), bytes]));
  const read = (path: string, use: (text: string) => void, undo: () => void) => {
    const bytes = byPath.get(path);
    if (!bytes) return;
    if (bytes === 'large' || bytes.length > SLICER_LIMITS.fileBytes) return problem('large');
    try {
      use(new TextDecoder().decode(bytes));
    } catch (e) {
      // RangeError: a single tag too long for the text matcher.
      if (!(e instanceof Damaged || e instanceof RangeError)) throw e;
      problem('damaged');
      // Half a file could turn "supports for this part" into something nobody chose.
      undo();
    }
  };
  read(FILES.project, (t) => { out.project = projectValues(t); }, () => out.project.clear());
  read(FILES.model, (t) => modelValues(t, out), () => { out.objects.clear(); out.plates.length = 0; });
  read(FILES.ranges, (t) => rangeValues(t, out), () => out.ranges.clear());
  read(FILES.events, (t) => eventValues(t, out), () => { out.events.length = 0; });
  // These two are named for what they are when they cannot be read.
  read(FILES.layers, (t) => layerValues(t, out), () => { out.layers.clear(); out.others.push('layer-profile'); });
  read(FILES.ears, (t) => earValues(t, out), () => { out.ears.clear(); out.others.push('brim-ears'); });
  const said = out.layers.size || out.ears.size || out.project.size || out.objects.size || out.plates.length || out.ranges.size || out.events.length || out.others.length || out.problems.length;
  return said ? out : null;
}

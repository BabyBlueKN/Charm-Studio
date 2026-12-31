import { validateImported } from './imported';
import { triangles } from './mesh';
import { holesOf, soundHoles } from './meshHoles';
import { soundZones } from './solidZones';
import { isFitting } from './fittings';
import { validateMechanical } from './mechParts';
import type { HardwareHole } from './mechanical';
import { validateMeshTexts } from './modelText';
import { CadError, newId } from '@charm-studio/core';
import { primitiveDefs, validatePrimitiveParams } from './primitives';
import { validateProfile } from './profile';
import { fitCoupon, fitTestSteps, INSERT_SIZES, isLockPart, stampDefaults } from '@charm-studio/defaults';
import { defaultHandleSettings, validateCutterSettings, validateHandleSettings, validateStampArtwork, validateStampSettings } from './stamp';
import { CURRENT_SCHEMA_VERSION, hasFixedPrintPart, rootOf } from './project';
import { keepSoundMemories, withMemories } from './remembers';
import { schema4BackingSettings, validateTextNotes, validateTextSpec } from './text';
import { defaultOptimisation, defaultPrintingSettings, validateFilePart, validatePrintingSettings, type PrintingSettings } from './printing';
import { brimFixed, fixedPrintPart, type MeshNode, type NodeId, type PrimitiveKind, type Project, type SceneNode } from './types';
import { hasOverhangChamfer, validateFeatures, validateLoftSections, validateSketchData, validateSketchOperation } from './features';

export const FILE_FORMAT = 'charm-studio-project';
/** Files saved before the rename to Charm Studio (v1.0.0 and earlier) still open. */
export const LEGACY_FILE_FORMATS: readonly string[] = ['web-cad-project'];
export const FILE_EXTENSION = '.wcad';
/**
 * The longest text of a design. A browser holds 536,870,888 characters in one text at most, and this leaves a little room below that. Four
 * million unshared triangles need 256 million. Saving looks at it as well as opening: nothing that was saved may be a file that is refused.
 */
export const MAX_PROJECT_CHARS = 500 * 1024 * 1024;
const megabytes = (chars: number): number => Math.round(chars / 2 ** 20);
export const tooLargeToSave = (chars: number): CadError => new CadError(
  `This design is too large to save: about ${Math.max(megabytes(chars), megabytes(MAX_PROJECT_CHARS) + 1)} MB, and the most is ${megabytes(MAX_PROJECT_CHARS)} MB. Take out parts that you do not need, or use a model with less detail, then save again. What was saved before is still there.`, 'project/too-large');
/** The long texts alone: known without writing anything, so a design that is far too large is refused at once. */
export function longTexts(p: Project): number {
  let sum = 0;
  for (const n of Object.values(p.nodes)) if (n.kind === 'mesh') sum += n.positions.length + n.indices.length + (n.paint?.of.length ?? 0);
  return sum;
}
/** Throws the words for it when a design is surely too large to save. Takes no time. */
export function checkLength(p: Project): number {
  const long = longTexts(p);
  if (long > MAX_PROJECT_CHARS) throw tooLargeToSave(long);
  return long;
}

export interface ProjectFile {
  format: typeof FILE_FORMAT;
  schemaVersion: number;
  app: { name: string; version: string };
  project: Project;
}

/**
 * Schema 36 records reflections of text pieces. Schema 35 only added screw posts, knobs, hinges and seats for bearings, 34 gears, 33 mechanical parts and threaded holes, 32 holes for hardware, 31 the materials of an opened file (`types`), 30 texts on models, and 29 two things that a design may remember. A design
 * without them is written as the version it also is, so an app from before can still open it.
 */
/** Whether it has a hole that schema 32 did not know: with a thread, or for more than M6. */
function threaded(n: SceneNode): boolean {
  const late = (h: HardwareHole): boolean => h.type === 'threaded' || !(INSERT_SIZES as readonly string[]).includes(h.size);
  return !!n.features?.some((f) => f.kind === 'hardware' && late(f)) || (n.kind === 'mesh' && (holesOf(n).some(late) || !!n.texts?.plain.was?.some(threaded)));
}
/** Whether it has a seat for a bearing, which schema 34 did not know. */
function seats(n: SceneNode): boolean {
  return !!n.features?.some((f) => f.kind === 'hardware' && f.type === 'bearing') || (n.kind === 'mesh' && (holesOf(n).some((h) => h.type === 'bearing') || !!n.texts?.plain.was?.some(seats)));
}
/** Whether it keeps solid places of holes it had. */
const keepsSolid = (n: SceneNode): boolean => n.kind === 'mesh' && (!!n.solid || !!n.texts?.plain.was?.some(keepsSolid));
function leastVersion(p: Project, memories: boolean): number {
  const nodes = Object.values(p.nodes), bored = (n: SceneNode): boolean => !!n.features?.some((f) => f.kind === 'hardware') || (n.kind === 'mesh' && (!!n.holes || !!n.texts?.plain.was?.some(bored)));
  if (nodes.some(n => n.kind === 'stamp' && n.artwork.design?.entities.some(e => e.source?.mirrored))) return 36;
  if (nodes.some((n) => (n.kind === 'mechanical' && isFitting(n.part)) || seats(n) || keepsSolid(n))) return 35;
  if (nodes.some((n) => n.kind === 'mechanical' && n.part.type === 'gear')) return 34;
  if (nodes.some((n) => n.kind === 'mechanical' || threaded(n))) return 33;
  if (nodes.some(bored)) return 32;
  if (p.printing.fromFile?.types || nodes.some((n) => n.filePrint?.types)) return 31;
  return nodes.some((n) => n.kind === 'mesh' && n.texts) ? 30 : memories ? 29 : 28;
}

function fileOf(project: Project, appVersion: string): ProjectFile {
  const { project: now, any } = withMemories(project);
  const schemaVersion = project.schemaVersion === CURRENT_SCHEMA_VERSION ? leastVersion(project, any) : project.schemaVersion;
  return {
    format: FILE_FORMAT,
    schemaVersion,
    app: { name: 'Charm Studio', version: appVersion },
    project: { ...now, schemaVersion },
  };
}

/** Throws a CadError with a readable message when it is more than `parseProject` opens. Call it before anything that was kept is replaced. */
export function serializeProject(project: Project, appVersion = '0.1.0'): string {
  const long = checkLength(project), file = fileOf(project, appVersion);
  let text: string;
  try {
    text = JSON.stringify(file, null, 2);
  } catch (e) {
    // More than the browser holds in one text.
    if (e instanceof RangeError) throw tooLargeToSave(long);
    throw e;
  }
  if (text.length > MAX_PROJECT_CHARS) throw tooLargeToSave(text.length);
  return text;
}

/** One long text of a model in a design. Its node stands for it: what is known about the text can be kept beside that. */
export interface LongText { node: MeshNode; field: 'positions' | 'indices' | 'paint'; text: string }
export const longTextOf = (node: MeshNode, field: LongText['field']): string => (field === 'paint' ? node.paint?.of ?? '' : node[field]);
/**
 * What `serializeProject` writes, in pieces, with the long texts of models apart (those from `longer` characters on). Put together, each long
 * one as `JSON.stringify` of its text, it is the same to the last character. So a large design is written without going through all of it.
 */
export function projectPieces(project: Project, longer = 1_000_000, appVersion = '0.1.0'): (string | LongText)[] {
  checkLength(project);
  const file = fileOf(project, appVersion), long: LongText[] = [], nodes = { ...file.project.nodes }, sign = `${newId()}${newId()}`;
  const apart = (node: MeshNode, field: LongText['field']): string => {
    const text = longTextOf(node, field);
    return text.length < longer ? text : `${sign}${long.push({ node, field, text }) - 1}.`;
  };
  for (const [id, n] of Object.entries(nodes)) {
    if (n.kind === 'mesh') nodes[id] = { ...n, positions: apart(n, 'positions'), indices: apart(n, 'indices'), ...(n.paint && { paint: { ...n.paint, of: apart(n, 'paint') } }) };
  }
  // Every second one is the number of a long text.
  return JSON.stringify({ ...file, project: { ...file.project, nodes } }, null, 2).split(new RegExp(`"${sign}(\\d+)\\."`)).map((s, i) => (i % 2 ? long[Number(s)]! : s));
}

type Migration = (raw: Record<string, unknown>) => Record<string, unknown>;

/**
 * migrations[n] upgrades a raw project object from schema n to n + 1.
 * Schema 0 was a pre-release layout without `settings` and with `scale` in transforms.
 */
/**
 * Schema 0 stored a per-node scale. Its magnitude is folded into the primitive's parameters so
 * the geometry is preserved exactly; its sign becomes a mirror flag. Scales the current model
 * cannot represent exactly (e.g. an elliptical tube or a scaled group) are rejected with a
 * readable message instead of being silently dropped.
 */
function migrateScale(n: Record<string, unknown>, scale: number[]): void {
  const [sx, sy, sz] = scale.map((v) => Math.abs(v)) as [number, number, number];
  const same = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
  if (same(sx, 1) && same(sy, 1) && same(sz, 1)) return;
  if (!(sx > 0 && sy > 0 && sz > 0)) fail(`node ${String(n.id)} has a zero scale`);
  const name = String(n.name ?? n.id);
  const unsupported = (why: string): never =>
    fail(`"${name}" uses a legacy scale (${sx}, ${sy}, ${sz}) that ${why}. Open it in the version that created it and apply the scale first.`);
  if (n.kind !== 'primitive') unsupported('cannot be kept on a group');
  const p = n.params as Record<string, number> | undefined;
  if (!isObj(p)) return; // validation reports the missing params
  const mul = (k: string, f: number) => {
    if (isNum(p[k])) p[k] = p[k] * f;
  };
  switch (n.primitive) {
    case 'box': case 'cylinder': case 'sphere': case 'pyramid': case 'wedge':
      mul('width', sx); mul('depth', sy); mul('height', sz);
      break;
    case 'roundedBox':
      if (!same(sx, sy)) unsupported('would make the corners elliptical');
      mul('width', sx); mul('depth', sy); mul('height', sz); mul('radius', sx);
      break;
    case 'tube':
      if (!same(sx, sy)) unsupported('would make the tube elliptical');
      mul('diameter', sx); mul('wall', sx); mul('height', sz);
      break;
    case 'cone':
      if (!same(sx, sy)) unsupported('would make the cone elliptical');
      mul('bottomDiameter', sx); mul('topDiameter', sx); mul('height', sz);
      break;
    case 'polygon':
      if (!same(sx, sy)) unsupported('would distort the polygon');
      mul('diameter', sx); mul('height', sz);
      break;
    case 'torus':
      if (!same(sx, sy) || !same(sx, sz)) unsupported('would make the torus section elliptical');
      mul('majorRadius', sx); mul('minorRadius', sx);
      break;
    default:
      unsupported('is not supported for this shape');
  }
}

export const migrations: Record<number, Migration> = {
  0: (raw) => {
    const nodes = (raw.nodes ?? {}) as Record<string, Record<string, unknown>>;
    for (const n of Object.values(nodes)) {
      const t = (n.transform ?? {}) as Record<string, unknown>;
      const scale = (t.scale as number[] | undefined) ?? [1, 1, 1];
      if (!isVec3(scale)) fail(`node ${String(n.id)} scale invalid`);
      t.mirror = [scale[0]! < 0, scale[1]! < 0, scale[2]! < 0];
      migrateScale(n, scale);
      delete t.scale;
      n.transform = t;
    }
    return {
      ...raw,
      schemaVersion: 1,
      settings: raw.settings ?? { snapMm: 1, rotationSnapDeg: 15, snapEnabled: true, workplane: null },
    };
  },
  // Schema 2 only adds a node kind; existing schema-1 content is unchanged.
  1: (raw) => ({ ...raw, schemaVersion: 2 }),
  // New node kinds only; existing nodes are unchanged.
  2: (raw) => ({ ...raw, schemaVersion: 3 }),
  // Schema 4: text nodes (new kind); stamps gain backing-shape settings (default: follows the
  // design, as in schema 3) and a text field (null for artwork stamps).
  3: (raw) => {
    const nodes = (raw.nodes ?? {}) as Record<string, Record<string, unknown>>;
    for (const n of Object.values(nodes)) {
      if (n.kind !== 'stamp') continue;
      const s = n.settings as Record<string, unknown> | undefined;
      const a = n.artwork as Record<string, unknown> | undefined;
      if (s && s.backing === undefined) s.backing = schema4BackingSettings();
      if (a && a.text === undefined) a.text = null;
    }
    return { ...raw, schemaVersion: 4 };
  },
  // Schema 5: printer, filaments and plates. Older projects had none: no printer chosen, no
  // filament list, one plate.
  4: (raw) => ({ ...raw, printing: raw.printing ?? defaultPrintingSettings(), schemaVersion: 5 }),
  // Schema 6: print optimisation strategy. Older projects get the default (Intelligent Cookie Cutter).
  5: (raw) => {
    const printing = raw.printing as Record<string, unknown> | undefined;
    return { ...raw, printing: printing ? { ...printing, optimisation: printing.optimisation ?? defaultOptimisation() } : printing, schemaVersion: 6 };
  },
  // Schema 7: sketch, loft and sweep nodes and per-object feature lists (new, optional). Existing
  // content is unchanged.
  6: (raw) => ({ ...raw, schemaVersion: 7 }),
  // Schema 8: chamfered handle socket with a locating pin, and the fin handle (owner's V3 design).
  // Existing parts keep exactly the geometry they had: vertical recess walls, no pin, knob handle,
  // square base edges, no pin hole. Only new cookie sets get the V3 defaults.
  7: (raw) => {
    const nodes = (raw.nodes ?? {}) as Record<string, Record<string, unknown>>;
    const h = defaultHandleSettings('legacy');
    for (const n of Object.values(nodes)) {
      const s = n.settings as Record<string, unknown> | undefined;
      if (!s) continue;
      if (n.kind === 'stamp') {
        const r = s.recess as Record<string, unknown> | undefined;
        if (r && r.chamferDeg === undefined) {
          r.straightMm = r.depthMm;
          r.chamferDeg = 0;
          r.pin = { ...stampDefaults.handleRecess.pin, enabled: false };
        }
      } else if (n.kind === 'handle' && s.style === undefined) {
        s.style = 'knob';
        s.baseStraightMm = s.baseThicknessMm;
        s.baseChamferDeg = 0;
        s.pinHole = { ...h.pinHole, enabled: false };
        s.fin = { ...h.fin };
      }
    }
    return { ...raw, schemaVersion: 8 };
  },
  8: (raw) => {
    const nodes = (raw.nodes ?? {}) as Record<string, Record<string, unknown>>;
    for (const node of Object.values(nodes)) {
      if (node && ['stamp', 'cutter', 'handle'].includes(String(node.kind)) && node.settings && typeof node.settings === 'object')
        Object.assign(node.settings, { standard: 'legacy' });
    }
    return { ...raw, schemaVersion: 9 };
  },
  // R23.5 adds a cutter profile. Existing parts already carry explicit settings.
  9: (raw) => ({ ...raw, schemaVersion: 10 }),
  // V6 adds an explicit attachment revision. Existing parts retain all dimensions.
  10: (raw) => ({ ...raw, schemaVersion: 11 }),
  // V6.1 TwistLock becomes the default for new sets. Saved V6.0 parts keep 'V6.0' and rebuild the V6.0 solids.
  11: (raw) => ({ ...raw, schemaVersion: 12 }),
  // V7 WedgeLock becomes the default for new sets. Saved V6.0 and V6.1 parts keep their revision and rebuild their solids.
  12: (raw) => ({ ...raw, schemaVersion: 13 }),
  // Stamps may carry an editable design (StampArtwork.design). Saved stamps have none and keep their outlines exactly.
  13: (raw) => ({ ...raw, schemaVersion: 14 }),
  // V7.1 WedgeLock (glued in) becomes the default for new sets. Saved V7 parts keep 'V7' and rebuild the V7 solids.
  14: (raw) => ({ ...raw, schemaVersion: 15 }),
  // Locks: `duoLock` on a stamp, `keepLockHoles` on a cutter, and the 'lockPart' node kind. Saved sets have none.
  15: (raw) => ({ ...raw, schemaVersion: 16 }),
  // Stamps and cutters on plates of their own (`printing.apart`). Saved designs keep all parts together.
  16: (raw) => ({ ...raw, schemaVersion: 17 }),
  // Pieces of a part that was cut in two (`cut` on a group). Saved designs have none.
  17: (raw) => ({ ...raw, schemaVersion: 18 }),
  // Imported triangle parts. Existing shapes retain their dimensions.
  18: (raw) => ({ ...raw, schemaVersion: 19 }),
  // No support field in older projects. Its absence means Off.
  19: (raw) => ({ ...raw, schemaVersion: 20 }),
  // Existing meshes have no paint. Their original geometry and filament stay unchanged.
  20: (raw) => ({ ...raw, schemaVersion: 21 }),
  // No brim or seam choice in older projects: the slicer decides, as before.
  21: (raw) => ({ ...raw, schemaVersion: 22 }),
  // No ironing choice in older projects: the slicer decides, as before.
  22: (raw) => ({ ...raw, schemaVersion: 23 }),
  // Fit records and receiver cuts are optional. No historical fits are inferred.
  23: (raw) => ({ ...raw, schemaVersion: 24 }),
  // Teardrop holes and the overhang chamfer (W-62c) are new choices. Saved parts keep their shapes and edges.
  24: (raw) => ({ ...raw, schemaVersion: 25 }),
  // Exact solids opened from STEP files ('imported', W-26b). Older projects have none and stay as they are.
  25: (raw) => ({ ...raw, schemaVersion: 26 }),
  // Print settings from an opened 3MF (`printing.fromFile`, `filePrint`, W-26d). Older projects have none.
  26: (raw) => ({ ...raw, schemaVersion: 27 }),
  // More of an opened 3MF: painting, helper shapes, what happens at a height, plates (W-26e). Older projects have none.
  27: (raw) => ({ ...raw, schemaVersion: 28 }),
  // The drawing of a drawn cookie (`artwork.drawing`, W-63) and what Ungroup took apart (`design.ungrouped`, W-68). Older projects remember neither.
  28: (raw) => ({ ...raw, schemaVersion: 29 }),
  // Texts on the surface of a model (`texts` on a mesh). Older projects have none.
  29: (raw) => ({ ...raw, schemaVersion: 30 }),
  // The materials of an opened file, to notice when one is changed (`fromFile.types`, `filePrint.types`, W-65). Older projects never said, so nothing is made up for them.
  30: (raw) => ({ ...raw, schemaVersion: 31 }),
  // Holes for hardware: a feature of an exact part, or `holes` on a mesh (W-86). Older projects have none.
  31: (raw) => ({ ...raw, schemaVersion: 32 }),
  // Schema 33 added mechanical parts, holes with a thread and holes from M8 up; a design from before has none.
  32: (raw) => ({ ...raw, schemaVersion: 33 }),
  // Schema 34 added gears.
  33: (raw) => ({ ...raw, schemaVersion: 34 }),
  // Schema 35 added screw posts, knobs, hinges and seats for bearings.
  34: (raw) => ({ ...raw, schemaVersion: 35 }),
  // Older designs have no record of text reflections. Keep the previous reading.
  35: (raw) => ({ ...raw, schemaVersion: 36 }),
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every(isNum);
const isStr = (v: unknown, max = 1000): v is string => typeof v === 'string' && v.length <= max;

function fail(msg: string): never {
  throw new CadError(`Invalid project file: ${msg}`, 'project/invalid');
}

/** Whether a part that a text keeps beside it, the part first, could stand in a project. */
function soundPart(project: Project, was: SceneNode[]): boolean {
  try {
    if (was.some((n) => n.kind === 'mesh' && n.texts)) return false;
    const nodes = Object.fromEntries(was.map((n) => [n.id, { ...n, filamentId: null }]));
    validateProject({ ...project, nodes, rootIds: [was[0]!.id], fitResults: undefined, printing: defaultPrintingSettings() });
    return Object.keys(nodes).length === was.length;
  } catch { return false; }
}

/** Structural validation. Never trusts input shape; rejects anything unexpected. */
export function validateProject(raw: unknown): Project {
  if (!isObj(raw)) fail('project is not an object');
  if (raw.schemaVersion !== CURRENT_SCHEMA_VERSION) fail('unexpected schema version');
  if (!isStr(raw.id, 100) || !isStr(raw.name, 200)) fail('missing id or name');
  if (raw.units !== 'mm') fail('units must be mm');
  if (raw.fitResults !== undefined) {
    if (!Array.isArray(raw.fitResults)) fail('Invalid fit results');
    for (const r of raw.fitResults) {
      if (!isObj(r) || ![r.printer, r.filament, r.colour].every(v => isStr(v, 100) && v.trim()) ||
          !isNum(r.step) || !fitTestSteps.includes(r.step) || !isStr(r.date, 10) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !Number.isFinite(Date.parse(r.date)) ||
          new Date(r.date).toISOString().slice(0, 10) !== r.date) fail('Invalid fit result');
    }
  }
  if (!isObj(raw.nodes)) fail('nodes missing');
  if (!Array.isArray(raw.rootIds)) fail('rootIds missing');
  const nodes = raw.nodes as Record<string, unknown>;
  const ids = Object.keys(nodes);
  if (ids.length > 100000) fail('too many nodes');
  for (const id of ids) {
    const n = nodes[id];
    if (!isObj(n)) fail(`node ${id} is not an object`);
    if (n.id !== id) fail(`node id mismatch for ${id}`);
    if (!isStr(n.name, 200)) fail(`node ${id} has an invalid name`);
    if (n.parentId !== null && !(isStr(n.parentId, 100) && n.parentId in nodes)) fail(`node ${id} has an invalid parent`);
    if (typeof n.visible !== 'boolean' || typeof n.locked !== 'boolean') fail(`node ${id} flags invalid`);
    if (n.role !== 'solid' && n.role !== 'hole') fail(`node ${id} role invalid`);
    if (!isStr(n.color, 7) || !/^#[0-9a-fA-F]{6}$/.test(n.color)) fail(`node ${id} color invalid`);
    if (n.filamentId !== undefined && n.filamentId !== null && !isStr(n.filamentId, 64)) fail(`node ${id} filament invalid`);
    const t = n.transform;
    if (!isObj(t) || !isVec3(t.position) || !isVec3(t.rotation)) fail(`node ${id} transform invalid`);
    if (!Array.isArray(t.mirror) || t.mirror.length !== 3 || !t.mirror.every((b) => typeof b === 'boolean'))
      fail(`node ${id} mirror invalid`);
    const ferr = validateFeatures(n.features);
    if (ferr) fail(`node ${id}: ${ferr}`);
    if (n.fitStep !== undefined && (n.kind !== 'primitive' || n.primitive !== 'box' ||
        !isNum(n.fitStep) || !fitTestSteps.includes(n.fitStep) || !isObj(n.params) ||
        n.params.width !== fitCoupon.width || n.params.depth !== fitCoupon.depth || n.params.height !== fitCoupon.height)) fail('Invalid fit ring');
    if (n.kind === 'primitive') {
      if (!isStr(n.primitive, 40) || !(n.primitive in primitiveDefs)) fail(`node ${id} unknown primitive`);
      if (!isObj(n.params)) fail(`node ${id} params missing`);
      const params = n.params as Record<string, unknown>;
      for (const v of Object.values(params)) if (!isNum(v)) fail(`node ${id} has a non-numeric parameter`);
      const err = validatePrimitiveParams(n.primitive as PrimitiveKind, params as Record<string, number>);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'mesh') {
      if (n.parentId !== null) fail('Imported meshes must be top-level parts');
      try { triangles(n as unknown as SceneNode & { kind: 'mesh' }); } catch { fail('Invalid mesh triangles'); }
    } else if (n.kind === 'imported') {
      const err = validateImported(n);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'profile') {
      const err = validateProfile(n.regions, n.height);
      if (err) fail(`node ${id}: ${err}`);
      const src = n.source;
      if (src !== null && !(isObj(src) && (src.kind === 'png' || src.kind === 'svg') && isStr(src.fileName, 260))) fail(`node ${id} source invalid`);
    } else if (n.kind === 'stamp') {
      const err = validateStampArtwork(n.artwork) ?? validateStampSettings(n.settings);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'text') {
      const err =
        validateTextSpec(n.text) ??
        (Array.isArray(n.regions) && n.regions.length === 0 ? null : validateProfile(n.regions, 1)) ??
        (isNum(n.heightMm) && n.heightMm > 0 && n.heightMm <= 1000 ? null : 'Text height must be between 0 and 1000 mm') ??
        validateTextNotes(n.notes);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'cutter') {
      if (n.stampId !== null && !isStr(n.stampId, 100)) fail(`node ${id} stamp reference invalid`);
      const err = validateCutterSettings(n.settings);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'handle') {
      if (n.stampId !== undefined && !isStr(n.stampId, 100)) fail(`node ${id} stamp reference invalid`);
      const err = validateHandleSettings(n.settings);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'lockPart') {
      if (!isLockPart(n.part)) fail(`node ${id} unknown lock part`);
    } else if (n.kind === 'sketch') {
      const err = validateSketchData(n.sketch) ?? validateSketchOperation(n.operation);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'loft') {
      const err = validateLoftSections(n.sections, n.ruled);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'sweep') {
      const err = validateSketchData(n.profile) ?? validateSketchData(n.path);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'mechanical') {
      const err = validateMechanical(n.part);
      if (err) fail(`node ${id}: ${err}`);
    } else if (n.kind === 'group') {
      if (n.op !== 'union' && n.op !== 'intersect') fail(`group ${id} op invalid`);
      if (!Array.isArray(n.childIds) || !n.childIds.every((c) => isStr(c, 100) && c in nodes)) fail(`group ${id} children invalid`);
      if (n.cut !== undefined && !isStr(n.cut, 100)) fail(`group ${id} cut invalid`);
    } else {
      fail(`node ${id} has unknown kind`);
    }
  }
  // Tree consistency: each node appears exactly once, parents agree, no cycles.
  const seen = new Set<NodeId>();
  const visit = (id: NodeId, parent: NodeId | null, depth: number) => {
    if (depth > 256) fail('hierarchy too deep');
    if (seen.has(id)) fail(`node ${id} appears more than once`);
    seen.add(id);
    const n = nodes[id] as unknown as SceneNode;
    if (n.parentId !== parent) fail(`node ${id} parent mismatch`);
    if (n.kind === 'group') for (const c of n.childIds) visit(c, id, depth + 1);
  };
  for (const r of raw.rootIds as unknown[]) {
    if (!isStr(r, 100) || !(r in nodes)) fail('rootIds reference a missing node');
    visit(r, null, 0);
  }
  if (seen.size !== ids.length) fail('orphan nodes found');
  const s = raw.settings;
  if (!isObj(s) || !isNum(s.snapMm) || s.snapMm <= 0 || !isNum(s.rotationSnapDeg) || typeof s.snapEnabled !== 'boolean')
    fail('settings invalid');
  if (s.workplane !== null) {
    const w = s.workplane;
    if (!isObj(w) || !isVec3(w.origin) || !isVec3(w.normal) || !isVec3(w.xDir)) fail('workplane invalid');
  }
  const printErr = validatePrintingSettings(raw.printing);
  if (printErr) fail(printErr);
  const slots = new Set((raw.printing as PrintingSettings).filaments.map((f) => f.id));
  for (const id of ids) {
    const node = nodes[id] as SceneNode;
    if (node.brim !== undefined && (!['none', 'ears', 'full'].includes(node.brim) || brimFixed(node.kind))) fail('Invalid part brim');
    if (node.ironing !== undefined && !['off', 'topmost', 'top'].includes(node.ironing)) fail('Invalid part ironing');
    if (node.seam !== undefined && !['aligned', 'nearest', 'back', 'random'].includes(node.seam)) fail('Invalid part seam');
    if (node.support !== undefined && (!['off', 'normal', 'tree'].includes(node.support) || (fixedPrintPart(node.kind) && node.support !== 'off'))) fail('Invalid part support');
    if (node.filePrint !== undefined) {
      const e = validateFilePart(node.filePrint);
      if (e || fixedPrintPart(node.kind) || (node.filePrint.marks && node.kind !== 'mesh')) fail(e ?? 'Settings from a file on a cookie part');
    }
    // Cookie parts keep the standard's shape: no overhang chamfer on them or anywhere in a
    // top-level group that holds one, the same rule as the commands (schema 25).
    if (hasOverhangChamfer(node.features) && hasFixedPrintPart(raw as unknown as Project, rootOf(raw as unknown as Project, id)))
      fail('Invalid overhang chamfer');
    if (node.kind === 'mesh' && node.paint !== undefined) {
      const paint = node.paint;
      if (!paint || !Array.isArray(paint.colours) || !paint.colours.length || paint.colours.length > 16 ||
          paint.colours.some(c => !c || typeof c.hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(c.hex) ||
            (c.near !== undefined && (typeof c.near !== 'string' || !/^#[0-9a-f]{6}$/i.test(c.near))) ||
            (c.filamentId !== null && !slots.has(c.filamentId))) ||
          typeof paint.of !== 'string' || paint.of.length !== node.indices.length / 16 ||
          new RegExp('[^' + '0123456789abcdef'.slice(0, paint.colours.length) + ']').test(paint.of)) fail('Invalid mesh paint');
    }
    if (node.kind === 'mesh' && node.texts !== undefined) {
      const e = validateMeshTexts(node, (was) => soundPart(raw as unknown as Project, was));
      if (e) fail(e);
    }
    // A mesh whose triangles were changed since can say things that fit no more: the model is whole without them.
    if (node.kind === 'mesh' && node.holes !== undefined && !soundHoles(node)) delete node.holes;
    if (node.kind === 'mesh' && node.solid !== undefined && !soundZones(node.solid)) delete node.solid;
    const f = (nodes[id] as { filamentId?: unknown }).filamentId;
    if (typeof f === 'string' && !slots.has(f)) fail(`node ${id} refers to a missing filament`);
  }
  if (!isStr(raw.createdAt, 64) || !isStr(raw.modifiedAt, 64)) fail('timestamps invalid');
  return raw as unknown as Project;
}

/** Parse, migrate and validate a project file. Throws CadError with a readable message. */
export function parseProject(text: string): Project {
  if (text.length > MAX_PROJECT_CHARS) throw new CadError(`This design is too large to open: ${megabytes(text.length)} MB, and the most is ${megabytes(MAX_PROJECT_CHARS)} MB.`, 'project/too-large');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new CadError('Project file is not valid JSON', 'project/json');
  }
  if (!isObj(data) || (data.format !== FILE_FORMAT && !LEGACY_FILE_FORMATS.includes(data.format as string))) throw new CadError('Not a Charm Studio project file', 'project/format');
  let version = data.schemaVersion;
  if (!isNum(version) || !Number.isInteger(version) || version < 0) throw new CadError('Unknown project version', 'project/version');
  if (version > CURRENT_SCHEMA_VERSION)
    throw new CadError(
      `This project was saved by a newer version (schema ${version}). Please update the app.`,
      'project/newer',
    );
  if (!isObj(data.project)) fail('project missing');
  // Just read, so it belongs to nobody else: it is changed in place, and a large one is not held twice.
  let raw = data.project as Record<string, unknown>;
  raw.schemaVersion = version;
  while (version < CURRENT_SCHEMA_VERSION) {
    const m = migrations[version];
    if (!m) throw new CadError(`No migration from schema ${version}`, 'project/migration');
    raw = m(raw);
    version += 1;
    raw.schemaVersion = version;
  }
  const project = validateProject(raw);
  keepSoundMemories(project);
  return project;
}

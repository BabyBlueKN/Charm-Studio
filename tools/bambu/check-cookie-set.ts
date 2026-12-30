/**
 * Does a cookie set, saved from the app and sliced, still have what was chosen and what the standard asks? (C4, W-22)
 *
 * Makes sets the way the app does (a ready-made shape, words, a picture; each with cutter, stamp and handle), plans and saves them with
 * the app's own code, slices them with the installed Bambu Studio and reads the values back from the G-code: filament, printer, plate and
 * temperatures, and for each part its layers, walls, fill, wall speeds, brim and supports. The asked values are those of
 * reference/charm-cookie-cutter/CURRENT_STANDARD.md and the pages it links. Nothing is sent to a printer, and sliced is not printed.
 *
 * The recipe for 17 mm cutters (R23.5 section 4.1: Fine detail, A1, 0.4 mm nozzle) has to be in the G-code, or the check fails.
 * "decide" marks a value the standard names and the app leaves otherwise on purpose; it does not fail the check. Everything read back is
 * listed in tools/bambu/out/cookie-set/table.md. The usual run is four sets, about a minute on a free computer; --all is every way to save.
 *
 *   node --import tsx tools/bambu/check-cookie-set.ts [--all | --only shape-a1,words-x2d-two-colours] [--notes] [--studio "C:/Program Files/Bambu Studio"]
 */
import 'fake-indexeddb/auto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { buildBambuProject, buildFineStampProject, buildHandlesProject, geometryPackage, plateHandlesOf, stampsOf, type PartMesh } from '@charm-studio/bambu3mf';
import { catalogFor, filamentById, makeSetup, PLATE_TYPES, plateInFile, printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { defaultContourOptions, importSvgArtwork, thicken, traceRaster, type Region } from '@charm-studio/contours';
import { contourDefaults, handlePrintDefaults, handleSeatMm } from '@charm-studio/defaults';
import { commands, createProject, defaultTextSpec, DocumentStore, onSide, sidesOf, type Project } from '@charm-studio/document';
import { Evaluator, initOCCT, type NodeResult } from '@charm-studio/kernel';
import type { PrintPlan } from '@charm-studio/printopt';
import { loadFont, textArtwork } from '@charm-studio/typography';
import { decodePng } from '../../packages/contours/test/png';
import type { ExportQuality } from '../../apps/web/src/printing/exportQuality';
import { matchParts, plateFacts, toolValue, type PartFacts } from './cookieFacts';

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const exe = join(arg('--studio') ?? 'C:/Program Files/Bambu Studio', 'bambu-studio.exe'), out = resolve('tools/bambu/out/cookie-set');
if (!existsSync(exe)) {
  console.log(`not_run: Bambu Studio not found at ${exe}`);
  process.exit(0);
}

interface Case {
  name: string; art: 'shape' | 'words' | 'picture'; printer: 'N2S' | 'N6'; nozzle: number;
  /** Filament products: the first for every part, a second one for the cutter. None: as a new design is. */
  filaments: [string, number][]; quality: ExportQuality;
  plate?: string; apart?: true; handles?: 'only' | 'none'; custom?: true; fineStamps?: true;
}
const TOUGH: [string, number] = ['GFA10', 0], TOUGH2: [string, number] = ['GFA10', 1], PETG: [string, number] = ['GFG02', 0];
const base: Omit<Case, 'name'> = { art: 'shape', printer: 'N2S', nozzle: 0.4, filaments: [TOUGH], quality: 'fine' };
/** The first four are the usual run. */
const CASES: Case[] = [
  { ...base, name: 'shape-a1' },
  { ...base, name: 'words-x2d-two-colours', art: 'words', printer: 'N6', filaments: [TOUGH, TOUGH2] },
  { ...base, name: 'words-a1-petg', art: 'words', filaments: [PETG] },
  { ...base, name: 'new-design', nozzle: 0.2, filaments: [] },
  { ...base, name: 'shape-x2d', printer: 'N6' },
  { ...base, name: 'shape-x2d-petg', printer: 'N6', filaments: [PETG] },
  { ...base, name: 'shape-a1-two-colours', filaments: [TOUGH, TOUGH2] },
  { ...base, name: 'shape-a1-two-materials', filaments: [TOUGH, PETG] },
  { ...base, name: 'words-a1', art: 'words' },
  { ...base, name: 'picture-a1', art: 'picture' },
  { ...base, name: 'picture-x2d', art: 'picture', printer: 'N6' },
  { ...base, name: 'picture-x2d-two-colours', art: 'picture', printer: 'N6', filaments: [TOUGH, TOUGH2] },
  { ...base, name: 'fast-a1', quality: 'fast' },
  { ...base, name: 'ultra-a1', quality: 'ultra' },
  { ...base, name: 'fast-x2d', quality: 'fast', printer: 'N6' },
  { ...base, name: 'ultra-x2d', quality: 'ultra', printer: 'N6' },
  { ...base, name: 'shape-a1-02', nozzle: 0.2 },
  { ...base, name: 'apart-a1', apart: true },
  { ...base, name: 'apart-a1-two-materials', apart: true, filaments: [TOUGH, PETG] },
  { ...base, name: 'apart-a1-two-colours', apart: true, filaments: [TOUGH, TOUGH2] },
  { ...base, name: 'apart-x2d-two-colours', apart: true, printer: 'N6', filaments: [TOUGH, TOUGH2] },
  { ...base, name: 'smooth-plate-x2d', printer: 'N6', plate: 'Smooth PEI Plate / High Temp Plate' },
  { ...base, name: 'own-filament-a1', custom: true, filaments: [] },
  { ...base, name: 'handles-only', handles: 'only', filaments: [PETG] },
  { ...base, name: 'shapes-only', quality: 'shapes' },
  { ...base, name: 'fine-stamps', printer: 'N6', fineStamps: true },
];
const only = arg('--only')?.split(','), cases = only ? CASES.filter((c) => only.some((o) => c.name === o)) : process.argv.includes('--all') ? CASES : CASES.slice(0, 4);

// The app's page starts workers when it loads; nothing here uses them.
Object.assign(globalThis, { Worker: class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} } });
const app = await import('../../apps/web/src/printing/printing');
app.usePrinting.setState({ catalog: cat });
await initOCCT(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
const kernel = new Evaluator();

// ---------------------------------------------------------------- the sets

interface Art { detail: Region[]; silhouette: Region[]; text?: ReturnType<typeof defaultTextSpec> }
const PICTURE_MM = 59; // about 65 mm with the border of the stamp
const fit = { ...defaultContourOptions(), size: { mode: 'fit' as const, longestMm: PICTURE_MM } };
const thick = (a: Art): Art => ({ silhouette: a.silhouette, detail: thicken(a.detail, { minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm: PICTURE_MM }).regions });
const make: Record<Case['art'], () => Art> = {
  shape: () => thick(importSvgArtwork(readFileSync('apps/web/public/library/bunny.svg', 'utf8'), fit)),
  picture: () => thick(traceRaster(decodePng(readFileSync('fixtures/artwork/jumpsuit-decoded.png')), fit)),
  words: () => { const text = defaultTextSpec('Mia'), detail = textArtwork(loadFont(new Uint8Array(readFileSync('apps/web/public/fonts/nunito/Nunito-wght.ttf')), 700), text).regions; return { detail, silhouette: detail, text }; },
};
const arts = new Map<Case['art'], Art>();
const artOf = (k: Case['art']) => arts.get(k) ?? arts.set(k, make[k]()).get(k)!;
let generation = 0;
async function results(p: Project): Promise<Map<string, NodeResult>> {
  const r = await kernel.evaluate({ generation: ++generation, nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
  for (const q of r.results) if (q.error) throw new Error(`${p.nodes[q.id]?.name}: ${q.error}`);
  return new Map(r.results.map((q) => [q.id, q]));
}

/** One file to slice: its parts, and the plan it was written from. */
interface Saved { file: string; bytes: Uint8Array; project: Project; plan: PrintPlan | null; meshes: Map<string, PartMesh>; recipe?: 'handles' | 'fine stamps'; /** What the app says each filament gives, g. */ needs?: readonly number[] }
async function save(c: Case): Promise<{ files: Saved[]; notes: string[] }> {
  const store = new DocumentStore(createProject('Cookie')), a = artOf(c.art), notes: string[] = [];
  const printer = makeSetup(printerById(cat, c.printer)!, c.nozzle);
  if (c.name !== 'new-design') commands.setPrinter(store, c.plate ? { ...printer, bedType: c.plate } : printer);
  if (c.handles === 'only') commands.addHandles(store, [{ revision: 'V7.1', at: [0, 0] }, { revision: 'V7.1', at: [25, 0] }, { revision: 'V7.1F', at: [50, 0] }]);
  else commands.addCookieSet(store, { name: 'Cookie', artwork: { detail: a.detail, silhouette: a.silhouette, source: null, text: a.text ?? null }, cutter: true, hole: true, handle: c.handles !== 'none' });
  const slots = c.filaments.map(([id, n]) => { const f = filamentById(cat, id)!; return commands.addFilament(store, slotFor(f, f.colours[n] ?? null)); });
  if (c.custom) slots.push(commands.addFilament(store, { vendor: 'Other', name: 'Test PLA', type: 'PLA', productId: null, colourName: 'Red', colourCode: null, hex: '#C0392B', custom: { densityGcm3: 1.25, nozzleTempC: { min: 200, max: 220 }, bedTempC: 60, maxVolumetricSpeedMm3S: 12 }, extruder: 'auto' }));
  if (slots.length) commands.assignFilament(store, store.project.rootIds.slice(), slots[0]!);
  if (slots.length > 1) commands.assignFilament(store, store.project.rootIds.filter((id) => store.project.nodes[id]!.kind === 'cutter'), slots[1]!);
  const placed = app.planArrange(c.apart ? { ...store.project, printing: { ...store.project.printing, apart: true } } : store.project, await results(store.project))!;
  if (c.apart) commands.setApart(store, true, placed.plates, placed.moves);
  else commands.setPlates(store, placed.plates, placed.moves, 'Arrange');
  const p = store.project, r = await results(p);
  const meshes = new Map<string, PartMesh>((await kernel.exportMeshes({ nodes: p.nodes, rootIds: p.rootIds })).map((m) => [m.id, m]));
  app.usePrinting.setState({ exportQuality: c.quality });
  const files: Saved[] = [];
  // From here on as exportBambu, exportApart, exportGeometry and exportFineStamps do it, with the work of the export worker.
  const built = (file: string, project: Project, plan: PrintPlan | null, b: ReturnType<typeof buildBambuProject>, recipe?: Saved['recipe']) => {
    if (!b.ok) throw new Error(b.issues.map((i) => i.message).join(' '));
    notes.push(...b.issues.map((i) => `${i.severity}: ${i.message}`));
    files.push({ file, bytes: b.bytes, project, plan, meshes, ...(b.needs && { needs: b.needs.map((n) => n.grams) }), ...(recipe && { recipe }) });
  };
  if (c.fineStamps) built('stamps', p, null, buildFineStampProject({ project: p, catalog: cat, presets, meshes }), 'fine stamps');
  else if (app.savesShapesOnly(p)) {
    const ids = plateHandlesOf(p), alone = app.savesHandles(p);
    const h = buildHandlesProject({ project: p, catalog: cat, presets, meshes, ...(alone && { plateOf: app.checkProject(p, r, cat).plateOf }) });
    built('handles', p, null, h, 'handles');
    if (!alone && h.ok) {
      const zip = unzipSync(geometryPackage(p, [...meshes], { ids, bytes: h.bytes }));
      for (const [name, bytes] of Object.entries(zip)) if (name.endsWith('GeometryOnly.3mf')) { const inside = Object.keys(unzipSync(bytes)); notes.push(`${name}: ${inside.some((k) => k.startsWith('Metadata/')) ? 'HOLDS SETTINGS' : 'shapes only, no settings'}`); }
    }
  } else for (const side of sidesOf(p)) {
    const v = onSide(p, side), rep = app.exportReport(v, r, true, cat);
    if (!rep.ready || !rep.plan?.ok) throw new Error(rep.issues.map((i) => i.message).join(' '));
    notes.push(...rep.issues.map((i) => `${i.severity}: ${i.message}`));
    const check = app.checkProject(v, r, cat), here = new Map([...meshes].filter(([id]) => check.plateOf.has(id)));
    built(c.apart ? side : 'set', v, rep.plan.plan, buildBambuProject({ project: v, catalog: catalogFor(cat, v.printing.filaments.map((f) => f.productId)), presets, plan: rep.plan.plan, geometry: check.geometry, plateOf: check.plateOf, meshes: here, estimate: true }));
  }
  return { files, notes: [...new Set(notes)] };
}

// ---------------------------------------------------------------- slicing and reading back

interface Row { part: string; what: string; asked: string; got: string; ok: boolean; /** Named in the standard but not a fault of the file: for the lead to decide. */ open?: true }
interface Studio { code: number | undefined; error: string; warning: string; plates: string[]; objects: { id: number; name: string }[]; model: string; ranges: string }
async function slice(dir: string, bytes: Uint8Array): Promise<Studio> {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'charm.3mf'), bytes);
  await new Promise<void>((done) => { spawn(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'studio.3mf', join(dir, 'charm.3mf')], { cwd: dir, stdio: 'ignore', timeout: 900_000 }).on('close', () => done()); });
  const f = join(dir, 'result.json'), r = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as { return_code?: number; error_string?: string; sliced_plates?: { warning_message?: string; objects?: { id: number; name: string }[] }[] } : null;
  const z = existsSync(join(dir, 'studio.3mf')) ? unzipSync(readFileSync(join(dir, 'studio.3mf'))) : {}, text = (k: string) => (z[k] ? strFromU8(z[k]) : '');
  const plates: string[] = [];
  for (let k = 1; existsSync(join(dir, `plate_${k}.gcode`)); k++) plates.push(readFileSync(join(dir, `plate_${k}.gcode`), 'utf8'));
  return { code: r?.return_code, error: r?.error_string ?? 'no result', warning: (r?.sliced_plates ?? []).map((q) => q.warning_message ?? '').filter(Boolean).join('; '), plates, objects: (r?.sliced_plates ?? []).flatMap((q) => q.objects ?? []), model: text('Metadata/model_settings.config'), ranges: text('Metadata/layer_config_ranges.xml') };
}

function volumeOf(m: PartMesh): number {
  let v = 0;
  const p = m.positions, at = (i: number) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!] as const;
  for (let t = 0; t < m.indices.length; t += 3) { const [a, b, c] = [at(m.indices[t]!), at(m.indices[t + 1]!), at(m.indices[t + 2]!)]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  return Math.abs(v);
}
const list = (v: readonly number[], d = 3) => [...new Set(v.map((x) => Number(x.toFixed(d))))].join(', ') || 'none';
const num = (v: number | undefined) => (v === undefined ? 'none' : String(Math.round(v)));
const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by;

/** The outer wall of the High Quality profiles the last 5 mm take their walls from, mm/s. Where every wall is as slow already, the last 5 mm cannot be slower. */
const CAREFUL = 60;
/** R23.5 section 4.1: [from, to, layer, outer wall, inner wall]. */
const CUTTER_RECIPE = [[0.2, 0.5, 0.15, 35, 60], [0.5, 3, 0.25, 60, 70], [3, 12, 0.25, 65, 72], [12, 16.8, 0.12, 30, 45], [16.8, 17, 0.1, 22, 30]] as const;
/** R23.5 section 4, as this app writes it on each part and as Bambu Studio has to keep it. */
const SECTION_4: Record<string, string> = { sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag', wall_loops: '3', wall_generator: 'arachne', enable_support: '0', xy_hole_compensation: '0', xy_contour_compensation: '0', resolution: '0.004', slice_closing_radius: '0.01' };

function compare(c: Case, s: Saved, r: Studio): Row[] {
  const rows: Row[] = [], say = (part: string, what: string, asked: string, got: string, ok = asked === got, open?: true) => rows.push({ part, what, asked, got, ok, ...(open && !ok && { open }) });
  say('file', 'sliced', 'yes', r.code === 0 && r.plates.length ? 'yes' : `no: ${r.error}`);
  say('file', 'warnings', 'none', r.warning || 'none');
  if (r.code !== 0 || !r.plates.length) return rows;
  const archive = unzipSync(s.bytes);
  const ours = JSON.parse(strFromU8(archive['Metadata/project_settings.config']!)) as Record<string, string | string[]>;
  const one = (k: string, n = 0) => [ours[k] ?? ''].flat()[n] ?? '';
  const plates = r.plates.map(plateFacts), printer = s.project.printing.printer!, model = printerById(cat, s.recipe === 'handles' ? printer.modelId : c.printer)!;
  const nozzle = s.recipe === 'handles' ? handlePrintDefaults.nozzleMm : printer.nozzles[0]!.diameterMm, plate = s.recipe === 'handles' ? handlePrintDefaults.bedType : printer.bedType;
  const slots = s.recipe === 'handles' ? [{ hex: '', productId: handlePrintDefaults.filament.productId as string | null }] : s.project.printing.filaments;
  const field = { coolPlate: 'cool_plate_temp', engineeringPlate: 'eng_plate_temp', smoothPei: 'hot_plate_temp', texturedPei: 'textured_plate_temp', superTack: 'supertack_plate_temp' }[PLATE_TYPES.find((t) => t.name === plate)!.temp as string]!;
  const roots = s.recipe === 'handles' ? plateHandlesOf(s.project) : s.recipe === 'fine stamps' ? stampsOf(s.project)
    : s.project.rootIds.filter((id) => s.project.nodes[id]!.visible);
  const parts = plates.flatMap((q) => q.parts);
  say('file', 'parts', String(roots.length), String(parts.length));
  let matches: ReturnType<typeof matchParts>;
  try {
    matches = matchParts(parts, roots, strFromU8(archive['Metadata/model_settings.config']!), r.model);
  } catch (e) {
    say('file', 'object identity', 'one label per part', String(e), false);
    return rows;
  }
  for (const [index, plateOf] of plates.entries()) {
    const label = plates.length === 1 ? 'file' : 'plate ' + (index + 1);
    const cfg = (k: string) => (plateOf.config.get(k) ?? 'nothing').replace(/"/g, '');
    say(label, 'printer', `${model.name} ${nozzle} nozzle`, cfg('printer_settings_id'));
    say(label, 'nozzle (mm)', model.extruders.map(() => nozzle).join(','), cfg('nozzle_diameter'));
    say(label, 'plate', plateInFile(plate), cfg('curr_bed_type'));
    // Every value of the file that Bambu Studio lists again in the G-code.
    const plain = (v: string) => v.replace(/"/g, '').replace(/(\d)x(?=\d)/g, '$1,').split(/[,;]/).map((x) => (/^-?[\d.]+%?$/.test(x.trim()) ? String(Number.parseFloat(x)) : x.trim())).join(',');
    // Left out: names, places and code, and which nozzle prints which filament (Bambu Studio decides that when it slices, and counts from 0 in the G-code).
    const NOTE = /_gcode$|^(different_settings_to_system|inherits_group|name|from|version|wipe_tower_[xy]|filament_map(_mode)?|filament_nozzle_map|filament_self_index|printable_area|extruder_printable_area|bed_exclude_area|.*_offset|thumbnails.*|filament_notes|layer_change_.*)$/;
    const changed = Object.entries(ours).filter(([k]) => plateOf.config.has(k) && !NOTE.test(k)).filter(([k, v]) => {
      const sent = plain([v].flat().join(',')), kept = plain(plateOf.config.get(k)!), all = sent.split(',');
      // Of a printer with two nozzles it lists the values of the hotends that are fitted, not of every one there is.
      return sent !== kept && !(kept.split(',').length < all.length && kept.split(',').every((x) => all.includes(x)));
    }).map(([k, v]) => `${k} ${[v].flat().join(',').slice(0, 40)} → ${plateOf.config.get(k)!.slice(0, 40)}`);
    say(label, 'settings replaced by Bambu Studio', 'none', changed.join('; ') || 'none');
    for (const part of plateOf.parts) {
      const { id: root, settings: kept } = matches.get(part)!;
      const node = s.project.nodes[root]!, name = node.name;
      const assigned = s.recipe || !node.filamentId ? [0] : slots.flatMap((f, i) => 'id' in f && f.id === node.filamentId ? [i] : []);
      if (assigned.length !== 1) {
        say(name, 'filament assignment', 'one slot', String(assigned.length), false);
        continue;
      }
      const want = assigned[0]!, product = slots[want]?.productId;
      const atTool = (key: string, tool: number) => plateOf.config.get(key)?.replace(/"/g, '').split(/[;,]/)[tool]?.trim();
      if (s.recipe !== 'fine stamps' && part.tools.size !== 1) {
        say(name, 'printing tools', 'one', list([...part.tools.keys()]), false);
        continue;
      }
      let volume = 0, maxFlow = NaN, petg = false;
      for (const [tool, extrusion] of part.tools) {
        const slot = s.recipe === 'fine stamps' ? tool : want;
        const value = (key: string) => toolValue(ours, key, slot, atTool('filament_extruder_variant', tool));
        const ratio = Number(value('filament_flow_ratio'));
        volume += ratio > 0 ? extrusion.volumeMm3 / ratio : NaN;
        const temperatures = [value('nozzle_temperature_initial_layer'), value('nozzle_temperature')];
        say(name, 'nozzle T' + tool + ' (°C)', [...new Set(temperatures)].map((t) => t ?? 'unresolved').join(', '), list([...extrusion.nozzleC]));
        if (s.recipe === 'fine stamps') continue;
        const id = atTool('filament_ids', tool);
        // CURRENT_STANDARD, 16 December 2026: with nothing chosen, PLA Tough+.
        say(name, 'filament', c.custom ? 'own' : product ?? 'GFA10', c.custom && id === '' ? 'own' : id ?? 'missing');
        if (slots[want]?.hex) say(name, 'colour', slots[want]!.hex.toUpperCase(), atTool('filament_colour', tool)?.toUpperCase() ?? 'missing');
        say(name, 'bed (°C)', one(field, want), list(plateOf.bedC), plateOf.bedC.includes(Number(one(field, want))));
        maxFlow = Number(atTool('filament_max_volumetric_speed', tool));
        petg = atTool('filament_type', tool)?.startsWith('PETG') ?? false;
      }
      // R23.5 section 4.
      const filled = volume / volumeOf(s.meshes.get(root)!);
      say(name, 'fill (plastic for the size of the part)', '100 %', `${(100 * filled).toFixed(1)} %`, filled > 0.96 && filled < 1.04);
      say(name, 'supports', 'none', plateOf.support ? 'support' : 'none');
      const brim = plateOf.brimOf.has(part.id) || plateOf.brimOf.has('plate');
      say(name, 'brim', node.kind === 'handle' ? 'none' : 'not asked', brim ? 'brim' : 'none', node.kind !== 'handle' || !brim);
      const body = node.kind === 'stamp' ? part.zone(2.7, 3.7) : node.kind === 'cutter' ? part.zone(0.25, 2.4) : part.zone(4, 12), walls = 1 + (body.length['Inner wall'] ?? 0) / ((body.length['Outer wall'] ?? 0) || 1);
      say(name, 'walls', '3', walls.toFixed(1), near(walls, 3, node.kind === 'handle' ? 0.5 : 0.25));
      const lost = Object.entries(SECTION_4).filter(([k, v]) => { const g = new RegExp(`key="${k}" value="([^"]*)"`).exec(kept)?.[1] ?? cfg(k); return plain(g) !== plain(v); });
      say(name, 'section 4 kept', 'all', lost.map(([k]) => k).join(', ') || 'all');
      const plate = { shares: plateOf.tower, alone: plates.length === 1 && plateOf.parts.length === 1 && node.kind === 'cutter', maxFlow, petg, kept: (k: string) => new RegExp(`key="${k}" value="([^"]*)"`).exec(kept)?.[1] ?? 'nothing' };
      heights(c, s, part, node, say, plate);
    }
  }
  return rows;
}

type Say = (part: string, what: string, asked: string, got: string, ok?: boolean, open?: true) => void;
/** What the plate of a part means for its layers: with several filaments every part has the same (`shares`). `alone`: a file of one cutter. */
interface OnPlate { shares: boolean; alone: boolean; maxFlow: number; petg: boolean; kept: (key: string) => string }
function heights(c: Case, s: Saved, part: PartFacts, node: Project['nodes'][string], say: Say, on4: OnPlate) {
  const on = (z: number) => part.tops.some((t) => near(t, z, 0.0051)), edge = (what: string, z: number) => say(node.name, `layer ends at ${what}`, z.toFixed(2), on(z) ? z.toFixed(2) : 'no', on(z));
  const plan = s.plan?.objects.find((o) => o.id === node.id);
  for (const r of plan?.ranges ?? []) {
    const z = part.zone(Math.max(r.minZ, 0.21), r.maxZ);
    say(node.name, `layers ${r.minZ}-${r.maxZ} mm`, r.layerHeightMm.toFixed(3), list(z.layersMm), z.layersMm.every((h) => near(h, r.layerHeightMm, 0.0121)));
    const speed = (k: string) => { const v = r.settings[k]; return v === undefined ? undefined : Math.max(...[v].flat().map(Number)); };
    for (const [k, line] of [['outer_wall_speed', 'Outer wall'], ['inner_wall_speed', 'Inner wall']] as const) { const v = speed(k), got = z.speed[line]; if (v !== undefined && got !== undefined) say(node.name, `${line.toLowerCase()} ${r.minZ}-${r.maxZ} mm (mm/s, at most)`, num(v), num(got), got <= v + 1); }
  }
  if (node.kind === 'stamp') {
    // For two nozzles too: the V7.1 supplement has a height table of its own for that depth.
    if (node.settings.recess.enabled) edge('the floor of the hole', node.settings.recess.depthMm);
    edge('the top of the backing', node.settings.backingMm);
    // For two nozzles the picture has the heights the two-nozzle slicer starts from, not those it prints.
    if (s.recipe !== 'fine stamps') edge('the top of the picture', node.settings.backingMm + node.settings.detailMm);
  }
  if (node.kind === 'cutter') {
    edge('the start of the last 5 mm', 12);
    edge('the cutting edge', 17);
    const low = part.zone(4, 12), high = part.zone(12, 17), most = (v: number[]) => Math.max(...v);
    say(node.name, 'last 5 mm finer', `under ${most(low.layersMm)}`, String(most(high.layersMm)), most(high.layersMm) < most(low.layersMm));
    say(node.name, 'last 5 mm slower (outer wall, mm/s)', low.speed['Outer wall']! > CAREFUL ? `under ${num(low.speed['Outer wall'])}` : `at most ${CAREFUL}`, num(high.speed['Outer wall']), high.speed['Outer wall']! < low.speed['Outer wall']! || high.speed['Outer wall']! <= CAREFUL);
    if (c.printer === 'N2S' && c.nozzle === 0.4 && c.quality === 'fine') recipe41(part, node, say, on4);
  }
  if (node.kind === 'handle' && c.nozzle === handlePrintDefaults.nozzleMm) {
    const flat = node.settings.standard === 'V7.1F', low = part.zone(0.21, handleSeatMm), high = part.zone(flat ? 0.21 : handleSeatMm, 99), H = handlePrintDefaults;
    // The app puts handles on a plate of their own when a set has several filaments, so their recipe holds everywhere.
    if (!flat) { edge('the back of the stamp', handleSeatMm); say(node.name, 'recipe V7.1, in the stamp', String(H.fineLayerMm), list(low.layersMm), low.layersMm.every((h) => near(h, H.fineLayerMm, 0.006))); }
    say(node.name, 'recipe V7.1, above the stamp', String(H.normalLayerMm), list(high.layersMm), high.layersMm.every((h) => near(h, H.normalLayerMm, 0.012)));
  }
}

/** R23.5 section 4.1. With several filaments on the plate the layers are those of the plate; everything else is as asked there too. */
function recipe41(part: PartFacts, node: Project['nodes'][string], say: Say, { shares, alone, maxFlow, petg, kept }: OnPlate) {
  const each = (z: ReturnType<PartFacts['zone']>, kinds: string[]) => kinds.map((k) => z.speed[k]).filter((v): v is number => v !== undefined);
  const layers = shares ? true : undefined, solid = ['Inner wall', 'Internal solid infill', 'Sparse infill'];
  say(node.name, 'recipe 4.1, number of layers', '91', String(part.tops.length), part.tops.length === 91, layers);
  say(node.name, 'recipe 4.1, last layer at (mm)', '17.00', part.topMm.toFixed(2));
  const first = part.zone(0, 0.2);
  // Section 4.1 also says to keep the first layer of the process, and that one goes by its own speeds.
  say(node.name, 'recipe 4.1, first layer: outer / solid (mm/s)', '35 / 80', `${num(first.speed['Outer wall'])} / ${num(first.speed['Bottom surface'])}`, undefined, true);
  for (const [from, to, layer, outer, inner] of CUTTER_RECIPE) {
    const z = part.zone(from, to), out = Math.max(...each(z, ['Outer wall', 'Top surface'])), fill = each(z, solid);
    say(node.name, `recipe 4.1, ${from}-${to} mm: layer`, String(layer), list(z.layersMm), z.layersMm.every((h) => near(h, layer, 0.006)), layers);
    // "Let flow and cooling slow actual motion": a small layer goes slower, so that it can cool. None may go faster.
    say(node.name, `recipe 4.1, ${from}-${to} mm: outer walls (mm/s)`, `at most ${outer}`, num(out), out <= outer + 1);
    say(node.name, `recipe 4.1, ${from}-${to} mm: inner walls and solid fill (mm/s)`, `at most ${inner}`, fill.length ? num(Math.max(...fill)) : 'none', fill.every((v) => v <= inner + 1));
    if (alone) say(node.name, `recipe 4.1, ${from}-${to} mm: outer wall acceleration`, '1000', list(z.push['Outer wall'] ?? []));
  }
  say(node.name, 'recipe 4.1, width of the fill, 0.5-10 mm', '0.56', list(part.zone(0.5, 10).widths['Sparse infill'] ?? [], 2));
  for (const [k, v] of [['bottom_shell_layers', '4'], ['top_shell_layers', '6'], ['top_shell_thickness', '1']] as const) say(node.name, `recipe 4.1, ${k}`, v, kept(k));
  const all = part.zone(0, 17), tip = part.zone(16.8, 17), blade = part.zone(12, 17), thin = Math.min(...Object.values(tip.widths).flat());
  // "Keep the PETG ceiling at 8 mm³/s", or lower where the filament's own limit is.
  const most = petg ? Math.min(maxFlow, 8) : maxFlow;
  say(node.name, 'recipe 4.1, plastic in a second', `at most ${most} mm³`, all.flow.toFixed(1), all.flow <= most + 0.05);
  const more = Object.entries(blade.length).filter(([k]) => k !== 'Outer wall').reduce((n, [, mm]) => n + mm, 0) / (blade.length['Outer wall'] ?? 1);
  // An edge of 0.50 mm has room for one line of the 0.4 mm nozzle: more would be forced thinner than 0.4 mm. Below it, a sharp corner of the picture can be wide enough for a few mm of inner wall.
  say(node.name, 'recipe 4.1, lines in the cutting edge', 'outer wall only, 0.4 mm or wider', `${Object.keys(tip.widths).join(', ').toLowerCase()} only, ${thin.toFixed(2)} mm or wider`, Object.keys(tip.widths).every((k) => k === 'Outer wall') && thin >= 0.4);
  say(node.name, 'recipe 4.1, other lines than outer walls in the last 5 mm', 'under 1 %', `${(100 * more).toFixed(1)} %`, more < 0.01);
}

// ---------------------------------------------------------------- run

mkdirSync(out, { recursive: true });
const jobs: { c: Case; s: Saved }[] = [], table: string[] = [];
let wrong = 0, open = 0;
for (const c of cases) {
  try {
    const { files, notes } = await save(c);
    for (const s of files) jobs.push({ c, s });
    if (process.argv.includes('--notes')) for (const n of notes) console.log(`note ${c.name}: ${n}`);
  } catch (e) { wrong++; console.log(`FAIL ${c.name}: not saved: ${e instanceof Error ? e.message : String(e)}`); }
}
async function run({ c, s }: (typeof jobs)[number]) {
  const label = `${c.name}/${s.file}`, dir = join(out, label.replace('/', '_')), r = await slice(dir, s.bytes), rows = compare(c, s, r);
  const bad = rows.filter((x) => !x.ok && !x.open), later = rows.filter((x) => x.open);
  wrong += bad.length; open += later.length;
  const all = r.plates.map(plateFacts), sum = (v: (q: (typeof all)[number]) => number) => Number(all.reduce((n, q) => n + v(q), 0).toFixed(2));
  console.log(`${bad.length ? 'FAIL' : 'pass'} ${label}: ${rows.length - bad.length - later.length} of ${rows.length} as asked${later.length ? `, ${later.length} for a decision` : ''}${all.length ? `; ${all.length} plate${all.length > 1 ? 's' : ''}, ${sum((q) => q.minutes)} min, ${sum((q) => q.grams)} g, ${sum((q) => q.changes)} changes of filament${all.some((q) => q.tower) ? ', prime tower' : ''}` : ''}`);
  // The Inventory counts with it before anything is sliced (docs/design/INVENTORY.md). It fails nothing here.
  if (s.needs && all.length) { const g = s.needs.reduce((n, x) => n + x, 0); console.log(`    ≈ ${s.needs.map((x) => x.toFixed(1)).join(' + ')} g by the app's own estimate, ${Math.round((100 * (g - sum((q) => q.grams))) / sum((q) => q.grams))} %`); }
  for (const x of [...bad, ...later]) console.log(`    ${x.open ? 'decide' : 'WRONG '} ${x.part}: ${x.what}: asked ${x.asked}, G-code ${x.got}`);
  for (const x of rows) table.push(`| ${label} | ${x.part} | ${x.what} | ${x.asked} | ${x.got} | ${x.ok ? 'same' : x.open ? 'decide' : 'NOT THE SAME'} |`);
}
await Promise.all([0, 1].map(async (k) => { for (let i = k; i < jobs.length; i += 2) await run(jobs[i]!); }));
writeFileSync(join(out, 'table.md'), `| File | Part | Value | Asked | In the G-code | |\n|---|---|---|---|---|---|\n${table.join('\n')}\n`);
console.log(`${wrong ? `${wrong} values are not as asked` : open ? 'every other value is as asked' : 'every value is as asked'}${open ? `, ${open} for a decision` : ''} (${jobs.length} files); all values in ${join(out, 'table.md')}`);
process.exit(wrong ? 1 : 0);

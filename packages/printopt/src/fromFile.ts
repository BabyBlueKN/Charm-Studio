/**
 * The print plan of a project that prints with the settings of an opened Bambu Studio or OrcaSlicer file (W-26d).
 * The file's values go on top of Bambu Studio's own print profile. A document is as untrusted as the file was, so
 * every value is checked again here, and only names in `PRINT_SETTINGS`, `FILAMENT_SETTINGS` and the code lists pass.
 */
import { checkSetup, plateGeometry, toPrinter, type BambuCatalog } from '@charm-studio/catalog';
import { printingDefaults } from '@charm-studio/defaults';
import { fixedPrintPart, type FilePartSettings, type FilePrintSettings, type FileValues, type Project, type SceneNode } from '@charm-studio/document';
import type { ObjectFeatures } from './features';
import { allowedFilamentValue, allowedValue, CODE_NAMES, FILAMENT_CODE_NAMES, printSetting, type PrintSetting } from './printSettings';
import { mayTouch, mixes, touchingOf, type Touching } from './touching';
import { processesFor, type FilePlan, type FilePlatePlan, type PlanObject, type PlanRange, type PlanResult, type Settings } from './strategy';

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const cookie = (n: SceneNode): boolean => fixedPrintPart(n.kind) || (n.kind === 'primitive' && n.fitStep !== undefined);

/** The file whose settings this project prints with. Cookie parts keep their own standard, so a design that holds one never uses them. */
export function fileInUse(project: Project): FilePrintSettings | null {
  const f = project.printing.fromFile;
  return f?.use && !Object.values(project.nodes).some(cookie) ? f : null;
}

/** Settings are there and wanted, but a cookie part keeps them from being used. */
export const fileHeldBack = (project: Project): FilePrintSettings | null => (project.printing.fromFile?.use && !fileInUse(project) ? project.printing.fromFile : null);

const label = (s: Project['printing']['filaments'][number] | undefined): string => (s ? `${s.type}${/support/i.test(s.name) ? ' for support' : ''}` : '-');
/** All filaments that come together at a part, by their id, as the design has them now. */
export function touchingIn(project: Project, n: SceneNode): Touching {
  const f = n.filePrint, file = project.printing.fromFile, events = f?.plate && file?.plates && has(file.plates, f.plate.id) ? file.plates[f.plate.id]!.events ?? [] : [];
  const inside = f ? Object.values(project.nodes).filter((h) => h.filePrint?.helper === 'modifier' && !h.visible && h.filePrint.object === f.object) : [];
  return touchingOf({
    own: [n.filamentId ?? project.printing.filaments[0]?.id ?? '', ...(n.kind === 'mesh' ? n.paint?.colours ?? [] : []).flatMap((c) => c.filamentId ?? []), ...events.flatMap((e) => (e.kind === 'filament' ? [e.filamentId] : []))],
    places: [f?.settings, f?.partSettings, ...(f?.ranges ?? []).map((r) => r.settings), ...inside.map((h) => h.filePrint!.partSettings)], all: file?.settings, object: f?.settings,
  });
}
/** Their materials: those of the part, sorted, then that of the layers it lies on and that of the rest of its support. What is remembered when a file is opened. */
export function materialsOf(project: Project, n: SceneNode): string[] {
  const t = touchingIn(project, n), of = (id: string | null): string => (id === null ? '0' : label(project.printing.filaments.find((s) => s.id === id)));
  return [...[...new Set(t.prints.map(of))].sort(), of(t.contact), of(t.body)];
}
/** Whether support may lie against this part without a gap, as the design is now. */
export function comesOff(project: Project, n: SceneNode): boolean {
  const t = touchingIn(project, n), type = (id: string): string => project.printing.filaments.find((s) => s.id === id)?.type ?? '';
  return t.touches !== null && mayTouch(type(t.touches), t.prints.map(type));
}
/**
 * Whether the part and all that touches it are of other materials than when the file was opened. Designs saved before that was remembered, and
 * parts cut since: only what can be seen, a filament that is gone or one of the part's own material.
 */
function otherMaterials(project: Project, file: FilePrintSettings, n: SceneNode): boolean {
  if (n.filePrint?.types) return materialsOf(project, n).join() !== n.filePrint.types.join();
  const slots = project.printing.filaments, t = touchingIn(project, n), slot = slots.find((s) => s.id === t.touches);
  if (t.touches === null) return false;
  if (!slot || (file.types && slot.type !== file.types[slot.id])) return true;
  // A filament made for support has the type of what it is made for.
  return !/support/i.test(slot.name) && t.prints.some((id) => slots.find((s) => s.id === id)?.type.split('-')[0] === slot.type.split('-')[0]);
}

/** Standing as it was opened, with the height it had: settings for a range of heights still fit. */
function asOpened(n: SceneNode, f: FilePartSettings, heightMm: number): boolean {
  const level = (deg: number) => Math.abs(deg - 360 * Math.round(deg / 360)) < 1e-6;
  return level(n.transform.rotation[0]) && level(n.transform.rotation[1]) && !n.transform.mirror[2] && Math.abs(heightMm - f.tallMm) < 0.01;
}

/** Parts that were one object in the file and stand on one plate are saved as one object again. A copy makes an object of its own. */
function together(project: Project, ids: readonly string[], plateOf: ReadonlyMap<string, number>): [string, string][] {
  const first = new Map<string, string>(), seen = new Map<string, number>(), out: [string, string][] = [];
  for (const id of ids) {
    const f = project.nodes[id]?.filePrint;
    if (!f) continue;
    const place = `${f.object}|${plateOf.get(id) ?? -1}`, same = `${place}|${f.part}`;
    const copy = seen.get(same) ?? 0;
    seen.set(same, copy + 1);
    const key = `${place}|${copy}`, main = first.get(key);
    if (main) out.push([id, main]);
    else first.set(key, id);
  }
  return out;
}

/** Kinds of build plate as Bambu Studio writes them for one plate, with the name used here. */
const BEDS: Readonly<Record<string, string>> = { 'Cool Plate': 'Cool Plate', 'Engineering Plate': 'Engineering Plate', 'High Temp Plate': 'Smooth PEI Plate / High Temp Plate', 'Textured PEI Plate': 'Textured PEI Plate' };

const few = (names: readonly string[], most = 4): string => { const all = [...new Set(names)], n = all.length - most; return n > 0 ? `${all.slice(0, most).join(', ')} and ${n} more` : all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}` : all[0]!; };

export function planFromFile(cat: BambuCatalog, project: Project, file: FilePrintSettings, objects: readonly ObjectFeatures[], plateOf: ReadonlyMap<string, number>): PlanResult {
  const setup = project.printing.printer!;
  const sc = checkSetup(cat, setup);
  const wrong = sc.issues.find((i) => i.severity === 'error');
  if (!sc.model || !sc.preset || wrong) return { ok: false, error: (wrong ?? sc.issues[0])?.message ?? 'The printer setup is not supported.' };
  const mp = sc.preset, own = file.machine === mp.name;
  const slots = project.printing.filaments, warnings: string[] = [];
  const warn = (w: string) => { if (!warnings.includes(w)) warnings.push(w); };

  const usable = (values: FileValues | undefined, fits: (s: PrintSetting, key: string) => boolean): Settings => {
    const out: Settings = {};
    for (const [k, v] of Object.entries(values ?? {})) {
      const s = printSetting(k);
      if (!s || !fits(s, k) || (s.own && !own)) continue;
      if (s.kind === 'filament') {
        const n = v === '0' ? 0 : slots.findIndex((f) => f.id === v) + 1;
        if (n || v === '0') out[k] = String(n);
        else warn(`${file.name} has a filament of its own for “${s.label.toLowerCase()}”, and it is no longer in this design. The part's own filament is used there.`);
        continue;
      }
      const a = allowedValue(k, v);
      if (a !== null) out[k] = a;
    }
    return out;
  };

  const globalSettings = usable(file.settings, (_, k) => k !== 'extruder');
  const procs = processesFor(cat, mp.name);
  if (!procs.length) return { ok: false, error: `Bambu Studio has no print profiles for ${mp.name}.` };
  const wanted = Number(globalSettings.layer_height);
  const standard = procs.find((p) => p.name === mp.defaultProcess) ?? procs[0]!;
  const process = (own && procs.find((p) => p.name === file.process))
    || (wanted > 0 ? [...procs].sort((a, b) => Math.abs(a.layerHeightMm - wanted) - Math.abs(b.layerHeightMm - wanted) || Number(b === standard) - Number(a === standard))[0]! : standard);
  const layer = wanted > 0 ? wanted : process.layerHeightMm;

  if (!own) warn(`The settings from ${file.name} were made for ${file.machine ?? 'another printer'}. With ${mp.name}, its layers, walls, filling, supports and brim are used, but not its speeds, line widths, filament changes or code.`);

  /** What came with the file and no longer fits. */
  const gone: string[] = [];
  const partOf = together(project, objects.map((o) => o.id), plateOf), mainOf = new Map(partOf);
  const heights: number[] = [layer];
  const node = (id: string) => project.nodes[id]!;
  const plans = objects.map((o): PlanObject => {
    const n = project.nodes[o.id]!, f = n.filePrint;
    const settings = usable(f?.settings, (s, k) => s.scope !== 'print' && k !== 'extruder');
    const partSettings = usable(f?.partSettings, (s, k) => s.scope === 'part' && k !== 'extruder');
    const h = Number(settings.layer_height) > 0 ? Number(settings.layer_height) : layer;
    heights.push(h);
    let ranges: PlanRange[] = [];
    if (f?.ranges?.length) {
      // The heights are measured from the bottom of the object in the file. Where only some of its parts are saved
      // as one object, that begins at the lowest of them; a part inside another object is shown from its own bottom.
      const set = mainOf.has(o.id) ? [o] : [o, ...objects.filter((x) => mainOf.get(x.id) === o.id)];
      const above = (x: ObjectFeatures) => project.nodes[x.id]!.filePrint!.aboveMm, z = (x: ObjectFeatures) => project.nodes[x.id]!.transform.position[2] - above(x);
      const bottom = Math.min(...set.map(above));
      if (!set.every((x) => asOpened(project.nodes[x.id]!, project.nodes[x.id]!.filePrint!, x.heightMm) && Math.abs(z(x) - z(o)) < 0.01)) warn(`“${o.name}” was turned, resized or taken apart, so its settings for certain heights are left out.`);
      else ranges = f.ranges.filter((r) => r.maxZ - bottom > 1e-6).map((r) => {
        const s = usable(r.settings, (x, k) => x.scope === 'part' || k === 'layer_height');
        const rh = Number(s.layer_height) > 0 ? Number(s.layer_height) : h;
        heights.push(rh);
        const minZ = Math.max(0, r.minZ - bottom), maxZ = r.maxZ - bottom;
        return { minZ, maxZ, kind: 'structural', cls: 'structural', layerHeightMm: rh, layers: Math.max(1, Math.round((maxZ - minZ) / rh)), settings: s };
      });
    }
    return { id: o.id, name: o.name, role: o.role, heightMm: o.heightMm, layerHeightMm: h, settings, ranges, note: null, ...(Object.keys(partSettings).length && { partSettings }) };
  });

  // ---- what belongs to whole objects: copies, helper shapes, layer heights that follow the shape, brim ears
  const groups = objects.filter((o) => node(o.id).filePrint && !mainOf.has(o.id)).map((o) => [o, ...objects.filter((x) => mainOf.get(x.id) === o.id)]);
  const copyOf: FilePlan['copyOf'] = [], helpers: FilePlan['helpers'] = [], layers: FilePlan['layers'] = {}, ears: FilePlan['ears'] = {};
  const from = (a: string, b: string) => node(a).transform.position.map((v, d) => v - node(b).transform.position[d]!);
  /** The parts of an object stand to each other as in the file, as high as they were. */
  const whole = (set: readonly ObjectFeatures[]) => set.every((x) => {
    const n = node(x.id), f = n.filePrint!, at = node(set[0]!.id).filePrint!.at;
    return !!at && !!f.at && asOpened(n, f, x.heightMm) && from(x.id, set[0]!.id).every((v, d) => Math.abs(v - (f.at![d]! - at[d]!)) < 0.001);
  });
  // The shape is left out: the parts of copies come from one part of the file, and it is compared when the file is written.
  const looks = (set: readonly ObjectFeatures[]) => JSON.stringify(set.map((x) => {
    const n = node(x.id), f = n.filePrint!;
    return [f.source, f.part, n.name, n.filamentId ?? null, n.support ?? null, n.brim ?? null, n.seam ?? null, n.transform.rotation, n.transform.mirror, from(x.id, set[0]!.id).map((v) => Math.round(v * 1000)), n.kind === 'mesh' ? n.paint?.colours ?? null : null, f.settings ?? null, f.partSettings ?? null];
  }));
  const seen = new Map<string, string>(), shapes = Object.values(project.nodes).filter((n) => n.filePrint?.helper), placed = new Set<string>();
  for (const set of groups) {
    const main = set[0]!, f = node(main.id).filePrint!;
    if (!f.source) continue;
    const look = looks(set), first = seen.get(look);
    if (first) copyOf.push([main.id, first]);
    else seen.set(look, main.id);
    const about = file.objects && has(file.objects, f.source) ? file.objects[f.source]! : null;
    if (about?.layers) {
      const thick = about.layers.split(';').filter((_, i) => i % 2).map(Number), low = Math.min(...thick), high = Math.max(...thick);
      if (!whole(set) || set.length !== about.parts) gone.push(`the layer heights that follow the shape of “${main.name}”, which was turned or taken apart`);
      else if (!own && (low < mp.layerHeightMm.min - 1e-6 || high > mp.layerHeightMm.max + 1e-6)) gone.push(`the layer heights that follow the shape of “${main.name}”, which this printer cannot print`);
      else { layers[main.id] = about.layers; heights.push(Math.round(low * 1000) / 1000, Math.round(high * 1000) / 1000); }
    }
    if (about?.ears) {
      if (whole(set)) ears[main.id] = about.ears;
      else gone.push(`the brim ears of “${main.name}”, which was turned or taken apart`);
    }
    const done = new Set<number>();
    for (const h of shapes.filter((x) => x.filePrint!.object === f.object).sort((a, b) => a.filePrint!.part - b.filePrint!.part)) {
      placed.add(h.id);
      if (h.visible || !h.filePrint!.at || h.kind !== 'mesh' || done.has(h.filePrint!.part)) continue;
      done.add(h.filePrint!.part);
      const settings = usable(h.filePrint!.partSettings, (s) => s.scope === 'part'), filament = Number(settings.extruder ?? 0);
      delete settings.extruder;
      helpers.push({ id: h.id, main: main.id, kind: h.filePrint!.helper!, filament, settings });
    }
  }
  for (const h of shapes) {
    if (h.visible) warn(`“${h.name}” is a helper shape in ${file.name}. It is shown, so it is printed as a part. Hide it to use it as a helper again.`);
    else if (!placed.has(h.id)) gone.push(`the helper shape “${h.name}”, whose part is no longer printed`);
  }
  const lost = objects.filter((o) => node(o.id).filePrint?.marksLost).map((o) => `“${o.name}”`);
  if (lost.length) gone.push(`some of the painting on ${few(lost)}, which was repaired when it was opened`);

  const { min, max } = mp.layerHeightMm;
  const outside = [...new Set(heights)].filter((h) => h < min - 1e-6 || h > max + 1e-6);
  if (outside.length) {
    const text = `${file.name} asks for ${outside.join(' and ')} mm layers, and ${mp.name} prints ${min} to ${max} mm.`;
    // Whoever made the file for this very printer may have meant it. For another one it is a mistake.
    if (!own) return { ok: false, error: `${text} Choose the printer the file was made for, or another strategy on the Optimise page.` };
    warn(`${text} Bambu Studio may ask to change it.`);
  }

  const filaments: Record<string, Settings> = {}, code: Settings = {};
  if (own) {
    for (const [id, values] of Object.entries(file.filaments ?? {})) {
      const slot = slots.find((s) => s.id === id);
      if (!slot) continue;
      const mine: Settings = {};
      for (const [k, v] of Object.entries(values)) {
        const a = has(FILAMENT_CODE_NAMES, k) ? (Array.isArray(v) ? v : [v]) : allowedFilamentValue(k, v);
        if (a) mine[k] = a;
      }
      if (Object.keys(mine).length) filaments[id] = mine;
    }
    for (const [k, v] of Object.entries(file.code ?? {})) if (has(CODE_NAMES, k)) code[k] = v;
    const names = [...Object.keys(code).map((k) => CODE_NAMES[k]!), ...Object.values(filaments).flatMap((v) => Object.keys(v).filter((k) => has(FILAMENT_CODE_NAMES, k)).map((k) => FILAMENT_CODE_NAMES[k]!))];
    if (names.length) warn(`The saved file will carry code from ${file.name}, as you chose: ${[...new Set(names)].join(', ')}. You can leave it out on the Optimise page.`);
  }

  // ---- plates
  const g = plateGeometry(sc.model, { width: 0, depth: 0, height: 0 }, printingDefaults.plateGapRatio);
  const numberOf = (id: string) => slots.findIndex((s) => s.id === id) + 1;
  const plates = project.printing.plates.map((pl, k): FilePlatePlan => {
    const was = file.plates && has(file.plates, pl.id) ? file.plates[pl.id]! : null, on = objects.filter((o) => plateOf.get(o.id) === k), out: FilePlatePlan = {};
    if (!was) return out;
    // Heights and places hold for the parts of this plate only, standing as they were opened.
    const same = on.length > 0 && on.every((o) => { const f = node(o.id).filePrint; return f?.plate?.id === pl.id && asOpened(node(o.id), f, o.heightMm); });
    const still = same && on.every((o) => {
      const f = node(o.id).filePrint!, [x, y] = toPrinter(g, k, node(o.id).transform.position[0], node(o.id).transform.position[1]);
      return !!f.at && Math.abs(x - g.bed.x0 - f.at[0] - f.plate!.x) < 0.01 && Math.abs(y - g.bed.y0 - f.at[1] - f.plate!.y) < 0.01;
    });
    if (was.bed) {
      if (checkSetup(cat, { ...setup, bedType: BEDS[was.bed] ?? was.bed }).issues.some((i) => i.code === 'plate-type') || !has(BEDS, was.bed)) gone.push(`the kind of build plate of ${pl.name}, which does not fit ${sc.model!.name}`);
      else out.bed = was.bed;
    }
    if (was.vase) out.vase = true;
    if (own && still && was.tower) out.tower = was.tower;
    if (own && was.nozzles && ['Auto For Flush', 'Auto For Match', 'Manual'].includes(was.nozzles.mode)) {
      const nozzles = sc.model!.extruders.length, chosen = slots.some((s) => s.extruder !== 'auto');
      out.mapMode = nozzles > 1 && chosen && slots.every((s) => s.extruder !== 'auto') ? 'Manual' : was.nozzles.mode;
      out.maps = slots.map((s) => (s.extruder !== 'auto' ? s.extruder + 1 : Math.min(nozzles, was.nozzles!.of.find((x) => x.filamentId === s.id)?.nozzle ?? 1)));
    }
    const all = slots.map((_, i) => i + 1);
    /** The order with the filaments of this design: every one once. */
    const order = (ids: readonly string[]) => { const o = [...new Set(ids.map(numberOf))]; return o.includes(0) ? null : [...o, ...all.filter((n) => !o.includes(n))]; };
    const first = was.first && order(was.first), later = was.later?.map((l) => ({ from: l.from, to: l.to, order: order(l.order) }));
    if (first) out.first = first;
    if (later?.length && later.every((l) => l.order)) out.later = later as NonNullable<FilePlatePlan['later']>;
    if (first === null || later?.some((l) => !l.order)) gone.push(`the order of the filaments on ${pl.name}, because one of them is gone`);
    if (was.events?.length) {
      const happens = was.events.map((e) => ({ z: e.z, kind: e.kind, filament: e.kind === 'filament' ? numberOf(e.filamentId) : 0, code: e.kind === 'code' ? e.code : '' })).sort((a, b) => a.z - b.z);
      if (!on.length) return out;
      if (!same) gone.push(`pauses and changes at certain heights on ${pl.name}, because its parts are not the same any more`);
      else if (happens.some((e) => e.kind === 'filament' && !e.filament)) gone.push(`changes of filament at certain heights on ${pl.name}, because one filament is gone`);
      else {
        out.events = happens.filter((e) => own || e.kind !== 'code');
        if (out.events.some((e) => e.kind === 'code')) warn(`The saved file will carry code from ${file.name} at certain heights on ${pl.name}, as you chose. You can leave it out on the Optimise page.`);
      }
    }
    return out;
  });
  const other = new Set(objects.filter((o) => otherMaterials(project, file, node(o.id))).map((o) => o.id));
  const rinse = project.printing.plates.map((pl, k): FilePlan['rinse'][number] => {
    const on = objects.filter((o) => plateOf.get(o.id) === k), ids = new Set(on.flatMap((o) => { const n = node(o.id), t = touchingIn(project, n); return [...t.prints, ...((n.support ?? 'off') === 'off' ? [] : [t.contact, t.body])]; }));
    // Which nozzle prints a filament is only known where the file says so; else they may share one.
    const { mapMode, maps } = plates[k]!, nozzle = (i: number): number => (mapMode === 'Manual' ? maps?.[i] ?? 1 : 1), used = slots.flatMap((s, i) => (ids.has(s.id) ? [{ type: s.type, nozzle: nozzle(i) }] : []));
    const types = [...new Set(used.map((u) => u.nozzle))].map((z) => used.filter((u) => u.nozzle === z).map((u) => u.type)).filter(mixes).flat();
    return types.length ? { types: [...new Set(types)].sort(), kept: own && on.every((o) => !other.has(o.id) && node(o.id).filePrint?.plate?.id === pl.id) } : null;
  });
  const flush = own && file.flush && file.flush.filaments.length === slots.length && file.flush.filaments.every((f, i) => f.id === slots[i]!.id && f.hex === slots[i]!.hex && f.type === slots[i]!.type) &&
    file.flush.matrix.length === slots.length ** 2 * sc.model.extruders.length && [...file.flush.matrix, ...(file.flush.multiplier ?? [])].every((v) => /^\d{1,5}(\.\d{1,9})?$/.test(v)) ? file.flush : null;

  if (own && file.flush && !flush) gone.push('how much is flushed between two filaments, because the filaments were changed');

  const fresh = objects.filter((o) => !node(o.id).filePrint).map((o) => `“${o.name}”`);
  if (fresh.length) warn(`${few(fresh)} ${fresh.length === 1 ? 'was' : 'were'} cut, reshaped or added after ${file.name} was opened. ${fresh.length === 1 ? 'It prints' : 'They print'} with the settings for the whole file, without painting, helper shapes or settings of a part.`);
  const missing = [...gone, ...(file.left?.length ? [few(file.left.map((l) => l.charAt(0).toLowerCase() + l.slice(1)), 8)] : [])];
  if (missing.length) warn(`Not saved from ${file.name}: ${missing.join('; ')}.`);

  const inTurn = project.printing.plates.flatMap((pl, k) => ((file.order && has(file.order, pl.id) ? file.order[pl.id] : globalSettings.print_sequence) === 'by object' ? [k] : []));
  return {
    ok: true,
    plan: {
      strategy: project.printing.optimisation.strategy,
      machinePreset: mp,
      process,
      globalSettings,
      structural: process,
      precision: process,
      structuralLayerMm: layer,
      precisionLayerMm: layer,
      objects: plans,
      nozzle: null,
      notes: [],
      fromFile: { warnings, partOf, inTurn, filaments, code, standard: (file.standard ?? []).filter((k) => has(globalSettings, k)), copyOf, helpers, layers, ears, plates, remade: objects.filter((o) => other.has(o.id) && !comesOff(project, node(o.id))).map((o) => o.id), rinse, flush: flush && { matrix: flush.matrix, ...(flush.multiplier && { multiplier: flush.multiplier }) } },
    },
  };
}

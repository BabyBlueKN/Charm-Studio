/**
 * The print plan of a project that prints with the settings of an opened Bambu Studio or OrcaSlicer file (W-26d).
 * The file's values go on top of Bambu Studio's own print profile. A document is as untrusted as the file was, so
 * every value is checked again here, and only names in `PRINT_SETTINGS`, `FILAMENT_SETTINGS` and the code lists pass.
 */
import { checkSetup, type BambuCatalog } from '@charm-studio/catalog';
import { fixedPrintPart, type FilePartSettings, type FilePrintSettings, type FileValues, type Project, type SceneNode } from '@charm-studio/document';
import type { ObjectFeatures } from './features';
import { allowedFilamentValue, allowedValue, CODE_NAMES, FILAMENT_CODE_NAMES, printSetting, type PrintSetting } from './printSettings';
import { processesFor, type PlanObject, type PlanRange, type PlanResult, type Settings } from './strategy';

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const cookie = (n: SceneNode): boolean => fixedPrintPart(n.kind) || (n.kind === 'primitive' && n.fitStep !== undefined);

/** The file whose settings this project prints with. Cookie parts keep their own standard, so a design that holds one never uses them. */
export function fileInUse(project: Project): FilePrintSettings | null {
  const f = project.printing.fromFile;
  return f?.use && !Object.values(project.nodes).some(cookie) ? f : null;
}

/** Settings are there and wanted, but a cookie part keeps them from being used. */
export const fileHeldBack = (project: Project): FilePrintSettings | null => (project.printing.fromFile?.use && !fileInUse(project) ? project.printing.fromFile : null);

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

  const partOf = together(project, objects.map((o) => o.id), plateOf), mainOf = new Map(partOf);
  const heights: number[] = [layer];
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
      fromFile: { warnings, partOf, inTurn, filaments, code },
    },
  };
}

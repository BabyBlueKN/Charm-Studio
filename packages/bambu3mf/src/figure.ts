/**
 * The parts of a figure as a Bambu Studio project: laid on plates, with a filament for every colour. Parts printed with the same filaments lie
 * together, so that a plate of one colour needs no change of filament. Uses complete presets only; the file is not sliced here.
 */
import { makeSetup, plateGeometry, printerById, type BambuCatalog, type PresetData, type VendorPresetData } from '@charm-studio/catalog';
import { modelingDefaults, printingDefaults, splitterDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings, type FilamentSlot } from '@charm-studio/document';
import { planPrint, type ObjectFeatures } from '@charm-studio/printopt';
import { headRoom, layersOfPart, layOut, placesOf, platesNamed, type Ordered, type OrderPart } from './order';
import { buildBambuProject, type BambuExportResult } from './project';
import { MOST_PAINTED } from './writer';

export type FigurePart = OrderPart;
export interface FigureInput {
  title: string;
  catalog: BambuCatalog;
  presets: PresetData;
  vendorPresets?: VendorPresetData | null;
  printerId: string;
  filaments: readonly Omit<FilamentSlot, 'id'>[];
  /** Lying as they are printed, in mm. */
  parts: readonly FigurePart[];
  /** Parts with several filaments are printed one after another ("by object"), each with a purge piece in place of the prime tower. */
  inTurn?: boolean;
  /** Each part with several filaments gets a plate, with a prime tower of its own. */
  alone?: boolean;
  /** Plastic of each filament that goes into the purge piece after a change, mm³. */
  purgeMm3?: number;
  /** As in `BambuExportInput`. */
  layoutOnly?: boolean;
}
export type FigureResult = Exclude<BambuExportResult, { ok: true }> | (Extract<BambuExportResult, { ok: true }> & Ordered);

const fail = (message: string): FigureResult => ({ ok: false, issues: [{ severity: 'error', message }] });

export function buildFigureProject({ title, catalog, presets, vendorPresets, printerId, filaments, parts, inTurn, alone: apart, purgeMm3, layoutOnly }: FigureInput): FigureResult {
  const D = splitterDefaults.project, model = printerById(catalog, printerId);
  if (!model) return fail('Choose your printer first.');
  if (!model.presets.some((p) => p.nozzleMm === D.nozzleMm)) return fail(`${model.name} has no settings for a ${D.nozzleMm} mm nozzle.`);
  if (!parts.length) return fail('There is no part to save.');
  if (inTurn && parts.some((p) => p.beside)) return fail('A support that only touches cannot be printed when the parts are printed one after another.');
  // Only filaments that are used, in the order given.
  const usedBy = parts.map((p) => {
    const used = new Set<number>(), n = p.indices.length / 3;
    for (let t = 0; t < n; t++) used.add(p.paint?.[t] || p.filament);
    return [...used].sort((a, b) => a - b);
  });
  const used = [...new Set(usedBy.flat())].sort((a, b) => a - b);
  if (used.some((f) => !filaments[f - 1])) return fail('A part has a colour without a filament.');
  if (used.length > MOST_PAINTED) return fail(`Bambu Studio takes at most ${MOST_PAINTED} colours. Choose fewer colours.`);
  const numberOf = (f: number): number => used.indexOf(f) + 1, slots = used.map((f, i) => ({ ...filaments[f - 1]!, id: `colour-${i + 1}` }));

  const setup = makeSetup(model, D.nozzleMm), { width, depth } = modelingDefaults.buildPlate, geometry = plateGeometry(model, { width, depth, height: width }, printingDefaults.plateGapRatio);
  const boxes = parts.map((p, i) => {
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const points of [p.positions, p.beside?.positions ?? []]) for (let k = 0; k < points.length; k++) {
      const a = k % 3, v = points[k]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
    // Room for its brim beside the next part.
    for (const k of [0, 1] as const) { min[k] -= p.brimMm ?? 0; max[k] += p.brimMm ?? 0; }
    return { id: `part-${i + 1}`, min, max, extruders: model.extruders.map((_, e) => e) };
  });
  const supportId = (id: string): string => `${id}-support`, supportName = (i: number): string => `${parts[i]!.name}, support`;
  const features = boxes.flatMap((b, i) => [{ b, name: parts[i]!.name }, ...(parts[i]!.beside ? [{ b: { ...b, id: supportId(b.id) }, name: supportName(i) }] : [])]).map(({ b, name }): ObjectFeatures => {
    const heightMm = b.max[2] - b.min[2];
    return { id: b.id, name, role: 'part', heightMm, regions: [{ kind: 'structural', cls: 'structural', minZ: 0, maxZ: heightMm }], note: null };
  });
  const planned = planPrint(catalog, setup, features, D.strategy);
  if (!planned.ok) return fail(planned.error);
  const own = new Map<string, Record<string, string>>(boxes.flatMap((b, i) => { const { support, brimMm } = parts[i]!; return [[supportId(b.id), { enable_support: '0' }], [b.id, { ...(support === false && { enable_support: '0' }), ...(brimMm && { brim_type: 'outer_only', brim_width: String(brimMm) }) }]] as [string, Record<string, string>][]; }));
  const plan = { ...planned.plan, globalSettings: { ...planned.plan.globalSettings, ...D.settings }, objects: planned.plan.objects.map((o) => ({ ...o, settings: { ...o.settings, ...own.get(o.id) } })) };

  /** One height where all layers have it, else the top of each. */
  const layersOf = (i: number): number | number[] => {
    const tops = layersOfPart(presets, plan, boxes[i]!), first = tops[0]!;
    return tops.every((z, k) => Math.abs(z - (k + 1) * first) < 1e-6) ? first : tops;
  };
  const build = (alone: boolean): FigureResult => {
    const laid = layOut({ parts, boxes, usedBy, geometry, numberOf, room: headRoom(presets, plan.machinePreset.name), rules: { ...splitterDefaults.purge, ...(purgeMm3 && { volumeMm3: purgeMm3 }) }, layersOf, inTurn: !!inTurn, alone });
    if (!laid.ok) {
      const { names } = laid, one = names.length === 1;
      if (laid.why === 'head') return fail(`Bambu Studio does not say how much room the head of the ${model.name} needs between parts. Save it layer by layer instead.`);
      if (laid.why === 'plates') return fail(`The parts need more than ${printingDefaults.maxPlates} plates.`);
      return fail(laid.why === 'piece' ? `${names.join(', ')} ${one ? 'does' : 'do'} not fit on the plate of the ${model.name} together with the purge piece. Save it layer by layer, or cut ${one ? 'it' : 'them'} smaller first.`
        : `${names.join(', ')} ${one ? 'does' : 'do'} not fit on the plate of the ${model.name}. Cut ${one ? 'it' : 'them'} smaller first.`);
    }
    const { plateOf, meshes, extra, plates, turns, order, info } = laid;
    // Printed one after another, the parts go in the order of the project.
    const nameOf = new Map<string, Pick<FigurePart, 'name' | 'filament'>>(boxes.map((b, i) => [b.id, parts[i]!]));
    parts.forEach((p, i) => {
      if (!p.beside) return;
      const { id } = boxes[i]!, to = meshes.get(id)!.positions, by = [0, 1, 2].map((k) => to[k]! - p.positions[k]!), other = supportId(id);
      meshes.set(other, { indices: p.beside.indices, positions: Float64Array.from(p.beside.positions, (v, k) => v + by[k % 3]!) });
      plateOf.set(other, plateOf.get(id)!);
      nameOf.set(other, { name: supportName(i), filament: p.filament });
    });
    const ids = inTurn ? order : boxes.flatMap(({ id }) => (nameOf.has(supportId(id)) ? [id, supportId(id)] : [id])), result = buildBambuProject({
      project: {
        name: title, rootIds: ids, nodes: Object.fromEntries(ids.map((id) => [id, { name: nameOf.get(id)!.name, filamentId: slots[numberOf(nameOf.get(id)!.filament) - 1]?.id ?? slots[0]!.id }])),
        printing: { ...defaultPrintingSettings(), printer: setup, filaments: slots, plates: platesNamed(plates.map((l) => l.map(numberOf)), slots) },
      },
      catalog, presets, vendorPresets: vendorPresets ?? null, plan, geometry, plateOf, meshes, ...(turns.size && { inTurn: turns, extra }), ...(layoutOnly && { layoutOnly }),
    });
    return result.ok ? { ...result, plates: plates.map((l) => l.map(numberOf)), turns: info, pieces: laid.pieces, ...(layoutOnly && { places: placesOf(parts, boxes, laid, geometry) }) } : result;
  };
  const together = build(!!apart && !inTurn);
  // A plate with several colours also needs room for a prime tower.
  return together.ok || parts.length < 2 || inTurn || apart ? together : build(true);
}

/**
 * The parts of a figure as a Bambu Studio project: laid on plates, with a filament for every colour. Parts printed with the same filaments lie
 * together, so that a plate of one colour needs no change of filament. Uses complete presets only; the file is not sliced here.
 */
import { arrange, makeSetup, plateGeometry, printerById, type BambuCatalog, type PresetData, type VendorPresetData } from '@charm-studio/catalog';
import { modelingDefaults, printingDefaults, splitterDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings, type FilamentSlot } from '@charm-studio/document';
import { planPrint, type ObjectFeatures } from '@charm-studio/printopt';
import { buildBambuProject, type BambuExportResult, type PartMesh } from './project';
import { MOST_PAINTED } from './writer';

export interface FigurePart extends PartMesh {
  name: string;
  /** Its filament, counted from 1. `paint` has those of single triangles. */
  filament: number;
}
export interface FigureInput {
  title: string;
  catalog: BambuCatalog;
  presets: PresetData;
  vendorPresets?: VendorPresetData | null;
  printerId: string;
  filaments: readonly Omit<FilamentSlot, 'id'>[];
  /** Lying as they are printed, in mm. */
  parts: readonly FigurePart[];
}
export type FigureResult = Exclude<BambuExportResult, { ok: true }> | (Extract<BambuExportResult, { ok: true }> & { /** The filaments of each plate, counted from 1. */ plates: number[][] });

const fail = (message: string): FigureResult => ({ ok: false, issues: [{ severity: 'error', message }] });

export function buildFigureProject({ title, catalog, presets, vendorPresets, printerId, filaments, parts }: FigureInput): FigureResult {
  const D = splitterDefaults.project, model = printerById(catalog, printerId);
  if (!model) return fail('Choose your printer first.');
  if (!model.presets.some((p) => p.nozzleMm === D.nozzleMm)) return fail(`${model.name} has no settings for a ${D.nozzleMm} mm nozzle.`);
  if (!parts.length) return fail('There is no part to save.');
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
    for (let k = 0; k < p.positions.length; k++) {
      const a = k % 3, v = p.positions[k]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
    return { id: `part-${i + 1}`, min, max, extruders: model.extruders.map((_, e) => e) };
  });
  const features = boxes.map((b, i): ObjectFeatures => {
    const heightMm = b.max[2] - b.min[2];
    return { id: b.id, name: parts[i]!.name, role: 'part', heightMm, regions: [{ kind: 'structural', cls: 'structural', minZ: 0, maxZ: heightMm }], note: null };
  });
  const planned = planPrint(catalog, setup, features, D.strategy);
  if (!planned.ok) return fail(planned.error);
  const plan = { ...planned.plan, globalSettings: { ...planned.plan.globalSettings, ...D.settings } };

  /** The parts of one colour by colour, then those with several, which share plates or (`alone`) have one each. */
  const build = (alone: boolean): FigureResult => {
    const groups = new Map<string, number[]>();
    parts.forEach((_, i) => {
      const key = usedBy[i]!.length === 1 ? String(usedBy[i]![0]) : alone ? `part ${i}` : 'several';
      groups.set(key, [...(groups.get(key) ?? []), i]);
    });
    const meshes = new Map<string, PartMesh>(), plateOf = new Map<string, number>(), plates: number[][] = [];
    for (const list of groups.values()) {
      const r = arrange(geometry, list.map((i) => boxes[i]!), [], { spacingMm: printingDefaults.arrangeSpacingMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, maxPlates: printingDefaults.maxPlates, plateCount: 1 });
      const out = [...r.tooLarge, ...r.noRoom].map((id) => parts[boxes.findIndex((b) => b.id === id)]!.name);
      if (out.length) return fail(`${out.join(', ')} ${out.length === 1 ? 'does' : 'do'} not fit on the plate of the ${model.name}. Cut ${out.length === 1 ? 'it' : 'them'} smaller first.`);
      const first = plates.length;
      for (const m of r.moves) {
        const i = boxes.findIndex((b) => b.id === m.id), p = parts[i]!, k = first + m.plate;
        plateOf.set(m.id, k);
        plates[k] = [...new Set([...(plates[k] ?? []), ...usedBy[i]!])].sort((a, b) => a - b);
        // `moves` are for plates side by side, as `buildBambuProject` expects them: later groups start further on.
        meshes.set(m.id, { indices: p.indices, positions: Float64Array.from(p.positions, (v, j) => (j % 3 === 0 ? v + m.dx + first * geometry.pitchMm : j % 3 === 1 ? v + m.dy : v)), ...(p.paint && { paint: Uint8Array.from(p.paint, (f) => (f ? numberOf(f) : 0)) }) });
      }
    }
    if (plates.length > printingDefaults.maxPlates) return fail(`The parts need more than ${printingDefaults.maxPlates} plates.`);
    const ids = boxes.map((b) => b.id), result = buildBambuProject({
      project: {
        name: title, rootIds: ids, nodes: Object.fromEntries(ids.map((id, i) => [id, { name: parts[i]!.name, filamentId: slots[numberOf(parts[i]!.filament) - 1]?.id ?? slots[0]!.id }])),
        printing: { ...defaultPrintingSettings(), printer: setup, filaments: slots, plates: plates.map((list, k) => ({ id: `plate-${k + 1}`, name: list.length === 1 ? slots[numberOf(list[0]!) - 1]!.colourName : `${list.length} colours` })) },
      },
      catalog, presets, vendorPresets: vendorPresets ?? null, plan, geometry, plateOf, meshes,
    });
    return result.ok ? { ...result, plates: plates.map((l) => l.map(numberOf)) } : result;
  };
  const together = build(false);
  // A plate with several colours also needs room for a prime tower.
  return together.ok || parts.length < 2 ? together : build(true);
}

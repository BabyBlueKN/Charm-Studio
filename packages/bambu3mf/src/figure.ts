/**
 * The parts of a figure as a Bambu Studio project: laid on plates, with a filament for every colour. Parts printed with the same filaments lie
 * together, so that a plate of one colour needs no change of filament. Uses complete presets only; the file is not sliced here.
 */
import { makeSetup, plateGeometry, printerById, type BambuCatalog, type PresetData, type VendorPresetData } from '@charm-studio/catalog';
import { modelingDefaults, ownPrintDefaults, printingDefaults, splitterDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings, type FilamentSlot, type StrategyKind } from '@charm-studio/document';
import { NO_CHANGES, ownLayers, planPrint, withOwnChanges, type ObjectFeatures, type OwnChanges, type OwnValues, type PlanResult } from '@charm-studio/printopt';
import { headRoom, layersOfPart, layOut, placesOf, platesNamed, shellsOfPart, type Ordered, type OrderPart } from './order';
import { buildBambuProject, type BambuExportResult } from './project';
import { MOST_PAINTED } from './writer';

export type FigurePart = OrderPart & { /** What was changed for this part alone. */ own?: OwnValues };
/** How a figure is printed, where it is not as `splitterDefaults.project` says. */
export interface FigureWay { strategy?: StrategyKind; nozzleMm?: number; /** The plate; without: the usual one of the printer. */ bedType?: string | undefined; /** What was changed for all parts. */ own?: OwnValues }
export interface FigureInput extends FigureWay {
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
  /** One after another, but without purge pieces. */
  noPiece?: boolean;
  /** As in `BambuExportInput`. */
  layoutOnly?: boolean;
  estimate?: boolean;
}
export type FigureResult = Exclude<BambuExportResult, { ok: true }> | (Extract<BambuExportResult, { ok: true }> & Ordered);

const fail = (message: string): FigureResult => ({ ok: false, issues: [{ severity: 'error', message }] });

/** The plan of a figure's parts: one profile for all, with the changes in it. Without `parts` it is only the profile. */
export function planFigure(catalog: BambuCatalog, printerId: string, { strategy, nozzleMm, bedType, own = {} }: FigureWay, features: readonly ObjectFeatures[] = [], parts: readonly Pick<FigurePart, 'support' | 'brimMm' | 'own'>[] = []): PlanResult {
  const D = splitterDefaults.project, model = printerById(catalog, printerId), size = nozzleMm ?? D.nozzleMm, preset = model?.presets.find((p) => p.nozzleMm === size);
  if (!model) return { ok: false, error: 'Choose your printer first.' };
  if (!preset) return { ok: false, error: `${model.name} has no settings for a ${size} mm nozzle.` };
  const planned = planPrint(catalog, { ...makeSetup(model, size), ...(bedType && { bedType }) }, [...features], strategy ?? D.strategy, null, [], ownLayers({ ...NO_CHANGES, all: own }, preset));
  if (!planned.ok) return planned;
  const needs = new Map(features.map((f, i) => { const { support, brimMm } = parts[i]!; return [f.id, { ...(support === false && { enable_support: '0' }), ...(brimMm && { brim_type: 'outer_only', brim_width: String(brimMm) }) }]; }));
  const plan = { ...planned.plan, globalSettings: { ...planned.plan.globalSettings, ...D.settings }, objects: planned.plan.objects.map((o) => ({ ...o, settings: { ...o.settings, ...needs.get(o.id) } })) };
  // A brim that holds a part of its own stays, whatever is chosen for all.
  const changes: OwnChanges = { all: own, parts: Object.fromEntries(features.flatMap((f, i) => { const { brimMm, own: mine } = parts[i]!, v = { ...(brimMm && (own.brim_type || own.brim_width) && { brim_type: 'outer_only', brim_width: String(brimMm) }), ...mine }; return Object.keys(v).length ? [[f.id, v]] : []; })) };
  return { ok: true, plan: withOwnChanges(plan, changes) };
}

export function buildFigureProject({ title, catalog, presets, vendorPresets, printerId, filaments, parts, inTurn, alone: apart, purgeMm3, noPiece, layoutOnly, estimate, ...way }: FigureInput): FigureResult {
  const model = printerById(catalog, printerId), profile = planFigure(catalog, printerId, way);
  if (!model || !profile.ok) return fail(profile.ok ? 'Choose your printer first.' : profile.error);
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

  const setup = { ...makeSetup(model, way.nozzleMm ?? splitterDefaults.project.nozzleMm), ...(way.bedType && { bedType: way.bedType }) }, { width, depth } = modelingDefaults.buildPlate, geometry = plateGeometry(model, { width, depth, height: width }, printingDefaults.plateGapRatio);
  const boxes = parts.map((p, i) => {
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < p.positions.length; k++) {
      const a = k % 3, v = p.positions[k]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
    // Room for its brim beside the next part.
    const own = { ...way.own, ...(p.brimMm && { brim_type: 'outer_only', brim_width: String(p.brimMm) }), ...p.own }, brim = own.brim_type === 'outer_only' ? Number(own.brim_width ?? ownPrintDefaults.usualBrimMm) : 0;
    for (const k of [0, 1] as const) { min[k] -= brim; max[k] += brim; }
    return { id: `part-${i + 1}`, min, max, extruders: model.extruders.map((_, e) => e) };
  });
  const features = boxes.map((b, i): ObjectFeatures => {
    const heightMm = b.max[2] - b.min[2];
    return { id: b.id, name: parts[i]!.name, role: 'part', heightMm, regions: [{ kind: 'structural', cls: 'structural', minZ: 0, maxZ: heightMm }], note: null };
  });
  const planned = planFigure(catalog, printerId, way, features, parts);
  if (!planned.ok) return fail(planned.error);
  const { plan } = planned;

  /** One height where all layers have it, else the top of each. */
  const layersOf = (i: number): number | number[] => {
    const tops = layersOfPart(presets, plan, boxes[i]!), first = tops[0]!;
    return tops.every((z, k) => Math.abs(z - (k + 1) * first) < 1e-6) ? first : tops;
  };
  const room = headRoom(presets, plan.machinePreset.name), build = (alone: boolean): FigureResult => {
    const laid = layOut({ parts, boxes, usedBy, geometry, numberOf, room, rules: { ...splitterDefaults.purge, ...(purgeMm3 && { volumeMm3: purgeMm3 }) }, layersOf, rulesOf: (i) => ({ shells: shellsOfPart(presets, plan, boxes[i]!.id, layersOfPart(presets, plan, boxes[i]!), splitterDefaults.purge.shells) }), inTurn: !!inTurn, alone, ...(noPiece && { noPiece }) });
    if (!laid.ok) {
      const { names } = laid, one = names.length === 1;
      if (laid.why === 'head') return fail(`Bambu Studio does not say how much room the head of the ${model.name} needs between parts. Save it layer by layer instead.`);
      if (laid.why === 'plates') return fail(`The parts need more than ${printingDefaults.maxPlates} plates.`);
      return fail(laid.why === 'piece' ? `${names.join(', ')} ${one ? 'does' : 'do'} not fit on the plate of the ${model.name} together with the purge piece. Save it layer by layer, or cut ${one ? 'it' : 'them'} smaller first.`
        : `${names.join(', ')} ${one ? 'does' : 'do'} not fit on the plate of the ${model.name}. Cut ${one ? 'it' : 'them'} smaller first.`);
    }
    const { plateOf, meshes, extra, plates, turns, order, info } = laid;
    // Printed one after another, the parts go in the order of the project.
    const ids = inTurn ? order : boxes.map((b) => b.id), nameOf = new Map(boxes.map((b, i) => [b.id, parts[i]!])), result = buildBambuProject({
      project: {
        name: title, rootIds: ids, nodes: Object.fromEntries(ids.map((id) => [id, { name: nameOf.get(id)!.name, filamentId: slots[numberOf(nameOf.get(id)!.filament) - 1]?.id ?? slots[0]!.id }])),
        printing: { ...defaultPrintingSettings(), printer: setup, filaments: slots, plates: platesNamed(plates.map((l) => l.map(numberOf)), slots) },
      },
      catalog, presets, vendorPresets: vendorPresets ?? null, plan, geometry, plateOf, meshes, ...(turns.size && { inTurn: turns, extra }), ...(layoutOnly && { layoutOnly }), ...(estimate && { estimate }),
    });
    return result.ok ? { ...result, plates: plates.map((l) => l.map(numberOf)), turns: info, pieces: laid.pieces, ...(layoutOnly && { places: placesOf(parts, boxes, laid, geometry), blocks: laid.blocks, ...(turns.size && { headMm: room.aroundMm }) }) } : result;
  };
  const together = build(!!apart && !inTurn);
  // A plate with several colours also needs room for a prime tower.
  return together.ok || parts.length < 2 || inTurn || apart ? together : build(true);
}

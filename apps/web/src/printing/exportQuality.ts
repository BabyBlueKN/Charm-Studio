/**
 * Print settings in saved files, with a choice of quality (owner, 2026-12-19: "exports should have the
 * option to carry print settings, with multiple options to pick such as fast, fine detail, ultra fine
 * detail"). Every choice prints in zones: walls and backing at one layer height, raised detail and the
 * cutter's last 5 mm finer (R23.5 section 4.1: "keep the last 5 mm fine"). The standard's settings for
 * every cookie part are put on top of the chosen profiles (R23.5 section 4). Files with settings are not
 * sliced or tested by the program, and say so in their name.
 */
import { sameSetting } from '@charm-studio/catalog';
import { cutterPrintDefaults, handlePrintDefaults, splitterDefaults } from '@charm-studio/defaults';
import { brimFixed, hasFixedPrintPart, subtreeIds, textsOf, type PartBrim, type PartIroning, type Project, type SceneNode } from '@charm-studio/document';
import type { CustomStrategy, StrategyKind } from '@charm-studio/document';
import type { FileValues, PartSupport } from '@charm-studio/document';
import { printSetting, type PlanObject, type PlanRange, type PlanResult, type Settings } from '@charm-studio/printopt';

export type ExportQuality = 'shapes' | 'fast' | 'fine' | 'ultra';

export const EXPORT_QUALITIES: readonly { id: ExportQuality; name: string; description: string }[] = [
  { id: 'fast', name: 'Fast', description: 'Thicker layers. Quickest to print; fine lines show their layers more.' },
  { id: 'fine', name: 'Fine detail', description: 'Thicker layers for the base and the walls, fine layers for the picture and the cutting edge.' },
  { id: 'ultra', name: 'Ultra fine detail', description: 'Thin layers everywhere, the finest picture. Takes much longer.' },
  { id: 'shapes', name: 'Shapes only', description: 'No print settings: you choose them in Bambu Studio. Set Wall generator to Arachne there.' },
];

/** Layer heights as a share of the nozzle: [walls and backing, picture and cutting edge]. Fine detail is the Intelligent recipe. */
const RATIOS: Record<Exclude<ExportQuality, 'shapes' | 'fine'>, [number, number]> = { fast: [0.7, 0.4], ultra: [0.4, 0.2] };

/** The planner strategy for a quality, kept inside what the printer can print. */
export function strategyFor(q: Exclude<ExportQuality, 'shapes'>, nozzleMm: number, layer: { min: number; max: number }): { kind: StrategyKind; custom: CustomStrategy | null } {
  if (q === 'fine') return { kind: 'intelligent', custom: null };
  const clamp = (h: number) => Math.round(Math.min(layer.max, Math.max(layer.min, h)) * 100) / 100;
  const [s, d] = RATIOS[q];
  return { kind: 'custom', custom: { structuralLayerMm: clamp(s * nozzleMm), precisionLayerMm: clamp(d * nozzleMm) } };
}

/**
 * R23.5 section 4 for every cookie part, whatever the quality: 100 % zig-zag fill, three walls, Arachne,
 * no supports, no extra XY clearance, 0.004 mm resolution and 0.010 mm gap closing.
 */
export const STANDARD_PART_SETTINGS: Settings = {
  sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag', wall_loops: '3', wall_generator: 'arachne',
  enable_support: '0', xy_hole_compensation: '0', xy_contour_compensation: '0', resolution: '0.004', slice_closing_radius: '0.010',
};

const COOKIE_ROLES = new Set(['stamp', 'cutter', 'handle', 'detail', 'text']);

/** The plan with the standard's settings on every cookie part. A new plan; the old one is unchanged. */
export function withStandardSettings(plan: PlanResult): PlanResult {
  if (!plan.ok) return plan;
  return {
    ...plan,
    plan: {
      ...plan.plan,
      objects: plan.plan.objects.map((o) => (COOKIE_ROLES.has(o.role) ? { ...o, settings: { ...o.settings, ...STANDARD_PART_SETTINGS } } : o)),
    },
  };
}

/** Arachne: lines as wide as the shape asks for. Lines of one width leave thin strokes out or fill them with dabs. */
const FOLLOWS = { wall_generator: 'arachne' } as const;
/** Small text or artwork: a text, flat artwork, or something with text in it or put on it. Beside cookie parts, every part. */
export const isDrawn = (project: Project, id: string): boolean =>
  project.nodes[id]?.kind === 'profile' || subtreeIds(project, id).some((k) => { const n = project.nodes[k]!; return n.visible && (n.kind === 'text' || textsOf(n).length > 0); }) || project.rootIds.some((k) => project.nodes[k]!.visible && hasFixedPrintPart(project, k));

/**
 * Small text and artwork print with Arachne (owner, 2027-01-01). Beside cookie parts that holds for the whole file, so that loose
 * shapes and opened models have it too and Bambu Studio shows it for the print. In other designs it goes on what `isDrawn` says. A file opened with its own settings keeps them.
 */
export function withThinLines(result: PlanResult, project: Project): PlanResult {
  if (!result.ok) return result;
  const { plan } = result;
  if (plan.objects.some((o) => hasFixedPrintPart(project, o.id))) return { ...result, plan: { ...plan, globalSettings: { ...plan.globalSettings, ...FOLLOWS } } };
  return { ...result, plan: { ...plan, objects: plan.objects.map((o) => (isDrawn(project, o.id) ? { ...o, settings: { ...o.settings, ...FOLLOWS } } : o)) } };
}
/** Where the plan prints with Arachne: everywhere, on some parts, or nowhere. */
export function thinLinesIn(result: PlanResult | null): 'all' | 'some' | null {
  if (!result?.ok) return null;
  const { globalSettings, objects } = result.plan, all = globalSettings.wall_generator, n = objects.filter((o) => (o.settings.wall_generator ?? all) === FOLLOWS.wall_generator).length;
  return n === 0 ? null : n === objects.length ? 'all' : 'some';
}

/** What another process than the one of the set does otherwise, as far as one part can have it: that goes on the part itself. */
const otherwise = (own: Settings, set: Settings): Settings =>
  Object.fromEntries(Object.entries(own).filter(([k, v]) => (printSetting(k)?.scope ?? 'print') !== 'print' && !sameSetting(v, set[k])));

/**
 * Handles print by their own recipe whatever the quality of the set (V7.1 "Printing handles"): fine layers for the part that
 * goes into the stamp, which end on its lugs, ribs and the stamp's back, and normal ones above. `recipe` is a plan with those
 * layers. `sharing`: parts on a plate with several filaments, where Bambu Studio wants the same layers for every part.
 */
export function withHandleRecipe(result: PlanResult, recipe: PlanResult, handles: ReadonlySet<string>, sharing: ReadonlySet<string>): PlanResult {
  if (!result.ok) return result;
  if (!recipe.ok) return recipe;
  const process = otherwise(recipe.plan.process.settings, result.plan.process.settings);
  const objects = result.plan.objects.map((o) => {
    const handle = handles.has(o.id) && recipe.plan.objects.find((h) => h.id === o.id);
    if (!handle) return o;
    if (sharing.has(o.id)) return { ...o, note: o.note ?? 'It prints with the same layers as the other parts, because this plate has more than one filament. On a plate of its own it gets the finer layers made for handles.' };
    return { ...o, ...handle, recipe: 'handle' as const, settings: { ...o.settings, ...process, ...handle.settings, ...handlePrintDefaults.settings, layer_height: String(handle.layerHeightMm) } };
  });
  return { ...result, plan: { ...result.plan, objects } };
}

/** What the recipe calls the solid fill: with 100 % fill Bambu Studio draws a part of it as sparse infill, which would go at the full speed the filament allows. */
const SOLID = ['inner_wall_speed', 'internal_solid_infill_speed', 'sparse_infill_speed'] as const;

/** The ranges cut at some heights too, with the same layers: on a plate that shares its layers every part gets the same cuts. */
const cutAt = (ranges: readonly PlanRange[], heights: readonly number[]): PlanRange[] =>
  ranges.flatMap((r) => {
    const at = [r.minZ, ...heights.filter((z) => z > r.minZ + 1e-6 && z < r.maxZ - 1e-6), r.maxZ];
    return at.slice(1).map((maxZ, i) => ({ ...r, minZ: at[i]!, maxZ, layers: Math.max(1, Math.round((maxZ - at[i]!) / r.layerHeightMm)), settings: { ...r.settings } }));
  });

/**
 * Cutters of 17 mm print by the recipe of R23.5 section 4.1. `process` is the Bambu Studio process it starts from. On a plate with
 * several filaments (`sharing`, a list for each plate) Bambu Studio wants the same layers for every part: there a cutter keeps the
 * plate's layers, and only the speeds, widths and solid layers are the recipe's.
 *
 * Bambu Studio has one acceleration for the outer walls of a whole file and ignores one in a height range. So the recipe's is used in
 * a file of cutters alone, at its value for the cutting edge; other parts would lose their own.
 */
export function withCutterRecipe(result: PlanResult, process: Settings, cutters: ReadonlySet<string>, sharing: readonly (readonly string[])[]): PlanResult {
  if (!result.ok) return result;
  const { plan } = result, C = cutterPrintDefaults;
  // The ranges reach from the plate to the cutting edge, so the layer height of the process itself is never used.
  const { layer_height: _, ...base } = otherwise(process, plan.process.settings);
  const recipe = new Set(plan.objects.filter((o) => cutters.has(o.id) && !o.note && Math.abs(o.heightMm - C.heightMm) < 1e-3).map((o) => o.id));
  if (!recipe.size) return result;
  // One value for each kind of nozzle, as the process itself has it.
  const each = (k: string, v: number) => (Array.isArray(process[k]) ? process[k].map(() => String(v)) : String(v));
  const settingsOf = (r: (typeof C.ranges)[number]): Settings => ({
    ...Object.fromEntries((['outer_wall_speed', 'top_surface_speed'] as const).map((k) => [k, each(k, r.outer)])),
    ...Object.fromEntries(SOLID.map((k) => [k, each(k, r.inner)])),
    ...(r.wide && { sparse_infill_line_width: String(C.fillLineMm), internal_solid_infill_line_width: String(C.fillLineMm) }),
  });
  const kind = (z: number) => (z < 4 ? 'cutter-lip' : z < 12 ? 'cutter-wall' : 'cutter-blade');
  const own = C.ranges.map((r): PlanRange => ({
    minZ: r.minZ, maxZ: r.maxZ, kind: kind(r.minZ), cls: r.minZ < 12 ? 'structural' : 'precision', layerHeightMm: r.layerMm,
    layers: Math.round((r.maxZ - r.minZ) / r.layerMm), settings: { layer_height: String(r.layerMm), ...settingsOf(r) },
  }));
  const cuts = C.ranges.slice(1).map((r) => r.minZ);
  const shares = new Set(sharing.filter((ids) => ids.some((id) => recipe.has(id))).flat());
  const objects = plan.objects.map((o): PlanObject => {
    const ranges = shares.has(o.id) ? cutAt(o.ranges, cuts) : o.ranges;
    if (!recipe.has(o.id)) return shares.has(o.id) ? { ...o, ranges } : o;
    const settings = { ...o.settings, ...base, ...C.settings, ...STANDARD_PART_SETTINGS };
    if (!shares.has(o.id)) return { ...o, settings, ranges: own, recipe: 'cutter', note: CUTTER_NOTE };
    const at = (z: number) => C.ranges.find((r) => z < r.maxZ) ?? C.ranges.at(-1)!;
    return { ...o, settings, recipe: 'cutter', note: CUTTER_SHARES, ranges: ranges.map((r) => ({ ...r, settings: { layer_height: r.settings.layer_height!, ...settingsOf(at((r.minZ + r.maxZ) / 2)) } })) };
  });
  const slow = plan.objects.every((o) => recipe.has(o.id)) && { outer_wall_acceleration: each('outer_wall_acceleration', Math.min(...C.ranges.map((r) => r.acceleration))) };
  return { ...result, plan: { ...plan, objects, globalSettings: { ...plan.globalSettings, ...slow } } };
}
/**
 * Section 4.1 again: "Keep the PETG ceiling at 8 mm³/s". Bambu Studio has this limit on the filament, not on a part, so
 * everything that a file with such a cutter prints in the same PETG goes no faster either.
 */
export function withPetgLimit(result: PlanResult, project: Project): PlanResult {
  if (!result.ok) return result;
  const { filaments } = project.printing;
  const used = result.plan.objects.filter((o) => o.recipe === 'cutter').map((o) => filaments.find((f) => f.id === project.nodes[o.id]?.filamentId) ?? filaments[0]);
  const maxFlow = Object.fromEntries(used.flatMap((f) => (f?.type.startsWith('PETG') ? [[f.id, cutterPrintDefaults.petgFlowMm3S]] : [])));
  return { ...result, plan: { ...result.plan, maxFlow } };
}
export const CUTTER_NOTE = 'It prints slowly, most of all in the last 5 mm, for a clean cutting edge. This has not been tested in print yet.';
const CUTTER_SHARES = 'It prints slowly, for a clean cutting edge, but with the same layers as the other parts, because this plate has more than one filament. This has not been tested in print yet.';

/** `ears` was offered until 2026-12-24. Bambu Studio only makes ears that somebody placed by hand, so such a part never had a brim. */
const BRIM: Record<PartBrim, string> = { none: 'no_brim', ears: 'no_brim', full: 'outer_only' };
const IRONING: Record<PartIroning, string> = { off: 'no ironing', topmost: 'topmost', top: 'top' };

/**
 * Brim and seam chosen on a part (Orca research items 1 and 3). Nothing chosen writes nothing, so the
 * slicer's preset decides as before. The standard sets neither, and handles never carry a brim.
 */
export function printExtras(node: SceneNode): Settings {
  const out: Settings = {};
  if (node.brim && !brimFixed(node.kind)) out.brim_type = BRIM[node.brim];
  if (node.seam) out.seam_position = node.seam;
  if (node.ironing) out.ironing_type = IRONING[node.ironing];
  return out;
}

/** Bambu measures the threshold from horizontal, our search from vertical. */
export function withPartSupports(result: PlanResult, project: Project): PlanResult {
  if (!result.ok) return result;
  const objects = result.plan.objects.map(o => {
    const node = project.nodes[o.id];
    if (!node) return o;
    if (hasFixedPrintPart(project, o.id)) return { ...o, settings: { ...o.settings, ...STANDARD_PART_SETTINGS, ...printExtras(node) } };
    return { ...o, settings: { ...o.settings, ...supportSettings(node.support ?? 'off'), ...printExtras(node) } };
  });
  return { ...result, plan: { ...result.plan, objects } };
}

const supportSettings = (mode: PartSupport): Settings => ({
  enable_support: mode === 'off' ? '0' : '1',
  support_type: mode === 'tree' ? 'tree(auto)' : 'normal(auto)',
  support_threshold_angle: String(90 - splitterDefaults.wayUp.overhangDeg),
});

/** The support a file asks for, in the app's own three choices. */
export const fileSupport = (project: FileValues, object: FileValues = {}): PartSupport => {
  const v = (k: string) => String(object[k] ?? project[k] ?? '');
  return v('enable_support') !== '1' ? 'off' : v('support_type').startsWith('tree') ? 'tree' : 'normal';
};

/**
 * Settings from an opened file, with what the user has chosen on a part since. While the choice of support is still
 * the file's, the file's own way of supporting stays (its angle, or only where painted). Parts that are one object
 * share the settings of the first of them.
 */
export function withFileParts(result: PlanResult, project: Project): PlanResult {
  if (!result.ok || !result.plan.fromFile) return result;
  const { plan } = result, file = plan.fromFile!, mainOf = new Map(file.partOf), warnings = [...file.warnings];
  const objects = plan.objects.map((o) => {
    const node = project.nodes[o.id];
    if (!node) return o;
    const mode = node.support ?? 'off';
    const { ironing_type: ironing, ...extras } = printExtras(node);
    const chosen = { ...(mode === fileSupport(plan.globalSettings as FileValues, o.settings as FileValues) ? {} : supportSettings(mode)), ...extras };
    const main = project.nodes[mainOf.get(o.id) ?? ''];
    if (main && (mode !== (main.support ?? 'off') || node.brim !== main.brim || node.seam !== main.seam))
      warnings.push(`“${node.name}” and “${main.name}” are one object in ${project.printing.fromFile!.name}, so supports, brim and the start of each layer are saved as chosen on “${main.name}”.`);
    return { ...o, settings: { ...o.settings, ...chosen }, ...(ironing !== undefined && { partSettings: { ...o.partSettings, ironing_type: ironing } }) };
  });
  return { ok: true, plan: { ...plan, objects, fromFile: { ...file, warnings } } };
}

const KEY = 'charm-studio:export-quality';

export function savedQuality(): ExportQuality {
  try {
    const v = localStorage.getItem(KEY);
    return EXPORT_QUALITIES.some((q) => q.id === v) ? (v as ExportQuality) : 'fine';
  } catch {
    return 'fine';
  }
}

export function saveQuality(q: ExportQuality): void {
  try {
    localStorage.setItem(KEY, q);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

/** What a saved file with settings is called: the quality, whether settings of the user's own are in it, and that it is not sliced or tested. */
export const qualitySuffix = (q: ExportQuality, own = false): string =>
  q === 'shapes' ? '-GeometryOnly' : `-${EXPORT_QUALITIES.find((x) => x.id === q)!.name.split(/\s+/).map((w) => w[0]!.toUpperCase() + w.slice(1)).join('')}${own ? '-OwnSettings' : ''}-NotSliced`;

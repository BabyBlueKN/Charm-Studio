/**
 * Print settings in saved files, with a choice of quality (owner, 2026-12-19: "exports should have the
 * option to carry print settings, with multiple options to pick such as fast, fine detail, ultra fine
 * detail"). Every choice prints in zones: walls and backing at one layer height, raised detail and the
 * cutter's last 5 mm finer (R23.5 section 4.1: "keep the last 5 mm fine"). The standard's settings for
 * every cookie part are put on top of the chosen profiles (R23.5 section 4). Files with settings are not
 * sliced or tested by the program, and say so in their name.
 */
import { sameSetting } from '@charm-studio/catalog';
import { handlePrintDefaults, splitterDefaults } from '@charm-studio/defaults';
import { brimFixed, hasFixedPrintPart, type PartBrim, type PartIroning, type Project, type SceneNode } from '@charm-studio/document';
import type { CustomStrategy, StrategyKind } from '@charm-studio/document';
import type { FileValues, PartSupport } from '@charm-studio/document';
import { printSetting, type PlanResult, type Settings } from '@charm-studio/printopt';

export type ExportQuality = 'shapes' | 'fast' | 'fine' | 'ultra';

export const EXPORT_QUALITIES: readonly { id: ExportQuality; name: string; description: string }[] = [
  { id: 'fast', name: 'Fast', description: 'Thicker layers. Quickest to print; fine lines show their layers more.' },
  { id: 'fine', name: 'Fine detail', description: 'Fast for the backing and walls, fine layers for the picture and the cutting edge. Follows the Optimise page when you change it there.' },
  { id: 'ultra', name: 'Ultra fine detail', description: 'Thin layers everywhere, the finest picture. Takes much longer.' },
  { id: 'shapes', name: 'Shapes only', description: 'No print settings: you choose them in Bambu Studio.' },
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

/**
 * Handles print by their own recipe whatever the quality of the set (V7.1 "Printing handles"): fine layers for the part that
 * goes into the stamp, which end on its lugs, ribs and the stamp's back, and normal ones above. `recipe` is a plan with those
 * layers. `sharing`: parts on a plate with several filaments, where Bambu Studio wants the same layers for every part.
 */
export function withHandleRecipe(result: PlanResult, recipe: PlanResult, handles: ReadonlySet<string>, sharing: ReadonlySet<string>): PlanResult {
  if (!result.ok) return result;
  if (!recipe.ok) return recipe;
  const set = result.plan.process.settings, own = recipe.plan.process.settings;
  // The set may stand on another process than the handles: what that one does otherwise goes on the handle itself.
  const process = Object.fromEntries(Object.entries(own).filter(([k, v]) => (printSetting(k)?.scope ?? 'print') !== 'print' && !sameSetting(v, set[k])));
  const objects = result.plan.objects.map((o) => {
    const handle = handles.has(o.id) && recipe.plan.objects.find((h) => h.id === o.id);
    if (!handle) return o;
    if (sharing.has(o.id)) return { ...o, note: o.note ?? 'It prints with the same layers as the other parts, because this plate has more than one filament. On a plate of its own it gets the finer layers made for handles.' };
    return { ...o, ...handle, settings: { ...o.settings, ...process, ...handle.settings, ...handlePrintDefaults.settings, layer_height: String(handle.layerHeightMm) } };
  });
  return { ...result, plan: { ...result.plan, objects } };
}

const BRIM: Record<PartBrim, string> = { none: 'no_brim', ears: 'brim_ears', full: 'outer_only' };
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

/** What a saved file with settings is called: the quality, and that it is not sliced or tested. */
export const qualitySuffix = (q: ExportQuality): string =>
  q === 'shapes' ? '-GeometryOnly' : `-${EXPORT_QUALITIES.find((x) => x.id === q)!.name.split(/\s+/).map((w) => w[0]!.toUpperCase() + w.slice(1)).join('')}-NotSliced`;

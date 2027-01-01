import type { FilamentSlot, PrinterSetup } from '@charm-studio/document';
import { genericPresetFor } from './presets';
import type { BambuCatalog, FilamentColour, FilamentPreset, FilamentProduct, MachinePreset, PrinterModel } from './types';

export interface CatalogIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
}

/**
 * Plate types Bambu Studio offers, with the filament bed-temperature field each one uses and the word a project file has for it
 * (`inFile`). Bambu Studio reads a word it does not know as a Cool Plate and says nothing: `tools/bambu/check-plates.ts` slices one
 * block on each.
 */
export const PLATE_TYPES = [
  { name: 'Cool Plate', temp: 'coolPlate', inFile: 'Cool Plate' },
  { name: 'Engineering Plate', temp: 'engineeringPlate', inFile: 'Engineering Plate' },
  { name: 'Smooth PEI Plate / High Temp Plate', temp: 'smoothPei', inFile: 'High Temp Plate' },
  { name: 'Textured PEI Plate', temp: 'texturedPei', inFile: 'Textured PEI Plate' },
] as const;

/** The word for a plate type in a Bambu Studio project file. */
export const plateInFile = (name: string): string => PLATE_TYPES.find((p) => p.name === name)?.inFile ?? name;

export const NOZZLE_MATERIAL_NAMES: Record<string, string> = {
  stainless_steel: 'Stainless steel',
  hardened_steel: 'Hardened steel',
  tungsten_carbide: 'Tungsten carbide',
  brass: 'Brass',
  E3D: 'E3D (hardened)',
};

export const materialName = (id: string): string => NOZZLE_MATERIAL_NAMES[id] ?? id;

export function printerById(cat: BambuCatalog, modelId: string): PrinterModel | undefined {
  return cat.printers.find((p) => p.id === modelId);
}

export function filamentById(cat: BambuCatalog, productId: string): FilamentProduct | undefined {
  return cat.filaments.find((f) => f.id === productId);
}

export function colourByCode(product: FilamentProduct, code: string): FilamentColour | undefined {
  return product.colours.find((c) => c.code === code);
}

/** Plate types the printer accepts. */
export function plateTypesFor(model: PrinterModel): string[] {
  return PLATE_TYPES.map((p) => p.name).filter((n) => !model.bedTypes.unsupported.includes(n));
}

/** A complete setup for a model with the same nozzle on every extruder. */
export function makeSetup(model: PrinterModel, nozzleMm: number, material?: string, flow = 'Standard'): PrinterSetup {
  const mat = material ?? model.nozzleMaterials?.[0] ?? 'hardened_steel';
  return {
    modelId: model.id,
    modelName: model.name,
    bedType: model.bedTypes.default,
    nozzles: model.extruders.map(() => ({ diameterMm: nozzleMm, material: mat, flow })),
  };
}

export interface SetupCheck {
  model: PrinterModel | null;
  /** Bambu Studio machine preset that matches the setup, when there is one. */
  preset: MachinePreset | null;
  issues: CatalogIssue[];
  /** Supported setups to offer instead when this one is not supported. */
  alternatives: { label: string; setup: PrinterSetup }[];
}

const mm = (x: number) => `${x} mm`;

/**
 * Check a printer setup against what Bambu Studio supports. Never changes the setup: unsupported
 * combinations come back as errors with supported alternatives.
 */
export function checkSetup(cat: BambuCatalog, setup: PrinterSetup): SetupCheck {
  const issues: CatalogIssue[] = [];
  const alternatives: SetupCheck['alternatives'] = [];
  const model = printerById(cat, setup.modelId) ?? null;
  if (!model) {
    issues.push({ severity: 'error', code: 'unknown-printer', message: `${setup.modelName} is not in the printer catalog (Bambu Studio profiles ${cat.source.profilesVersion}).` });
    return { model, preset: null, issues, alternatives };
  }
  if (setup.nozzles.length !== model.extruders.length) {
    issues.push({ severity: 'error', code: 'nozzle-count', message: `${model.name} has ${model.extruders.length} nozzle${model.extruders.length > 1 ? 's' : ''}; this setup lists ${setup.nozzles.length}.` });
    return { model, preset: null, issues, alternatives };
  }
  setup.nozzles.forEach((n, i) => {
    const ex = model.extruders[i]!;
    const where = ex.name ? `${ex.name} nozzle` : 'Nozzle';
    if (!model.nozzleDiametersMm.includes(n.diameterMm))
      issues.push({ severity: 'error', code: 'nozzle-size', message: `${where}: ${model.name} takes ${model.nozzleDiametersMm.map(mm).join(', ')} nozzles, not ${mm(n.diameterMm)}.` });
    if (!ex.variants.includes(n.flow)) issues.push({ severity: 'error', code: 'nozzle-flow', message: `${where}: "${n.flow}" is not offered (${ex.variants.join(', ')}).` });
    if (model.nozzleMaterials && !model.nozzleMaterials.includes(n.material))
      issues.push({ severity: 'warning', code: 'nozzle-material', message: `${where}: ${materialName(n.material)} is not a listed ${model.name} nozzle (${model.nozzleMaterials.map(materialName).join(', ')}).` });
    if (!(n.material in cat.nozzleHrc)) issues.push({ severity: 'error', code: 'nozzle-material', message: `${where}: unknown nozzle material "${n.material}".` });
  });
  const sizes = [...new Set(setup.nozzles.map((n) => n.diameterMm))];
  let preset: MachinePreset | null;
  if (sizes.length > 1) {
    if (model.mixedNozzleDiameters) {
      issues.push({ severity: 'warning', code: 'mixed-nozzles-unverified', message: `Bambu Studio lists rules for mixing nozzle sizes on ${model.name}, but this app has not yet checked such a project by slicing it. Treat it as untested.` });
    } else {
      const named = setup.nozzles.map((n, i) => `${model.extruders[i]!.name ?? `nozzle ${i + 1}`} ${mm(n.diameterMm)}`).join(' + ');
      issues.push({
        severity: 'error',
        code: 'mixed-nozzles-unsupported',
        message: `Bambu Studio ${cat.source.profilesVersion.slice(0, 5)} cannot slice ${model.name} with different nozzle sizes (${named}): every ${model.name} printer profile uses one size on all nozzles.`,
      });
      for (const s of sizes) alternatives.push({ label: `Use ${mm(s)} on every nozzle`, setup: { ...setup, nozzles: setup.nozzles.map((n) => ({ ...n, diameterMm: s })) } });
    }
    preset = model.presets.find((p) => p.nozzleMm === setup.nozzles[0]!.diameterMm) ?? null;
  } else {
    preset = model.presets.find((p) => p.nozzleMm === sizes[0]) ?? null;
    if (!preset && model.nozzleDiametersMm.includes(sizes[0]!))
      issues.push({ severity: 'error', code: 'no-preset', message: `Bambu Studio has no ${model.name} profile for a ${mm(sizes[0]!)} nozzle.` });
  }
  if (!plateTypesFor(model).includes(setup.bedType))
    issues.push({ severity: 'error', code: 'plate-type', message: `${model.name} does not take a ${setup.bedType}. Choose ${plateTypesFor(model).join(', ')}.` });
  return { model, preset, issues, alternatives };
}

/** Bambu filament presets that fit a machine preset. */
export function presetFor(product: FilamentProduct, machinePreset: string): FilamentPreset | undefined {
  return product.presets.find((p) => p.printerPresets.includes(machinePreset));
}

/** Catalog products Bambu Studio has a profile for on this setup (empty when the setup is unsupported). */
export function compatibleFilaments(cat: BambuCatalog, setup: PrinterSetup): FilamentProduct[] {
  const { preset } = checkSetup(cat, setup);
  if (!preset) return [];
  return cat.filaments.filter((f) => presetFor(f, preset.name));
}

export interface FilamentCheck {
  /** Bambu Studio filament preset used for this slot (catalog products only). */
  preset: FilamentPreset | null;
  issues: CatalogIssue[];
}

/** Materials that shrink as they cool; vendors ask for a closed printer. */
const ENCLOSED_TYPES = /^(ABS|ASA|PC|PA|PPA|PPS)(\d*|-.*)$/;
export const needsEnclosure = (product: FilamentProduct): boolean => product.enclosure === true || (ENCLOSED_TYPES.test(product.type.toUpperCase()) && !product.support);

/** Why a vendor filament has no settings on a printer preset, and what to do. */
export function noSettingsReason(product: FilamentProduct, machine: MachinePreset): string {
  const v = product.vendorData;
  const start = `No safe settings found for ${product.name} with ${machine.name}.`;
  if (machine.nozzleMm < 0.4 && v?.particles) return `${start} It contains particles that can block a ${machine.nozzleMm} mm nozzle. Use a 0.4 mm nozzle.`;
  if (v?.noSettings && product.presets.length === 0) return `${start} ${v.noSettings}`;
  return `${start} Choose another filament${machine.nozzleMm !== 0.4 ? ' or a 0.4 mm nozzle' : ''}.`;
}

/** Check one filament slot against a printer setup. */
export function checkFilament(cat: BambuCatalog, setup: PrinterSetup, slot: FilamentSlot): FilamentCheck {
  const issues: CatalogIssue[] = [];
  const { model, preset: machine } = checkSetup(cat, setup);
  const extruders = slot.extruder === 'auto' ? setup.nozzles.map((_, i) => i) : [slot.extruder];
  if (model && slot.extruder !== 'auto' && slot.extruder >= model.extruders.length)
    issues.push({ severity: 'error', code: 'filament-extruder', message: `${slot.name}: ${model.name} has no extruder ${slot.extruder + 1}.` });
  if (slot.productId === null) {
    const c = slot.custom!;
    if (model?.nozzleTempMaxC && c.nozzleTempC.min > model.nozzleTempMaxC)
      issues.push({ severity: 'error', code: 'filament-too-hot', message: `${slot.name} needs at least ${c.nozzleTempC.min} °C; ${model.name} nozzles reach ${model.nozzleTempMaxC} °C.` });
    if (model?.bedTempMaxC && c.bedTempC > model.bedTempMaxC)
      issues.push({ severity: 'error', code: 'filament-bed-too-hot', message: `${slot.name} needs a ${c.bedTempC} °C bed; ${model.name} reaches ${model.bedTempMaxC} °C.` });
    if (machine && !genericPresetFor(cat, slot.type, machine.name))
      issues.push({ severity: 'error', code: 'filament-no-profile', message: `Bambu Studio has no general ${slot.type} settings for ${machine.name}, so ${slot.name} cannot be used with it. Choose another filament${machine.nozzleMm < 0.4 ? ' or a 0.4 mm nozzle' : ''}.` });
    else issues.push({ severity: 'info', code: 'filament-custom', message: `${slot.name} is a custom filament: it will use Bambu Studio's generic ${slot.type} profile with your temperatures and flow.` });
    return { preset: null, issues };
  }
  const product = filamentById(cat, slot.productId);
  if (!product) {
    issues.push({ severity: 'error', code: 'filament-unknown', message: `${slot.name} is not in the filament catalog (Bambu Studio profiles ${cat.source.profilesVersion}).` });
    return { preset: null, issues };
  }
  const preset = machine ? presetFor(product, machine.name) ?? null : null;
  if (machine && !preset) issues.push({ severity: 'error', code: 'filament-no-profile', message: product.vendorData ? noSettingsReason(product, machine) : `Bambu Studio has no ${product.name} profile for ${machine.name}.` });
  if (model && preset) {
    if (model.nozzleTempMaxC && preset.nozzleTempC > model.nozzleTempMaxC)
      issues.push({ severity: 'error', code: 'filament-too-hot', message: `${product.name} prints at ${preset.nozzleTempC} °C; ${model.name} nozzles reach ${model.nozzleTempMaxC} °C.` });
    const bed = Math.max(...Object.values(preset.bedTempC).map((t) => t ?? 0));
    if (model.bedTempMaxC && bed > model.bedTempMaxC)
      issues.push({ severity: 'error', code: 'filament-bed-too-hot', message: `${product.name} needs a ${bed} °C bed; ${model.name} reaches ${model.bedTempMaxC} °C.` });
  }
  if (model?.enclosed === false && needsEnclosure(product))
    issues.push({ severity: 'warning', code: 'filament-enclosure', message: `${product.name} is usually printed in a closed printer, and ${model.name} is open: parts can warp or crack.` });
  for (const i of extruders) {
    const n = setup.nozzles[i];
    if (!n) continue;
    const hrc = cat.nozzleHrc[n.material] ?? 0;
    if (product.minNozzleHrc > hrc)
      issues.push({
        severity: slot.extruder === 'auto' ? 'warning' : 'error',
        code: 'filament-abrasive',
        message: `${product.name} needs a nozzle of at least ${product.minNozzleHrc} HRC; the ${model?.extruders[i]?.name?.toLowerCase() ?? ''}${model?.extruders[i]?.name ? ' ' : ''}nozzle is ${materialName(n.material).toLowerCase()} (${hrc} HRC).`,
      });
  }
  if (model?.amsType && product.amsCompatible === false)
    issues.push({ severity: 'warning', code: 'filament-ams', message: `${product.name} cannot be fed from the ${model.amsType}; load it on the external spool holder.` });
  const plate = PLATE_TYPES.find((p) => p.name === setup.bedType);
  if (plate && (preset ?? product).bedTempC[plate.temp] === null && (preset || !product.vendorData))
    issues.push({ severity: 'warning', code: 'filament-plate', message: product.vendorData ? `The settings for ${product.name} do not allow the ${setup.bedType}. Choose another plate.` : `Bambu Studio does not recommend ${product.name} on the ${setup.bedType}.` });
  return { preset, issues };
}

/** A slot for a catalog product and colour. */
export function slotFor(product: FilamentProduct, colour: FilamentColour | null): Omit<FilamentSlot, 'id'> {
  return {
    vendor: product.vendor,
    name: product.name,
    type: product.type,
    productId: product.own ? product.own.like : product.id,
    colourName: colour?.name ?? 'Unspecified',
    colourCode: colour?.code || null,
    hex: colour?.hex[0] ?? '#CCCCCC',
    custom: product.own?.custom ?? null,
    extruder: 'auto',
  };
}

/** A roll that only the tools for thick flexible filament take, on a printer that has such tools. */
export const needsFlexibleTool = (model: Pick<PrinterModel, 'tools'> | null | undefined, catalog: BambuCatalog | null, roll: { name: string; productId?: string | null }): boolean =>
  !!model?.tools?.flexibleOnly.length && catalog?.filaments.find((p) => (roll.productId ? p.id === roll.productId : p.name === roll.name))?.diameterMm === model.tools.flexibleMm;

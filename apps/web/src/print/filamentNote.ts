/** What matters about a filament on the printer that is chosen (W-65, slice 5), from the list of filaments and the profiles of Bambu Studio. */
import { filamentById, PLATE_TYPES, plateTypesFor, printerById, type BambuCatalog } from '@charm-studio/catalog';
import { filamentFactsDefaults } from '@charm-studio/defaults';

/** The printer as it is set up for this print. */
export interface PrintsOn { modelId: string; nozzleMm: number; bedType: string }

/** What matters about one filament on this printer; nothing where there is nothing to say. */
export function filamentNote(catalog: BambuCatalog, productId: string, on: PrintsOn, acrossOf: (preset: string | undefined) => number | null): { weak: number | null; notOn: string[]; badPlate: boolean; noProfile: boolean } | null {
  const product = filamentById(catalog, productId), model = printerById(catalog, on.modelId), machine = model?.presets.find((p) => p.nozzleMm === on.nozzleMm);
  if (!product || !model || !machine) return null;
  const preset = product.presets.find((p) => p.printerPresets.includes(machine.name)), temps = (preset ?? product).bedTempC, z = product.vendorData ? null : acrossOf(preset?.name), D = filamentFactsDefaults;
  // Profiles without a value of their own all have the same one.
  const weak = z !== null && z !== D.unknownAcrossKjM2 && z < D.weakAcrossKjM2 ? z : null;
  const notOn = preset || !product.vendorData ? PLATE_TYPES.filter((t) => temps[t.temp] === null && plateTypesFor(model).includes(t.name)).map((t) => t.name) : [];
  return { weak, notOn, badPlate: notOn.some((n) => n === on.bedType), noProfile: !preset };
}

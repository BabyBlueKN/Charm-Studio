/** Catalog data as extracted from Bambu Studio's system profiles (tools/catalog/extract-bambu.ts). */
import type { CustomFilament } from '@charm-studio/document';

export type Point2 = [number, number];

export interface MachinePreset {
  /** Bambu Studio machine preset name, e.g. "Bambu Lab A1 0.2 nozzle". */
  name: string;
  settingId: string;
  nozzleMm: number;
  /** Nozzle diameter per extruder in this preset (Bambu Studio sets all extruders alike). */
  extruderNozzlesMm: number[];
  layerHeightMm: { min: number; max: number };
  /** Firmware limits (normal mode, first extruder variant). */
  maxSpeedMmS: { x: number; y: number; z: number; e: number };
  maxAccelMmS2: { x: number; y: number; z: number; extruding: number; travel: number };
  defaultProcess: string | null;
  defaultFilament: string | null;
}

export interface PrinterExtruder {
  index: number;
  /** "Main" / "Auxiliary" on two-nozzle printers; null on single-nozzle printers. */
  name: string | null;
  drive: string;
  /** Nozzle flow variants, e.g. ["Standard", "High Flow"]. */
  variants: string[];
  /** Bed area this extruder can reach (printer coordinates, mm, origin at the front-left corner). */
  printableArea: Point2[];
  printableHeightMm: number;
}

export interface PrinterModel {
  /** Bambu model id, e.g. "N2S" (A1), "N6" (X2D). */
  id: string;
  name: string;
  structure: string;
  enclosed: boolean | null;
  nozzleDiametersMm: number[];
  /** Nozzle materials available for the printer; null when not recorded. */
  nozzleMaterials: string[] | null;
  nozzleMaterialsSource: string | null;
  bed: { area: Point2[]; heightMm: number; excluded: Point2[][] };
  bedTypes: { default: string; unsupported: string[] };
  extruders: PrinterExtruder[];
  /**
   * A printer that changes the whole tool instead of the filament (H3C): so many tools, each with a slot of its own of the same number.
   * `flexibleOnly`: the tools that come for thick flexible filament and take no other, counted from 1; `flexibleMm`: how thick that is. Without: one nozzle takes what an AMS brings.
   */
  tools?: { count: number; flexibleOnly: number[]; flexibleMm?: number };
  nozzleTempMaxC: number | null;
  bedTempMaxC: number | null;
  amsType: 'AMS' | 'AMS lite' | null;
  /** Bambu Studio has rules for different nozzle diameters in one print on this model. */
  mixedNozzleDiameters: boolean;
  presets: MachinePreset[];
}

export interface FilamentColour {
  /** Bambu colour code, e.g. "10100"; empty for other vendors. */
  code: string;
  name: string;
  /** One sRGB hex per colour in the spool (gradients and multicolour spools have several). */
  hex: string[];
  kind: 'single' | 'gradient' | 'multicolour';
  translucent?: true;
}

/** Bed temperature on each plate type; null where the filament must not be used on that plate. */
export interface PlateTemps {
  coolPlate: number | null;
  engineeringPlate: number | null;
  smoothPei: number | null;
  texturedPei: number | null;
}

/** A nozzle or bed range, °C. */
export interface TempRange {
  min: number;
  max: number;
}

/**
 * Where a filament's settings come from, in order of preference:
 * - `studio`: the filament's own preset in Bambu Studio
 * - `vendor`: a preset the vendor publishes
 * - `named`: the profile the vendor names as the starting point, with the vendor's values on top
 * - `orca`: the OrcaSlicer filament library
 * - `generic`: Bambu Studio's general preset for the material, with the product's listed temperatures
 */
export type SettingsKind = 'studio' | 'vendor' | 'named' | 'orca' | 'generic';

/** How a filament's settings are put together: a Bambu Studio preset and what is changed in it. */
export interface FilamentSettings {
  kind: SettingsKind;
  /** Bambu Studio system preset the settings start from. */
  base: string;
  /** Values set on top of the base, by key in the vendor preset data (loaded for the export). */
  valuesKey?: string;
  /** Values set on top of the base, as Bambu Studio stores them. */
  values?: Record<string, string[]>;
  /** Keeps every nozzle temperature inside this range. */
  nozzleRangeC?: TempRange;
  /** Keeps the heated plates inside this range; a plate the base does not allow stays off. */
  bedRangeC?: TempRange;
  /** Never extrudes faster than this; the base's own limit stays when it is lower. */
  maxFlowMm3S?: number;
  /** One plain sentence that credits the source. */
  sentence: string;
  /** Page or file the values come from. */
  url: string | null;
}

export interface FilamentPreset {
  name: string;
  settingId: string;
  /** Machine presets this filament preset is for. */
  printerPresets: string[];
  nozzleTempC: number;
  maxVolumetricSpeedMm3S: number;
  bedTempC: PlateTemps;
  /** Set for other vendors' filaments; Bambu Lab's own use the system preset as it is. */
  settings?: FilamentSettings;
}

/** A Bambu Studio preset family that is not a Bambu Lab product: the generics and shipped vendor presets. */
export interface FilamentBase {
  /** Preset name without the printer, e.g. "Generic PETG" or "SUNLU PLA+". */
  family: string;
  vendor: string;
  type: string;
  diameterMm: number;
  densityGcm3: number;
  nozzleTempC: TempRange;
  softeningTempC: number | null;
  minNozzleHrc: number;
  amsCompatible?: boolean;
  presets: FilamentPreset[];
}

export interface FilamentProduct {
  /** Bambu filament id, e.g. "GFA00". */
  id: string;
  name: string;
  vendor: string;
  type: string;
  densityGcm3: number;
  diameterMm: number;
  nozzleTempC: { min: number; max: number };
  bedTempC: PlateTemps;
  softeningTempC: number | null;
  /** Bambu Lab's own filaments only. */
  cooling: { fanMinPct: number; fanMaxPct: number; noFanFirstLayers: number; overhangFanPct: number | null } | null;
  drying: { tempC: number | null; hours: number | null };
  /** Minimum nozzle hardness (HRC) Bambu Studio asks for. */
  minNozzleHrc: number;
  finish: string;
  /** Support material: for supports, not for the part itself. */
  support?: true;
  /** Set for other vendors' filaments. */
  vendorData?: {
    brand: string;
    /** Further words to find it by. */
    aliases: string[];
    /** Short facts worth knowing before choosing it, each with its source. */
    notes: { text: string; url: string | null }[];
    /** Why no settings exist for some or all printers, in plain words. */
    noSettings: string | null;
    /** Holds particles or fibres that can block a 0.2 mm nozzle. */
    particles: boolean;
    /** Database or page the product and colours come from. */
    source: { name: string; url: string };
  };
  /** Needs a closed printer, according to the source. */
  enclosure?: true;
  amsCompatible?: boolean;
  /**
   * Not in the catalogue: someone has it and wrote it down (W-71). `like`: the product it is, in a colour nobody lists; else `custom`: the
   * general settings of its material, or null when there are none and it cannot be printed with. A project holds these, never the id.
   */
  own?: { like: string | null; custom: CustomFilament | null };
  colours: FilamentColour[];
  presets: FilamentPreset[];
}

/** A Bambu Studio process (print settings) preset, with the settings the optimiser uses. */
export interface ProcessPreset {
  name: string;
  settingId: string;
  layerHeightMm: number;
  /** Machine presets it is for. */
  printerPresets: string[];
  /** Values exactly as Bambu Studio stores them (arrays hold one value per extruder variant). */
  settings: Record<string, string | string[]>;
}

export interface BambuCatalog {
  format: 1;
  source: { app: string; profilesVersion: string; extractedAt: string; licence: string };
  /** Hardness (HRC) of each nozzle material, as Bambu Studio rates them. */
  nozzleHrc: Record<string, number>;
  printers: PrinterModel[];
  filaments: FilamentProduct[];
  /** Bambu Studio's generic presets and the vendor presets it ships. */
  bases: FilamentBase[];
  processes: ProcessPreset[];
}

/**
 * The other vendors' filaments as stored in data/vendors.json (tools/catalog/extract-vendors.ts).
 * Kept compact because the picker loads it; `mergeVendors` turns it into catalogue products.
 */
import type { PlateTemps } from './types';

/** Name, colours of the spool (#RRGGBB), and marks: t translucent, g gradient, m several colours. */
export type VendorColour = [name: string, hex: string[], marks?: string];

/** A preset made for one product by its vendor, stored in full in vendor-presets.json. */
export interface PublishedPreset {
  name: string;
  /** Bambu Studio preset the stored values are put on top of. */
  base: string;
  /** Key of the values in the vendor preset data. */
  key: string;
  /** Machine presets, as indexes into `VendorData.machines`. */
  machines: number[];
  nozzleTempC: number;
  maxVolumetricSpeedMm3S: number;
  bedTempC: PlateTemps;
  /** File inside the source repository. */
  file: string;
}

/** Values from the OrcaSlicer filament library; machines null = for every printer. */
export interface LibraryPreset {
  name: string;
  machines: number[] | null;
  /** Bambu Studio general preset family the values are put on top of. */
  generic: string;
  values: Record<string, string[]>;
  maxFlowMm3S: number | null;
}

/** The profile a vendor names as the starting point, with its own values. */
export interface NamedPreset {
  base: string;
  nozzle?: [number, number];
  bed?: [number, number];
  values?: Record<string, string[]>;
  changes: boolean;
  url: string;
}

export interface VendorProduct {
  id: string;
  brand: string;
  name: string;
  /** Material as Bambu Studio names it, e.g. PLA, PETG-CF. */
  type: string;
  densityGcm3: number;
  /** Nozzle and bed ranges listed for the product, °C. */
  nozzle: [number, number] | null;
  bed: [number, number] | null;
  finish: string;
  /** Needs a hardened nozzle. */
  abrasive?: true;
  /** Holds particles or fibres that can block a 0.2 mm nozzle. */
  particles?: true;
  support?: true;
  waterSoluble?: true;
  /** Needs a closed printer, according to the source. */
  enclosure?: true;
  /** Bambu Studio's general preset family for this material; null when there is none that fits. */
  generic: string[] | null;
  /** Why there is no general preset, in plain words. */
  genericNote?: string;
  aliases?: string[];
  notes?: { text: string; url: string }[];
  colours: VendorColour[];
  /** Index into `VendorData.sources`. */
  source: number;
  studio?: string;
  published?: PublishedPreset[];
  named?: NamedPreset;
  library?: LibraryPreset[];
}

export interface VendorSource {
  name: string;
  url: string;
  version: string;
  date: string;
  licence: string;
}

export interface VendorData {
  format: 1;
  extractedAt: string;
  /** Bambu Studio profile version the preset names refer to. */
  profilesVersion: string;
  sources: VendorSource[];
  brands: { id: string; name: string; aliases?: string[] }[];
  machines: string[];
  products: VendorProduct[];
}

/** Full values of the published presets, loaded only for an export. */
export interface VendorPresetData {
  format: 1;
  values: Record<string, Record<string, string[]>>;
}

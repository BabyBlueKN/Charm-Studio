import data from '../data/vendor-presets.json';
import type { VendorPresetData } from './vendorTypes';

/** Full values of the presets vendors publish; loaded only for an export that uses one. */
export const vendorPresets = data as unknown as VendorPresetData;

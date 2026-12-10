import data from '../data/bambu-presets.json';
import type { PresetData } from './presets';

/** Bambu Studio system presets for the export (2.4 MB, 170 kB gzip); load on demand. */
export const bambuPresets = data as unknown as PresetData;

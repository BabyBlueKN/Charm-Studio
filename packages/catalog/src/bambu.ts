import data from '../data/bambu.json';
import type { BambuCatalog } from './types';

/**
 * The bundled catalog, generated from Bambu Studio's system profiles by
 * tools/catalog/extract-bambu.ts. Kept in its own entry point so the app can load it on demand.
 */
export const bambuCatalog = data as unknown as BambuCatalog;

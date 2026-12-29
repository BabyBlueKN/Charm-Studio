/** What every saved file is known by after its print, whatever is in it: the printer, the layers and what it was worked out to take (W-72c). */
import { printEstimateDefaults } from '@charm-studio/defaults';
import type { PlateEstimate } from '@charm-studio/bambu3mf';
import { coloursOfPlates } from '@charm-studio/learning';
import type { EstimateFacts, PrintFacts } from '../state/learnedUse';

/** What the plates of a file were worked out to take together. */
export const estimateFacts = (list: readonly PlateEstimate[] | undefined): EstimateFacts | null => (list?.length ? { estimate: printEstimateDefaults.version, seconds: list.reduce((n, e) => n + e.seconds, 0), grams: list.reduce((n, e) => n + e.grams, 0), colours: coloursOfPlates(list.map((e) => e.each)) } : null);
/** The facts that every saved file has, whatever is in it. */
export const fileFacts = (printer: string, nozzle: number, r: { estimate?: PlateEstimate[]; summary: { layerMm: number } }): PrintFacts => { const estimate = estimateFacts(r.estimate); return { printer, nozzle, ...(r.summary.layerMm > 0 && { layerMm: r.summary.layerMm }), ...(estimate && { estimate, support: r.estimate!.some((e) => e.support) }) }; };

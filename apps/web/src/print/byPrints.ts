/**
 * Time and weight as real prints on this printer took them (W-72c): the figures that are worked out here, times what the prints were off by. Offered, and counted in only after one
 * press for that printer; then it follows each print that comes in. What the slicer worked out itself stays as it is. Only shown: no file and no setting is changed by it.
 */
import { create } from 'zustand';
import { printerById, type BambuCatalog } from '@charm-studio/catalog';
import { printEstimateDefaults } from '@charm-studio/defaults';
import { ratioDefaults, type Factor } from '@charm-studio/learning';
import type { PrintCost } from '../export/shownPart';
import { useSplitPrinter } from '../split/plates';
import { estimateFactor, wordCode } from '../state/learnedUse';

const KEY = 'charm-studio:estimate-by-prints', VERSION = 1;
function read(): readonly string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { version?: unknown; printers?: unknown } | null;
    return v?.version === VERSION && Array.isArray(v.printers) ? v.printers.filter((p): p is string => typeof p === 'string') : [];
  } catch { return []; }
}
/** The printers whose prints are counted in, as codes. On this device. */
export const useByPrints = create<{ printers: readonly string[] }>(() => ({ printers: read() }));
export function countIn(printer: string, on: boolean): void {
  const code = wordCode(printer), printers = [...useByPrints.getState().printers.filter((p) => p !== code), ...(on ? [code] : [])];
  useByPrints.setState({ printers });
  try { localStorage.setItem(KEY, JSON.stringify({ version: VERSION, printers })); } catch { /* storage is off: until the page is closed */ }
}

/** The printer that is chosen for figures, by its full name. */
export function usePrinterName(catalog: BambuCatalog | null): string | undefined {
  const id = useSplitPrinter((p) => p.id);
  return catalog && id ? printerById(catalog, id)?.name : undefined;
}
export interface PrintsSay { minutes: Factor; grams: Factor }
type Colours = 'one' | 'two' | 'more';
export const printsSay = (printer: string, colours: Colours): PrintsSay => { const at = { printer: wordCode(printer), colours, estimate: printEstimateDefaults.version }; return { minutes: estimateFactor('minutes', at), grams: estimateFactor('grams', at) }; };
/** A cost with what the prints said counted in; one of the slicer, or of unknown colours, as it is. */
export function byPrints(c: PrintCost, say: (colours: Colours) => PrintsSay): PrintCost {
  if ('problem' in c || !c.about || !c.colours) return c;
  const { minutes: { factor: t }, grams: { factor: g } } = say(c.colours);
  return t === 1 && g === 1 ? c : { ...c, seconds: t * c.seconds, grams: g * c.grams, binGrams: g * c.binGrams, ...(c.each && { each: c.each.map((p) => ({ ...p, seconds: t * p.seconds, grams: g * p.grams })) }), uses: g === 1 ? c.uses : c.uses.map((u) => ({ ...u, grams: g * u.grams })) };
}
const HARDLY = 0.02;
const off = ({ learned, factor }: Factor, more: string, less: string): string | null => (learned && Math.abs(factor - 1) >= HARDLY ? `${Math.round(100 * Math.abs(factor - 1))} % ${factor > 1 ? more : less}` : null);
/** "12 % longer and 5 % more filament"; null: nothing that was learned makes a difference. */
export const offWords = (s: PrintsSay): string | null => [off(s.minutes, 'longer', 'shorter'), off(s.grams, 'more filament', 'less filament')].filter((w) => w !== null).join(' and ') || null;
export const LEAST_MODELS = ratioDefaults.atLeast;

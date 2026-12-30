/** Which printers the simple printing page shows, and the setup a choice gives (W-16d). */
import { makeSetup, type PrinterModel } from '@charm-studio/catalog';
import type { PrinterSetup } from '@charm-studio/document';

/** Shown as cards, in this order (A1 mini, A1, P1S, P2S, X1 Carbon, X2D, H2D, H3C); the rest are under "Another printer". */
export const COMMON_PRINTERS = ['N1', 'N2S', 'C12', 'N7', 'BL-P001', 'N6', 'O1D', 'N10'];

export interface PrinterShape {
  /** One post, an open frame, or a closed box. */
  shape: 'arm' | 'open' | 'box';
  /** Two nozzles side by side. */
  dual?: boolean;
}

/** Bambu Lab model ids (packages/catalog); every model not named here is drawn as a closed box. */
export function printerShape(modelId: string | undefined): PrinterShape {
  if (modelId === 'N1') return { shape: 'arm' };
  if (modelId === 'N2S') return { shape: 'open' };
  return { shape: 'box', dual: modelId === 'N6' || modelId === 'O1D' };
}

/** The space of a printer, from the catalog: width, depth, and the height every nozzle can reach (mm). */
export function plateSize(m: PrinterModel): { width: number; depth: number; height: number } {
  const span = (i: 0 | 1) => Math.max(...m.bed.area.map((p) => p[i])) - Math.min(...m.bed.area.map((p) => p[i]));
  return { width: span(0), depth: span(1), height: Math.min(...m.extruders.map((e) => e.printableHeightMm)) };
}

/** A printer with the nozzle size in use when it takes that size, else 0.4 mm, else its first size. */
export function setupForModel(m: PrinterModel, nozzleMm: number | undefined): PrinterSetup {
  const sizes = m.nozzleDiametersMm;
  return makeSetup(m, nozzleMm !== undefined && sizes.includes(nozzleMm) ? nozzleMm : sizes.includes(0.4) ? 0.4 : sizes[0]!);
}

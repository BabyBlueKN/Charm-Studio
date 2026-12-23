/**
 * The printer, nozzle and plate a new design starts with: the ones chosen last on this device. Kept in
 * this browser and not in any design, so a design that is opened, or changed back with Undo, keeps its
 * own. Until something is chosen a design starts as `createProject` makes it.
 */
import { createProject, validatePrinterSetup, type PrinterSetup, type Project } from '@charm-studio/document';

export const LAST_PRINTER_KEY = 'charm-studio:last-printer';

function lastPrinter(): PrinterSetup | null {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(LAST_PRINTER_KEY) ?? 'null');
    return validatePrinterSetup(kept) === null ? (kept as PrinterSetup) : null;
  } catch {
    return null;
  }
}

/** Choosing no printer at all is for that one design: the next one starts as if nothing was chosen yet. */
export function rememberPrinter(setup: PrinterSetup | null): void {
  try {
    if (setup) globalThis.localStorage?.setItem(LAST_PRINTER_KEY, JSON.stringify(setup));
    else globalThis.localStorage?.removeItem(LAST_PRINTER_KEY);
  } catch {
    /* private mode: not remembered */
  }
}

/** A new, empty design for the printer that was chosen last. */
export function emptyDesign(): Project {
  const p = createProject(), printer = lastPrinter();
  return printer ? { ...p, printing: { ...p.printing, printer } } : p;
}

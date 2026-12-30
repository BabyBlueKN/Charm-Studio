/** What a design prints now, and whether its file can be made: the same for the Print page and the last step on the phone (W-65, W-27). */
import { useMemo } from 'react';
import { filamentWhenNone } from '@charm-studio/bambu3mf';
import type { BambuCatalog } from '@charm-studio/catalog';
import { useOwned } from '../printing/ownedFilaments';
import { designSubject, useOwnOf } from '../printing/ownPrint';
import { usePrintOrder } from '../printing/printOrder';
import { usePiecesOf } from '../printing/purgePlaces';
import { checkProject, exportReport, makeBambu, requiresGeometryOnly, savesHandles, savesShapesOnly, usePrinting } from '../printing/printing';
import { usePieceShape } from '../split/plates';
import { toast, useApp } from '../state/app';
import { useWordsUnderWay } from '../state/textEdit';
import { useOwnedData } from '../ui/MyFilaments';
import { designColours, printedNodes, printWith, type DesignColour } from './designChoices';
import type { Sliced } from './PrintTab';
import { useDesignPlates } from './useDesignPlates';
import { shortSpool } from './words';

export function useDesignPrint(catalog: BambuCatalog | null, noList: boolean) {
  const project = useApp((s) => s.project), results = useApp((s) => s.results), drawing = useWordsUnderWay(), current = useApp((s) => s.resultsProject === s.project) && !drawing, quality = usePrinting((s) => s.exportQuality), order = usePrintOrder((s) => s.order), shape = usePieceShape((s) => s.shape), owned = useOwned((s) => s.list), changes = useOwnOf(designSubject(project)), put = usePiecesOf(designSubject(project));
  useOwnedData();
  const shapes = savesShapesOnly(project, quality);
  // The quality, the print order and the changed settings are read inside.
  const rep = useMemo(() => exportReport(project, results, current, catalog), [project, results, current, catalog, quality, order, changes]); // eslint-disable-line react-hooks/exhaustive-deps
  const placement = useMemo(() => (catalog ? checkProject(project, results, catalog).placement : []), [project, results, catalog]);
  const none = useMemo(() => (catalog && rep.plan?.ok ? filamentWhenNone(catalog, rep.plan.plan) : null), [catalog, rep]);
  const plates = useDesignPlates(catalog, shapes ? null : none?.hex ?? null);
  const colours = useMemo(() => designColours(project, catalog, owned, none), [project, catalog, owned, none]);
  const parts = printedNodes(project), printer = project.printing.printer, handlesOnly = savesHandles(project), cookie = requiresGeometryOnly(project);
  const failed = current ? parts.filter((n) => results.get(n.id)?.error) : [], /** Which printer? */ ask = !printer && !handlesOnly && !(cookie && quality === 'shapes');
  const ready = shapes ? current && !failed.length && parts.length === rep.parts : rep.ready;
  const issues = shapes ? failed.map((n) => ({ severity: 'error' as const, message: `"${n.name}" has a geometry problem: ${results.get(n.id)!.error}` })) : rep.issues.filter((i) => i.severity !== 'info' && (printer || !/Choose a printer/.test(i.message)));
  const wait = noList ? 'The list of printers did not load. Reload the page to try again.' : !catalog || !current ? 'Getting your parts ready…' : ask ? 'Choose your printer first.' : !ready ? issues.some((i) => i.severity === 'error') ? 'Something needs fixing first, see above.' : 'Getting your parts ready…' : plates.problem ? 'Choose another print order first.' : null;
  const slotNames = new Map(project.printing.filaments.map((f) => [f.hex.toUpperCase(), shortSpool(f.name, f.colourName)]));
  if (none) slotNames.set(none.hex.toUpperCase(), shortSpool(none.name, none.colourName));
  const sliced: Sliced = shapes ? { none: 'Only the shapes are saved, without print settings. So there are no layers to show.' } : { subject: `design ${project.id}`, of: [project, quality, order, shape, changes, put], make: () => makeBambu(), printer: printer?.modelName ?? null, names: slotNames };
  return { project, results, /** Settings of one's own that have no place in the design. */ changes, quality, order, shapes, rep, placement, plates, colours, parts, printer, handlesOnly, cookie, ask, issues, /** Why it cannot be saved now, in words. */ wait, sliced };
}

/** A filament for some parts. False, and said why, when it cannot be. */
export function printColourWith(catalog: BambuCatalog | null, on: DesignColour['on'], productId: string, colour: string): boolean {
  const f = catalog?.filaments.find((q) => q.id === productId), k = f?.colours.find((q) => q.name === colour);
  try {
    if (f && k) printWith(on, f, k);
    return true;
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'warning');
    return false;
  }
}

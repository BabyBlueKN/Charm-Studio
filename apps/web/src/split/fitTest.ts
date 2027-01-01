/**
 * "Test how tight it fits" (W-70b): the test piece as a file for Bambu Studio, and which kept test is for the design in view. The piece is
 * made by packages/mesh/src/fitPiece.ts with the connectors of the Splitter; what fitted is kept by printing/fitResults.ts.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import { filamentById, printerById, slotFor, type BambuCatalog, type FilamentProduct } from '@charm-studio/catalog';
import { figureInWorker } from '../export/client';
import { fitFor, useFits, type Fit, type FitKind, type FitOn } from '../printing/fitResults';
import { useOwned } from '../printing/ownedFilaments';
import { ownOf } from '../printing/ownPrint';
import { usePrinting } from '../printing/printing';
import { saveMade } from '../printing/madeFiles';
import { toast } from '../state/app';
import { FIT_KIND_LIST } from '../state/joinLists';
import { spoolFor } from '../printing/spools';
import { splitSubject, useInkPlan, useInks } from './inkChoice';
import { askModel, useModel } from './model';
import { splitWayFor, useSplitPrinter, useSplitWay } from './plates';

/** The names of the connectors here and in the file. */
export const FIT_NAMES: Record<FitKind, string> = { peg: 'Peg', pin: 'Round pin', taper: 'Slides in' };
/** `printsIn`: the filament that was said for the design in view, while its colours were not looked at yet. */
export const useFitTest = create<{ open: boolean; printsIn: string | null }>(() => ({ open: false, printsIn: null }));
export const sayFilament = (productId: string): void => useFitTest.setState({ printsIn: productId });
useModel.subscribe((s, was) => { if (s.phase !== was.phase && s.phase !== 'open') useFitTest.setState({ printsIn: null }); });
export const openFitTest = (): void => useFitTest.setState({ open: true });
export const closeFitTest = (): void => useFitTest.setState({ open: false });

/** What the design in view is printed on, as far as that is chosen. `productIds`: null until its colours were looked at, or it was said. */
export interface FitNow { printerId: string | null; nozzleMm: number; productIds: readonly string[] | null }
export function useFitNow(): FitNow {
  const catalog = usePrinting((p) => p.catalog), printerId = useSplitPrinter((p) => p.id), chosen = useSplitWay(), plan = useInkPlan(), left = useInks((s) => s.left), said = useFitTest((s) => s.printsIn);
  return useMemo(() => {
    const ids = plan?.flatMap((p) => { const s = left.includes(p.hex) ? undefined : spoolFor(p)?.spool; return s ? [s.productId] : []; });
    return { printerId, nozzleMm: splitWayFor(catalog, printerId, chosen).nozzleMm, productIds: ids?.length ? [...new Set(ids)] : said ? [said] : null };
  }, [catalog, printerId, chosen, plan, left, said]);
}
/** The kept test for a connector of this design, or one that is for something else. */
export function useFitFor(kind: FitKind, lying: boolean): { fit: Fit | null; other: Fit | null } {
  const now = useFitNow(), all = useFits((s) => s.all);
  return useMemo(() => fitFor(all, now, kind, lying), [all, now, kind, lying]);
}
/** The newest test of this design's printer, nozzle and filament with anything in it, for all connectors of a plan. */
export function useFitForAll(): { fit: Fit | null; other: Fit | null } {
  const now = useFitNow(), all = useFits((s) => s.all);
  return useMemo(() => fitFor(all, now), [all, now]);
}

const short = (name: string): string => name.replace(/^Bambu (Lab )?/, '');
export const productName = (catalog: BambuCatalog | null, id: string): string => { const p = catalog && filamentById(catalog, id); return p ? short(p.name) : 'another filament'; };
/** "PLA Tough+ on A1, 0.4 mm nozzle". */
export const fitWords = (catalog: BambuCatalog | null, f: FitOn): string => `${productName(catalog, f.productId)} on ${short((catalog && printerById(catalog, f.printerId)?.name) ?? 'another printer')}, ${f.nozzleMm} mm nozzle`;

const isPla = (p: FilamentProduct): boolean => /\bPLA\b/.test(p.name);
/** What can be tested: the own filaments and all others, PLA first. */
export function testProducts(catalog: BambuCatalog, owned: readonly { productId: string }[]): { mine: FilamentProduct[]; rest: FilamentProduct[] } {
  const ids = new Set(owned.map((o) => o.productId)), sorted = (l: readonly FilamentProduct[]): FilamentProduct[] => [...l].sort((a, b) => Number(isPla(b)) - Number(isPla(a)));
  return { mine: sorted(catalog.filaments.filter((f) => ids.has(f.id))), rest: sorted(catalog.filaments.filter((f) => !ids.has(f.id) && !f.vendorData)) };
}

/** The piece as a project for this printer and filament, printed like the figure: its profile, plate and own settings, and no support. */
export async function saveFitPiece(catalog: BambuCatalog, on: FitOn, lying = false): Promise<void> {
  const product = filamentById(catalog, on.productId), mine = useOwned.getState().list.find((o) => o.productId === on.productId)?.colour;
  if (!product) return;
  const { strategy, bedType } = splitWayFor(catalog, on.printerId, { ...useSplitWay.getState(), nozzleMm: on.nozzleMm }), own = ownOf(splitSubject(useModel.getState().id)).all;
  const parts = await askModel((a) => a.fitPiece(lying)), names = lying ? ['Side holes', 'Filament holes', 'Square peg', 'Half-round pin'] : ['Holes', ...FIT_KIND_LIST.map((k) => FIT_NAMES[k])];
  const f = await figureInWorker({ title: 'Fit test', catalog, printerId: on.printerId, filaments: [slotFor(product, product.colours.find((c) => c.name === mine) ?? product.colours[0] ?? null)], strategy, nozzleMm: on.nozzleMm, ...(bedType && { bedType }), own,
    parts: parts.map((p, i) => ({ ...p, name: names[i]!, filament: 1, support: false as const })) });
  if (!f.ok) throw new Error(f.issues.find((i) => i.severity === 'error')?.message ?? 'The test piece could not be made.');
  const file = `Fit test ${lying ? 'lying ' : ''}${productName(catalog, on.productId)} ${on.nozzleMm} mm.3mf`.replace(/[\\/:*?"<>|]/g, '-');
  await saveMade({ files: [{ file, bytes: f.bytes, type: 'application/octet-stream' }], told: () => toast(`Saved ${file}. Open it in Bambu Studio and slice it there.`, 'success') });
}

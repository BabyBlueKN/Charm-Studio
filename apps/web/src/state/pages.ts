/**
 * Pages (W-13): Cookie Cutter Studio, picture import, the text editor, printer settings and the
 * export fill the workspace one at a time. Every way of opening one goes through `openPage`, so
 * two are never open together, and the workspace behind an open page takes no keys (see
 * `ui/shortcuts.ts`).
 */
import type { NodeId } from '@charm-studio/document';
import { usePrinting } from '../printing/printing';
import { useApp, type ImportPreset } from './app';
import { leaveDrawing, setAsideDrawing } from './drawings';

export type PageId = 'studio' | 'picture' | 'text' | 'sizes' | 'designs' | 'printing' | 'export' | 'spools';
export type PrintingTab = 'printer' | 'filaments' | 'plates' | 'optimise';
/** The drawing page is opened by `sketch/SketchDialog`; another page puts it away, and the drawing is kept. */
type ShownPage = PageId | 'draw';
type AppPages = Pick<ReturnType<typeof useApp.getState>, 'sketchDialog' | 'studioOpen' | 'importOpen' | 'textEditor' | 'sizesOf' | 'designsOpen'>;
type PrintPages = Pick<ReturnType<typeof usePrinting.getState>, 'dialog' | 'exportOpen' | 'spoolsOpen'>;

/**
 * Open one page and close the others. `arg` is the text to edit for 'text' (none: new text), the
 * stamp whose artwork is replaced for 'picture' (none: a new set), and the tab for 'printing'
 * (none: the printer). 'sizes' needs the stamp to make in other sizes.
 */
export function openPage(page: PageId, arg: NodeId | PrintingTab | null = null): void {
  leaveDrawing();
  useApp.setState({ studioOpen: page === 'studio', importOpen: page === 'picture', importTarget: page === 'picture' ? arg : null, importPreset: null, textEditor: page === 'text' ? { id: arg } : null, sizesOf: page === 'sizes' ? arg : null, designsOpen: page === 'designs' });
  usePrinting.setState({ spoolsOpen: page === 'spools', exportOpen: page === 'export', dialog: page === 'printing' ? ((arg as PrintingTab | null) ?? 'printer') : null });
}

/**
 * Open the picture page with a file already chosen, as if the user had picked it: the preview
 * runs, then Add cookie set (or the set is added by itself with `autoAdd`). Makes a new set; it
 * never replaces an existing stamp's artwork. A page already open is replaced.
 */
export function openImport(preset: ImportPreset): void {
  // Closed first, so an import page already open mounts again with this file.
  closePages();
  openPage('picture');
  useApp.setState({ importPreset: preset });
}

export function closePages(): void {
  setAsideDrawing();
  if (pageOf(useApp.getState(), { dialog: null, exportOpen: false, spoolsOpen: false })) useApp.setState({ studioOpen: false, importOpen: false, importTarget: null, importPreset: null, textEditor: null, sizesOf: null, designsOpen: false });
  const p = usePrinting.getState();
  if (p.dialog || p.exportOpen || p.spoolsOpen) usePrinting.setState({ dialog: null, exportOpen: false, spoolsOpen: false });
}

function pageOf(a: AppPages, p: PrintPages): ShownPage | null {
  return a.studioOpen ? 'studio' : a.importOpen ? 'picture' : a.textEditor ? 'text' : a.sizesOf ? 'sizes' : a.designsOpen ? 'designs' : p.dialog ? 'printing' : p.exportOpen ? 'export' : p.spoolsOpen ? 'spools' : a.sketchDialog?.kind === 'sketch' ? 'draw' : null;
}

/** The page that is open, if any. */
export function openedPage(): ShownPage | null {
  return pageOf(useApp.getState(), usePrinting.getState());
}

/** The open page, as a hook. */
export function usePage(): ShownPage | null {
  const a = useApp((s) => pageOf(s, { dialog: null, exportOpen: false, spoolsOpen: false }));
  const p = usePrinting((s) => (s.dialog ? 'printing' : s.exportOpen ? 'export' : s.spoolsOpen ? 'spools' : null));
  return a ?? p;
}

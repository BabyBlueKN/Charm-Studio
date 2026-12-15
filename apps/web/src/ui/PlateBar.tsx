/**
 * Strip over the viewport: the project's printer, its plates, arrangement and placement status.
 * Folded by default (W-14 S4) to one Print chip, so the design view stays clear; the fold is
 * remembered. Printing problems show on the folded chip too. Cookie preview is a design view
 * toggle and stays out of the fold.
 */
import { useEffect, useMemo } from 'react';
import { ChevronLeft, Cookie, Gauge, LayoutGrid, Plus, Printer } from 'lucide-react';
import { setPrefs, useWorkspace } from '../state/workspace';
import { STRATEGIES } from '@charm-studio/printopt';
import { useApp } from '../state/app';
import { openPage } from '../state/pages';
import { addPlate, arrangeAll, checkProject, loadCatalog, showPlate, usePrinting } from '../printing/printing';

export function PlateBar() {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const cat = usePrinting((s) => s.catalog);
  const active = usePrinting((s) => s.activePlate);
  const cookie = useApp((s) => s.cookiePreview);
  const unfolded = useWorkspace((s) => s.printOpen);
  const hasCutter = useApp((s) => Object.values(s.project.nodes).some((n) => n.kind === 'cutter'));
  useEffect(() => {
    void loadCatalog();
  }, []);
  const check = useMemo(() => checkProject(project, results, cat), [project, results, cat]);
  const printer = project.printing.printer;
  const problems =
    check.placement.length +
    check.setup.filter((i) => i.severity === 'error').length +
    [...check.filaments.values()].flat().filter((i) => i.severity === 'error').length;
  const open = (dialog: 'printer' | 'filaments' | 'plates' | 'optimise') => openPage('printing', dialog);
  const strategy = STRATEGIES.find((s) => s.kind === project.printing.optimisation.strategy)!;
  const printerLabel = printer ? `${printer.modelName.replace('Bambu Lab ', '')} · ${[...new Set(printer.nozzles.map((n) => n.diameterMm))].join('/')} mm` : 'Choose printer';
  const preview = hasCutter && (
    <button type="button" className={`plate-chip ${cookie ? 'on' : ''}`} aria-pressed={cookie} onClick={() => useApp.setState({ cookiePreview: !cookie })} title="Show how the cookie will look (display only, never exported)" data-testid="cookie-preview-toggle">
      <Cookie size={14} /> Cookie preview
    </button>
  );
  if (!unfolded) {
    return (
      <div className="plate-bar folded" data-testid="plate-bar">
        <button type="button" className={`plate-chip print-fold${problems ? ' plate-warn' : ''}`} onClick={() => setPrefs({ printOpen: true })} aria-expanded={false}
          title={`Printing: ${printerLabel}, plate ${active + 1} of ${project.printing.plates.length}${problems ? `, ${problems} problem${problems === 1 ? '' : 's'}` : ''}. Click for printer, filaments, plates and Arrange.`} data-testid="print-unfold">
          <Printer size={14} /> {printerLabel} · plate {active + 1}/{project.printing.plates.length}
          {problems > 0 && <span className="fold-badge" data-testid="print-problems-count">{problems}</span>}
        </button>
        {preview}
      </div>
    );
  }
  return (
    <div className="plate-bar" data-testid="plate-bar">
      <button type="button" className="plate-chip" onClick={() => setPrefs({ printOpen: false })} aria-expanded title="Fold the printing controls" aria-label="Fold the printing controls" data-testid="print-fold"><ChevronLeft size={14} /></button>
      <button type="button" className="plate-chip printer-chip" onClick={() => open('printer')} title="Printer and nozzles" data-testid="printer-chip">
        <Printer size={14} />
        {printerLabel}
      </button>
      <button type="button" className="plate-chip" onClick={() => open('filaments')} title="Filaments" data-testid="filament-chip">
        {project.printing.filaments.slice(0, 6).map((f) => <span key={f.id} className="swatch" style={{ background: f.hex }} title={`${f.name} ${f.colourName}`} />)}
        {project.printing.filaments.length === 0 ? 'Filaments' : project.printing.filaments.length > 6 ? `+${project.printing.filaments.length - 6}` : ''}
      </button>
      <span className="plate-sep" />
      {project.printing.plates.map((pl, k) => (
        <button key={pl.id} type="button" className={`plate-chip ${k === active ? 'on' : ''}`} onClick={() => showPlate(k)} title={pl.name} data-testid={`plate-chip-${k}`}>
          {k + 1}
        </button>
      ))}
      <button type="button" className="plate-chip" onClick={addPlate} title="Add a plate" aria-label="Add a plate" data-testid="plate-bar-add"><Plus size={14} /></button>
      <button type="button" className="plate-chip" onClick={() => open('optimise')} title={`Print strategy: ${strategy.name}`} data-testid="strategy-chip">
        <Gauge size={14} /> {strategy.name}
      </button>
      <button type="button" className="plate-chip" onClick={() => void arrangeAll()} title="Arrange all parts on the plates" data-testid="arrange"><LayoutGrid size={14} /> Arrange</button>
      {preview}
      {problems > 0 && (
        <button type="button" className="plate-chip plate-warn" onClick={() => open(check.placement.length ? 'plates' : check.setup.length ? 'printer' : 'filaments')} data-testid="print-problems">
          {problems} printing problem{problems === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}

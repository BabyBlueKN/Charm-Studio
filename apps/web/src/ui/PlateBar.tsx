/** Strip over the viewport: the project's printer, its plates, arrangement and placement status. */
import { useEffect, useMemo } from 'react';
import { Cookie, Gauge, LayoutGrid, Plus, Printer } from 'lucide-react';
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
  return (
    <div className="plate-bar" data-testid="plate-bar">
      <button type="button" className="plate-chip printer-chip" onClick={() => open('printer')} title="Printer and nozzles" data-testid="printer-chip">
        <Printer size={14} />
        {printer ? `${printer.modelName.replace('Bambu Lab ', '')} · ${[...new Set(printer.nozzles.map((n) => n.diameterMm))].join('/')} mm` : 'Choose printer'}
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
      {hasCutter && (
        <button type="button" className={`plate-chip ${cookie ? 'on' : ''}`} aria-pressed={cookie} onClick={() => useApp.setState({ cookiePreview: !cookie })} title="Show how the cookie will look (display only, never exported)" data-testid="cookie-preview-toggle">
          <Cookie size={14} /> Cookie preview
        </button>
      )}
      {problems > 0 && (
        <button type="button" className="plate-chip plate-warn" onClick={() => open(check.placement.length ? 'plates' : check.setup.length ? 'printer' : 'filaments')} data-testid="print-problems">
          {problems} printing problem{problems === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}

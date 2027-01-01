/**
 * Strip over the viewport: the project's printer, its plates, arrangement and placement status.
 * Folded by default (W-14 S4) to one Print chip, so the design view stays clear; the fold is
 * remembered. Printing problems show on the folded chip too. Cookie preview is a design view
 * toggle and stays out of the fold. In simple mode the strip says which printer is set and what
 * does not fit, with the button that fixes it.
 */
import { useEffect, useMemo } from 'react';
import { ChevronLeft, Cookie, Gauge, LayoutGrid, Plus, Printer, Split } from 'lucide-react';
import { sideOf } from '@charm-studio/document';
import { setPrefs, useWorkspace } from '../state/workspace';
import { fileInUse, STRATEGIES } from '@charm-studio/printopt';
import { useApp } from '../state/app';
import { isModel } from '../state/sharedModel';
import { useAppTab, useSimple } from '../state/uiMode';
import { plainMessage, plural } from '../state/wording';
import { openPage } from '../state/pages';
import { useCookieOnHover } from './CookieHover';
import { addPlate, arrangeAll, checkProject, loadCatalog, setApart, showPlate, showSide, usePrinting } from '../printing/printing';

export function PlateBar() {
  const simple = useSimple();
  const splitter = useAppTab() === 'splitter';
  const project = useApp((s) => s.project), model = isModel(project);
  const results = useApp((s) => s.results);
  const cat = usePrinting((s) => s.catalog);
  const active = usePrinting((s) => s.activePlate);
  const cookie = useApp((s) => s.cookiePreview);
  const unfolded = useWorkspace((s) => s.printOpen);
  const onHover = useCookieOnHover();
  const side = useApp((s) => s.side);
  const apart = !!project.printing.apart;
  const visible = project.rootIds.filter((id) => project.nodes[id]!.visible);
  const cutters = visible.filter((id) => project.nodes[id]!.kind === 'cutter').length;
  // The cookie lies beside each cutter that is shown; at the pointer a stamp has one too.
  const cookies = visible.filter((id) => { const n = project.nodes[id]!; return (onHover && n.kind === 'stamp') || (n.kind === 'cutter' && project.nodes[n.stampId ?? '']?.kind === 'stamp'); }).length;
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
  const file = fileInUse(project);
  const strategy = file ? { name: `As in ${file.name}` } : STRATEGIES.find((s) => s.kind === project.printing.optimisation.strategy)!;
  const printerLabel = printer ? `${printer.modelName.replace('Bambu Lab ', '')} · ${[...new Set(printer.nozzles.map((n) => n.diameterMm))].join('/')} mm` : 'Choose printer';
  // Says what a press does, and is no main button: the cookie is there from the start.
  const many = !onHover && cookies > 1 ? 'cookies' : 'cookie';
  const preview = cookies > 0 && !splitter && (
    <button type="button" className="plate-chip" onClick={() => useApp.setState({ cookiePreview: !cookie })} title={`${cookie ? 'Now you see' : 'See'} how the cookie will look${onHover ? ' when you point at a stamp' : ''}. It is a picture only and is never saved with your parts.`} data-testid="cookie-preview-toggle">
      <Cookie size={14} /> {cookie ? 'Hide' : 'Show'} the {many}{onHover && ' when I point'}
    </button>
  );
  // Stamps and cutters on plates of their own (several cookies at once): which are shown, and back.
  const sides = apart ? (
    <span className="side-choice" role="group" aria-label="Which parts to show" data-testid="side-choice">
      {(['stamps', 'cutters'] as const).map((s) => (
        <button key={s} type="button" className={`plate-chip ${side === s ? 'on' : ''}`} aria-pressed={side === s} onClick={() => showSide(s)} title={s === 'stamps' ? 'Show the stamps. They are saved in a file of their own.' : 'Show the cutters. They are saved in a file of their own.'} data-testid={`side-${s}`}>
          {s === 'stamps' ? `Stamps ${visible.filter((id) => sideOf(project, id) === 'stamps').length}` : `Cutters ${cutters}`}
        </button>
      ))}
      <button type="button" className="plate-chip" onClick={() => void setApart(false)} title="Put stamps and cutters on the same plates again, and save them in one file" data-testid="side-together">All together</button>
    </span>
  ) : cutters > 1 && visible.length > cutters && (
    <button type="button" className="plate-chip" onClick={() => void setApart(true)} title="Put the stamps and the cutters on plates of their own, and save two files" data-testid="side-apart"><Split size={14} /> Stamps and cutters apart</button>
  );
  if (simple) {
    const plates = project.printing.plates;
    // Only the prints that have something of the side that is shown.
    const used = new Set([...check.plateOf].filter(([id]) => !apart || sideOf(project, id) === side).map(([, k]) => k));
    return (
      <div className="plate-bar simple" data-testid="plate-bar">
        <button type="button" className="plate-chip" onClick={() => open('printer')} title="Choose the printer you have" data-testid="simple-printer">
          <Printer size={14} /> {printer ? `Printer: ${printer.modelName.replace('Bambu Lab ', '')}` : 'Choose your printer'}
        </button>
        {sides}
        {plates.length > 1 && plates.map((pl, k) => (!apart || used.has(k)) && (
          <button key={pl.id} type="button" className={`plate-chip ${k === active ? 'on' : ''}`} aria-pressed={k === active} onClick={() => showPlate(k)} title="Your parts need more than one print. Look at this one." data-testid={`plate-chip-${k}`}>Print {k + 1}</button>
        ))}
        {preview}
        {check.placement.length > 0 ? (
          <button type="button" className="plate-chip plate-warn" onClick={() => void arrangeAll()} title={check.placement.map((i) => plainMessage(i.message).text).join('\n')} data-testid="simple-arrange">
            <LayoutGrid size={14} /> {plural(new Set(check.placement.map((i) => i.id)).size, 'part does', 'parts do')} not fit here. Arrange for me
          </button>
        ) : problems > 0 && (
          <button type="button" className="plate-chip plate-warn" onClick={() => open('printer')} data-testid="print-problems">{plural(problems, 'printing problem')}. Show me</button>
        )}
      </div>
    );
  }
  const from = project.printing.fromFile;
  // The printer of a 3D model is chosen in Print, so the strip stays away from it, unless there is something here that Print is not needed for:
  // settings that came with its file, a second plate to look at, or parts that do not fit.
  if (model && !from && project.printing.plates.length < 2 && !problems) return sides || preview ? <div className="plate-bar folded" data-testid="plate-bar">{sides}{preview}</div> : null;
  if (!unfolded) {
    return (
      <div className="plate-bar folded" data-testid="plate-bar">
        <button type="button" className={`plate-chip print-fold${problems ? ' plate-warn' : ''}`} onClick={() => setPrefs({ printOpen: true })} aria-expanded={false}
          title={`Printing: ${printerLabel}, plate ${active + 1} of ${project.printing.plates.length}${problems ? `, ${problems} problem${problems === 1 ? '' : 's'}` : ''}. Click for printer, filaments and plates.`} data-testid="print-unfold">
          <Printer size={14} /> {printerLabel} · plate {active + 1}/{project.printing.plates.length}
          {problems > 0 && <span className="fold-badge" data-testid="print-problems-count">{problems}</span>}
        </button>
        {from && (
          <button type="button" className="plate-chip file-chip" onClick={() => open('optimise')} title={`${file ? 'They are used' : 'They are not used'}. Press to see them, use them or leave them out.`} data-testid="file-chip">
            <Gauge size={14} /> <span>Settings from {from.name}</span>
          </button>
        )}
        {sides}
        {preview}
      </div>
    );
  }
  return (
    <div className="plate-bar" data-testid="plate-bar">
      <button type="button" className="plate-chip" onClick={() => setPrefs({ printOpen: false })} aria-expanded title="Hide the printing controls" aria-label="Hide the printing controls" data-testid="print-fold"><ChevronLeft size={14} /></button>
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
      <button type="button" className="plate-chip" onClick={() => void arrangeAll()} title="Put every part on the plates, with space between them" data-testid="arrange"><LayoutGrid size={14} /> Arrange for me</button>
      {sides}
      {preview}
      {problems > 0 && (
        <button type="button" className="plate-chip plate-warn" onClick={() => open(check.placement.length ? 'plates' : check.setup.length ? 'printer' : 'filaments')} data-testid="print-problems">
          {problems} printing problem{problems === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}

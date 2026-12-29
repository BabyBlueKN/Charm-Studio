/**
 * "Which printer do you have?" (W-16d): the printing page in simple mode. A choice applies at once
 * and can be undone. Filaments, plates and print quality keep their values and stay in the 3D Editor tab.
 */
import { useMemo, useState } from 'react';
import { ArrowRight, Printer, X } from 'lucide-react';
import { checkSetup, plateTypesFor, printerById, type BambuCatalog, type CatalogIssue, type PrinterModel } from '@charm-studio/catalog';
import type { PrinterSetup } from '@charm-studio/document';
import { useApp } from '../state/app';
import { openPage } from '../state/pages';
import { showAllTools } from '../state/tabs';
import { arrangeAll, checkProject, savesHandles, savesShapesOnly, setPrinter, usePrinting } from '../printing/printing';
import { dialogFocus } from './dialogFocus';
import { PrinterPicture } from './PrinterPicture';
import { COMMON_PRINTERS, plateSize, printerShape, setupForModel } from './printerChoice';
import { Problem } from './Problem';
import { HandleNozzle } from './save/HandleNotes';
import { ToPrint } from './ToPrint';
import { allToolsWords, useJoined } from '../state/joined';

const shortName = (name: string) => name.replace('Bambu Lab ', '');

function bedSize(m: PrinterModel): string {
  const { width, depth } = plateSize(m);
  return `Prints up to ${width / 10} × ${depth / 10} cm`;
}

function Choices({ cat }: { cat: BambuCatalog }) {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const saved = usePrinting((s) => s.savedPrinters), all = allToolsWords(useJoined());
  const [refused, setRefused] = useState<CatalogIssue[]>([]);
  const current = project.printing.printer;
  const model = current ? printerById(cat, current.modelId) : undefined;
  const check = useMemo(() => checkProject(project, results, cat), [project, results, cat]);
  const common = COMMON_PRINTERS.map((id) => printerById(cat, id)).filter((m): m is PrinterModel => !!m);
  const rest = cat.printers.filter((m) => !COMMON_PRINTERS.includes(m.id));
  const other = current && !COMMON_PRINTERS.includes(current.modelId) ? current : null;
  const sizes = current ? [...new Set(current.nozzles.map((n) => n.diameterMm))] : [];

  const choose = (setup: PrinterSetup) => {
    const wrong = checkSetup(cat, setup).issues.filter((i) => i.severity === 'error');
    setRefused(wrong);
    if (!wrong.length) void setPrinter(setup);
  };
  const pick = (id: string) => choose(setupForModel(printerById(cat, id)!, current?.nozzles[0]?.diameterMm));
  const setupIssues = refused.length ? refused : check.setup.filter((i) => i.code !== 'no-printer');

  return (
    <>
      <div className="printer-cards" role="radiogroup" aria-label="Printer" data-testid="printer-cards">
        {common.map((m) => (
          <label key={m.id} className={`printer-card${current?.modelId === m.id ? ' on' : ''}`} data-testid={`printer-card-${m.id}`}>
            <input type="radio" name="printer" className="sr-only" checked={current?.modelId === m.id} onChange={() => pick(m.id)} />
            <PrinterPicture {...printerShape(m.id)} />
            <strong>{shortName(m.name)}</strong>
            <span>{bedSize(m)}</span>
          </label>
        ))}
        <label className={`printer-card printer-other${other ? ' on' : ''}`}>
          <strong>Another printer</strong>
          <select value={other ? other.modelId : ''} onChange={(e) => e.target.value && pick(e.target.value)} data-testid="printer-other">
            {!other && <option value="">Choose…</option>}
            {other && !model && <option value={other.modelId}>{other.modelName}</option>}
            {rest.map((m) => <option key={m.id} value={m.id}>{shortName(m.name)}</option>)}
          </select>
        </label>
      </div>

      {saved.length > 0 && (
        <div className="finish-row">
          <div><strong>Your saved printers</strong></div>
          <div className="button-row">
            {saved.map((s) => <button key={s.id} type="button" className="btn" aria-pressed={JSON.stringify(s.setup) === JSON.stringify(current)} onClick={() => choose(s.setup)}>{s.name}</button>)}
          </div>
        </div>
      )}

      {current && model && (
        <div className="finish-row" data-testid="simple-nozzle">
          <div>
            <strong id="nozzle-label">Nozzle size</strong>
            <span>The number on the metal tip of your printer. A smaller one prints finer lines, but takes longer.</span>
          </div>
          <div className="segmented" role="group" aria-labelledby="nozzle-label">
            {model.nozzleDiametersMm.map((d) => {
              const on = sizes.length === 1 && sizes[0] === d;
              return (
                <button key={d} type="button" aria-pressed={on} className={on ? 'on' : ''} data-testid={`simple-nozzle-${d}`}
                  onClick={() => choose({ ...current, nozzles: current.nozzles.map((n) => ({ ...n, diameterMm: d })) })}>{d} mm</button>
              );
            })}
          </div>
        </div>
      )}

      <div className="finish-problems" data-testid="printer-issues">
        <HandleNozzle />
        {setupIssues.map((i, k) => <Problem key={k} severity={i.severity} message={i.message} />)}
        {check.placement.map((i, k) => <Problem key={`p${k}`} severity="warning" message={i.message} />)}
        {check.placement.length > 0 && <button type="button" className="btn" onClick={() => void arrangeAll()} data-testid="printer-arrange">Arrange for me</button>}
      </div>

      <details className="disclosure finish-more" data-testid="printer-more">
        <summary>More options</summary>
        {current && model && (
          <label className="more-row">
            <span className="more-text"><strong>Printing surface</strong><span>The removable sheet your printer prints on.</span></span>
            <select value={current.bedType} onChange={(e) => choose({ ...current, bedType: e.target.value })} data-testid="simple-surface">
              {[...new Set([...plateTypesFor(model), current.bedType])].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
        )}
        <div className="more-row">
          <span className="more-text"><strong>Filaments, plates and print quality</strong><span>{all.where} Your design stays the same.</span></span>
          <button type="button" className="btn" onClick={showAllTools} data-testid="printing-all-tools">{all.open}</button>
        </div>
      </details>
    </>
  );
}

export function SimplePrinting({ close }: { close: () => void }) {
  const cat = usePrinting((s) => s.catalog);
  const err = usePrinting((s) => s.catalogError);
  const printer = useApp((s) => s.project.printing.printer);
  const empty = useApp((s) => s.project.rootIds.length === 0);
  const quality = usePrinting((s) => s.exportQuality);
  // Before a printer is chosen nothing is said about the file: what it holds depends on that choice.
  const shapesOnly = useApp((s) => !!s.project.printing.printer && savesShapesOnly(s.project, quality) && !savesHandles(s.project));
  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal finish-page" role="dialog" aria-label="Your printer" data-testid="printing-dialog" onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}>
        <div className="modal-head">
          <h2><Printer size={18} /> Your printer</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X size={18} /></button>
        </div>
        <div className="finish-body finish-single">
          <div className="finish-main">
            <h3 className="finish-title">Which printer do you have?</h3>
            <p className="finish-lead">{shapesOnly ? 'We use it to check that your parts fit. Your saved file holds the shapes only, so you choose your printer again in Bambu Studio.' : 'Your file is made for this printer and this nozzle, so choose the ones you have.'} You can change it at any time.</p>
            {err && <Problem severity="error" message={`The list of printers did not load. Reload the page to try again.\nDetails: ${err}`} />}
            {!cat && !err && <p className="hint">Loading the printers…</p>}
            {cat && <Choices cat={cat} />}
            <ToPrint />
          </div>
        </div>
        <div className="modal-actions finish-actions">
          <span className="hint">{printer ? `Set to ${printer.modelName}.` : ''}</span>
          {empty ? (
            <button type="button" className="btn btn-primary" onClick={close} data-testid="printing-next">Done</button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => openPage('export')} data-testid="printing-next">Next: save for printing <ArrowRight size={16} /></button>
          )}
        </div>
      </div>
    </div>
  );
}

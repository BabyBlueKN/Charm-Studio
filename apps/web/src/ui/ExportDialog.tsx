/**
 * Export for Bambu Studio (spec §16): what the project file will contain (printer, process,
 * filaments, plates) and a compatibility report. Errors block the export; the file itself is built
 * from the exact geometry in workers. Simple mode has its own page for the same export (SimpleExport).
 */
import { useEffect, useMemo } from 'react';
import { Download, X } from 'lucide-react';
import { presetFor, printerById } from '@charm-studio/catalog';
import { filamentWhenNone } from '@charm-studio/bambu3mf';
import { BAMBU_STUDIO_VERSION } from '@charm-studio/bambu3mf/version';
import { fileInUse, STRATEGIES } from '@charm-studio/printopt';
import { useApp } from '../state/app';
import { requiresGeometryOnly, checkProject, exportBambu, exportReport, loadCatalog, savesHandles, savesShapesOnly, usePrinting } from '../printing/printing';
import { QualityPicker } from './save/QualityPicker';
import { CutterNote, HandleNozzle, HandlesTogether, SidesTogether } from './save/HandleNotes';
import { stampsBackwards } from '../state/backwards';
import { faultyParts } from '../state/faults';
import { useSimple } from '../state/uiMode';
import { GATES, NOT_TESTED } from '../state/wording';
import { dialogFocus } from './dialogFocus';
import { orderFor, usePrintOrder } from '../printing/printOrder';
import { PrintOrder } from './PrintOrder';
import { Problem } from './Problem';
import { FineStampRow, SimpleExport } from './SimpleExport';
import { SaveExtras } from './save/SaveExtras';
import { ToPrint } from './ToPrint';
import { WordsBackwards } from './WordsBackwards';

export function ExportDialog() {
  const simple = useSimple();
  const open = usePrinting((s) => s.exportOpen);
  const cat = usePrinting((s) => s.catalog);
  const exporting = usePrinting((s) => s.exporting);
  const last = usePrinting((s) => s.lastExport);
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const current = useApp((s) => s.resultsProject === s.project);
  useEffect(() => {
    if (!open) return;
    void loadCatalog();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && usePrinting.setState({ exportOpen: false });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const quality = usePrinting((s) => s.exportQuality);
  const order = usePrintOrder((s) => s.order);
  // The quality and the print order change the plan (read inside exportReport), so the report follows them.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rep = useMemo(() => (open ? exportReport(project, results, current, cat) : null), [open, project, results, current, cat, quality, order]);
  const check = useMemo(() => (open && cat ? checkProject(project, results, cat) : null), [open, project, results, cat]);
  if (!open || !rep) return null;
  const apart = !!project.printing.apart;
  const close = () => usePrinting.setState({ exportOpen: false });
  if (simple) return <SimpleExport rep={rep} close={close} />;
  const picksQuality = requiresGeometryOnly(project) && !savesHandles(project);
  if (savesShapesOnly(project, quality)) {
    const solids = project.rootIds.filter((id) => project.nodes[id]!.visible && project.nodes[id]!.role === 'solid');
    const failed = faultyParts(project, results).length > 0;
    const ready = current && !failed && solids.length > 0 && solids.length === rep.parts;
    return <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal" role="dialog" aria-label="Geometry only" data-testid="export-dialog">
        <span role="status" className="sr-only">{exporting && 'Saving...'}</span>
        <div className="modal-head">
          <h2><Download size={18} /> Geometry only · Native preset required</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </div>
        <div className="page-narrow">
        <WordsBackwards />
        {picksQuality && <QualityPicker disabled={exporting} />}
        <ToPrint />
        {current && !failed && <SaveExtras />}
        {apart ? <p>Download two 3MF files: one with the stamps, one with the cutters. Lock parts and other solids go with the stamps.</p> : <p>Download a ZIP with separate 3MF files for X2D stamps and A1 cutters and handles. Other solids are grouped separately.</p>}
        <p>V7 and V7.1 handles get a project file of their own with print settings: 0.4 mm nozzle, Bambu PLA Tough+, 0.08 mm layers up to the stamp’s back and 0.20 mm above. A design of handles only is saved as that one file.</p>
        <p>For the other files, choose native presets and arrange parts in Bambu Studio.{!apart && ' Targets.json describes process targets.'} Stamps are single solids without material assignments.</p>
        <table className="plan-table"><tbody>
          {GATES.map((gate, i) =>
            <tr key={gate.technical}><th title={gate.plain}>{gate.technical}</th><td>{i === 0 && current && failed ? 'FAIL' : 'NOT RUN'}</td></tr>)}
        </tbody></table>
        <Problem severity="warning" message={`${NOT_TESTED.title}. ${NOT_TESTED.hold} ${NOT_TESTED.saveAnyway}`} />
        <FineStampRow ready={ready && !exporting} />
        {!ready && <p role="status">{!current ? 'Getting your parts ready…' : 'Fix the parts with a problem, and show at least one solid part.'}</p>}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={close}>Close</button>
          <button className="btn btn-primary" data-testid="export-3mf" disabled={!ready || exporting} onClick={() => void exportBambu()}>{exporting ? 'Saving…' : apart ? 'Download the 3MF files' : 'Download geometry ZIP'}</button>
        </div>
      </div>
    </div>;
  }
  const printer = project.printing.printer;
  const model = printer && cat ? printerById(cat, printer.modelId) : undefined;
  const plan = rep.plan && rep.plan.ok ? rep.plan.plan : null;
  const file = fileInUse(project);
  const strategy = file ? { name: `As in ${file.name}` } : STRATEGIES.find((s) => s.kind === project.printing.optimisation.strategy)!;
  const errors = rep.issues.filter((i) => i.severity === 'error');
  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal modal-wide" role="dialog" aria-label="Export for Bambu Studio" data-testid="export-dialog">
        <span role="status" className="sr-only">{exporting && 'Saving...'}</span>
        <div className="modal-head">
          <h2><Download size={18} /> Export for Bambu Studio</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </div>
        <div className="printing-grid">
          <div>
            <h3 className="section-title">Project file</h3>
            <table className="plan-table" data-testid="export-summary">
              <tbody>
                <tr><th>Printer</th><td>{printer ? `${printer.modelName}, ${[...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' / ')} mm nozzle, ${printer.bedType}` : 'none chosen'}</td></tr>
                <tr><th>Print profile</th><td>{plan ? plan.process.name : '—'}</td></tr>
                <tr><th>Strategy</th><td>{strategy.name}{plan ? `: ${plan.objects.reduce((n, o) => n + o.ranges.length, 0)} height ranges` : ''}</td></tr>
                <tr>
                  <th>Filaments</th>
                  <td>
                    {project.printing.filaments.length === 0 && (cat && plan ? `none (${filamentWhenNone(cat, plan).name} is used)` : 'none')}
                    {project.printing.filaments.map((f, k) => {
                      const product = f.productId && cat ? cat.filaments.find((q) => q.id === f.productId) : undefined;
                      const preset = product && plan ? presetFor(product, plan.machinePreset.name)?.name : undefined;
                      const ext = f.extruder === 'auto' ? '' : ` · ${model?.extruders[f.extruder]?.name ?? `extruder ${f.extruder + 1}`}`;
                      return (
                        <div key={f.id}>
                          <span className="swatch" style={{ background: f.hex }} /> {k + 1}. {f.name} {f.colourName}
                          <span className="hint"> · {f.custom ? 'custom, on the Generic profile' : preset ? preset : 'Generic profile'}{ext}</span>
                        </div>
                      );
                    })}
                  </td>
                </tr>
                <tr>
                  <th>Plates</th>
                  <td>
                    {orderFor(project) ? 'New ones when you save, for the print order below' : project.printing.plates.map((pl, k) => {
                      const n = check ? [...check.plateOf.values()].filter((i) => i === k).length : 0;
                      return <div key={pl.id}>{pl.name}: {n} part{n === 1 ? '' : 's'}</div>;
                    })}
                  </td>
                </tr>
              </tbody>
            </table>
            {picksQuality && <QualityPicker disabled={exporting} />}
            <CutterNote plan={rep.plan} />
            <PrintOrder />
            <ToPrint />
            {current && !errors.length && <SaveExtras />}
            <p className="hint">Exact geometry, tessellated to 0.005 mm. Checked by loading and slicing exports in Bambu Studio {BAMBU_STUDIO_VERSION}.</p>
          </div>
          <div>
            <h3 className="section-title">Compatibility</h3>
            <div data-testid="export-report">
              <WordsBackwards />
              {rep.issues.length === 0 && !stampsBackwards(project).length && <div className="issue issue-info" data-testid="export-ok">No problems found here. This file has not been sliced: open it in Bambu Studio and look it over before you print.</div>}
              {rep.issues.map((i, k) => (
                <Problem key={k} severity={i.severity} message={i.message} />
              ))}
              <SidesTogether />
              <HandleNozzle />
              <HandlesTogether />
            </div>
            {last && (
              <div className="section" data-testid="export-done">
                <p className="hint">
                  Saved <strong>{last.file}</strong>: {last.summary.objects} object{last.summary.objects === 1 ? '' : 's'} on {last.summary.plates.length} plate{last.summary.plates.length === 1 ? '' : 's'}, {last.summary.heightRanges} height ranges, {last.summary.triangles.toLocaleString()} triangles.
                </p>
                {last.issues.map((i, k) => (
                  <Problem key={k} severity={i.severity} message={i.message} />
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={close}>Close</button>
          <button type="button" className="btn btn-primary" disabled={!rep.ready || exporting} title={errors[0]?.message} onClick={() => void exportBambu()} data-testid="export-3mf">
            {exporting ? 'Saving…' : 'Export .3mf'}
          </button>
        </div>
      </div>
    </div>
  );
}

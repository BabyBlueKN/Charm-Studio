/**
 * Saving for printing, in simple mode (W-16d): the parts, the printer, what has not been tested and
 * one button. It saves exactly what the all-tools page saves (`exportBambu`); only the page differs.
 */
import { HelpMark } from './HelpMark';
import { useMemo, useState } from 'react';
import { Check, Circle, CircleCheck, Download, FlaskConical, X } from 'lucide-react';
import { handleRevision, isEffectivelyLocked, sideOf, type NodeId, type PrintSide, type Project, type SceneNode, type StampNode } from '@charm-studio/document';
import { fileInUse, STRATEGIES } from '@charm-studio/printopt';
import { flatHandle, handlePrintDefaults, isGluedMount, printOptDefaults } from '@charm-studio/defaults';
import { fineStampProblem, stampsOf } from '@charm-studio/bambu3mf/fine-stamp-rules';
import { toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { faultSaid, faultyParts } from '../state/faults';
import { WORDS_BACKWARDS } from '../state/backwards';
import { flowIssues } from '../state/flow';
import { useThinLines } from '../state/thinLines';
import { openPage } from '../state/pages';
import { goToTab } from '../ui/AppTabs';
import { showAllTools } from '../state/tabs';
import { noHandleLine } from './handleWords';
import { changeSetParts, partsValue } from './setPartsChange';
import { useLengths } from '../state/units';
import { GATES, HANDLES_NOT_TESTED, NOT_SLICED, NOT_TESTED, HANDLE_SETTINGS, SHAPES_ONLY, filamentWords, madeFor, nextSteps, plural } from '../state/wording';
import { arrangeAll, checkProject, exportBambu, exportFineStamps, requiresGeometryOnly, savesHandles, savesShapesOnly, slotOf, slotsOf, usePrinting, type ExportReport } from '../printing/printing';
import { QualityPicker } from './save/QualityPicker';
import { dialogFocus } from './dialogFocus';
import { MeshPicture } from './MeshPicture';
import { SaveExtras } from './save/SaveExtras';
import { ToPrint } from './ToPrint';
import { CutterNote, HandleNozzle, HandlesTogether, SidesTogether } from './save/HandleNotes';
import { Problem } from './Problem';
import { WordsBackwards } from './WordsBackwards';
import { filamentWhenNone, plateHandlesOf } from '@charm-studio/bambu3mf';
import { NeedList, NeedWarning, useNeeds } from '../inventory/NeedLine';
import { WaitingHere } from '../inventory/SavedPrints';
import { useDesignCosts } from '../print/designCosts';
import { designSubject } from '../printing/ownPrint';
import { PrintOrder } from './PrintOrder';
import { PrinterPicture } from './PrinterPicture';
import { printerShape } from './printerChoice';
import { allToolsWords, useJoined } from '../state/joined';

const KIND: Partial<Record<SceneNode['kind'], string>> = { stamp: 'Stamp', cutter: 'Cookie cutter', handle: 'Handle', lockPart: 'Lock part', text: 'Text', group: 'Group' };

/** How a handle goes on the stamps in this file, and whether the file has handles. */
export function glueStep(p: Project): { glue?: 'in' | 'on' | 'both'; handles: boolean } {
  const nodes = Object.values(p.nodes).filter((n) => n.visible);
  const kinds = nodes.flatMap((n) => (n.kind === 'handle' ? [n.settings.standard] : n.kind === 'stamp' ? [handleRevision(n.settings.recess.enabled, n.settings.standard)] : [])).filter(isGluedMount);
  return { handles: nodes.some((n) => n.kind === 'handle'), ...(kinds.length ? { glue: kinds.every((k) => k === flatHandle.revision) ? 'on' as const : kinds.includes(flatHandle.revision) ? 'both' as const : 'in' as const } : {}) };
}

/** The filaments of the file in words; `none` is what it is made for when no filament is chosen. The colour is named only where it tells two apart. */
const filamentsIn = (p: Project, parts: readonly SceneNode[], none: string): string =>
  filamentWords(parts.flatMap((n) => slotsOf(p, n.id).map((s) => ({ part: (KIND[n.kind] ?? n.name).toLowerCase(), filament: !s ? none : p.printing.filaments.length > 1 ? `${s.name} ${s.colourName}` : s.name }))));

/** Which of the files in the ZIP holds a part: the same split as packages/bambu3mf/src/geometry.ts. */
const zipGroup = (n: SceneNode) => (n.kind === 'stamp' || n.kind === 'lockPart' ? 'X2D' : n.kind === 'handle' || n.kind === 'cutter' ? 'A1' : 'Other');

const list = (words: string[]) => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** The stamp alone with the two-nozzle recipe; says why when a stamp cannot use it. Nothing without a stamp. */
export function FineStampRow({ ready }: { ready: boolean }) {
  const project = useApp((s) => s.project);
  const ids = stampsOf(project);
  if (!ids.length) return null;
  const why = ids.map((id) => fineStampProblem(project, id)).find(Boolean);
  return (
    <div className="more-row">
      <span className="more-text">
        <strong>Stamp for a Bambu Lab X2D with two nozzle sizes</strong>
        <span>Fine picture with 0.2 mm, the rest with 0.4 mm. It only works with a separate two-nozzle slicer, and it has not been printed yet.</span>
        {why && <span data-testid="fine-stamp-why">{why}</span>}
      </span>
      <button type="button" className="btn" disabled={!ready || !!why} onClick={() => void exportFineStamps()} data-testid="fine-stamp">Save stamp file</button>
    </div>
  );
}

export function SimpleExport({ rep, close }: { rep: ExportReport; close: () => void }) {
  const L = useLengths();
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const meshes = useApp((s) => s.meshes);
  const current = useApp((s) => s.resultsProject === s.project);
  const cat = usePrinting((s) => s.catalog), all = allToolsWords(useJoined());
  const catalogError = usePrinting((s) => s.catalogError);
  const exporting = usePrinting((s) => s.exporting);
  /** The file saved from this page, for the design as it was then. */
  const [saved, setSaved] = useState<{ files: string[]; project: typeof project } | null>(null);
  const quality = usePrinting((s) => s.exportQuality);
  const shapesOnly = savesShapesOnly(project, quality);
  const thin = useThinLines();
  /** Cookie parts: the user picks shapes only or a quality of print settings. */
  const picksQuality = requiresGeometryOnly(project) && !savesHandles(project);
  /** Handles alone are saved with their print settings. */
  const handlesOnly = savesHandles(project);
  const check = useMemo(() => (cat ? checkProject(project, results, cat) : null), [project, results, cat]);

  const parts = project.rootIds.map((id) => project.nodes[id]!).filter((n) => n.visible && n.role === 'solid');
  // Helper shapes of an opened file are hidden and saved with their part all the same.
  const hidden = project.rootIds.filter((id) => !project.nodes[id]!.visible && !(fileInUse(project) && project.nodes[id]!.filePrint?.helper)).length;
  const failed = current ? faultyParts(project, results) : [];
  // The same conditions as the all-tools page.
  const ready = shapesOnly ? current && !failed.length && parts.length > 0 && parts.length === rep.parts : rep.ready;
  const waiting = !current || !cat;
  const subject = designSubject(project), takes = useDesignCosts(cat, ready && !exporting, null, true).now, needs = useNeeds(takes, subject);
  const other = shapesOnly
    ? []
    : rep.issues.filter((i) => i.severity !== 'info' && !check?.placement.some((p) => p.message === i.message) && !failed.some((n) => i.message.startsWith(`"${n.name}" has a geometry problem`)));
  const blocking = failed.length + other.filter((i) => i.severity === 'error').length + (shapesOnly ? 0 : (check?.placement.length ?? 0));
  const notes = current ? flowIssues(project, results, parts.map((n) => n.id), thin).filter((i) => i.severity === 'warning' && i.message !== WORDS_BACKWARDS) : [];
  const noHandle = noHandleLine(project);
  /** The only stamp here: its handle can be put into this file with one press, as with the switch of its set. */
  const [added, setAdded] = useState<string | null>(null);
  const stamps = parts.filter((n): n is StampNode => n.kind === 'stamp'), only = stamps.length === 1 ? stamps[0]! : null;
  const addedNow = !!only && added === only.id && partsValue(project, only).handle, one = only && (addedNow || !partsValue(project, only).handle) && !isEffectivelyLocked(project, only.id) ? only : null;
  const toHandles = <button type="button" className="link-btn" onClick={() => { close(); goToTab('handles'); }}>Make handles</button>;
  const isSet = parts.some((n) => n.kind === 'stamp' || n.kind === 'cutter');
  const what = isSet ? 'cookie set' : 'design';
  const files = saved && saved.project === project ? saved.files : null;
  const done = files ? list(files) : null;
  // Stamps and cutters on plates of their own: a file for each, and one for handles.
  const apart = !!project.printing.apart && !handlesOnly;
  const has = (side: PrintSide) => parts.some((n) => sideOf(project, n.id) === side);

  const title = done
    ? 'Saved! Here is what to do next'
    : !parts.length
      ? 'There is nothing to save yet'
      : waiting
        ? 'Getting your parts ready…'
        : ready && check?.placement.length
          ? 'Some parts do not fit on your printer yet'
          : ready
            ? `Your ${what} is ready to save`
            : blocking
              ? `${plural(blocking, 'thing')} to fix before you save`
              : 'Getting your parts ready…';

  const save = async (only?: PrintSide) => {
    const done = await exportBambu(only);
    // What was changed while the file was written is not in it: then this page does not say that the design is saved.
    if (!done) return;
    // Saving one of them again keeps the list of all.
    setSaved((s) => ({ files: only && s?.project === done.of ? s.files : done.files, project: done.of }));
    // This page now says the same and more; the short message would only cover it.
    useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.kind !== 'success') }));
  };
  const showPart = (id: NodeId) => {
    close();
    A.setSelection([id]);
    A.fitSelection();
  };
  const allTools = () => {
    showAllTools();
    openPage('printing', 'plates');
  };

  const printer = project.printing.printer;
  const nozzles = printer ? [...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' and ') : '';
  const filament = !shapesOnly && cat && rep.plan?.ok ? filamentsIn(project, parts, filamentWhenNone(cat, rep.plan.plan).name) : '';
  const made = printer && filament ? { made: madeFor({ printer: printer.modelName, nozzle: nozzles, plate: printer.bedType, filament }) } : {};
  const file = fileInUse(project);
  const strategy = file ? { name: `As in ${file.name}` } : STRATEGIES.find((s) => s.kind === project.printing.optimisation.strategy)!;
  const chosen = [
    ...(shapesOnly && project.printing.filaments.length ? [plural(project.printing.filaments.length, 'filament')] : []),
    ...(file || project.printing.optimisation.strategy !== printOptDefaults.strategy ? [`print quality “${strategy.name}”`] : []),
  ];
  const settled = new Set(plateHandlesOf(project));
  const inZip = ['X2D', 'A1', 'A1-Handles', 'Other'].flatMap((g) => {
    const of = parts.filter((n) => (settled.has(n.id) ? 'A1-Handles' : zipGroup(n)) === g).map((n) => `the ${(KIND[n.kind] ?? n.name).toLowerCase()}`);
    return of.length ? [{ file: g === 'A1-Handles' ? g : `${g}-GeometryOnly`, parts: list([...new Set(of)]) }] : [];
  });

  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal finish-page" role="dialog" aria-label="Save for printing" data-testid="export-dialog">
        <div className="modal-head">
          <h2><Download size={18} /> Save for printing</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X size={18} /></button>
        </div>
        <div className="finish-body">
          <div className="finish-main">
            <div role="status" data-testid="export-title">
              <h3 className="finish-title">{!exporting && done && <CircleCheck size={26} aria-hidden="true" />}{exporting ? 'Saving...' : title}</h3>
              {!exporting && done && <p className="finish-lead">{files!.length > 1 ? 'Your files are' : 'Your file is'} <strong>{done}</strong>. Look in your Downloads folder, unless your browser asked you for another place.{files!.length > 1 && ' If your browser asks whether this page may save several files, choose Allow.'}</p>}
            </div>
            {!done && (parts.length ? (
              <p className="finish-lead">
                {parts.length === 1 ? 'This part goes' : `These ${parts.length} parts go`} into {handlesOnly ? 'one file, with the print settings' : apart ? `${has('stamps') && has('cutters') ? 'two files: the stamps in one and the cutters in the other' : 'one file'}${shapesOnly ? ', as shapes only' : ''}${shapesOnly && settled.size ? '. The handles get a file with their print settings' : ''}` : shapesOnly ? `one ZIP file, as shapes only${settled.size ? ', with print settings for the handle' : ''}` : 'one file'}{failed.length ? ' when everything is ready' : ''}.
                {hidden > 0 && ` ${plural(hidden, 'hidden part')} ${hidden === 1 ? 'is' : 'are'} left out.`}
              </p>
            ) : (
              <p className="finish-lead">{hidden ? 'All your parts are hidden. Show a part, or make a new cookie cutter.' : 'Make a cookie cutter first, then come back here.'}</p>
            ))}
            {!done && (noHandle || addedNow) && <p className="finish-lead no-handle" data-testid="export-no-handle">
              <span role="status">{addedNow ? 'A handle for this stamp is in the file now.' : noHandle}</span>
              <span>{/* One button that stays in its place, so that the keyboard does too. */}
              {one && <><button type="button" className="link-btn" data-testid="export-one-handle" onClick={() => { const why = changeSetParts(one, { handle: !addedNow }); if (why) toast(why, 'warning'); else setAdded(addedNow ? null : one.id); }}>{addedNow ? 'Take it out again' : 'Add one here'}</button>{!addedNow && ' or '}</>}
              {!addedNow && toHandles}</span>
            </p>}
            {picksQuality && !done && parts.length > 0 && <><QualityPicker disabled={exporting} />{!shapesOnly && <CutterNote plan={rep.plan} />}</>}
            <PrintOrder />
            {parts.length > 0 && !done && <ToPrint />}
            {!done && <NeedList needs={needs} />}
            {!exporting && !done && <WaitingHere subject={subject} />}
            <div className="finish-problems" data-testid="export-report">
              {!done && <WordsBackwards />}
              {catalogError && <Problem severity="error" message={`The list of printers did not load. Reload the page to try again.\nDetails: ${catalogError}`} />}
              {failed.map((n) => (
                <Problem key={n.id} severity="error" message={faultSaid(n)}>
                  <button type="button" className="btn" onClick={() => showPart(n.id)}>Show me</button>
                </Problem>
              ))}
              {!!check?.placement.length && !done && (
                <>
                  {check.placement.map((i, k) => <Problem key={k} severity={shapesOnly ? 'warning' : 'error'} message={i.message} />)}
                  <button type="button" className="btn" onClick={() => void arrangeAll()} data-testid="export-arrange">Arrange for me</button>
                </>
              )}
              {parts.length > 0 && other.map((i, k) => <Problem key={k} severity={i.severity} message={i.message} />)}
              {!done && <><SidesTogether /><HandleNozzle /><HandlesTogether /></>}
            </div>
            {done ? (
              <ol className="finish-steps" data-testid="export-next-steps">
                {nextSteps(done, { ...(apart ? { apart: files! } : {}), shapesOnly, handlesOnly, ...glueStep(project), files: inZip, ...made }).map((s) => (
                  <li key={s.title}><div><strong>{s.title}</strong><p>{s.body}{s.handles && <> {toHandles}</>}</p></div></li>
                ))}
              </ol>
            ) : parts.length ? (
              <ul className="part-cards" data-testid="export-parts">
                {parts.map((n) => {
                  const r = results.get(n.id);
                  const b = r?.bounds;
                  const kind = KIND[n.kind] ?? 'Shape';
                  return (
                    <li key={n.id}>
                      <MeshPicture mesh={r?.meshKey ? meshes.get(r.meshKey) : undefined} colour={slotOf(project, n.id)?.hex ?? n.color} label={`Picture of ${n.name}`} />
                      <strong>{kind}</strong>
                      <span title={n.name}>{n.name}</span>
                      <span>{b ? `${L.size([b.max[0] - b.min[0], b.max[1] - b.min[1]], 1)}, ${L.len(b.max[2] - b.min[2], 1)} tall` : r?.error ? 'Not ready' : 'Working…'}</span>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {!exporting && done && <WaitingHere subject={subject} />}
            {notes.length > 0 && !done && (
              <details className="disclosure finish-more" data-testid="export-notes">
                <summary>{plural(notes.length, 'thing')} to look at before printing</summary>
                {notes.map((i, k) => <Problem key={k} severity="warning" message={i.message}><button type="button" className="btn btn-small" onClick={() => showPart(i.nodeId)}>Show {i.name}</button></Problem>)}
              </details>
            )}
            {current && !failed.length && isSet && <SaveExtras {...(ready && !shapesOnly && !(takes && 'problem' in takes) && { file: takes ? takes.grams : null })} />}
            {parts.length > 0 && !done && (
              <details className="disclosure finish-more" data-testid="export-more">
                <summary>More options</summary>
                <FineStampRow ready={ready && !exporting} />
                <div className="more-row">
                  <span className="more-text"><strong>STL file</strong><span>{apart ? 'The stamps in one file and the cutters in another' : 'One file with every part'}, for other print programs.</span></span>
                  <button type="button" className="btn" disabled={!ready} onClick={() => void A.exportStl(false)} data-testid="simple-stl">Save STL</button>
                </div>
                <div className="more-row">
                  <span className="more-text"><strong>STEP file</strong><span>For changing the shapes in another design program.</span></span>
                  <button type="button" className="btn" disabled={!ready} onClick={() => void A.exportStep(false)} data-testid="simple-step">Save STEP</button>
                </div>
                <div className="more-row">
                  <span className="more-text"><strong>Filaments, plates and print quality</strong><span>{all.where} Your design stays the same.</span></span>
                  <button type="button" className="btn" onClick={allTools} data-testid="export-all-tools">{all.open}</button>
                </div>
              </details>
            )}
          </div>

          <aside className="finish-side" aria-label="Printer and testing">
            <section className="finish-card">
              <h4>Your printer</h4>
              <div className="finish-printer" data-testid="export-printer">
                <PrinterPicture {...printerShape(printer?.modelId)} />
                <div>
                  <strong>{printer ? printer.modelName : 'Not chosen yet'}</strong>
                  {printer && <span>{handlesOnly ? handlePrintDefaults.nozzleMm : nozzles} mm nozzle</span>}
                </div>
                <button type="button" className="btn" onClick={() => openPage('printing')} data-testid="export-change-printer">{printer ? 'Change' : 'Choose'}</button>
              </div>
              {parts.length > 0 && <p className="hint">
                {handlesOnly ? HANDLE_SETTINGS : shapesOnly ? SHAPES_ONLY : `The file is made for this printer${printer && filament ? ` with the ${printer.bedType}. Filament: ${filament}` : ''}.`}
              </p>}
              {chosen.length > 0 && (
                <p className="hint" data-testid="export-hidden-values">
                  {shapesOnly ? `Not in this file: your ${list(chosen)}.` : `Also in this file: ${list(chosen)}.`}{' '}
                  <button type="button" className="link-btn" onClick={allTools}>{all.open}</button>
                </p>
              )}
            </section>
            {parts.length > 0 && <section className="finish-card finish-untested" data-testid="export-untested">
              <h4><FlaskConical size={16} aria-hidden="true" /> {handlesOnly ? HANDLES_NOT_TESTED.title : shapesOnly ? NOT_TESTED.title : NOT_SLICED.title}</h4>
              {handlesOnly || shapesOnly ? <p>{handlesOnly ? HANDLES_NOT_TESTED.body : `${NOT_TESTED.hold} ${NOT_TESTED.saveAnyway}`}</p>
                : <p>Look it over there first. <HelpMark name="Why look it over in Bambu Studio?">{NOT_SLICED.body}</HelpMark></p>}
              {shapesOnly && !handlesOnly && (
                <ul className="gate-list" data-testid="export-gates">
                  {GATES.map((g, i) => {
                    const bad = i === 0 && failed.length > 0;
                    return <li key={g.technical}><Circle size={12} aria-hidden="true" /><span>{g.plain}</span><em>{bad ? 'Problem found' : 'Not done'}</em></li>;
                  })}
                </ul>
              )}
            </section>}
          </aside>
        </div>
        <div className="modal-actions finish-actions">
          {!done && <NeedWarning needs={needs} />}
          <span className="hint">{!parts.length ? '' : done ? 'You can come back and save again at any time.' : shapesOnly && !handlesOnly ? 'Saves the shapes only. You choose the printer in Bambu Studio.' : 'Saves a 3MF file for Bambu Studio. Your design stays open.'}</span>
          {done ? (
            <>
              {apart && files!.length > 1
                ? (['stamps', 'cutters'] as const).filter(has).map((s) => <button key={s} type="button" className="btn" disabled={!ready || exporting} onClick={() => void save(s)} data-testid={`export-again-${s}`}>{exporting ? 'Saving…' : `Save the ${s} again`}</button>)
                : <button type="button" className="btn" disabled={!ready || exporting} onClick={() => void save()} data-testid="export-3mf">{exporting ? 'Saving…' : 'Save again'}</button>}
              <button type="button" className="btn btn-primary" onClick={close} data-testid="export-finish"><Check size={16} /> Back to my design</button>
            </>
          ) : parts.length || hidden ? (
            <button type="button" className="btn btn-primary" disabled={!ready || exporting} onClick={() => void save()} data-testid="export-3mf"><Download size={16} /> {exporting ? 'Saving…' : 'Save for printing'}</button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => openPage('studio')} data-testid="export-make">Make a cookie cutter</button>
          )}
        </div>
      </div>
    </div>
  );
}

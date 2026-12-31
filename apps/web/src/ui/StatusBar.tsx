/** The status bar: in simple mode only what helps anyone (saved, problems, size, working). */
import { useMemo } from 'react';
import { AlertTriangle, Check, CloudCheck, Magnet } from 'lucide-react';
import { aabb } from '@charm-studio/core';
import { commands } from '@charm-studio/document';
import { modelingDefaults } from '@charm-studio/defaults';
import { docStore, useApp } from '../state/app';
import { flowIssues } from '../state/flow';
import { useThinLines } from '../state/thinLines';
import { modelInView, useModel } from '../split/model';
import { isBeside, useAppTab } from '../state/uiMode';
import { shownStep, toStored, useLengths } from '../state/units';
import { problemWords } from './FlowBar';
import { SnapSettings } from './SnapSettings';
import { Unfold } from './BarControls';
import { piecesBounds } from '../state/design';
import { useOnPhone } from '../state/phoneLayout';
import { activeStamp, livePieces, setPrefs, useWorkspace } from '../state/workspace';
import { useHasStamp, useShownView } from '../state/shownView';
import { usePrintWork } from './workSteps';
import { PLACE_MODES, type PlaceMode } from '../state/placement';

/** Everything the status bar says to someone who is not technical. */
/** A 3D model in view: how it is kept, and how large it is. */
function ModelStatus() {
  const phone = useOnPhone(), kept = useModel((s) => !!s.id && !s.unsaved), keeping = useModel((s) => s.keeping), unsaved = useModel((s) => s.unsaved), triangles = useModel((s) => (s.info ? s.now.parts.reduce((n, p) => n + (p.shape.indices.length + p.shape.cut.indices.length) / 3, 0) : 0));
  return (
    <footer className="statusbar simple" aria-label="Status">
      {kept && <span className="sb-item" data-testid={keeping ? 'model-keeping' : 'model-kept'}><CloudCheck aria-hidden /> {keeping ? 'Saving…' : phone ? 'Kept on this phone' : 'Kept on this computer'}</span>}
      {unsaved && <span className="sb-item" data-testid="model-unsaved"><AlertTriangle aria-hidden /> Not kept in this browser</span>}
      {triangles > 0 && <span className="sb-item">{triangles.toLocaleString()} triangles</span>}
    </footer>
  );
}

function SimpleStatus({ print }: { print: boolean }) {
  const L = useLengths();
  const project = useApp((s) => s.project);
  const selection = useApp((s) => s.selection);
  const results = useApp((s) => s.results);
  const status = useApp((s) => s.kernelStatus);
  const kernelError = useApp((s) => s.kernelError);
  const autosavedAt = useApp((s) => s.autosavedAt);
  const dirty = useApp((s) => s.dirty);
  const current = useApp((s) => s.resultsProject === s.project);
  const artBusy = useWorkspace((w) => w.artBusy), printWork = usePrintWork((w) => w.says), says = print ? printWork : null;
  const empty = project.rootIds.length === 0;
  const thin = useThinLines();
  const issues = useMemo(() => (current ? flowIssues(project, results, Object.keys(project.nodes), thin) : []), [current, project, results, thin]);
  const errors = issues.filter((i) => i.severity === 'error').length;
  const boxes = current ? selection.map((id) => results.get(id)?.bounds).filter((b): b is NonNullable<typeof b> => !!b) : [];
  const size = boxes.length ? aabb.size(aabb.unionAll(boxes)) : null;
  return (
    <footer className="statusbar simple" aria-label="Status">
      {!empty && (
        <span className="sb-item" role="status" data-testid="save-status" title={autosavedAt ? `Saved by itself at ${new Date(autosavedAt).toLocaleTimeString()}. Use Save to keep it as a file.` : undefined}>
          {autosavedAt ? <><CloudCheck aria-hidden /> Saved on this computer</> : dirty ? 'Not saved yet' : <><CloudCheck aria-hidden /> Saved</>}
        </span>
      )}
      {/* On the Print page "Look at these" says what was found: this one knows the shapes only. */}
      {!empty && current && (!print || issues.length > 0) && (
        <span className={`sb-item ${errors ? 'sb-error' : issues.length ? 'sb-warn' : 'sb-ok'}`} data-testid="problems">
          {issues.length ? <AlertTriangle aria-hidden /> : <Check aria-hidden />} {problemWords(errors, issues.length - errors)}
        </span>
      )}
      {size && !print && <span className="sb-item" data-testid="selection-size">Selected: {L.size(size, 1)}</span>}
      <span className="sb-spacer" />
      {artBusy > 0 && <span className="sb-item" role="status" data-testid="art-busy">Working on your picture…</span>}
      <span className={`sb-item kernel-${says && status === 'ready' ? 'busy' : status}`} role="status" data-testid="kernel-status" title={kernelError ?? undefined}>
        <span className="dot" />
        {says && status === 'ready' ? says : status === 'loading' ? 'Getting ready…' : status === 'busy' ? 'Working…' : status === 'ready' ? 'Ready' : 'Something went wrong. Reload this page; your work is kept.'}
      </span>
    </footer>
  );
}

export function StatusBar() {
  // The Sketch start page places nothing, so the grid and drop settings wait for the 3D Editor.
  const tab = useAppTab(), model = useModel(modelInView);
  return tab === 'editor' ? <FullStatus /> : tab === 'splitter' && model ? <ModelStatus /> : <SimpleStatus print={isBeside(tab)} />;
}

const MODE = { '3d': '3D model', '2d': '2D artwork', split: '2D + 3D' } as const;

function FullStatus() {
  const L = useLengths();
  const selection = useApp((s) => s.selection);
  const results = useApp((s) => s.results);
  const settings = useApp((s) => s.project.settings);
  const kernelStatus = useApp((s) => s.kernelStatus);
  const kernelError = useApp((s) => s.kernelError);
  const autosavedAt = useApp((s) => s.autosavedAt);
  // Exact measurements are shown only when they describe the current document state.
  const current = useApp((s) => s.resultsProject === s.project);
  const errors = [...results.values()].filter((r) => r.error || r.issues?.some((i) => i.severity === 'error'));
  const boxes = current ? selection.map((id) => results.get(id)?.bounds).filter((b): b is NonNullable<typeof b> => !!b) : [];
  const size = boxes.length ? aabb.size(aabb.unionAll(boxes)) : null;
  const view = useShownView(), stamped = useHasStamp();
  const cursor = useWorkspace((s) => s.cursorMm);
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const stamp = useApp((s) => activeStamp(s.project, s.selection));
  const pieces = livePieces(stamp, pieceSel);
  const pb = pieces.length && stamp?.artwork.design ? piecesBounds(stamp.artwork.design, pieces) : null;

  const artBusy = useWorkspace((w) => w.artBusy);
  const placeMode = useWorkspace((w) => w.placeMode);
  const placeOffset = useWorkspace((w) => w.placeOffsetMm);
  const aids = (
    <>
      <span className="sb-item">
        <label className="check">
          <input type="checkbox" checked={settings.snapEnabled} onChange={(e) => commands.setSettings(docStore, { snapEnabled: e.target.checked })} />
          Snap
        </label>
        <select
          aria-label="Grid snap increment"
          value={settings.snapMm}
          onChange={(e) => commands.setSettings(docStore, { snapMm: Number(e.target.value) })}
          data-testid="snap-select"
        >
          {[...new Set([...modelingDefaults.snapIncrementsMm, settings.snapMm])].sort((a, b) => a - b).map((v) => (
            <option key={v} value={v}>{L.len(v)}</option>
          ))}
        </select>
        {view !== '2d' && <SnapSettings where="3d" />}
      </span>
      <span className="sb-item">
        <label className="check" title={PLACE_MODES.find((m) => m.id === placeMode)!.hint + '. Hold Alt while dropping to ignore the grid.'}>
          Drop on
          <select aria-label={stamped ? 'Where dropped shapes and artwork attach' : 'Where dropped shapes attach'} value={placeMode} data-testid="place-mode" onChange={(e) => useWorkspace.setState({ placeMode: e.target.value as PlaceMode })}>
            {PLACE_MODES.map((m) => <option key={m.id} value={m.id} title={m.hint}>{m.label}</option>)}
          </select>
        </label>
        <label className="check" title={`Gap between the surface and a dropped basic shape.${stamped ? ' Stamp artwork always sits on the stamp.' : ''}`}>
          Offset
          <input type="number" className="sb-num" step={shownStep(0.1, L.unit)} value={L.num(placeOffset)} aria-label={`Placement offset in ${L.unit === 'in' ? 'inches' : 'millimeters'}`} data-testid="place-offset"
            onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) useWorkspace.setState({ placeOffsetMm: toStored(v, L.unit) }); }} />
          {L.unit}
        </label>
      </span>
    </>
  );
  return (
    <footer className="statusbar" aria-label="Status">
      {stamped && <span className="sb-item sb-extra" data-testid="status-mode">{MODE[view]}</span>}
      {artBusy > 0 && <span className="sb-item" role="status" data-testid="art-busy">Outlining artwork…</span>}
      <button type="button" className="sb-item sb-extra sb-btn" data-testid="units" title={L.unit === 'in' ? 'Show and type sizes in millimeters' : 'Show and type sizes in inches'} onClick={() => setPrefs({ units: L.unit === 'in' ? 'mm' : 'in' })}>Units: {L.unit}</button>
      {stamped ? aids : (
        <span className="sb-item">
          <Unfold side="above" className="sb-btn" title="Building aids: the grid, and where new shapes land" testId="building-aids" label={<><Magnet aria-hidden /> Building aids</>}>
            {() => <div className="building-aids">{aids}</div>}
          </Unfold>
        </span>
      )}
      <span className="sb-item sb-give" data-testid="selection-size" title={size ? `Selected: ${L.size(size)}` : 'Nothing is selected'}>
        {size ? `Selected: ${L.size(size, 2)}` : selection.length ? 'Selected: measuring…' : 'Nothing selected'}
      </span>
      {pb && (
        <span className="sb-item sb-give" data-testid="piece-size">
          {pieces.length} piece{pieces.length > 1 ? 's' : ''}: {L.size([pb.max[0] - pb.min[0], pb.max[1] - pb.min[1]])}
        </span>
      )}
      {view !== '3d' && cursor && <span className="sb-item sb-cursor" data-testid="cursor-mm">X {L.num(cursor[0])} · Y {L.num(cursor[1])}</span>}
      {errors.length > 0 && <span className="sb-item sb-error" title={errors.map((e) => e.error).join('\n')}>{errors.length === 1 ? '1 shape could not be made' : `${errors.length} shapes could not be made`}</span>}
      <span className="sb-spacer" />
      <span className="sb-item" role="status" title="Kept on this computer by itself. Save makes a file of it.">
        {autosavedAt ? `Saved by itself, ${new Date(autosavedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Not saved yet'}
      </span>
      <span className={`sb-item kernel-${kernelStatus}`} role="status" data-testid="kernel-status" title={kernelError ?? undefined}>
        <span className="dot" />
        {kernelStatus === 'loading' && 'Getting ready…'}
        {kernelStatus === 'busy' && 'Working…'}
        {/* The browser tests wait for the technical words, which nobody else hears or sees. */}
        {kernelStatus === 'ready' && <><span hidden>Kernel ready </span>Ready</>}
        {kernelStatus === 'error' && `Something went wrong. ${kernelError ?? ''}`}
      </span>
    </footer>
  );
}

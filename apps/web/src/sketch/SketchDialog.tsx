/**
 * Create or edit sketch-based objects: an extruded or revolved sketch, a loft through several
 * sections, or a sweep of a profile along a path. Nothing is added until the sketch closes.
 */
import { useState } from 'react';
import { PencilRuler, X } from 'lucide-react';
import { featureDefaults } from '@charm-studio/defaults';
import { commands, workplaneTransform, type LoftSection, type SketchOperation } from '@charm-studio/document';
import { addRectangle, emptySketch, sketchProfile, solveSketch, type SketchData } from '@charm-studio/sketch';
import { docStore, toast, useApp } from '../state/app';
import { NumberField } from '../ui/NumberField';
import { SketchCanvas } from './SketchCanvas';
import { dialogFocus } from '../ui/dialogFocus';
import { useLengths } from '../state/units';

const square = (w: number) => addRectangle(emptySketch(), -w / 2, -w / 2, w / 2, w / 2);

/** Why a sketch cannot be made solid, or null. */
function closedProblem(s: SketchData, what: string, single = false): string | null {
  const r = solveSketch(s);
  if (r.status !== 'ok') return `${what}: ${r.message}`;
  const p = sketchProfile(r.sketch);
  if (!p.regions.length) return `${what} has no closed shape yet.${p.issues.length ? ' ' + p.issues[0] : ''}`;
  if (single && (p.regions.length !== 1 || p.regions[0]!.holes.length)) return `${what} must be one closed shape without holes.`;
  return null;
}

function pathProblem(s: SketchData): string | null {
  const r = solveSketch(s);
  if (r.status !== 'ok') return `Path: ${r.message}`;
  const p = sketchProfile(r.sketch);
  const ok = (p.chains.length === 1 && !p.regions.length) || (p.regions.length === 1 && !p.chains.length && !p.regions[0]!.holes.length);
  return ok ? null : 'The path must be one connected line (open or closed).';
}

export function SketchDialog() {
  const state = useApp((s) => s.sketchDialog);
  if (!state) return null;
  return <SketchDialogBody key={`${state.kind}:${state.id ?? 'new'}`} />;
}

function SketchDialogBody() {
  const L = useLengths();
  const state = useApp((s) => s.sketchDialog)!;
  const node = state.id ? docStore.project.nodes[state.id] : undefined;
  const close = () => useApp.setState({ sketchDialog: null });
  const [error, setError] = useState<string | null>(null);
  // A point drag still being solved: saving now would keep the position before it.
  const [moving, setMoving] = useState(false);

  // Sketch object
  const [sketch, setSketch] = useState<SketchData>(node?.kind === 'sketch' ? node.sketch : emptySketch());
  const [op, setOp] = useState<SketchOperation>(node?.kind === 'sketch' ? node.operation : { kind: 'extrude', depthMm: featureDefaults.extrudeDepthMm, draftDeg: 0, symmetric: false });
  // Loft
  const [sections, setSections] = useState<LoftSection[]>(
    node?.kind === 'loft' ? node.sections : [{ zMm: 0, sketch: square(30) }, { zMm: featureDefaults.loftHeightMm, sketch: square(15) }],
  );
  const [ruled, setRuled] = useState(node?.kind === 'loft' ? node.ruled : false);
  const [active, setActive] = useState(0);
  // Sweep
  const [profile, setProfile] = useState<SketchData>(node?.kind === 'sweep' ? node.profile : emptySketch());
  const [path, setPath] = useState<SketchData>(node?.kind === 'sweep' ? node.path : emptySketch());
  const [sweepTab, setSweepTab] = useState<'profile' | 'path'>('profile');

  const title = `${state.id ? 'Edit' : 'New'} ${state.kind === 'sketch' ? 'sketch' : state.kind}`;

  const save = () => {
    const transform = node?.transform ?? workplaneTransform(docStore.project.settings.workplane);
    try {
      if (state.kind === 'sketch') {
        const p = closedProblem(sketch, 'The sketch');
        if (p) return setError(p);
        if (op.kind === 'revolve') {
          const ext = sketchProfile(sketch).regions.flatMap((r) => r.outer.polygon.map((q) => q[0]));
          if (Math.min(...ext) < -1e-6) return setError('A revolved sketch must stay on the right of the axis (x ≥ 0).');
        }
        if (state.id) commands.updateSketchNode(docStore, state.id, { sketch, operation: op });
        else useApp.setState({ selection: [commands.addSketchNode(docStore, { sketch, operation: op, transform })] });
      } else if (state.kind === 'loft') {
        for (const [i, s] of sections.entries()) {
          const p = closedProblem(s.sketch, `Section ${i + 1}`, true);
          if (p) return setError(p);
        }
        if (state.id) commands.updateLoft(docStore, state.id, { sections, ruled });
        else useApp.setState({ selection: [commands.addLoft(docStore, { sections, ruled, transform })] });
      } else {
        const p = closedProblem(profile, 'The profile', false) ?? pathProblem(path);
        if (p) return setError(p);
        if (state.id) commands.updateSweep(docStore, state.id, { profile, path });
        else useApp.setState({ selection: [commands.addSweep(docStore, { profile, path, transform })] });
      }
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const tryOp = (patch: Partial<SketchOperation>) => setOp((o) => ({ ...o, ...patch }) as SketchOperation);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={dialogFocus} tabIndex={-1} aria-modal="true" className="modal modal-wide" role="dialog" aria-label={title} data-testid="sketch-dialog" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }}>
        <div className="modal-head">
          <h2><PencilRuler size={18} /> {title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </div>
        <div className="sketch-layout">
          <div>
            {state.kind === 'sketch' && <SketchCanvas value={sketch} onBusy={setMoving} onChange={(s) => { setSketch(s); setError(null); }} axis={op.kind === 'revolve' ? 'revolve' : null} />}
            {state.kind === 'loft' && (
              <>
                <div className="tab-row" role="tablist" aria-label="Sections">
                  {sections.map((s, i) => (
                    <button key={i} type="button" role="tab" aria-selected={i === active} className={`btn ${i === active ? 'on' : ''}`} onClick={() => setActive(i)} data-testid={`loft-tab-${i}`}>
                      Section {i + 1} · Z {L.len(s.zMm)}
                    </button>
                  ))}
                </div>
                <SketchCanvas key={active} onBusy={setMoving} value={sections[active]!.sketch} onChange={(sk) => { setSections((l) => l.map((s, i) => (i === active ? { ...s, sketch: sk } : s))); setError(null); }} />
              </>
            )}
            {state.kind === 'sweep' && (
              <>
                <div className="tab-row" role="tablist" aria-label="Sweep parts">
                  <button type="button" role="tab" aria-selected={sweepTab === 'profile'} className={`btn ${sweepTab === 'profile' ? 'on' : ''}`} onClick={() => setSweepTab('profile')} data-testid="sweep-tab-profile">Profile</button>
                  <button type="button" role="tab" aria-selected={sweepTab === 'path'} className={`btn ${sweepTab === 'path' ? 'on' : ''}`} onClick={() => setSweepTab('path')} data-testid="sweep-tab-path">Path</button>
                </div>
                {sweepTab === 'profile' ? (
                  <SketchCanvas key="profile" onBusy={setMoving} value={profile} onChange={(s) => { setProfile(s); setError(null); }} />
                ) : (
                  <SketchCanvas key="path" onBusy={setMoving} value={path} onChange={(s) => { setPath(s); setError(null); }} axis="path" />
                )}
              </>
            )}
          </div>
          <div className="sketch-side">
            {state.kind === 'sketch' && (
              <fieldset className="section">
                <legend>Make solid</legend>
                <div className="segmented" role="radiogroup" aria-label="Operation">
                  <button type="button" role="radio" aria-checked={op.kind === 'extrude'} className={op.kind === 'extrude' ? 'on' : ''} data-testid="op-extrude" onClick={() => setOp({ kind: 'extrude', depthMm: featureDefaults.extrudeDepthMm, draftDeg: 0, symmetric: false })}>Extrude</button>
                  <button type="button" role="radio" aria-checked={op.kind === 'revolve'} className={op.kind === 'revolve' ? 'on' : ''} data-testid="op-revolve" onClick={() => setOp({ kind: 'revolve', angleDeg: featureDefaults.revolveAngleDeg })}>Revolve</button>
                </div>
                {op.kind === 'extrude' ? (
                  <>
                    <NumberField label="Depth" value={op.depthMm} min={0.001} max={10000} testId="op-depth" onCommit={(v) => tryOp({ depthMm: v })} />
                    <NumberField label="Draft" value={op.draftDeg} unit="deg" min={-44.9} max={44.9} step={0.5} testId="op-draft" onCommit={(v) => tryOp({ draftDeg: v })} />
                    <label className="check">
                      <input type="checkbox" checked={op.symmetric} onChange={(e) => tryOp({ symmetric: e.target.checked })} data-testid="op-symmetric" />
                      Both directions (symmetric)
                    </label>
                    <p className="hint">Positive draft narrows the solid away from the sketch plane, like a mould draft.</p>
                  </>
                ) : (
                  <>
                    <NumberField label="Angle" value={op.angleDeg} unit="deg" min={0.1} max={360} testId="op-angle" onCommit={(v) => tryOp({ angleDeg: v })} />
                    <p className="hint">Draw the half profile to the right of the dashed axis: x is the radius, y is the height. It turns about the object’s vertical axis.</p>
                  </>
                )}
              </fieldset>
            )}
            {state.kind === 'loft' && (
              <fieldset className="section">
                <legend>Section {active + 1}</legend>
                <NumberField
                  label="Height (Z)"
                  value={sections[active]!.zMm}
                  testId="loft-z"
                  onCommit={(v) => {
                    const prev = sections[active - 1]?.zMm ?? -Infinity, next = sections[active + 1]?.zMm ?? Infinity;
                    if (!(v > prev && v < next)) return 'Each section must be higher than the one before and lower than the next';
                    setSections((l) => l.map((s, i) => (i === active ? { ...s, zMm: v } : s)));
                  }}
                />
                <div className="button-row">
                  <button
                    type="button"
                    className="btn"
                    disabled={sections.length >= 20}
                    data-testid="loft-add"
                    onClick={() => {
                      const last = sections[sections.length - 1]!;
                      setSections([...sections, { zMm: last.zMm + featureDefaults.loftHeightMm, sketch: structuredClone(last.sketch) }]);
                      setActive(sections.length);
                    }}
                  >
                    Add section above
                  </button>
                  <button type="button" className="btn" disabled={sections.length <= 2} onClick={() => { setSections(sections.filter((_, i) => i !== active)); setActive(Math.max(0, active - 1)); }}>Remove</button>
                </div>
                <label className="check">
                  <input type="checkbox" checked={ruled} onChange={(e) => setRuled(e.target.checked)} data-testid="loft-ruled" />
                  Straight sides between sections (ruled)
                </label>
                <p className="hint">Each section is one closed shape. Sections are joined in order from the bottom up.</p>
              </fieldset>
            )}
            {state.kind === 'sweep' && (
              <fieldset className="section">
                <legend>Sweep</legend>
                <p className="hint">
                  {sweepTab === 'profile'
                    ? 'Draw the closed cross-section. Its origin (0, 0) is placed on the start of the path, square to it.'
                    : 'Draw the path as connected lines and arcs, seen from the front: x across, y up. The sweep starts at the first point drawn.'}
                </p>
              </fieldset>
            )}
            {error && <div className="alert alert-error" data-testid="sketch-error">{error}</div>}
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="button" className="btn btn-primary" data-testid="sketch-save" disabled={moving} onClick={save}>{state.id ? 'Apply' : 'Add to plate'}</button>
        </div>
      </div>
    </div>
  );
}

/** Open the dialog for a new object or an existing one. */
export function openSketchDialog(kind: 'sketch' | 'loft' | 'sweep', id: string | null = null): void {
  if (id && !docStore.project.nodes[id]) return toast('That object no longer exists', 'warning');
  useApp.setState({ sketchDialog: { kind, id } });
}

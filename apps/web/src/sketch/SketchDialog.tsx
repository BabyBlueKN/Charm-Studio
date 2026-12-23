/**
 * Create or edit sketch-based objects: an extruded or revolved sketch, a loft through several
 * sections, or a sweep of a profile along a path. Nothing is added until the sketch closes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { PencilRuler, Redo2, Undo2, X } from 'lucide-react';
import { featureDefaults } from '@charm-studio/defaults';
import { commands, workplaneTransform, type LoftSection, type SketchOperation } from '@charm-studio/document';
import { addRectangle, emptySketch, sketchProfile, solveSketch, type SketchData } from '@charm-studio/sketch';
import { docStore, toast, useApp } from '../state/app';
import { NumberField } from '../ui/NumberField';
import { SketchCanvas } from './SketchCanvas';
import { dialogFocus } from '../ui/dialogFocus';
import { useLengths } from '../state/units';
import { keyOverrides, useKeyLabels } from '../state/keyBindings';
import { resolveKey } from '../state/shortcutRegistry';
import { canUndo, hold, record, redo, sameData, startHistory, undo, type Pending } from './drawingHistory';
import { CLASH, plainProblem } from './words';
import { cookieOutline } from './cookieOutline';
import { showDrawnCookie, useDrawnCookie } from './drawnCookie';

const square = (w: number) => addRectangle(emptySketch(), -w / 2, -w / 2, w / 2, w / 2);

/** Why a sketch cannot be made solid, or null. */
function closedProblem(s: SketchData, what: string, single = false): string | null {
  const r = solveSketch(s);
  if (r.status !== 'ok') return `${what}: ${r.status === 'conflict' ? CLASH : r.message}`;
  const p = sketchProfile(r.sketch);
  if (!p.regions.length) return !s.entities.length ? `${what} is empty. Draw a closed shape first.` : p.chains.length || !p.issues.length ? `${what} is not closed yet.` : `${what} cannot be used yet. ${plainProblem(p.issues[0]!)}`;
  if (single && (p.regions.length !== 1 || p.regions[0]!.holes.length)) return `${what} must be one closed shape without holes.`;
  return null;
}

function pathProblem(s: SketchData): string | null {
  const r = solveSketch(s);
  if (r.status !== 'ok') return `The path: ${r.status === 'conflict' ? CLASH : r.message}`;
  const p = sketchProfile(r.sketch);
  const ok = (p.chains.length === 1 && !p.regions.length) || (p.regions.length === 1 && !p.chains.length && !p.regions[0]!.holes.length);
  return ok ? null : 'The path must be one connected line (open or closed).';
}

/** All that is drawn and set in the window, whatever it makes: one undo for everything. */
interface Work {
  sketch: SketchData;
  op: SketchOperation;
  sections: LoftSection[];
  ruled: boolean;
  profile: SketchData;
  path: SketchData;
}

const TITLES = { sketch: 'Draw a shape', loft: 'Blend shapes', sweep: 'Follow a path' } as const;
/** A field with its own undo. The size on a line has none until something is typed in it. */
const textField = (t: EventTarget | null) => t instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button'].includes(t.type) && !t.dataset.drawingUndo;

export function SketchDialog() {
  const state = useApp((s) => s.sketchDialog);
  if (!state) return null;
  return <SketchDialogBody key={`${state.kind}:${state.id ?? 'new'}:${state.cookie ? 'cookie' : ''}`} />;
}

function SketchDialogBody() {
  const L = useLengths();
  const state = useApp((s) => s.sketchDialog)!;
  const node = state.id ? docStore.project.nodes[state.id] : undefined;
  const { tip } = useKeyLabels();
  const close = () => useApp.setState({ sketchDialog: null });
  const cookie = !!state.cookie;
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  /** The place of Wide and High. A cookie has none: its size is chosen on the next page. */
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A point drag still being solved: saving now would keep the position before it.
  const [moving, setMoving] = useState(false);

  const [first] = useState<Work>(() => ({
    sketch: node?.kind === 'sketch' ? node.sketch : (cookie && useDrawnCookie.getState().drawn?.sketch) || emptySketch(),
    op: node?.kind === 'sketch' ? node.operation : { kind: 'extrude', depthMm: featureDefaults.extrudeDepthMm, draftDeg: 0, symmetric: false },
    sections: node?.kind === 'loft' ? node.sections : [{ zMm: 0, sketch: square(30) }, { zMm: featureDefaults.loftHeightMm, sketch: square(15) }],
    ruled: node?.kind === 'loft' ? node.ruled : false,
    profile: node?.kind === 'sweep' ? node.profile : emptySketch(),
    path: node?.kind === 'sweep' ? node.path : emptySketch(),
  }));
  const [history, setHistory] = useState(() => startHistory(first));
  const work = history.now.data;
  const { sketch, op, sections, ruled, profile, path } = work;
  /** Which outline is shown: the section of Blend shapes; 0 the profile and 1 the path of Follow a path. */
  const [place, setPlace] = useState(0);
  const active = Math.min(place, sections.length - 1);
  const sweepTab = place === 1 ? 'path' : 'profile';

  const edit = (patch: Partial<Work>, pending?: Pending) => {
    setHistory((h) => record(h, { ...h.now.data, ...patch }, pending ?? h.now.pending, place));
    setError(null);
  };
  const show = (to: number) => {
    setHistory((h) => hold(h, { tool: '', at: [] }));
    setPlace(to);
  };
  const step = (go: typeof undo) => {
    if (moving) return;
    const r = go(history);
    setHistory(r.history);
    if (r.place !== null) setPlace(r.place);
    setError(null);
  };
  /** On to the page that makes the set. The drawing is kept until the cookie is made, to come back to. */
  const toCookie = () => {
    const o = cookieOutline(sketch);
    if ('problem' in o) return setError(o.problem);
    close();
    showDrawnCookie(sketch, o);
  };
  /** Something would be lost by closing: a line at least, and not what was there when it opened. */
  const drawn = state.id || state.kind === 'loft' || sketch.entities.length + profile.entities.length + path.entities.length > 0;
  const unsaved = !!drawn && !sameData(work, first);
  const leave = () => (unsaved ? setAsking(true) : close());
  const keep = () => {
    setAsking(false);
    box.current?.focus({ preventScroll: true });
  };

  const windowRef = useCallback((el: HTMLDivElement | null) => {
    box.current = el;
    dialogFocus(el);
  }, []);

  // Undo and redo act on the drawing, also when nothing in the window has the focus (a button that was
  // pressed can be gone or off). No other key then reaches the design behind the window.
  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    const outside = !(e.target instanceof Node && box.current?.contains(e.target));
    if (outside && e.target !== document.body) return;
    const id = resolveKey(keyOverrides(), e, ['app'])?.id;
    if ((id === 'undo' || id === 'redo') && !textField(e.target)) {
      e.preventDefault();
      e.stopPropagation();
      if (!asking) step(id === 'undo' ? undo : redo);
    } else if (outside && e.key !== 'Tab') {
      e.stopPropagation();
      if (e.key === 'Escape') escape();
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, []);
  /** Escape lets go of one thing at a time and never closes a window with something to lose. */
  const escape = () => (asking ? keep() : history.now.pending.at.length ? setHistory((h) => hold(h, { tool: '', at: [] })) : !unsaved && close());

  const title = cookie ? 'Draw your cookie' : state.id ? 'Change the drawing' : TITLES[state.kind];
  const canvas = { pending: history.now.pending, onPending: (p: Pending) => setHistory((h) => hold(h, p)), onBusy: setMoving, panel };

  const save = () => {
    const transform = node?.transform ?? workplaneTransform(docStore.project.settings.workplane);
    try {
      if (state.kind === 'sketch') {
        const p = closedProblem(sketch, 'The shape');
        if (p) return setError(p);
        if (op.kind === 'revolve') {
          const ext = sketchProfile(sketch).regions.flatMap((r) => r.outer.polygon.map((q) => q[0]));
          if (Math.min(...ext) < -1e-6) return setError('To spin it round, keep the whole drawing on the right of the dashed line.');
        }
        if (state.id) commands.updateSketchNode(docStore, state.id, { sketch, operation: op });
        else useApp.setState({ selection: [commands.addSketchNode(docStore, { sketch, operation: op, transform })] });
      } else if (state.kind === 'loft') {
        for (const [i, s] of sections.entries()) {
          const p = closedProblem(s.sketch, `Outline ${i + 1}`, true);
          if (p) return setError(p);
        }
        if (state.id) commands.updateLoft(docStore, state.id, { sections, ruled });
        else useApp.setState({ selection: [commands.addLoft(docStore, { sections, ruled, transform })] });
      } else {
        const p = closedProblem(profile, 'The outline', false) ?? pathProblem(path);
        if (p) return setError(p);
        if (state.id) commands.updateSweep(docStore, state.id, { profile, path });
        else useApp.setState({ selection: [commands.addSweep(docStore, { profile, path, transform })] });
      }
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const tryOp = (patch: Partial<SketchOperation>) => edit({ op: { ...op, ...patch } as SketchOperation });

  return (
    <div className="modal-backdrop">
      <div ref={windowRef} tabIndex={-1} aria-modal="true" className="modal modal-wide" role="dialog" aria-label={title} data-testid="sketch-dialog" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') escape(); }}>
        <div className="modal-head">
          <h2><PencilRuler size={18} /> {title}</h2>
          <span className="sketch-steps">
            <button type="button" className="btn" title={tip('Undo the last step of the drawing', 'undo')} disabled={moving || !canUndo(history)} data-testid="sketch-undo" onClick={() => step(undo)}><Undo2 size={16} /> Undo</button>
            <button type="button" className="btn" title={tip('Do it again', 'redo')} disabled={moving || !history.future.length} data-testid="sketch-redo" onClick={() => step(redo)}><Redo2 size={16} /> Redo</button>
          </span>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" data-testid="sketch-close" onClick={leave}><X size={18} /></button>
        </div>
        <div className="sketch-layout">
          <div>
            {state.kind === 'sketch' && <SketchCanvas {...canvas} value={sketch} onChange={(s, p) => edit({ sketch: s }, p)} axis={op.kind === 'revolve' ? 'revolve' : null} />}
            {state.kind === 'loft' && (
              <>
                <div className="tab-row" role="tablist" aria-label="Outlines">
                  {sections.map((s, i) => (
                    <button key={i} type="button" role="tab" aria-selected={i === active} className={`btn ${i === active ? 'on' : ''}`} onClick={() => show(i)} data-testid={`loft-tab-${i}`}>
                      Outline {i + 1} · {L.len(s.zMm)} up
                    </button>
                  ))}
                </div>
                <SketchCanvas key={active} {...canvas} value={sections[active]!.sketch} onChange={(sk, p) => edit({ sections: sections.map((s, i) => (i === active ? { ...s, sketch: sk } : s)) }, p)} />
              </>
            )}
            {state.kind === 'sweep' && (
              <>
                <div className="tab-row" role="tablist" aria-label="What to draw">
                  <button type="button" role="tab" aria-selected={sweepTab === 'profile'} className={`btn ${sweepTab === 'profile' ? 'on' : ''}`} onClick={() => show(0)} data-testid="sweep-tab-profile">Outline</button>
                  <button type="button" role="tab" aria-selected={sweepTab === 'path'} className={`btn ${sweepTab === 'path' ? 'on' : ''}`} onClick={() => show(1)} data-testid="sweep-tab-path">Path</button>
                </div>
                {sweepTab === 'profile' ? (
                  <SketchCanvas key="profile" {...canvas} value={profile} onChange={(s, p) => edit({ profile: s }, p)} />
                ) : (
                  <SketchCanvas key="path" {...canvas} value={path} onChange={(s, p) => edit({ path: s }, p)} axis="path" />
                )}
              </>
            )}
          </div>
          <div className="sketch-side">
            {cookie && (
              <fieldset className="section">
                <legend>The edge of your cookie</legend>
                <p className="hint">Draw one closed shape. Its line is where the cutter cuts. The size does not have to be right yet: you choose it on the next page.</p>
                {sketch.entities.length > 0 && <button type="button" className="btn" disabled={moving} data-testid="sketch-clear" onClick={() => edit({ sketch: emptySketch() }, { tool: '', at: [] })}>Start again</button>}
              </fieldset>
            )}
            {state.kind === 'sketch' && !cookie && (
              <fieldset className="section">
                <legend>Make it a solid</legend>
                <div className="segmented" role="radiogroup" aria-label="How it becomes a solid">
                  <button type="button" role="radio" aria-checked={op.kind === 'extrude'} className={op.kind === 'extrude' ? 'on' : ''} data-testid="op-extrude" onClick={() => op.kind !== 'extrude' && edit({ op: { kind: 'extrude', depthMm: featureDefaults.extrudeDepthMm, draftDeg: 0, symmetric: false } })}>Pull it up</button>
                  <button type="button" role="radio" aria-checked={op.kind === 'revolve'} className={op.kind === 'revolve' ? 'on' : ''} data-testid="op-revolve" onClick={() => op.kind !== 'revolve' && edit({ op: { kind: 'revolve', angleDeg: featureDefaults.revolveAngleDeg } })}>Spin it round</button>
                </div>
                {op.kind === 'extrude' ? (
                  <>
                    <NumberField label="How high" value={op.depthMm} min={0.001} max={10000} testId="op-depth" onCommit={(v) => tryOp({ depthMm: v })} />
                    <NumberField label="Slanted sides" value={op.draftDeg} unit="deg" min={-44.9} max={44.9} step={0.5} testId="op-draft" onCommit={(v) => tryOp({ draftDeg: v })} />
                    <label className="check">
                      <input type="checkbox" checked={op.symmetric} onChange={(e) => tryOp({ symmetric: e.target.checked })} data-testid="op-symmetric" />
                      Half up, half down
                    </label>
                    <p className="hint">With slanted sides the solid gets narrower towards the top. A number below 0 makes it wider.</p>
                  </>
                ) : (
                  <>
                    <NumberField label="How far round" value={op.angleDeg} unit="deg" min={0.1} max={360} testId="op-angle" onCommit={(v) => tryOp({ angleDeg: v })} />
                    <p className="hint">Draw one half, on the right of the dashed line. It spins round that line, like a vase on a wheel.</p>
                  </>
                )}
              </fieldset>
            )}
            {state.kind === 'loft' && (
              <fieldset className="section">
                <legend>Outline {active + 1}</legend>
                <NumberField
                  label="How high up"
                  value={sections[active]!.zMm}
                  testId="loft-z"
                  onCommit={(v) => {
                    const prev = sections[active - 1]?.zMm ?? -Infinity, next = sections[active + 1]?.zMm ?? Infinity;
                    if (!(v > prev && v < next)) return 'Each outline must be higher than the one before and lower than the next';
                    edit({ sections: sections.map((s, i) => (i === active ? { ...s, zMm: v } : s)) });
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
                      edit({ sections: [...sections, { zMm: last.zMm + featureDefaults.loftHeightMm, sketch: structuredClone(last.sketch) }] });
                      show(sections.length);
                    }}
                  >
                    Add an outline above
                  </button>
                  <button type="button" className="btn" disabled={sections.length <= 2} onClick={() => { edit({ sections: sections.filter((_, i) => i !== active) }); show(Math.max(0, active - 1)); }}>Remove</button>
                </div>
                <label className="check">
                  <input type="checkbox" checked={ruled} onChange={(e) => edit({ ruled: e.target.checked })} data-testid="loft-ruled" />
                  Straight sides between the outlines
                </label>
                <p className="hint">Each outline is one closed shape. They are joined from the bottom up.</p>
              </fieldset>
            )}
            {state.kind === 'sweep' && (
              <fieldset className="section">
                <legend>Follow a path</legend>
                <p className="hint">
                  {sweepTab === 'profile'
                    ? 'Draw the closed outline that follows the path. The point where the two darker lines cross sits on the path.'
                    : 'Draw the path as one line of straight and curved pieces, seen from the front. It starts at the first point drawn.'}
                </p>
              </fieldset>
            )}
            {!cookie && <div ref={setPanel} />}
            {error && <div className="alert alert-error" role="alert" data-testid="sketch-error">{error}</div>}
          </div>
        </div>
        <div className="modal-actions">
          {asking ? (
            <>
              <p className="sketch-ask" role="alert" data-testid="sketch-ask">{state.id ? 'Leave without your changes?' : 'Leave without your drawing?'}</p>
              <button type="button" className="btn" data-testid="sketch-throw" onClick={close}>{state.id ? 'Leave them out' : 'Throw it away'}</button>
              <button type="button" className="btn btn-primary" autoFocus data-testid="sketch-keep" onClick={keep}>Go on drawing</button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={leave}>Cancel</button>
              {state.kind === 'sketch' && !cookie && !state.id && <button type="button" className="btn" data-testid="sketch-to-cookie" disabled={moving} onClick={toCookie}>Make a cookie cutter</button>}
              <button type="button" className="btn btn-primary" data-testid="sketch-save" disabled={moving} onClick={cookie ? toCookie : save}>{cookie ? 'Next: choose the size' : state.id ? 'Save the changes' : 'Make it a solid'}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Draw the edge of a cookie, or go on with the one that is not made yet. */
export function openCookieDrawing(): void {
  useApp.setState({ sketchDialog: { kind: 'sketch', id: null, cookie: true } });
}

/** Open the dialog for a new object or an existing one. */
export function openSketchDialog(kind: 'sketch' | 'loft' | 'sweep', id: string | null = null): void {
  if (id && !docStore.project.nodes[id]) return toast('That object no longer exists', 'warning');
  useApp.setState({ sketchDialog: { kind, id } });
}

/**
 * The way in to every drawing. A shape is drawn in the whole window (`DrawPage`); a loft through several
 * sections and a sweep of a profile along a path have a window of their own, here.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { PencilRuler, Redo2, Undo2, X } from 'lucide-react';
import { featureDefaults } from '@charm-studio/defaults';
import { commands, workplaneTransform, type LoftSection } from '@charm-studio/document';
import { addRectangle, dropUnused, emptySketch, sketchProfile, solveSketch, type SketchData } from '@charm-studio/sketch';
import { docStore, toast, useApp } from '../state/app';
import { NumberField } from '../ui/NumberField';
import { SketchCanvas } from './SketchCanvas';
import { dialogFocus } from '../ui/dialogFocus';
import { useLengths } from '../state/units';
import { slotFor } from '../state/drawings';
import { usePage } from '../state/pages';
import { keyOverrides, useKeyLabels } from '../state/keyBindings';
import { resolveKey } from '../state/shortcutRegistry';
import { canUndo, hold, leavePending, record, redo, sameData, startHistory, undo, type DrawingHistory, type Pending } from './drawingHistory';
import { closedProblem, ownUndo } from './ready';
import { CLASH } from './words';
import { DrawPage } from './DrawPage';

const square = (w: number) => addRectangle(emptySketch(), -w / 2, -w / 2, w / 2, w / 2);

function pathProblem(s: SketchData): string | null {
  const r = solveSketch(s);
  if (r.status !== 'ok') return `The path: ${r.status === 'conflict' ? CLASH : r.message}`;
  const p = sketchProfile(r.sketch);
  const ok = (p.chains.length === 1 && !p.regions.length) || (p.regions.length === 1 && !p.chains.length && !p.regions[0]!.holes.length);
  return ok ? null : 'The path must be one connected line (open or closed).';
}

/** All that is drawn and set in the window, whatever it makes: one undo for everything. */
interface Work {
  sections: LoftSection[];
  ruled: boolean;
  profile: SketchData;
  path: SketchData;
}

const TITLES = { loft: 'Blend shapes', sweep: 'Follow a path' } as const;
export function SketchDialog() {
  const state = useApp((s) => s.sketchDialog), page = usePage();
  if (!state) return null;
  if (state.kind === 'sketch') return page === 'draw' ? <DrawPage /> : null;
  return <SketchDialogBody key={`${state.kind}:${state.id ?? 'new'}`} state={{ ...state, kind: state.kind }} />;
}

function SketchDialogBody({ state }: { state: { kind: 'loft' | 'sweep'; id: string | null } }) {
  const L = useLengths();
  const node = state.id ? docStore.project.nodes[state.id] : undefined;
  const { tip } = useKeyLabels();
  const close = () => useApp.setState({ sketchDialog: null });
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  /** The place of Wide and High. */
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A point drag still being solved: saving now would keep the position before it.
  const [moving, setMoving] = useState(false);

  const [first] = useState<Work>(() => ({
    sections: node?.kind === 'loft' ? node.sections : [{ zMm: 0, sketch: square(30) }, { zMm: featureDefaults.loftHeightMm, sketch: square(15) }],
    ruled: node?.kind === 'loft' ? node.ruled : false,
    profile: node?.kind === 'sweep' ? node.profile : emptySketch(),
    path: node?.kind === 'sweep' ? node.path : emptySketch(),
  }));
  const [history, setHistory] = useState(() => startHistory(first));
  const work = history.now.data;
  const { sections, ruled, profile, path } = work;
  /** Which outline is shown: the section of Blend shapes; 0 the profile and 1 the path of Follow a path. */
  const [place, setPlace] = useState(0);
  const active = Math.min(place, sections.length - 1);
  const sweepTab = place === 1 ? 'path' : 'profile';

  const edit = (patch: Partial<Work>, pending?: Pending, goesOn?: boolean) => {
    setHistory((h) => record(h, { ...h.now.data, ...patch }, pending ?? h.now.pending, place, goesOn));
    setError(null);
  };
  /** What was begun and not drawn goes with it. */
  const letGo = (h: DrawingHistory<Work>) => leavePending(h, (w, at): Work => {
    const now = state.kind === 'loft' ? w.sections[active]!.sketch : w[sweepTab], sketch = dropUnused(now, at);
    if (sketch === now) return w;
    return state.kind === 'loft' ? { ...w, sections: w.sections.map((q, i) => (i === active ? { ...q, sketch } : q)) } : { ...w, [sweepTab]: sketch };
  });
  const show = (to: number) => {
    setHistory(letGo);
    setPlace(to);
  };
  const step = (go: typeof undo) => {
    if (moving) return;
    const r = go(history);
    setHistory(r.history);
    if (r.place !== null) setPlace(r.place);
    setError(null);
  };
  /** Something would be lost by closing: a line at least, and not what was there when it opened. */
  const drawn = state.id || state.kind === 'loft' || profile.entities.length + path.entities.length > 0;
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
    if ((id === 'undo' || id === 'redo') && !ownUndo(e.target)) {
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
  const escape = () => (asking ? keep() : history.now.pending.at.length ? setHistory(letGo) : !unsaved && close());

  const title = state.id ? 'Change the drawing' : TITLES[state.kind];
  const canvas = { pending: history.now.pending, onPending: (p: Pending) => setHistory((h) => (p.at.length ? hold(h, p) : letGo(h))), onBusy: setMoving, panel };

  const save = () => {
    const { sections, profile, path } = letGo(history).now.data;
    const transform = node?.transform ?? workplaneTransform(docStore.project.settings.workplane);
    try {
      if (state.kind === 'loft') {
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
            {state.kind === 'loft' && (
              <>
                <div className="tab-row" role="tablist" aria-label="Outlines">
                  {sections.map((s, i) => (
                    <button key={i} type="button" role="tab" aria-selected={i === active} className={`btn ${i === active ? 'on' : ''}`} onClick={() => show(i)} data-testid={`loft-tab-${i}`}>
                      Outline {i + 1} · {L.len(s.zMm)} up
                    </button>
                  ))}
                </div>
                <SketchCanvas key={active} {...canvas} value={sections[active]!.sketch} onChange={(sk, p, goesOn) => edit({ sections: sections.map((s, i) => (i === active ? { ...s, sketch: sk } : s)) }, p, goesOn)} />
              </>
            )}
            {state.kind === 'sweep' && (
              <>
                <div className="tab-row" role="tablist" aria-label="What to draw">
                  <button type="button" role="tab" aria-selected={sweepTab === 'profile'} className={`btn ${sweepTab === 'profile' ? 'on' : ''}`} onClick={() => show(0)} data-testid="sweep-tab-profile">Outline</button>
                  <button type="button" role="tab" aria-selected={sweepTab === 'path'} className={`btn ${sweepTab === 'path' ? 'on' : ''}`} onClick={() => show(1)} data-testid="sweep-tab-path">Path</button>
                </div>
                {sweepTab === 'profile' ? (
                  <SketchCanvas key="profile" {...canvas} value={profile} onChange={(s, p, goesOn) => edit({ profile: s }, p, goesOn)} />
                ) : (
                  <SketchCanvas key="path" {...canvas} value={path} onChange={(s, p, goesOn) => edit({ path: s }, p, goesOn)} axis="path" />
                )}
              </>
            )}
          </div>
          <div className="sketch-side">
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
            <div ref={setPanel} />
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
              <button type="button" className="btn btn-primary" data-testid="sketch-save" disabled={moving} onClick={save}>{state.id ? 'Save the changes' : 'Make it a solid'}</button>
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

/** Draw a new object or change an existing one. `onSide`: on the side that was just chosen to build on. */
export function openSketchDialog(kind: 'sketch' | 'loft' | 'sweep', id: string | null = null, onSide = false): void {
  if (id && !docStore.project.nodes[id]) return toast('That object no longer exists', 'warning');
  useApp.setState({ sketchDialog: { kind, id, ...(kind === 'sketch' ? { slot: slotFor({ id }, onSide) } : {}) } });
}

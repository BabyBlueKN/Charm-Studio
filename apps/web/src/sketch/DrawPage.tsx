/**
 * Drawing a shape in the whole window (W-63, slice 4): from the Cookie Cutter it becomes the edge of a
 * cookie, from the 3D Editor a solid; from a cookie that is made, its new shape. The drawing itself lives in `state/drawings.ts`, with the tab of
 * its design, so leaving this page in any way loses nothing.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, PencilRuler } from 'lucide-react';
import { featureDefaults } from '@charm-studio/defaults';
import { commands, type SketchOperation } from '@charm-studio/document';
import { emptySketch, sketchProfile, type SketchData } from '@charm-studio/sketch';
import { docStore, toast, useApp } from '../state/app';
import { beginDrawing, changeDrawing, drawnStamp, dropDrawing, finished, isUnfinished, leaveDrawing, letGoOfLine, redoDrawing, slotFor, undoDrawing, useDrawings, type Drawing, type DrawWork } from '../state/drawings';
import { keyOverrides } from '../state/keyBindings';
import { resolveKey } from '../state/shortcutRegistry';
import { useMakesCookies } from '../state/shownView';
import { useUiMode } from '../state/uiMode';
import { goToTab } from '../ui/AppTabs';
import { dialogFocus } from '../ui/dialogFocus';
import { NumberField } from '../ui/NumberField';
import { AskFirst } from './ChangeDrawing';
import { changedSinceDrawn, redrawCookie } from './cookieDrawing';
import { cookieOutline } from './cookieOutline';
import { hold, NOTHING_PENDING, record, sameData, type Pending } from './drawingHistory';
import { showDrawnCookie } from './drawnCookie';
import { closedProblem, ownUndo } from './ready';
import { SketchCanvas } from './SketchCanvas';

const KEPT = 'Your drawing is kept with this design. “Go on drawing” opens it again.';
const KEPT_PART = 'Your changes are kept, but they are not in the part yet. “Change the drawing” opens them again.';
const KEPT_COOKIE = 'Your changes are kept, but they are not in the cookie yet. “Change the drawing” opens them again.';

export function DrawPage() {
  const state = useApp((s) => s.sketchDialog)!;
  const tab = useDrawings((s) => s.tab);
  const slot = useMemo(() => state.slot ?? slotFor(state), [state]);
  const drawing = useDrawings((s) => s.of[tab]?.[slot]);
  const ready = useDrawings((s) => s.open[tab]?.slot === slot) && !!drawing;
  // Asked once, before the drawing is opened; not again for changes that were begun and kept.
  const [ask, setAsk] = useState(() => { const n = drawnStamp(slot); return !!n && changedSinceDrawn(n) && !(drawing && isUnfinished(slot, drawing)); });
  useLayoutEffect(() => {
    if (!ask && !beginDrawing(slot)) useApp.setState({ sketchDialog: null });
  }, [slot, tab, ask]);
  if (ask) return <AskFirst onOpen={() => setAsk(false)} onLeave={() => useApp.setState({ sketchDialog: null })} />;
  return ready ? <Page key={`${tab} ${slot}`} slot={slot} drawing={drawing} /> : null;
}

function Page({ slot, drawing }: { slot: string; drawing: Drawing }) {
  const { base, history } = drawing;
  const { sketch, op, trace = null } = history.now.data;
  const made = drawnStamp(slot), cookie = slot === 'cookie' || !!made, part = slot.startsWith('part:') ? slot.slice(5) : null;
  /** Something is there already: the drawing changes it. */
  const change = !!part || !!made;
  const [making, setMaking] = useState(false);
  const moving = useDrawings((s) => s.busy), cookies = useMakesCookies();
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const windowRef = useCallback((el: HTMLDivElement | null) => {
    box.current = el;
    dialogFocus(el);
  }, []);
  useEffect(() => setError(null), [history.now.data]);
  // Opened again, what Back said is done with; it would lie over the buttons.
  useEffect(() => useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.text !== KEPT && t.text !== KEPT_PART && t.text !== KEPT_COOKIE) })), []);

  const edit = (patch: Partial<DrawWork>, pending?: Pending, goesOn?: boolean) => changeDrawing(slot, (h) => record(h, { ...h.now.data, ...patch }, pending ?? h.now.pending, 0, goesOn));
  const onBusy = useCallback((busy: boolean) => useDrawings.setState({ busy }), []);
  // The picture to trace is no part of what is drawn.
  const changed = !sameData([sketch, op], [base.sketch, base.op]);

  const back = () => {
    const kept = isUnfinished(slot, drawing);
    leaveDrawing();
    if (!kept) return;
    toast(part ? KEPT_PART : made ? KEPT_COOKIE : KEPT, 'info', 6000);
  };
  /** On to the page that makes the set. The drawing is kept until the cookie is made, to come back to. */
  const toCookie = () => {
    const { sketch } = finished(drawing);
    letGoOfLine(slot);
    const o = cookieOutline(sketch);
    if ('problem' in o) return setError(o.problem);
    showDrawnCookie(sketch, o, slot);
  };
  /** Into the cookie it came from. */
  const redraw = async () => {
    const { sketch } = finished(drawing);
    letGoOfLine(slot);
    setMaking(true);
    // Gone back, or drawn on meanwhile: then the cookie stays as it is.
    const now = () => useDrawings.getState().of[useDrawings.getState().tab]?.[slot];
    const r = await redrawCookie(made!.id, sketch, () => shown.current && !!now() && sameData(finished(now()!).sketch, sketch));
    if (!shown.current) return;
    setMaking(false);
    if (!r.ok) return setError(r.problem);
    leaveDrawing();
    dropDrawing(slot);
    if (r.notes.length) toast(r.notes.join(' '), 'warning', 9000);
  };
  const save = () => {
    const { sketch } = finished(drawing);
    const p = closedProblem(sketch, 'The shape');
    if (p) return setError(p);
    if (op.kind === 'revolve') {
      const xs = sketchProfile(sketch).regions.flatMap((r) => r.outer.polygon.map((q) => q[0]));
      if (Math.min(...xs) < -1e-6) return setError('To spin it round, keep the whole drawing on the right of the dashed line.');
    }
    try {
      if (part) commands.updateSketchNode(docStore, part, { sketch, operation: op });
      else useApp.setState({ selection: [commands.addSketchNode(docStore, { sketch, operation: op, transform: drawing.transform })] });
    } catch (e) {
      return setError(e instanceof Error ? e.message : String(e));
    }
    leaveDrawing();
    dropDrawing(slot);
    // What was made is a solid: show it where solids are worked on.
    if (useUiMode.getState().tab === 'sketch') goToTab('editor');
  };
  /** Escape lets go of one thing at a time, and closes the page only when nothing is drawn. */
  const escape = () => {
    if (history.now.pending.at.length) letGoOfLine(slot);
    else if (!isUnfinished(slot, drawing)) leaveDrawing();
  };

  // Undo and redo act on the drawing from everywhere in the window, except in a field with something typed in it.
  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    const t = e.target instanceof Element ? e.target : null, inside = !!t && !!box.current?.contains(t);
    if (useApp.getState().helpOpen || (!inside && t?.closest('[role="dialog"], [role="menu"], .ctx-menu, input, textarea'))) return;
    const id = resolveKey(keyOverrides(), e, ['app'])?.id;
    if ((id === 'undo' || id === 'redo') && !ownUndo(e.target)) {
      e.preventDefault();
      e.stopPropagation();
      (id === 'undo' ? undoDrawing : redoDrawing)();
    } else if (!inside && e.key === 'Escape') {
      e.stopPropagation();
      escape();
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, []);

  const shown = useRef(true);
  useEffect(() => { shown.current = true; return () => { shown.current = false; }; }, []);

  const tryOp = (patch: Partial<SketchOperation>) => edit({ op: { ...op, ...patch } as SketchOperation });
  const title = change ? 'Change the drawing' : cookie ? 'Draw your cookie' : 'Draw a shape';
  const again = (change ? changed : sketch.entities.length > 0) && (
    <button type="button" className="btn" disabled={moving} data-testid="sketch-clear" title="Undo brings it back" onClick={() => edit(change ? base : { sketch: emptySketch() }, NOTHING_PENDING)}>{change ? 'Leave my changes out' : 'Start again'}</button>
  );

  return (
    <div className="modal-backdrop page">
      <div ref={windowRef} tabIndex={-1} aria-modal="false" className="modal modal-wide simple draw" role="dialog" aria-label={title} data-testid="sketch-dialog" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') escape(); }}>
        <SketchCanvas
          value={sketch}
          onChange={(s: SketchData, p, goesOn) => edit({ sketch: s }, p, goesOn)}
          pending={history.now.pending}
          onPending={(p) => (p.at.length ? changeDrawing(slot, (h) => hold(h, p)) : letGoOfLine(slot))}
          onBusy={onBusy}
          axis={!cookie && op.kind === 'revolve' ? 'revolve' : null}
          page={{
            sizes: !cookie,
            cookie,
            error,
            trace,
            onTrace: (t, goesOn) => edit({ trace: t ?? undefined }, undefined, goesOn),
            head: (
              <>
                <button type="button" className="btn draw-back" title="Your drawing is kept" data-testid="sketch-close" onClick={back}><ChevronLeft size={18} aria-hidden /> Back</button>
                <h2><PencilRuler size={18} aria-hidden /> {title}</h2>
              </>
            ),
            side: cookie ? (
              <section className="section">
                <h3 className="draw-heading">The edge of your cookie</h3>
                <p className="hint">Draw one closed shape. Its line is where the cutter cuts. What you draw inside it, like eyes or a smile, is pressed by the stamp. {made ? 'Your cookie keeps its size and its settings.' : 'You choose the size on the next page.'}</p>
                {again}
              </section>
            ) : (
              <>
                <fieldset className="section">
                  <legend>Make it a solid</legend>
                  <div className="segmented" role="radiogroup" aria-label="How it becomes a solid">
                    <button type="button" role="radio" aria-checked={op.kind === 'extrude'} className={op.kind === 'extrude' ? 'on' : ''} data-testid="op-extrude" onClick={() => op.kind !== 'extrude' && edit({ op: { kind: 'extrude', depthMm: featureDefaults.extrudeDepthMm, draftDeg: 0, symmetric: false } })}>Pull it up</button>
                    <button type="button" role="radio" aria-checked={op.kind === 'revolve'} className={op.kind === 'revolve' ? 'on' : ''} data-testid="op-revolve" onClick={() => op.kind !== 'revolve' && edit({ op: { kind: 'revolve', angleDeg: featureDefaults.revolveAngleDeg } })}>Spin it round</button>
                  </div>
                  {op.kind === 'extrude' ? (
                    <>
                      <NumberField label="How high" value={op.depthMm} min={0.001} max={10000} testId="op-depth" onCommit={(v) => tryOp({ depthMm: v })} />
                      <NumberField label="Slanted sides" description="The solid gets narrower towards the top. A number below 0 makes it wider" value={op.draftDeg} unit="deg" min={-44.9} max={44.9} step={0.5} testId="op-draft" onCommit={(v) => tryOp({ draftDeg: v })} />
                      <label className="check">
                        <input type="checkbox" checked={op.symmetric} onChange={(e) => tryOp({ symmetric: e.target.checked })} data-testid="op-symmetric" />
                        Half up, half down
                      </label>
                    </>
                  ) : (
                    <>
                      <NumberField label="How far round" value={op.angleDeg} unit="deg" min={0.1} max={360} testId="op-angle" onCommit={(v) => tryOp({ angleDeg: v })} />
                      <p className="hint">Draw one half, on the right of the dashed line. It spins round that line, like a vase on a wheel.</p>
                    </>
                  )}
                </fieldset>
                {again}
              </>
            ),
            foot: (
              <>
                {!cookie && !part && cookies && <button type="button" className="btn" data-testid="sketch-to-cookie" disabled={moving} onClick={toCookie}>Make a cookie cutter</button>}
                <button type="button" className="btn btn-primary" data-testid="sketch-save" disabled={moving || making} onClick={made ? () => void redraw() : cookie ? toCookie : save}>{making ? 'Making it…' : made ? 'Use this drawing' : cookie ? 'Next: choose the size' : part ? 'Save the changes' : 'Make it a solid'}</button>
              </>
            ),
          }}
        />
      </div>
    </div>
  );
}

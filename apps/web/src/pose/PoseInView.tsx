/** Pose in the 3D view: the place that was clicked, the handle that is dragged, the one that turns, and the brush. */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Move, RotateCw } from 'lucide-react';
import { poseDefaults as D } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { modelPlace } from '../clips/ClipPop';
import { useApp, viewportRef } from '../state/app';
import { useAppTab } from '../state/uiMode';
import { Tap } from '../ui/Tap';
import { aboutNow, closePose, dragTo, draw, firstAgain, inWorld, letGo, movedMm, paintAt, paintDone, placesNow, posePick, setBrush, turnAbout, usePose } from './pose';
import { brushHands, closeHands, setHandsBrush, useHands } from './hands';
import './pose.css';

type Px = [number, number];
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.matches('input:not([type="range"]), textarea, select'));
/** The handle that turns stands this far beside the one that is dragged. */
const BESIDE = 44;

export function PoseInView({ host }: { host: RefObject<HTMLDivElement | null> }) {
  const s = usePose(), hands = useHands(), parting = s.step === 'hands', asking = parting && !hands.nodeId, coat = parting ? hands.brush : s.brush, { step, start, brush, turn, nodeId, soft, held } = s, project = useApp((a) => a.project), tab = useAppTab(), [at, setAt] = useState<{ start?: Px; end?: Px; hinge?: Px; held?: Px; heldPx?: number }>({}), place = useRef<() => void>(() => undefined), keyed = useRef(0);

  useEffect(() => { if (tab !== 'editor') closePose(); }, [tab]);
  // The clip of the tool leaves the model free (ClipPop).
  useEffect(() => {
    if (tab !== 'editor') return;
    const of = () => {
      const vp = viewportRef.current, all = [...useApp.getState().results.values()].flatMap(({ bounds: b }) => (b ? [0, 1, 2, 3, 4, 5, 6, 7].map((i): Vec3 => [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]) : []));
      if (!vp || !all.length) return null;
      const r = vp.renderer.domElement.getBoundingClientRect(), at = all.map((p) => vp.screenPoint(p)), x = at.map((p) => p[0]), y = at.map((p) => p[1]);
      return { left: r.left + Math.min(...x), right: r.left + Math.max(...x), top: r.top + Math.min(...y), bottom: r.top + Math.max(...y) };
    };
    modelPlace.of = of;
    return () => { if (modelPlace.of === of) modelPlace.of = null; };
  }, [tab]);
  useEffect(() => {
    place.current = () => {
      const vp = viewportRef.current, now = placesNow();
      if (!vp || !step || !nodeId || !project.nodes[nodeId]) return setAt({});
      if (held && (!now || turn.every((v) => v === 0))) {
        // As wide as the limb, seen from here.
        const w = inWorld(held.at), [x, y] = vp.screenPoint(w), e = vp.camera.matrixWorld.elements, [bx, by] = vp.screenPoint([0, 1, 2].map((d) => w[d]! + e[d]! * held.halfMm) as unknown as Vec3);
        return setAt({ ...(now && { end: vp.screenPoint(now.end), hinge: vp.screenPoint(now.hinge) }), held: [x, y], heldPx: Math.max(40, 3.4 * Math.hypot(bx - x, by - y)) });
      }
      setAt(now ? { end: vp.screenPoint(now.end), hinge: vp.screenPoint(now.hinge) } : start ? { start: vp.screenPoint(inWorld(start)) } : {});
    };
    place.current();
    draw();
  }, [step, start, turn, soft, project, nodeId, brush, held]);
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !step) return;
    const move = () => place.current(), seen = new ResizeObserver(move);
    vp.controls.addEventListener('change', move);
    seen.observe(vp.renderer.domElement);
    return () => { seen.disconnect(); vp.controls.removeEventListener('change', move); };
  }, [!step]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each time the tool is open
  useEffect(() => { host.current?.classList.toggle('posing', step === 'start' || step === 'end' || asking || !!coat); }, [step, asking, coat, host]);

  // The brush, before the view itself takes the pointer for a selection box.
  useEffect(() => {
    const el = host.current;
    if (!el || !coat) return;
    const put = parting ? brushHands : paintAt, done = parting ? () => undefined : paintDone;
    let on = false, frame = 0, last: PointerEvent | null = null;
    const down = (e: PointerEvent) => { if (e.button !== 0 || !(e.target instanceof HTMLCanvasElement)) return; e.stopPropagation(); e.preventDefault(); on = true; el.setPointerCapture(e.pointerId); put(e); };
    const move = (e: PointerEvent) => { if (!on) return; e.stopPropagation(); last = e; frame ||= requestAnimationFrame(() => { frame = 0; if (last && on) put(last); }); };
    const up = (e: PointerEvent) => { if (!on) return; e.stopPropagation(); on = false; done(); };
    el.addEventListener('pointerdown', down, true); el.addEventListener('pointermove', move, true); el.addEventListener('pointerup', up, true); el.addEventListener('pointercancel', up, true);
    return () => { cancelAnimationFrame(frame); el.removeEventListener('pointerdown', down, true); el.removeEventListener('pointermove', move, true); el.removeEventListener('pointerup', up, true); el.removeEventListener('pointercancel', up, true); };
  }, [coat, parting, host]);

  // Escape goes back one thing at a time; Enter takes the middle of the view.
  useEffect(() => {
    if (!step) return;
    const key = (e: KeyboardEvent) => {
      if (typing(e.target) || document.querySelector('[role="menu"], dialog[open], [role="dialog"]') || (e.key === 'Escape' && document.querySelector('.help-text'))) return;
      const act = e.key === 'Escape' ? () => (parting ? (hands.brush ? setHandsBrush(null) : hands.nodeId || hands.busy ? closeHands() : closePose()) : brush ? setBrush(null) : step === 'end' ? firstAgain() : closePose())
        : e.key === 'Enter' && step !== 'move' && (!parting || asking) && !(e.target instanceof HTMLButtonElement && e.target.dataset.testid !== 'tool-pose') ? () => { const r = host.current!.getBoundingClientRect(), ev = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; posePick(viewportRef.current?.pick(ev) ?? null, ev); } : null;
      if (!act) return;
      e.preventDefault(); e.stopImmediatePropagation();
      act();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [step, brush, host, parting, asking, hands]);
  useEffect(() => () => clearTimeout(keyed.current), []);

  /** The place on a plane that faces the viewer, as deep as the end is now. */
  const facing = (x: number, y: number): Vec3 | null => {
    const vp = viewportRef.current, now = placesNow();
    if (!vp || !now) return null;
    const way = vp.camera.getWorldDirection(vp.camera.position.clone());
    return vp.pickPlane({ clientX: x, clientY: y }, now.end, [-way.x, -way.y, -way.z]);
  };
  const grip = (what: 'bend' | 'turn') => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = e.currentTarget, r = host.current!.getBoundingClientRect(), [ex, ey] = at.end!, off: Px = [e.clientX - r.left - ex, e.clientY - r.top - ey], from = e.clientX, was = aboutNow();
    let last: PointerEvent | null = null, frame = 0, moved = false;
    el.setPointerCapture(e.pointerId);
    const go = () => { frame = 0; if (!last) return; if (what === 'turn') turnAbout(was + (last.clientX - from) / 2); else { const to = facing(last.clientX - off[0], last.clientY - off[1]); if (to) dragTo(to); } };
    const move = (p: PointerEvent) => { if (!moved && Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 3) return; moved = true; last = p; frame ||= requestAnimationFrame(go); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); cancelAnimationFrame(frame); if (moved) { go(); letGo(); } };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const arrows = (what: 'bend' | 'turn') => (e: React.KeyboardEvent) => {
    const x = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, y = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!x && !y) return;
    e.preventDefault(); e.stopPropagation();
    const deg = D.keyDeg[e.shiftKey ? 1 : 0], r = host.current!.getBoundingClientRect();
    if (what === 'turn') turnAbout(aboutNow() + deg * (x || -y));
    else {
      const [ex, ey] = at.end!, [hx, hy] = at.hinge!, px = Math.max(8, (Math.hypot(ex - hx, ey - hy) * deg * Math.PI) / 180), to = facing(r.left + ex + x * px, r.top + ey + y * px);
      if (to) dragTo(to);
    }
    // Several presses are one step.
    clearTimeout(keyed.current);
    keyed.current = window.setTimeout(letGo, 400);
  };
  // Also after Done: a file that is asked for waits for it.
  const making = s.making && <div className="viewport-hint" role="status" data-testid="pose-making">Making the exact shape…</div>;
  if (!step) return making || null;
  return (
    <>
      {step !== 'move' && !s.finding && making}
      {step !== 'move' && (s.finding || !making) && <div className="viewport-hint" role="status" data-testid="pose-hint"><Tap>{parting ? (hands.busy === 'finding' ? 'Looking for both hands…' : hands.busy ? 'Parting the hands…' : hands.brush ? 'Brush over the skin that has the wrong color · Esc to stop' : asking ? 'Click the hand that lies on top · Esc to stop' : 'Look at the colors, then press Part them · Esc to go back') : s.finding ? 'Looking for what goes along…' : step === 'start' ? 'Click where the movement starts · Esc to stop' : 'Click what should move · Esc to go back'}</Tap></div>}
      {at.held && <div className="pose-held" data-testid="pose-held" style={{ left: at.held[0], top: at.held[1], width: at.heldPx, height: at.heldPx }} />}
      {at.start && <div className="pose-dot" data-testid="pose-start" style={{ left: at.start[0], top: at.start[1] }} />}
      {at.end && at.hinge && !brush && (
        <>
          <svg className="pose-bone" aria-hidden="true">{[0, 1].map((i) => <line key={i} x1={at.hinge![0]} y1={at.hinge![1]} x2={at.end![0]} y2={at.end![1]} />)}</svg>
          <div className="pose-dot" style={{ left: at.hinge[0], top: at.hinge[1] }} />
          <button type="button" className="pose-handle" aria-label="Move this end. Arrow keys work too" title="Drag this end" data-testid="pose-end" style={{ left: at.end[0], top: at.end[1] }} onPointerDown={grip('bend')} onKeyDown={arrows('bend')}><Move size={18} aria-hidden /></button>
          {s.dragging && <output className="pose-mm" data-testid="pose-mm" style={{ left: at.end[0], top: at.end[1] }}>{movedMm().toFixed(1)} mm</output>}
          <button type="button" className="pose-handle round" aria-label="Turn it about its own length. Arrow keys work too" title="Drag left or right to turn it" data-testid="pose-round" style={{ left: at.end[0] + BESIDE, top: at.end[1] }} onPointerDown={grip('turn')} onKeyDown={arrows('turn')}><RotateCw size={15} aria-hidden /></button>
        </>
      )}
    </>
  );
}

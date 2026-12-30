/**
 * The 3D view while a text on a model is made (docs/design/TEXT_ON_MODEL.md): the letters as they will come out, the line round them, dragging
 * them over the surface, and the two handles that size and turn them. The panel at the right has the same as numbers.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { MoveDiagonal, RotateCw } from 'lucide-react';
import { mat4 } from '@charm-studio/core';
import { modelTextDefaults as D } from '@charm-studio/defaults';
import { transformToMatrix } from '@charm-studio/document';
import { flatShape, setTextGhost } from '@charm-studio/render';
import { docStore, useApp, viewportRef } from '../state/app';
import { slotOf } from '../printing/printing';
import { changeText, deleteText, dragDone, dragText, finish, flatLetters, ghostMatrix, leaveIt, openUnsaved, stopPlacing, stops, textPick, useModelText } from '../state/modelText';
import { useAppTab } from '../state/uiMode';
import { Tap } from './Tap';
import './textOnModel.css';

type Px = [number, number];
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.matches('input:not([type="range"]), textarea, select'));
const inside = ([x, y]: Px, ring: readonly Px[]): boolean => {
  let odd = false;
  ring.forEach(([ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]!; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd; });
  return odd;
};
/** The line round the text on the screen, from the corner of the view. */
function ringNow(): { ring: Px[]; corners: Px[]; middle: Px } | null {
  const s = useModelText.getState(), vp = viewportRef.current, m = ghostMatrix(s);
  if (!vp || !m || !s.shown || s.shown.frame.length < 9) return null;
  const { frame, corners, of } = s.shown, ring = Array.from({ length: frame.length / 3 }, (_, i) => vp.screenPoint(mat4.transformPoint(m, [frame[3 * i]!, frame[3 * i + 1]!, frame[3 * i + 2]!])));
  return { ring, corners: corners.map((i) => ring[i]!), middle: vp.screenPoint(mat4.transformPoint(m, of.point)) };
}

export function TextOnModel({ host }: { host: RefObject<HTMLDivElement | null> }) {
  const placing = useModelText((s) => s.placing), draft = useModelText((s) => s.draft), shown = useModelText((s) => s.shown), pending = useModelText((s) => s.pending), others = useModelText((s) => s.others), unsaved = useModelText((s) => s.unsaved);
  const wrong = useModelText((s) => stops(s.problems));
  const project = useApp((s) => s.project), done = useApp((s) => s.resultsProject === s.project);
  const tab = useAppTab();
  const [handles, setHandles] = useState<{ size: Px; turn: Px } | null>(null);
  const place = useRef<() => void>(() => undefined);

  // Another tab: the text is done.
  useEffect(() => { if (tab !== 'editor') { stopPlacing(); finish(); } }, [tab]);

  // What is in the design by now is drawn by the part itself.
  useEffect(() => { if (!pending && done && others) useModelText.setState({ others: null }); }, [pending, done, others]);
  useEffect(() => {
    const vp = viewportRef.current, s = useModelText.getState(), m = ghostMatrix(s);
    if (!vp) return;
    const colour = wrong ? '#d43b3b' : draft?.colour?.hex ?? (s.nodeId && (slotOf(project, s.nodeId)?.hex ?? project.nodes[s.nodeId]?.color)) ?? '#888888', flat = flatLetters(s);
    if (flat && s.nodeId && project.nodes[s.nodeId]) setTextGhost(vp, { letters: flatShape(flat.outlines, flat.place, flat.mirrored, flat.liftMm), flat: true, frame: new Float32Array(0), matrix: transformToMatrix(project.nodes[s.nodeId]!.transform), colour });
    else if (!draft || !shown || !m) setTextGhost(vp, null);
    else setTextGhost(vp, { letters: pending || !done ? shown : null, frame: shown.frame, matrix: m, colour });
    place.current();
  }, [draft, shown, pending, done, project, wrong]);
  useEffect(() => () => { if (viewportRef.current) setTextGhost(viewportRef.current, null); }, []);

  // The handles stay with the text when the view turns.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    place.current = () => { const r = ringNow(); setHandles(r && r.corners.length === 4 ? { size: r.corners[1]!, turn: r.corners[2]! } : null); };
    place.current();
    vp.controls.addEventListener('change', place.current);
    const seen = new ResizeObserver(() => place.current());
    seen.observe(vp.renderer.domElement);
    return () => { seen.disconnect(); vp.controls.removeEventListener('change', place.current); };
  }, []);

  // Dragging the text, before the view itself takes the pointer for a selection box or a turn.
  useEffect(() => {
    const el = host.current;
    if (!el || !draft) return;
    const at = (e: PointerEvent): Px => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let from: Px | null = null, moved = false, frame = 0, last: PointerEvent | null = null;
    const over = (e: PointerEvent) => { const r = ringNow(); return !!r && inside(at(e), r.ring); };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('button, .text-handle') || !over(e)) return;
      e.stopPropagation(); e.preventDefault();
      from = at(e); moved = false;
      el.setPointerCapture(e.pointerId);
      (document.activeElement as HTMLElement | null)?.blur?.();
    };
    const move = (e: PointerEvent) => {
      if (!from) { if (!e.buttons) el.classList.toggle('over-text', over(e)); return; }
      e.stopPropagation();
      const [x, y] = at(e);
      if (!moved && Math.hypot(x - from[0], y - from[1]) < 4) return;
      moved = true; last = e;
      frame ||= requestAnimationFrame(() => { frame = 0; if (last && from) dragText(last); });
    };
    const up = (e: PointerEvent) => {
      if (!from) return;
      e.stopPropagation();
      if (moved) { dragText(e); dragDone(); }
      from = last = null;
    };
    el.addEventListener('pointerdown', down, true); el.addEventListener('pointermove', move, true); el.addEventListener('pointerup', up, true); el.addEventListener('pointercancel', up, true);
    return () => { cancelAnimationFrame(frame); el.classList.remove('over-text'); el.removeEventListener('pointerdown', down, true); el.removeEventListener('pointermove', move, true); el.removeEventListener('pointerup', up, true); el.removeEventListener('pointercancel', up, true); };
  }, [host, !draft]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each time a text is open

  // Keys: Escape is done, Delete takes this text away and not the part. While a place is chosen, Enter takes the middle of the view.
  useEffect(() => {
    if (!placing && !draft) return;
    const key = (e: KeyboardEvent) => {
      if (typing(e.target) || document.querySelector('[role="menu"], dialog[open], [role="dialog"]')) return;
      // An open explanation closes first. Delete never gets past here: it would take the whole part.
      if (e.key === 'Escape' && document.querySelector('.help-text')) return;
      const s = useModelText.getState();
      const act = e.key === 'Escape' ? () => (s.placing ? stopPlacing() : finish())
        : s.draft && (e.key === 'Delete' || e.key === 'Backspace') ? () => deleteText(s.nodeId!, s.draft!.id)
        : s.placing && e.key === 'Enter' ? () => { const r = host.current!.getBoundingClientRect(); textPick(viewportRef.current?.pick({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }) ?? null); }
        : null;
      if (!act) return;
      e.preventDefault(); e.stopImmediatePropagation();
      act();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [placing, draft, host]);
  useEffect(() => { host.current?.classList.toggle('placing-text', placing); }, [placing, host]);

  /** Sizes or turns by where the pointer is seen from the middle of the text. */
  const grip = (what: 'size' | 'turn') => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget, r = host.current!.getBoundingClientRect(), { draft } = useModelText.getState(), start = ringNow();
    if (!draft || !start) return;
    const [mx, my] = start.middle, far = (p: PointerEvent | React.PointerEvent): number => Math.hypot(p.clientX - r.left - mx, p.clientY - r.top - my), angle = (p: PointerEvent | React.PointerEvent): number => Math.atan2(p.clientY - r.top - my, p.clientX - r.left - mx);
    const d0 = Math.max(8, far(e)), a0 = angle(e);
    el.setPointerCapture(e.pointerId);
    const move = (p: PointerEvent) => {
      if (what === 'size') {
        const cap = Math.round(10 * Math.min(D.limits.capHeightMm[1], Math.max(D.limits.capHeightMm[0], (draft.text.capHeightMm * far(p)) / d0))) / 10;
        changeText({ text: { ...draft.text, capHeightMm: cap } }, { key: 'size', live: true });
      } else {
        // On the screen the angle grows to the right, on the model to the left. A part that is shown mirrored turns the other way.
        const by = ((angle(p) - a0) * 180) / Math.PI * (draft.mirrored ? 1 : -1), step = p.shiftKey ? 15 : 1, to = Math.round((draft.turnDeg + by) / step) * step;
        changeText({ turnDeg: ((((to + 180) % 360) + 360) % 360) - 180 }, { key: 'turn', live: true });
      }
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); dragDone(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  return (
    <>
      {placing && <div className="viewport-hint" role="status" data-testid="text-on-hint"><Tap>Click the place for the text · Enter takes the middle · Esc to stop</Tap></div>}
      {tab === 'editor' && unsaved.length > 0 && (
        <div className="text-on-unsaved" role="status" data-testid="text-on-unsaved">
          {unsaved.map((u) => (
            <div key={u.key}>
              <span>{u.draft.drawing !== undefined ? 'The drawing' : 'The text'} “{(u.draft.drawing ?? u.draft.text.content).trim().split('\n')[0]}” could not be put on.</span>
              <button type="button" className="btn btn-small" onClick={() => openUnsaved(u)}>Open it again</button>
              <button type="button" className="btn btn-small" onClick={() => leaveIt(u)}>Leave it</button>
            </div>
          ))}
        </div>
      )}
      {draft && handles && docStore.project.nodes[useModelText.getState().nodeId!] && (
        <>
          <div className="text-handle" aria-hidden="true" title="Drag to change the size" data-testid="text-on-size" style={{ left: handles.size[0], top: handles.size[1], cursor: 'nwse-resize' }} onPointerDown={grip('size')}><MoveDiagonal size={14} style={{ transform: 'scaleX(-1)' }} /></div>
          <div className="text-handle" aria-hidden="true" title="Drag to turn. Shift: in steps of 15°" data-testid="text-on-turn" style={{ left: handles.turn[0], top: handles.turn[1], cursor: 'grab' }} onPointerDown={grip('turn')}><RotateCw size={14} /></div>
        </>
      )}
    </>
  );
}

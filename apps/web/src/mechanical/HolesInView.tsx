/** The 3D view while a hole for hardware is placed or changed (docs/design/MECHANICAL.md): its shape under the pointer, dragging it, and the keys. */
import { useEffect, type RefObject } from 'react';
import { setHoleGhost, type PickHit } from '@charm-studio/render';
import { mat4 } from '@charm-studio/core';
import { HOLE_LABELS, holeFrame } from '@charm-studio/document';
import { docStore, useApp, viewportRef } from '../state/app';
import { useAppTab } from '../state/uiMode';
import { deleteHole, dragHole, dropped, finish, holePick, hover, matrixOf, stopPlacing, useHoles } from './holes';
import { holeShape } from './shape';
import './mechanical.css';
import { Tap } from '../ui/Tap';

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.matches('input:not([type="range"]), textarea, select'));
const COLOUR = '#1f6fe0', WRONG = '#d43b3b';

/** Whether the pointer is on the mouth of the open hole. */
function onMouth(e: { clientX: number; clientY: number }): boolean {
  const { draft, nodeId } = useHoles.getState(), vp = viewportRef.current;
  if (!draft || !nodeId || !vp || !docStore.project.nodes[nodeId]) return false;
  const r = vp.renderer.domElement.getBoundingClientRect(), m = matrixOf(nodeId), { x, y } = holeFrame(draft), wide = Math.max(draft.topMm, draft.holeMm) / 2, on = (a: number, b: number) => vp.screenPoint(mat4.transformPoint(m, [0, 1, 2].map((d) => draft.point[d]! + a * x[d]! + b * y[d]!) as [number, number, number]));
  const [mx, my] = on(0, 0), far = Math.max(...[[wide, 0], [0, wide], [-wide, 0], [0, -wide]].map(([a, b]) => { const [px, py] = on(a!, b!); return Math.hypot(px - mx, py - my); }));
  return Math.hypot(e.clientX - r.left - mx, e.clientY - r.top - my) < Math.max(12, far);
}

export function HolesInView({ host }: { host: RefObject<HTMLDivElement | null> }) {
  const { placing, draft, nodeId, over, pending, walls, error } = useHoles(), results = useApp((s) => s.results), project = useApp((s) => s.project), tab = useAppTab();

  // Another tab: the hole is done.
  useEffect(() => { if (tab !== 'editor') finish(); }, [tab]);

  useEffect(() => {
    const vp = viewportRef.current, id = over?.nodeId ?? nodeId, hole = over?.hole ?? draft, box = id ? results.get(id)?.localBounds : null;
    if (!vp) return;
    if (!id || !hole || !box || !project.nodes[id]) return setHoleGhost(vp, null);
    const { body, ring } = holeShape(hole, box), bad = !over && (!!error || Math.min(walls?.besideMm ?? 9, walls?.underMm ?? 9) <= 0);
    // Once it is in the part only the line round its mouth is left: the part shows the hole itself.
    setHoleGhost(vp, { body: over || pending ? body : { positions: new Float32Array(0), indices: new Uint32Array(0) }, ring, matrix: matrixOf(id), colour: bad ? WRONG : COLOUR });
  }, [over, draft, nodeId, pending, results, project, walls, error]);
  useEffect(() => () => { if (viewportRef.current) setHoleGhost(viewportRef.current, null); }, []);

  // Before the view itself takes the pointer for a selection box or a turn.
  useEffect(() => {
    const el = host.current;
    if (!el || (!placing && !draft)) return;
    let from: [number, number] | null = null, moved = false, frame = 0, last: PointerEvent | null = null, hit: PickHit | null = null;
    const later = (what: () => void) => { frame ||= requestAnimationFrame(() => { frame = 0; what(); }); };
    const down = (e: PointerEvent) => {
      if (placing || e.button !== 0 || (e.target as HTMLElement).closest('button') || !onMouth(e)) return;
      e.stopPropagation(); e.preventDefault();
      from = [e.clientX, e.clientY]; moved = false; hit = null;
      el.setPointerCapture(e.pointerId);
      (document.activeElement as HTMLElement | null)?.blur?.();
    };
    const move = (e: PointerEvent) => {
      last = e;
      if (placing) { if (!e.buttons) later(() => { if (last) hover(last); }); return; }
      if (!from) { if (!e.buttons) el.classList.toggle('over-hole', onMouth(e)); return; }
      e.stopPropagation();
      if (!moved && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 4) return;
      moved = true;
      later(() => { if (last && from) hit = dragHole(last) ?? hit; });
    };
    const up = (e: PointerEvent) => {
      if (!from) return;
      e.stopPropagation();
      if (moved) void dropped(dragHole(e) ?? hit);
      from = last = null;
    };
    el.classList.toggle('placing-hole', !!placing);
    el.addEventListener('pointerdown', down, true); el.addEventListener('pointermove', move, true); el.addEventListener('pointerup', up, true); el.addEventListener('pointercancel', up, true);
    return () => { cancelAnimationFrame(frame); el.classList.remove('over-hole', 'placing-hole'); el.removeEventListener('pointerdown', down, true); el.removeEventListener('pointermove', move, true); el.removeEventListener('pointerup', up, true); el.removeEventListener('pointercancel', up, true); };
  }, [host, placing, !draft]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each time a hole is open

  // Keys: Escape is done, Delete takes this hole away and not the part. While a place is chosen, Enter takes the middle of the view.
  useEffect(() => {
    if (!placing && !draft) return;
    const key = (e: KeyboardEvent) => {
      if (typing(e.target) || document.querySelector('[role="menu"], dialog[open], [role="dialog"]')) return;
      if (e.key === 'Escape' && document.querySelector('.help-text')) return;
      const act = e.key === 'Escape' ? () => (placing ? stopPlacing() : finish())
        : !placing && (e.key === 'Delete' || e.key === 'Backspace') ? deleteHole
        : placing && e.key === 'Enter' ? () => { const r = host.current!.getBoundingClientRect(); holePick(viewportRef.current?.pick({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }) ?? null); }
        : null;
      if (!act || (e.key === 'Enter' && e.target instanceof HTMLButtonElement && !e.target.dataset.testid?.startsWith('rb-hole-'))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      act();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [placing, draft, host]);

  return placing ? <div className="viewport-hint" role="status" data-testid="hole-hint"><Tap>{HOLE_LABELS[placing]}: click the place · Enter takes the middle · Esc to stop</Tap></div> : null;
}

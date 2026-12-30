/** Move a part, beside the model: what should move, how far, and how soft its edge is. What it does is in `shift.ts`. */
import { useEffect, useRef, type RefObject } from 'react';
import { Brush, Check, MousePointerClick, Move3d } from 'lucide-react';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import type { PartsView } from '@charm-studio/render';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { useModel } from './model';
import { Either } from './ToolFrame';
import { canSculpt } from './sculpt';
import { chooseAgain, closeShift, isMoved, keepShift, openShift, setShift, shiftBy, shiftView, showShiftBefore, startShift, useShift } from './shift';
import { Tap } from '../ui/Tap';

let back = false;
/** The button in Prepare that opens it; the keyboard comes back to it. */
export function ShiftStart() {
  const off = useModel((s) => !!s.busy || !canSculpt(s)), button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!back || off) return; back = false; if (!document.activeElement || document.activeElement === document.body) button.current?.focus(); }, [off]);
  return <div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={off} data-testid="shift-start" onClick={openShift}><Move3d aria-hidden /> Move a part</button><HelpMark what="Move a part">Moves an arm, a braid or any place you brush over, a little away from the figure or to the side. It bends where it is joined, and all beside it stays. Is it fused to the figure? Use “Free what touches” first.</HelpMark></div>;
}

const WAYS = ['Left or right', 'Front or back', 'Up or down'] as const;
export function ShiftPanel() {
  const t = useShift(), busy = useModel((s) => !!s.busy), off = busy || t.busy, says = useRef<HTMLParagraphElement>(null), { wideRangeMm: [thin, wide], wideStepMm, softRangeMm: [least], softStepMm, rangeMm, stepMm } = splitterDefaults.shift;
  // The buttons change with the step: the keyboard goes on from what is said.
  useEffect(() => { if (!document.activeElement || document.activeElement === document.body) says.current?.focus(); }, [t.moving, off]);
  useEffect(() => () => { back = true; }, []);
  const slide = (k: number, v: number, done: boolean): void => shiftBy({ offset: t.offset.map((was, i) => (i === k ? v : was)) as Vec3 }, WAYS[k]!, done);
  if (t.moving) {
    return (
      <>
        <p className="hint" role="status" tabIndex={-1} ref={says} data-testid="shift-says"><Tap>
          {t.problem ?? (t.was ? 'This is how it was before.' : 'Drag it on the model, or use the sliders.')}{' '}
          <HelpMark name="How do I move it?">It follows the pointer. To turn the model, drag beside it, with the right mouse button, or with two fingers. A softer edge bends over a longer stretch. Undo goes one step back.</HelpMark></Tap>
        </p>
        {WAYS.map((label, k) => <NumberField key={label} label={label} value={t.offset[k]!} min={-rangeMm} max={rangeMm} step={stepMm} slider={[-rangeMm, rangeMm]} disabled={off} testId={`shift-${'xyz'[k]}`} onSlide={(v) => slide(k, v, false)} onCommit={(v) => slide(k, v, true)} />)}
        <NumberField label="Soft edge" value={t.softMm} min={least} max={t.mostSoftMm} step={softStepMm} slider={[least, t.mostSoftMm]} disabled={off} testId="shift-soft" onSlide={(softMm) => shiftBy({ softMm }, 'soft', false)} onCommit={(softMm) => shiftBy({ softMm }, 'soft', true)} />
        <div className="ready-both" role="group" aria-label="Before and after">
          <button type="button" aria-pressed={t.was} className={t.was ? 'btn on' : 'btn'} disabled={off} data-testid="shift-before" onClick={() => showShiftBefore(true)}>Before</button>
          <button type="button" aria-pressed={!t.was} className={t.was ? 'btn' : 'btn on'} disabled={off} data-testid="shift-after" onClick={() => showShiftBefore(false)}>After</button>
        </div>
        <button type="button" className="btn btn-primary btn-main" disabled={off || !isMoved(t)} data-testid="shift-keep" onClick={() => void keepShift()}><Check aria-hidden /> Keep it</button>
        <div className="ready-both">
          <button type="button" className="btn" disabled={off} data-testid="shift-again" onClick={chooseAgain}>Choose again</button>
          <button type="button" className="btn" disabled={busy} data-testid="shift-close" onClick={closeShift}>Cancel</button>
        </div>
      </>
    );
  }
  return (
    <>
      <Either label="How to choose what moves" value={t.way} testId="shift-way" onChoose={(way) => setShift({ way })} of={[{ value: 'click', name: 'Click', title: 'Click an arm, a braid or something held', icon: <MousePointerClick aria-hidden /> }, { value: 'brush', name: 'Brush', title: 'Brush over what should move', icon: <Brush aria-hidden /> }]} />
      {t.way === 'brush' && <NumberField label="Brush size" value={t.wideMm} min={thin} max={wide} step={wideStepMm} slider={[thin, wide]} testId="shift-size" onSlide={(wideMm) => setShift({ wideMm })} onCommit={(wideMm) => setShift({ wideMm })} />}
      <p className="hint" role="status" tabIndex={-1} ref={says} data-testid="shift-says"><Tap>
        {t.problem ?? (t.busy ? 'Looking at the model…' : t.area.text ? 'Choose more, or move it now.' : t.way === 'brush' ? 'Brush over what should move.' : 'Click what should move, such as an arm.')}{' '}
        <HelpMark name="How do I choose?">What you choose lights up. A click on it again leaves it out. Undo takes back the last one. By keyboard: turn the model with the arrow keys until the place is in the middle, then press Enter.</HelpMark></Tap>
      </p>
      <button type="button" className="btn btn-primary btn-main" disabled={off || !t.area.text} data-testid="shift-go" onClick={startShift}><Move3d aria-hidden /> Move it</button>
      <button type="button" className="btn" disabled={busy} data-testid="shift-close" onClick={closeShift}>Cancel</button>
    </>
  );
}

/** What the tool needs of the 3D view: clicks or the brush, what is chosen, and the points that move. */
export function useShiftView(view: RefObject<PartsView | null>): void {
  const { open, way, wideMm, moving, was, area, hover, busy, shape } = useShift(), part = useModel((s) => s.now.parts[0]?.key) ?? null, clicks = open && !moving && way === 'click', brushes = open && !moving && way === 'brush', drags = open && moving && !was;
  useEffect(() => {
    if (!clicks) return;
    const v = view.current;
    v?.setChoosing(true);
    v?.setHovering(true);
    return () => { v?.setChoosing(false); v?.setHovering(false); v?.setLit(null, null, []); };
  }, [clicks, view]);
  useEffect(() => { if (clicks) view.current?.setLit(part, hover, []); }, [clicks, hover, part, view]);
  useEffect(() => {
    if (!brushes && !drags) return;
    const v = view.current;
    if (v) v.brushMost = splitterDefaults.shift.strokeMost;
    return () => v?.setBrush(null);
  }, [brushes, drags, view]);
  useEffect(() => { if (brushes) view.current?.setBrush(wideMm, splitterDefaults.choiceColour); }, [brushes, wideMm, view]);
  useEffect(() => { if (drags) view.current?.setBrush(splitterDefaults.shift.gripMm, undefined, true); }, [drags, view]);
  // The stroke stays to be seen until what it took lights up.
  useEffect(() => { if (!busy) view.current?.endBrush(); }, [busy, view]);
  const chosen = open && !moving ? area.shape : null;
  useEffect(() => {
    if (!chosen) return;
    const v = view.current;
    v?.setChoice(part, chosen, splitterDefaults.choiceColour);
    return () => v?.setChoice(null, null);
  }, [chosen, part, view]);
  useEffect(() => {
    if (!shape || !part) return;
    shiftView.move = (p) => view.current?.movePoints(part, p);
    return () => { shiftView.move = null; };
  }, [shape, part, view]);
}

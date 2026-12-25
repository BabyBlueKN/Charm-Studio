/** Touch up colours (CX-66), beside the model: a click or a brush gives a place the colour around it. */
import { useEffect, useRef, type RefObject } from 'react';
import { Bandage, Brush, MousePointerClick, PaintBucket } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { PartsView } from '@charm-studio/render';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { useModel } from './model';
import { modelBefore, showBefore, useReady } from './ready';
import { Either } from './ToolFrame';
import { closeTouch, openTouch, setTouch, useTouch } from './touch';

let back = false;
/** The button in Prepare that opens it; the keyboard comes back to it. */
export function TouchStart() {
  const busy = useModel((s) => !!s.busy), button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (back && (!document.activeElement || document.activeElement === document.body)) button.current?.focus(); back = false; }, []);
  return <div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={busy} data-testid="touch-start" onClick={openTouch}><Bandage aria-hidden /> Touch up colours</button><HelpMark what="Touch up colours">For a wrong colour on the model, such as a yellow patch on brown hair. Click it, and it takes the colour around it. The shape stays.</HelpMark></div>;
}

export function TouchPanel() {
  const t = useTouch(), s = useModel(), was = useReady((r) => r.was), before = modelBefore(s), { brushRangeMm: [min, max], brushStepMm } = splitterDefaults.heal, { depthsMm, usual } = splitterDefaults.fill, row = useRef<HTMLDivElement>(null);
  const all = [null, ...(t.colours ?? [])];
  const pick = (i: number): void => { setTouch({ to: all[i]?.triangle ?? null }); row.current?.querySelectorAll('button')[i]?.focus(); };
  return (
    <>
      <Either label="How to choose the place" value={t.way} testId="touch-way" onChoose={(way) => setTouch({ way })} of={[{ value: 'click', name: 'Patch', title: 'Click a wrong patch', icon: <MousePointerClick aria-hidden /> }, { value: 'brush', name: 'Brush', title: 'Brush over the wrong colour', icon: <Brush aria-hidden /> }, { value: 'fill', name: 'Stripe', title: 'Fill a stripe or plate up to its grooves', icon: <PaintBucket aria-hidden /> }]} />
      {t.way === 'brush' && <NumberField label="Brush size" value={t.brushMm} min={min} max={max} step={brushStepMm} slider={[min, max]} testId="touch-size" onSlide={(brushMm) => setTouch({ brushMm })} onCommit={(brushMm) => setTouch({ brushMm })} />}
      {t.way === 'fill' && (
        <label className="touch-area"><span>Area</span><small aria-hidden>Smaller</small>
          <input type="range" className="cut-slider" min={0} max={depthsMm.length - 1} step={1} value={t.size} aria-label="How large the area is" aria-valuetext={t.size === usual ? 'As usual' : t.size < usual ? 'Smaller' : `Larger, ${t.size - usual}`} data-testid="touch-area" onChange={(e) => setTouch({ size: Number(e.target.value) })} />
          <small aria-hidden>Larger</small></label>
      )}
      <div className="touch-colours" role="radiogroup" aria-label="New colour" ref={row} onKeyDown={(e) => {
        const at = all.findIndex((c) => (c?.triangle ?? null) === t.to), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        pick((at + step + all.length) % all.length);
      }}>
        {all.map((c, i) => { const on = (c?.triangle ?? null) === t.to; return c
          ? <button key={c.triangle} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} aria-label={`Colour ${i} of the model, ${c.hex}`} title="Give it this colour" className={on ? 'touch-colour on' : 'touch-colour'} data-testid="touch-colour" onClick={() => pick(i)}><i style={{ background: c.hex }} /></button>
          : <button key="round" type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className={on ? 'btn touch-round on' : 'btn touch-round'} data-testid="touch-round" onClick={() => pick(0)}>{t.way === 'fill' ? <><PaintBucket aria-hidden /> Its main colour</> : <><Bandage aria-hidden /> Colour around it</>}</button>; })}
      </div>
      <p className="hint" role="status" data-testid="touch-says">
        {t.problem ?? (t.waiting ? 'Changing the colour…' : t.looking ? 'Looking for the grooves…' : t.way === 'brush' ? 'Brush over the wrong colour.' : t.way === 'fill' ? 'Choose a colour, then click a stripe.' : 'Click the wrong colour.')}{' '}
        <HelpMark name="How do I use it?">{t.way === 'brush' ? 'Drag over the wrong colour. To turn the model, drag beside it, with the right mouse button, or with two fingers. By keyboard: turn it with the arrow keys and press Enter.' : t.way === 'fill' ? 'A click fills one stripe, fold or plate, up to the grooves around it, whatever is painted there. What it would fill lights up. If that is too much or too little, move the slider; the brush does the rest. By keyboard: turn the model with the arrow keys until the place is in the middle and press Enter.' : 'What a click takes lights up. Its smudged edge goes with it. By keyboard: turn the model with the arrow keys until the place is in the middle and press Enter.'} Undo takes back one place at a time.</HelpMark>
      </p>
      {before && (
        <div className="ready-both" role="group" aria-label="Before and after">
          <button type="button" aria-pressed={was} className={was ? 'btn on' : 'btn'} data-testid="touch-before" onClick={() => showBefore(true)}>Before</button>
          <button type="button" aria-pressed={!was} className={was ? 'btn' : 'btn on'} data-testid="touch-after" onClick={() => showBefore(false)}>After</button>
        </div>
      )}
      <button type="button" className="btn btn-primary btn-main" data-testid="touch-done" onClick={() => { back = true; closeTouch(); }}>Done</button>
    </>
  );
}

/** What the tool needs of the 3D view: clicks, what lights up under the pointer, or the brush. */
export function useTouchView(view: RefObject<PartsView | null>): void {
  const { open, way, brushMm, hover, waiting, to, colours } = useTouch(), clicks = open && way !== 'brush', brushes = open && way === 'brush', colour = colours?.find((c) => c.triangle === to)?.hex;
  useEffect(() => {
    if (!clicks) return;
    const v = view.current;
    v?.setChoosing(true);
    v?.setHovering(true);
    return () => { v?.setChoosing(false); v?.setHovering(false); v?.setLit(null, null, []); };
  }, [clicks, view]);
  useEffect(() => { if (clicks) view.current?.setLit(hover?.part ?? null, hover?.shape ?? null, []); }, [clicks, hover, view]);
  useEffect(() => {
    if (!brushes) return;
    const v = view.current;
    if (v) v.brushMost = splitterDefaults.heal.strokeMost;
    return () => v?.setBrush(null);
  }, [brushes, view]);
  useEffect(() => { if (brushes) view.current?.setBrush(brushMm, colour); }, [brushes, brushMm, colour, view]);
  // The stroke stays to be seen until the model has its new colour.
  useEffect(() => { if (!waiting) view.current?.endBrush(); }, [waiting, view]);
}

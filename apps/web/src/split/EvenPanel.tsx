/** Even out wide surfaces, beside the model: how much, and the model before. What it does is in `even.ts`. */
import { useEffect, useRef, type RefObject } from 'react';
import { Check, Waves } from 'lucide-react';
import type { PartsView } from '@charm-studio/render';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { closeEven, evenView, keepEven, openEven, setShare, showEvenBefore, useEven } from './even';
import { useModel } from './model';
import { canSculpt } from './sculpt';

let back = false;
/** The button in Prepare that opens it; the keyboard comes back to it. */
export function EvenStart() {
  const off = useModel((s) => !!s.busy || !canSculpt(s)), button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!back || off) return; back = false; if (!document.activeElement || document.activeElement === document.body) button.current?.focus(); }, [off]);
  return <div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={off} data-testid="even-start" onClick={openEven}><Waves aria-hidden /> Even out wide surfaces</button><HelpMark what="Even out wide surfaces">For a skirt or a back that is a little wavy. Folds, hems and hands stay as they are, and so do the face and hair where they have colors of their own. You choose how much, and see it before you keep it. For one deep dent, use Brush the shape.</HelpMark></div>;
}

export function EvenPanel() {
  const t = useEven(), L = useLengths(), busy = useModel((s) => !!s.busy), off = t.opening || busy, some = !!t.shape;
  return (
    <>
      <p className="hint" role="status" data-testid="even-says">
        {t.opening ? <><span className="spinner" aria-hidden="true" /> Looking for wavy places…</> : t.failed ? 'This model could not be looked at. Nothing was changed.' : !some ? 'No wide surface here is wavy. Nothing to do.' : t.was ? 'This is how it was before.' : `Moves the surface by up to ${L.seen(t.furthestMm * t.share)}.`}
      </p>
      {some && (
        <>
          {t.oneColour && <p className="hint" data-testid="even-one-color">One color: hair and face may change too. <HelpMark name="Why may hair and face change?">Hair and face are found by their colors, and this model has only one. Compare Before and After. To keep them as they are, leave this, open Brush the shape and brush over them with Protect.</HelpMark></p>}
          <NumberField label="How much" unit="%" value={Math.round(100 * t.share)} disabled={off} min={0} max={100} step={5} integer slider={[0, 100]} testId="even-share" onSlide={(v) => setShare(v / 100)} onCommit={(v) => setShare(v / 100)} />
          <div className="ready-both" role="group" aria-label="Before and after">
            <button type="button" aria-pressed={t.was} className={t.was ? 'btn on' : 'btn'} disabled={off} data-testid="even-before" onClick={() => showEvenBefore(true)}>Before</button>
            <button type="button" aria-pressed={!t.was} className={t.was ? 'btn' : 'btn on'} disabled={off} data-testid="even-after" onClick={() => showEvenBefore(false)}>After</button>
          </div>
          <button type="button" className="btn btn-primary btn-main" disabled={off || !t.share} data-testid="even-keep" onClick={() => { back = true; void keepEven(); }}><Check aria-hidden /> Keep it</button>
        </>
      )}
      <button type="button" className="btn btn-main" disabled={busy} data-testid="even-close" onClick={() => { back = true; closeEven(); }}>{some || t.opening ? 'Leave it as it was' : 'Close'}</button>
    </>
  );
}

/** What the tool needs of the 3D view: it shows the share of the slider. */
export function useEvenView(view: RefObject<PartsView | null>): void {
  useEffect(() => {
    evenView.show = (shape, share) => view.current?.setShare(shape, share);
    return () => { evenView.show = null; };
  }, [view]);
}

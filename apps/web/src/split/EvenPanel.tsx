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
  return <div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={off} data-testid="even-start" onClick={openEven}><Waves aria-hidden /> Even out wide surfaces</button><HelpMark what="Even out wide surfaces">For a skirt or a back that is a little wavy. Folds, hems, the face, hands and hair stay as they are. You choose how much, and see it before you keep it. For one deep dent, use Brush the shape.</HelpMark></div>;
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

/** What the tool needs of the 3D view: the points that move with the slider. */
export function useEvenView(view: RefObject<PartsView | null>): void {
  const shape = useEven((t) => t.shape), key = useModel((s) => s.now.parts[0]?.key);
  useEffect(() => {
    if (!shape || !key) return;
    evenView.move = (p) => view.current?.movePoints(key, p);
    return () => { evenView.move = null; };
  }, [shape, key, view]);
}

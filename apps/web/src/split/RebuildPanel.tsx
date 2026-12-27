/** Rebuild a patch, beside the model: a loop is drawn round a crumpled place, and it is grown again from what is round it. Then before and after, and keep it or not. */
import { useEffect, useRef } from 'react';
import { Check, SquareDashedMousePointer, Undo2, WandSparkles } from 'lucide-react';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { KeptLine } from './KeptLine';
import { setPlane, setSpotStops, startRebuild, undoModel, uncut, useModel } from './model';
import { goRebuild, keepRebuilt, showRebuilt, useRebuilt } from './rebuilt';

let back = false;
export function RebuildStart() {
  const off = useModel((s) => !!s.busy || !s.health?.ready || !uncut(s)), button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!back || off) return; back = false; if (!document.activeElement || document.activeElement === document.body) button.current?.focus(); }, [off]);
  return <div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={off} data-testid="rebuild-start" onClick={startRebuild}><SquareDashedMousePointer aria-hidden /> Rebuild a patch</button><HelpMark what="Rebuild a patch">For a crumpled place that no brush can save. It is taken out, and a smooth surface with clean colours grows over it from what is round it. You see before and after, and choose whether it stays.</HelpMark></div>;
}

export function RebuildPanel() {
  const L = useLengths(), s = useModel(), review = useRebuilt((r) => r.review), off = !!s.busy, drawn = !!s.around?.area, first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (review) first.current?.focus(); }, [!!review]); // eslint-disable-line react-hooks/exhaustive-deps
  if (review) return (
    <>
      <p className="hint" role="status" data-testid="rebuild-says">{review.was ? 'This is how it was before.' : 'The place is rebuilt. Does it look right?'}</p>
      <div className="ready-both" role="group" aria-label="Before and after">
        <button type="button" aria-pressed={review.was} className={review.was ? 'btn on' : 'btn'} disabled={off} data-testid="rebuild-before" onClick={() => showRebuilt(true)}>Before</button>
        <button type="button" aria-pressed={!review.was} className={review.was ? 'btn' : 'btn on'} disabled={off} data-testid="rebuild-after" onClick={() => showRebuilt(false)}>After</button>
      </div>
      <button type="button" className="btn btn-primary btn-main" ref={first} disabled={off} data-testid="rebuild-keep" onClick={() => { back = true; keepRebuilt(); }}><Check aria-hidden /> Keep it</button>
      <button type="button" className="btn" disabled={off} data-testid="rebuild-drop" onClick={() => { back = true; undoModel(); }}><Undo2 aria-hidden /> Take it back</button>
    </>
  );
  return (
    <>
      <p className="hint">{drawn ? 'Draw again for another place.' : 'Draw a loop around the crumpled place.'} <HelpMark name="How do I draw around it?">Turn the model first so that the place faces you. Then hold the mouse button and draw round all of the crumple, a little into the healthy surface. Its folds go; if a real fold ran through it, bring it back with the brush “Sharpen fold”.</HelpMark></p>
      <p className="spot-count" role="status" data-testid="rebuild-chosen">{drawn ? `A place about ${L.len(2 * Math.sqrt((s.places?.[0]?.areaMm2 ?? 0) / Math.PI), 1)} wide chosen` : s.around?.finding ? 'Finding the place…' : 'Nothing chosen'}</p>
      <div className="simple-line"><label className="check"><input type="checkbox" checked={s.spotStops} disabled={off} data-testid="rebuild-stops" onChange={(e) => setSpotStops(e.target.checked)} /> Stop at folds and colours</label><HelpMark what="Stop at folds and colours">Folds, seams and colour lines beside the place stay sharp and where they are. Turn it off when the crumple goes on past the loop.</HelpMark></div>
      {!!s.around?.foldsIn && <p className="hint warn" role="status" data-testid="rebuild-fold">{s.around.foldsIn === 1 ? 'A fold runs' : `${s.around.foldsIn} folds run`} into this place and will end there. Draw past {s.around.foldsIn === 1 ? 'its end' : 'their ends'}, or bring {s.around.foldsIn === 1 ? 'it' : 'them'} back with “Sharpen fold”.</p>}
      <KeptLine />
      <button type="button" className="btn btn-primary btn-main" disabled={off || !drawn} data-testid="rebuild-go" onClick={() => void goRebuild()}><WandSparkles aria-hidden /> Rebuild it</button>
      <button type="button" className="btn" disabled={off} data-testid="rebuild-stop" onClick={() => { back = true; setPlane(null); }}>Cancel</button>
    </>
  );
}

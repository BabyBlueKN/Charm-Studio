/** Two hands that have grown together, beside the view: a click, a look at the colors, and one button. */
import { useState } from 'react';
import { ArrowLeftRight, ChevronDown, ChevronLeft, ChevronRight, Hand, RotateCcw } from 'lucide-react';
import { partHandsDefaults as D } from '@charm-studio/defaults';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Tap } from '../ui/Tap';
import { clearHands, closeHands, handsAgain, otherHand, partThem, setHandsBrush, setHandsBrushMm, useHands } from './hands';
import { closePose, nextPose } from './pose';
import './pose.css';

const MARKS = [['keep', 'Stays'], ['copy', 'Mirror image'], ['made', 'Made new']] as const;

export function HandsPanel() {
  const s = useHands(), [more, setMore] = useState(false), found = !!s.nodeId, { busy, brush } = s;
  const says = busy === 'finding' ? 'Looking for both hands…'
    : busy === 'parting' ? 'Parting the hands. This can take a minute…'
    : !found ? 'Click the hand that lies on top.'
    : brush ? 'Brush over the skin that has the wrong color.'
    : 'The blue hand stays and is made whole. The other arm gets its mirror image.';
  return (
    <section className="panel inspector simple pose" aria-label="Part two hands" data-testid="hands-panel" aria-busy={!!busy}>
      <h2 className="simple-title">Part two hands <HelpMark name="How do I part two hands?">For hands that lie on each other and have grown together. The hand on top stays exactly as it is, and only its palm, which nobody could see, is made new. Of the hand below too much is hidden, so that arm gets the mirror image of the good hand. The arms are turned a little apart, so that the hands are free. After that both arms can be posed.</HelpMark></h2>
      <ol className="pose-steps" aria-label="Steps">
        {['Click', 'Look', 'Part'].map((word, i) => { const on = i === (busy === 'parting' ? 2 : found ? 1 : 0); return <li key={word} aria-current={on ? 'step' : undefined} className={on ? 'on' : ''}>{i + 1}. {word}</li>; })}
      </ol>
      <p className="pose-says" role="status" data-testid="hands-says"><Tap>{says}</Tap></p>
      {s.why && <div className="notice issue issue-warning" role="alert" data-testid="hands-why"><p>{s.why}</p></div>}
      {found && busy !== 'parting' && (
        <>
          <ul className="hands-key" aria-label="Colors">
            {MARKS.map(([id, word]) => (id !== 'made' || s.made || s.painted || more) && <li key={id}><i style={{ background: D.colours[id] }} aria-hidden /> {word}</li>)}
          </ul>
          <button type="button" className="btn" data-testid="hands-other" onClick={otherHand}><ArrowLeftRight aria-hidden /> Keep the other hand</button>
          <button type="button" className="btn btn-small pose-adjust" aria-expanded={more} data-testid="hands-more" onClick={() => { setMore(!more); if (more) setHandsBrush(null); }}>{more ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} Correct the colors</button>
          {more && (
            <>
              <div className="hands-brush" role="group" aria-label="Brush">
                {MARKS.map(([id, word]) => <button key={id} type="button" className={brush === id ? 'btn on' : 'btn'} aria-pressed={brush === id} data-testid={`hands-brush-${id}`} onClick={() => setHandsBrush(brush === id ? null : id)}><i style={{ background: D.colours[id] }} aria-hidden /> {word}</button>)}
              </div>
              {brush && <NumberField label="Brush" value={s.brushMm} min={D.brushMm.least} max={D.brushMm.most} step={0.5} slider={[D.brushMm.least, D.brushMm.most]} testId="hands-brush-size" onSlide={setHandsBrushMm} onCommit={setHandsBrushMm} />}
              {s.painted && <button type="button" className="btn btn-small" data-testid="hands-clear" onClick={clearHands}><RotateCcw aria-hidden /> As it was found</button>}
            </>
          )}
          <button type="button" className="btn" data-testid="hands-again" onClick={handsAgain}><ChevronLeft aria-hidden /> Another place</button>
          <button type="button" className="btn btn-main btn-primary" data-testid="hands-part" onClick={() => void partThem()}><Hand aria-hidden /> Part them</button>
        </>
      )}
      {busy === 'parting' ? <button type="button" className="btn btn-main" data-testid="hands-stop" onClick={closeHands}>Stop</button>
        : !found && <><button type="button" className="btn" data-testid="hands-back" onClick={nextPose}><ChevronLeft aria-hidden /> Back to Pose</button><button type="button" className="btn btn-main" data-testid="hands-close" onClick={closePose}>Close</button></>}
    </section>
  );
}

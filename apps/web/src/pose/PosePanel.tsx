/** Pose, beside the view: the next thing to do, the turn about its own length, and under More how soft the joint is and what goes along. */
import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Hand, Minus, Plus, RotateCcw, Undo2, Wind } from 'lucide-react';
import { poseDefaults as D } from '@charm-studio/defaults';
import { canFree, openFree } from '../split/free';
import { useModel } from '../split/model';
import { useApp } from '../state/app';
import { arrived, designOfModel, useShared } from '../state/sharedModel';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Tap } from '../ui/Tap';
import { goToTile } from '../ui/TileRail';
import { aboutNow, closePose, firstAgain, letGo, movedMm, nextPose, paintDone, setBrush, setBrushMm, setSoft, startHands, straight, takeAlong, turnAbout, usePose, usualNow } from './pose';
import { SEAM, seamOff, useSeam } from './seam';
import { HandsPanel } from './HandsPanel';
import { heldWords, leftWords } from './held';
import './pose.css';

const WHY = {
  apart: 'These two places are on separate pieces that only touch. Click both on the same piece.',
  near: 'These two places are too close together. Click the end that should move further away.',
  failed: 'This place could not be read. Try a place beside it.',
} as const;

/** To the tool that frees an arm from the dress. */
async function freeFirst(): Promise<void> {
  closePose();
  goToTile('ready');
  await arrived();
  if (canFree() && !useModel.getState().busy) return openFree();
  // A large model takes a moment to arrive.
  const stop = setTimeout(() => off(), 60_000), off = useModel.subscribe((s) => { if (canFree(s) && !s.busy) { clearTimeout(stop); off(); openFree(); } });
}

export function PosePanel() { return usePose((s) => s.step === 'hands') ? <HandsPanel /> : <Posing />; }
function Posing() {
  const s = usePose(), [more, setMore] = useState(false), { step, brush } = s, moved = s.turn.some((v) => v !== 0), about = aboutNow(), grown = s.why === 'grown' || s.pulls;
  const soft = Math.round(100 * (s.soft ?? usualNow()));
  const design = useApp((a) => a.project.id), whole = useShared((m) => m.whole), split = useModel((m) => m.now.parts.length > 1) && designOfModel()?.project === design;
  const turned = useSeam((h) => h.turned), seam = useApp((a) => seamOff(a.project, turned));
  const says = s.finding ? 'Looking for what goes along…'
    : step === 'start' ? 'Click where the movement starts, such as the shoulder.'
    : step === 'end' ? 'Now click what should move, such as the hand.'
    : s.making ? 'Making the exact shape…'
    : brush ? (brush > 0 ? 'Brush over what should go along.' : 'Brush over what should stay.')
    : s.stopped === 'through' ? 'It stopped where it touches the rest.'
    : s.stopped === 'fold' ? 'It goes no further here without folding the skin.'
    : moved ? `Moved ${movedMm().toFixed(1)} mm. Drag on, or press Done.` : 'Drag the round handle. What is blue goes along.';
  return (
    <section className="panel inspector simple pose" aria-label="Pose" data-testid="pose-panel" aria-busy={s.finding || s.making}>
      <h2 className="simple-title">Pose <HelpMark name="How do I pose a figure?">Two clicks and a drag: a shoulder and a hand lift an arm, a knee and a foot bend a leg, a neck and the top of the head turn a head. It works for a toe or a lock of hair too. The arrow with the round line turns it about its own length. Undo takes back one drag at a time. By keyboard: turn the figure until the place is in the middle and press Enter; the arrow keys move a handle that is chosen.</HelpMark></h2>
      <ol className="pose-steps" aria-label="Steps">
        {(['start', 'end', 'move'] as const).map((id, i) => <li key={id} aria-current={step === id ? 'step' : undefined} className={step === id ? 'on' : ''}>{i + 1}. {['Start', 'End', 'Drag'][i]}</li>)}
      </ol>
      <p className="pose-says" role="status" data-testid="pose-says"><Tap>{says}</Tap></p>
      {whole ? <p className="hint" data-testid="pose-split">The whole figure is here while you pose. Done cuts it again, the same way.</p> : split && <p className="hint" data-testid="pose-split">This model is split already. A new pose needs a new split; Split asks you first and keeps the one you have.</p>}
      {seam && <div className="notice issue issue-warning" role="alert" data-testid="pose-seam"><p>{SEAM}</p></div>}
      {(s.why || (s.pulls && !moved)) && (
        <div className="notice issue issue-warning" role="alert" data-testid="pose-why">
          <p>{s.why && s.why !== 'grown' ? WHY[s.why] : heldWords(s.held, s.pulls)}</p>
          {grown && !s.held?.limb && <button type="button" className="btn btn-small" data-testid="pose-free" onClick={() => void freeFirst()}><Wind aria-hidden /> Free it first</button>}
          {grown && s.held?.limb && <button type="button" className="btn btn-small" data-testid="pose-part" onClick={startHands}><Hand aria-hidden /> Part two hands</button>}
        </div>
      )}
      {step === 'start' && !(s.why === 'grown' && s.held?.limb) && <button type="button" className="btn" data-testid="pose-hands" onClick={startHands}><Hand aria-hidden /> Part two hands</button>}
      {step === 'move' && s.left && (
        <div className="notice" role="status" data-testid="pose-left">
          <p>{leftWords(s.left)}</p>
          <button type="button" className="btn btn-small" data-testid="pose-take" onClick={takeAlong}><Plus aria-hidden /> {s.left.count === 1 ? 'Take it along' : 'Take them along'}</button>
        </div>
      )}
      {step === 'end' && !s.finding && <button type="button" className="btn" data-testid="pose-first" onClick={firstAgain}><ChevronLeft aria-hidden /> Another start</button>}
      {step === 'move' && (
        <>
          <NumberField label="Turn" description="About its own length, like shaking the head" unit="deg" value={about} min={-D.sizes.mostTurnDeg} max={D.sizes.mostTurnDeg} step={5} slider={[-D.sizes.mostTurnDeg, D.sizes.mostTurnDeg]} testId="pose-turn" onSlide={turnAbout} onCommit={(v) => { turnAbout(v); letGo(); }} />
          <button type="button" className="btn btn-small pose-adjust" aria-expanded={more} data-testid="pose-more" onClick={() => { setMore(!more); if (more) setBrush(null); }}>{more ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} More</button>
          {more && (
            <>
              <NumberField label="Softness" description="How long the bend is: small like an elbow, large like a braid" unit="%" value={soft} min={0} max={100} step={5} slider={[0, 100]} testId="pose-soft" onSlide={(v) => setSoft(v / 100)} onCommit={(v) => { setSoft(v / 100); letGo(); }} />
              <div className="pose-paint" role="group" aria-label="What goes along">
                <button type="button" className={brush === 1 ? 'btn on' : 'btn'} aria-pressed={brush === 1} data-testid="pose-along" onClick={() => setBrush(brush === 1 ? null : 1)}><Plus aria-hidden /> Goes along</button>
                <button type="button" className={brush === -1 ? 'btn on' : 'btn'} aria-pressed={brush === -1} data-testid="pose-stays" onClick={() => setBrush(brush === -1 ? null : -1)}><Minus aria-hidden /> Stays</button>
              </div>
              {brush && <NumberField label="Brush" value={s.brushMm} min={D.brushMm.least} max={D.brushMm.most} step={1} slider={[D.brushMm.least, D.brushMm.most]} testId="pose-brush" onSlide={setBrushMm} onCommit={setBrushMm} />}
              {s.painted && <button type="button" className="btn btn-small" data-testid="pose-unpaint" onClick={() => paintDone(true)}><RotateCcw aria-hidden /> As it was found</button>}
            </>
          )}
          <div className="pose-ends">
            <button type="button" className="btn" disabled={!moved} data-testid="pose-back" onClick={straight}><Undo2 aria-hidden /> As before</button>
            <button type="button" className="btn" data-testid="pose-next" onClick={nextPose}>Another place</button>
          </div>
        </>
      )}
      <button type="button" className={`btn btn-main${step === 'move' ? ' btn-primary' : ''}`} data-testid="pose-done" onClick={closePose}>{step === 'move' ? 'Done' : 'Close'}</button>
    </section>
  );
}

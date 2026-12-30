/** What is around the steps of a 3D model since they are tiles of the 3D Editor (W-82): the head of the open one, what brings a tile by itself, and Paint while nothing can be painted. */
import { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ClipsHelp } from '../clips/ClipsHelp';
import { goToTab } from '../ui/AppTabs';
import { canPaint, openPaint } from './byHand';
import { useInks } from './inkChoice';
import { leaveModel, useModel } from './model';
import { goToStep, SIDE_STEPS, useSide, type SideStep } from './side';
import { Tap } from '../ui/Tap';

/** What was going on when a jump was last looked at. It outlives the model's place on screen: what is still chosen on the way back from Edit or Print does not take over from the tile that was pressed. */
const seen: Partial<Record<SideStep, unknown>> = {};
const useJump = (to: SideStep, what: unknown): void => useEffect(() => {
  if (what && what !== seen[to]) goToStep(to);
  seen[to] = what;
}, [to, what]);
/** What is started or clicked in the view brings its own tile. */
function useJumps(): void {
  const cutting = useModel((s) => !!(s.plane || s.dots || s.dividing || s.choosing || s.mend || s.plan || s.drawing)), readying = useModel((s) => !!(s.base || s.spots)), joint = useModel((s) => s.pegPick);
  useJump('cut', cutting);
  useJump('ready', readying);
  useJump('join', joint);
}

/** Which tile it was before Paint: Done leads back there. */
let before: SideStep = 'ready';
useSide.subscribe((s, was) => { if (s.step === 'paint' && was.step !== 'paint') before = was.step; });

export function TileHead() {
  const step = useSide((s) => s.step), painting = useInks((i) => i.panel), { name, about } = SIDE_STEPS.find((s) => s.id === (painting ? 'paint' : step))!;
  useJumps();
  return (
    <div className="side-top">
      <button type="button" className="icon-btn place-back" onClick={leaveModel} title="Back to the start" aria-label="Back" data-testid="model-back"><ArrowLeft aria-hidden /></button>
      <div className="tile-head"><h2>{name}</h2><p>{about}</p></div>
      {step === 'cut' && !painting && <ClipsHelp />}
    </div>
  );
}

/** The tile Join while there is nothing to join. */
export function JoinWait() {
  const one = useModel((s) => s.phase === 'open' && s.now.parts.length < 2);
  if (!one) return null;
  return <>
    <p className="hint" data-testid="join-why">The model is in one piece. Split it first, then choose here how its parts hold together.</p>
    <button type="button" className="btn btn-main" data-testid="join-split" onClick={() => goToStep('cut')}>Go to Split</button>
  </>;
}

/** The tile Paint. Once the painting is open the step is the one from before, so that Done leads back there. */
export function toPaint(): void {
  goToStep('paint');
  openPaint();
  if (useInks.getState().panel) goToStep(before);
}

/** Opens the painting as soon as the model is there and rests; says why when it has no colours. */
export function PaintWait() {
  const on = useSide((s) => s.step === 'paint' && !s.wish), painting = useInks((i) => i.panel), may = useModel((s) => canPaint(s)), rests = useModel((s) => s.phase === 'open' && !s.busy), coloured = useModel((s) => !!s.info?.coloured), cuts = useModel((s) => s.now.cuts.length > 0);
  useEffect(() => {
    if (!on || painting || !may || !rests) return;
    toPaint();
  }, [on, painting, may, rests]);
  if (may || !rests) return <p className="hint">One moment…</p>;
  if (!coloured) return <>
    <p className="hint" data-testid="paint-why"><Tap>This file has no colours of its own to paint over. Give each part its filament in Edit: click the part, then choose under Colour.</Tap></p>
    <button type="button" className="btn btn-main" data-testid="paint-edit" onClick={() => goToTab('editor')}>{cuts ? 'Go to Edit with the parts' : 'Go to Edit'}</button>
  </>;
  return <>
    <p className="hint" data-testid="paint-why">Repair the model first, then it can be painted.</p>
    <button type="button" className="btn btn-main" onClick={() => goToStep('ready')}>Go to Prepare</button>
  </>;
}

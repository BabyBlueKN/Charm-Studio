/** A ball joint between two parts, so that one of them can be turned (CX-46). Under More options until a print has proven it. */
import { useState } from 'react';
import { CircleDot, Download } from 'lucide-react';
import { ballKeyDefaults } from '@charm-studio/defaults';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { HelpMark, helpLines } from '../ui/HelpMark';
import type { BallMade } from './ballWork';
import { chooseJoints, saveTestPiece } from './model';
import type { BallChoice } from './recipe';

const { sizes, test, tipOpenMm, printIn } = ballKeyDefaults, [LEAST, MOST] = sizes.customMm, TIGHTS = sizes.key.tightsMm;
/** The line of a ball joint in the list. */
export const ballLine = ({ made, ballMm }: Pick<BallMade, 'made' | 'ballMm'>, len: (v: number, d?: number) => string): string => (made ? `Ball joint, ${len(ballMm, 1)}. Not proven yet` : 'No ball joint: it does not fit here');

/** The button that makes one, for a joint that has another connector. */
export function BallButton({ jointKey, disabled }: { jointKey: string; disabled: boolean }) {
  return (
    <div className="simple-line">
      <button type="button" className="btn" disabled={disabled} data-testid="joint-ball" onClick={() => chooseJoints({ [jointKey]: { mode: 'ball' } })}><CircleDot aria-hidden /> Ball joint, can be turned</button>
      <HelpMark name="What is a ball joint?">{helpLines('Try it: not proven yet. No ball joint of ours has been printed so far.', 'The part can be turned and tipped, such as an arm or a head. A loose piece with a ball holds it: glue its peg into the part that turns, and press the ball into the other one.')}</HelpMark>
    </div>
  );
}

export function BallSection({ jointKey, ask, found, name, disabled }: { jointKey: string; ask: BallChoice; /** What came of it; missing while it is worked out. */ found: BallMade | undefined; name: (part: number) => string; disabled: boolean }) {
  const L = useLengths(), [last, setLast] = useState(found?.made ? found.ballMm : undefined), tight = ask.tight ?? Math.floor(TIGHTS.length / 2);
  if (found?.made && found.ballMm !== last) setLast(found.ballMm);
  const choose = (more: Partial<BallChoice>): void => chooseJoints({ [jointKey]: { ...ask, ...more } }), sizeMm = ask.ballMm ?? found?.ballMm ?? last;
  return (
    <div className="eye-choice" data-testid="ball-choice">
      <span className="field-label">Ball joint <b className="tag tag-warn">Try it: not proven yet</b></span>
      <p className="hint" role="status" data-testid="ball-found">{!found ? 'Working it out…' : found.made ? `${found.text}${found.ring ? ` The ring shows how far ${name(found.moves!)} reaches.` : ''}` : found.text}{!!found?.made && <> <HelpMark name="How is it put together?">{helpLines(...found.printing)}</HelpMark></>}</p>
      {found && !found.made && (
        <>
          {found.largest !== undefined && <button type="button" className="btn" disabled={disabled} data-testid="ball-smaller" onClick={() => choose({ ballMm: found.largest! })}>Use {L.len(found.largest, 1)}</button>}
          {found.largest === undefined && <button type="button" className="btn" disabled={disabled} data-testid="ball-pin" onClick={() => chooseJoints({ [jointKey]: { mode: 'pin', count: 1 } })}>Use one round pin</button>}
          {found.largest === undefined && <p className="hint">With one round pin that is not glued, the part turns on the spot, held by friction.</p>}
        </>
      )}
      {sizeMm !== undefined && sizeMm > 0 && (found?.made !== false || found.largest !== undefined) && <NumberField label="Size of the ball" description="A larger ball holds firmer." value={sizeMm} min={LEAST} max={MOST} step={0.5} slider={[LEAST, MOST]} disabled={disabled} testId="ball-size" onCommit={(v) => choose({ ballMm: v })} />}
      {found?.made && (
        <>
          <label className="check"><input type="checkbox" checked={!!ask.tips} disabled={disabled} data-testid="ball-tips" onChange={(e) => { const { tips: _, ...rest } = ask; chooseJoints({ [jointKey]: e.target.checked ? { ...rest, tips: true } : rest }); }} /> Let it tip further <HelpMark name="What does tipping further change?">The seam may open by about {L.len(tipOpenMm, 1)}, so a gap shows round the joint.</HelpMark></label>
          <div className="field"><span className="field-label">How tight, 3 is tightest</span>
            <div className="segmented" role="group" aria-label="How tight the ball sits">
              {TIGHTS.map((_, i) => <button key={i} type="button" className={i === tight ? 'on' : ''} aria-pressed={i === tight} disabled={disabled} data-testid={`ball-tight-${i + 1}`} onClick={() => { if (i !== tight) choose({ tight: i }); }}>{i + 1}</button>)}
            </div>
          </div>
          <div className="simple-line"><button type="button" className="btn" disabled={disabled} data-testid="ball-test" onClick={() => void saveTestPiece({ ball: true })}><Download aria-hidden /> Save the test plate</button><HelpMark what="the test plate">Print it first in {printIn}. It has sockets for balls of {test.ballsMm.join(', ')} mm, small arms, and the loose pieces in three widths. Glue each piece into the arm with the same number, and press it into the socket with that number in front. For each size, the lowest number is the loosest: choose 1, 2 or 3 here by the one that holds best.</HelpMark></div>
        </>
      )}
    </div>
  );
}

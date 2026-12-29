/** What an eye is (under More options of its joint): flat as it was cut, or a ball that is pressed into its socket from the front. */
import { Copy, Download } from 'lucide-react';
import { eyeDefaults } from '@charm-studio/defaults';
import type { EyeAsk, EyeJoint } from '@charm-studio/mesh';
import { useLengths } from '../state/units';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { chooseJoints, saveTestPiece } from './model';
import { isEye, type JointChoice } from './recipe';

type Kind = EyeAsk['eye'];
const KINDS: readonly Kind[] = ['flat', 'fixed', 'turn'];
const NAMES: Record<Kind, string> = { flat: 'Flat', fixed: 'Ball, fixed', turn: 'Ball, can be turned' };
const ABOUT: Record<Kind, string> = {
  flat: 'As it was cut: it follows the face and is glued in.',
  fixed: 'A ball with a flat side at its back. It goes in one way only and always looks the same way.',
  turn: 'A round ball. You can turn it, so that the eye looks to the side.',
};
/** The head cut through from the side, the face to the left, and the eye in it. */
const PICTURES: Record<Kind, { head: string; eye: string; turns?: string }> = {
  flat: { head: 'M14 2h30v36H14Q8 34 8 29l6-3h9V14h-9L8 11Q8 6 14 2z', eye: 'M7 13l7 3h7v8h-7l-7 3Q5 20 7 13z' },
  fixed: { head: 'M14 2h30v36H14Q8 36 11 30A13 13 0 0 0 21 32h11V12h-3A13 13 0 0 0 11 10Q8 4 14 2z', eye: 'M18 9a11 11 0 0 1 8 4h4v14h-4a11 11 0 1 1-8-18z' },
  turn: { head: 'M14 2h30v36H14Q8 36 11 30A13 13 0 1 0 11 10Q8 4 14 2z', eye: 'M18 9a11 11 0 0 1 8 4v14a11 11 0 1 1-8-18z', turns: 'M4 12Q1 20 4 28M4 12l-3 2M4 12l2 3M4 28l-3-2M4 28l2-3' },
};
/** The line of an eye in the list of joints. */
export const eyeLine = ({ asked, made, ballMm }: EyeJoint, len: (v: number, d?: number) => string): string => (!made ? 'Flat, as it was cut' : asked === 'flat' ? 'Flat, with a rounded edge' : `${NAMES[asked]}, ${len(ballMm!, 1)}`);

export function EyeSection({ jointKey, chosen, found, other, disabled }: { jointKey: string; chosen: JointChoice | undefined; /** What came of it; missing while it is worked out. */ found: EyeJoint | undefined; /** The joint of the other eye, when there is one with another choice. */ other: string | null; disabled: boolean }) {
  const L = useLengths(), ask = isEye(chosen) ? chosen : null, kind = ask?.eye ?? 'flat', grips = eyeDefaults.gripShares, tight = ask?.tight ?? Math.floor(grips.length / 2);
  const choose = (eye: Kind, more: Partial<EyeAsk> = {}): void => chooseJoints({ [jointKey]: { mode: 'eye', eye, ...(eye !== 'flat' && ask?.tight !== undefined && { tight: ask.tight }), ...more } });
  return (
    <div className="eye-choice" data-testid="eye-choice">
      <span className="field-label">If this is an eye <HelpMark name="How can an eye be made?">{helpLines('Flat: as it was cut. It follows the face, also with lashes.', 'Ball: for round eyes without lashes. It is pressed in from the front until it snaps behind a thin lip. Seen from the front it looks as before.', 'Every ball gets a socket with a rounded edge.')}</HelpMark></span>
      <div className="connector-pictures three" role="radiogroup" aria-label="How this eye is made" data-testid="eye-kind">
        {KINDS.map((k) => {
          const p = PICTURES[k];
          return (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} aria-description={ABOUT[k]} disabled={disabled} data-testid={`eye-${k}`} onClick={() => { if (kind !== k) { if (k === 'flat') chooseJoints({ [jointKey]: null }); else choose(k); } }}>
              <svg viewBox="0 0 48 40" width="48" height="40" aria-hidden="true"><path className="below" d={p.head} /><path className="peg" d={p.eye} />{p.turns && <path className="turns" d={p.turns} />}</svg>
              <span>{NAMES[k]}</span>
            </button>
          );
        })}
      </div>
      {kind === 'flat' ? (
        <label className="check"><input type="checkbox" checked={!!ask} disabled={disabled} data-testid="eye-rim" onChange={(e) => (e.target.checked ? choose('flat') : chooseJoints({ [jointKey]: null }))} /> Round the edge of the socket ({L.len(eyeDefaults.rimMm, 1)})</label>
      ) : found?.made === false ? null : (
        <>
          <div className="field"><span className="field-label">How tight, 3 is tightest</span>
            <div className="segmented" role="group" aria-label="How tight the ball sits">
              {grips.map((_, i) => <button key={i} type="button" className={i === tight ? 'on' : ''} aria-pressed={i === tight} disabled={disabled} data-testid={`eye-tight-${i + 1}`} onClick={() => { if (i !== tight) choose(kind, { tight: i }); }}>{i + 1}</button>)}
            </div>
          </div>
          <p className="hint">Not tried in print yet. Print the test plate first, and choose the number that holds best.</p>
          <button type="button" className="btn" disabled={disabled} data-testid="eye-test" onClick={() => void saveTestPiece({ eye: kind, ballMm: Math.round(10 * (found?.ballMm ?? eyeDefaults.testBallMm)) / 10 })}><Download aria-hidden /> Save the test plate</button>
        </>
      )}
      {other && <button type="button" className="btn" disabled={disabled} data-testid="eye-other" onClick={() => chooseJoints({ [other]: ask })}><Copy aria-hidden /> Same for the other eye</button>}
    </div>
  );
}

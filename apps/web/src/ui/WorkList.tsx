import { Check } from 'lucide-react';
import { doneSteps, doneWords, passedWords, useSteps } from './workSteps';

/** The steps that are done, with a check mark and how long each took. Nothing while the first one goes on. */
export function WorkSteps({ steps }: { steps: ReturnType<typeof useSteps>['steps'] }) {
  const done = doneSteps(steps);
  return done.length ? (
    <ul className="work-steps" aria-label="Done so far" data-testid="work-steps">
      {done.map((s) => <li key={s.from}><Check aria-hidden /> <span>{doneWords(s.says)}</span> <small>{passedWords(s.to! - s.from)}</small></li>)}
    </ul>
  ) : null;
}
/** The seconds of the step that goes on. Only for the eye: read out each second they would drown the rest. */
export function WorkTime({ steps, now }: ReturnType<typeof useSteps>) {
  const last = steps.at(-1);
  return last && last.to === undefined ? <small className="work-time" aria-hidden data-testid="work-time">{passedWords(now - last.from)}</small> : null;
}

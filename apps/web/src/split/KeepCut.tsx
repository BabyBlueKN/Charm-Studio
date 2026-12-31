/** A plan that is cut only in part: what is still on the figure and why, with a button for just that. What is cut stays (`cutRest`, `walkCut`). */
import { Scissors, Wrench, X } from 'lucide-react';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { cutPlanOf, cutRest, leaveOpen, showOpen, useModel } from './model';
import { openWords, walkCut } from './walk';
import { listed } from './goals';
import './keepCut.css';

export function KeepCut() {
  const s = useModel(), cut = cutPlanOf(s), open = cut?.open ?? [], off = !!s.busy || !!s.finding;
  if (!cut || (!open.length && !cut.rough)) return null;
  const rest = open.filter((o) => o.why === 'stopped' || o.why === 'limit'), broken = open.filter((o) => o.why === 'failed' || o.why === 'tiny'), many = rest.some((o) => o.why === 'limit');
  return (
    <div className="keep-cut" role="group" aria-label="What is not cut yet" data-testid="cut-open">
      <p className="simple-line"><strong>{cut.steps.length} of {cut.steps.length + open.length} cuts are made</strong><HelpMark what="a cut that is not finished">{helpLines('The parts that are cut stay as they are. Go on with the others, or put right the one that did not work.', 'Undo takes all of it back.')}</HelpMark></p>
      {rest.length > 0 && <p className="hint">Still on the figure: {listed(rest.map((o) => o.name))}.{many && ` There would be more than ${cut.plan.most} parts.`}</p>}
      {(rest.length > 0 || cut.rough) && <button type="button" className="btn btn-primary btn-main" disabled={off} data-testid="cut-rest" onClick={() => void cutRest()}><Scissors aria-hidden /> {rest.length === 0 ? 'Make the seams smooth' : rest.length === 1 ? `Cut ${rest[0]!.name} too` : `Cut the other ${rest.length}`}</button>}
      {cut.rough && <p className="hint" data-testid="cut-rough">The seams are still rough. Finish before you cut something else or close the design: after that this button is gone.</p>}
      {broken.length > 0 && (
        <ul>
          {broken.map((o) => (
            <li key={o.id} data-testid="cut-broken">
              <span><button type="button" className="link-btn" disabled={off} title="Show the part it is still on" onClick={() => void showOpen(o.id)}>{o.name}</button><small>{openWords(o)}</small></span>
              <button type="button" className="btn" disabled={off} data-testid="cut-fix" aria-label={`Fix ${o.name}`} title="Put just this part right on the model, then cut it" onClick={() => void walkCut(o.id)}><Wrench aria-hidden /> Fix</button>
              <button type="button" className="icon-btn" disabled={off} data-testid="cut-leave" aria-label={`Leave ${o.name} on the figure`} title="Leave it on the figure" onClick={() => leaveOpen(o.id)}><X size={16} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

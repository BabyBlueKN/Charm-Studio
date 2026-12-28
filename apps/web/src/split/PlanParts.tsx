/** More or fewer parts of a plan by shape and colour, before anything is cut (owner, 2026-12-27). */
import { useRef } from 'react';
import { HelpMark } from '../ui/HelpMark';
import { planLevelsBack, setPlanCount, type PlanState } from './model';

export function PlanParts({ plan, blocked }: { plan: PlanState; blocked: boolean }) {
  const { items, levels, asked } = plan, count = items.filter((i) => i.on).length + 1;
  /** While the slider is dragged: all of that is one step to take back. */
  const move = useRef<object>(undefined);
  if (!levels) return !plan.reopened ? null : (
    <div className="simple-line"><button type="button" className="link-btn" disabled={blocked} data-testid="plan-levels-back" onClick={() => void planLevelsBack()}>More ways to split</button><HelpMark what="More ways to split">This plan was kept with the model. More or fewer parts, By colour and By shape have to be worked out again, which takes as long as planning did. Your parts stay as they are.</HelpMark></div>
  );
  // What is not ticked any more counts neither among the parts nor among those there can be.
  const less = items.filter((i) => !i.on).length - levels.off, least = Math.min(count, levels.least - less), most = Math.max(count, levels.most - less);
  // While dragging the number follows the hand; once the plan has come, it is the number of its parts.
  const shown = asked ?? count, ask = (v: number, drag?: object): void => void setPlanCount(v, drag);
  return (
    <div className="plan-parts" data-testid="plan-parts">
      <div className="touch-area plan-count">
        <button type="button" className="link-btn" disabled={blocked || shown <= least} data-testid="plan-fewer" onClick={() => ask(shown - 1)}>Fewer parts</button>
        <input type="range" className="cut-slider" min={least} max={most} step={1} value={shown} disabled={blocked || least === most} aria-label="Number of parts" aria-valuetext={`${shown} parts`} data-testid="plan-count" onPointerDown={() => { move.current = {}; }} onPointerUp={() => { move.current = undefined; }} onPointerCancel={() => { move.current = undefined; }} onChange={(e) => ask(Number(e.target.value), move.current)} />
        <button type="button" className="link-btn" disabled={blocked || shown >= most} data-testid="plan-more-parts" onClick={() => ask(shown + 1)}>More parts</button>
        <output data-testid="plan-number" aria-hidden>{shown}</output>
        <HelpMark what="More or fewer parts">Fewer parts joins what belongs together most. Parts you renamed, unticked or changed stay as they are. The body counts as one part.</HelpMark>
      </div>
    </div>
  );
}

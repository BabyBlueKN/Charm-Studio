/** Which parts of the plan may come out rough, before anything is cut, with one button that leaves them on (owner, 2026-12-31). */
import { TriangleAlert } from 'lucide-react';
import { HelpMark } from '../ui/HelpMark';
import { hardIn, leaveOn, useHard, useHardParts } from './hardParts';
import { listed } from './magnets';
import type { PlanItem, PlanState } from './model';

export const HARD_WHY = 'It hooks into the parts beside it whichever way it comes off, so its edges may tear.';

export function HardNote({ plan, blocked }: { plan: PlanState; blocked: boolean }) {
  const hard = hardIn(plan.items, useHardParts(plan)).filter((i) => i.on && !i.locked), many = hard.length > 1;
  if (!hard.length) return null;
  return (
    <div className="plan-hard-note" data-testid="plan-hard">
      <p role="status"><TriangleAlert aria-hidden /> <span>May come out rough: {listed(hard.map((i) => i.name || 'a part without a name'))}</span></p>
      <div className="simple-line">
        <button type="button" className="btn" disabled={blocked || plan.asked !== undefined} data-testid="plan-leave-on" onClick={() => leaveOn(plan.items, hard)}>{many ? 'Leave these on' : 'Leave it on'}</button>
        <HelpMark what={many ? 'Leave these on' : 'Leave it on'}>{many ? 'These hook into the parts beside them whichever way they come off, so their edges may tear.' : HARD_WHY} Left on, {many ? 'they are' : 'it is'} printed with the part beside. A part without this mark can still come out rough. Nothing is cut yet. To cut {many ? 'one' : 'it'} off after all, tick it in the list.</HelpMark>
      </div>
    </div>
  );
}
/** The mark in the row of such a part. */
export function HardMark({ plan, item }: { plan: PlanState; item: PlanItem }) {
  const catches = useHard((h) => (h.found?.part === plan.part ? h.found.catches : null));
  return catches && item.on && hardIn([item], catches).length ? <small className="plan-hard-mark" title={HARD_WHY} data-testid="plan-hard-mark"><TriangleAlert aria-hidden /> May come out rough</small> : null;
}

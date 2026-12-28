/** More or fewer parts of a plan by shape and colour, and one part split further, before anything is cut (owner, 2026-12-27). */
import { useState } from 'react';
import { Split, Undo2 } from 'lucide-react';
import { HelpMark } from '../ui/HelpMark';
import { setPlanCount, splitPlanItem, unsplitPlan, useModel, type PlanState } from './model';

export function PlanParts({ plan, blocked }: { plan: PlanState; blocked: boolean }) {
  const { items, levels, unsplit } = plan, count = items.filter((i) => i.on).length + 1, [asked, setAsked] = useState<number | null>(null), [chosen, setChosen] = useState('');
  const finding = useModel((s) => !!s.finding);
  if (!levels) return null;
  // What is not ticked any more counts neither among the parts nor among those there can be.
  const less = items.filter((i) => !i.on).length - levels.off, least = Math.min(count, levels.least - less), most = Math.max(count, levels.most - less);
  // While dragging the number follows the hand; once the plan has come, it is the number of its parts.
  const shown = asked ?? count, ask = (v: number): void => { setAsked(v); void setPlanCount(v).then(() => setAsked(null)); }, at = chosen === 'body' ? -1 : items.findIndex((i) => i.on && i.object === chosen);
  return (
    <div className="plan-parts" data-testid="plan-parts">
      <div className="touch-area plan-count">
        <button type="button" className="link-btn" disabled={blocked || shown <= least} data-testid="plan-fewer" onClick={() => ask(shown - 1)}>Fewer parts</button>
        <input type="range" className="cut-slider" min={least} max={most} step={1} value={shown} disabled={blocked || least === most} aria-label="Number of parts" aria-valuetext={`${shown} parts`} data-testid="plan-count" onChange={(e) => ask(Number(e.target.value))} />
        <button type="button" className="link-btn" disabled={blocked || shown >= most} data-testid="plan-more-parts" onClick={() => ask(shown + 1)}>More parts</button>
        <output data-testid="plan-number" aria-hidden>{shown}</output>
        <HelpMark what="More or fewer parts">Fewer parts joins what belongs together most. Parts you renamed, unticked or changed stay as they are. The body counts as one part.</HelpMark>
      </div>
      <div className="plan-further">
        <select value={at >= 0 || chosen === 'body' ? chosen : ''} disabled={blocked} aria-label="Split this part further" data-testid="plan-further-part" onChange={(e) => setChosen(e.target.value)}>
          <option value="">Split a part further…</option>
          {items.map((i, k) => (i.on && i.object && !i.locked ? <option key={k} value={i.object}>{i.name || `Part ${k + 1}`}</option> : null))}
          <option value="body">The body</option>
        </select>
        <button type="button" className="btn" disabled={blocked || finding || (at < 0 && chosen !== 'body')} data-testid="plan-further" onClick={() => void splitPlanItem(at)}><Split aria-hidden /> Split</button>
        {unsplit && <button type="button" className="icon-btn" disabled={blocked} title="Undo this split" aria-label="Undo this split" data-testid="plan-unsplit" onClick={unsplitPlan}><Undo2 aria-hidden /></button>}
      </div>
    </div>
  );
}

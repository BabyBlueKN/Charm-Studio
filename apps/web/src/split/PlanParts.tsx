/** More or fewer parts of a plan by shape and colour, before anything is cut (owner, 2026-12-27). */
import { useRef, useState } from 'react';
import { HelpMark } from '../ui/HelpMark';
import { listed } from './magnets';
import { askParts, slidOff } from './hardParts';
import { planLevelsBack, type PlanState } from './model';

type Named = { id: string; name: string };
const apart = (plan: PlanState): Named[] => plan.items.filter((i) => i.on).map(({ id, name }) => ({ id, name }));
/** The names of what is in the one list and not in the other. A part that was joined with another keeps its name, one that was renamed its id. */
const without = (these: readonly Named[], others: readonly Named[]): string[] => these.filter((p) => p.name && !others.some((o) => o.id === p.id || o.name === p.name)).map((p) => p.name);
/** As many as can be read at a glance. */
const some = (names: readonly string[]): string => (names.length > 7 ? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more` : listed(names));

export function PlanParts({ plan, blocked }: { plan: PlanState; blocked: boolean }) {
  const { items, levels, asked } = plan, count = items.filter((i) => i.on).length + 1;
  /** While the slider is dragged: all of that is one step to take back. */
  const move = useRef<object>(undefined);
  /** What came off before the slider was moved last, so that it can be said what that changed. */
  const [before, setBefore] = useState<{ was: Named[]; move?: object | undefined } | null>(null);
  if (!levels) return !plan.reopened ? null : (
    <div className="simple-line"><button type="button" className="link-btn" disabled={blocked} data-testid="plan-levels-back" onClick={() => void planLevelsBack()}>More ways to split</button><HelpMark what="More ways to split">This plan was kept with the model. More or fewer parts, By colour and By shape have to be worked out again, which takes as long as planning did. Your parts stay as they are.</HelpMark></div>
  );
  // What is not ticked any more counts neither among the parts nor among those there can be.
  const less = items.filter((i) => !i.on).length - levels.off, least = Math.min(count, levels.least - less), most = Math.max(count, levels.most - less + slidOff(items));
  // While dragging the number follows the hand; once the plan has come, it is the number of its parts.
  const shown = asked ?? count, ask = (v: number, drag?: object): void => { if (!before || !drag || before.move !== drag) setBefore({ was: apart(plan), move: drag }); void askParts(v, drag); };
  const now = apart(plan), come = before ? without(now, before.was) : [], away = before ? without(before.was, now) : [];
  // A part that is still in the list, without its tick, was left on; the others became part of another.
  const left = away.filter((n) => items.some((i) => !i.on && i.name === n)), gone = away.filter((n) => !left.includes(n));
  return (
    <div className="plan-parts" data-testid="plan-parts">
      <div className="plan-how-many"><strong>How many parts?</strong> <output data-testid="plan-number" aria-hidden>{shown}</output><HelpMark what="More or fewer parts">Fewer parts first leaves on those that may come out rough, then joins what belongs together most. Parts you renamed, unticked or changed stay as they are. The body counts as one part.</HelpMark></div>
      <div className="touch-area plan-count">
        <button type="button" className="link-btn" disabled={blocked || shown <= least} data-testid="plan-fewer" onClick={() => ask(shown - 1)}>Fewer parts</button>
        <input type="range" className="cut-slider" min={least} max={most} step={1} value={shown} disabled={blocked || least === most} aria-label="Number of parts" aria-valuetext={`${shown} parts`} data-testid="plan-count" onPointerDown={() => { move.current = {}; }} onPointerUp={() => { move.current = undefined; }} onPointerCancel={() => { move.current = undefined; }} onChange={(e) => ask(Number(e.target.value), move.current)} />
        <button type="button" className="link-btn" disabled={blocked || shown >= most} data-testid="plan-more-parts" onClick={() => ask(shown + 1)}>More parts</button>
      </div>
      <p className="plan-changed" role="status" data-testid="plan-changed">{asked === undefined && [come.length > 0 && `New: ${some(come)}.`, left.length > 0 && `Left on: ${some(left)}.`, gone.length > 0 && `${now.length > before!.was.length ? 'Divided' : 'Joined to another part'}: ${some(gone)}.`].filter(Boolean).join(' ')}</p>
    </div>
  );
}

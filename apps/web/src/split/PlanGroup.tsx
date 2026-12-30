/** Parts of a plan chosen on the model or in the list: several are made one, a group comes apart again, and one part is split further (owner, 2026-12-28). */
import { useEffect, useState } from 'react';
import { CopyCheck, Group, Palette, Shapes, Slash, Spline, Undo2, Ungroup, X } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { HelpMark } from '../ui/HelpMark';
import { colourWord } from './figure';
import { BODY, betweenChosen, canUnsplit, choosePlanItem, choosePlanSeveral, chosenOrWalked, drawPlanLine, findSplits, groupPlanItems, leaveBetween, lightChosen, splitByColour, splitPlanItem, ungroupPlanItem, unsplitPlan, useModel, type PlanState, type SplitFound } from './model';
import { whyMixed } from './PlanColours';
import { follow } from './walk';
import { Tap } from '../ui/Tap';

export function PlanGroup({ plan, blocked }: { plan: PlanState; blocked: boolean }) {
  const { items, levels, asked, line, several } = plan, ids = chosenOrWalked(plan), all = ids.join(), one = ids.length === 1 ? ids[0]! : null, item = items.find((i) => i.id === one), finding = useModel((s) => !!s.finding);
  const [found, setFound] = useState<{ of: PlanState['items']; id: string; got: SplitFound } | null>(null), known = found && found.of === items && found.id === one ? found.got : null, wait = blocked || finding || asked !== undefined, locked = !!item?.locked;
  useEffect(() => { void lightChosen(); }, [items, all]);
  // While the parts of a cut plan are gone over, a part that was divided there is two stops.
  useEffect(() => { if (plan.walk) follow(); }, [items, plan.walk]);
  // What the part can be split into is looked for once it stays chosen for a moment, and nothing else is being worked out.
  const look = !!one && !!levels && !locked && !wait && !line && !known;
  useEffect(() => {
    if (!look || !one) return;
    let here = true;
    const soon = setTimeout(() => void findSplits(one).then((got) => { if (here) setFound({ of: items, id: one, got }); }, () => { if (here) setFound({ of: items, id: one, got: { shape: null, colour: null } }); }), splitterDefaults.planGroup.lookAfterMs);
    return () => { here = false; clearTimeout(soon); };
  }, [look, one, items]);
  const undo = canUnsplit(plan) && !line && <button type="button" className="icon-btn" disabled={blocked || asked !== undefined} title="Undo this split" aria-label="Undo this split" data-testid="plan-unsplit" onClick={unsplitPlan}><Undo2 aria-hidden /></button>;
  const name = one === BODY ? 'The body' : item?.name || 'This part', clear = !plan.walk && <button type="button" className="icon-btn" title="Select nothing" aria-label="Select nothing" data-testid="plan-choose-none" onClick={() => choosePlanItem(null)}><X aria-hidden /></button>;
  const many = !plan.walk && <button type="button" className="icon-btn" aria-pressed={!!several} disabled={blocked} title="Select several" aria-label="Select several" data-testid="plan-several" onClick={() => choosePlanSeveral(!several)}><CopyCheck aria-hidden /></button>;
  if (line) return (
    <div className="plan-group" data-testid="plan-group">
      <div className="plan-group-head"><span role="status" data-testid="plan-line-hint">{line === 'straight' ? 'Drag straight across' : 'Draw a line across'} {name === 'The body' ? 'the body' : name}</span><button type="button" className="btn" data-testid="plan-line-stop" onClick={() => drawPlanLine(null)}>Cancel</button></div>
    </div>
  );
  if (!ids.length) return (
    <div className="plan-group" data-testid="plan-group">
      <div className="plan-group-head"><span role="status"><Tap>{several ? 'Click the parts to group' : 'Click a part to group or split it'}</Tap></span>{undo}{many}
        <HelpMark what="Group and split">Click a part on the model, or its colour in the list. To select several, turn on Select several. With a mouse you can hold Ctrl or Shift instead. Group makes them one part, and Ungroup gives them back as they were. Nothing is cut yet.</HelpMark></div>
    </div>
  );
  const between = one ? null : betweenChosen(plan);
  if (!one) return (
    <div className="plan-group" data-testid="plan-group">
      <div className="plan-group-head"><span role="status" data-testid="plan-chosen">{ids.length} parts selected</span>
        <button type="button" className={between ? 'btn' : 'btn btn-primary'} disabled={wait || !!between} data-testid="plan-make-group" onClick={() => void groupPlanItems()}><Group aria-hidden /> Group</button>{many}{clear}
        <HelpMark name="What does Group do?">{ids.includes(BODY) ? 'With the body selected, the other parts are not cut off. Tick them in the list to cut them off again.' : 'They come out as one piece, with the name and colour of the largest. Parts that do not touch cannot be one piece: you are told which, and what lies between them can go along.'}</HelpMark></div>
      {between && <div className="plan-offer" data-testid="plan-between"><span role="status">{between.words}</span><button type="button" className="btn btn-primary" disabled={wait} data-testid="plan-take-between" onClick={() => void groupPlanItems(between.take)}>Take {between.take.length === 1 ? 'it' : 'them'} too</button><button type="button" className="btn" data-testid="plan-leave-between" onClick={leaveBetween}>No</button></div>}
    </div>
  );
  const colours = known?.colour, stays = colours?.stays.filter((m) => m.why === 'thin' || m.why === 'small' || m.why === 'skin') ?? [], n = (colours?.items.length ?? 0) + (one === BODY ? 1 : 0);
  return (
    <div className="plan-group" data-testid="plan-group">
      <div className="plan-group-head"><span role="status" data-testid="plan-chosen"><strong>{name}</strong></span>
        {item?.group && !plan.walk && <button type="button" className="btn" disabled={wait || locked} data-testid="plan-ungroup" onClick={() => void ungroupPlanItem(item.id)}><Ungroup aria-hidden /> Ungroup</button>}{undo}{many}{clear}
        <HelpMark what="Split this part">Only this part is divided; all others stay as they are. By colour makes each colour a part. By shape follows its natural line. Or draw a line across it, or a straight cut. Nothing is cut yet, and Undo takes each step back.</HelpMark></div>
      {locked ? <p className="hint">It is locked. Unlock it under “Go over the parts” to change it.</p> : (
        <>
          <div className="plan-splits" role="group" aria-label={`Split ${name}`}>
            {colours && colours.items.length > 0 && <button type="button" className="btn" disabled={wait} data-testid="plan-by-colour" onClick={() => void splitByColour(one, colours)}><Palette aria-hidden /> By colour: {n} parts</button>}
            {known?.shape && <button type="button" className="btn" disabled={wait} data-testid="plan-by-shape" onClick={() => void splitPlanItem(items.findIndex((i) => i.id === one), known.shape!)}><Shapes aria-hidden /> By shape: 2 parts</button>}
            <button type="button" className="btn" disabled={wait} data-testid="plan-by-line" onClick={() => drawPlanLine('drawn')}><Spline aria-hidden /> Draw a line</button>
            <button type="button" className="btn" disabled={wait} data-testid="plan-by-straight" onClick={() => drawPlanLine('straight')}><Slash aria-hidden /> Straight cut</button>
          </div>
          {levels && !known && <p className="hint" role="status" data-testid="plan-looking">Looking for its colours and shapes…</p>}
          {colours?.narrow && <p className="hint" data-testid="plan-narrow">By colour gives {colours.narrow.count === 1 ? 'a narrow part' : `${colours.narrow.count} narrow parts`}, from {colours.narrow.mm.toFixed(1)} mm wide. Those may come out rough or break.</p>}
          {stays.length > 0 && <ul className="plan-stays" data-testid="plan-stays">{stays.map((m) => <li key={`${m.why} ${m.rgb.join()}`}><span className="swatch" style={{ background: `rgb(${m.rgb.join()})` }} aria-hidden /><small>{colourWord(m.rgb)} stays on. {whyMixed(m)}.</small></li>)}</ul>}
        </>
      )}
    </div>
  );
}

/** Go over the parts of a plan, one by one, and put right what is wrong on the model itself (`walk.ts`). */
import { useEffect, useRef, type RefObject } from 'react';
import { Brush, Check, ChevronLeft, ChevronRight, CircleMinus, CirclePlus, Lasso, Lock, LockOpen, MousePointerClick, Redo2, Scissors, Spline, TriangleAlert, Undo2 } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { PartsView } from '@charm-studio/render';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { openInPlan } from './cutTool';
import { dropPlan, drawPlanPart, editPlanLine, lockPlanItem, stepPlan, useModel } from './model';
import { quickShown } from './quick';
import { closeWalk, cutAgain, fine, fixDoubt, goBy, itemAt, joinTo, partName, setWalk, sizeClick, slideEdge, useWalk } from './walk';
import { PlanName } from './PlanName';
import { PlanGroup } from './PlanGroup';
import { PlanSize } from './PlanSize';
import { usePlanSizes } from './sizesView';
import { Either } from './ToolFrame';
import { Tap } from '../ui/Tap';

export function WalkPanel({ tints }: { tints: readonly string[] }) {
  const plan = useModel((s) => s.plan)!, blocked = useModel((s) => !!s.busy), w = useWalk(), { edgeRangeMm, brushRangeMm, stepMm } = splitterDefaults.planFix;
  const at = itemAt(plan, plan.walk), item = plan.items[at], stop = w.stops[w.at], doubt = stop?.id === plan.walk ? stop?.doubt : undefined, doubts = w.stops.filter((s) => s.doubt).length, head = useRef<HTMLDivElement>(null), box = usePlanSizes((p) => p.boxes[plan.walk ?? '']);
  useEffect(() => { head.current?.scrollIntoView?.({ block: 'nearest' }); }, []);
  const undo = <button type="button" className="icon-btn" title="Undo" aria-label="Undo the last correction" disabled={blocked || !(plan.back?.length || w.waiting)} data-testid="walk-undo" onClick={() => stepPlan('back')}><Undo2 aria-hidden /></button>, redo = <button type="button" className="icon-btn" title="Redo" aria-label="Redo the correction" disabled={blocked || !plan.forth?.length} data-testid="walk-redo" onClick={() => stepPlan('forth')}><Redo2 aria-hidden /></button>;
  const cancel = plan.cut ? <button type="button" className="btn" disabled={blocked} data-testid="walk-leave" title="Leaves the cut parts as they were" onClick={dropPlan}>Cancel</button> : null;
  // The last part was joined with the body: nothing is left to go over, but that can be taken back, or made so.
  if (!item) return !plan.cut ? null : (
    <div className="walk" data-testid="walk">
      <p role="status" data-testid="walk-empty">Everything is one part now.</p>
      <div className="walk-foot">
        {undo}{redo}{cancel}
        <button type="button" className="btn btn-primary" disabled={blocked || w.waiting > 0} data-testid="walk-recut" onClick={() => void cutAgain()}><Check aria-hidden /> Make it one part</button>
      </div>
    </div>
  );
  const off = blocked || !!item.locked, others = plan.items.filter((i) => i.on && i.object && i.id !== item.id && !i.locked), name = partName(item);
  return (
    <div className="walk" data-testid="walk">
      <div className="walk-head" ref={head}>
        <button type="button" className="icon-btn" aria-label="Previous" title="Previous" data-testid="walk-previous" onClick={() => goBy(-1)}><ChevronLeft aria-hidden /></button>
        <span role="status" data-testid="walk-count">{doubt ? `Place ${w.at + 1} of ${doubts} to look at` : `Part ${w.at + 1 - doubts} of ${w.stops.length - doubts}`}</span>
        <button type="button" className="icon-btn" aria-label="Next" title="Next" data-testid="walk-next" onClick={() => goBy(1)}><ChevronRight aria-hidden /></button>
      </div>
      <div className="walk-name">
        <span className="swatch" style={{ background: tints[at] }} aria-hidden />
        <PlanName item={item} index={at} disabled={blocked} walk />
        <button type="button" className="icon-btn" aria-pressed={!!item.locked} disabled={blocked} title={item.locked ? 'Locked: it stays exactly as it is' : 'Lock this part, so that it stays exactly as it is'} aria-label="Lock this part" data-testid="walk-lock" onClick={() => lockPlanItem(item.id, !item.locked)}>{item.locked ? <Lock aria-hidden /> : <LockOpen aria-hidden />}</button>
      </div>
      {box && <p className="walk-size"><PlanSize box={box} testId="walk-size" /></p>}
      {doubt && (
        <div className="walk-doubt" data-testid="walk-doubt">
          <p><TriangleAlert aria-hidden /> {doubt.words}</p>
          <div className="row-buttons">
            <button type="button" className="btn btn-primary" disabled={off} data-testid="walk-fix" onClick={() => void fixDoubt()}>Fix</button>
            <button type="button" className="btn" disabled={blocked} data-testid="walk-fine" onClick={fine}>Fine as it is</button>
            <button type="button" className="btn" disabled={blocked} data-testid="walk-skip" onClick={() => goBy(1)}>Next</button>
          </div>
        </div>
      )}
      <Either label="What a click or stroke does" value={w.add ? 'add' : 'take'} disabled={off} testId="walk-does" onChoose={(v) => setWalk({ add: v === 'add' })}
        of={[{ value: 'add', name: 'Give', title: 'Skin goes to this part', icon: <CirclePlus aria-hidden /> }, { value: 'take', name: 'Take', title: 'Skin goes to the part beside it', icon: <CircleMinus aria-hidden /> }]} />
      <Either label="How to choose the skin" value={w.way} disabled={off} testId="walk-way" onChoose={(way) => setWalk({ way })}
        of={[{ value: 'brush', name: 'Brush', icon: <Brush aria-hidden /> }, { value: 'click', name: 'Click', icon: <MousePointerClick aria-hidden /> }]} />
      {w.way === 'brush' ? (
        <>
          <NumberField label="Brush size" value={w.brushMm} min={brushRangeMm[0]} max={brushRangeMm[1]} step={0.5} slider={brushRangeMm} disabled={off} testId="walk-brush" onSlide={(brushMm) => setWalk({ brushMm })} onCommit={(brushMm) => setWalk({ brushMm })} />
          <label className="check"><input type="checkbox" checked={w.settle} disabled={off} data-testid="walk-settle" onChange={(e) => setWalk({ settle: e.target.checked })} /> Find the edge <HelpMark what="Find the edge">Paint roughly. When you let go, the edge goes to the groove or the color line beside your stroke. Turn it off to keep exactly what you painted.</HelpMark></label>
        </>
      ) : (
        <label className="touch-area"><span>Area</span><small aria-hidden>Smaller</small>
          <input type="range" className="cut-slider" min={0} max={Math.max(1, (w.click?.of ?? 1) - 1)} step={1} value={w.click?.size ?? 0} disabled={off || !w.click || w.click.of < 2} aria-label="How large the clicked area is" aria-valuetext={w.click ? `${w.click.size + 1} of ${w.click.of}` : 'Click on the model first'} data-testid="walk-area" onChange={(e) => sizeClick(Number(e.target.value))} />
          <small aria-hidden>Larger</small></label>
      )}
      <NumberField label="Edge" description="Moves the whole edge of this part out, or in with a minus." value={w.edge?.mm ?? 0} min={edgeRangeMm[0]} max={edgeRangeMm[1]} step={stepMm} slider={edgeRangeMm} disabled={off} testId="walk-edge" onSlide={slideEdge} onCommit={slideEdge} />
      <div className="walk-tools">
        <button type="button" className="btn" disabled={off || !!item.band} data-testid="walk-line" title="Drag points of its edge" onClick={() => void editPlanLine(at)}><Spline aria-hidden /> Move the edge</button>
        <button type="button" className="btn" disabled={blocked || w.waiting > 0} data-testid="walk-new" title="Click something, and it becomes a part" onClick={(e) => openInPlan(e.detail === 0)}><MousePointerClick aria-hidden /> <Tap>Click a new part</Tap></button>
        <button type="button" className="btn" disabled={blocked} data-testid="walk-own" title="Draw round something, and it becomes a part" onClick={drawPlanPart}><Lasso aria-hidden /> Draw a new part</button>
      </div>
      <label className="field long-choice">
        <span>Join with</span>
        <select value="" disabled={off} data-testid="walk-join" onChange={(e) => { if (e.target.value) void joinTo(e.target.value === 'body' ? null : e.target.value); }}>
          <option value="">Choose…</option>
          <option value="body">The body</option>
          {others.map((i) => <option key={i.id} value={i.id}>{partName(i)}</option>)}
        </select>
      </label>
      {plan.cut && <PlanGroup plan={plan} blocked={blocked || w.waiting > 0} />}
      <div className="walk-foot">
        {undo}{redo}
        <HelpMark name="How do I put a part right?">{`The lit part is ${name}. Give and Take work by brush or by click on the model; drag beside the model, or with the right mouse button, to turn it. ${plan.cut ? 'Cut again cuts only what you changed; all other parts stay exactly as they are.' : 'Nothing is cut yet, and every correction can be undone.'}`}</HelpMark>
        {cancel}
        {plan.cut ? <button type="button" className="btn btn-primary" disabled={blocked || w.waiting > 0} data-testid="walk-recut" title="Only what you changed is cut again" onClick={() => void cutAgain()}>{w.recut && w.of === plan.items ? (w.recut.again ? <><Scissors aria-hidden /> Cut {w.recut.again} again</> : <><Check aria-hidden /> Done</>) : plan.back?.length ? <><Scissors aria-hidden /> Cut again</> : <><Check aria-hidden /> Done</>}</button> :
        <button type="button" className="btn btn-primary" disabled={blocked} data-testid="walk-done" onClick={closeWalk}><Check aria-hidden /> Done</button>}
      </div>
    </div>
  );
}

/** Close to one part, to put it right or to draw on it: then nothing else moves the view. */
export const lookingClose = (): boolean => { const s = useModel.getState(); return !!(s.plan?.walk || s.dots); };
/** What the walk needs of the 3D view: it turns to each part, and takes clicks or the brush. */
export function useWalkView(view: RefObject<PartsView | null>): void {
  const id = useModel((s) => (s.plan?.edit ? undefined : s.plan?.walk)), part = useModel((s) => s.plan?.part), locked = useModel((s) => !!s.plan?.items.find((i) => i.id === s.plan!.walk)?.locked), { stops, at, way, add, brushMm, waiting, look, of } = useWalk(), on = !!id && !locked;
  const doubt = stops[at]?.id === id ? stops[at]?.doubt : undefined, place = doubt?.key ?? id, known = !!look, apart = useModel((s) => !!quickShown(s)), drawn = useModel((s) => (s.dots?.plan?.index === -1 ? s.dots.plan.state.walk : undefined));
  useEffect(() => {
    if (!id || !part || !look || !of) return;
    const p = doubt ?? look.parts[of.findIndex((i) => i.id === id)];
    if (p) view.current?.showSpot(quickShown(useModel.getState()) ? `quick ${id}` : part, p.at, p.way, p.radiusMm);
  }, [place, part, known, apart]); // eslint-disable-line react-hooks/exhaustive-deps -- a correction leaves the view where it is
  // Done, back in the list of the plan: all of the model again, not the last part from close by.
  const going = useModel((s) => !!s.plan?.walk), listed = useModel((s) => !!s.plan && !s.plan.edit && !s.dots), went = useRef(false);
  useEffect(() => { if (went.current && !going && listed) view.current?.fit(); went.current = going; }, [going]); // eslint-disable-line react-hooks/exhaustive-deps -- only as it ends
  // A new part is drawn on the whole model: the view goes along to where the part looked at sits in it.
  useEffect(() => {
    const at = drawn && look?.parts[of?.findIndex((i) => i.id === drawn) ?? -1], whole = useModel.getState().dots?.plan?.state.part;
    if (at && whole) view.current?.showSpot(whole, at.at, at.way, at.radiusMm);
  }, [drawn]); // eslint-disable-line react-hooks/exhaustive-deps -- once, as it begins
  const lining = useModel((s) => !!s.plan?.line), clicks = on && !lining && way === 'click', brushes = on && !lining && way === 'brush';
  useEffect(() => {
    if (!clicks) return;
    const v = view.current;
    v?.setChoosing(true);
    return () => v?.setChoosing(false);
  }, [clicks, view]);
  useEffect(() => {
    if (!brushes) return;
    const v = view.current;
    if (v) v.brushMost = splitterDefaults.heal.strokeMost;
    return () => v?.setBrush(null);
  }, [brushes, view]);
  useEffect(() => { if (brushes) view.current?.setBrush(brushMm, add ? '#1a8f49' : '#c2255c'); }, [brushes, brushMm, add, view]);
  useEffect(() => { if (!waiting) view.current?.endBrush(); }, [waiting, view]);
}

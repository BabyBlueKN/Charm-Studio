/** How the parts are laid on the plate: which way up, for which printer, and whether they fit. */
import { ReadyFirst } from './ReadySection';
import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, Footprints, Layers, Lock, Minus, MousePointerClick, Pencil, Plus, Scissors, TriangleAlert, Undo2, WandSparkles } from 'lucide-react';
import { cradleDefaults, shellWayDefaults, splitterDefaults, standDefaults } from '@charm-studio/defaults';
import { loadCatalog, usePrinting } from '../printing/printing';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { ToPrint } from '../ui/ToPrint';
import { PlanName } from './PlanName';
import { laidThere, noStandYet, BODY, cancelPlanEdit, choosePlanItem, partsChosen, movedWords, changeable, cutPlan, cutPlanOf, dropPlan, editPlanItem, editPlanLine, flatCut, joinKnown, tapersAll, lineCan, keepPlanEdit, lightPlanItem, savesLittle, tickPlan, partNamed, holdsNow, goalOf, laidNow, layOf, setProps, setTilt, needsOurs, oursFor, standsNow, steadyNow, supportNow, tiltNow, planAgain, planGrow, planUndoClick, planJoin, planWhy, plugged, setLay, setPlanItem, setPlanPlug, setStay, showOnPlate, splitByItself, stopDots, stopSplitting, useModel, waysNow, type PlanState, planShort, unfinished } from './model';
import { KeepCut } from './KeepCut';
import { PLUG_DEEP_MM, PLUG_SHARE, withOurs, type PegChoice } from './recipe';
import { ConnectorPictures, JOIN_NAMES, JoinSliders } from './Connectors';
import { PlanGaps, TestGap } from './TestGap';
import { PlanGroup } from './PlanGroup';
import { AssistCutPanel, AssistPanel } from './AssistBox';
import { useAssist } from './assist';
import { assistCutIfOn } from './assistCut';
import { alikeOf, type Alike } from './alike';
import { openInPlan } from './cutTool';
import { hardIn, leftOn, useHardParts } from './hardParts';
import { HardMark, HardNote } from './HardNote';
import { PlanParts } from './PlanParts';
import { PlanColours, WhichParts, useEvery } from './PlanColours';
import { DotsPanel } from './DotsPanel';
import { useSeamDrag } from './seamDrag';
import { WalkPanel } from './WalkPanel';
import { openWalk, walkCut } from './walk';
import type { Steady } from './holding';
import { splitSubject } from '../printing/ownPrint';
import { useLeftOut } from '../printing/printedAlready';
import { braceNotes, domeOptions, gramsOf, HARD_TO_CLEAN, SMALL_KEPT, standsWords, tiltNotes, TOO_SMALL, tooSmallForOurs } from './holdWords';
import type { WayUp } from '@charm-studio/mesh';
import { GOAL_NAMES } from './goals';
import { layVerdict, layWords, touchWords } from './layWords';
import { seamHint, seamOf, seamOptions } from './shellSeam';
import { choosePrinter, fitsHow, plateOf, useSplitPrinter } from './plates';
import { PlanSize } from './PlanSize';
import { usePlanSizes } from './sizesView';
import { Tap } from '../ui/Tap';

const GRAMS_PER_CM3 = standDefaults.filaments[splitterDefaults.filaments.type].gramsPerCm3;
/** Less than this inside a closed room is the rounding of a roof. */
const SHUT_IN_MM3 = 100;

export function PrinterField({ testId }: { testId: string }) {
  const catalog = usePrinting((p) => p.catalog), failed = usePrinting((p) => p.catalogError), printer = useSplitPrinter((p) => p.id);
  useEffect(() => { void loadCatalog(); }, []);
  return (
    <>
      <label className="field long-choice">
        <span>Printer</span>
        <select value={catalog && printer ? printer : ''} disabled={!catalog} data-testid={testId} onChange={(e) => choosePrinter(e.target.value || null)}>
          <option value="">{plateOf(null, null).name}</option>
          {catalog?.printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {failed && <p className="hint">The list of printers could not be loaded.</p>}
    </>
  );
}

/** The colours that tell the parts of a plan apart on the model: as the worker draws them. */
const PLAN_TINTS = ['rgb(230,75,60)', 'rgb(60,140,230)', 'rgb(250,190,40)', 'rgb(90,190,110)', 'rgb(170,100,210)', 'rgb(240,130,190)', 'rgb(60,200,200)', 'rgb(150,110,70)', 'rgb(120,120,240)', 'rgb(200,220,80)'];

export function AutoSection({ most, setMost }: { most: number; setMost: (n: number) => void }) {
  // The line of a finished joint that is moved has its own place: `SeamPanel.tsx`.
  const s = useModel(), every = useEvery((e) => e.on), line = s.dots?.plan?.drag ? undefined : s.dots?.plan, seam = useSeamDrag((d) => d.name !== null), assisting = useAssist((a) => !!a.running), looksAtCut = useAssist((a) => !!a.running?.after), { busy, health, splitting } = s, plan = seam ? null : s.plan, { mostRange } = splitterDefaults.autoSplit;
  if (health && !health.ready) return <Section kind="shape" icon={WandSparkles} title={splitting || plan || line ? 'The plan' : 'Printer and parts'} id="model-auto"><ReadyFirst /></Section>;
  const plate = async () => plateOf(await loadCatalog(), useSplitPrinter.getState().id);
  const go = async (): Promise<void> => splitByItself(most, await plate());
  return (
    <Section kind="shape" icon={WandSparkles} title={splitting || plan || line ? 'The plan' : 'Printer and parts'} id="model-auto" one="cut" force={looksAtCut || !!splitting || !!plan || !!line || unfinished(s)} help={helpLines('Looks at the shape and the colors and plans the parts that print faster and with less support on their own, such as eyes, arms and legs. You see the plan, with a connector for each part, before anything is cut.', 'Planning takes up to a minute or two for a large model. Every cut can be undone, and hidden parts are left alone.', 'Parts, at most: the parts one split or plan makes, here and under “Split off an object”. The parts there are already do not count.')}>
      {looksAtCut ? <AssistCutPanel /> : splitting ? <><button type="button" className="btn" disabled={splitting === 'stopping'} data-testid="auto-stop" onClick={stopSplitting}>{splitting === 'stopping' ? 'Stopping after this part…' : 'Stop'}</button><p className="hint">A large part can take a few minutes. Stop keeps the parts that are ready.</p></> : line ? (
        <>
          <p className="hint" data-testid="plan-line-hint">{line.index < 0 ? <>Draw round what should be <strong>a part of its own</strong>.</> : <>Changing where <strong>{line.state.items[line.index]!.name || 'this part'}</strong> is cut off.</>} Nothing is cut yet.</p>
          {(line.edges ?? 1) > 1 && <button type="button" className="btn" disabled={!!busy || !!s.finding} data-testid="plan-line-next" onClick={() => { const { index, edge = 0, edges = 1 } = line; stopDots(); void editPlanLine(index, (edge + 1) % edges); }}>Another edge of it ({(line.edge ?? 0) + 1} of {line.edges})</button>}
          <DotsPanel />
        </>
      ) : plan ? (
        <PlanList plan={plan} all={s.pegs.all} blocked={!!busy || !!s.finding || assisting} onCut={async () => { const cut = await cutPlan(); if (cut && !cut.stopped) await assistCutIfOn(); }} />
      ) : (
        <>
          <AssistCutPanel />
          <ReadyFirst />
          <PrinterField testId="auto-printer" />
          <WhichParts disabled={!!busy || s.choosing} />
          {!every && <NumberField label="Parts, at most" value={most} min={mostRange[0]} max={mostRange[1]} step={1} unit="" integer disabled={!!busy || s.choosing} testId="auto-most" onCommit={(v) => setMost(v)} />}
          <KeepCut />
          {cutPlanOf(s) && <div className="simple-line"><button type="button" className="btn btn-main" data-testid="walk-cut" onClick={() => void walkCut()}><Footprints aria-hidden /> Go over the parts</button><HelpMark what="Go over the parts">Shows the model whole again with its parts in color, to put right what is wrong. Only the parts you change are cut again; the others stay exactly as they are.</HelpMark></div>}
          <button type="button" className="btn" disabled={!!busy || !health} data-testid="auto-go" onClick={() => void go()}>Only cut it to fit the printer</button>
          {!health && <p className="hint" data-testid="auto-go-why">The model is still being checked…</p>}
        </>
      )}
    </Section>
  );
}

/** A back that leans, for a part that lies flat by itself (owner, 2026-12-27). */
export const SlantChoice = ({ on, disabled, testId, onChange }: { on: boolean; disabled: boolean; testId: string; onChange: (on: boolean) => void }) => (
  <label className="check"><input type="checkbox" checked={on} disabled={disabled} data-testid={testId} onChange={(e) => onChange(e.target.checked)} /> Slanted back: smoother front, takes longer
    <HelpMark what="a slanted back">The part then prints tilted, so fewer layer steps show on its front. Where it would need support that way, its back stays flat. Not print-tested yet.</HelpMark></label>
);
function PlanList({ plan, all, blocked, onCut }: { plan: PlanState; all: PegChoice['all']; blocked: boolean; onCut: () => Promise<void> }) {
  const { items, edit } = plan, on = items.filter((i) => i.on).length, [open, setOpen] = useState<number | null>(null);
  const planSliders = (kind: ReturnType<typeof planJoin>, item: PlanState['items'][number], i: number) => (kind === 'none' || kind === 'filament' ? null : <JoinSliders key={`${i} ${kind}`} of={i} kind={kind} made={null} hand={item.tune ?? {}} disabled={blocked} testId={`plan-${kind}`} />);
  const usual = useModel((m) => m.pegs.gapMm), boxes = usePlanSizes((p) => p.boxes);
  // What is not worth it on its own stands under one line, opened when one of it is taken (CX-68).
  const folded = items.flatMap((i, k) => (savesLittle(i) ? [k] : [])), fold = folded.length > 1, [rest, setRest] = useState(false), showAll = rest || folded.some((k) => items[k]!.on);
  const hard = hardIn(items, useHardParts(plan)), [unfolded, setUnfolded] = useState<readonly string[]>([]);
  let shade = 0;
  const tints = items.map((i) => (i.on && i.object ? PLAN_TINTS[shade++ % PLAN_TINTS.length]! : 'transparent'));
  if (edit) {
    const item = items[edit.index]!;
    return (
      <>
        <p className="hint" data-testid="plan-edit-hint"><Tap>Changing {item.name || 'this part'}. Click on the model to add the thing under the pointer, or click inside it to take that away.</Tap></p>
        <div className="row-buttons">
          <button type="button" className="btn" disabled={blocked || !edit.ops.length} data-testid="plan-smaller" onClick={() => void planGrow(-1)}><Minus aria-hidden /> Smaller</button>
          <button type="button" className="btn" disabled={blocked || !edit.ops.length} data-testid="plan-larger" onClick={() => void planGrow(1)}><Plus aria-hidden /> Larger</button>
          <button type="button" className="btn" disabled={blocked || !edit.ops.length} data-testid="plan-undo-click" onClick={() => void planUndoClick()}><Undo2 aria-hidden /> Undo click</button>
        </div>
        <button type="button" className="btn btn-primary btn-main" disabled={blocked} data-testid="plan-keep" onClick={() => void keepPlanEdit()}>Keep this change</button>
        <button type="button" className="btn" disabled={blocked} onClick={() => cancelPlanEdit()}>Cancel</button>
      </>
    );
  }
  if (plan.walk || plan.cut) return <WalkPanel tints={tints} />;
  const tapers = tapersAll(plan, all), locks = items.filter((i) => i.locked && i.on).length, point = (i: number | null): void => { lightPlanItem(i); usePlanSizes.setState({ at: i === null ? null : items[i]!.id }); };
  const chosen = partsChosen(plan), pick = (id: string, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): void => { const more = e.ctrlKey || e.metaKey || e.shiftKey; choosePlanItem(!more && !plan.several && chosen.length === 1 && chosen[0] === id ? null : id, more); };
  const row = (item: PlanState['items'][number], i: number) => { const held = blocked || !!item.locked; return (
    <li key={i} data-testid="plan-item" className={chosen.includes(item.id) ? 'chosen' : undefined} onPointerEnter={() => point(i)} onPointerLeave={() => point(null)} onFocus={() => point(i)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) point(null); }}>
      <label className="plan-take">
        <input type="checkbox" checked={item.on} disabled={held} aria-label={`Cut off ${item.name || `part ${i + 1}`}`} onChange={(e) => setPlanItem(i, { on: e.target.checked })} />
      </label>
      <button type="button" className="plan-pick" aria-pressed={chosen.includes(item.id)} disabled={blocked || !item.on || !item.object} title={`Select ${item.name || `part ${i + 1}`}`} aria-label={`Select ${item.name || `part ${i + 1}`}`} data-testid="plan-pick" onClick={(e) => pick(item.id, e)}><span className="swatch" style={{ background: tints[i] }} aria-hidden /></button>
      <span className="plan-what">
        {item.kind === 'plane' ? <strong className="plan-name">{item.name}</strong> : <PlanName item={item} index={i} disabled={blocked} />}
        {/* Short lines: what it saves is behind the "?" beside it. */}
        {boxes[item.id] && <small><PlanSize box={boxes[item.id]!} about={false} /></small>}
        {item.group ? <small data-testid="plan-group-of">{item.group.was.length} parts in one</small> : planShort(item) && <small>{planShort(item)}</small>}
        <HardMark plan={plan} item={item} />
      </span>
      <HelpMark name={`Why is ${item.name || `part ${i + 1}`} ${item.chosen ? 'a part of its own' : 'left out'}?`}>{planWhy(item)}</HelpMark>
      <button type="button" className={`btn plan-join${joinKnown(item) || tapers || item.band ? '' : ' best'}`} disabled={blocked || !item.on || !!item.band} aria-expanded={open === i && item.on && !item.band} aria-label={`Connector for ${item.name || `part ${i + 1}`}: ${item.band ? 'None' : tapers && item.on ? JOIN_NAMES.taper : joinKnown(item) ? JOIN_NAMES[planJoin(item, all)] : 'Best for this part, picked for you'}`} data-testid="plan-connector" onClick={() => setOpen(open === i ? null : i)}>{item.band ? 'None' : tapers && item.on ? JOIN_NAMES.taper : joinKnown(item) ? JOIN_NAMES[planJoin(item, all)] : 'Best for this part'} <ChevronDown aria-hidden /></button>
      <button type="button" className="icon-btn" disabled={held || !(changeable(item) || lineCan(item))} title={item.locked ? 'Locked: unlock it under “Go over the parts” to change it' : lineCan(item) ? 'Change its cut line with dots' : item.kind === 'plane' ? 'A straight cut goes where its plane is' : 'Change it'} aria-label={`Change ${item.name || `part ${i + 1}`}`} data-testid="plan-adjust" onClick={() => { if (lineCan(item)) return void editPlanLine(i); try { editPlanItem(i); } catch { /* another part is being changed: its buttons say so */ } }}><Pencil size={16} /></button>
      {open === i && item.on && !item.band && (
        <div className="plan-joint" data-testid="plan-joint">
          <ConnectorPictures value={tapers ? 'taper' : joinKnown(item) ? planJoin(item, all) : null} disabled={held} label={`Connector for ${item.name || `part ${i + 1}`}`} testId="plan-kind" onChoose={(connector) => setPlanItem(i, { connector, tune: {} })} />
          {!flatCut(item) && (item.connector !== 'auto' ? <button type="button" className="link-btn" disabled={held} data-testid="plan-kind-auto" onClick={() => setPlanItem(i, { connector: 'auto', tune: {} })}>Pick it for me</button> : !joinKnown(item) && !tapers && <p className="hint" data-testid="plan-kind-picked">Picked for you, or choose one.</p>)}
          {flatCut(item) ? planSliders(planJoin(item, all), item, i) : planJoin(item, all) === 'taper' ? <TestGap of={i} kind="taper" value={item.tune?.taper?.gapMm ?? usual} usual={usual} disabled={held} onChoose={(v) => setPlanItem(i, { tune: v === null ? {} : { taper: { gapMm: v } } })} />
            : planJoin(item, all) === 'peg' && <TestGap of={i} kind="peg" value={item.tune?.gapMm ?? usual} usual={usual} disabled={held} onChoose={(v) => setPlanItem(i, { tune: v === null ? {} : { gapMm: v } })} />}
          {plugged(item) && !plan.plug && (
            <details className="more-options">
              <summary data-testid="plan-more">More options</summary>
              <SlantChoice on={!!item.slant} disabled={held} testId="plan-slant" onChange={(slant) => setPlanItem(i, { slant })} />
            </details>
          )}
          {seamOf(item) && (
            <details className="more-options">
              <summary data-testid="plan-more">More options</summary>
              <div role="radiogroup" aria-label={`Where the seam of ${item.name || `part ${i + 1}`} lies`} className="seam-choice" data-testid="plan-seam">
                {seamOptions(item).map((o) => (
                  <label key={o.seam} className={`strategy ${seamOf(item) === o.seam ? 'on' : ''}`}><input type="radio" name={`plan-seam-${i}`} checked={seamOf(item) === o.seam} disabled={held} data-testid={`plan-seam-${o.seam}`} onChange={() => setPlanItem(i, { shellSeam: o.seam })} />
                    <span><strong>{o.name}</strong><span className="hint block">{seamHint(o)}</span></span></label>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </li>
  ); };
  // What looks alike has one line, which opens to its pieces; one that is chosen on the model is shown.
  const together = alikeOf(items, boxes, (k) => (fold && folded.includes(k)) || hard.includes(items[k]!));
  const lines = (item: PlanState['items'][number], i: number) => {
    const all = together.find((a) => a.at.includes(i));
    if (!all) return row(item, i);
    if (all.at[0] !== i) return null;
    const shown = unfolded.includes(all.name) || all.at.some((k) => k === open || chosen.includes(items[k]!.id));
    return <Fragment key={i}>{alikeLine(all, shown)}{shown && all.at.map((k) => row(items[k]!, k))}</Fragment>;
  };
  const every = all;
  const alikeLine = (all: Alike, shown: boolean) => {
    const its = all.at.map((k) => items[k]!), taken = its.filter((q) => q.on).length, joins = new Set(its.filter((q) => q.on).map((q) => (q.band ? 'None' : joinKnown(q) ? JOIN_NAMES[planJoin(q, every)] : 'Best for each')));
    return (
      <li className="plan-alike" data-testid="plan-alike">
        <label className="plan-take"><input type="checkbox" checked={taken > 0} ref={(e) => { if (e) e.indeterminate = taken > 0 && taken < its.length; }} disabled={blocked} aria-label={`Cut off ${all.name}`} onChange={() => tickPlan(taken < its.length ? items.map((q) => (its.includes(q) ? { ...q, on: true } : q)) : leftOn(items, its))} /></label>
        <button type="button" className="btn" aria-expanded={shown} data-testid="plan-alike-open" onClick={() => setUnfolded(shown ? unfolded.filter((n) => n !== all.name) : [...unfolded, all.name])}>
          <span className="swatches" aria-hidden>{all.at.slice(0, 3).map((k) => <span key={k} className="swatch" style={{ background: tints[k] }} />)}</span>
          <span className="plan-what">{all.name}<small>{taken < its.length ? `${taken} of them cut off` : joins.size === 1 ? [...joins][0] : 'Held in different ways'}</small></span><ChevronDown aria-hidden />
        </button>
      </li>
    );
  };
  return (
    <>
      <p className="hint" data-testid="plan-hint">{items.some((i) => i.chosen) ? 'The ticked parts would print better on their own.' : 'None of these pays on its own, but you can take any.'}{plan.smoothed ? ` ${plan.smoothed} rough ${plan.smoothed === 1 ? 'place was' : 'places were'} made smooth first${movedWords(plan.smoothedMm ?? 0)}.` : ''}{plan.stayed ? ` ${plan.stayed} rough ${plan.stayed === 1 ? 'place' : 'places'} stayed as ${plan.stayed === 1 ? 'it was' : 'they were'}: smoothing would have changed the shape there.` : ''}</p>
      <AssistPanel plan={plan} blocked={blocked} />
      <PlanParts plan={plan} blocked={blocked} />
      <HardNote plan={plan} blocked={blocked} />
      <PlanGroup plan={plan} blocked={blocked} />
      {plan.every && <PlanColours plan={plan} blocked={blocked} />}
      <div className="simple-line"><button type="button" className="btn btn-main" disabled={blocked || !items.some((i) => i.on && i.object)} data-testid="plan-walk" onClick={() => void openWalk()}><Footprints aria-hidden /> Go over the parts</button><HelpMark what="Go over the parts">Shows each part close up, those that may be wrong first. Put them right with a brush, a click or a slider, before anything is cut.</HelpMark></div>
      <button type="button" className="btn plan-new" disabled={blocked || !!plan.line} title="Click something, and it becomes a part" data-testid="plan-new" onClick={(e) => openInPlan(e.detail === 0)}><MousePointerClick aria-hidden /> <Tap>Click a new part</Tap></button>
      <ul className="choice-list plan-list" data-testid="plan-list">
        {items.map((item, i) => (fold && folded.includes(i) ? null : lines(item, i)))}
        {fold && <li className="plan-rest"><button type="button" className="btn" aria-expanded={showAll} disabled={folded.some((k) => items[k]!.on)} data-testid="plan-rest" onClick={() => setRest(!rest)}><ChevronDown aria-hidden /> {folded.length} {folded.every((k) => items[k]!.kind === 'colour') ? 'small ones' : 'more, worth little'}</button><HelpMark name="Why are these apart?">Taking them off saves little: each costs a seam and a part to glue. They stay in one piece with what they lie on, in their own color. Tick any you want off all the same.</HelpMark></li>}
        {fold && showAll && folded.map((i) => row(items[i]!, i))}
        {on > 0 && <li className={`plan-body${chosen.includes(BODY) ? ' chosen' : ''}`} data-testid="plan-body"><button type="button" className="plan-pick" aria-pressed={chosen.includes(BODY)} disabled={blocked} title="Select the body" aria-label="Select the body" data-testid="plan-pick-body" onClick={(e) => pick(BODY, e)}><span className="swatch" aria-hidden /></button><span className="plan-what">The body, with all that stays on it</span></li>}
      </ul>
      {items.some(plugged) && (
        <details className="more-options">
          <summary data-testid="plan-plug-more">Eyes and mouths</summary>
          <p className="hint" data-testid="plan-plug-hint">{plan.plug ? 'They get a rounded back that slides in and is glued.' : 'They get a deep flat back to print on.'} <HelpMark name="What do these change?">With a width or depth of your own they get a rounded back that slides in, not the flat one. Where there is less room, it gets wider or shorter.</HelpMark></p>
          <NumberField label="Width of the back" description="Compared with the eye or mouth it belongs to." value={Math.round(100 * (plan.plug?.share ?? splitterDefaults.inlayPlug.shares[0]!))} min={100 * PLUG_SHARE[0]} max={100 * PLUG_SHARE[1]} step={5} unit="%" integer disabled={blocked} testId="plan-plug-width" onCommit={(v) => setPlanPlug({ share: v / 100 })} />
          <NumberField label="Depth of the back" value={plan.plug?.deepMm ?? splitterDefaults.inlayPlug.deepsMm[0]!} min={PLUG_DEEP_MM[0]} max={PLUG_DEEP_MM[1]} step={0.1} disabled={blocked} testId="plan-plug-depth" onCommit={(v) => setPlanPlug({ deepMm: v })} />
        </details>
      )}
      <PlanGaps on={!!plan.gaps} tapers={tapers} usual={usual} kinds={[...new Set(items.filter((i) => i.on).map((i) => planJoin(i, all)))]} disabled={blocked} />
      {plan.straight && <p className="hint">The model is also too big for the printer. After these, use Cut straight to fit the printer.</p>}
      {locks > 0 && <button type="button" className="btn" disabled={blocked} data-testid="plan-again" title="Locked parts stay exactly as they are" onClick={() => void planAgain()}><Lock aria-hidden /> Plan again, but keep {locks === 1 ? 'the locked part' : `${locks} locked parts`}</button>}
      {/* It stays in view over the list. A click just above it, on a row that is half under it, does nothing: it never cuts. */}
      <div className="main-foot" data-testid="plan-foot">
        <button type="button" className="btn btn-primary btn-main" disabled={blocked || !on || plan.asked !== undefined} data-testid="plan-cut" onClick={() => void onCut()}><Scissors aria-hidden /> Cut it</button>
      </div>
      <button type="button" className="btn" disabled={blocked} data-testid="plan-cancel" onClick={dropPlan}>Cancel</button>
    </>
  );
}

/** How a dome is printed (CX-58): standing with a brace, tilted with its own support, or the usual way. Nothing for a part that is no dome. */
function TiltChoice({ of, name, small }: { of: string; name: string; small: boolean }) {
  const s = useModel(), { busy, holding } = s, has = holdsNow(s)[of], way = !goalOf(s, of) && s.lay.tilt?.[of], used = tiltNow(s, of), t = way === 'brace' ? has?.brace : has?.tilt;
  if (!t || way === 'best') return way ? <small className="tilt-wait" role="status" data-testid="tilt-wait">{holding.includes(of) && <span className="spinner" aria-hidden />} Looking for the best way up for it… This can take a minute, and you can go on meanwhile.</small> : null;
  if (way && t.problem) return <><small className="warn" role="alert" data-testid="tilt-problem">{way === 'brace' ? 'Its brace' : 'Its own support'} could not be worked out: {t.problem}</small><button type="button" className="btn" disabled={!!busy} data-testid="tilt-drop" onClick={() => setTilt(of, false)}>Print it the usual way</button></>;
  // Offered when all its ways are known, so that none changes under the hand.
  if (!way && t.dome && !has?.brace) return null;
  const not = way && !t.worth ? <small data-testid="tilt-not">{t.words} It lies the usual way up.</small> : null;
  // Not offered for a small part; one that has it can still be given back the usual way.
  if (!way && small) return null;
  const options = domeOptions(has ?? {}, used?.kind ?? 'usual', shellWayDefaults.tiltDeg);
  if (!options.length) return not;
  return (
    <>
      {not}
      <div role="radiogroup" aria-label={`How to print ${name}`} className="tilt-choice" data-testid="tilt-choice">
        {options.map(({ kind, name: title, hint: about }) => { const hint = kind === 'usual' ? about : `${about} ${HARD_TO_CLEAN}`; return (
          <label key={kind} className={`strategy ${(used?.kind ?? 'usual') === kind ? 'on' : ''}`}><input type="radio" name={`tilt-${of}`} checked={(used?.kind ?? 'usual') === kind} disabled={!!busy} data-testid={kind === 'brace' ? 'tilt-brace' : kind === 'tilt' ? 'tilt-own' : 'tilt-usual'} onChange={() => setTilt(of, kind === 'brace' ? kind : kind === 'tilt')} />
            <span><strong>{title}</strong><span className="hint block">{hint}</span></span></label>
        ); })}
      </div>
      {used && <small data-testid="tilt-notes">{(used.kind === 'brace' ? braceNotes(used) : tiltNotes(used)).join(' ')}</small>}
    </>
  );
}

export function PrintSection() {
  const L = useLengths(), s = useModel(), { lay, now, busy, health, onPlate, wayProblem } = s, catalog = usePrinting((p) => p.catalog), printer = useSplitPrinter((p) => p.id), aside = useLeftOut(splitSubject(s.id));
  if (health && !health.ready) return null;
  const plate = plateOf(catalog, printer), ways = waysNow(s), list = ways ? now.parts.flatMap((p) => {
    const w = ways.parts[p.key];
    if (!w) return [];
    const goal = goalOf(s, p.key), laid = laidNow(s, p.key), stays = !goal && lay.stay.includes(p.key), turns = w.best.down !== w.now.down && w.best.down.some((v, k) => Math.abs(v - w.now.down[k]!) > 1e-6), tilt = tiltNow(s, p.key), steady = steadyNow(s, p.key), stands = standsNow(s, p.key), size = layOf(s, p.key)!.size;
    const used: Pick<WayUp, 'supportMm3' | 'touchedMm2' | 'skinTouchedMm2' | 'shutInMm3'> = tilt ? { supportMm3: ((tilt.grams ?? 0) / GRAMS_PER_CM3) * 1000, touchedMm2: (tilt.hiddenMm2 ?? 0) + tilt.shows.marksMm2, skinTouchedMm2: tilt.shows.marksMm2, shutInMm3: 0 } : laid?.what === 'own' ? { supportMm3: (laid.grams / GRAMS_PER_CM3) * 1000, touchedMm2: laid.cost.marksMm2, skinTouchedMm2: laid.cost.marksMm2, shutInMm3: 0 } : steady?.way ?? laid?.lies.way ?? (turns && !stays ? w.best : w.now), turned = laid ? used : steady?.what === 'turn' || steady?.what === 'brim' || steady?.what === 'prop' ? steady.way! : w.best;
    // Turned so that it stands counts as turned too, and what was left as it stands can be turned again.
    const moved = [steady?.down, laid?.lies.down].some((d) => d?.some((v, k) => Math.abs(v - w.now.down[k]!) > 1e-3));
    return [{ key: p.key, goal, name: now.parts.length > 1 ? partNamed(s, p) : 'The model', stays, turns: turns || moved || stays, tilt, stands, noStand: noStandYet(s, p.key), own: !!supportNow(s, p.key), may: oursFor(s, p.key), small: tooSmallForOurs(p), used, before: w.now, after: stays ? w.best : turned, size, fits: fitsHow(size, plate) !== null }];
  }) : [];
  const all = (of: 'before' | 'used') => list.reduce((n, p) => ({ supportMm3: n.supportMm3 + p[of].supportMm3, touchedMm2: n.touchedMm2 + p[of].touchedMm2, skinTouchedMm2: n.skinTouchedMm2 + p[of].skinTouchedMm2 }), { supportMm3: 0, touchedMm2: 0, skinTouchedMm2: 0 }), big = list.filter((p) => !p.fits);
  const ours = withOurs(lay.props), needy = list.filter((p) => p.stands?.lay && p.stands.what !== 'own' && (p.may || !needsOurs(p.stands))), wobbly = list.filter((p) => p.stands?.what === 'prop'), propsMade = list.filter((p) => p.own && !p.tilt && p.stands?.what !== 'own'), holds = (h: Pick<Steady, 'what'>, may: boolean): boolean => may || (!!lay.props && !needsOurs(h)), propGrams = propsMade.reduce((n, p) => n + p.stands!.grams, 0);
  return (
    <Section kind="shape" icon={Layers} title="On the plate" id="model-print" one="save" defaultOpen={false} hint={lay.on ? 'Turned the best way up' : laidThere(s) && !aside.stand ? 'Turned on Plates' : 'As they are'} help={helpLines(`Turning looks at every way ${now.parts.length > 1 ? 'a part' : 'the model'} can lie on the plate. It takes the one that needs least support, unless another leaves clearly fewer marks where they show. Files are then saved already turned.`, `The support is an estimate: it counts the space under surfaces that lean over more than ${splitterDefaults.layWay.overhangDeg}°. Your printing program makes the supports and may need more or less.`)}>
      <label className="check"><input type="checkbox" checked={lay.on} disabled={!!busy || !health} data-testid="lay-on" onChange={(e) => setLay(e.target.checked)} /> Turn {now.parts.length > 1 ? 'each part' : 'the model'} the best way up</label>
      {lay.on && (
        <>
          <PrinterField testId="lay-printer" />
          <p className="lay-verdict" role="status" data-testid="lay-verdict">{wayProblem ?? (!ways ? 'Looking for the best way up…' : layVerdict(all('before'), all('used')))}</p>
          {big.length > 0 && <p className="model-warning" role="alert" data-testid="lay-big"><TriangleAlert aria-hidden /> {big.map((p) => p.name).join(', ')} {big.length === 1 ? 'is' : 'are'} too big for this printer ({L.size([plate.widthMm, plate.depthMm, plate.heightMm], 0)}). Cut {big.length === 1 ? 'it' : 'them'} into more parts.</p>}
          {ways && (
            <>
              <button type="button" className={`btn${onPlate ? ' on' : ''}`} aria-pressed={onPlate} disabled={!!busy} data-testid="lay-show" onClick={() => showOnPlate(!onPlate)}><Layers aria-hidden /> {onPlate ? 'Back to the model' : 'Show on the plate'}</button>
              {(needy.length > 0 || wobbly.length > 0) && (
                <>
                  <label className="check"><input type="checkbox" checked={!!lay.props} disabled={!!busy} data-testid="props-on" onChange={(e) => setProps(e.target.checked && 'steady')} /> Keep parts from falling over</label>
                  {needy.length > 0 && <p className="hint" data-testid="props-hint">{lay.props ? `${needy.length === 1 ? 'One part gets' : `${needy.length} parts get`} help: another side to lie on, a brim${ours ? ', or small props that you break off' : ''}.${propsMade.length ? ` The props take ${gramsOf(propGrams)} of filament.` : ''}` : `${needy.length === 1 ? 'One part may' : `${needy.length} parts may`} not stand while ${needy.length === 1 ? 'it prints' : 'they print'}. Switched on, they get another side to lie on, or a brim.`} An estimate that no print has tested.</p>}
                  {(ours || wobbly.length > 0) && <label className="check"><input type="checkbox" checked={ours} disabled={!!busy} data-testid="props-ours" onChange={(e) => setProps(e.target.checked ? 'large' : 'steady')} /> Also with small props of our own</label>}
                  {(ours || wobbly.length > 0) && <p className="hint" data-testid="props-hard">{HARD_TO_CLEAN} {`Not for parts of ${L.len(cradleDefaults.smallMm, 0)} or less.`}</p>}
                </>
              )}
              <ul className="lay-list">
                {list.map((p) => (
                  <li key={p.key} data-testid="lay-part">
                    <div>
                      <strong>{p.name}</strong>
                      {p.goal && <small data-testid="lay-goal">Laid for “{GOAL_NAMES[p.goal]}”, as chosen in Print. What you choose here goes before that.</small>}
                      <small>{p.tilt ? `${p.tilt.kind === 'brace' ? 'Standing up, with a brace' : `Tilted ${shellWayDefaults.tiltDeg}°, with its own support`}: ${gramsOf(p.tilt.grams ?? 0)} of filament to break off and throw away.` : layWords(p.before, p.after, p.turns, p.stays)}</small>
                      {!p.tilt && touchWords(p.used) && <small data-testid="lay-marks">{touchWords(p.used)}</small>}
                      <small>{L.size(p.size, 0)}{p.fits ? '' : ', too big'}</small>
                      {p.used.shutInMm3 > SHUT_IN_MM3 && <small className="warn">This way its hollow inside needs support that cannot be taken out.</small>}
                      {p.noStand === 'checking' && <small role="status" data-testid="stands-wait">{s.holding.includes(p.key) && <span className="spinner" aria-hidden />} Checking whether it stands while it prints…</small>}
                      {p.noStand === 'left' && <small data-testid="stands-left">Left as it is. Nothing holds it until you choose something for it.</small>}
                      {p.stands && (p.stands.problem ? <small className="warn" data-testid="stands">Whether it stands while it prints could not be worked out: {p.stands.problem}</small> : <small className={p.stands.what === 'none' || (!holds(p.stands, p.may) && p.stands.what !== 'nothing' && p.stands.what !== 'own') ? 'warn' : undefined} data-testid="stands">{standsWords(p.stands, holds(p.stands, p.may), L.len)}{ours && !p.may && needsOurs(p.stands) ? ` ${TOO_SMALL}` : ''}</small>)}
                      {p.small && p.own && <small className="warn" data-testid="small-kept">{SMALL_KEPT}</small>}
                      <TiltChoice of={p.key} name={p.name} small={p.small} />
                    </div>
                    {p.turns && !p.tilt && <button type="button" className="btn" disabled={!!busy} aria-label={p.stays ? `Turn ${p.name}` : `Leave ${p.name} as it stands`} data-testid="lay-turn" onClick={() => setStay(p.key, !p.stays)}>{p.stays ? 'Turn it' : 'Leave it'}</button>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {list.some((p) => p.own) && <p className="hint" data-testid="own-support-key"><span className="own-support" style={{ background: splitterDefaults.plates.supportColour }} aria-hidden /> On the plate, support that is broken off after printing has this color. In the file it has the filament of its part.</p>}
          <ToPrint />
        </>
      )}
    </Section>
  );
}

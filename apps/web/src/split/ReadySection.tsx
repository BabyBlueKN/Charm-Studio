/** Get your model ready (CX-62): the first step in the 3D Splitter. One button does what the model needs; under it one for each job. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownToLine, Bandage, CircleCheck, Eraser, Eye, EyeOff, Feather, Move3d, Paintbrush, Palette, Sparkles, SquareDashedMousePointer, Trash2, TriangleAlert, WandSparkles, Waves, Wind, type LucideIcon } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { MeshIssueKind } from '@charm-studio/mesh';
import type { PartShape } from '@charm-studio/render';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { KeptLine } from './KeptLine';
import { checkedNow, drawAround, enhanceModel, makeBase, partNamed, selectedPart, setBase, setPlane, setSpotSize, setSpotStops, showMarks, smoothModel, startBase, startSpots, uncut, useModel } from './model';
import { lookNow, modelBefore, readyAll, readyNear, readyOne, showBefore, showWhere, useReady } from './ready';
import { RebuildPanel, RebuildStart } from './RebuildPanel';
import { useRebuilt } from './rebuilt';
import { useEven } from './even';
import { EvenPanel, EvenStart } from './EvenPanel';
import { useSculpt } from './sculpt';
import { SculptPanel, SculptStart } from './SculptPanel';
import { canTouch, lookAtTaken, useTouch } from './touch';
import { TouchPanel, TouchStart } from './TouchPanel';
import { canFree, useFree } from './free';
import { ShiftPanel, ShiftStart } from './ShiftPanel';
import { useShift } from './shift';
import { FreePanel, FreeStart, useFreeShape } from './FreePanel';
import type { Found } from './readyJob';
import { buttonState, CANNOT_WORDS, FAULT_WORDS, READY_BUTTONS, readyDone, readyFirst, readyReport, readyToDo, shadowsTaken, type ReadyButton } from './readyWords';
import { Tap } from '../ui/Tap';
import { FaultyEdges } from './FaultyEdges';

const two = (v: number): number => Math.round(v * 100) / 100;
const ICONS: Record<ReadyButton, LucideIcon> = { smooth: Eraser, colours: Palette, loose: Trash2, simplify: Feather };
const HINTS: Record<ReadyButton, string> = {
  smooth: 'Fills holes, joins pieces that run into each other, repairs places where the surface goes through itself, and smooths rough places and flat facets. Sharp edges and colors stay.',
  colours: 'Makes every line where two colors meet even, and cleans specks and soft shadows in folds. Corners, thin stripes and small dots stay.',
  loose: 'Takes away tiny crumbs beside the model and small closed hollows inside it.',
  simplify: 'Fewer triangles, so everything after it is quicker. It looks the same: edges and colors stay. It is done once.',
};

/** The shape of the model before it was made ready, while that is looked at. */
export function useReadyShape(): PartShape | null {
  const s = useModel(), was = useReady((r) => r.was), patch = useRebuilt((r) => (r.review?.was ? r.review.before.shape : null)), free = useFreeShape();
  return free ?? patch ?? (was ? modelBefore(s)?.shape ?? null : null);
}

export function ReadySection() {
  const s = useModel(), r = useReady(), touching = useTouch((t) => t.open), freeing = useFree((f) => f.open), shifting = useShift((t) => t.open), brushing = useSculpt((t) => t.open), evening = useEven((t) => t.open), reviewing = useRebuilt((t) => !!t.review), { busy, health, marking, places, now } = s;
  const count = places?.[0]?.edgePlaces ?? places?.length ?? 0;
  const total = count === 1 ? '1 place' : `${count} places`;
  const [stood, setStood] = useState(false);
  useEffect(() => { if (s.base) setStood(true); }, [s.base]);
  if (!health) return null;
  const whole = uncut(s), look = lookNow(s, r), todo = look ? readyToDo(look, now.cuts) : [], report = readyReport(now.cuts), before = modelBefore(s), done = readyDone(now.cuts);
  const jobs = look && (
    <ul className="ready-jobs">
      {READY_BUTTONS.map(({ id, title }) => {
        const state = buttonState(id, look, now.cuts), Icon = ICONS[id], shown = marking === id;
        return (
          <li key={id} data-testid={`ready-${id}`}>
            <button type="button" className="btn ready-job" disabled={!!busy || !state.todo} aria-description={HINTS[id]} data-testid={`ready-${id}-go`} onClick={() => void readyOne(id)}><Icon aria-hidden /> <span>{title}<small>{state.text}</small></span></button>
            {state.todo && READY_BUTTONS.find((b) => b.id === id)!.jobs.some((j) => look.places[j]?.length) && <button type="button" className={shown ? 'btn on' : 'btn'} aria-pressed={shown} disabled={!!busy} aria-label={`${shown ? 'Hide' : 'Show'} where: ${title}`} data-testid={`ready-${id}-show`} onClick={() => showWhere(id)}>{shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {shown ? 'Hide' : 'Show'}</button>}
          </li>
        );
      })}
    </ul>
  );
  if (touching) return <Section kind="shape" icon={Bandage} title="Touch up colors" id="model-ready"><TouchPanel /></Section>;
  if (freeing) return <Section kind="shape" icon={Wind} title="Free what touches" id="model-ready"><FreePanel /></Section>;
  if (shifting) return <Section kind="shape" icon={Move3d} title="Move a part" id="model-ready"><ShiftPanel /></Section>;
  if (brushing) return <Section kind="shape" icon={Paintbrush} title="Brush the shape" id="model-ready"><SculptPanel /></Section>;
  if (evening) return <Section kind="shape" icon={Waves} title="Even out wide surfaces" id="model-ready"><EvenPanel /></Section>;
  if (s.around?.fresh || reviewing) return <Section kind="shape" icon={SquareDashedMousePointer} title="Rebuild a patch" id="model-ready"><RebuildPanel /></Section>;
  // Once started it stays where it is, so that the keyboard does not lose it.
  const offer = !!s.base || stood || (!!look && !look.stands && look.sound), tips = !!look && !look.stands && !s.base;
  return (
    <Section kind="shape" icon={WandSparkles} title="Get your model ready" id="model-ready" help={helpLines('“Do it all for me” does only what this model needs, and checks it again. One undo takes all of it back.', ...READY_BUTTONS.map(({ id, title }) => `${title}: ${HINTS[id]}`))}>
      <FaultyEdges />
      {!whole ? <p className="hint" data-testid="ready-late">This model is cut already. Press Undo at the top until it is in one piece again.</p>
        : r.failed ? <p className="hint" data-testid="ready-failed">The model could not be looked over. You can split it without this step.</p>
        : look && !look.sound && !look.mendable ? <CannotRepair look={look} busy={!!busy} shown={marking === 'smooth'} />
        : !look || todo.length > 0 ? (
          <>
            <button type="button" className="btn btn-primary btn-main" disabled={!!busy} data-testid="ready-all" onClick={() => void readyAll()}><WandSparkles aria-hidden /> Do it all for me</button>
            {!look && !busy && <p className="hint" role="status" data-testid="ready-looking"><span className="spinner" aria-hidden="true" /> Looking at what this model needs…</p>}
          </>
        ) : !done.length && <p className="hint" data-testid="check-fine"><CircleCheck aria-hidden className="check-ok" /> This model needs nothing. You can split it.</p>}
      {report && (
        <div className="ready-report" role="status" data-testid="ready-report">
          <ul>{report.done.map((l, i) => <li key={i}><CircleCheck aria-hidden className="check-ok" /> <span>{l}</span></li>)}</ul>
          {canTouch(s) && shadowsTaken(now.cuts).length > 0 && <div className="simple-line"><button type="button" className="btn" disabled={!!busy} data-testid="ready-shadows" onClick={lookAtTaken}><Eye aria-hidden /> Look at the shadows</button><HelpMark what="Look at the shadows">AI models have light and shade painted on. Soft dark lines in folds took the color around them. If one was meant, put it back there, one by one or all.</HelpMark></div>}
          {report.not && <p className="hint">{report.not}</p>}
          {report.left && <p className="hint">{report.left}</p>}
        </div>
      )}
      {before && whole && (
        <div className="ready-both" role="group" aria-label="Before and after">
          <button type="button" aria-pressed={r.was} className={r.was ? 'btn on' : 'btn'} disabled={!!busy} data-testid="ready-before" onClick={() => showBefore(true)}>Before</button>
          <button type="button" aria-pressed={!r.was} className={r.was ? 'btn' : 'btn on'} disabled={!!busy} data-testid="ready-after" onClick={() => showBefore(false)}>After</button>
        </div>
      )}
      {todo.length > 0 && jobs}
      {marking && marking !== 'parts' && <p className="hint" role="status" data-testid="check-shown">{places === null ? 'Finding the places…' : places[0]?.sampled ? `${total} in all. Only some edges are shown in red.` : places.length ? `Shown in red on the model: ${total}, seen through it.` : 'There is nothing to show for this one.'}</p>}
      {(whole || canTouch(s) || canFree(s)) && <h3 className="buy-head">By hand <HelpMark name="What do these tools do?">{HAND.filter(({ of }) => (of === 'touch' ? canTouch(s) : of === 'free' ? canFree(s) : whole)).map((t) => <span key={t.name} className="help-line"><strong>{t.name}.</strong> {t.says}</span>)}</HelpMark></h3>}
      <div className="ready-hand" role="group" aria-label="By hand">
        {canTouch(s) && <TouchStart />}
        {canFree(s) && <FreeStart />}
        {whole && <ShiftStart />}
        {whole && <SculptStart />}
        {whole && <EvenStart />}
        {whole && <RebuildStart />}
      </div>
      {offer && <div className="ready-stand">{tips && <p className="hint" data-testid="ready-tips">This model does not stand by itself. <HelpMark name="What can I do about that?">If it should stand, give it a flat bottom last, when the rest is done.</HelpMark></p>}<StandFlat /></div>}
      <More open={!!s.spots}>
        {look && !todo.length && jobs}
        <Faults />
        <Tool title="Smooth a spot"><SmoothSpot /></Tool>
        <Tool title="Enhance"><Enhance /></Tool>
        {!offer && <Tool title="Stand it flat"><StandFlat /></Tool>}
      </More>
    </Section>
  );
}

/** What each tool is for, all behind one mark: a mark beside each of the six made the panel hard to read. */
const HAND: readonly { of: 'touch' | 'free' | 'whole'; name: string; says: string }[] = [
  { of: 'touch', name: 'Touch up colors', says: 'For a wrong color on the model, such as a yellow patch on brown hair. Click it, and it takes the color around it.' },
  { of: 'free', name: 'Free what touches', says: 'For an arm, a braid or something held that lies against the figure. It gets a small gap, so that it does not print as one lump.' },
  { of: 'whole', name: 'Move a part', says: 'Moves an arm, a braid or any place you brush over, a little away from the figure or to the side. Is it fused to the figure? Use “Free what touches” first.' },
  { of: 'whole', name: 'Brush the shape', says: 'Smooths a place, fills a dent, sharpens a fold or pulls it a little. Folds and colors beside it stay.' },
  { of: 'whole', name: 'Even out wide surfaces', says: 'For a skirt or a back that is a little wavy. Folds, hems and hands stay, and so do the face and hair where they have colors of their own.' },
  { of: 'whole', name: 'Rebuild a patch', says: 'For a crumpled place that no brush can save. A smooth surface grows over it from what is round it. You choose whether it stays.' },
];

/** Why the model was left as it is. Whether two surfaces that nearly touch are one is for the user to say. */
function CannotRepair({ look, busy, shown }: { look: Found; busy: boolean; shown: boolean }) {
  const show = !!look.places.repair?.length && <button type="button" className={shown ? 'btn on' : 'btn'} aria-pressed={shown} disabled={busy} aria-label={`${shown ? 'Hide' : 'Show'} where it could not be repaired`} data-testid="ready-why-show" onClick={() => showWhere('smooth')}>{shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {shown ? 'Hide' : 'Show'}</button>;
  return (
    <div data-testid="ready-cannot">
      <p className="hint">{CANNOT_WORDS[look.finding ?? 'other']}</p>
      {(look.finding === 'near-shells' || show) && (
        <div className="ready-near" role="group" aria-label={look.finding === 'near-shells' ? 'Are these one surface?' : 'Where'}>
          {look.finding === 'near-shells' && <><button type="button" className="btn" disabled={busy} data-testid="ready-near-join" onClick={() => void readyNear('join')}>Join them</button> <button type="button" className="btn" disabled={busy} data-testid="ready-near-apart" onClick={() => void readyNear('apart')}>Keep them apart</button></>} {show}
        </div>
      )}
    </div>
  );
}

const Tool = ({ title, children }: { title: string; children: ReactNode }) => <div className="ready-tool" role="group" aria-label={title}><h4>{title}</h4>{children}</div>;
/** Closed, but for a tool in it that is being used. */
function More({ open, children }: { open: boolean; children: ReactNode }) {
  const [mine, setMine] = useState(false);
  return (
    <details className="more-options ready-more" open={open || mine} onToggle={(e) => { if (!open) setMine(e.currentTarget.open); }}>
      <summary data-testid="ready-more">More</summary>
      {(open || mine) && children}
    </details>
  );
}

/** What the check found as the model was opened, and where. */
function Faults() {
  const s = useModel(), { health, marking, busy } = s, stays = useReady((r) => lookNow(s, r)?.stays), issues = health!.issues.filter((i) => i.count > 0), first = checkedNow(s);
  if (!issues.length) return null;
  const show = (kind: MeshIssueKind) => (
    <button type="button" className={marking === kind ? 'btn on' : 'btn'} aria-pressed={marking === kind} aria-label={`${marking === kind ? 'Hide' : 'Show'} where: ${FAULT_WORDS[kind].what}`} disabled={!!busy} data-testid="check-show" onClick={() => showMarks(kind)}>
      {marking === kind ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {marking === kind ? 'Hide' : 'Show'}
    </button>
  );
  return (
    <>
      <h4>What the check found</h4>
      <ul className="check-list" data-testid="check-list">
        {issues.map((i) => (
          <li key={i.kind} data-testid="check-issue">
            <span>{FAULT_WORDS[i.kind].what}<small>{i.count === 1 ? 'in 1 place' : `${i.count} found`}{!FAULT_WORDS[i.kind].blocks && (i.kind === 'self-intersecting' && stays ? ' · cannot be repaired without harm, but it can be cut' : ' · it can still be cut')}</small></span>
            {i.shown > 0 && first && show(i.kind)}
          </li>
        ))}
      </ul>
    </>
  );
}

/** In Split it for me: one sentence when the model would split better after this step. It can be split without it, unless it has holes. */
export function ReadyFirst() {
  const s = useModel(), r = useReady(), why = readyFirst(lookNow(s, r), s.now.cuts);
  if (!why || s.plan) return null;
  return <p className="ready-first" data-testid="ready-first"><TriangleAlert aria-hidden /> <span>{why} <button type="button" className="btn" disabled={!!s.busy} data-testid="ready-first-go" onClick={() => void readyAll()}>Do it all for me</button></span></p>;
}

/** Enhance (CX-36): finer triangles and a smooth surface for a part that shows its facets. */
function Enhance() {
  const s = useModel(), part = selectedPart(s), { busy, health } = s;
  const blocked = !!busy || !health?.ready, triangles = part ? (part.shape.indices.length + part.shape.cut.indices.length) / 3 : 0;
  return (
    <>
      {!part ? <p className="hint"><Tap>Click the part to enhance.</Tap></p> : (
        <>
          <div className="simple-line"><button type="button" className="btn btn-main" disabled={blocked} data-testid="enhance-go" onClick={() => void enhanceModel()}><Sparkles aria-hidden /> Enhance {s.now.parts.length > 1 ? 'this part' : 'the model'}</button><HelpMark what="Enhance">For a model that shows flat facets: makes its triangles finer and its surface smooth. Sharp edges, the faces of cuts and the colors stay as they were. {s.now.parts.length > 1 ? partNamed(s, part) : 'The model'} has {triangles.toLocaleString('en')} triangles now; it may have {splitterDefaults.enhance.maxTriangles.toLocaleString('en')} at most.</HelpMark></div>
        </>
      )}
    </>
  );
}


/** A bump, a dent or a wrong detail taken away by hand. */
function SmoothSpot() {
  const L = useLengths(), s = useModel(), { spots, spotMm, busy, health, around } = s, { radiusRangeMm: [min, max], sliderMm } = splitterDefaults.spot, [keep, setKeep] = useState(false);
  const start = useRef<HTMLButtonElement>(null), was = useRef(spots), n = spots?.length ?? 0, drawn = !!around?.area;
  useEffect(() => {
    if (busy) return;
    if (was.current && !spots && (!document.activeElement || document.activeElement === document.body)) start.current?.focus();
    was.current = spots;
  }, [spots, busy]);
  const blocked = !!busy || !health?.ready;
  return (
    <>
      {!spots ? (
        <>
          <div className="simple-line"><button type="button" className="btn btn-main" ref={start} disabled={blocked} data-testid="spot-start" onClick={startSpots}><Eraser aria-hidden /> Choose spots</button><HelpMark what="Smooth a spot">Takes a bump, a dent or a wrong detail away, and carries on the surface around it.</HelpMark></div>
        </>
      ) : (
        <>
          <div className="split-ways" role="group" aria-label="How to choose">
            <button type="button" aria-pressed={!around} className={!around ? 'on' : ''} disabled={blocked} data-testid="spot-click" onClick={() => drawAround(false)}>Click spots</button>
            <button type="button" aria-pressed={!!around} className={around ? 'on' : ''} disabled={blocked} data-testid="spot-draw" onClick={() => drawAround(true)}>Draw around it</button>
          </div>
          {around ? (
            <>
              <p className="hint"><Tap>{drawn ? 'Draw again for another place, or click the colored one to start over.' : <>Draw a loop around the rough place. <HelpMark name="How do I draw around it?">Hold the mouse button and draw. Only what you can see inside the loop is chosen. Turn the model first so the place faces you.</HelpMark></>}</Tap></p>
              <p className="spot-count" role="status" data-testid="spot-count">{drawn ? `A place about ${L.len(2 * Math.sqrt((s.places?.[0]?.areaMm2 ?? 0) / Math.PI), 1)} wide chosen` : around.finding ? 'Finding the place…' : 'Nothing chosen'}</p>
            </>
          ) : (
            <>
              <p className="hint"><Tap>{n ? 'Click more to add them, or click a colored one to take it away.' : <>Click the spot on the model. <HelpMark name="How does it work without a mouse?">Go to the model, turn it with the arrow keys until the spot is in the middle, and press Enter.</HelpMark></>}</Tap></p>
              <p className="spot-count" role="status" data-testid="spot-count">{n ? `${n} ${n === 1 ? 'spot' : 'spots'} chosen` : 'Nothing chosen'}</p>
              <NumberField label="Size" description="From the middle to the edge." value={two(spotMm)} min={min} max={max} step={0.5} slider={sliderMm} disabled={blocked} testId="spot-size" onCommit={setSpotSize} />
            </>
          )}
          <label className="check"><input type="checkbox" checked={keep} disabled={blocked} data-testid="spot-keep" onChange={(e) => setKeep(e.target.checked)} /> Keep what is painted there</label>
          <div className="simple-line"><label className="check"><input type="checkbox" checked={s.spotStops} disabled={blocked} data-testid="spot-stops" onChange={(e) => setSpotStops(e.target.checked)} /> Stop at folds and colors</label><HelpMark what="Stop at folds and colors">A fold, a seam or a line between two colors stays sharp and where it is. Only the surface beside it is made smooth. Turn it off to smooth over a fold.</HelpMark></div>
          <KeptLine />
          {!keep && <p className="hint">{around ? 'The place takes' : 'The spot takes'} the color from around it.</p>}
          <button type="button" className="btn btn-primary btn-main" disabled={blocked || !(around ? drawn : n)} data-testid="spot-go" onClick={() => void smoothModel(keep)}><Eraser aria-hidden /> Make it smooth</button>
          <button type="button" className="btn" disabled={blocked} data-testid="spot-stop" onClick={() => setPlane(null)}>Cancel</button>
        </>
      )}
    </>
  );
}


/** A flat bottom for the part that is chosen: offered, never made by itself, as it takes something away. */
function StandFlat() {
  const s = useModel(), part = selectedPart(s), { base, busy, finding, health } = s, start = useRef<HTMLButtonElement>(null), was = useRef(base);
  // The buttons below go when the base is made or given up: the keyboard goes on here.
  useEffect(() => {
    if (busy || finding) return; // the button cannot take it yet
    if (was.current && !base && (!document.activeElement || document.activeElement === document.body)) start.current?.focus();
    was.current = base;
  }, [base, busy, finding]);
  const blocked = !!busy || !health?.ready, low = part?.min[2] ?? 0, high = part ? two(part.max[2] - low) : 0;
  return (
    <>
      {!part ? <p className="hint"><Tap>Click the part that should stand flat.</Tap></p> : !base ? (
        <>
          <div className="simple-line"><button type="button" className="btn btn-main" ref={start} disabled={blocked || !!finding} data-testid="base-start" onClick={() => void startBase()}><ArrowDownToLine aria-hidden /> Stand it flat</button><HelpMark what="Stand it flat">Takes away the feet, makes the bottom flat and fills the space under a dress, so that it stands flat on the plate and needs no supports there.</HelpMark></div>
        </>
      ) : (
        <>
          <p className="hint">Everything below the red plane goes. <HelpMark name="What is filled?">The space under the dress is filled down to the plane. Edges higher than “Fill up to”, such as arms or loose hair, are left as they are. A hollow that is closed all around is filled to its top.</HelpMark></p>
          <NumberField label="Flat bottom at" description="From the lowest point." value={two(base.at - low)} min={0} max={high} step={0.5} disabled={blocked} testId="base-at" onCommit={(v) => setBase({ at: low + v })} />
          <NumberField label="Fill up to" description="Fill under edges up to this height." value={two(base.upTo - low)} min={two(base.at - low)} max={high} step={1} disabled={blocked} testId="base-up" onCommit={(v) => setBase({ upTo: low + v })} />
          <button type="button" className="btn btn-primary btn-main" disabled={blocked} data-testid="base-go" onClick={() => void makeBase()}><ArrowDownToLine aria-hidden /> Make the base</button>
          <button type="button" className="btn" disabled={blocked} data-testid="base-stop" onClick={() => setPlane(null)}>Cancel</button>
        </>
      )}
    </>
  );
}

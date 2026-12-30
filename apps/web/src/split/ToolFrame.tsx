/**
 * The splitting tools on the screen (CX-56): their four buttons beside the model, and for the one that is open the whole window: three steps on
 * top, the model, and one small panel with what is needed now. What they do is in `cutTool.ts`.
 */
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Bandage, Check, ChevronDown, CircleMinus, CirclePlus, MousePointerClick, PenLine, Redo2, RotateCcw, Scissors, Spline, SwatchBook, Trash2, Undo2, WandSparkles, X, Brush } from 'lucide-react';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import type { EdgeTaperShape } from '@charm-studio/mesh';
import type { PartsView } from '@charm-studio/render';
import { loadCatalog } from '../printing/printing';
import { useKeyLabels } from '../state/keyBindings';
import { useLengths } from '../state/units';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { ConnectorPictures, JoinSliders } from './Connectors';
import { TestGap } from './TestGap';
import { another, cancelTool, canGoOn, changeJoin, changeTool, closeTool, flatten, goOn, holdArea, lookAhead, namesOfPart, openTool, otherParts, ownPlug, pickNamed, redoTool, removePoint, slidePlug, toolSteps, undoTool, useCutTool, type ToolKind, actNow, openInPlan, planTakes, setAct, setBrush, sizeArea, sizeDone, takesAway, takeFront } from './cutTool';
import { toolCut } from './joinView';
import { PlanSize } from './PlanSize';
import { BehindSwitch, InTheWay, SeamDoubts } from './DotsPanel';
import { aim, chooseDot, closeDots, deleteChosenDot, drawCut, partNamed, planParts, renamePart, snapToEdges, togglePlace, useModel, viewOfModel, WAYS } from './model';
import { useEvery } from './PlanColours';
import { UnlockOffer } from './LockUi';
import { plateOf, useSplitPrinter } from './plates';
import { dot, reach } from './recipe';
import { goToStep } from './side';
import { HideOthers } from './HideOthers';
import { useEven } from './even';
import { useSculpt } from './sculpt';
import { canTouch, closeTouch, openTouch, useTouch } from './touch';
import { canPaint, closePaint, openPaint } from './byHand';
import { useInks } from './inkChoice';
import { ToolPicture, type PictureOf } from './ToolPictures';
import { ClipsHelp } from '../clips/ClipsHelp';
import { ToolClip } from '../clips/ToolClip';
import { modelPlace } from '../clips/ClipPop';
import { Tap, useTap } from '../ui/Tap';
import './tools.css';

const NAMES: Record<ToolKind, string> = { click: 'Click a part', draw: 'Draw around it', straight: 'Straight cut' };
const RAIL: { of: 'split' | ToolKind; name: string; about: string; icon: typeof Scissors }[] = [
  { of: 'split', name: 'Split it for me', about: 'The app plans the cuts. You look at them before anything is cut.', icon: WandSparkles },
  { of: 'click', name: NAMES.click, about: 'Click an arm, a tail or an eye, and it comes off.', icon: MousePointerClick },
  { of: 'draw', name: NAMES.draw, about: 'Put dots around it, and it is cut along that line.', icon: Spline },
  { of: 'straight', name: NAMES.straight, about: 'Cut straight through: level, upright or at a slant.', icon: Scissors },
];

/** The four tools beside the model. `most`: how many parts Split it for me may make; `under`: its settings and its plan, which stay when the tools make way. */
export function SplitToolRail({ most, under }: { most: number; under?: ReactNode }) {
  const brushed = useSculpt((t) => t.open), evening = useEven((t) => t.open), brushing = brushed || evening, ready = useModel((s) => s.phase === 'open' && !!s.health?.ready && !s.busy && !s.plan && !s.onPlate) && !brushing, inPlan = useModel(planTakes), id = useId(), colours = useModel(canTouch), touching = useTouch((t) => t.open), paints = useModel(canPaint), painting = useInks((i) => i.panel);
  // A line across it, dots or a colour are put on the model with the pointer, from any side: the tools make way until that is done.
  const away = useModel((s) => !!(s.dividing || s.drawing || s.choosing || s.dots || s.mend));
  // A model just opened is looked over by itself, once, so that the first click need not wait for it.
  const model = useModel((s) => s.id), looked = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !model || looked.current === model) return;
    const soon = setTimeout(() => { looked.current = model; lookAhead(); }, 1500);
    return () => clearTimeout(soon);
  }, [ready, model]);
  useEffect(() => { modelPlace.of = () => viewOfModel.view?.modelOnScreen() ?? null; return () => { modelPlace.of = null; }; }, []);
  const go = async (of: 'split' | ToolKind, keys: boolean): Promise<void> => { if (of === 'click' && inPlan) return openInPlan(keys); if (of !== 'split') return openTool(of, keys); return planParts(most, plateOf(await loadCatalog(), useSplitPrinter.getState().id), useEvery.getState().on); };
  return (
    <div className="tool-rail-3d" role="group" aria-label="Tools for the model" data-testid={under && away ? undefined : 'split-rail'} hidden={away && !under}>
      {RAIL.map(({ of, name, about, icon: Icon }) => (
        <Fragment key={of}>
        <div className="tool-choice" hidden={away}>
          <button type="button" disabled={!ready && !(inPlan && of === 'click')} aria-describedby={`${id}-${of}`} data-testid={`tool-${of}`} onPointerEnter={of === 'click' ? lookAhead : undefined} onFocus={of === 'click' ? lookAhead : undefined} onClick={(e) => void go(of, e.detail === 0)}><Icon aria-hidden /><span><Tap>{name}</Tap></span></button>
          <div className="tool-about" role="tooltip" id={`${id}-${of}`}><ToolPicture of={of} /><p><Tap>{about}</Tap></p></div>
        </div>
        {of === 'split' && under}
        </Fragment>
      ))}
      {colours && <div className="tool-choice" hidden={away}>
        <button type="button" disabled={!ready} aria-pressed={touching} className={touching ? 'on' : ''} aria-describedby={`${id}-touch`} data-testid="tool-touch" onClick={() => { goToStep('ready'); if (!closeTouch()) openTouch(); }}><Bandage aria-hidden /><span>Touch up colours</span></button>
        <div className="tool-about" role="tooltip" id={`${id}-touch`}><p><Tap>Click a wrong colour, and it takes the colour around it.</Tap></p></div>
      </div>}
      {paints && <div className="tool-choice" hidden={away}>
        <button type="button" disabled={!ready} aria-pressed={painting} className={painting ? 'on' : ''} aria-describedby={`${id}-paint`} data-testid="tool-paint" onClick={() => { if (!closePaint()) openPaint(); }}><SwatchBook aria-hidden /><span>Paint with filaments</span></button>
        <div className="tool-about" role="tooltip" id={`${id}-paint`}><p>See the model in real filaments, and choose which.</p></div>
      </div>}
      {/* In the panel it stands in the heading, where it takes no row (`TilePanel.tsx`). */}
      {!under && <ClipsHelp />}
    </div>
  );
}

const STEPS: Record<ToolKind, readonly [string, string, string]> = { click: ['Choose', 'Check the cut', 'Done'], draw: ['Draw', 'Check the cut', 'Done'], straight: ['Place', 'Check the cut', 'Done'] };
/** What is behind the model while a tool is open cannot be reached: only the tool and what the app has to say. */
function useWholeWindow(section: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const mine = section.current?.closest('.model-split'), others = [...(mine?.parentElement?.children ?? [])].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== mine && !e.inert && !e.matches('.toasts, [role="dialog"], .modal-backdrop'));
    for (const e of others) e.inert = true;
    return () => { for (const e of others) e.inert = false; };
  }, [section]);
}
/** The bar on top: out or back, the three steps, undo and redo. */
export function ToolTop() {
  const s = useCutTool(), m = useModel(), { back, forth } = toolSteps(s, m), top = useRef<HTMLElement>(null), kind = s.kind!, at = ['choose', 'check', 'done'].indexOf(s.step);
  const { tip } = useKeyLabels();
  useWholeWindow(top);
  // Back to the button it was opened with.
  const opened = useRef(kind);
  opened.current = kind;
  useEffect(() => () => { const of = opened.current; setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-testid="tool-${of}"]`)?.focus(); }, 0); }, []);
  const [Icon, word] = at === 0 ? [X, 'Cancel'] as const : at === 1 ? [ArrowLeft, 'Back'] as const : [Check, 'Finish'] as const;
  return (
    <header className="tool-top" ref={top} data-testid="tool-top">
      <button type="button" className="btn" disabled={!!m.busy} title={`${word} (Esc)`} data-testid="tool-back" onClick={() => void cancelTool()}><Icon aria-hidden /> {word}</button>
      <h2><Tap>{NAMES[kind]}</Tap></h2>
      <ol className="tool-steps" aria-label="Steps">
        {(s.plan ? STEPS[kind].slice(0, 1) : STEPS[kind]).map((name, i) => <li key={name} className={i < at ? 'past' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><i aria-hidden>{i < at ? <Check /> : i + 1}</i><span>{name}</span></li>)}
      </ol>
      <div className="tool-history">
        <button type="button" className="icon-btn" title={tip('Undo', 'undo')} aria-label="Undo" disabled={!back} data-testid="tool-undo" onClick={() => void undoTool()}><Undo2 size={18} /></button>
        <button type="button" className="icon-btn" title={tip('Redo', 'redo')} aria-label="Redo" disabled={!forth} data-testid="tool-redo" onClick={() => void redoTool()}><Redo2 size={18} /></button>
      </div>
    </header>
  );
}

const FOLDED = 'charm-studio-tool-card';
/** What to do now, with a short moving picture. Folded, it stays so. */
function Card({ of, children, help }: { of: PictureOf; children: string; help: ReactNode }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(FOLDED) !== 'folded'; } catch { return true; } });
  const fold = (): void => { setOpen(!open); try { localStorage.setItem(FOLDED, open ? 'folded' : 'open'); } catch { /* not kept then */ } };
  return (
    <section className={`tool-card${open ? '' : ' folded'}`} data-testid="tool-card">
      <div className="tool-card-head">
        <button type="button" className="tool-card-fold" aria-expanded={open} data-testid="tool-card-fold" onClick={fold}><ChevronDown aria-hidden /> What to do</button>
        <HelpMark name="How does this work?" testId="tool-help">{help}</HelpMark>
      </div>
      {open && <><ToolClip of={of} instead={<ToolPicture of={of} moves />} /><p data-testid="tool-says"><Tap>{children}</Tap></p></>}
    </section>
  );
}
/** One of two, side by side. */
export function Either<T extends string>({ label, value, of, disabled, onChoose, testId, rows }: { /** One under the other, for whole sentences. */ rows?: boolean; label: string; value: T; of: readonly { value: T; name: string; icon?: ReactNode; disabled?: boolean; title?: string }[]; disabled?: boolean; onChoose: (v: T) => void; testId: string }) {
  return (
    <div className={`tool-either${rows ? ' rows' : ''}`} role="radiogroup" aria-label={label} data-testid={testId}>
      {of.map((o) => <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} disabled={disabled || o.disabled} title={o.title} data-testid={`${testId}-${o.value}`} onClick={() => { if (value !== o.value) onChoose(o.value); }}>{o.icon}<Tap>{o.name}</Tap></button>)}
    </div>
  );
}
function Fold({ title, children, testId }: { title: string; children: ReactNode; testId: string }) {
  return <details className="tool-more" data-testid={testId}><summary>{title}<ChevronDown aria-hidden /></summary>{children}</details>;
}

/* ------------------------------------------------------------------ step one */

const ACTS = [
  { value: 'add', name: 'Click the part you want', icon: <CirclePlus aria-hidden className="is-add" /> },
  { value: 'brush', name: 'Paint on it, or off it', icon: <Brush aria-hidden /> },
  { value: 'out', name: 'Click what should stay behind', icon: <CircleMinus aria-hidden className="is-out" />, title: 'Or hold Shift and click' },
] as const;
function ChooseClick() {
  const s = useCutTool(), busy = useModel((m) => !!m.busy), act = actNow(s), some = s.points.some((p) => !p.out), areas = s.picked?.areas ?? [], area = areas[0], { brushRangeMm } = splitterDefaults.planFix;
  const name = areas.length === 1 ? area!.name ?? 'This part' : areas.length ? `${areas.length} places` : null, size = some ? s.picked?.size : null, at = size ? s.points.reduce((v, p) => (p.out ? v : p.size), undefined as number | undefined) ?? size.at : 0;
  return (
    <>
      <Card of="click" help={helpLines('What a click would take lights up under the pointer.', 'Smaller and Larger go from groove to groove and from colour to colour. What you painted stays as you painted it.', 'Paint roughly: the edge goes to the groove or the colour line beside your stroke. Hold Alt to paint off.', 'Click what should stay behind only if the edge is still wrong. A right click takes the last such click back.', 'Turn the model by dragging, with the brush by dragging beside it. Zoom with the wheel.')}>{act === 'brush' ? 'Paint over what is missing, or paint off what is too much.' : act === 'out' ? 'Click what does not belong to the part.' : some ? 'Put its edge right, or click more to add it.' : 'Click what should come off.'}</Card>
      <Either rows label="What the pointer does" value={act} testId="tool-does" disabled={busy} onChoose={setAct} of={ACTS.map((a) => ({ ...a, disabled: a.value === 'out' && !some }))} />
      {act === 'brush' && (
        <>
          <Either label="What a stroke does" value={takesAway(s) ? 'less' : 'more'} testId="tool-paint" disabled={busy} onChoose={(v) => setBrush({ less: v === 'less' })}
            of={[{ value: 'more', name: 'Paint on', icon: <CirclePlus aria-hidden /> }, { value: 'less', name: 'Paint off', icon: <CircleMinus aria-hidden />, title: 'Or hold Alt' }]} />
          <NumberField label="Brush size" value={s.brushMm} min={brushRangeMm[0]} max={brushRangeMm[1]} step={0.5} slider={brushRangeMm} disabled={busy} testId="tool-brush" onSlide={(brushMm) => setBrush({ brushMm })} onCommit={(brushMm) => setBrush({ brushMm })} />
          <label className="check"><input type="checkbox" checked={s.settle} disabled={busy} data-testid="tool-settle" onChange={(e) => setBrush({ settle: e.target.checked })} /> Find the edge beside a stroke</label>
        </>
      )}
      {size && (
        <label className="touch-area"><span>Area</span><small aria-hidden>Smaller</small>
          <input type="range" className="cut-slider" min={0} max={size.of - 1} step={1} value={at} disabled={busy} aria-label="How large the part is" aria-valuetext={`${at + 1} of ${size.of}`} data-testid="tool-area" onChange={(e) => void sizeArea(Number(e.target.value))} onPointerUp={sizeDone} onKeyUp={sizeDone} onBlur={sizeDone} />
          <small aria-hidden>Larger</small></label>
      )}
      {s.points.length > 0 && act !== 'brush' && (
        <ul className="tool-points" aria-label="Your clicks" data-testid="tool-points">
          {s.points.map((p, i) => <li key={i}><button type="button" className={p.out ? 'is-out' : 'is-add'} disabled={busy} aria-label={`Take click ${i + 1} away (${p.out ? 'left out' : 'added'})`} title="Take this click away" data-testid={`tool-point-${i}`} onClick={() => removePoint(i)}>{p.out ? <CircleMinus aria-hidden /> : <CirclePlus aria-hidden />}{i + 1}<X aria-hidden /></button></li>)}
        </ul>
      )}
      <p className="tool-line" role="status" data-testid="tool-chosen">{name ? <><strong>{name}</strong> {areas.length > 1 ? s.plan ? 'chosen, as one part.' : 'chosen. Those that touch come off as one piece.' : 'is chosen.'}</> : 'Nothing is chosen yet.'}</p>
      {s.picked?.box && <p className="tool-line walk-size"><PlanSize box={s.picked.box} testId="tool-size" /></p>}
      {!some && <ByName busy={busy} />}
    </>
  );
}
/** What can be chosen without pointing at it: what has a name on the part the tool is on, and the other parts, each with names of its own. */
function ByName({ busy }: { busy: boolean }) {
  const s = useCutTool(), m = useModel(), others = s.strokes.length ? [] : otherParts(s, m), here = m.now.parts.find((p) => p.key === s.part);
  if (!s.names.length && !others.length) return null;
  const names = s.names.map((n, i) => <option key={n.name} value={i}>{n.name}</option>);
  return (
    <label className="tool-named">Or by name
      <select value="" disabled={busy} data-testid="tool-named" onChange={(e) => { const v = e.target.value, one = s.names[Number(v)]; if (v.startsWith('part ')) namesOfPart(v.slice(5)); else if (one) pickNamed(one); }}>
        <option value="" disabled>Choose…</option>
        {others.length && here ? <optgroup label={`On ${partNamed(m, here)}`}>{names.length ? names : <option disabled>{s.looked ? 'Nothing with a name' : 'Looking it over…'}</option>}</optgroup> : names}
        {others.length > 0 && <optgroup label="On another part">{m.now.parts.filter((p) => others.includes(p.key)).map((p) => <option key={p.key} value={`part ${p.key}`}>{partNamed(m, p)}</option>)}</optgroup>}
      </select>
    </label>
  );
}
function ChooseDraw() {
  const n = useModel((m) => m.dots?.points.length ?? 0), snap = useModel((m) => !!m.dots?.snap || !!m.dots?.groove), busy = useModel((m) => !!m.busy);
  return (
    <>
      <Card of="draw" help={helpLines('The line follows the skin from dot to dot, also round the back: turn the model and go on there.', 'Drag a dot to move it. Click the line to add one. Right-click a dot to take it away.', 'With Snap to edges on, the line jumps to the groove or colour edge beside it, so a few rough dots are enough. When it closes, it is smoothed and small slips are taken out. Undo gives your own line back.')}>{n < 3 ? 'Click to put dots around the part.' : 'Click the first dot to close the line.'}</Card>
      <p className="tool-line" role="status" data-testid="tool-dots">{n === 1 ? '1 dot' : `${n} dots`}{n > 0 && n < 3 && ': at least three are needed.'}</p>
      <label className="check"><input type="checkbox" checked={snap} disabled={busy} data-testid="tool-snap" onChange={(e) => snapToEdges(e.target.checked)} /> Snap to edges</label>
      <SeamDoubts />
      <InTheWay />
      <BehindSwitch />
    </>
  );
}
const STRAIGHT: { way: keyof typeof WAYS; name: string; ends: readonly [string, string] }[] = [{ way: 'flat', name: 'Level', ends: ['Bottom', 'Top'] }, { way: 'side', name: 'Left and right', ends: ['Left', 'Right'] }, { way: 'front', name: 'Front and back', ends: ['Front', 'Back'] }];
function ChooseStraight() {
  const L = useLengths(), m = useModel(), { plane, places, kept, drawing } = m, busy = !!m.busy, part = m.now.parts.find((p) => p.key === m.selected), way = plane && STRAIGHT.find((w) => WAYS[w.way] === plane.normal), ends = part && plane ? reach(part, plane.normal) : null, long = ends ? ends[1] - ends[0] : 1, at = plane && ends ? (dot(plane.point, plane.normal) - ends[0]) / long : 0;
  return (
    <>
      <Card of="straight" help={helpLines('The red places are where it cuts. Click one in the picture to leave it whole.', 'Draw a line: press beside the model, draw across it and let go. The cut goes straight in, the way you look.')}>Choose a way, then move the cut with the slider.</Card>
      <div className="tool-ways" role="group" aria-label="Which way to cut">
        {STRAIGHT.map((w) => <button key={w.way} type="button" aria-pressed={way === w} className={way === w ? 'on' : ''} disabled={busy} data-testid={`tool-way-${w.way}`} onClick={() => aim(WAYS[w.way])}>{w.name}</button>)}
        <button type="button" aria-pressed={drawing || (!!plane && !way)} className={drawing || (plane && !way) ? 'on' : ''} disabled={busy} data-testid="tool-way-draw" onClick={drawCut}><PenLine aria-hidden /> Draw a line</button>
      </div>
      {drawing && <p className="tool-line" role="status">Draw a line across the model.</p>}
      {plane && ends && (
        <div className="tool-slide">
          <input type="range" className="cut-slider" min={0} max={1000} value={Math.round(1000 * at)} aria-label="Move the cut" aria-valuetext={L.len(at * long, 1)} disabled={busy} data-testid="tool-slide" onChange={(e) => aim(plane.normal, Number(e.target.value) / 1000)} />
          <span>{way?.ends[0] ?? 'One side'}</span><output>{L.len(at * long, 1)}</output><span>{way?.ends[1] ?? 'The other'}</span>
        </div>
      )}
      {places?.length === 0 && <p className="tool-line" role="status">The cut does not go through this part. Move it.</p>}
      {(places?.length ?? 0) > 1 && (
        <fieldset className="tool-places" data-testid="tool-places">
          <legend>It cuts {places!.length} places</legend>
          {places!.map((p, i) => <label key={p.id} className="check"><input type="checkbox" checked={!kept.includes(p.id)} disabled={busy} onChange={() => togglePlace(p.id)} /> Place {i + 1}</label>)}
        </fieldset>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ step two */

const two = (v: number): number => Math.round(v * 100) / 100, PLUG = splitterDefaults.taperCut;
const PLUG_ROWS = [
  { key: 'deepMm', label: 'Depth', unit: 'mm', step: 0.5, about: 'How far behind the seam the flat face lies.' },
  { key: 'leanDeg', label: 'Taper', unit: 'deg', step: 1, about: 'How much its sides lean in, at most. Up to 45° prints without support.' },
  { key: 'gapMm', label: 'Gap', unit: 'mm', step: 0.05, about: 'Room beside the taper. The flat faces lie closer.' },
] as const satisfies readonly { key: keyof EdgeTaperShape; label: string; unit: string; step: number; about: string }[];
/** The numbers of a taper that begins at the seam and ends in a flat face. */
function PlugSliders({ shape, disabled }: { shape: EdgeTaperShape; disabled: boolean }) {
  return (
    <div className="taper-sliders" data-testid="tool-plug">
      {PLUG_ROWS.map(({ key, label, unit, step, about }) => {
        const ends = PLUG.range[key], same = Math.abs(shape[key] - PLUG[key]) < 1e-6;
        return (
          <div className="taper-row" key={key}>
            <NumberField label={label} description={about} value={two(shape[key])} unit={unit} min={ends[0]} max={ends[1]} step={step} slider={ends} disabled={disabled} testId={`tool-plug-${key}`} onSlide={(v) => void slidePlug({ [key]: v })} onCommit={(v) => changeJoin({ shape: { ...shape, [key]: v } })} />
            <button type="button" className="icon-btn" title={`${label} as it started`} aria-label={`Set ${label} back to how it started`} disabled={disabled || same} data-testid={`tool-plug-${key}-reset`} onClick={() => changeJoin({ shape: { ...shape, [key]: PLUG[key] } })}><RotateCcw size={16} /></button>
          </div>
        );
      })}
      <TestGap kind="taper" value={shape.gapMm} usual={PLUG.gapMm} disabled={disabled} onChoose={(v) => changeJoin({ shape: { ...shape, gapMm: v ?? PLUG.gapMm } })} />
    </div>
  );
}
const HOLDER = { peg: 'Peg', pin: 'Pins', taper: 'Taper' } as const;
function CheckCut() {
  const { kind, cut, join, area, plug, smaller, working, picked } = useCutTool(), busy = useModel((m) => !!m.busy), chosen = useModel((m) => (m.dotEdit && m.dots && m.dotEdit.of === m.dots.points ? m.dotEdit.chosen : null));
  const stands = !cut || !join ? null : plug?.plug ? plug.needsMm3[join.on] : join.kind === 'none' || join.kind === 'filament' || join.kind === 'dowel' || join.on === 'body' ? cut.standsMm3 : null;
  return (
    <>
      <Card of="check" help={area ? helpLines('All of the skin that is colored stays on what comes off. Nothing is cut yet.', 'If arms or legs lie in front of it, it cannot be put back on around them. Take those off first, then this part.', 'Go back to add a place or leave one out.') : helpLines('The model is see-through, so that you see the cut and what holds the parts together inside it. Nothing is cut yet.', kind !== 'straight' && 'Right-click a dot, or choose it and press Delete, to take it away.', 'Drag the connector to move it over the cut. Drag its end to tilt it.', 'Magnets can be put in after the cut, under Pegs and pins.')}>{area ? 'Check what is colored. All of it comes off.' : kind === 'straight' ? 'Choose what holds the two parts together.' : 'Drag a dot to move the line. Click the line to add one.'}</Card>
      {kind !== 'straight' && <SeamDoubts />}
      {kind === 'draw' && <InTheWay />}
      {chosen !== null && kind !== 'straight' && <button type="button" className="btn tool-dot" disabled={busy} data-testid="tool-dot-away" onClick={deleteChosenDot}><Trash2 aria-hidden /> Take dot {chosen + 1} away</button>}
      {area && (
        <>
          <p className="tool-line" role="status" data-testid="tool-edge">{kind === 'click' && (picked?.areas.length ?? 0) > 1 ? 'The colored places come off, cut along their whole edge. Those that touch become one piece.' : 'The colored area comes off as one piece, cut along its whole edge.'}</p>
          <label className="check"><input type="checkbox" checked={area.hold} disabled={busy} data-testid="tool-edge-hold" onChange={(e) => holdArea(e.target.checked)} /> Add a connector where it fits</label>
          <p className="hint">On a detailed model this can take ten minutes or more. You can stop it at any time.</p>
        </>
      )}
      {cut && join && (
        <>
          <ConnectorPictures value={join.kind} disabled={busy} label="What holds the parts together" testId="tool-join" onChoose={(k) => changeJoin({ kind: k })} />
          {join.kind !== 'none' && join.kind !== 'filament' && join.kind !== 'dowel' && <Either label={`${HOLDER[join.kind]} on`} value={join.on} testId="tool-side" disabled={busy} onChoose={(on) => changeJoin({ on })} of={[{ value: 'body', name: `${HOLDER[join.kind]} on the body` }, { value: 'part', name: 'On the part' }]} />}
          {join.kind !== 'none' && join.kind !== 'filament' && (ownPlug(cut, join) ? <PlugSliders shape={join.shape} disabled={busy} />
            : <JoinSliders of={toolCut.of ?? 'tool '} kind={join.kind} made={null} hand={join.tune} disabled={busy} testId="tool-sizes" fold={(rest) => <Fold title="Place and tilt" testId="tool-place">{rest}</Fold>} />)}
          {join.kind === 'none' && !join.by && !working && <p className="tool-line" role="status" data-testid="tool-too-small">Too small for a connector: glue it on.</p>}
          {smaller && <p className="tool-line" role="status" data-testid="tool-smaller">Made smaller, so that it fits here.</p>}
          {!working && <p className="tool-line" data-testid="tool-prints">{stands === null ? 'With this on the part, the part cannot stand on the cut.' : stands < splitterDefaults.wayUp.leastMm3 ? 'The part prints standing on this cut, without support.' : `Standing on this cut, the part needs about ${stands < 1000 ? `${Math.max(10, 10 * Math.round(stands / 10))} mm³` : `${(stands / 1000).toFixed(1)} cm³`} of support.`}</p>}
          {ownPlug(cut, join) && join.kind !== 'none' && <p className="hint">Sizes are estimates until you have printed one.</p>}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ step three */

function DoneCut() {
  const made = useCutTool((s) => s.made)!, m = useModel(), part = m.now.parts.find((p) => p.key === made.piece), name = part ? partNamed(m, part) : '', field = useRef<HTMLInputElement>(null), [text, setText] = useState(name);
  useEffect(() => { field.current?.focus({ preventScroll: true }); field.current?.select(); }, [made]);
  useEffect(() => setText(name), [name]);
  const keep = (): void => { if (text.trim() && text !== name) renamePart(made.piece, text); };
  return (
    <>
      <Card of="done" help={helpLines('Undo takes the cut back, together with its connector.', 'Finish goes back to the whole splitter: there you can print, and change what holds the parts.')}>{made.others?.length ? `${made.others.length + 1} pieces are off. Name the chosen one here, if you like; the others are in the list of parts.` : 'It is off. Give it a name, if you like.'}</Card>
      <label className="tool-name">Name of the new part
        <input ref={field} className="text-input" value={text} maxLength={80} data-testid="tool-name" onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); keep(); another(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (text === name) void cancelTool(); else setText(name); } }} />
      </label>
      <p className="tool-line" role="status">Now there are {m.now.parts.length} parts.</p>
    </>
  );
}

/** The small panel beside the model. */
export function ToolPanel() {
  const tap = useTap(), s = useCutTool(), m = useModel(), kind = s.kind!, can = canGoOn(s, m), text = s.problem?.text ?? m.problem;
  // Enter goes on; Shift leaves out as long as it is held; Backspace takes the last click away.
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Shift') return useCutTool.setState({ shift: e.type === 'keydown' });
      // Else the browser goes to its menu.
      if (e.key === 'Alt' && useCutTool.getState().brush) { e.preventDefault(); return useCutTool.setState({ alt: e.type === 'keydown' }); }
      if (e.type === 'keydown' && (e.key === 'Tab' || e.key.startsWith('Arrow'))) useCutTool.setState({ keys: true });
      const t = e.target as HTMLElement | null;
      if (e.type !== 'keydown' || e.ctrlKey || e.metaKey || e.altKey || t?.matches('input:not([type="checkbox"], [type="range"]), textarea, select, button, summary, a') || document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')) return;
      const now = useCutTool.getState(), clicking = now.kind === 'click' && now.step === 'choose';
      if (e.key === 'Enter' ? now.keys && t?.matches('.parts-canvas') && clicking : !(clicking && now.points.length && (e.key === 'Backspace' || e.key === 'Delete'))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) { if (e.key === 'Enter') goOn(); else removePoint(now.points.length - 1); }
    };
    const away = (): void => useCutTool.setState({ shift: false, alt: false }), mouse = (): void => useCutTool.setState({ keys: false });
    window.addEventListener('pointerdown', mouse, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    window.addEventListener('blur', away);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('keyup', key, true); window.removeEventListener('blur', away); window.removeEventListener('pointerdown', mouse, true); };
  }, []);
  const [Icon, word] = s.step === 'done' ? [CirclePlus, 'Take off another'] as const : s.step === 'check' ? [Scissors, kind === 'straight' ? 'Cut here' : 'Cut it off'] as const : [Check, kind === 'draw' ? 'Close the line' : s.plan ? 'Make it a part' : 'Check the cut'] as const;
  return (
    <aside className="tool-panel inspector" aria-label={tap(NAMES[kind])} data-testid="tool-panel">
      <div className="tool-body">
        {s.step === 'done' ? <DoneCut key={s.made!.piece} /> : s.step === 'check' ? <CheckCut /> : kind === 'click' ? <ChooseClick /> : kind === 'draw' ? <ChooseDraw /> : <ChooseStraight />}
        <HideOthers />
      </div>
      <div className="tool-end">
        {/* Beside the button it explains: in the list above it could be out of sight in a small window. */}
        {text && (
          <div className="tool-problem" role="alert" data-testid="tool-problem">
            <p><Tap>{text}</Tap></p>
            <UnlockOffer text={text} />
            {(s.problem?.fix === 'flat' || s.problem?.fix === 'both') && <button type="button" className="btn" data-testid="tool-fix-flat" onClick={() => void flatten()}>Cut flat here instead</button>}
            {s.problem?.fix === 'front' && <button type="button" className="btn" data-testid="tool-fix-front" onClick={takeFront}><Scissors aria-hidden /> Take the front part off first</button>}
            {(s.problem?.fix === 'draw' || s.problem?.fix === 'both') && kind === 'click' && <button type="button" className="btn" data-testid="tool-fix-draw" onClick={() => changeTool('draw')}><Spline aria-hidden /> Draw around it</button>}
          </div>
        )}
        <button type="button" className="btn btn-primary btn-main" disabled={!can} data-testid="tool-go" data-tried={s.step === 'check' && s.tried ? 'yes' : undefined} onClick={goOn}><Icon aria-hidden /> {word}</button>
        {s.asking && <AskLeave />}
        {s.step === 'done' && <button type="button" className="btn tool-finish" data-testid="tool-finish" onClick={closeTool}>Finish</button>}
      </div>
    </aside>
  );
}
/** Before what was put on the model is lost: in the middle of the screen, where it is seen. */
function AskLeave() {
  const set = useCallback((el: HTMLDivElement | null) => { dialogFocus(el); el?.querySelector<HTMLButtonElement>('[data-testid="tool-stay"]')?.focus(); }, []), stay = (): void => void cancelTool();
  return createPortal(
    <div className="modal-backdrop" onClick={stay}>
      <div ref={set} tabIndex={-1} className="modal shape-dialog" role="alertdialog" aria-modal="true" aria-labelledby="tool-asks-title" aria-describedby="tool-asks-text" data-testid="tool-asks" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') stay(); else trapTab(e, e.currentTarget); }}>
        <div className="modal-head"><h2 id="tool-asks-title">Leave this tool?</h2></div>
        <p id="tool-asks-text">What you put on the model here is lost.</p>
        <div className="modal-actions">
          <button type="button" className="btn" data-testid="tool-leave" onClick={closeTool}>Leave</button>
          <button type="button" className="btn btn-primary" data-testid="tool-stay" onClick={stay}>Stay</button>
        </div>
      </div>
    </div>, document.body);
}
/** Over the model while a tool is open: from where to look, and what is being worked out. */
export function ToolOver() {
  const { kind, step, looked, working } = useCutTool(), busy = useModel((s) => !!s.busy), text = busy ? null : working ?? (kind === 'click' && step === 'choose' && !looked ? 'Looking the model over. You can click already.' : null);
  return (
    <>
      {text && <div className="model-note"><div className="model-busy" role="status" data-testid="tool-working"><span className="spinner" aria-hidden /><Tap>{text}</Tap></div></div>}
    </>
  );
}

/** What the tool shows on the model itself. Called after everything else that sets up the view. */
/** The middle of a line and how far it reaches from there. */
function roundOf(line: Vec3[]): { middle: Vec3; radiusMm: number } {
  const middle = [0, 1, 2].map((k) => line.reduce((sum, p) => sum + p[k]!, 0) / line.length) as Vec3;
  return { middle, radiusMm: Math.max(...line.map((p) => Math.hypot(...p.map((v, k) => v - middle[k]!)))) };
}
export function useToolView(view: RefObject<PartsView | null>): void {
  const { kind, step, part, points, picked, hover, problem, area, brush, brushMm, less, alt, painting } = useCutTool(), edge = step === 'check' && !!area, plane = useModel((s) => s.plane), selected = useModel((s) => s.selected), clicking = kind === 'click' && step === 'choose';
  useEffect(() => {
    if (!clicking || brush) return;
    const v = view.current;
    v?.setChoosing(true);
    v?.setHovering(true);
    return () => { v?.setChoosing(false); v?.setHovering(false); };
  }, [clicking, brush, view]);
  const brushes = clicking && brush, away = takesAway({ less, alt });
  useEffect(() => {
    if (!brushes) return;
    const v = view.current;
    if (v) v.brushMost = splitterDefaults.heal.strokeMost;
    return () => v?.setBrush(null);
  }, [brushes, view]);
  useEffect(() => { if (brushes) view.current?.setBrush(brushMm, away ? '#c2255c' : '#1a8f49'); }, [brushes, brushMm, away, view]);
  useEffect(() => { if (!painting) view.current?.endBrush(); }, [painting, view]);
  const shape = clicking ? picked?.shape ?? null : edge ? area.shape : null;
  useEffect(() => {
    if (!clicking && !edge) return;
    const v = view.current;
    v?.setTaken(shape);
    return () => v?.setTaken(null);
  }, [clicking, edge, part, shape, view]);
  useEffect(() => {
    const v = view.current, marks = clicking ? points : problem?.at?.map((at) => ({ at, out: true, warn: true as const })) ?? [];
    v?.setLit(kind ? part : null, clicking ? hover?.shape ?? null : null, marks);
  }, [kind, clicking, part, points, hover, problem, view]);
  // Once, when the cut is first there, from nearby: from afar it is small, and seen from its edge it would only be a line. After it, all of the model again.
  const way = useCutTool((s) => (s.step === 'check' ? s.cut?.way ?? null : null)), seen = useRef<{ was: Vec3; now: Vec3 } | null>(null);
  useEffect(() => {
    if (step !== 'check' && seen.current) { view.current?.fit(step === 'done' ? seen.current.now : seen.current.was); seen.current = null; }
    if (!way || seen.current) return;
    seen.current = view.current?.seeCut(way, roundOf(useCutTool.getState().line!)) ?? null;
  }, [step, way, view]);
  // The sheet of a straight cut would stand before the cut face.
  const hides = kind === 'straight' && step === 'check';
  useEffect(() => {
    if (!hides || !plane) return;
    const v = view.current;
    v?.setPlane(selected, null);
    return () => { const now = useModel.getState(); v?.setPlane(now.selected, now.plane ? { normal: now.plane.normal, offset: dot(now.plane.point, now.plane.normal) } : null); };
  }, [hides, plane, selected, view]);
}
/** A click on a dot: the first one of an open line closes it. False: not this tool's. */
export function toolDot(i: number, act: 'choose' | 'remove'): boolean {
  const { kind, step } = useCutTool.getState(), d = useModel.getState().dots;
  if (kind !== 'draw' || step !== 'choose' || act !== 'choose' || i || !d || d.closed || d.points.length < 3) return false;
  chooseDot(null);
  closeDots();
  return true;
}

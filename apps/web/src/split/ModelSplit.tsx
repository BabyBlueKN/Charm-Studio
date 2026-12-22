/** A 3D model opened in the 3D Splitter: the model in the middle with the Together-Apart slider below it, what to do with it on the right. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { ArrowDownToLine, ArrowLeft, Bandage, Spline, Undo2, Redo2, Trash2, CircleDot, Box, CircleCheck, Download, Eraser, Eye, EyeOff, Feather, Maximize, Minus, MousePointerClick, Palette, Pencil, PenLine, Plus, Puzzle, RotateCw, ScanEye, ScanSearch, Scissors, Sparkles, SplitSquareHorizontal, TriangleAlert, X } from 'lucide-react';
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import { PartsView, type LaidOut, type PlannedCut } from '@charm-studio/render';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { useShownTheme } from '../ui/theme';
import {
  closeDots, followGrooves, startDots, stopDots, undoDot, cutAlongSeam, chooseDot, deleteDot, deleteChosenDot, dragDot, insertDot, undoDots, redoDots, dotSteps, seamDots,
  aim, changeChoice, chooseAt, divideAlong, strokeMissed, divideWith, enhanceModel, lightenModel, stopStep, lighterOf, uncut, startDivide, joinColours, leaveColour, splitColours, unitsOf, drawAround, loopAround, loopStarted, showMarks, smoothRough, clearChoice, closeModel, cutModel, drawCut, hidePart, isCut, leaveModel, makeBase, partNamed, propose, renamePart, repairModel, resizeModel, saveParts, saveTestPiece, selectedPart, selectPart, setBase, setHollow, setPegs, setPegJoint, pickPegJoint, jointKey, setPlane, splitOff, startBase, startChoosing, waysNow, setSpotSize, smoothModel, startMend, startSpots, togglePlace, useModel,
  viewOfModel, WAYS, type ModelPart,
} from './model';
import { CONNECTORS, LINE_MOST, dot, hollowOf, reach, sizeFromFile, type ConnectorChoice } from './recipe';
import { FilamentSection, SpoolsPage } from './Filaments';
import { arrange, plateOf, useSplitPrinter } from './plates';
import { AssistantSection } from './AssistantSection';
import { AutoSection, PrintSection } from './PrintSection';
import { usePrinting } from '../printing/printing';
import type { Health } from './worker';
import type { MeshIssueKind, PegShape } from '@charm-studio/mesh';
import { colourName, CONNECTOR_NAMES, connectorLine, groupWords, lighterWords } from './clean';
import './split.css';

const colourOf = (p: ModelPart): string => splitterDefaults.partColours[(p.number - 1) % splitterDefaults.partColours.length]!;
const two = (v: number): number => Math.round(v * 100) / 100;

export function ModelSplit() {
  const [most, setMost] = useState<number>(splitterDefaults.autoSplit.mostParts);
  const opening = useModel((s) => s.phase === 'opening'), name = useModel((s) => s.name);
  return (
    <section className="model-split" aria-label={`3D model ${name}`} data-testid="model-split">
      <div className="model-view">
        <View />
        <Busy />
        {!opening && <ViewBar />}
      </div>
      <aside className="model-side inspector" aria-label="Cut and parts">
        <button type="button" className="btn place-back" onClick={leaveModel} data-testid="model-back"><ArrowLeft aria-hidden /> Back</button>
        {!opening && <><Problem /><CheckSection /><SizeSection /><AutoSection most={most} setMost={setMost} /><AssistantSection /><ObjectSection most={most} /><CutSection /><RepairSection /><SpotSection /><EnhanceSection /><LighterSection /><BaseSection /><HollowSection /><PegSection /><PrintSection /><FilamentSection /><PartsSection /></>}
      </aside>
      <SpoolsPage />
    </section>
  );
}

/* ------------------------------------------------------------------ the 3D view */

function View() {
  const host = useRef<HTMLDivElement>(null), view = useRef<PartsView | null>(null), theme = useShownTheme();
  const [lost, setLost] = useState(false);
  const { now, hidden, selected, plane, places, kept, apart, byPart, drawing, dots, dotEdit, choosing, choice, base, joined, tallMm, turns, phase, info, links, spots, around, dividing, marking, plan, pegPick, seeInside } = useModel(), clicking = choosing || (!!spots && !around) || !!plan?.edit;
  const picture = info?.picture ?? null;

  useLayoutEffect(() => {
    let v: PartsView;
    try {
      v = new PartsView(host.current!, {
        onPart: (id) => {
          // A click on a peg (the parts apart) chooses its joint, to change its peg by hand.
          const peg = id && useModel.getState().joined?.pegs.find((p) => p.id === id);
          if (peg) return pickPegJoint(jointKey(...peg.between));
          if (id || useModel.getState().now.parts.length > 1) selectPart(id);
        },
        onPlace: togglePlace,
        onSpot: (id, from, way) => chooseAt(id, from, way),
        onDot: (i, act) => (act === 'remove' ? deleteDot(i) : chooseDot(i)),
        onDotDrag: (i, id, from, way, done) => dragDot(i, id, from, way, done),
        onSeamInsert: (gap, id, from, way) => insertDot(gap, id, from, way),
        onLoop: (id, eye, ways) => loopAround(id, eye, ways),
        onLoopStart: loopStarted,
        onStroke: (id, eye, ways) => void divideAlong(id, eye, ways),
        onStrokeMissed: strokeMissed,
        onLine: (line) => {
          const key = useModel.getState().selected;
          if (!line || !key) return;
          // The line was drawn where the part is shown; the cut belongs where the part really is.
          const off = v.offsetOf(key);
          setPlane({ normal: line.normal, point: line.point.map((x, k) => x - off[k]!) as [number, number, number] });
        },
      });
    } catch {
      setLost(true); // no graphics in this browser
      return;
    }
    view.current = v;
    viewOfModel.picture = () => v.picture();
    viewOfModel.view = v;
    return () => {
      viewOfModel.picture = viewOfModel.view = null;
      view.current = null;
      v.dispose();
    };
  }, []);

  useEffect(() => view.current?.setTheme(theme), [theme]);
  useEffect(() => view.current?.setPicture(picture), [picture]);
  const items = useMemo(() => {
    const mine = joined?.now === now ? joined : null, part = (key: string): ModelPart => now.parts.find((p) => p.key === key)!;
    return [
      ...now.parts.map((p) => ({ id: p.key, shape: mine?.shapes[p.key] ?? p.shape, way: p.way, visible: !hidden.includes(p.key), tint: colourOf(p) })),
      // A peg stays halfway between its two parts.
      // The pegs of the joint being chosen by hand stand out.
      ...(mine?.pegs ?? []).map(({ id, shape, between: [a, b] }) => ({ id, shape, way: part(a).way.map((v, k) => (v + part(b).way[k]!) / 2) as [number, number, number], visible: !hidden.includes(a) && !hidden.includes(b), tint: jointKey(a, b) === pegPick ? splitterDefaults.choiceColour : splitterDefaults.pegs.colour, loose: true, clickable: true, connector: true })),
    ];
  }, [now, hidden, joined, pegPick]);
  useEffect(() => view.current?.setParts(items), [items]);
  useEffect(() => view.current?.setLinks(links), [links]);
  const shown = useModel((s) => (s.onPlate ? waysNow(s) : null)), stay = useModel((s) => s.lay.stay), printer = useSplitPrinter((s) => s.id), catalog = usePrinting((s) => s.catalog);
  const laid = useMemo(() => {
    if (!shown) return null;
    const plate = plateOf(catalog, printer), lays = shown.now.parts.filter((p) => !hidden.includes(p.key)).map(({ key }) => ({ id: key, ...shown.parts[key]![stay.includes(key) ? 'stands' : 'turned'] })), places = arrange(lays, plate), n = Math.max(0, ...places.map((p) => p.plate + 1)), pitch = plate.widthMm + splitterDefaults.plates.betweenMm, left = ((n - 1) * pitch) / -2;
    return {
      plates: Array.from({ length: n }, (_, i) => ({ x: left + i * pitch, y: 0, widthMm: plate.widthMm, depthMm: plate.depthMm })),
      parts: Object.fromEntries(places.map((o) => {
        const { turn: [a, b, up], move } = lays.find((l) => l.id === o.id)!, x = left + o.plate * pitch + o.x;
        // A quarter turn: what went along x goes along y.
        return [o.id, o.quarter ? { turn: [b.map((v) => -v) as Vec3, a, up], at: [x - move[1], o.y + move[0], move[2]] } : { turn: [a, b, up], at: [x + move[0], o.y + move[1], move[2]] }] as [string, LaidOut['parts'][string]];
      })),
    };
  }, [shown, stay, printer, catalog, hidden]);
  useEffect(() => view.current?.setLaid(laid), [laid]);
  const plates = laid?.plates.length ?? 0, seen = plates ? printer : null;
  useEffect(() => { if (useModel.getState().phase === 'open') view.current?.fit(true); }, [plates, seen]);
  useEffect(() => view.current?.setApart(apart), [apart]);
  useEffect(() => view.current?.select(selected), [selected]);
  useEffect(() => view.current?.setSingleColours(byPart), [byPart]);
  // See inside: not on the plates, where the parts lie apart and there is nothing to plan.
  useEffect(() => view.current?.setSeeInside(seeInside && !laid), [seeInside, laid]);
  // The cuts of Split it for me that are in the plan: flat ones by their plane, at the one place near its point; those along an edge by the line they follow.
  const planned = useMemo((): PlannedCut[] => (plan ? plan.items.filter((i) => i.on).flatMap((i): PlannedCut[] => (i.plane && i.seam !== 'edge' ? [{ part: plan.part, plane: { normal: i.plane.normal, offset: dot(i.plane.point, i.plane.normal), point: i.plane.point } }] : i.edge ? [{ part: plan.part, loop: i.edge.loop }] : [])) : []), [plan?.part, plan?.items]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => view.current?.setPlanned(planned), [planned]);
  useEffect(() => view.current?.setPlane(selected, plane ? { normal: plane.normal, offset: dot(plane.point, plane.normal) } : base && { normal: WAYS.flat, offset: base.at }), [selected, plane, base]);
  useEffect(() => view.current?.setPlaces((places ?? []).map((p) => ({ id: p.id, positions: p.positions, indices: p.indices, chosen: !kept.includes(p.id), ...(spots && { colour: splitterDefaults.choiceColour }), ...(marking && { colour: splitterDefaults.check.colour }) }))), [places, kept, spots, marking]);
  useEffect(() => view.current?.setDrawing(drawing), [drawing]);
  useEffect(() => view.current?.setChoosing(clicking), [clicking]);
  useEffect(() => view.current?.setLooping(!!around || !!dividing, !!dividing, LINE_MOST), [around, dividing]);
  useEffect(() => view.current?.setDotting(!!dots), [dots]);
  const chosenDot = dotEdit && dots && dotEdit.of === dots.points ? dotEdit.chosen : null;
  useEffect(() => view.current?.setSeam(dots?.part ?? null, dots?.part ? { line: dots.seam?.line ?? new Float32Array(), dots: Float32Array.from(dots.points.flat()), closed: !!dots.seam?.closed, chosen: chosenDot, through: Float32Array.from(seamDots(dots).flat()) } : null), [dots, chosenDot]);
  // While drawing dots: Enter closes the loop, Backspace or Delete takes the chosen dot away (Backspace the last one when none is chosen),
  // The panel takes Backspace and Delete itself, to keep the focus. Escape, undo and redo are the app's: see `cancelModel` and `undoModel`.
  useEffect(() => {
    if (!dots) return;
    const key = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || (e.key === 'Enter' && t?.tagName === 'BUTTON')) return;
      // Not for a window over the model, nor for what is outside it.
      if (document.querySelector('[role="dialog"], dialog[open]') || (t && t !== document.body && !t.closest('.model-split'))) return;
      if (e.key !== 'Enter' && t?.closest('.dots-panel')) return;
      const act = { Enter: closeDots, Backspace: deleteChosenDot, Delete: () => { const s = useModel.getState(), c = s.dotEdit && s.dots && s.dotEdit.of === s.dots.points ? s.dotEdit.chosen : null; if (c !== null) deleteDot(c); } }[e.key];
      if (!act) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) act();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [!!dots]); // eslint-disable-line react-hooks/exhaustive-deps
  const planShown = plan && { ...plan.shown, picks: [] };
  useEffect(() => view.current?.setChoice(choice?.part ?? plan?.part ?? null, choice ?? planShown, splitterDefaults.choiceColour), [choice, plan?.shown]); // eslint-disable-line react-hooks/exhaustive-deps
  // Another size or way up: show all of it again.
  useEffect(() => {
    const p = useModel.getState().now.parts[0];
    if (phase !== 'open' || !p) return;
    view.current?.fit(true);
  }, [phase, tallMm, turns]);
  const low = Math.min(...now.parts.map((p) => p.min[2])), wide = now.parts.length ? Math.max(...[0, 1].map((k) => Math.max(...now.parts.map((p) => p.max[k]!)) - Math.min(...now.parts.map((p) => p.min[k]!)))) : 0;
  useEffect(() => { if (wide) view.current?.setGround(wide, low); }, [wide, low]);

  return (
    <div className={`parts-view${clicking ? ' choosing' : ''}`} ref={host} data-testid="parts-view">
      {lost && <p className="model-lost" role="alert">This browser cannot show 3D. Turn on graphics acceleration in its settings, or use another browser.</p>}
      {phase === 'open' && !lost && <button type="button" className="btn model-fit" title="Show the whole model" data-testid="model-fit" onClick={() => view.current?.fit()}><Maximize aria-hidden /> Show all</button>}
    </div>
  );
}

function Busy() {
  const busy = useModel((s) => s.busy), opening = useModel((s) => s.phase === 'opening'), drawing = useModel((s) => s.drawing), finding = useModel((s) => s.finding), stoppable = useModel((s) => s.stoppable);
  return (
    <div className="model-note" role="status">
      {busy ? <span className="model-busy" data-testid="model-busy"><span className="spinner" aria-hidden="true" /> {busy} {opening && <button type="button" className="btn" onClick={closeModel}>Cancel</button>}{stoppable && <button type="button" className="btn" data-testid="step-stop" onClick={stopStep}>Cancel</button>}</span>
        : finding ? <span className="model-busy" data-testid="model-finding"><span className="spinner" aria-hidden="true" /> {finding}</span>
        : drawing ? <span className="model-busy">Drag a line across the model. <button type="button" className="btn" onClick={() => setPlane(null)} data-testid="draw-stop">Cancel</button></span> : null}
    </div>
  );
}

function ViewBar() {
  const apart = useModel((s) => s.apart), byPart = useModel((s) => s.byPart), seeInside = useModel((s) => s.seeInside), several = useModel((s) => s.now.parts.length > 1), onPlate = useModel((s) => s.onPlate && !!waysNow(s)), coloured = useModel((s) => !!s.info?.coloured);
  // See inside works with one part too: a plan or a cut is set up on it before there are more. On the plates only Colour by part is left.
  if (onPlate && !(several && coloured)) return null;
  return (
    <div className="model-bar">
      {several && !onPlate && <label className="apart">
        <span>Together</span>
        <input type="range" min={0} max={100} step={1} value={Math.round(apart * 100)} aria-label="Move the parts apart" aria-valuetext={apart === 0 ? 'Together' : apart === 1 ? 'Fully apart' : `${Math.round(apart * 100)} percent apart`} data-testid="apart" onChange={(e) => useModel.setState({ apart: Number(e.target.value) / 100 })} />
        <span>Apart</span>
      </label>}
      {!onPlate && <button type="button" className={`btn${seeInside ? ' on' : ''}`} aria-pressed={seeInside} title="Fade the model, to see the planned cuts (orange) and the pegs (blue-green) inside it. Plugs and bars inside the parts are not shown yet." data-testid="see-inside" onClick={() => useModel.setState({ seeInside: !seeInside })}><ScanEye aria-hidden /> See inside</button>}
      {several && coloured && <button type="button" className={`btn${byPart ? ' on' : ''}`} aria-pressed={byPart} title="Show each part in a colour of its own" data-testid="by-part" onClick={() => useModel.setState({ byPart: !byPart })}><Palette aria-hidden /> Colour by part</button>}
    </div>
  );
}

/* ------------------------------------------------------------------ the right side */

const FAULTS: Record<Health['issues'][number]['kind'], string> = {
  'bad-numbers': 'Some of it is damaged.',
  open: 'Its surface has holes.',
  'non-manifold': 'Some surfaces meet in a way no real object can.',
  flipped: 'Some of its surface is inside out.',
  duplicates: 'Some of its surface is there twice.',
  'inside-out': 'Some of it is inside out.',
  flat: 'Some pieces have no thickness.',
  'overlapping-shells': 'Some of its pieces run into each other.',
  'self-intersecting': 'Its surface passes through itself in some places.',
};

function Problem() {
  const problem = useModel((s) => s.problem), health = useModel((s) => s.health);
  return (
    <>
      {problem && <p className="model-warning" role="alert" data-testid="model-problem"><TriangleAlert aria-hidden /> {problem}</p>}
      {health && !health.ready && (
        <div className="model-warning" role="alert" data-testid="model-faults">
          <TriangleAlert aria-hidden />
          <div>
            <strong>This model can’t be cut yet.</strong> {health.issues.map((i) => FAULTS[i.kind]).join(' ')} Repair it in another program and open it again. Your file was not changed.
          </div>
        </div>
      )}
    </>
  );
}

/** What each fault is, for someone who does not know the words, and whether the app gets past it. */
const CHECKS: Record<Health['issues'][number]['kind'], { what: string; blocks: boolean }> = {
  'bad-numbers': { what: 'Damaged numbers in the file', blocks: true },
  open: { what: 'Holes or gaps in the surface', blocks: true },
  'non-manifold': { what: 'Surfaces that meet in a way no real object can', blocks: true },
  flipped: { what: 'Surface turned inside out', blocks: true },
  duplicates: { what: 'Surface that is there twice', blocks: true },
  'inside-out': { what: 'Pieces that are inside out', blocks: true },
  flat: { what: 'Pieces with no thickness', blocks: true },
  'overlapping-shells': { what: 'Pieces that run into each other', blocks: true },
  'self-intersecting': { what: 'Surface that passes through itself', blocks: false },
};

/** Checked as it is opened: what is wrong with the model, and where. Rough surface comes a moment later and can be made smooth at once. */
function CheckSection() {
  const L = useLengths(), { health, marking, busy, places, rough, now } = useModel();
  if (!health) return null;
  // Rough places belong to the model as it was opened: once it is cut or made smooth, Smooth a spot is the way.
  const issues = health.issues.filter((i) => i.count > 0), whole = now.parts.length === 1 && now.parts[0]!.key === '0', bumps = whole ? (rough?.places.length ?? 0) : 0;
  const show = (kind: MeshIssueKind | 'rough') => (
    <button type="button" className={marking === kind ? 'btn on' : 'btn'} aria-pressed={marking === kind} disabled={!!busy} data-testid={kind === 'rough' ? 'check-show-rough' : 'check-show'} onClick={() => showMarks(kind)}>
      {marking === kind ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {marking === kind ? 'Hide' : 'Show where'}
    </button>
  );
  return (
    <Section kind="shape" icon={ScanSearch} title="Check the model" id="model-check">
      {!whole && issues.length > 0 && <p className="hint">As the model was opened. Undo the cuts to see where.</p>}
      {!issues.length && !bumps ? (
        <p className="hint" data-testid="check-fine"><CircleCheck aria-hidden className="check-ok" /> No holes, gaps or broken surface found.{health.ready && whole && (!rough ? ' Looking for rough surface…' : rough.failed ? ' Rough surface could not be checked.' : ' No rough surface either.')}</p>
      ) : (
        <>
          <p className="hint">{!health.ready ? 'These have to be repaired before it can be cut:' : 'It can be cut. These places may still print badly:'}</p>
          <ul className="check-list" data-testid="check-list">
            {issues.map((i) => (
              <li key={i.kind} data-testid="check-issue">
                <span>{CHECKS[i.kind].what}<small>{i.count === 1 ? 'in 1 place' : `${i.count} found`}{!CHECKS[i.kind].blocks && ' · it can still be cut'}</small></span>
                {i.shown > 0 && whole && show(i.kind)}
              </li>
            ))}
            {bumps > 0 && (
              <li data-testid="check-rough">
                <span>Rough surface<small>{bumps === 1 ? '1 place' : `${bumps} places`}, bumps of about {L.len(Math.max(...rough!.roughMm), 2)}{Math.max(...rough!.roughMm) < splitterDefaults.check.printMm && ' · probably too shallow to show in a print'}</small></span>
                {show('rough')}
              </li>
            )}
          </ul>
          {health.ready && whole && (!rough ? <p className="hint">Looking for rough surface…</p> : rough.failed && <p className="hint" data-testid="check-rough-failed">Rough surface could not be checked.</p>)}
          {marking && <p className="hint" role="status" data-testid="check-shown">{places === null ? 'Finding the places…' : places.length ? `Shown in red on the model: ${places.length === 1 ? '1 place' : `${places.length} places`}, seen through it.` : 'There is nothing to show for this one.'}</p>}
          {bumps > 0 && <button type="button" className="btn btn-main" disabled={!!busy} data-testid="check-smooth" onClick={() => void smoothRough(true)}><Eraser aria-hidden /> Smooth the rough places</button>}
        </>
      )}
    </Section>
  );
}

function SizeSection() {
  const L = useLengths();
  const { info, tallMm, turns, now, busy } = useModel();
  if (!info) return null;
  const high = info.size[turns % 2 ? 1 : 2], deep = info.size[turns % 2 ? 2 : 1], k = tallMm / high;
  const only = now.cuts.length && now.parts.length === 1 ? now.parts[0]! : null; // a base makes it lower
  const size = L.size(only ? (only.max.map((v, i) => v - only.min[i]!) as [number, number, number]) : [info.size[0] * k, deep * k, tallMm], 1);
  return (
    <Section kind="size" title="Size" id="model-size" hint={L.len(tallMm, 1)}>
      {now.cuts.length > 0 ? <p className="hint">The model is {size}. To change its size, undo what you did to it first.</p> : (
        <>
          <NumberField label="Height" value={two(tallMm)} min={splitterDefaults.heightRangeMm[0]} max={splitterDefaults.heightRangeMm[1]} step={5} disabled={!!busy} testId="model-height" onCommit={(v) => void resizeModel(v, turns)} />
          <p className="hint" data-testid="model-size-note">{sizeFromFile(info, tallMm) ? 'This is the size in the file.' : 'Type how tall it should be.'} It is now {size}.</p>
          <button type="button" className="btn" disabled={!!busy} data-testid="model-turn" onClick={() => {
            // The same model on its side: its size stays, so its height is another one.
            const next = (turns + 1) % 4;
            void resizeModel(info.size[next % 2 ? 1 : 2] * k, next);
          }}><RotateCw aria-hidden /> Lying down? Turn it</button>
        </>
      )}
    </Section>
  );
}

const WAY_LIST: { way: keyof typeof WAYS; label: string; from: string }[] = [
  { way: 'side', label: 'Left and right', from: 'From the left' },
  { way: 'front', label: 'Front and back', from: 'From the front' },
  { way: 'flat', label: 'Top and bottom', from: 'From the bottom' },
];

/** The switch for filling and connecting after a split, and the connector to give. */
function CleanChoice({ on, kind, seat, blocked, onChange }: { on: boolean; kind: ConnectorChoice; seat: boolean; blocked: boolean; onChange: (on: boolean, kind: ConnectorChoice, seat: boolean) => void }) {
  const L = useLengths(), gap = useModel((s) => s.pegs.gapMm);
  return (
    <>
      <label className="check"><input type="checkbox" checked={on} disabled={blocked} data-testid="clean-on" onChange={(e) => onChange(e.target.checked, kind, seat)} /> Fill and connect after splitting</label>
      {on && (
        <>
          <label className="field long-choice">
            <span>Connector</span>
            <select value={kind} disabled={blocked} data-testid="clean-connector" onChange={(e) => onChange(on, e.target.value as ConnectorChoice, seat)}>
              {CONNECTORS.map((k) => <option key={k} value={k}>{CONNECTOR_NAMES[k]}</option>)}
            </select>
          </label>
          <p className="hint">Both parts get their hidden sides filled, so the seam stays tight, and each object gets a connector it can stand on while it prints. The fit is loose, to be glued: it uses the room around a peg, {L.len(gap, 2)}, set under Pegs, and has not been print-tested yet.</p>
          <label className="check"><input type="checkbox" checked={seat} disabled={blocked} data-testid="clean-seat" onChange={(e) => onChange(on, kind, e.target.checked)} /> Flat seat under thin parts</label>
          <p className="hint">Where possible, thin patches get a flat underside to help them lie flat for printing. Not print-tested yet.</p>
        </>
      )}
    </>
  );
}

/**
 * The owner's review of a split by colour, before anything is cut: each colour part can stay on the body, and several can be joined as
 * one part (the eyes and the mouth) and split apart again. Part 1, the largest colour, is the body.
 */
/** `children`: what else is chosen for the split with its parts, such as smooth seams, shown under the list. */
function ColourReview({ groups, plan, blocked, children }: { groups: { rgb: number[]; whole?: boolean }[]; plan?: { leave: number[]; joins: number[][] }; blocked: boolean; children?: ReactNode }) {
  const [picked, setPicked] = useState<number[]>([]), units = unitsOf(groups.length, plan);
  // After Join or Split apart the button that was pressed is gone or off: the part it made is where the keyboard goes on.
  const list = useRef<HTMLUListElement>(null), focus = useRef<number | null>(null);
  useEffect(() => {
    if (focus.current === null) return;
    // A part left on the body cannot be ticked: there the keyboard goes on at its button to cut it off after all.
    const box = list.current?.querySelector<HTMLInputElement>(`input[data-first="${focus.current}"]`);
    (box?.disabled ? list.current?.querySelector<HTMLButtonElement>(`button[data-leave="${focus.current}"]`) : box)?.focus();
    focus.current = null;
  });
  // The swatches are for the eye only: the colours are said in words where a part is named for a screen reader.
  const colours = (m: number[]) => [...new Set(m.map((i) => (groups[i]!.whole ? 'several colours' : colourName(groups[i]!.rgb))))].join(' and ');
  const swatch = (i: number) => <span key={i} className="swatch" style={{ background: `rgb(${groups[i]!.rgb.join(',')})` }} aria-hidden />;
  const named = (m: number[]) => (m.length === 1 ? `Part ${m[0]! + 1}` : `Parts ${m.slice(0, -1).map((i) => i + 1).join(', ')} and ${m.at(-1)! + 1}, as one`);
  const about = (m: number[]) => (m.some((i) => groups[i]!.whole) ? <small>small things of several colours, such as the eyes, each whole</small> : null);
  const chosen = picked.filter((i) => units.some((u) => u.members[0] === i && !u.left));
  return (
    <>
      <ul className="choice-list colour-review" data-testid="colour-review" ref={list}>
        <li data-testid="colour-part">{swatch(0)}<span>Part 1<span className="sr-only">, {colours([0])}</span><small>the body, the largest colour</small></span></li>
        {units.map((u) => {
          const first = u.members[0]!, name = `${named(u.members)}, ${colours(u.members)},`;
          return (
            <li key={u.members.join('+')} data-testid="colour-part" className={u.left ? 'left' : ''}>
              <label className="check"><input type="checkbox" checked={chosen.includes(first)} disabled={blocked || u.left} aria-label={`Choose ${name} to join`} data-testid="colour-pick" data-first={first} onChange={(e) => setPicked(e.target.checked ? [...picked, first] : picked.filter((i) => i !== first))} />{u.members.map(swatch)}<span>{named(u.members)}{about(u.members)}{u.left && <small>stays on the body</small>}</span></label>
              {u.members.length > 1 && <button type="button" className="btn" disabled={blocked} aria-label={`Split ${name} apart`} data-testid="colour-split" onClick={() => { splitColours(first); setPicked(picked.filter((i) => i !== first)); focus.current = first; }}>Split apart</button>}
              {/* The words say what a press does, so it is no toggle with a pressed state: that would say the opposite of the words. */}
              <button type="button" className="btn" disabled={blocked} aria-label={u.left ? `Cut off ${name} after all` : `Leave ${name} on the body`} data-testid="colour-leave" data-leave={first} onClick={() => { leaveColour(first, !u.left); setPicked(picked.filter((i) => i !== first)); }}>{u.left ? 'Cut off' : 'Leave on body'}</button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn" disabled={blocked || chosen.length < 2} data-testid="colour-join" onClick={() => { joinColours(chosen.flatMap((f) => units.find((u) => u.members[0] === f)!.members)); setPicked([]); focus.current = Math.min(...chosen); }}>Join as one part</button>
      <p className="hint">Tick two or more to join them as one part, such as the eyes and the mouth. A part left on the body stays attached to it.</p>
      {children}
    </>
  );
}

function ObjectSection({ most }: { most: number }) {
  const L = useLengths(), s = useModel(), { choosing, choice, busy, finding, health } = s, picks = choice?.picks ?? [], [deep, setDeep] = useState<number>(splitterDefaults.deeper.usualMm);
  const [clean, setClean] = useState<{ on: boolean; kind: ConnectorChoice; seat: boolean }>({ on: splitterDefaults.clean.fill, kind: splitterDefaults.clean.connector, seat: splitterDefaults.clean.seat });
  const cleanAsk = clean.on ? { fill: true, connector: clean.kind, seat: clean.seat } : undefined, cleanChoice = (blocked: boolean) => <CleanChoice on={clean.on} kind={clean.kind} seat={clean.seat} blocked={blocked} onChange={(on, kind, seat) => setClean({ on, kind, seat })} />;
  const [smoothSeams, setSmoothSeams] = useState<boolean>(splitterDefaults.clean.smoothSeam);
  const stop = useRef<HTMLButtonElement>(null), gone = useRef<typeof choice | undefined>(undefined);
  // A button that disappears with what it did hands the keyboard on.
  useEffect(() => {
    if (busy || gone.current === undefined || gone.current === choice) return;
    gone.current = undefined;
    stop.current?.focus();
  }, [choice, busy]);
  if (health && !health.ready) return null;
  // What keeps the two splits below from starting, said next to them. How many parts the model has already is no reason: "Parts, at
  // most" counts the parts each split makes (CX-35g).
  const picked = s.selected ? s.now.parts.find((p) => p.key === s.selected) : undefined;
  const why = !s.selected ? 'Click a part on the model or in the list of parts below first: these split the part you choose.'
    : s.hidden.includes(s.selected) ? `${picked ? partNamed(s, picked) : 'The chosen part'} is hidden. Show it again in the list of parts below to split it.`
    : !health ? 'The model is still being checked. This takes a moment.' : null;
  const full = !!why;
  const blocked = !!busy || !health, on = choice && s.now.parts.length > 1 ? s.now.parts.find((p) => p.key === choice.part) : undefined;
  return (
    <Section kind="shape" icon={MousePointerClick} title="Split off an object" id="model-object">
      {!choosing ? (
        <>
          <p className="hint">Find narrow joints or group similar colours on the selected part. These are estimates. Review the list before cutting.</p>
          <button type="button" className="btn btn-main" data-testid="auto-joints" disabled={blocked || full} onClick={() => propose('joints', most)}>Split at joints</button>
          <button type="button" className="btn btn-main" data-testid="auto-colour" disabled={blocked || full} onClick={() => propose('colour', most)}>Split by colour</button>
          {why ? <p className="hint" data-testid="auto-why">{why}</p> : <p className="hint">Each makes up to {most} parts of the selected part, as set under “Parts, at most”.</p>}
          <p className="hint">Take off an arm, an eye or something held in the hands, along its own edge.</p>
          <button type="button" className="btn btn-main" disabled={blocked} data-testid="model-choose" onClick={startChoosing}><MousePointerClick aria-hidden /> Choose an object</button>
        </>
      ) : choice?.groups ? (
        <>
          <p className="hint" data-testid="colour-hint">Estimated parts by colour. Small marks and thin lines stay with the colour around them.{groupWords(choice.notes)}</p>
          <ColourReview groups={choice.groups} plan={choice.plan} blocked={blocked}>
            <label className="check" title="The parts meet along a smooth line where two colours touch, not along the small steps of the model's triangles"><input type="checkbox" checked={smoothSeams} disabled={blocked} data-testid="smooth-seams" onChange={(e) => setSmoothSeams(e.target.checked)} /> Smooth seams between colours</label>
          </ColourReview>
          {cleanChoice(blocked)}
          <button type="button" className="btn btn-primary btn-main" disabled={blocked || unitsOf(choice.groups.length, choice.plan).every((u) => u.left)} data-testid="make-colours" onClick={() => { gone.current = choice; void splitOff(0, cleanAsk, smoothSeams); }}>Make parts</button>
          <button type="button" className="btn" disabled={blocked} onClick={() => setPlane(null)}>Cancel</button>
        </>
      ) : (
        <>
          {choice?.limit && <p className="hint">These joints are estimates. Adjust the objects before you split them off.</p>}
          <p className="hint">{picks.length ? 'Click more to add it, or click something chosen to take it away.' : 'Click the object on the model. Without a mouse: go to the model, turn it with the arrow keys until the object is in the middle, and press Enter.'}</p>
          <p className="sr-only" role="status">{picks.length ? `${picks.length} chosen${on ? ` on ${partNamed(s, on)}` : ''}` : 'Nothing chosen'}</p>
          {picks.length > 0 && (
            <ul className="choice-list" data-testid="choice-list">
              {picks.map((p, i) => (
                <li key={`${p.triangle}`} data-testid="choice">
                  <span>Object {i + 1}<small>{L.len(p.wideMm, 1)} long</small></span>
                  <button type="button" className="btn" disabled={blocked || p.step === 0} aria-label={`Make object ${i + 1} smaller`} data-testid="choice-smaller" onClick={() => changeChoice({ grow: p.triangle, by: -1 })}><Minus aria-hidden /> Smaller</button>
                  <button type="button" className="btn" disabled={blocked || p.step === p.steps - 1} aria-label={`Make object ${i + 1} larger`} data-testid="choice-larger" onClick={() => changeChoice({ grow: p.triangle, by: 1 })}><Plus aria-hidden /> Larger</button>
                  <button type="button" className="icon-btn" disabled={blocked} title="Take it away" aria-label={`Take away object ${i + 1}`} data-testid="choice-drop" onClick={() => { gone.current = choice; changeChoice({ drop: p.triangle }); }}><X size={16} /></button>
                </li>
              ))}
            </ul>
          )}
          {picks.length > 0 && cleanChoice(blocked)}
          {picks.length > 0 && !clean.on && (
            <>
              <NumberField label="Cut deeper" value={two(deep)} min={splitterDefaults.deeper.rangeMm[0]} max={splitterDefaults.deeper.rangeMm[1]} step={0.5} slider={splitterDefaults.deeper.sliderMm} disabled={blocked} testId="choice-deep" onCommit={setDeep} />
              <p className="hint">{deep > 0 ? `It gets a straight block behind it, ${L.len(deep, 1)} beyond its edge, that slides into a hole in the rest with ${L.len(s.pegs.gapMm, 2)} room around it. That gap can be changed under pegs.` : 'Move this up and the object gets a block behind it that slides into the rest, so that it needs no pegs.'}</p>
            </>
          )}
          {picks.length > 0 && <button type="button" className="btn btn-primary btn-main" disabled={blocked || !!finding} data-testid="split-off" onClick={() => { gone.current = choice; void splitOff(clean.on ? 0 : deep, cleanAsk); }}><Scissors aria-hidden /> Split off</button>}
          <div className="choice-end">
            {picks.length > 0 && <button type="button" className="btn" disabled={blocked} data-testid="choice-clear" onClick={() => { gone.current = choice; clearChoice(); }}>Clear</button>}
            <button type="button" className="btn" disabled={blocked} ref={stop} data-testid="choose-stop" onClick={() => setPlane(null)}>Stop choosing</button>
          </div>
        </>
      )}
    </Section>
  );
}

function CutSection() {
  const L = useLengths();
  const s = useModel(), part = selectedPart(s), { plane, kept, busy, health, drawing, dividing } = s, places = plane ? s.places : null;
  const way = plane && WAY_LIST.find((w) => WAYS[w.way] === plane.normal);
  if (health && !health.ready) return null;
  const blocked = !!busy || !health;
  const ends = part && plane ? reach(part, plane.normal) : null, long = ends ? ends[1] - ends[0] : 0, at = plane && ends ? dot(plane.point, plane.normal) - ends[0] : 0;
  const several = (places?.length ?? 0) > 1, chosen = places ? places.length - kept.length : 0;
  return (
    <Section kind="shape" icon={Scissors} title="Cut straight" id="model-cut">
      {!part ? <p className="hint">Click the part you want to cut.</p> : (
        <>
          <p className="hint">{s.now.parts.length > 1 ? <>Cutting <strong>{partNamed(s, part)}</strong>. Click another part to cut that one.</> : 'Choose a way to cut, or draw a line across the model.'}</p>
          <div className="split-ways" role="group" aria-label="Which way to cut">
            {WAY_LIST.map((w) => <button key={w.way} type="button" aria-pressed={way === w} className={way === w ? 'on' : ''} disabled={blocked} data-testid={`model-cut-${w.way}`} onClick={() => aim(WAYS[w.way])}>{w.label}</button>)}
            <button type="button" aria-pressed={drawing || (!!plane && !way)} className={drawing || (plane && !way) ? 'on' : ''} disabled={blocked} data-testid="model-cut-draw" onClick={drawCut}><PenLine aria-hidden /> Draw a line</button>
            <button type="button" aria-pressed={!!s.dots} className={s.dots ? 'on' : ''} disabled={blocked} data-testid="model-cut-dots" onClick={s.dots ? stopDots : startDots}><Spline aria-hidden /> Draw dots</button>
            <button type="button" aria-pressed={!!dividing} className={dividing ? 'on' : ''} disabled={blocked} data-testid="model-divide" onClick={() => startDivide(dividing ? null : splitterDefaults.clean.connector)}><SplitSquareHorizontal aria-hidden /> Divide in two</button>
          </div>
          {s.dots && <DotsPanel />}
          {dividing && (
            <>
              <p className="hint" data-testid="divide-hint">Hold the mouse button and draw a line from outside the part, across it, to outside it again, where it should come apart. The cut goes straight in, the way you look at the model. {dividing.kind === 'none' ? 'Nothing joins the two pieces: they are glued as they are.' : `The smaller piece gets ${dividing.kind === 'auto' ? 'a connector' : CONNECTOR_NAMES[dividing.kind].toLowerCase()} across the new face, with ${L.len(s.pegs.gapMm, 2)} room around it, loose, to be glued. The fit has not been print-tested yet.`} Without a mouse: cut it straight with the buttons above, and join the parts with pegs.</p>
              {dividing.missed && <p className="hint" role="status" data-testid="divide-missed">That line does not cross the part. Start outside it, draw across it and end outside it again.</p>}
              <label className="field long-choice">
                <span>Connector</span>
                <select value={dividing.kind} disabled={blocked} data-testid="divide-connector" onChange={(e) => divideWith(e.target.value as ConnectorChoice)}>
                  {CONNECTORS.map((k) => <option key={k} value={k}>{CONNECTOR_NAMES[k]}</option>)}
                </select>
              </label>
              <button type="button" className="btn" disabled={blocked} data-testid="divide-stop" onClick={() => startDivide(null)}>Cancel</button>
            </>
          )}
          {plane && ends && <NumberField label={way ? way.from : 'Move the cut'} value={two(at)} min={0} max={two(long)} step={0.5} disabled={blocked} testId="model-cut-at" onCommit={(v) => aim(plane.normal, v / long)} />}
          {/* Not the slider of the number: this one moves the cut while it is dragged. */}
          {plane && ends && <input type="range" className="cut-slider" min={0} max={1000} value={Math.round((1000 * at) / long)} aria-label="Move the cut" aria-valuetext={L.len(at, 1)} disabled={blocked} data-testid="model-cut-slide" onChange={(e) => aim(plane.normal, Number(e.target.value) / 1000)} />}
          {plane && !places && !s.problem && !busy && <p className="hint">Looking where it cuts…</p>}
          {places?.length === 0 && <p className="hint" data-testid="model-misses">The cut does not go through this part. Move it.</p>}
          {several && (
            <fieldset className="cut-places" data-testid="cut-places">
              <legend>It goes through {places!.length} places. Turn off the ones to leave whole, or click them in the picture.</legend>
              <ul>
                {places!.map((p, i) => <li key={p.id}><label className="check"><input type="checkbox" checked={!kept.includes(p.id)} disabled={blocked} data-testid="cut-place" onChange={() => togglePlace(p.id)} /> Place {i + 1}<small>about {L.len(2 * Math.sqrt(p.areaMm2 / Math.PI), 1)} wide</small></label></li>)}
              </ul>
            </fieldset>
          )}
          {!!places?.length && (
            <button type="button" className="btn btn-primary btn-main" disabled={blocked || !chosen} data-testid="model-cut-go" onClick={() => void cutModel()}><Scissors aria-hidden /> {several && kept.length ? `Cut ${chosen} of ${places.length} places` : 'Cut here'}</button>
          )}
        </>
      )}
    </Section>
  );
}

/**
 * Drawing a seam dot by dot, as in a drawing program: the line follows the skin, and grooves when asked, and is made smooth. The dots can be
 * changed until the cut is made, also after the loop is closed: dragged, put in between two, taken away, and each change taken back.
 */
function DotsPanel() {
  const L = useLengths(), seeInside = useModel((s) => s.seeInside), d = useModel((s) => s.dots)!, busy = useModel((s) => !!s.busy), back = useModel((s) => dotSteps(s).back), forth = useModel((s) => dotSteps(s).forth), chosen = useModel((s) => (s.dotEdit && s.dots && s.dotEdit.of === s.dots.points ? s.dotEdit.chosen : null));
  const seam = d.seam, n = d.points.length;
  const hint = !n ? 'Click on the model to put down dots around the part, where it should come off. Each dot is joined to the last along the surface.'
    : d.closed ? 'The loop is closed. You can still change it: drag a dot to move it, click the line to add a dot, or right-click a dot to take it away.'
    : `${n} ${n === 1 ? 'dot' : 'dots'}. Keep clicking around the part, then press Enter or Close the loop. Drag a dot to move it, click the line to add a dot between two, right-click a dot to take it away.`;
  // After a dot is taken away from here the focus goes to the one that has its number now, or the one before; with none left, to the model.
  const panel = useRef<HTMLDivElement>(null), refocus = useRef(false);
  const take = (i: number): void => { refocus.current = deleteDot(i, true); };
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    (chosen === null ? document.querySelector<HTMLElement>('.parts-canvas') : panel.current?.querySelector<HTMLElement>(`[data-testid="dots-dot-${chosen}"]`))?.focus();
  }, [d.points]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (chosen !== null) take(chosen);
    else if (e.key === 'Backspace') undoDot();
  };
  return (
    <div className="dots-panel" data-testid="dots-panel" ref={panel} onKeyDown={key}>
      <p className="hint" data-testid="dots-hint">{hint}{n > 0 && seeInside && ' While See inside is on, a dot on the far side moves to the side facing you when you drag it.'}</p>
      <label className="check"><input type="checkbox" checked={d.groove} disabled={busy} data-testid="dots-groove" onChange={(e) => followGrooves(e.target.checked)} /> Follow grooves<small>The line snaps into a groove or hem near the dots, so the seam hides there.</small></label>
      {seam?.closed && <p className="hint" data-testid="dots-flat">{seam.flat ? `Flat: it lies within ${L.len(seam.unevenMm, 1)} of one plane, so it is cut straight across. ${L.len(seam.lengthMm, 0)} around.` : `It bends ${L.len(seam.unevenMm, 1)} away from flat, so it is cut along the line itself, with a flat face behind it for the piece to stand on. ${L.len(seam.lengthMm, 0)} around.`}</p>}
      {n > 0 && (
        <div className="dots-list" role="group" aria-label="The dots, in order. Choose one, then press Delete to take it away." data-testid="dots-list">
          {d.points.map((_, i) => (
            <button key={i} type="button" aria-pressed={chosen === i} aria-label={`Dot ${i + 1}`} className={chosen === i ? 'on' : ''} disabled={busy} data-testid={`dots-dot-${i}`} onFocus={() => chooseDot(i)} onClick={() => chooseDot(i)}>{i + 1}</button>
          ))}
        </div>
      )}
      <div className="dots-steps">
        <button type="button" className="icon" title="Undo the last change to the dots" aria-label="Undo the last change to the dots" disabled={busy || !back} data-testid="dots-back" onClick={undoDots}><Undo2 aria-hidden /></button>
        <button type="button" className="icon" title="Redo the change to the dots" aria-label="Redo the change to the dots" disabled={busy || !forth} data-testid="dots-forth" onClick={redoDots}><Redo2 aria-hidden /></button>
        {chosen !== null && <button type="button" disabled={busy} data-testid="dots-remove" onClick={() => take(chosen)}><Trash2 aria-hidden /> Take dot {chosen + 1} away</button>}
      </div>
      <div className="split-ways" role="group" aria-label="Dots">
        <button type="button" disabled={busy || !n} data-testid="dots-undo" onClick={undoDot}><Undo2 aria-hidden /> Take the last dot away</button>
        <button type="button" disabled={busy || d.closed || n < 3} data-testid="dots-close" onClick={closeDots}><CircleDot aria-hidden /> Close the loop</button>
      </div>
      <button type="button" className="btn btn-primary btn-main" disabled={busy || !seam?.closed} data-testid="dots-use" onClick={() => void cutAlongSeam()}><Scissors aria-hidden /> Cut along the loop</button>
    </div>
  );
}

function RepairSection() {
  const L = useLengths(), s = useModel(), part = selectedPart(s), { busy, finding, health, mend, places, kept } = s, { aroundMm: usual, aroundRangeMm: [min, max] } = splitterDefaults.repair;
  const [around, setAround] = useState<number>(usual), [fit, setFit] = useState(false), start = useRef<HTMLButtonElement>(null), was = useRef(mend), more = s.now.parts.length > 1;
  // The buttons below go when it is done or given up: the keyboard goes on here.
  useEffect(() => {
    if (busy || finding) return;
    if (was.current && !mend && (!document.activeElement || document.activeElement === document.body)) start.current?.focus();
    was.current = mend;
  }, [mend, busy, finding]);
  // Only once something was cut: a whole model has nothing to fill.
  if ((health && !health.ready) || !s.now.parts.some(isCut)) return null;
  const blocked = !!busy || !health;
  return (
    <Section kind="shape" icon={Bandage} title="Make it whole again" id="model-repair">
      {!part || !isCut(part) ? <p className="hint">{part ? 'Nothing was cut off this part. Click another one.' : 'Click the part that should be whole.'}</p> : !mend ? (
        <>
          <p className="hint">Fills the places where this part was cut, such as the marks of fingers on an apple. The new surface carries on the shape and the colour around it.</p>
          <button type="button" className="btn btn-main" ref={start} disabled={blocked || !!finding} data-testid="repair-start" onClick={() => void startMend()}><Bandage aria-hidden /> Show the places</button>
        </>
      ) : (
        <>
          <fieldset className="cut-places">
            <legend>Choose the red places to fill, here or in the picture.</legend>
            <ul>
              {places!.map((p, i) => <li key={p.id}><label className="check"><input type="checkbox" checked={!kept.includes(p.id)} disabled={blocked} data-testid="repair-place" onChange={() => togglePlace(p.id)} /> Place {i + 1}<small>{mend.floors.includes(p.id) ? 'it stands on this' : `about ${L.len(2 * Math.sqrt(p.areaMm2 / Math.PI), 1)} wide`}</small></label></li>)}
            </ul>
          </fieldset>
          <NumberField label="Blend this far into the surface around" value={two(around)} min={min} max={max} step={0.5} disabled={blocked} testId="repair-around" onCommit={setAround} />
          {more && <label className="check"><input type="checkbox" checked={fit} disabled={blocked} data-testid="repair-fit" onChange={(e) => setFit(e.target.checked)} /> Make room in the other parts</label>}
          {more && <p className="hint">{fit ? 'What held it gets thinner where it touches, so that both fit together. Whether it can still be put in depends on the shape.' : 'The other parts stay as they are. It is then too large for the place it came from.'}</p>}
          <p className="hint">This makes up a surface that was never in the model, so look at it from all sides. A hole that goes right through stays a hole.</p>
          <button type="button" className="btn btn-primary btn-main" disabled={blocked || kept.length >= places!.length} data-testid="repair-go" onClick={() => void repairModel(around, more && fit)}><Bandage aria-hidden /> Make it whole</button>
          <button type="button" className="btn" disabled={blocked} data-testid="repair-stop" onClick={() => setPlane(null)}>Cancel</button>
        </>
      )}
    </Section>
  );
}
/** Enhance (CX-36): finer triangles and a smooth surface for a part that shows its facets. */
function EnhanceSection() {
  const s = useModel(), part = selectedPart(s), { busy, health } = s;
  if (health && !health.ready) return null;
  const blocked = !!busy || !health, triangles = part ? (part.shape.indices.length + part.shape.cut.indices.length) / 3 : 0;
  return (
    <Section kind="shape" icon={Sparkles} title="Enhance" id="model-enhance">
      {!part ? <p className="hint">Click the part to enhance.</p> : (
        <>
          <p className="hint">For a model that shows flat facets: makes its triangles finer and its surface smooth. Sharp edges, the faces of cuts and the colours stay as they were. {s.now.parts.length > 1 ? partNamed(s, part) : 'The model'} has {triangles.toLocaleString('en')} triangles now; it may have {splitterDefaults.enhance.maxTriangles.toLocaleString('en')} at most.</p>
          <button type="button" className="btn btn-main" disabled={blocked} data-testid="enhance-go" onClick={() => void enhanceModel()}><Sparkles aria-hidden /> Enhance {s.now.parts.length > 1 ? 'this part' : 'the model'}</button>
        </>
      )}
    </Section>
  );
}

/** Make lighter (CX-45d): fewer triangles for the whole model, before any cut. */
function LighterSection() {
  const s = useModel(), { busy, health, now } = s;
  if (health && !health.ready) return null;
  const whole = uncut(s), part = now.parts[0], triangles = part ? part.shape.indices.length / 3 : 0, done = lighterOf(s);
  const why = done ? 'It is made lighter once, so that its shape stays. Undo takes it back.' : whole ? null : 'Only the whole model can be made lighter, and this one is already cut or has a flat base. Undo that first.';
  return (
    <Section kind="shape" icon={Feather} title="Make lighter" id="model-lighter">
      <p className="hint">For a model with very many triangles: joins those that lie flat together, so that cutting it is quicker. Sharp edges and colours stay, and the surface moves {splitterDefaults.lighten.moveMm} mm at most. A detailed painted figure ends up with about a third fewer triangles, which can take a minute or more.{whole && ` The model has ${triangles.toLocaleString('en')} triangles now.`}</p>
      {done && <p className="hint" data-testid="lighter-done">{lighterWords(done)}</p>}
      <button type="button" className="btn btn-main" disabled={!!busy || !health || !!why} aria-describedby={why ? 'lighter-why' : undefined} data-testid="lighter-go" onClick={() => void lightenModel()}><Feather aria-hidden /> Make the model lighter</button>
      {why && <p className="hint" id="lighter-why" data-testid="lighter-why">{why}</p>}
    </Section>
  );
}

function SpotSection() {
  const L = useLengths(), s = useModel(), { spots, spotMm, busy, health, around } = s, { radiusRangeMm: [min, max], sliderMm } = splitterDefaults.spot, [keep, setKeep] = useState(false);
  const start = useRef<HTMLButtonElement>(null), was = useRef(spots), n = spots?.length ?? 0, drawn = !!around?.area;
  useEffect(() => {
    if (busy) return;
    if (was.current && !spots && (!document.activeElement || document.activeElement === document.body)) start.current?.focus();
    was.current = spots;
  }, [spots, busy]);
  if (health && !health.ready) return null;
  const blocked = !!busy || !health;
  return (
    <Section kind="shape" icon={Eraser} title="Smooth a spot" id="model-spot">
      {!spots ? (
        <>
          <p className="hint">Takes a bump, a dent or a wrong detail away, and carries on the surface around it.</p>
          <button type="button" className="btn btn-main" ref={start} disabled={blocked} data-testid="spot-start" onClick={startSpots}><Eraser aria-hidden /> Choose spots</button>
        </>
      ) : (
        <>
          <div className="split-ways" role="group" aria-label="How to choose">
            <button type="button" aria-pressed={!around} className={!around ? 'on' : ''} disabled={blocked} data-testid="spot-click" onClick={() => drawAround(false)}>Click spots</button>
            <button type="button" aria-pressed={!!around} className={around ? 'on' : ''} disabled={blocked} data-testid="spot-draw" onClick={() => drawAround(true)}>Draw around it</button>
          </div>
          {around ? (
            <>
              <p className="hint">{drawn ? 'Draw again to choose another place instead, or click the coloured place to start over.' : 'Hold the mouse button and draw a loop around the rough place. Only what you can see inside the loop is chosen. Turn the model first so the place faces you.'}</p>
              <p className="spot-count" role="status" data-testid="spot-count">{drawn ? `A place about ${L.len(2 * Math.sqrt((s.places?.[0]?.areaMm2 ?? 0) / Math.PI), 1)} wide chosen` : around.finding ? 'Finding the place…' : 'Nothing chosen'}</p>
            </>
          ) : (
            <>
              <p className="hint">{n ? 'Click more to add them, or click a coloured one to take it away.' : 'Click the spot on the model. Without a mouse: go to the model, turn it with the arrow keys until the spot is in the middle, and press Enter.'}</p>
              <p className="spot-count" role="status" data-testid="spot-count">{n ? `${n} ${n === 1 ? 'spot' : 'spots'} chosen` : 'Nothing chosen'}</p>
              <NumberField label="Size, from the middle to the edge" value={two(spotMm)} min={min} max={max} step={0.5} slider={sliderMm} disabled={blocked} testId="spot-size" onCommit={setSpotSize} />
            </>
          )}
          <label className="check"><input type="checkbox" checked={keep} disabled={blocked} data-testid="spot-keep" onChange={(e) => setKeep(e.target.checked)} /> Keep what is painted there</label>
          {!keep && <p className="hint">{around ? 'The place takes' : 'The spot takes'} the colour from around it.</p>}
          <button type="button" className="btn btn-primary btn-main" disabled={blocked || !(around ? drawn : n)} data-testid="spot-go" onClick={() => void smoothModel(keep)}><Eraser aria-hidden /> Make it smooth</button>
          <button type="button" className="btn" disabled={blocked} data-testid="spot-stop" onClick={() => setPlane(null)}>Cancel</button>
        </>
      )}
    </Section>
  );
}

function BaseSection() {
  const s = useModel(), part = selectedPart(s), { base, busy, finding, health } = s, start = useRef<HTMLButtonElement>(null), was = useRef(base);
  // The buttons below go when the base is made or given up: the keyboard goes on here.
  useEffect(() => {
    if (busy || finding) return; // the button cannot take it yet
    if (was.current && !base && (!document.activeElement || document.activeElement === document.body)) start.current?.focus();
    was.current = base;
  }, [base, busy, finding]);
  if (health && !health.ready) return null;
  const blocked = !!busy || !health, low = part?.min[2] ?? 0, high = part ? two(part.max[2] - low) : 0;
  return (
    <Section kind="shape" icon={ArrowDownToLine} title="Flat, solid base" id="model-base">
      {!part ? <p className="hint">Click the part that should get a base.</p> : !base ? (
        <>
          <p className="hint">Takes away the feet, makes the bottom flat and fills the space under a dress, so that it stands flat on the plate and needs no supports there.</p>
          <button type="button" className="btn btn-main" ref={start} disabled={blocked || !!finding} data-testid="base-start" onClick={() => void startBase()}><ArrowDownToLine aria-hidden /> Make a base</button>
        </>
      ) : (
        <>
          <p className="hint">Everything below the red plane goes. The space under the dress is filled down to it.</p>
          <NumberField label="Flat bottom, from the lowest point" value={two(base.at - low)} min={0} max={high} step={0.5} disabled={blocked} testId="base-at" onCommit={(v) => setBase({ at: low + v })} />
          <NumberField label="Fill under edges up to" value={two(base.upTo - low)} min={two(base.at - low)} max={high} step={1} disabled={blocked} testId="base-up" onCommit={(v) => setBase({ upTo: low + v })} />
          <p className="hint">Edges higher than this, such as arms or loose hair, are left as they are. A hollow that is closed all around is filled to its top.</p>
          <button type="button" className="btn btn-primary btn-main" disabled={blocked} data-testid="base-go" onClick={() => void makeBase()}><ArrowDownToLine aria-hidden /> Make the base</button>
          <button type="button" className="btn" disabled={blocked} data-testid="base-stop" onClick={() => setPlane(null)}>Cancel</button>
        </>
      )}
    </Section>
  );
}

const NO_PEG = { 'no-room': 'too little room for a peg', around: 'one lies around the other', held: 'held by the other parts already', lock: 'with a peg here the parts could not be put together', seated: 'it sits in its tapered seat and needs no peg', off: 'you took its peg away' } as const;
/** The shapes a peg can have, in plain words, with what each is good for. */
const PEG_SHAPE_LIST: { shape: PegShape; name: string; about: string }[] = [
  { shape: 'square', name: 'Square', about: 'Holds well and cannot turn. The usual one.' },
  { shape: 'round', name: 'Round', about: 'Can turn in its hole, so you can still line the parts up by hand.' },
  { shape: 'hex', name: 'Hexagon', about: 'Cannot turn, and lies on a flat side to print.' },
  { shape: 'd', name: 'D shape', about: 'Round with one flat side: it goes in only one way and cannot turn.' },
];
function PegIcon({ shape }: { shape: PegShape }) {
  // As the peg lies on the plate: its flat side down.
  const path = { square: 'M4 4h12v12H4z', round: 'M10 3a7 7 0 1 1 0 14a7 7 0 1 1 0-14z', hex: 'M10 2.5l6.5 3.75v7.5L10 17.5l-6.5-3.75v-7.5z', d: 'M3.5 14A7 7 0 1 1 16.5 14Z' }[shape];
  return <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d={path} fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>;
}
function PegShapes({ value, onChoose, disabled, testId }: { value: PegShape; onChoose: (s: PegShape) => void; disabled: boolean; testId: string }) {
  return (
    <div className="peg-shapes" role="radiogroup" aria-label="Shape of the peg">
      {PEG_SHAPE_LIST.map((s) => (
        <button key={s.shape} type="button" role="radio" aria-checked={value === s.shape} className={value === s.shape ? 'on' : ''} title={s.about} disabled={disabled} data-testid={`${testId}-${s.shape}`} onClick={() => onChoose(s.shape)}>
          <PegIcon shape={s.shape} />
          <span>{s.name}</span>
        </button>
      ))}
    </div>
  );
}

function HollowSection() {
  const L = useLengths(), s = useModel(), part = selectedPart(s), { now, joined, pegProblem, busy, health } = s;
  if (health && !health.ready) return null;
  const { wallMm, solidMm, on } = hollowOf(s.hollow, part?.key ?? ''), d = splitterDefaults.hollow, room = part && joined?.now === now ? joined.roomsMm3[part.key] : undefined, cm3 = (v: number): string => `${(v / 1000).toFixed(v < 10_000 ? 1 : 0)} cm³`;
  return (
    <Section kind="shape" icon={Box} title="Hollow" id="model-hollow">
      {!part ? <p className="hint">Click the part that should be hollow.</p> : (
        <>
          <label className="check"><input type="checkbox" checked={on} disabled={!!busy || !health} data-testid="hollow-on" onChange={(e) => setHollow(part.key, { on: e.target.checked })} /> Make {now.parts.length > 1 ? <strong>{partNamed(s, part)}</strong> : 'it'} hollow inside</label>
          {!on ? <p className="hint">Leaves a wall all around, and a solid bottom if you want one. The outside does not change.</p> : (
            <>
              <p className="hint" role="status" data-testid="hollow-found">{pegProblem ?? (room === undefined ? 'Making room inside…' : room === null ? 'This part could not be made hollow. Try another thickness of the wall.' : room ? `${Math.round((100 * room) / part.volumeMm3)} % is hollow: ${cm3(room)} of ${cm3(part.volumeMm3)}. You see it when you save the part and open it in your printing program.` : 'With this wall and this solid bottom there is no room left inside.')}</p>
              <NumberField label="Thickness of the wall" value={wallMm} min={d.wallRangeMm[0]} max={d.wallRangeMm[1]} step={0.2} disabled={!!busy} testId="hollow-wall" onCommit={(v) => setHollow(part.key, { wallMm: v })} />
              <NumberField label="Solid from the bottom up to" value={solidMm} min={0} max={two(part.max[2] - part.min[2])} step={1} disabled={!!busy} testId="hollow-solid" onCommit={(v) => setHollow(part.key, { solidMm: v })} />
              <p className="hint">The roof inside leans, so that it prints without supports when the part stands as it does here. Use little or no infill in your printing program{solidMm ? `, and full infill up to ${L.len(solidMm, 1)} for a truly solid bottom` : ''}. Not print-tested yet.</p>
            </>
          )}
        </>
      )}
    </Section>
  );
}
function PegSection() {
  const L = useLengths(), s = useModel(), { now, pegs, joined, pegProblem, busy } = s;
  if (now.parts.length < 2) return null;
  const name = (key: string): string => { const p = now.parts.find((q) => q.key === key); return p ? partNamed(s, p) : ''; };
  const mine = joined?.now === now ? joined : null, count = mine?.pegs.length ?? 0, joints = mine?.joints ?? [];
  return (
    <Section kind="shape" icon={Puzzle} title="Pegs" id="model-pegs">
      <label className="check"><input type="checkbox" checked={pegs.on} disabled={!!busy} data-testid="pegs-on" onChange={(e) => setPegs({ on: e.target.checked })} /> Join the parts with pegs</label>
      {!pegs.on ? <p className="hint">Makes a hole in both parts and loose pegs that fit in them. The cut faces stay flat, so they can lie on the plate.</p> : (
        <>
          <p className="hint" role="status" data-testid="pegs-found">{pegProblem ?? (!mine ? 'Looking where pegs fit…' : count ? `${count} ${count === 1 ? 'peg' : 'pegs'}. They are saved with the parts, as one file.` : 'No place has room for a peg.')}</p>
          <div className="peg-shape-all">
            <span className="field-label">Shape of the pegs</span>
            <PegShapes value={pegs.shape ?? 'square'} disabled={!!busy} testId="pegs-shape" onChoose={(shape) => setPegs({ shape })} />
          </div>
          {joints.length > 0 && <PegJoints joints={joints} name={name} />}
          <NumberField label="Room around a peg, each side" value={pegs.gapMm} min={splitterDefaults.pegs.gapRangeMm[0]} max={splitterDefaults.pegs.gapRangeMm[1]} step={0.05} disabled={!!busy} testId="pegs-gap" onCommit={(v) => setPegs({ gapMm: v })} />
          <p className="hint">This fit has not been print-tested yet. The test piece has six holes, from {L.len(splitterDefaults.pegs.testGapsMm[0], 2)} (one dot) to {L.len(splitterDefaults.pegs.testGapsMm.at(-1)!, 2)} (six dots). Type the one that fits best above.</p>
          <button type="button" className="btn" disabled={!!busy} data-testid="pegs-test" onClick={() => void saveTestPiece()}><Download aria-hidden /> Save the test piece</button>
        </>
      )}
    </Section>
  );
}

/** Where the parts meet, each with its pegs or why it has none. A click on one, or on a peg in the view, opens it to change its pegs by hand. */
function PegJoints({ joints, name }: { joints: NonNullable<ReturnType<typeof useModel.getState>['joined']>['joints']; name: (key: string) => string }) {
  const L = useLengths(), { pegs, pegPick } = useModel();
  const shapeName = (s: PegShape): string => PEG_SHAPE_LIST.find((x) => x.shape === s)!.name.toLowerCase();
  return (
    <div className="peg-joints">
      <span className="field-label">Where the parts meet</span>
      <p className="hint">Click a place, or a peg in the view with the parts apart, to change its peg.</p>
      <ul data-testid="peg-joints">
        {joints.map((j) => {
          const key = jointKey(...j.between), open = key === pegPick, hand = pegs.joints?.[key];
          const line = j.peg ? `${j.pegs === 1 ? 'One' : j.pegs} ${shapeName(j.peg.shape)} ${j.pegs === 1 ? 'peg' : 'pegs'}, ${L.len(j.peg.widthMm, 1)} wide` : `No peg: ${NO_PEG[j.why ?? 'no-room']}`;
          return (
            <li key={key} className={open ? 'on' : ''}>
              <button type="button" className="peg-joint" aria-expanded={open} data-testid="peg-joint" onClick={() => pickPegJoint(open ? null : key)}>
                <span>{name(j.between[0])} and {name(j.between[1])}</span>
                <small>{line}{hand ? ' · chosen by you' : ''}</small>
              </button>
              {open && <PegJointPanel joint={j} jointKey={key} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
/** The pegs of one joint, by hand: shape, width and depth, or none; and back to what the Splitter chooses. */
function PegJointPanel({ joint: j, jointKey: key }: { joint: NonNullable<ReturnType<typeof useModel.getState>['joined']>['joints'][number]; jointKey: string }) {
  const L = useLengths(), { pegs, busy } = useModel(), hand = pegs.joints?.[key], d = splitterDefaults.pegs.hand, blocked = !!busy;
  const change = (o: Parameters<typeof setPegJoint>[1]): void => setPegJoint(key, o);
  // A peg can be added where the parts would not need one; where there is no room, or it would keep them from going together, it cannot.
  const canAdd = !j.peg && (j.why === 'held' || j.why === 'seated' || j.why === 'off');
  return (
    <div className="peg-panel" data-testid="peg-panel">
      {j.smaller && j.peg && (
        <p className="hint" role="status" data-testid="peg-smaller">
          {j.smaller.widthMm !== undefined && `A peg ${L.len(j.smaller.widthMm, 1)} wide does not fit here, so it is ${L.len(j.peg.widthMm, 1)}: the widest that fits. `}
          {j.smaller.depthMm !== undefined && `It cannot go ${L.len(j.smaller.depthMm, 1)} deep, so it goes ${L.len(j.peg.depthMm, 1)} into each part: the deepest that fits.`}
        </p>
      )}
      {!j.peg ? (
        <>
          <p className="hint">{j.why === 'seated' ? 'An eye or a mouth sits in its tapered seat and needs no peg.' : j.why === 'no-room' && hand?.widthMm ? 'No peg fits here, not even a small one.' : `No peg here: ${NO_PEG[j.why ?? 'no-room']}.`}</p>
          {canAdd && <button type="button" className="btn" disabled={blocked} data-testid="peg-add" onClick={() => change({ mode: 'on' })}><Plus aria-hidden /> Add a peg here</button>}
        </>
      ) : (
        <>
          <PegShapes value={j.peg.shape} disabled={blocked} testId="peg-shape" onChoose={(shape) => change({ shape })} />
          <p className="hint">{PEG_SHAPE_LIST.find((x) => x.shape === j.peg!.shape)!.about}</p>
          <NumberField label="Width" value={two(j.peg.widthMm)} min={1} max={60} step={0.5} slider={d.widthMm} disabled={blocked} testId="peg-width" onCommit={(widthMm) => change({ widthMm })} />
          <NumberField label="Depth into each part" value={two(j.peg.depthMm)} min={1} max={60} step={0.5} slider={d.depthMm} disabled={blocked} testId="peg-depth" onCommit={(depthMm) => change({ depthMm })} />
          <button type="button" className="btn" disabled={blocked} data-testid="peg-off" onClick={() => change({ mode: 'off' })}><Minus aria-hidden /> No peg here</button>
        </>
      )}
      <button type="button" className="btn" disabled={blocked || !hand} data-testid="peg-auto" onClick={() => setPegJoint(key, null)}><RotateCw aria-hidden /> Back to automatic</button>
    </div>
  );
}

function PartsSection() {
  const L = useLengths(), s = useModel(), [renaming, setRenaming] = useState<string | null>(null), back = useRef<HTMLButtonElement | null>(null);
  const { parts } = s.now;
  if (parts.length < 2) return null;
  return (
    <Section kind="parts" title={`${parts.length} parts`} id="model-parts">
      <ul className="model-parts" data-testid="model-parts">
        {parts.map((p) => {
          const name = partNamed(s, p), hidden = s.hidden.includes(p.key);
          return (
            <li key={p.key} className={`${p.key === s.selected ? 'on' : ''}${hidden ? ' hidden-part' : ''}`}>
              {renaming === p.key ? (
                <input className="text-input" aria-label="Name of the part" autoFocus defaultValue={name} maxLength={80} onFocus={(e) => e.target.select()} onBlur={(e) => { if (e.target.value !== name) renamePart(p.key, e.target.value); setRenaming(null); }} onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Escape') e.currentTarget.value = name;
                  if (e.key !== 'Enter' && e.key !== 'Escape') return;
                  e.preventDefault(); // or Enter would press the button that gets the focus
                  back.current?.focus(); // which also ends the typing
                }} />
              ) : (
                <button type="button" className="model-part" aria-pressed={p.key === s.selected} data-testid="model-part" onClick={() => selectPart(p.key)}>
                  <i style={{ background: colourOf(p) }} aria-hidden="true" />
                  <span>{name}</span>
                  <small>{L.size([p.max[0] - p.min[0], p.max[1] - p.min[1], p.max[2] - p.min[2]], 0)}</small>
                  {p.clean && <small data-testid="part-connector">{connectorLine(p.clean)}</small>}
                </button>
              )}
              <button type="button" className="icon-btn" title="Change the name" aria-label={`Change the name of ${name}`} ref={renaming === p.key ? back : undefined} onClick={() => setRenaming(p.key)}><Pencil size={16} /></button>
              <button type="button" className="icon-btn" title="Save only this part" aria-label={`Save only ${name}`} disabled={!!s.busy} onClick={() => void saveParts(p.key)}><Download size={16} /></button>
              <button type="button" className="icon-btn" title={hidden ? 'Show' : 'Hide'} aria-label={hidden ? `Show ${name}` : `Hide ${name}`} onClick={() => hidePart(p.key)}>{hidden ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </li>
          );
        })}
      </ul>
      <p className="hint">“Save the parts” gives one STL file for each part, hidden ones too. These files have the shape but not the colours. For colours, use “Save for Bambu Studio” under “Colours and filaments”.</p>
    </Section>
  );
}

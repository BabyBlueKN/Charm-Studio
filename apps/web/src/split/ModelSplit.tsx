/** A 3D model opened in the 3D Splitter: the model in the middle with the Together-Apart slider below it, what to do with it on the right. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDownToLine, ArrowLeft, Bandage, Spline, Box, CircleCheck, Download, Eraser, Eye, EyeOff, Feather, ListOrdered, Maximize, Minus, MousePointerClick, Palette, Pencil, PenLine, Plus, RotateCw, ScanEye, ScanSearch, Scissors, Sparkles, SplitSquareHorizontal, TriangleAlert, X } from 'lucide-react';
import type { Vec3 } from '@charm-studio/core';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { PartsView, type LaidOut, type PlannedCut } from '@charm-studio/render';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { useShownTheme } from '../ui/theme';
import {
  closeDots, startDots, stopDots, chooseDot, deleteDot, deleteChosenDot, dragDot, insertDot, seamDots,
  aim, changeChoice, chooseAt, divideAlong, strokeMissed, divideWith, enhanceModel, lightenModel, stopStep, lighterOf, uncut, startDivide, joinColours, leaveColour, splitColours, unitsOf, drawAround, loopAround, loopStarted, showMarks, smoothRough, clearChoice, closeModel, cutModel, drawCut, hidePart, isCut, leaveModel, makeBase, partNamed, propose, renamePart, repairModel, resizeModel, saveParts, saveSheet, selectedPart, selectPart, setBase, setHollow, pickPegJoint, jointKey, setPlane, splitOff, startBase, startChoosing, waysNow, layOf, supportNow, setSpotSize, smoothModel, startMend, startSpots, togglePlace, useModel,
  viewOfModel, WAYS, waysApart, type ModelPart,
} from './model';
import { dragJoin, otherTool, tiltJoin } from './joinView';
import { LINE_MOST, dot, hollowOf, reach, sizeFromFile, type JoinKind } from './recipe';
import { FilamentSection, SpoolsPage } from './Filaments';
import { arrange, plateOf, useSplitPrinter } from './plates';
import { AssistantSection } from './AssistantSection';
import { AutoSection, PrintSection } from './PrintSection';
import { seamLines } from './shellSeam';
import { BeforePrintSection } from './CheckPartsSection';
import { DotsPanel } from './DotsPanel';
import { MagnetsToBuy } from './MagnetPanel';
import { ConnectorPictures } from './Connectors';
import { JointsSection } from './JointsSection';
import { usePrinting } from '../printing/printing';
import type { Health } from './worker';
import type { MeshIssueKind } from '@charm-studio/mesh';
import { colourName, connectorLine, groupWords, lighterWords } from './clean';
import { partTints } from './apart';
import './split.css';

/** The support made with a part, as a thing of its own in the 3D view. */
const supportId = (key: string): string => `support ${key}`;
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
        {!opening && <><Problem /><CheckSection /><SizeSection /><AutoSection most={most} setMost={setMost} /><AssistantSection /><ObjectSection most={most} /><CutSection /><RepairSection /><SpotSection /><EnhanceSection /><LighterSection /><BaseSection /><HollowSection /><JointsSection /><BeforePrintSection /><PrintSection /><FilamentSection /><MagnetsToBuy /><PartsSection /></>}
      </aside>
      <SpoolsPage />
    </section>
  );
}

/* ------------------------------------------------------------------ the 3D view */

function View() {
  const host = useRef<HTMLDivElement>(null), view = useRef<PartsView | null>(null), theme = useShownTheme();
  const [lost, setLost] = useState(false);
  const { now, hidden, selected, plane, places, kept, apart, byPart, drawing, dots, dotEdit, choosing, choice, base, joined, tallMm, turns, phase, info, links, spots, around, dividing, marking, tried, plan, pegPick, seeInside } = useModel(), focus = useModel((s) => (s.joinShown && !otherTool(s, s.joinShown.of) ? s.joinShown : null)), clicking = choosing || (!!spots && !around) || !!plan?.edit;
  const picture = info?.picture ?? null;

  useLayoutEffect(() => {
    let v: PartsView;
    try {
      v = new PartsView(host.current!, {
        onPart: (id) => {
          // A click on a peg or a magnet (the parts apart) chooses its joint, to change it by hand.
          const j = useModel.getState().joined, peg = id && (j?.pegs.find((p) => p.id === id) ?? j?.discs.find((d) => d.id === id));
          if (peg) return pickPegJoint(jointKey(...peg.between));
          if (id || useModel.getState().now.parts.length > 1) selectPart(id);
        },
        onConnectorDrag: dragJoin,
        onConnectorTilt: tiltJoin,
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
  const shown = useModel((s) => (s.onPlate ? waysNow(s) : null)), lay = useModel((s) => s.lay), holds = useModel((s) => s.holds);
  const items = useMemo(() => {
    const mine = joined?.now === now ? joined : null, tints = partTints(now.parts), ways = waysApart(now, joined), parts = now.parts.map((p) => ({ ...p, way: ways.get(p.key)! })), part = (key: string): ModelPart => parts.find((p) => p.key === key)!;
    return [
      ...parts.map((p) => ({ id: p.key, shape: mine?.shapes[p.key] ?? p.shape, way: p.way, visible: !hidden.includes(p.key), tint: tints.get(p.key)! })),
      // A peg stays halfway between its two parts.
      // The pegs of the joint being chosen by hand stand out.
      ...(mine?.pegs ?? []).map(({ id, shape, between: [a, b] }) => ({ id, shape, way: part(a).way.map((v, k) => (v + part(b).way[k]!) / 2) as [number, number, number], visible: !hidden.includes(a) && !hidden.includes(b), tint: jointKey(a, b) === pegPick ? splitterDefaults.choiceColour : splitterDefaults.pegs.colour, loose: true, clickable: true, connector: true })),
      // One that is part of a piece is seen through it.
      ...(seeInside ? mine?.inner ?? [] : []).map(({ id, shape, between: [a, b], on }) => ({ id, shape, way: part(on).way, visible: !hidden.includes(on), tint: jointKey(a, b) === pegPick ? splitterDefaults.choiceColour : splitterDefaults.pegs.colour, loose: true, connector: true })),
      // A magnet goes with the part it is glued into. The pen mark on it shows which way round it is.
      ...(mine?.discs ?? []).map(({ id, shape, between, part: k, mark }) => ({ id, shape, way: part(k).way, visible: !hidden.includes(k), tint: mark ? magnetDefaults.mark.colour : jointKey(...between) === pegPick ? magnetDefaults.pickedColour : magnetDefaults.colour, loose: true, clickable: true, connector: !mark })),
      // The plug or the bars that a part got with its cut are its own faces of that cut.
      ...(seeInside ? parts.filter((p) => p.clean?.connectors.length && p.shape.cut.indices.length) : []).map((p) => ({ id: `own ${p.key}`, shape: { positions: p.shape.cut.positions, indices: p.shape.cut.indices, normals: new Float32Array(p.shape.cut.positions.length), cut: { positions: new Float32Array(0), indices: new Uint32Array(0) } }, way: p.way, visible: !hidden.includes(p.key), tint: splitterDefaults.pegs.colour, loose: true, connector: true })),
      // Support that is made with a part, only as it lies on the plate.
      ...(shown ? now.parts.flatMap((p) => { const added = supportNow(useModel.getState(), p.key); return added ? [{ id: supportId(p.key), shape: added, way: p.way, visible: !hidden.includes(p.key), tint: splitterDefaults.plates.supportColour, loose: true }] : []; }) : []),
    ];
  }, [now, hidden, joined, pegPick, seeInside, shown, lay, holds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => view.current?.setParts(items), [items]);
  useEffect(() => view.current?.setLinks(links), [links]);
  const printer = useSplitPrinter((s) => s.id), catalog = usePrinting((s) => s.catalog);
  const laid = useMemo(() => {
    if (!shown) return null;
    const plate = plateOf(catalog, printer), lays = shown.now.parts.filter((p) => !hidden.includes(p.key)).map(({ key }) => ({ id: key, ...layOf(useModel.getState(), key)! })), places = arrange(lays, plate), n = Math.max(0, ...places.map((p) => p.plate + 1)), pitch = plate.widthMm + splitterDefaults.plates.betweenMm, left = ((n - 1) * pitch) / -2;
    return {
      plates: Array.from({ length: n }, (_, i) => ({ x: left + i * pitch, y: 0, widthMm: plate.widthMm, depthMm: plate.depthMm })),
      parts: Object.fromEntries(places.flatMap((o) => {
        const { turn: [a, b, up], move } = lays.find((l) => l.id === o.id)!, x = left + o.plate * pitch + o.x;
        // A quarter turn: what went along x goes along y.
        const lies: LaidOut['parts'][string] = o.quarter ? { turn: [b.map((v) => -v) as Vec3, a, up], at: [x - move[1], o.y + move[0], move[2]] } : { turn: [a, b, up], at: [x + move[0], o.y + move[1], move[2]] };
        // Its own support lies as the part does.
        return [[o.id, lies], [supportId(o.id), lies]];
      })),
    };
  }, [shown, lay, holds, printer, catalog, hidden]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => view.current?.setLaid(laid), [laid]);
  const plates = laid?.plates.length ?? 0, seen = plates ? printer : null;
  useEffect(() => { if (useModel.getState().phase === 'open') view.current?.fit(true); }, [plates, seen]);
  useEffect(() => view.current?.setApart(apart), [apart]);
  useEffect(() => view.current?.select(selected), [selected]);
  useEffect(() => view.current?.setSingleColours(byPart), [byPart]);
  // See inside: not on the plates, where the parts lie apart and there is nothing to plan.
  useEffect(() => view.current?.setSeeInside(seeInside && !laid), [seeInside, laid]);
  // A chosen joint is seen through its parts as long as it is chosen.
  useEffect(() => view.current?.setFocus(laid ? null : focus), [focus, laid]);
  // The cuts of Split it for me that are in the plan: flat ones by their plane, at the one place near its point; those along an edge by the line they follow.
  const planned = useMemo((): PlannedCut[] => (plan ? plan.items.filter((i) => i.on).flatMap((i): PlannedCut[] => (i.plane && i.seam !== 'edge' ? [{ part: plan.part, plane: { normal: i.plane.normal, offset: dot(i.plane.point, i.plane.normal), point: i.plane.point } }] : i.edge ? [{ part: plan.part, loop: seamLines(i)[0]!.loop }] : [])) : []), [plan?.part, plan?.items]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => view.current?.setPlanned(planned), [planned]);
  useEffect(() => view.current?.setPlane(selected, plane ? { normal: plane.normal, offset: dot(plane.point, plane.normal) } : base && { normal: WAYS.flat, offset: base.at }), [selected, plane, base]);
  useEffect(() => view.current?.setPlaces((places ?? []).map((p) => ({ id: p.id, positions: p.positions, indices: p.indices, chosen: !kept.includes(p.id), ...(spots && { colour: splitterDefaults.choiceColour }), ...(marking && { colour: splitterDefaults.check.colour }), ...(marking === 'parts' && tried && { part: tried.faults[p.id]?.on }) }))), [places, kept, spots, marking]); // eslint-disable-line react-hooks/exhaustive-deps
  // The view goes to a finding of the check before printing when it is chosen.
  useEffect(() => {
    const fault = tried && tried.shown !== null ? tried.faults[tried.shown] : undefined;
    if (fault) view.current?.showPlace(fault.place.id, fault.look);
  }, [tried]);
  useEffect(() => view.current?.setDrawing(drawing), [drawing]);
  useEffect(() => view.current?.setChoosing(clicking), [clicking]);
  useEffect(() => view.current?.setLooping(!!around || !!dividing, !!dividing, LINE_MOST), [around, dividing]);
  useEffect(() => view.current?.setDotting(!!dots), [dots]);
  // The line of a planned cut may lie on the far side.
  useEffect(() => {
    const item = dots?.plan?.state.items[dots.plan.index], way = item?.edge?.way ?? item?.plane?.normal;
    if (way) view.current?.face(way);
  }, [dots?.plan]);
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
      {!onPlate && <button type="button" className={`btn${seeInside ? ' on' : ''}`} aria-pressed={seeInside} title="Fade the model, to see the planned cuts (orange) and all that joins the parts (blue-green) inside it" data-testid="see-inside" onClick={() => useModel.setState({ seeInside: !seeInside })}><ScanEye aria-hidden /> See inside</button>}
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
          {marking && marking !== 'parts' && <p className="hint" role="status" data-testid="check-shown">{places === null ? 'Finding the places…' : places.length ? `Shown in red on the model: ${places.length === 1 ? '1 place' : `${places.length} places`}, seen through it.` : 'There is nothing to show for this one.'}</p>}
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
function CleanChoice({ on, kind, seat, blocked, onChange }: { on: boolean; kind: JoinKind; seat: boolean; blocked: boolean; onChange: (on: boolean, kind: JoinKind, seat: boolean) => void }) {
  const L = useLengths(), gap = useModel((s) => s.pegs.gapMm);
  return (
    <>
      <label className="check"><input type="checkbox" checked={on} disabled={blocked} data-testid="clean-on" onChange={(e) => onChange(e.target.checked, kind, seat)} /> Fill and connect after splitting</label>
      {on && (
        <>
          <ConnectorPictures value={kind} disabled={blocked} label="Connector" testId="clean-connector" onChoose={(k) => onChange(on, k, seat)} />
          <p className="hint">Both parts get their hidden sides filled, so the seam stays tight, and each object gets a connector it can stand on while it prints. The fit is loose, to be glued: it uses the room around a peg, {L.len(gap, 2)}, set under Connectors, and has not been print-tested yet.</p>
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

/** What the cut itself makes for each connector: a taper where that prints best, else what the part has room for. Pins are made after it. */
const CUT_WITH = { peg: 'peg', pin: 'none', taper: 'auto', none: 'none' } as const;
function ObjectSection({ most }: { most: number }) {
  const L = useLengths(), s = useModel(), { choosing, choice, busy, finding, health } = s, picks = choice?.picks ?? [], [deep, setDeep] = useState<number>(splitterDefaults.deeper.usualMm);
  const [clean, setClean] = useState<{ on: boolean; kind: JoinKind; seat: boolean }>({ on: splitterDefaults.clean.fill, kind: 'taper', seat: splitterDefaults.clean.seat });
  const cleanAsk = clean.on ? { fill: true, connector: CUT_WITH[clean.kind], seat: clean.seat } : undefined, cleanChoice = (blocked: boolean) => <CleanChoice on={clean.on} kind={clean.kind} seat={clean.seat} blocked={blocked} onChange={(on, kind, seat) => setClean({ on, kind, seat })} />;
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
          <button type="button" className="btn btn-primary btn-main" disabled={blocked || unitsOf(choice.groups.length, choice.plan).every((u) => u.left)} data-testid="make-colours" onClick={() => { gone.current = choice; void splitOff(0, cleanAsk, smoothSeams, clean.on ? clean.kind : undefined); }}>Make parts</button>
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
          {picks.length > 0 && <button type="button" className="btn btn-primary btn-main" disabled={blocked || !!finding} data-testid="split-off" onClick={() => { gone.current = choice; void splitOff(clean.on ? 0 : deep, cleanAsk, undefined, clean.on ? clean.kind : undefined); }}><Scissors aria-hidden /> Split off</button>}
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
            <button type="button" aria-pressed={!!s.dots && !s.dots.plan} className={s.dots && !s.dots.plan ? 'on' : ''} disabled={blocked || !!s.dots?.plan} data-testid="model-cut-dots" onClick={s.dots ? stopDots : startDots}><Spline aria-hidden /> Draw dots</button>
            <button type="button" aria-pressed={!!dividing} className={dividing ? 'on' : ''} disabled={blocked} data-testid="model-divide" onClick={() => startDivide(dividing ? null : 'peg')}><SplitSquareHorizontal aria-hidden /> Divide in two</button>
          </div>
          {s.dots && !s.dots.plan && <DotsPanel />}
          {dividing && (
            <>
              <p className="hint" data-testid="divide-hint">Hold the mouse button and draw a line from outside the part, across it, to outside it again, where it should come apart. The cut goes straight in, the way you look at the model. {dividing.kind !== 'none' && 'A round pin or a taper needs a straight line. The fit has not been print-tested yet. '}Without a mouse: cut it straight with the buttons above.</p>
              {dividing.missed && <p className="hint" role="status" data-testid="divide-missed">That line does not cross the part. Start outside it, draw across it and end outside it again.</p>}
              <ConnectorPictures value={dividing.kind} disabled={blocked} label="Connector" testId="divide-connector" onChoose={divideWith} />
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
function PartsSection() {
  const L = useLengths(), s = useModel(), [renaming, setRenaming] = useState<string | null>(null), back = useRef<HTMLButtonElement | null>(null);
  const { parts } = s.now, tints = partTints(parts);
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
                  <i style={{ background: tints.get(p.key) }} aria-hidden="true" />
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
      <button type="button" className="btn btn-main" disabled={!!s.busy} data-testid="save-sheet" onClick={() => void saveSheet()}><ListOrdered aria-hidden /> Save the assembly sheet</button>
      <p className="hint">A page with pictures that shows how to put the printed parts together, step by step. It opens on a phone and can be printed. Choose the filaments first, and it lists them too.</p>
    </Section>
  );
}

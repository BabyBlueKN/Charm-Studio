import { InsidePanel } from '../ui/LookInside';
import { useHandCut } from './handCut';
import { HandWorking } from './HandWorking';
/** A 3D model opened in the 3D Splitter: the model in the middle with the Together-Apart slider below it, what to do with it on the right. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bandage, Blend, Spline, Box, Download, Eye, EyeOff, Grid2x2, ListOrdered, Minus, MousePointerClick, Palette, Pencil, PenLine, Plus, RotateCw, Scissors, SplitSquareHorizontal, Trash2, TriangleAlert, X } from 'lucide-react';
import type { Vec3 } from '@charm-studio/core';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { PartsView, type LaidOut, type PartItem, type PlannedCut } from '@charm-studio/render';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { firstStep, goToStep, useSide, type SideStep } from './side';
import { JoinWait, PaintWait, TileHead } from './TilePanel';
import { useShownTheme } from '../ui/theme';
import { finishedBox,
  closeDots, startDots, stopDots, chooseDot, deleteDot, deleteChosenDot, dotsAt, dragBack, dragDot, insertDot, seamDots,
  aim, changeChoice, chooseAt, divideAlong, strokeMissed, divideWith, stopStep, startDivide, setGrid, dragGridCut, joinColours, leaveColour, splitColours, unitsOf, loopAround, loopStarted, clearChoice, closeModel, cutModel, drawCut, deletePart, hidePart, isCut, partNamed, resizeSplit, resizeTakes, tallShown, propose, renamePart, sayHeight, repairModel, resizeModel, readyModel, uncut, saveParts, saveSheet, selectedPart, selectPart, setHollow, pickPegJoint, jointKey, setPlane, splitOff, startChoosing, waysNow, startMend, togglePlace, useModel, layOf, supportNow, choosePlanItem, choosesParts, planLine, planSeen, planSpot,
  takeOther, aimDot,
  overModel, viewOfModel, leaveLook, lookBefore, WAYS, waysApart, pegWayOf, type ModelPart, holdAsked,
} from './model';
import { SplitsRow } from './CompareSplits';
import { LockButton, UnlockOffer } from './LockUi';
import { dragJoin, otherTool, tiltJoin } from './joinView';
import { cutGap, THROUGH_ITSELF, LINE_MOST, chosenHere, dot, hollowOf, reach, sizeFromFile, sizeSource, type JoinKind } from './recipe';
import { FilamentSection } from './Filaments';
import { arrange, plateOf, useSplitPrinter } from './plates';
import { AssistantSection } from './AssistantSection';
import { ReadySection, useReadyShape } from './ReadySection';
import { lookNow, useReady } from './ready';
import { readyToDo } from './readyWords';
import { AutoSection, PrintSection, SlantChoice } from './PrintSection';
import { StillOurs } from './StillOurs';
import { PlanSize } from './PlanSize';
import { useSizesView } from './sizesView';
import { heightSpot, lineAt, pointNow, useHeightPoint } from './heightPoint';
import { lookingClose, useWalkView } from './WalkPanel';
import { walkSpot, walkStroke } from './walk';
import { seamLines } from './shellSeam';
import { BeforePrintSection, CheckSummary } from './CheckPartsSection';
import { DotsPanel } from './DotsPanel';
import { SeamSection } from './SeamPanel';
import { MagnetsToBuy } from './MagnetPanel';
import { knifeMissed, removePoint, toolHover, toolKnife, toolSpot, useCutTool, takeBackOut, toolStroke } from './cutTool';
import { SplitToolRail, toolDot, ToolOver, ToolPanel, ToolTop, useToolView } from './ToolFrame';
import { useEven } from './even';
import { useEvenView } from './EvenPanel';
import { sculptStroke, useSculpt } from './sculpt';
import { useSculptView } from './SculptPanel';
import { touchHover, touchSpot, touchStroke, useTouch } from './touch';
import { useTouchView } from './TouchPanel';
import { useAsPrinted } from './asPrinted';
import { paintHover, paintSpot, paintStroke, showOriginal, useByHand } from './byHand';
import { useHoldAsk, useInks } from './inkChoice';
import { PaintPanel, usePaintView } from './PaintPanel';
import { freeHover, freeSpot, useFree } from './free';
import { useFreeView } from './FreePanel';
import { shiftDrag, shiftHover, shiftSpot, shiftStroke, useShift } from './shift';
import { useShiftView } from './ShiftPanel';
import { ModelCube, ModelSixViews } from './SixViews';
import { useHiddenParts } from './hiddenParts';
import { useWorkspace } from '../state/workspace';
import { ConnectorPictures } from './Connectors';
import { GridPanel, useGridNotes } from './GridPanel';
import { planesOf } from '@charm-studio/mesh';
import { HideOthers } from './HideOthers';
import { CleanColoursBox, cleanShapes, CleanWorking, OneColour, PartDots } from './PartColours';
import { useClean } from './cleanParts';
import { JointsSection } from './JointsSection';
import { NextStep } from '../ui/NextStep';
import { heldOtherwise } from './heldWords';
import { usePrinting } from '../printing/printing';
import type { Health } from './worker';
import { foundBehind, holdBehind, stopBehind, viewOfBehind } from './lookBehind';

import { colourName, connectorLine, groupWords, pullWords } from './clean';
import { partTints } from './apart';
import { quickItems, quickPieceOf, quickShown } from './quick';
import { Tap } from '../ui/Tap';
import { WorkSteps, WorkTime } from '../ui/WorkList';
import { useSteps } from '../ui/workSteps';
import './split.css';

/** The support made with a part, as a thing of its own in the 3D view. */
const supportId = (key: string): string => `support ${key}`;
const two = (v: number): number => Math.round(v * 100) / 100;

export function ModelSplit() {
  const corner = useWorkspace((s) => s.cubeCorner);
  const [most, setMost] = useState<number>(splitterDefaults.autoSplit.mostParts);
  // An open plan, or one that is being cut, has the panel to itself.
  const planned = useModel((s) => !!(s.plan || s.splitting || s.dots?.plan));
  const opening = useModel((s) => s.phase === 'opening'), name = useModel((s) => s.name), tool = useCutTool((s) => (s.kind === null ? '' : s.keys ? ' tool-open' : ' tool-open by-mouse')), painting = useInks((i) => i.panel);
  useEffect(() => { if (opening) firstStep(); }, [opening]);
  // A splitting tool belongs to the step Cut: the panel is there when it comes back.
  useEffect(() => { if (tool) goToStep('cut'); }, [tool]);
  // While one brushes, the brushes are at the top.
  const brushing = useSculpt((s) => s.open), ready = <ReadySection key="ready" />, size = <SizeSection key="size" />;
  return (
    <section className={`model-split${tool}`} aria-label={`3D model ${name}`} data-testid="model-split">
      {tool && <ToolTop />}
      <div className="model-view" data-cube={corner}>
        <View />
        <Busy />
        {!opening && <div className="model-foot">{!tool && <ViewBar />}<ModelSixViews /></div>}
        {!opening && <ModelCube />}
        {tool && <ToolOver />}
      </div>
      <aside className="model-side inspector" aria-label="Tools" hidden={!!tool}>
        <TileHead />
        {!opening && <HeightAsk />}
        {!opening && (
          <>
            <div className="side-scroll">
              <Problem />
              <StillOurs disabled={false} />
              {painting && <PaintPanel />}
              <div className="side-steps-body" hidden={painting}>
              <Step of="ready">{brushing ? [ready, size] : [size, ready]}</Step>
              <Step of="cut">{!tool ? <SplitToolRail most={most} under={<AutoSection most={most} setMost={setMost} />} /> : <AutoSection most={most} setMost={setMost} />}<SeamSection /><div className="other-ways" hidden={planned}><CleanColoursBox /><ObjectSection most={most} /><CutSection /><RepairSection /><HollowSection /></div><AssistantSection /></Step>
              <Step of="paint"><PaintWait /></Step>
              <Step of="join"><JoinWait /><JointsSection /></Step>
              <Step of="save"><BeforePrintSection /><PrintSection /><FilamentSection /><MagnetsToBuy /><SheetSection /></Step>
              </div>
            </div>
            <NextStep />
          </>
        )}
      </aside>
      {!opening && <aside className="model-side parts-side" aria-label="Parts" hidden={!!tool}><PartsHead /><PartsList /><SplitsRow /><CheckSummary /></aside>}
      {tool && <ToolPanel />}
    </section>
  );
}

/** Each step stays as it was left while another one is looked at. */
function Step({ of, children }: { of: SideStep; children: ReactNode }) {
  const on = useSide((s) => s.step === of), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (on) box.current?.parentElement?.scrollTo?.(0, 0); }, [on]);
  return <div className="side-step" id={`side-${of}`} role="tabpanel" aria-labelledby={`side-tab-${of}`} hidden={!on} ref={box}>{children}</div>;
}

/* ------------------------------------------------------------------ the 3D view */

function View() {
  const host = useRef<HTMLDivElement>(null), aside = useRef<string[]>([]), view = useRef<PartsView | null>(null), theme = useShownTheme();
  const [lost, setLost] = useState(false);
  const { now, hidden: byHand, selected, plane, places, kept, apart, byPart, drawing, dots, dotEdit, choosing, choice, base, joined, tallMm, turns, phase, info, links, spots, around, dividing, marking, tried, plan, pegPick, seeInside } = useModel(), focus = useModel((s) => (s.joinShown && !otherTool(s, s.joinShown.of) ? s.joinShown : null)), clicking = choosing || (!!spots && !around) || !!plan?.edit, picksParts = choosesParts(plan);
  const tool = useCutTool((s) => s.kind), drawsKnife = useCutTool((s) => s.kind === 'draw' && s.step === 'choose' && s.knife), knife = useModel((m) => !m.dots?.points.length && !m.busy) && drawsKnife, picking = useCutTool((s) => s.kind === 'click' && s.step === 'choose' && !s.brush), picture = info?.picture ?? null, before = useReadyShape(), touching = useTouch((t) => t.open), freeing = useFree((f) => f.open && !f.tried && !f.working), brush = useSculpt((t) => (t.was ? null : t.shape)), evenShape = useEven((t) => t.shape), shiftShape = useShift((t) => (t.was ? null : t.shape)), shifting = useShift((t) => t.open && !t.moving), brushed = brush ?? evenShape ?? shiftShape, painting = useByHand((h) => !!h.tool), printed = useAsPrinted();
  // The height goes up to a point: a line round the part that is there.
  const heightPick = useHeightPoint(), heightOn = useModel((s) => heightPick.on && !s.plan && !otherTool(s, 'size')), heightAt = useModel((s) => { const p = pointNow(s, heightPick); return p ? lineAt(s, p.share) : null; });
  const lineZ = heightOn ? heightAt : null, linePart = lineZ === null ? null : (now.parts.find((p) => p.key === selected && p.min[2] < lineZ && p.max[2] > lineZ) ?? now.parts.find((p) => p.min[2] < lineZ && p.max[2] > lineZ))?.key ?? null;

  useLayoutEffect(() => {
    let v: PartsView;
    try {
      v = new PartsView(host.current!, {
        onPart: (id) => {
          // A click on a peg or a magnet (the parts apart) chooses its joint, to change it by hand.
          const j = useModel.getState().joined, peg = id && (j?.pegs.find((p) => p.id === id) ?? j?.discs.find((d) => d.id === id));
          if (peg) return pickPegJoint(jointKey(...peg.between));
          if (quickShown(useModel.getState())) return; // its pieces are no parts yet: they are chosen in `planSpot`
          if (id || useModel.getState().now.parts.length > 1) selectPart(id);
        },
        onConnectorDrag: dragJoin,
        onConnectorTilt: tiltJoin,
        onPlace: togglePlace,
        onPlaceDrag: dragGridCut,
        onSpot: (id, from, way, more) => { if (!paintSpot(id, from, way) && !planSpot(id, from, way, more, quickPieceOf(id)) && !walkSpot(from, way, quickPieceOf(id)) && (otherTool(useModel.getState(), 'size') || !heightSpot(id, from, way)) && !touchSpot(from, way) && !freeSpot(from, way) && !shiftSpot(from, way) && !toolSpot(id, from, way)) chooseAt(id, from, way); },
        onBrush: (id, eye, ways, cut) => { if (!paintStroke(id, eye, ways, cut) && !shiftStroke(eye, ways, cut) && !toolStroke(id, eye, ways, cut) && !walkStroke(eye, ways, quickPieceOf(id), cut)) touchStroke(eye, ways, cut); },
        onTakeBack: () => void takeBackOut(),
        onBrushLive: (_, eye, ways, when, cut) => { if (!shiftDrag(eye, ways, when)) sculptStroke(eye, ways, when, cut); },
        onHover: (id, from, way) => { if (!paintHover(id, from, way) && !touchHover(id, from, way) && !freeHover(id, from, way) && !shiftHover(id, from, way)) toolHover(id, from, way); },
        onLit: removePoint,
        onDot: (i, act) => (toolDot(i, act) ? undefined : act === 'remove' ? deleteDot(i) : chooseDot(i)),
        onDotDrag: (i, id, from, way, done, free, back) => (back ? dragBack() : dragDot(i, id, from, way, done, free)),
        onSeamInsert: (gap, id, from, way) => insertDot(gap, id, from, way),
        onSeamOther: takeOther,
        onSeamAim: aimDot,
        onBehind: foundBehind,
        onLoop: (id, eye, ways) => loopAround(id, eye, ways),
        onLoopStart: loopStarted,
        onSpotMissed: (more) => { if (!more && choosesParts(useModel.getState().plan)) choosePlanItem(null); },
        onStroke: (id, eye, ways) => { if (!toolKnife(eye, ways) && !planLine(eye, ways)) void divideAlong(id, eye, ways); },
        onStrokeMissed: () => { if (!knifeMissed()) strokeMissed(); },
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
    viewOfModel.picture = () => v.picture(undefined, aside.current);
    viewOfModel.view = v;
    viewOfBehind(v);
    return () => {
      leaveLook(v.cameraView());
      viewOfModel.picture = viewOfModel.view = null;
      viewOfBehind(null);
      view.current = null;
      v.dispose();
    };
  }, []);

  useEffect(() => view.current?.setTheme(theme), [theme]);
  const flat = useWorkspace((s) => s.flatView);
  useEffect(() => view.current?.setFlat(flat), [flat]);
  useEffect(() => view.current?.setPicture(picture), [picture]);
  // While one part is cut, the others are out of the way.
  const { away, hidden } = useHiddenParts();
  // On the picture for the list they are there.
  useEffect(() => { aside.current = away.filter((k) => !byHand.includes(k)); }, [away, byHand]);
  const shown = useModel((s) => (s.onPlate ? waysNow(s) : null)), lay = useModel((s) => s.lay), holds = useModel((s) => s.holds);
  const made = useClean((c) => c.made), clean = useModel((s) => cleanShapes(s, made));
  const quick = useModel(quickShown), lit = useModel((s) => `${s.plan?.walk ?? ''} ${s.plan?.litAt ?? ''} ${s.plan?.chosen?.join() ?? ''}`), soFar = useModel((s) => s.cutSoFar);
  const items = useMemo((): PartItem[] => {
    // The quick preview of a plan stands in the place of its part; the other parts of the model stay.
    if (quick) {
      const s = useModel.getState(), tints = partTints(now.parts);
      return [...quickItems(s, quick).map((p): PartItem => ({ ...p, visible: true })), ...now.parts.filter((p) => p.key !== quick.part && !p.key.startsWith(`${quick.part}.`)).map((p): PartItem => ({ id: p.key, shape: clean?.[p.key] ?? p.shape, way: p.way, visible: !hidden.includes(p.key), tint: tints.get(p.key)! }))];
    }
    const mine = joined?.now === now ? joined : null, tints = partTints(now.parts), ways = waysApart(now, joined), parts = now.parts.map((p) => ({ ...p, way: ways.get(p.key)! })), part = (key: string): ModelPart => parts.find((p) => p.key === key)!;
    return [
      ...parts.map((p) => ({ id: p.key, shape: brushed ?? before ?? clean?.[p.key] ?? mine?.shapes[p.key] ?? p.shape, way: p.way, visible: !hidden.includes(p.key), tint: tints.get(p.key)!, printed: brushed || before ? null : printed?.parts.get(p.key) ?? null })),
      // A peg stays halfway between its two parts.
      // The pegs of the joint being chosen by hand stand out.
      ...(mine?.pegs ?? []).map(({ id, shape, between: [a, b] }) => ({ id, shape, way: part(a).way.map((v, k) => (v + part(b).way[k]!) / 2) as [number, number, number], visible: !hidden.includes(a) && !hidden.includes(b), tint: jointKey(a, b) === pegPick ? splitterDefaults.choiceColour : printed?.pegs ?? splitterDefaults.pegs.colour, loose: true, clickable: true, connector: true })),
      // One that is part of a piece is seen through it.
      ...(seeInside ? mine?.inner ?? [] : []).map(({ id, shape, between: [a, b], on }) => ({ id, shape, way: part(on).way, visible: !hidden.includes(on), tint: jointKey(a, b) === pegPick ? splitterDefaults.choiceColour : splitterDefaults.pegs.colour, loose: true, connector: true })),
      // A magnet goes with the part it is glued into. The pen mark on it shows which way round it is.
      ...(mine?.discs ?? []).map(({ id, shape, between, part: k, mark }) => ({ id, shape, way: part(k).way, visible: !hidden.includes(k), tint: mark ? magnetDefaults.mark.colour : jointKey(...between) === pegPick ? magnetDefaults.pickedColour : magnetDefaults.colour, loose: true, clickable: true, connector: !mark })),
      // The plug or the bars that a part got with its cut are its own faces of that cut.
      ...(seeInside ? parts.filter((p) => p.clean?.connectors.length && p.shape.cut.indices.length) : []).map((p) => ({ id: `own ${p.key}`, shape: { positions: p.shape.cut.positions, indices: p.shape.cut.indices, normals: new Float32Array(p.shape.cut.positions.length), cut: { positions: new Float32Array(0), indices: new Uint32Array(0) } }, way: p.way, visible: !hidden.includes(p.key), tint: splitterDefaults.pegs.colour, loose: true, connector: true })),
      // Support that is made with a part, only as it lies on the plate.
      ...(shown ? now.parts.flatMap((p) => { const added = supportNow(useModel.getState(), p.key); return added ? [{ id: supportId(p.key), shape: added, way: p.way, visible: !hidden.includes(p.key), tint: splitterDefaults.plates.supportColour, loose: true }] : []; }) : []),
    ];
  }, [now, hidden, joined, pegPick, seeInside, shown, lay, holds, before, brushed, printed, clean, quick, lit, soFar]); // eslint-disable-line react-hooks/exhaustive-deps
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
  useEffect(() => { view.current?.setApart(apart); if (quickShown(useModel.getState()) && !lookingClose()) view.current?.fitAll(); }, [apart]);
  // What the preview pulls apart stays in sight; after a cut the view stays where the user has it.
  const pieces = quick?.pieces;
  useEffect(() => { if (pieces && !lookingClose()) view.current?.fitAll(); }, [pieces]);
  useEffect(() => view.current?.select(selected), [selected]);
  useEffect(() => view.current?.setSingleColours(quick ? quick.colours : byPart && now.parts.length > 1), [byPart, quick, now]);
  // See through: not on the plates, where the parts lie apart and there is nothing to plan.
  useEffect(() => view.current?.setSeeInside(seeInside && !laid), [seeInside, laid]);
  // A chosen joint is seen through its parts as long as it is chosen.
  useEffect(() => view.current?.setFocus(laid ? null : focus), [focus, laid]);
  // The cuts of Split it for me that are in the plan: flat ones by their plane, at the one place near its point; those along an edge by the line they follow.
  const planned = useMemo((): PlannedCut[] => (plan ? plan.items.filter((i) => i.on).flatMap((i): PlannedCut[] => (i.plane && i.seam !== 'edge' ? [{ part: plan.part, plane: { normal: i.plane.normal, offset: dot(i.plane.point, i.plane.normal), point: i.plane.point } }] : i.edge ? [{ part: plan.part, loop: seamLines(i)[0]!.loop }] : [])) : []), [plan?.part, plan?.items]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => view.current?.setPlanned(planned), [planned]);
  useEffect(() => view.current?.setPlane(linePart ?? selected, linePart !== null && lineZ !== null ? { normal: WAYS.flat, offset: lineZ } : plane ? { normal: plane.normal, offset: dot(plane.point, plane.normal) } : base && { normal: WAYS.flat, offset: base.at }), [selected, plane, base, linePart, lineZ]);
  const gridPlanes = useMemo(() => (dividing?.grid?.cuts ? planesOf(dividing.grid.cuts) : null), [dividing]);
  useEffect(() => view.current?.setPlaces((places ?? []).map((p) => ({ id: p.id, positions: p.positions, indices: p.indices, chosen: !kept.includes(p.id), ...(gridPlanes?.[p.id] && { slides: [0, 1, 2].map((k) => Number(k === gridPlanes[p.id]!.k)) as [number, number, number], ...(p.id === dividing?.grid?.picked && { colour: splitterDefaults.choiceColour }) }), ...(spots && { colour: splitterDefaults.choiceColour }), ...(marking && { colour: splitterDefaults.check.colour }), ...(marking === 'parts' && tried && { part: tried.faults[p.id]?.on }) }))), [places, kept, spots, marking, dividing]); // eslint-disable-line react-hooks/exhaustive-deps
  useGridNotes(view);
  // The view goes to a finding of the check before printing when it is chosen.
  useEffect(() => {
    const fault = tried && tried.shown !== null ? tried.faults[tried.shown] : undefined;
    if (fault) view.current?.showPlace(fault.place.id, fault.look);
  }, [tried]);
  useEffect(() => view.current?.setDrawing(drawing), [drawing]);
  // Choosing parts of a plan does not take the keyboard away from the list.
  useEffect(() => view.current?.setChoosing(clicking || picksParts || heightOn, clicking || heightOn), [clicking, picksParts, heightOn]);
  useEffect(() => view.current?.setLooping(!!around || (!!dividing && !dividing.grid) || !!plan?.line || knife, (!!dividing && !dividing.grid) || !!plan?.line || knife, LINE_MOST, !!plan?.line || knife), [around, dividing, plan?.line, knife]);
  useEffect(() => view.current?.setDotting(!!dots), [dots]);
  // The line of a planned cut may lie on the far side.
  useEffect(() => {
    const item = dots?.plan?.state.items[dots.plan.index], way = item?.edge?.way ?? item?.plane?.normal;
    if (way) view.current?.face(way);
  }, [dots?.plan]);
  const chosenDot = dotEdit && dots && dotEdit.of === dots.points ? dotEdit.chosen : null;
  useEffect(() => view.current?.setSeam(dots?.part ?? null, dots?.part ? { line: dots.seam?.line ?? new Float32Array(), dots: dotsAt(dots), closed: !!dots.seam?.closed, closes: tool === 'draw' && !dots.closed, chosen: chosenDot, through: Float32Array.from(seamDots(dots).flat()), others: dots.closed ? [] : (dots.seam?.others ?? []).map((o) => o.line), amber: dots.seam?.live || dots.plan?.drag ? [] : [...(dots.seam?.unsure ?? []), /* Where the panel says what it means. */ ...(tool === 'draw' && !dots.plan ? (dots.seam?.over ?? []).filter((o) => !o.on) : [])], dashed: dots.seam?.live ? [] : (dots.seam?.over ?? []).filter((o) => o.on) } : null), [dots, chosenDot, tool]);
  // While drawing dots: Enter closes the loop, Backspace or Delete takes the chosen dot away (Backspace the last one when none is chosen),
  // The panel takes Backspace and Delete itself, to keep the focus. Escape, undo and redo are the app's: see `cancelModel` and `undoModel`.
  useEffect(() => {
    if (!dots) return;
    const key = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null;
      if (t && ((t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'checkbox') || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.type === 'keyup') return void (e.key.toLowerCase() === 'b' && holdBehind(false));
      if (e.ctrlKey || e.metaKey || e.altKey || (e.key === 'Enter' && t?.tagName === 'BUTTON')) return;
      // Not for a window over the model, nor for what is outside it.
      if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') || (t && t !== document.body && !t.closest('.model-split'))) return;
      if (e.key !== 'Enter' && e.key.toLowerCase() !== 'b' && t?.closest('.dots-panel')) return;
      const act = { b: () => holdBehind(true), B: () => holdBehind(true), Enter: () => { if (!overModel.enter?.()) closeDots(); }, Backspace: deleteChosenDot, Delete: () => { const s = useModel.getState(), c = s.dotEdit && s.dots && s.dotEdit.of === s.dots.points ? s.dotEdit.chosen : null; if (c !== null) deleteDot(c); } }[e.key];
      if (!act) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) act();
    };
    // The key let go in another window: nothing is held any more.
    const away = (): void => holdBehind(false);
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    window.addEventListener('blur', away);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('keyup', key, true); window.removeEventListener('blur', away); stopBehind(); };
  }, [!!dots]); // eslint-disable-line react-hooks/exhaustive-deps
  const planNow = quick ? null : plan && planSeen(plan), planShown = planNow && { ...planNow, picks: [] };
  useEffect(() => view.current?.setChoice(choice?.part ?? plan?.part ?? null, choice ?? planShown, splitterDefaults.choiceColour), [choice, planNow]); // eslint-disable-line react-hooks/exhaustive-deps
  // Another size or way up: show all of it again.
  useEffect(() => {
    const p = useModel.getState().now.parts[0];
    if (phase !== 'open' || !p) return;
    const back = lookBefore();
    if (back) view.current?.setCameraView(back); else view.current?.fit(true);
  }, [phase, tallMm, turns]);
  useToolView(view);
  useTouchView(view);
  usePaintView(view);
  useFreeView(view);
  useShiftView(view);
  useSculptView(view);
  useEvenView(view);
  useWalkView(view);
  const inPaint = useInks((i) => i.panel);
  useSizesView(view, !!dots || !!plane || !!tool || touching || !!dividing || drawing || !!plan?.edit || inPaint);
  const low = Math.min(...now.parts.map((p) => p.min[2])), wide = now.parts.length ? Math.max(...[0, 1].map((k) => Math.max(...now.parts.map((p) => p.max[k]!)) - Math.min(...now.parts.map((p) => p.min[k]!)))) : 0;
  useEffect(() => { if (wide) view.current?.setGround(wide, low); }, [wide, low]);

  return (
    <div className={`parts-view${clicking || heightOn || picking || touching || freeing || shifting || painting ? ' choosing' : ''}`} ref={host} data-testid="parts-view" data-shown={now.parts.filter((p) => !hidden.includes(p.key)).length}>
      {!lost && now.parts.length > 0 && <InsidePanel view={view} />}
      {lost && <p className="model-lost" role="alert">This browser cannot show 3D. Turn on graphics acceleration in its settings, or use another browser.</p>}
    </div>
  );
}

function Busy() {
  const hand = useHandCut((s) => !!s.active);
  const busy = useModel((s) => s.busy), opening = useModel((s) => s.phase === 'opening'), drawing = useModel((s) => s.drawing), finding = useModel((s) => s.finding), stoppable = useModel((s) => s.stoppable), cleaning = useClean((c) => c.working), work = useSteps(hand ? null : busy);
  return (
    <div className="model-note" role="status">
      {busy && !hand && <WorkSteps steps={work.steps} />}
      {hand ? <HandWorking /> : busy ? <span className="model-busy" data-testid="model-busy"><span className="spinner" aria-hidden="true" /> {busy} <WorkTime {...work} />{opening && <button type="button" className="btn" onClick={() => void closeModel()}>Cancel</button>}{stoppable && <button type="button" className="btn" data-testid="step-stop" onClick={stopStep}>Cancel</button>}</span>
        : finding ? <span className="model-busy" data-testid="model-finding"><span className="spinner" aria-hidden="true" /> {finding}</span>
        : drawing ? <span className="model-busy">Drag a line across the model. <button type="button" className="btn" onClick={() => setPlane(null)} data-testid="draw-stop">Cancel</button></span> : cleaning ? <CleanWorking /> : null}
      <QuickNote />
    </div>
  );
}

/** Says that what is seen is a preview, and how far the exact cut is. */
function QuickNote() {
  const on = useModel((s) => !!quickShown(s)), soFar = useModel((s) => s.cutSoFar), ready = soFar && Object.keys(soFar.ready).length;
  if (!on) return null;
  return (
    <div className="quick-note" data-testid="quick-note">
      <span>Quick preview<span className="quick-more">: edges, pegs and part count may still change</span></span>
      <HelpMark what="the quick preview">{soFar ? 'Each part gives way to its exact one as soon as that is ready. The preview stays to look at meanwhile.' : 'It shows how the model comes apart. Edges, pegs and the number of parts may still change. Put parts right with “Go over the parts”. “Cut it” then makes the exact parts, with smooth edges and pegs. A preview cannot be saved or printed.'}</HelpMark>
      {soFar && <strong data-testid="quick-count">{ready} of {soFar.of} {soFar.of === 1 ? 'part' : 'parts'} ready</strong>}
    </div>
  );
}

function ViewBar() {
  // While the preview is shown the switch is for its colours only.
  const apart = useModel((s) => s.apart), byPart = useModel((s) => quickShown(s)?.colours ?? s.byPart), seeInside = useModel((s) => s.seeInside), several = useModel((s) => s.now.parts.length > 1 || !!quickShown(s)), onPlate = useModel((s) => s.onPlate && !!waysNow(s)), coloured = useModel((s) => !!s.info?.coloured), painted = useModel((s) => !!s.paint.on && !quickShown(s)), original = useByHand((h) => h.original), single = byPart && several;
  // See through works with one part too: a plan or a cut is set up on it before there are more. On the plates only Colour by part is left.
  if (onPlate && !((several || byPart) && coloured) && !painted) return null;
  return (
    <div className="model-bar">
      {several && !onPlate && <label className="apart">
        <span>Together</span>
        <input type="range" min={0} max={100} step={1} value={Math.round(apart * 100)} aria-label="Move the parts apart" aria-valuetext={apart === 0 ? 'Together' : apart === 1 ? 'Fully apart' : `${Math.round(apart * 100)} percent apart`} data-testid="apart" onChange={(e) => useModel.setState({ apart: Number(e.target.value) / 100 })} />
        <span>Apart</span>
      </label>}
      {!onPlate && <button type="button" className={`btn${seeInside ? ' on' : ''}`} aria-pressed={seeInside} title="Fade the model, to see the planned cuts (orange) and all that joins the parts (blue-green) inside it" data-testid="see-inside" onClick={() => useModel.setState({ seeInside: !seeInside })}><Blend aria-hidden /> See through</button>}
      {painted && <div className="look-switch" role="group" aria-label="Colors in the view"><button type="button" className={original && !single ? 'btn on' : 'btn'} aria-pressed={original && !single} title="The colors of your file" data-testid="look-original" onClick={() => showOriginal(true)}>Original</button><button type="button" className={original || single ? 'btn' : 'btn on'} aria-pressed={!original && !single} title="The filaments you chose" data-testid="look-printed" onClick={() => showOriginal(false)}>As printed</button></div>}
      {(several || byPart) && coloured && <button type="button" className={`btn${byPart ? ' on' : ''}`} aria-pressed={byPart} title="Show each part in a color of its own" data-testid="by-part" onClick={() => useModel.setState((s) => { const q = quickShown(s); return q ? { quick: { ...q, colours: !byPart } } : { byPart: !byPart }; })}><Palette aria-hidden /> Color by part</button>}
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
  const beside = useHoldAsk((h) => h.beside), saving = useSide((x) => x.step === 'save'), s = useModel(), { problem, health, busy } = s, look = useReady((r) => r.look), now = useReady((r) => lookNow(s, r));
  // A cut refused because of a fault that the app can repair: the repair, right there. Once the model is cut, it cannot be any more.
  const through = !!problem?.includes(THROUGH_ITSELF), jobs = through && now ? readyToDo(now, s.now.cuts).filter((j) => j === 'repair' || j === 'through') : [];
  return (
    <>
      {problem && !(beside && saving && holdAsked(s)) && <p className="model-warning" role="alert" data-testid="model-problem"><TriangleAlert aria-hidden /> <span><Tap>{problem}{!through ? null : !uncut(s) ? ' A model is repaired before it is cut: undo the cuts first.' : now?.stays && !jobs.length ? ' It cannot be repaired here without harm.' : jobs.length > 0 && <> <button type="button" className="btn" disabled={!!busy} data-testid="problem-repair" onClick={() => void readyModel(jobs, false)}>Repair it</button></>}</Tap></span> <UnlockOffer text={problem} /></p>}
      {health && !health.ready && (
        <div className="model-warning" role="alert" data-testid="model-faults">
          <TriangleAlert aria-hidden />
          <div>
            <strong>This model can’t be cut yet.</strong> {health.issues.map((i) => FAULTS[i.kind]).join(' ')} {look && !look.mendable ? look.finding === 'near-shells' ? 'In Prepare, say whether the two surfaces that nearly touch are one.' : 'It could not be repaired here either: repair it in another program and open it again.' : look ? '“Do it all for me” in Prepare repairs it.' : 'Looking whether it can be repaired here…'} Your file was not changed.
          </div>
        </div>
      )}
    </>
  );
}

/** One line that asks for the height when the file does not say one that can be right: which connector a part gets goes by its real size. */
function HeightAsk() {
  const { heightSure, heightAsked, now, tallMm, busy } = useModel();
  const [typed, setTyped] = useState<number | null>(null);
  if (heightSure || now.cuts.length) return null;
  return (
    <div className={`simple-line height-ask${heightAsked ? ' asked' : ''}`} data-testid="height-ask">
      <NumberField label="How tall will it be printed?" value={two(typed ?? tallMm)} min={splitterDefaults.heightRangeMm[0]} max={splitterDefaults.heightRangeMm[1]} step={5} disabled={!!busy} testId="height-ask-mm" onCommit={setTyped} />
      <button type="button" className="btn btn-primary" disabled={!!busy} data-testid="height-ask-ok" onClick={() => void sayHeight(typed ?? tallMm).then(() => setTyped(null))}>OK</button>
    </div>
  );
}

/** How long the computer needs, roughly, for a sentence. */
const waitWords = (seconds: number): string => (seconds < 50 ? 'less than a minute' : `about ${Math.ceil(seconds / 60)} min`);

/** Which parts would be held in another way at `k` times the size: a small part is glued flat, a large one gets a connector. */
function heldNew(s: ReturnType<typeof useModel.getState>, k: number) {
  const { joined, now, pegs } = s, other = joined?.now === now ? heldOtherwise(joined.joints, k, (j) => chosenHere(pegs.joints?.[jointKey(...j.between)])) : [];
  const names = (flat: boolean): string => other.filter((o) => o.flat === flat).map((o) => partNamed(s, now.parts.find((p) => p.key === o.part)!)).join(', ');
  return other.length ? <p className="hint" data-testid="other-height">{[names(false) && `With a connector then: ${names(false)}.`, names(true) && `Flat and glued then: ${names(true)}.`].filter(Boolean).join(' ')}</p> : null;
}
function SizeSection() {
  const L = useLengths(), s = useModel(), { info, tallMm, turns, now, busy, plan } = s;
  const pick = useHeightPoint(), point = pointNow(s, pick), [want, setWant] = useState<number | null>(null);
  // Another size or other parts: what was typed was for the ones before.
  useEffect(() => setWant(null), [now]);
  if (!info) return null;
  const tall = tallShown(s), high = info.size[turns % 2 ? 1 : 2], deep = info.size[turns % 2 ? 2 : 1] * (tall / high), wide = info.size[0] * (tall / high), share = pick.on ? point?.share ?? null : 1;
  const only = now.cuts.length && now.parts.length === 1 ? now.parts[0]! : null; // a base makes it lower
  const size = L.size(only ? (only.max.map((v, i) => v - only.min[i]!) as [number, number, number]) : [wide, deep, tall], 1);
  const cut = now.cuts.length > 0, off = !!busy || !!plan, [least, most] = splitterDefaults.heightRangeMm;
  const resize = (mm: number): void => {
    const to = Math.min(most, Math.max(least, mm));
    if (cut) setWant(Math.abs(to / tall - 1) < 1e-9 ? null : to);
    else void resizeModel(to, turns);
  }, by = (label: string, value: number, testId: string) => <NumberField label={label} value={two(value)} min={two((least * value) / tall)} max={two((most * value) / tall)} step={5} disabled={off} testId={testId} onCommit={(v) => resize((tall * v) / value)} />;
  return (
    <Section kind="size" title="Size" id="model-size" hint={size}>
      <div className="simple-line">
        <div className="segmented size-to" role="group" aria-label="What the height is measured to">
          <button type="button" className={pick.on ? '' : 'on'} aria-pressed={!pick.on} disabled={off} data-testid="height-whole" onClick={() => useHeightPoint.setState({ on: false })}>Whole figure</button>
          <button type="button" className={pick.on ? 'on' : ''} aria-pressed={pick.on} disabled={off} data-testid="height-point" onClick={() => useHeightPoint.setState({ on: true })}>Up to a point</button>
        </div>
        <HelpMark what="the size">Type one of the three, and the others follow. “Up to a point” is for a figure with a crown or a bow: click the place the height is measured to, and the whole figure changes evenly until that place is as high as you type.{cut ? ' The parts are then split again at the new size, with everything you changed. Gaps, pegs and the thinnest wall keep their size, so the parts still fit. One part alone cannot be made larger, as it would not fit the others any more.' : ''}</HelpMark>
      </div>
      {share === null ? <p className="hint" role="status" data-testid="height-click"><Tap>Click the place on the model that the height goes up to.</Tap></p> : by('Height', (want ?? tall) * share, 'model-height')}
      <div className="size-two">{by('Width', wide, 'model-width')}{by('Depth', deep, 'model-depth')}</div>
      {want !== null && (
        <div className="size-ask" role="status" data-testid="size-ask">
          {heldNew(s, want / tall)}
          <p className="hint">Splits it again at {L.size([(wide * want) / tall, (deep * want) / tall, want], 1)}: {waitWords(resizeTakes(s))}. Gaps and pegs keep their size.</p>
          <button type="button" className="btn primary" disabled={off} data-testid="size-go" onClick={() => void resizeSplit(want)}>Make it</button>
          <button type="button" className="btn" data-testid="size-no" onClick={() => setWant(null)}>Cancel</button>
        </div>
      )}
      {!cut && <div className="simple-line">
        <p className="hint" data-testid="model-size-note">{size} <HelpMark what="this size">{sizeFromFile(info, tallMm) ? (sizeSource(info).from === 'as-mm' ? 'This is the size in the file. Its numbers are taken as millimeters.' : 'This is the size in the file.') : 'Type how tall it should be.'} “Turn it up” is for a model that lies on its side: its size stays.</HelpMark></p>
        <button type="button" className="btn" disabled={off} data-testid="model-turn" onClick={() => {
          // The same model on its side: its size stays, so its height is another one.
          const next = (turns + 1) % 4;
          void resizeModel(info.size[next % 2 ? 1 : 2] * (tall / high), next);
        }}><RotateCw aria-hidden /> Turn it up</button>
      </div>}
    </Section>
  );
}

const WAY_LIST: { way: keyof typeof WAYS; label: string; from: string }[] = [
  { way: 'side', label: 'Left and right', from: 'From the left' },
  { way: 'front', label: 'Front and back', from: 'From the front' },
  { way: 'flat', label: 'Top and bottom', from: 'From the bottom' },
];

/** The switch for filling and connecting after a split, and the connector to give. */
function CleanChoice({ on, kind, seat, blocked, onChange }: { on: boolean; /** Null: the one that suits each object, picked by the app. */ kind: JoinKind | null; seat: boolean; blocked: boolean; onChange: (on: boolean, kind: JoinKind | null, seat: boolean) => void }) {
  const L = useLengths(), gap = useModel((s) => cutGap(s.pegs.gapMm));
  return (
    <>
      <label className="check"><input type="checkbox" checked={on} disabled={blocked} data-testid="clean-on" onChange={(e) => onChange(e.target.checked, kind, seat)} /> Fill and connect
        <HelpMark what="Fill and connect">Both parts get their hidden sides filled, so the seam stays tight, and each object gets a connector it can stand on while it prints. It is glued, with {L.len(gap, 2)} of room around it, set under Join.</HelpMark></label>
      {on && (
        <>
          <ConnectorPictures value={kind} disabled={blocked} label="Connector" testId="clean-connector" onChoose={(k) => onChange(on, k, seat)} />
          {kind ? <button type="button" className="link-btn" disabled={blocked} data-testid="clean-connector-auto" onClick={() => onChange(on, null, seat)}>Pick it for me</button> : <p className="hint" data-testid="clean-connector-picked">Picked for you, or choose one.</p>}
          <p className="hint">This fit has not been print-tested yet.</p>
          <label className="check"><input type="checkbox" checked={seat} disabled={blocked} data-testid="clean-seat" onChange={(e) => onChange(on, kind, e.target.checked)} /> Flat seat under thin parts <HelpMark what="a flat seat">Where possible, thin patches get a flat underside, so that they lie flat for printing. Not print-tested yet.</HelpMark></label>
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
  const colours = (m: number[]) => [...new Set(m.map((i) => (groups[i]!.whole ? 'several colors' : colourName(groups[i]!.rgb))))].join(' and ');
  const swatch = (i: number) => <span key={i} className="swatch" style={{ background: `rgb(${groups[i]!.rgb.join(',')})` }} aria-hidden />;
  const named = (m: number[]) => (m.length === 1 ? `Part ${m[0]! + 1}` : `Parts ${m.slice(0, -1).map((i) => i + 1).join(', ')} and ${m.at(-1)! + 1}, as one`);
  const about = (m: number[]) => (m.some((i) => groups[i]!.whole) ? <small>small things of several colors, such as the eyes, each whole</small> : null);
  const chosen = picked.filter((i) => units.some((u) => u.members[0] === i && !u.left));
  return (
    <>
      <ul className="choice-list colour-review" data-testid="colour-review" ref={list}>
        <li data-testid="colour-part">{swatch(0)}<span>Part 1<span className="sr-only">, {colours([0])}</span><small>the body, the largest color</small></span></li>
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
      <button type="button" className="btn" disabled={blocked || chosen.length < 2} data-testid="colour-join" aria-describedby="colour-join-hint" onClick={() => { joinColours(chosen.flatMap((f) => units.find((u) => u.members[0] === f)!.members)); setPicked([]); focus.current = Math.min(...chosen); }}>Join as one part</button>
      <p className="hint" id="colour-join-hint">Tick two or more to join them.</p>
      {children}
    </>
  );
}

/** What the cut itself makes for each connector chosen; with none chosen it picks one. Pins are made after it. */
const CUT_WITH = { peg: 'peg', pin: 'none', taper: 'plug', filament: 'none', dowel: 'none', none: 'none' } as const;
function ObjectSection({ most }: { most: number }) {
  const L = useLengths(), s = useModel(), { choosing, choice, busy, finding, health } = s, picks = choice?.picks ?? [], [deep, setDeep] = useState<number>(splitterDefaults.deeper.usualMm);
  const [clean, setClean] = useState<{ on: boolean; kind: JoinKind | null; seat: boolean }>({ on: splitterDefaults.clean.fill, kind: null, seat: splitterDefaults.clean.seat });
  const [slant, setSlant] = useState(false), slants = !!s.choice && !s.choice.groups && clean.on && (!clean.kind || clean.kind === 'taper');
  const cleanAsk = clean.on ? { fill: true, connector: clean.kind ? CUT_WITH[clean.kind] : 'auto' as const, seat: clean.seat, ...(slants && slant && { slant }) } : undefined, cleanChoice = (blocked: boolean) => <CleanChoice on={clean.on} kind={clean.kind} seat={clean.seat} blocked={blocked} onChange={(on, kind, seat) => setClean({ on, kind, seat })} />;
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
  const why = !s.selected ? 'Click a part first, on the model or in the list.'
    : s.hidden.includes(s.selected) ? `${picked ? partNamed(s, picked) : 'The chosen part'} is hidden. Show it in the list to split it.`
    : !health ? 'The model is still being checked. This takes a moment.' : null;
  const full = !!why;
  const blocked = !!busy || !health, on = choice && s.now.parts.length > 1 ? s.now.parts.find((p) => p.key === choice.part) : undefined;
  return (
    <Section kind="shape" icon={MousePointerClick} title="Split off an object" id="model-object" one="cut" defaultOpen={false} force={choosing} help={helpLines('Choose an object: take off an arm, an eye or something held in the hands, along its own edge.', 'At joints and By color look for narrow places or patches of one color on the chosen part. These are estimates: look at the list before you cut.', `Each makes up to ${most} parts, as set under “Parts, at most”.`)}>
      <HideOthers />
      {!choosing ? (
        <>
          <button type="button" className="btn btn-main" disabled={blocked} data-testid="model-choose" onClick={startChoosing}><MousePointerClick aria-hidden /> Choose an object</button>
          <div className="simple-pair">
            <button type="button" className="btn" data-testid="auto-joints" disabled={blocked || full} onClick={() => propose('joints', most)}>Split at joints</button>
            <button type="button" className="btn" data-testid="auto-colour" disabled={blocked || full} onClick={() => propose('colour', most)}>Split by color</button>
          </div>
          {why && <p className="hint" data-testid="auto-why"><Tap>{why}</Tap></p>}
        </>
      ) : choice?.groups ? (
        <>
          <p className="hint" data-testid="colour-hint">An estimate, by color. <HelpMark name="What becomes a part?">Small marks and thin lines stay with the color around them. A part left on the body stays attached to it. Join things that belong together, such as the eyes and the mouth.</HelpMark>{groupWords(choice.notes)}</p>
          <ColourReview groups={choice.groups} plan={choice.plan} blocked={blocked}>
            <label className="check"><input type="checkbox" checked={smoothSeams} disabled={blocked} data-testid="smooth-seams" onChange={(e) => setSmoothSeams(e.target.checked)} /> Smooth seams between colors <HelpMark what="a smooth seam">The parts meet along a smooth line where two colors touch, not along the small steps of the model’s triangles.</HelpMark></label>
          </ColourReview>
          {cleanChoice(blocked)}
          <div className="main-foot"><button type="button" className="btn btn-primary btn-main" disabled={blocked || unitsOf(choice.groups.length, choice.plan).every((u) => u.left)} data-testid="make-colours" onClick={() => { gone.current = choice; void splitOff(0, cleanAsk, smoothSeams, (clean.on && clean.kind) || undefined); }}>Make parts</button></div>
          <button type="button" className="btn" disabled={blocked} onClick={() => setPlane(null)}>Cancel</button>
        </>
      ) : (
        <>
          {choice?.limit && <p className="hint">These joints are estimates. Adjust the objects before you split them off.</p>}
          <p className="hint"><Tap>{picks.length ? 'Click more to add it, or click something chosen to take it away.' : <>Click the object on the model. <HelpMark name="How does it work without a mouse?">Go to the model, turn it with the arrow keys until the object is in the middle, and press Enter.</HelpMark></>}</Tap></p>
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
          {picks.length > 0 && slants && (
            <details className="more-options">
              <summary data-testid="clean-more">More options</summary>
              <SlantChoice on={slant} disabled={blocked} testId="clean-slant" onChange={setSlant} />
            </details>
          )}
          {picks.length > 0 && !clean.on && (
            <>
              <NumberField label="Cut deeper" value={two(deep)} min={splitterDefaults.deeper.rangeMm[0]} max={splitterDefaults.deeper.rangeMm[1]} step={0.5} slider={splitterDefaults.deeper.sliderMm} disabled={blocked} testId="choice-deep" onCommit={setDeep} />
              <p className="hint">{deep > 0 ? `It gets a straight block behind it, ${L.len(deep, 1)} beyond its edge, that slides into a hole in the rest with ${L.len(cutGap(s.pegs.gapMm), 2)} room around it. That gap can be changed under pegs.` : 'More than 0 gives it a block that slides into the rest, instead of pegs.'}</p>
            </>
          )}
          {picks.length > 0 && <button type="button" className="btn btn-primary btn-main" disabled={blocked || !!finding} data-testid="split-off" onClick={() => { gone.current = choice; void splitOff(clean.on ? 0 : deep, cleanAsk, undefined, (clean.on && clean.kind) || undefined); }}><Scissors aria-hidden /> Split off</button>}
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
    <Section kind="shape" icon={Scissors} title="Cut straight" id="model-cut" one="cut" defaultOpen={false} force={!!plane || drawing || !!dividing || (!!s.dots && !s.dots.plan)} help={helpLines('Choose which way to cut, or draw a line across the model.', 'Draw dots: a cut line around the part, dot by dot.', 'Divide in two: draw a line, and both parts get a connector.', 'Cut into a grid: for a part larger than your printer, in pieces that slide into each other.')}>
      {!part ? <p className="hint"><Tap>Click the part you want to cut.</Tap></p> : (
        <>
          {s.now.parts.length > 1 && <p className="hint">Cutting <strong>{partNamed(s, part)}</strong></p>}
          <HideOthers />
          <div className="split-ways" role="group" aria-label="Which way to cut">
            {WAY_LIST.map((w) => <button key={w.way} type="button" aria-pressed={way === w} className={way === w ? 'on' : ''} disabled={blocked} data-testid={`model-cut-${w.way}`} onClick={() => aim(WAYS[w.way])}>{w.label}</button>)}
            <button type="button" aria-pressed={drawing || (!!plane && !way)} className={drawing || (plane && !way) ? 'on' : ''} disabled={blocked} data-testid="model-cut-draw" onClick={drawCut}><PenLine aria-hidden /> Draw a line</button>
            <button type="button" aria-pressed={!!s.dots && !s.dots.plan} className={s.dots && !s.dots.plan ? 'on' : ''} disabled={blocked || !!s.dots?.plan} data-testid="model-cut-dots" onClick={s.dots ? stopDots : startDots}><Spline aria-hidden /> Draw dots</button>
            <button type="button" aria-pressed={!!dividing && !dividing.grid} className={dividing && !dividing.grid ? 'on' : ''} disabled={blocked} data-testid="model-divide" onClick={() => startDivide(dividing && !dividing.grid ? null : 'peg')}><SplitSquareHorizontal aria-hidden /> Divide in two</button>
            <button type="button" aria-pressed={!!dividing?.grid} className={dividing?.grid ? 'on' : ''} disabled={blocked} data-testid="model-grid" onClick={() => (dividing?.grid ? startDivide(null) : setGrid([1, 1, 1], true, [1, 1, 1]))}><Grid2x2 aria-hidden /> Cut into a grid</button>
          </div>
          {s.dots && !s.dots.plan && <DotsPanel />}
          {dividing?.grid && <GridPanel part={part} grid={dividing.grid} blocked={blocked} />}
          {dividing && !dividing.grid && (
            <>
              <p className="hint" data-testid="divide-hint">Draw a line across the part, from outside to outside. <HelpMark name="How does Divide in two work?">Hold the mouse button and draw where the part should come apart. The cut goes straight in, the way you look at the model. A round pin or a taper needs a straight line. Without a mouse: cut it straight with the buttons above.</HelpMark>{dividing.kind !== 'none' && ' This fit has not been print-tested yet.'}</p>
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
              <legend>It goes through {places!.length} places. Turn off the ones to leave whole.</legend>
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
    <Section kind="shape" icon={Bandage} title="Make it whole again" id="model-repair" one="cut" defaultOpen={false} force={!!mend} help="Fills the places where this part was cut, such as the marks of fingers on an apple. The new surface carries on the shape and the color around it. A hole that goes right through stays a hole.">
      {!part || !isCut(part) ? <p className="hint"><Tap>{part ? 'Nothing was cut off this part. Click another one.' : 'Click the part that should be whole.'}</Tap></p> : !mend ? (
        <>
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
          <NumberField label="Blend into the surface" description="How far the new surface blends into the one around it." value={two(around)} min={min} max={max} step={0.5} disabled={blocked} testId="repair-around" onCommit={setAround} />
          {more && <label className="check"><input type="checkbox" checked={fit} disabled={blocked} data-testid="repair-fit" onChange={(e) => setFit(e.target.checked)} /> Make room in the other parts</label>}
          {more && <p className="hint">{fit ? 'Look whether it can still be put in: that depends on the shape.' : 'It is then too large for the place it came from.'}</p>}
          <p className="hint">The new surface is made up: look at it from all sides.</p>
          <button type="button" className="btn btn-primary btn-main" disabled={blocked || kept.length >= places!.length} data-testid="repair-go" onClick={() => void repairModel(around, more && fit)}><Bandage aria-hidden /> Make it whole</button>
          <button type="button" className="btn" disabled={blocked} data-testid="repair-stop" onClick={() => setPlane(null)}>Cancel</button>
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
    <Section kind="shape" icon={Box} title="Hollow" id="model-hollow" one="cut" defaultOpen={false} hint={on ? L.len(wallMm, 1) : 'Off'} help={helpLines('Leaves a wall all around, and a solid bottom if you want one. The outside does not change.', 'The roof inside leans, so that it prints without supports when the part stands as it does here. Use little or no infill in your printing program, and full infill up to the solid height for a truly solid bottom.')}>
      {!part ? <p className="hint"><Tap>Click the part that should be hollow.</Tap></p> : (
        <>
          <label className="check"><input type="checkbox" checked={on} disabled={!!busy || !health} data-testid="hollow-on" onChange={(e) => setHollow(part.key, { on: e.target.checked })} /> Make {now.parts.length > 1 ? <strong>{partNamed(s, part)}</strong> : 'it'} hollow inside</label>
          {on && (
            <>
              <p className="hint" role="status" data-testid="hollow-found">{pegProblem ?? (room === undefined ? 'Making room inside…' : room === null ? 'This part could not be made hollow. Try another thickness of the wall.' : room ? `${Math.round((100 * room) / part.volumeMm3)} % is hollow: ${cm3(room)} of ${cm3(part.volumeMm3)}. You see it when you save the part and open it in your printing program.` : 'With this wall and this solid bottom there is no room left inside.')}</p>
              <NumberField label="Wall" description="How thick the wall is." value={wallMm} min={d.wallRangeMm[0]} max={d.wallRangeMm[1]} step={0.2} disabled={!!busy} testId="hollow-wall" onCommit={(v) => setHollow(part.key, { wallMm: v })} />
              <NumberField label="Solid bottom" description="Solid from the bottom up to this height." value={solidMm} min={0} max={two(part.max[2] - part.min[2])} step={1} disabled={!!busy} testId="hollow-solid" onCommit={(v) => setHollow(part.key, { solidMm: v })} />
              <p className="hint">Not print-tested yet.</p>
            </>
          )}
        </>
      )}
    </Section>
  );
}
/** The parts, small, above every step: a click chooses one. */
/** The list has its place also while there is nothing to list, so that the model stays where it is when it is cut. */
function PartsHead() {
  const n = useModel((s) => s.now.parts.length), name = useModel((s) => s.name);
  return (
    <div className="parts-head">
      <h2>Parts{n > 1 && <span className="count">{n}</span>}</h2>
      {n < 2 && <p className="hint" data-testid="parts-one"><strong>{name || 'This model'}</strong> is in one piece. Once it is split, its parts are listed here.</p>}
    </div>
  );
}

function PartsList() {
  const s = useModel(), [renaming, setRenaming] = useState<string | null>(null), back = useRef<HTMLButtonElement | null>(null);
  // Its color of its own says something only while the model is shown so.
  const { parts } = s.now, tints = quickShown(s)?.colours ?? s.byPart ? partTints(parts) : null;
  const list = useRef<HTMLUListElement>(null);
  // What is chosen is always in sight in it.
  useEffect(() => { list.current?.querySelector('li.on')?.scrollIntoView?.({ block: 'nearest' }); }, [s.selected]);
  if (parts.length < 2) return null;
  return (
      <ul className={`model-parts${tints ? '' : ' no-key'}`} data-testid="model-parts" aria-label={`${parts.length} parts`} ref={list}>
        {parts.map((p) => {
          const name = partNamed(s, p), hidden = s.hidden.includes(p.key), pull = p.key === s.selected ? pullWords(p.clean, name, pegWayOf(s.now, s.joined, p)) : null;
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
                  {tints && <i style={{ background: tints.get(p.key) }} aria-hidden="true" />}
                  <span>{name}</span>
                  <PartDots of={p.key} />
                  <small><PlanSize box={finishedBox(s.joined?.now === s.now ? s.joined : null, p)} about={false} testId="part-size" /></small>
                  {p.clean && <small data-testid="part-connector">{connectorLine(p.clean)}</small>}
                  {pull && <small data-testid="part-pull">{pull}</small>}
                </button>
              )}
              <OneColour of={p.key} name={name} />
              <LockButton of={p.key} name={name} />
              <button type="button" className="icon-btn" title="Change the name" aria-label={`Change the name of ${name}`} ref={renaming === p.key ? back : undefined} onClick={() => setRenaming(p.key)}><Pencil size={16} /></button>
              <button type="button" className="icon-btn" title="Save only this part" aria-label={`Save only ${name}`} disabled={!!s.busy} onClick={() => void saveParts(p.key)}><Download size={16} /></button>
              <button type="button" className="icon-btn" title={hidden ? 'Show' : 'Hide'} aria-label={hidden ? `Show ${name}` : `Hide ${name}`} onClick={() => hidePart(p.key)}>{hidden ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              {s.now.parts.length > 1 && <button type="button" className="icon-btn" title="Delete this part. Undo brings it back" aria-label={`Delete ${name}`} data-testid="part-delete" disabled={!!s.busy || !!s.quick} onClick={() => void deletePart(p.key, name)}><Trash2 size={16} /></button>}
            </li>
          );
        })}
      </ul>
  );
}

/** What else can be saved with the parts. */
function SheetSection() {
  const s = useModel();
  if (s.now.parts.length < 2) return null;
  return (
    <div className="simple-line">
      <button type="button" className="btn btn-main" disabled={!!s.busy} data-testid="save-sheet" onClick={() => void saveSheet()}><ListOrdered aria-hidden /> Save the assembly sheet</button>
      <HelpMark name="What are the files?">{helpLines('Assembly sheet: a page with pictures that shows how to put the printed parts together, step by step. It opens on a phone and can be printed. Choose the filaments first, and it lists them too.', 'Export, at the top, then Save the parts gives one STL file for each part, hidden ones too. These have the shape but not the colors. For colors, save the project under “Colors and filaments”.')}</HelpMark>
    </div>
  );
}

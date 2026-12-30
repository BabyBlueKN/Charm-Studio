/**
 * Sketch editor canvas (spec §4.3): draw lines, rectangles, circles and arcs on a millimetre
 * grid, add geometric constraints and dimensions, and drag points while the solver keeps every
 * constraint. Conflicting constraints are refused with a message instead of distorting the sketch.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Circle, Heart, Image as ImageIcon, Minus, MousePointer2, PanelRight, Pencil, Plus, Slash, Spline, Square, Trash2 } from 'lucide-react';
import { featureDefaults, studioDefaults, workspaceDefaults } from '@charm-studio/defaults';
import {
  addConstraint,
  addEntity,
  addReadyShape,
  addRectangle,
  addRules,
  addStroke,
  bendBy,
  bendOf,
  bendThrough,
  changeSize,
  closesItself,
  closeShapes,
  cornerAt,
  cornerOfArc,
  DIMENSION_KINDS,
  distanceToEntity,
  drawnRules,
  drawnShapes,
  dropRule,
  entitySize,
  isLevelRule,
  isRound,
  isSqueezed,
  letGo,
  looseEnd,
  measure,
  middleOf,
  moveLines,
  movePoint,
  movePoints,
  offersFor,
  openLines,
  pointAt,
  pointsWith,
  refsOf,
  removeItems,
  resizeShape,
  roundCorner,
  roundedCorners,
  roundingPoints,
  roundingRules,
  sampleSegment,
  setCorner,
  setEntitySize,
  shapeAt,
  sharpEnds,
  sketchExtent,
  sketchProfile,
  solveDrawing,
  solveSketch,
  wholeShape,
  writtenSize,
  type Constraint,
  type ConstraintKind,
  type DrawnRule,
  type DrawnShape,
  type NewConstraint,
  type Offer,
  type SketchData,
  type SketchEntity,
  type Sized,
  type SolveResult,
} from '@charm-studio/sketch';
import { useApp } from '../state/app';
import type { DragTarget, SolveReply, SolveRequest } from './solve.worker';
import { NumberField } from '../ui/NumberField';
import { keyOverrides, useKeyLabels } from '../state/keyBindings';
import { resolveKey, type ActionId, type KeyLike } from '../state/shortcutRegistry';
import { toShown, toStored, useLengths } from '../state/units';
import { evaluateExpression } from '../ui/expr';
import { snapSketchPoint } from '../state/sketchSnap';
import { gridPoint, gridValue, NO_GUIDES, NOTHING_HELD, type SnapGuides } from '../state/snapping';
import { useWorkspace } from '../state/workspace';
import { SnapSettings } from '../ui/SnapSettings';
import { NOTHING_PENDING, type Pending } from './drawingHistory';
import { cookieOutline, cookieShapes, describeCookie } from './cookieOutline';
import { ReadyShapes, roomFor } from './ReadyShapes';
import { OfferBar, RuleSigns, signSize, type SignPlace } from './OfferBar';
import { ShapeSize, SizeField, SizeLabels, besideLine, outwards, place, sizeItems, type Spot, type Stage } from './SizeOnLine';
import { ShapeList } from './ShapeList';
import { ownUndo } from './ready';
import { isPicture } from '../state/fileKinds';
import { cornersOfTrace, gripOf, pulledTrace, readPicture, type Trace, type TraceGrip } from './trace';
import { TraceImage, TracePanel } from './TracePicture';
import { curveThrough, SnapWord, snapWords } from './SnapWord';
import { clashText, describeSketch, freedomWords, RULE_NAMES, RULE_WORDS, ruleName } from './words';
import { Tap } from '../ui/Tap';

type Tool = 'select' | 'line' | 'pencil' | 'rect' | 'circle' | 'arc' | 'ready' | 'trace';


const TOOLS: Array<{ id: Tool; key: ActionId; label: string; icon: typeof Slash; hint: string }> = [
  { id: 'select', key: 'sketchChange', label: 'Change', icon: MousePointer2, hint: 'Click a line or a corner and type its size. Pull its middle dot to bend it, drag it to move it. The + beside it, or Shift, chooses one more.' },
  { id: 'line', key: 'sketchLine', label: 'Line', icon: Slash, hint: 'Click to put down corners, or type a length and press Enter. Escape ends the line.' },
  { id: 'pencil', key: 'sketchPencil', label: 'Pencil', icon: Pencil, hint: 'Hold and draw, then let go. The line comes out smooth. End near the start and the shape closes.' },
  { id: 'rect', key: 'sketchBox', label: 'Box', icon: Square, hint: 'Click one corner, then the opposite one.' },
  { id: 'circle', key: 'sketchCircle', label: 'Circle', icon: Circle, hint: 'Click the middle, then a point on the edge.' },
  { id: 'arc', key: 'sketchCurve', label: 'Curve', icon: Spline, hint: 'Click where the curve starts, then where it ends, then pull its middle and click.' },
  { id: 'ready', key: 'sketchReady', label: 'Ready-made', icon: Heart, hint: 'Choose a shape. It is put down as lines and curves that you can change.' },
];

const TRACE_HINT = 'Drag the picture to its place, or pull a corner to change its size. Then choose a tool and draw over it.';

/** Whether More was left open, for the next drawing of this visit. */
let moreOpen = false;

/** The arrow keys, as steps. */
const ARROWS: Partial<Record<ActionId, [number, number]>> = { sketchLeft: [-1, 0], sketchRight: [1, 0], sketchUp: [0, 1], sketchDown: [0, -1] };
/** A finger takes a point, line or handle from this far, px: 40 px across. */
const FINGER_PX = 20;
/** So far a finger moves before it draws or drags, px. Less is a tap. */
const FINGER_MOVES = 10;
const isField = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

/** A snapped place is exactly on a point or not on it at all, mm. */
const ON_POINT = 1e-6;

export interface SketchCanvasProps {
  value: SketchData;
  /** A change, and what is being drawn after it. `goesOn`: it belongs to the step before, as when an arrow key is held down. */
  onChange: (s: SketchData, pending: Pending, goesOn?: boolean) => void;
  /** What is being drawn; kept outside, so undo can step back a line that is not finished. */
  pending: Pending;
  onPending: (p: Pending) => void;
  /** Revolve sketches show the axis (x = 0). */
  axis?: 'revolve' | 'path' | null;
  testId?: string;
  /** Told when a point drag starts and when its result is committed (save waits for it). */
  onBusy?: (busy: boolean) => void;
  /** Where Wide and High go; without it they are not offered. */
  panel?: HTMLElement | null;
  /** The whole window (`DrawPage`) instead of a part of a window: what goes above, beside and below the drawing. */
  page?: { /** The drawing becomes a cookie: what is inside its edge is pressed. */ cookie: boolean; head: React.ReactNode; side: React.ReactNode; foot: React.ReactNode; error: string | null; /** Wide and High; a cookie gets its size on the next page. */ sizes: boolean;
    /** The picture under the drawing, to draw over. */ trace: Trace | null; onTrace: (t: Trace | null, goesOn?: boolean) => void };
}

/** What went wrong, and the way out of it. */
interface Message { text: string; /** It worked, but there is something to know. */ soft?: boolean; go?: { label: string; size: string; run: () => void } }
/** Largest size that can be typed, mm. */
const MAX_MM = 10000;

/** What is dragged. `point` is the one that snaps; with `move` it stands for the lines that go along. */
interface Drag {
  point: string;
  base: SketchData;
  /** From the finger to the point: a finger beside a corner does not make it jump. */
  off?: [number, number];
  /** A line that is bent. */
  bend?: string;
  /** A corner that is rounded, by pulling from `from` (mm along `inward`). */
  round?: { point: string; r: number; from: number; inward: readonly [number, number]; reach: number; most: number };
  move?: { ids: string[]; whole: boolean; from: [number, number]; /** From the pointer to the point. */ off: [number, number]; /** The rest of the drawing, to line up with. */ rest: SketchData };
}

/** Full solve results by sketch object, so a drag's final result (solved in the worker) is not solved again here. */
const solvedSketches = new WeakMap<SketchData, SolveResult>();

/**
 * Point drags solved in a worker (review 2026-12-11, rounds 1 and 2). Each drag is one gesture:
 * previews go out one at a time, newest position only; on release the pointer-up position is solved
 * in full (with the degrees-of-freedom analysis) and committed when that answer arrives. Replies of
 * an earlier gesture are ignored, and no new drag starts while one is finishing. If the final
 * position cannot be solved, the gesture's last good preview is committed.
 */
function useDragSolver(onPreview: (s: SketchData) => void, onFinal: (s: SketchData | null, lost?: ConstraintKind[]) => void) {
  const st = useRef({
    worker: null as Worker | null,
    busy: false,
    seq: 0,
    gesture: 0,
    base: null as SketchData | null,
    want: null as DragTarget | null,
    final: null as DragTarget | null,
    lastGood: null as SketchData | null,
    finishing: false,
  }).current;
  const cb = useRef({ onPreview, onFinal });
  cb.current = { onPreview, onFinal };
  useEffect(() => () => st.worker?.terminate(), [st]);
  const settle = (sk: SketchData | null, lost?: ConstraintKind[]) => {
    st.finishing = false;
    st.final = null;
    cb.current.onFinal(sk ?? st.lastGood, lost);
  };
  const pump = () => {
    const w = st.worker;
    if (!w || st.busy || !st.base) return;
    const target = st.want ?? st.final;
    if (!target) return;
    const final = !st.want;
    if (final) st.final = null;
    else st.want = null;
    st.busy = true;
    const req: SolveRequest = { id: ++st.seq, gesture: st.gesture, final, sketch: st.base, drag: target };
    w.postMessage(req);
  };
  const ensureWorker = () => {
    if (st.worker) return;
    const w = new Worker(new URL('./solve.worker.ts', import.meta.url), { type: 'module', name: 'sketch-solver' });
    w.onmessage = (e: MessageEvent<SolveReply>) => {
      st.busy = false;
      const r = e.data;
      if (r.gesture === st.gesture) {
        if (r.final) {
          if (r.sketch && r.result) solvedSketches.set(r.sketch, { ...r.result, sketch: r.sketch });
          settle(r.sketch, r.lost);
        } else if (r.sketch) {
          st.lastGood = r.sketch;
          cb.current.onPreview(r.sketch);
        }
      }
      pump();
    };
    w.onerror = (e) => {
      e.preventDefault();
      st.busy = false;
      st.worker?.terminate();
      st.worker = null;
      if (st.finishing) settle(null);
    };
    st.worker = w;
  };
  return {
    get finishing() {
      return st.finishing;
    },
    begin(base: SketchData) {
      ensureWorker();
      st.gesture++;
      st.base = base;
      st.want = st.final = st.lastGood = null;
      st.finishing = false;
    },
    move(target: DragTarget) {
      if (st.finishing || !st.base) return;
      st.want = target;
      pump();
    },
    end(target: DragTarget) {
      if (!st.base || st.finishing) return;
      st.finishing = true;
      st.want = null;
      st.final = target;
      if (!st.worker) return settle(null);
      pump();
    },
    cancel() {
      st.gesture++;
      st.want = st.final = st.lastGood = null;
      st.base = null;
      st.finishing = false;
    },
  };
}

export function SketchCanvas({ value, onChange, pending: drawing, onPending, axis = null, testId = 'sketch-canvas', onBusy, panel = null, page }: SketchCanvasProps) {
  const L = useLengths();
  const { tip: withKey } = useKeyLabels();
  const svgRef = useRef<SVGSVGElement>(null);
  const snapEnabled = useApp((s) => s.project.settings.snapEnabled);
  const snapMm = useApp((s) => s.project.settings.snapMm);
  const snapKinds = useWorkspace((s) => s.snap);
  // What the pointer lines up with now; the handlers read the ref, as with the drag below.
  const guidesRef = useRef<SnapGuides>(NO_GUIDES);
  const [guides, setGuides] = useState<SnapGuides>(NO_GUIDES);
  const [tool, setTool] = useState<Tool>(() => (TOOLS.find((t) => drawing.at.length && t.id === drawing.tool)?.id ?? (page && value.entities.length ? 'select' : 'line')));
  const [selected, setSelected] = useState<string[]>([]);
  /** The lines of a shape that was chosen as one thing. */
  const [asOne, setAsOne] = useState('');
  const chooseShape = (ids: Iterable<string>) => {
    const list = [...ids];
    setAsOne(list.join());
    setSelected(list);
  };
  /** The next click chooses one more thing, as with Shift. */
  const [adding, setAdding] = useState(false);
  const pending = drawing.tool === tool ? drawing.at : [];
  const setPending = (at: string[]) => { if (at.length || drawing.at.length) onPending(at.length ? { tool, at } : NOTHING_PENDING); };
  /** Give a change on, with what is being drawn after it. */
  const change = (s: SketchData, at: string[] = [], goesOn = false) => {
    own.current = true;
    onChange(s, at.length ? { tool, at } : NOTHING_PENDING, goesOn);
  };
  /** The change came from here, not from undo or redo. */
  const own = useRef(false);
  /** What happened, for a screen reader. The same words twice are still two things. */
  const [said, setSaid] = useState('');
  const say = (text: string) => setSaid((before) => (before === text ? `${text}\u00a0` : text));
  /** A closed shape ends the Line tool by itself, so the next click can give a line its size. */
  const ended = useRef(false);
  const endLine = () => {
    ended.current = true;
    setTool('select');
  };
  // Undo of the closing line: drawing goes on from the corner before.
  useEffect(() => {
    if (!ended.current || tool !== 'select' || drawing.tool !== 'line' || !drawing.at.length) return;
    ended.current = false;
    setTool('line');
    setSelected([]);
  }, [drawing, tool]);
  const [hover, setHover] = useState<[number, number] | null>(null);
  /** The cross of the keyboard, where the arrow keys brought it; null while the mouse draws. */
  const [cross, setCross] = useState<[number, number] | null>(null);
  /** The last thing was done with a finger: everything is taken from further away. */
  const [touch, setTouch] = useState(() => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  /** The field on the drawing takes how far the chosen line bends, not its length. */
  const [bending, setBending] = useState(false);
  const [message, setProblem] = useState<Message | null>(null);
  const setMessage = (text: string | null) => setProblem(text === null ? null : { text });
  /** What is typed in the size on the drawing; null when nothing is. */
  const [draft, setDraft] = useState<string | null>(null);
  const sizeRef = useRef<HTMLInputElement>(null);
  /** A number begun in any field: leaving the field takes it over, and only then the drawing can be moved. */
  const typing = useRef(false);
  /** Counts refused sizes: the field then shows the size that is still there. */
  const [refused, setRefused] = useState(0);
  const [even, setEven] = useState(true);
  const [over, setOver] = useState<string | null>(null);
  /** The pointer is in a shape that can be dragged. */
  const [inside, setInside] = useState(false);
  /** The pointer is on a handle that bends or rounds. */
  const [pull, setPull] = useState(false);
  const onKnob = useRef(false);
  const [sideOpen, setSideOpen] = useState(false);
  /** The last place the pointer gave, for a length typed in its direction. */
  const aim = useRef<[number, number] | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  // Pointer events can arrive before React re-renders (a quick click right after a drag), so the
  // handlers read the drag from a ref, never from a stale render (CI flake 2026-12-15).
  const dragRef = useRef<Drag | null>(null);
  const busyCb = useRef(onBusy);
  busyCb.current = onBusy;
  const setDrag = (d: Drag | null) => {
    if (!dragRef.current !== !d) busyCb.current?.(!!d);
    dragRef.current = d;
    setDragState(d);
  };
  useEffect(() => () => { if (dragRef.current) busyCb.current?.(false); }, []);
  const [view, setView] = useState(() => fitView(value, page?.trace));
  const [area, setArea] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const svg = svgRef.current!, read = () => setArea({ w: svg.clientWidth, h: svg.clientHeight });
    read();
    const seen = new ResizeObserver(read);
    seen.observe(svg);
    return () => seen.disconnect();
  }, []);
  const stage = useMemo<Stage>(() => ({ ...area, cx: view.cx, cy: view.cy, scale: Math.min(area.w / view.span, area.h / (view.span * 0.6)) }), [area, view]);
  // A drag shows the solver's live result without committing every step.
  const [live, setLive] = useState<SketchData | null>(null);
  const s = live ?? value;
  // Full analysis (status, failing and redundant constraints) for the committed sketch only: a
  // drag's live preview is already solved, in the worker (review 2026-12-11).
  const solved = useMemo(() => solvedSketches.get(value) ?? solveSketch(value), [value]);
  const plainShapes = useMemo(() => drawnShapes(value), [value]);
  const isCookie = !!page?.cookie;
  /** The drawing as a cookie, on the page that makes one. It follows a drag. */
  const cookie = useMemo(() => {
    if (!isCookie) return null;
    const o = live ? cookieOutline(live, { status: 'ok', sketch: live }) : cookieOutline(value, solved, plainShapes);
    return { o, parts: 'problem' in o ? null : cookieShapes(value, plainShapes) };
  }, [isCookie, live, value, solved, plainShapes]);
  const shapes = cookie?.parts?.shapes ?? plainShapes;
  /** The shape whose row is pointed at. */
  const [lit, setLit] = useState<DrawnShape | null>(null);
  const status = drag ? { text: 'Moving…', tone: 'none' as const, open: false } : cookie ? describeCookie(value, solved, cookie.o) : describeSketch(value, solved, axis === 'path');
  const closing = useMemo(() => (status.open ? closeShapes(value) : null), [status.open, value]);
  const loose = useMemo(() => new Set(status.open ? openLines(value).flatMap((o) => o.ends.map((p) => p.id)) : []), [status.open, value]);
  const [more, setMore] = useState(() => moreOpen || value.constraints.some((c) => DIMENSION_KINDS.has(c.kind) && !isLevelRule(c) && !ofCurve(value, c)));
  const preview = useDragSolver(setLive, (final, lost) => {
    if (final) {
      change(final);
      if (lost?.length) told.current = lostText(lost, dragRef.current?.bend ?? '');
    } else if (dragRef.current?.bend) cannotBend(dragRef.current.bend);
    else if (dragRef.current?.move) setMessage('This is pinned, or tied to something that is. The rules are under More.');
    setLive(null);
    setDrag(null);
  });
  /** A line that is bent, or a curve that is straight now, has lost a rule. */
  const lostText = (lost: readonly ConstraintKind[], id: string) => {
    const line = value.entities.find((e) => e.id === id)?.kind === 'line';
    return `A ${line ? 'curve' : 'straight line'} cannot keep “${lost[0] === 'equal' ? (line ? RULE_NAMES.sameLength : RULE_NAMES.sameSize) : RULE_WORDS[lost[0]!]}”, so that rule was taken away. Undo brings it back.`;
  };
  /** Said once the drawing has changed; a change takes other messages away. */
  const told = useRef<string | null>(null);
  const P = useMemo(() => new Map(s.points.map((p) => [p.id, p])), [s]);
  const rounded = useMemo(() => roundedCorners(s), [s]);
  /** Points nobody put there: where a rounding begins and ends, and the middles of curves, unless theirs is chosen. */
  const hidden = useMemo(() => {
    const out = roundingPoints(rounded), ends = new Set(s.entities.flatMap((e) => (e.kind === 'circle' ? [e.c] : [e.a, e.b])));
    for (const e of s.entities) if (e.kind === 'arc' && !ends.has(e.c) && !(selected.length === 1 && [e.id, e.c].includes(selected[0]!)) && !drawing.at.includes(e.c)) out.add(e.c);
    for (const c of rounded) out.add(c.centre);
    return out;
  }, [s, rounded, selected, drawing]);
  /** What a point can snap to. */
  const seen = useMemo<SketchData>(() => ({ ...value, points: value.points.filter((p) => !hidden.has(p.id)) }), [value, hidden]);

  // Undo can take away what was chosen; a message is about the drawing it was said of.
  const first = useRef(value);
  useEffect(() => {
    if (!own.current && first.current !== value) say(`One step back or forward. ${value.entities.length === 1 ? '1 line or curve' : `${value.entities.length} lines and curves`} in the drawing.`);
    own.current = false;
    first.current = value;
    setAdding(false);
    setSelected((cur) => cur.filter((id) => [value.points, value.entities, value.constraints].some((l) => l.some((x) => x.id === id))));
    setProblem(told.current === null ? null : { text: told.current, soft: true });
    told.current = null;
    setDraft(null);
    setLit(null);
  }, [value]);

  /** Pixels → mm for sizes that should look constant on screen. */
  const pxMm = () => (stage.scale > 0 ? 1 / stage.scale : view.span / 600);
  const toMm = (e: { clientX: number; clientY: number }): [number, number] => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const q = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return [q.x, -q.y];
  };
  const snapRadius = () => featureDefaults.sketchSnapPx * pxMm();
  /** How far from a thing it is still taken. */
  const reach = () => (touch ? FINGER_PX * pxMm() : snapRadius());
  /** Where the pointer puts a point, with the snapping of the 2D view (state/sketchSnap); Alt turns it off. */
  const snapped = (e: { clientX: number; clientY: number; altKey: boolean }): [number, number] => {
    const d = dragRef.current, m = toMm(e);
    if (tool === 'pencil') {
      // Drawn by hand: only the end of another line pulls, and the line begins there.
      const at = penEnd(m);
      guidesRef.current = at ? { ...NO_GUIDES, point: at } : NO_GUIDES;
      setGuides(guidesRef.current);
      return at ?? m;
    }
    // A finger covers the point it means.
    const under = touch && !d && !e.altKey ? nearestPoint(m, FINGER_PX * pxMm()) : null;
    if (under) {
      guidesRef.current = { ...NO_GUIDES, point: under, held: under };
      setGuides(guidesRef.current);
      return under;
    }
    const { at, guides } = snapSketchPoint(d?.move?.rest ?? seen, d?.point ?? null, d?.move ?? d?.off ? [m[0] + (d.move?.off ?? d.off!)[0], m[1] + (d.move?.off ?? d.off!)[1]] : m, {
      kinds: snapKinds, gridMm: snapEnabled ? snapMm : null, insetMm: 0, off: e.altKey, held: guidesRef.current.held ?? NOTHING_HELD,
      toleranceMm: workspaceDefaults.guideSnapPx / svgRef.current!.getScreenCTM()!.a,
    });
    guidesRef.current = guides;
    setGuides(guides);
    return at;
  };

  const nearestPoint = (m: [number, number], far: number): [number, number] | null => {
    let at: [number, number] | null = null;
    for (const p of seen.points) {
      const d = Math.hypot(p.x - m[0], p.y - m[1]);
      if (d <= far) [at, far] = [[p.x, p.y], d];
    }
    return at;
  };

  // ---- the pencil
  const penSizes = () => { const { smoothPx, fitPx, cornerPx, closePx, ...own } = featureDefaults.pencil, mm = pxMm(); return { ...own, smoothMm: smoothPx * mm, fitMm: fitPx * mm, cornerMm: cornerPx * mm, closeMm: closePx * mm }; };
  /** The end of another line that a line drawn by hand joins there. */
  const penEnd = (m: [number, number]): [number, number] | null => { const p = P.get(looseEnd(value, m, penSizes().closeMm) ?? ''); return p ? [p.x, p.y] : null; };
  /** Where the hand has been since it was put down, mm. The handlers read the ref, as with a drag. */
  const penRef = useRef<Array<[number, number]> | null>(null);
  const [pen, setPenState] = useState<Array<[number, number]> | null>(null);
  const setPen = (p: Array<[number, number]> | null) => { penRef.current = p; setPenState(p); };
  const penMove = (e: React.PointerEvent) => {
    const all = penRef.current!, seenAt = e.nativeEvent.getCoalescedEvents?.() ?? [], least = pxMm() / 2, more: Array<[number, number]> = [];
    for (const q of seenAt.length ? seenAt : [e.nativeEvent]) {
      const m = toMm(q), last = more.at(-1) ?? all.at(-1)!;
      if (Math.hypot(m[0] - last[0], m[1] - last[1]) >= least) more.push(m);
    }
    if (more.length) setPen([...all, ...more]);
  };
  const penUp = () => {
    const drawn = penRef.current!;
    setPen(null);
    const r = addStroke(value, drawn, penSizes());
    if (r === 'full') return setMessage('This drawing is full. Delete something first.');
    if (!r) return setProblem({ text: 'Hold and draw, then let go.', soft: true });
    if (commit(r.sketch, 'Pencil')) say(r.closed ? 'The line is drawn, and it is closed.' : 'The line is drawn.');
  };

  // ---- the picture to trace
  /** The picture while it is moved, made larger or fainter; the drawing gets it when that is done. */
  const [traceLive, setTraceLive] = useState<Trace | null>(null);
  const trace = page?.trace ? (traceLive ?? page.trace) : null;
  const tracing = useRef<{ grip: TraceGrip; from: [number, number]; base: Trace } | null>(null);
  const setTrace = (t: Trace | null, goesOn = false) => { setTraceLive(null); page!.onTrace(t, goesOn); };
  const traceDown = (e: React.PointerEvent) => {
    const m = toMm(e), grip = trace && gripOf(trace, m, (touch ? FINGER_PX : 12) * pxMm());
    if (!grip) return;
    svgRef.current!.setPointerCapture(e.pointerId);
    tracing.current = { grip, from: m, base: trace };
  };
  const pictureInput = useRef<HTMLInputElement>(null);
  /** Lay a picture under the drawing: as large as what is drawn, else as a cookie, in the middle. */
  const addPicture = async (file: File) => {
    try {
      const { pic, ratio } = await readPicture(file);
      // Gone to another drawing meanwhile: it does not belong there.
      if (!svgRef.current) return;
      const box = sketchExtent(value), long = box ? Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], 1) : studioDefaults.stampFootprintMm, old = page!.trace;
      const t: Trace = old
        ? { ...old, pic, ratio, hidden: false }
        : { pic, ratio, wide: ratio > 1 ? long / ratio : long, x: box ? (box.min[0] + box.max[0]) / 2 : view.cx, y: box ? (box.min[1] + box.max[1]) / 2 : view.cy, strength: featureDefaults.trace.strength };
      setTrace(t);
      setMessage(null);
      pick('trace', true);
      if (!old) setView(fitView(value, t));
      say('The picture lies under the drawing. The arrow keys move it.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };
  const addRef = useRef(addPicture);
  addRef.current = addPicture;
  const onPage = !!page;
  // A picture that was copied is pasted under the drawing.
  useEffect(() => {
    if (!onPage) return;
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(isPicture);
      if (!file || isField(e.target)) return;
      e.preventDefault();
      void addRef.current(file);
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [onPage]);
  // Undo took the picture away while it was being moved.
  useEffect(() => { if (tool === 'trace' && !page?.trace) setTool('select'); }, [tool, page?.trace]);

  /** Commit a change: solve, refuse conflicts, keep the solved positions. */
  const commit = (next: SketchData, what = 'That change', at: string[] = []): boolean => {
    const r = solveDrawing(next);
    if (r.status !== 'ok') {
      setMessage(r.status === 'invalid' ? `${what}: ${r.message}` : `${what}: this does not go with the sizes and rules already there. Nothing was changed.`);
      return false;
    }
    setMessage(null);
    change(r.sketch, at);
    return true;
  };

  const keepInView = (sk: SketchData) => {
    const e = sketchExtent(sk), w = area.w / 2 / stage.scale, h = area.h / 2 / stage.scale;
    if (e && (e.min[0] < view.cx - w || e.max[0] > view.cx + w || e.min[1] < view.cy - h || e.max[1] > view.cy + h)) setView(fitView(sk));
  };

  /** Give the drawing a size. One that does not fit changes nothing, and says what is in the way. */
  const give = (op: (s: SketchData) => Sized, asked: string, otherwise?: () => string | null) => {
    const take = (sk: SketchData) => {
      if (sk !== value && !commit(sk, 'That size')) return;
      setDraft(null);
      keepInView(sk);
    };
    const r = op(value);
    if (r.ok) {
      setProblem(null);
      return take(r.sketch);
    }
    setDraft(null);
    setRefused((n) => n + 1);
    if (r.most !== undefined) return setMessage(r.most < 0.1 ? 'There is no room to round this corner.' : `This corner can be at most ${L.len(Math.floor(r.most * 10) / 10)} round. Nothing was changed.`);
    const way = r.clash ? null : (otherwise?.() ?? null), c = value.constraints.find((k) => k.id === (r.clash ?? (way ? null : r.rule)));
    const size = c && r.clash ? (c.kind === 'angle' ? `${writtenSize(c)}°` : L.len(writtenSize(c), 2)) : null, rule = c && !size ? ruleName(value, c) : null;
    setProblem({
      text: clashText(asked, size, way, rule),
      go: c ? { label: `Let go of ${size ?? `“${rule}”`}`, size: c.id, run: () => {
        const again = op(letGo(value, c.id));
        if (again.ok) take(again.sketch);
        svgRef.current?.focus({ preventScroll: true });
      } } : undefined,
    });
  };

  /** A rule, or the same one for each thing that is chosen: all in one change. */
  const addC = (...cs: NewConstraint[]) => {
    const next = cs.reduce((sk, c) => addConstraint(sk, c).sketch, value), refs = next.constraints.slice(value.constraints.length).map(refsOf), r = solveDrawing(next);
    if (r.status === 'invalid' || (r.status === 'ok' && !isSqueezed(value, r.sketch))) {
      if (commit(next, RULE_WORDS[cs[0]!.kind])) setSelected([]);
    } else give((sk) => addRules(sk, cs, refs.flatMap((x) => x.slice(0, 1)), refs.flatMap((x) => x.slice(1))), `“${ruleName(next, next.constraints.at(-1)!)}”`);
  };
  const takeOffer = (o: Offer) => {
    if (commit(o.sketch, RULE_NAMES[o.name])) say(`${RULE_NAMES[o.name]}: done.`);
    // The button goes away; the keys stay with the drawing.
    svgRef.current?.focus({ preventScroll: true });
  };
  const takeAway = (r: DrawnRule) => {
    told.current = `“${RULE_NAMES[r.name]}” is taken away. Undo brings it back.`;
    if (!commit(dropRule(value, r.ids), RULE_NAMES[r.name])) told.current = null;
    setMarked(null);
    svgRef.current?.focus({ preventScroll: true });
  };

  /** A line that is exactly level or upright (snapping) keeps that as a rule, unless the rules there already make it so. */
  const keepStraight = (sk: SketchData, line: string): SketchData => {
    const l = sk.entities.find((e) => e.id === line);
    if (l?.kind !== 'line') return sk;
    const a = sk.points.find((p) => p.id === l.a)!, b = sk.points.find((p) => p.id === l.b)!;
    const kind = Math.abs(a.y - b.y) < 1e-9 ? 'horizontal' : Math.abs(a.x - b.x) < 1e-9 ? 'vertical' : null;
    if (!kind) return sk;
    const c = addConstraint(sk, { kind, line });
    return solveSketch(c.sketch).redundant.includes(c.id) ? sk : c.sketch;
  };
  const closeShape = () => {
    if (!closing) return;
    if (commit(closing.lines.reduce(keepStraight, closing.sketch), 'Close the shape') && tool === 'line') endLine();
    // The button goes away; the keys stay with the drawing.
    svgRef.current?.focus({ preventScroll: true });
  };

  /** Read a typed length, mm; says what is wrong with it otherwise. */
  const readLength = (text: string, now: number): number | null => {
    const v = evaluateExpression(text, toShown(now, L.unit));
    const mm = v === null ? null : toStored(v, L.unit);
    if (mm !== null && mm >= 0.001 && mm <= MAX_MM) return mm;
    setMessage(mm === null ? 'Type a number, like 45.' : mm < 0.001 ? 'A size has to be more than 0.' : `A size can be at most ${L.len(MAX_MM)}.`);
    return null;
  };
  /** Put down the next corner of the line at the typed length, in the direction of the pointer. The length is kept. */
  const putCorner = (text: string, towards: [number, number] | null) => {
    const a = P.get(pending[pending.length - 1]!), d = a && towards ? Math.hypot(towards[0] - a.x, towards[1] - a.y) : 0;
    const mm = readLength(text, d);
    if (mm === null || !a) return;
    if (!towards || d < 1e-9) return setMessage('Move the pointer to where the line should go, then press Enter.');
    const end = pointAt(value, a.x + ((towards[0] - a.x) / d) * mm, a.y + ((towards[1] - a.y) / d) * mm, ON_POINT);
    const l = addEntity(end.sketch, { kind: 'line', a: a.id, b: end.id });
    const sized = addConstraint(keepStraight(l.sketch, l.id), { kind: 'distance', a: a.id, b: end.id, value: mm }).sketch;
    setDraft(null);
    const closes = end.id === pending[0];
    if (!commit(sized, 'Line', closes ? [] : [...pending, end.id])) return;
    say(`Line, ${L.len(mm)}.`);
    if (cross) setCross([a.x + ((towards[0] - a.x) / d) * mm, a.y + ((towards[1] - a.y) / d) * mm]);
    if (closes) endLine();
  };
  /** Choose one more thing, or let go of it. A rounding stands for its corner. */
  const addToChoice = (id: string) => {
    const it = cornerOfArc(value, id) ?? id, whole = selected.length > 1 && asOne === selected.join();
    const next = whole ? [it] : selected.includes(it) ? selected.filter((x) => x !== it) : [...selected, it];
    setAdding(false);
    setAsOne('');
    setSelected(next);
    const names = next.length > 1 ? offersFor(value, next).map((o) => RULE_NAMES[o.name]) : [];
    // Who asked for the other one with the + waits for something to come.
    setProblem(adding && next.length > 1 && !names.length ? { text: 'There is no rule to offer for these.', soft: true } : null);
    say(`${nameOf(it)} ${next.includes(it) ? 'is chosen too' : 'is let go of'}. ${next.length} chosen.${names.length ? ` Offered: ${names.join(', ')}. Tab goes there.` : ''}`);
  };
  /** Choose a line or circle to give it its size; its field has the focus. */
  const choose = (id: string) => {
    setTool('select');
    setSelected([id]);
    setDraft(null);
    setOver(null);
    setBending(false);
    focusSize.current = true;
    say(`${nameOf(id)} is chosen.`);
  };
  /** What a thing is called, with its size and its rules. */
  const nameOf = (id: string): string => {
    const i = items.find((k) => k.id === id), p = P.get(id), own = [...new Set(rules.filter((r) => r.of.includes(id)).map((r) => RULE_NAMES[r.name]))].join(', ');
    const c = p && cornerAt(s, id);
    return `${i ? `${i.name}, ${L.len(i.mm, 2)}` : p ? `${c ? 'Corner' : 'Point'} at ${placeText([p.x, p.y])}${c?.r ? `, ${L.len(c.r, 2)} round` : ''}` : 'This'}${own ? `, ${own}` : ''}`;
  };
  const placeText = (m: readonly [number, number]) => `${L.num(m[0])}, ${L.len(m[1])}`;
  const focusSize = useRef(false);
  // With the drawing itself, not after it: a step that was still waiting used this up on the line before, and what was typed next stood behind the old number.
  useLayoutEffect(() => {
    if (!focusSize.current) return;
    focusSize.current = false;
    sizeRef.current?.focus({ preventScroll: true });
    sizeRef.current?.select();
  });

  /** Pick the item under the pointer: a point first, then a line or curve. */
  const hitTest = (m: [number, number], r = reach()): string | null => {
    let best: string | null = null;
    let bd = r;
    for (const p of s.points) {
      if (hidden.has(p.id)) continue;
      const d = Math.hypot(p.x - m[0], p.y - m[1]);
      if (d <= bd) { bd = d; best = p.id; }
    }
    if (best) return best;
    bd = r;
    for (const e of s.entities) {
      const d = distanceToEntity(e, m, P);
      if (d <= bd) { bd = d; best = e.id; }
    }
    return best;
  };

  /**
   * The line or circle whose size a click opens. Also with a drawing tool, as long as nothing is begun:
   * a shape that starts on a line is rarely wanted. The middle of a curve can lie there, and a line can
   * start exactly in the middle of another, where the ring shows it.
   */
  const lineUnder = (raw: [number, number]): string | null => {
    if (pending.length || ['arc', 'pencil', 'trace'].includes(tool)) return null;
    const hit = hitTest(raw, tool === 'select' ? reach() : snapRadius()), e = s.entities.find((x) => x.id === hit);
    return e && (tool === 'select' || (!e.construction && !(tool === 'line' && guidesRef.current.point))) ? e.id : null;
  };

  const onClick = (e: React.MouseEvent) => {
    if (drag || dragRef.current) return;
    if (tool === 'ready') return pick('select');
    if (slid.current) {
      slid.current = false;
      return;
    }
    if (tool === 'pencil' || tool === 'trace') return;
    const raw = toMm(e);
    const m = snapped(e);
    if (tool === 'select') {
      // Pressed without pulling: the corner stays chosen.
      if (!onKnob.current) pickAt(raw, e.shiftKey || adding);
      return;
    }
    const line = !e.altKey && lineUnder(raw);
    if (line) return choose(line);
    drawAt(m, e.altKey);
  };
  /** With Change: choose what is at a place, or with `more` choose it too. */
  const pickAt = (raw: [number, number], more: boolean) => {
    const hit = hitTest(raw);
    if (!hit) {
      // A click beside the second thing does not lose the first.
      if (more && selected.length) return;
      const ids = shapeAt(shapes, raw) ?? [];
      say([...ids].length ? 'The whole shape is chosen.' : 'Nothing here.');
      return chooseShape(ids);
    }
    if (more) return addToChoice(hit);
    if (!P.has(hit)) return choose(hit);
    setSelected([hit]);
    say(`${nameOf(hit)} is chosen.`);
  };
  /** With a drawing tool: the next corner, middle or edge goes here. */
  const drawAt = (m: [number, number], free: boolean) => {
    if (tool === 'rect') {
      if (!pending.length) {
        // The first corner is only remembered; the rectangle is created on the second click.
        setPending([`${m[0]},${m[1]}`]);
        return say(`First corner at ${placeText(m)}.`);
      }
      const [x0, y0] = pending[0]!.split(',').map(Number) as [number, number];
      setPending([]);
      if (Math.abs(m[0] - x0) < 1e-9 || Math.abs(m[1] - y0) < 1e-9) return setMessage('A box needs a width and a height.');
      if (commit(addRectangle(value, Math.min(x0, m[0]), Math.min(y0, m[1]), Math.max(x0, m[0]), Math.max(y0, m[1])), 'Box')) say(`Box, ${L.num(Math.abs(m[0] - x0))} by ${L.len(Math.abs(m[1] - y0))}.`);
      return;
    }
    // Line, circle and arc tools work with real points.
    const r = pointAt(value, m[0], m[1], ON_POINT);
    let next = r.sketch;
    const id = r.id;
    if (tool === 'line') {
      const prev = pending[pending.length - 1];
      if (!prev) {
        change(next, [id]);
        return say(`Corner at ${placeText(m)}.`);
      }
      if (draft !== null) return putCorner(draft, m);
      if (prev === id) return;
      const l = addEntity(next, { kind: 'line', a: prev, b: id });
      next = keepStraight(l.sketch, l.id);
      // Clicking the first point closes the shape and ends the line.
      const closes = id === pending[0], from = P.get(prev);
      if (!commit(next, 'Line', closes ? [] : [...pending, id])) return;
      say(`Line to ${placeText(m)}${from ? `, ${L.len(Math.hypot(m[0] - from.x, m[1] - from.y))} long` : ''}.`);
      if (closes) endLine();
      return;
    }
    if (tool === 'circle') {
      if (!pending.length) {
        change(next, [id]);
        return say(`Middle at ${placeText(m)}.`);
      }
      const c = next.points.find((p) => p.id === pending[0])!;
      const rr = Math.hypot(m[0] - c.x, m[1] - c.y);
      if (rr < 1e-6) return setPending([]);
      // The click only sets the radius; it does not leave a point behind.
      if (!commit(addEntity(value, { kind: 'circle', c: c.id, r: rr }).sketch, 'Circle')) setPending([]);
      else say(`Circle, ${L.len(2 * rr)} across.`);
      return;
    }
    if (tool === 'arc') {
      if (pending.length < 2) {
        if (pending.includes(id)) return;
        change(next, [...pending, id]);
        return say(pending.length ? `It ends at ${placeText(m)}. Now its middle.` : `The curve starts at ${placeText(m)}.`);
      }
      // The third click is only how far it bends; it leaves no point behind.
      const l = addEntity(value, { kind: 'line', a: pending[0]!, b: pending[1]! }), bent = bendThrough(l.sketch, l.id, m, free ? 0 : 5 * pxMm());
      if (!bent || !commit(bent.sketch, 'Curve')) setPending([]);
      else say('The curve is drawn.');
    }
  };
  const drawRef = useRef(drawAt);
  drawRef.current = drawAt;

  // ---- fingers
  /** Where the finger was put down that may be a tap. */
  const tapAt = useRef<{ x: number; y: number } | null>(null);
  /** The fingers on the drawing, by pointer. */
  const fingers = useRef(new Map<number, { x: number; y: number }>()).current;
  /** Two fingers slide and zoom. It goes on until all are lifted, so the last one does not draw. */
  const pinch = useRef<{ far: number; mm: [number, number]; span: number } | null>(null);
  /** One finger draws: from where it was put down to where it is lifted. */
  const stroke = useRef<{ x: number; y: number; at: [number, number]; moved: boolean; began: boolean } | null>(null);
  const spread = () => { const [a, b] = [...fingers.values()]; return { far: Math.max(1, Math.hypot(a!.x - b!.x, a!.y - b!.y)), clientX: (a!.x + b!.x) / 2, clientY: (a!.y + b!.y) / 2 }; };
  /** A finger more or less; true when it is not for drawing. */
  const fingerDown = (e: React.PointerEvent): boolean => {
    if (e.pointerType !== 'touch') return false;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current || fingers.size > 2) return true;
    if (fingers.size < 2) return false;
    // What the first finger had begun is no part of the drawing.
    pressed.current = null;
    onPointerCancel();
    if (stroke.current?.began) setPending([]);
    stroke.current = null;
    setHover(null);
    svgRef.current!.setPointerCapture(e.pointerId);
    const { far, ...at } = spread();
    pinch.current = { far, mm: toMm(at), span: view.span };
    return true;
  };
  const fingerMove = (e: React.PointerEvent): boolean => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = pinch.current;
    if (!p) return false;
    if (fingers.size < 2) return true;
    const { far, clientX, clientY } = spread(), box = svgRef.current!.getBoundingClientRect();
    const span = Math.min(5000, Math.max(1, (p.span * p.far) / far)), k = 1 / Math.min(area.w / span, area.h / (span * 0.6));
    // The place between the fingers stays between them.
    setView({ span, cx: p.mm[0] - (clientX - box.left - box.width / 2) * k, cy: p.mm[1] + (clientY - box.top - box.height / 2) * k });
    return true;
  };
  const fingerUp = (e: React.PointerEvent): boolean => {
    fingers.delete(e.pointerId);
    if (!pinch.current) return false;
    if (!fingers.size) pinch.current = null;
    slid.current = true;
    return true;
  };

  // ---- keys
  const stepMm = snapEnabled ? snapMm : 1;
  const mouseAt = useRef({ x: 0, y: 0 });
  /** The cross is what the arrow keys move; with something chosen they move that. */
  const crossOn = !!cross && !(tool === 'select' && selected.length && !adding);
  /** Where the cross begins: at the corner before, at what is chosen, or in the middle of the picture. */
  const crossStart = (): [number, number] => {
    const last = P.get(pending[pending.length - 1] ?? ''), box = selected.length ? sketchExtent(s, new Set(selected)) : null, p = P.get(selected[selected.length - 1] ?? '');
    const corner = tool === 'rect' && pending.length ? (pending[0]!.split(',').map(Number) as [number, number]) : null;
    return corner ?? (last ? [last.x, last.y] : p ? [p.x, p.y] : box ? [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2] : gridPoint([view.cx, view.cy], stepMm));
  };
  /** Put the cross somewhere, on a point when one is there, and say what is under it. */
  const setCrossAt = (to: [number, number]) => {
    const { at, guides } = snapSketchPoint(seen, null, to, { kinds: snapKinds, gridMm: null, insetMm: 0, off: false, held: NOTHING_HELD, toleranceMm: Math.min(workspaceDefaults.guideSnapPx * pxMm(), 0.45 * stepMm) });
    guidesRef.current = guides;
    setGuides(guides);
    setCross(at);
    setHover(at);
    aim.current = at;
    const hit = hitTest(at, snapRadius()), line = hit && !P.has(hit) ? hit : null;
    setOver(tool === 'select' ? line : null);
    const w = area.w / 2 / stage.scale, h = area.h / 2 / stage.scale, by = (v: number, c: number, r: number) => (v < c - 0.9 * r ? v - c + 0.6 * r : v > c + 0.9 * r ? v - c - 0.6 * r : 0);
    const dx = by(at[0], view.cx, w), dy = by(at[1], view.cy, h);
    if (dx || dy) setView((v) => ({ ...v, cx: v.cx + dx, cy: v.cy + dy }));
    const from = tool === 'line' ? P.get(pending[pending.length - 1] ?? '') : null;
    say(`${placeText(at)}${from ? `, ${L.len(Math.hypot(at[0] - from.x, at[1] - from.y))} long` : ''}${hit ? `, on ${P.has(hit) ? 'a corner' : items.find((i) => i.id === hit)?.name ?? 'a line'}` : ''}.`);
  };
  /** Move what is chosen with the arrow keys. */
  const nudge = (dx: number, dy: number, goesOn: boolean) => {
    if (drag || preview.finishing) return;
    const ids = selected.filter((id) => value.entities.some((e) => e.id === id)), dots = selected.filter((id) => P.has(id));
    if (dots.length && ids.length) return setMessage('Choose only corners, or only lines, to move them together.');
    const p = P.get(dots[0] ?? '');
    const next = dots.length > 1 ? movePoints(value, dots, dx, dy) : p ? movePoint(value, p.id, p.x + dx, p.y + dy) : ids.length ? moveLines(value, new Set(ids), dx, dy, asOne === selected.join()) : null;
    if (!next || next.points.every((q, i) => Math.hypot(q.x - value.points[i]!.x, q.y - value.points[i]!.y) < 1e-9)) return setMessage('This is pinned, or tied to something that is. The rules are under More.');
    change(next, [], goesOn && nudged.current === selected.join());
    nudged.current = selected.join();
    keepInView(next);
    const box = sketchExtent(next, new Set(ids)), q = p && next.points.find((k) => k.id === p.id)!;
    say(`Moved to ${placeText(q ? [q.x, q.y] : box!.min)}.`);
  };
  /** What an arrow key moved last: held down, it is one step of undo. */
  const nudged = useRef('');
  /** The next line or corner after the chosen one, or for a drawing tool the next corner. */
  const goNext = (by: 1 | -1) => {
    const dots = value.points.filter((p) => !hidden.has(p.id)).map((p) => p.id);
    const all = tool === 'select' ? [...value.entities.filter((e) => !cornerOfArc(value, e.id)).map((e) => e.id), ...dots] : dots;
    if (!all.length) return say('Nothing is drawn yet.');
    const now = all.indexOf(tool === 'select' && !adding ? (selected[0] ?? '') : passed.current), id = all[now < 0 ? (by > 0 ? 0 : all.length - 1) : (now + by + all.length) % all.length]!;
    passed.current = id;
    const p = P.get(id);
    if (tool !== 'select' || adding) {
      const e = value.entities.find((k) => k.id === id), c = e?.kind === 'circle' ? P.get(e.c)! : null;
      return setCrossAt(p ? [p.x, p.y] : c ? [c.x, c.y + (e as { r: number }).r] : middleOf(value, id)!);
    }
    setAsOne('');
    if (!p) return choose(id);
    setSelected([id]);
    say(`${nameOf(id)} is chosen.`);
    toDrawing();
  };
  /** Where Next came to last, while the cross is moved. */
  const passed = useRef('');
  /** Enter on the drawing. */
  const putDown = (more: boolean) => {
    if (tool === 'select' && selected.length && !adding && !more) {
      sizeRef.current?.focus({ preventScroll: true });
      sizeRef.current?.select();
      return;
    }
    if (tool === 'ready' || tool === 'trace') return;
    if (tool === 'pencil') return setProblem({ text: 'The pencil draws with the mouse, a pen or a finger. With the keys, use Line or Curve.', soft: true });
    if (!cross) return setCrossAt(crossStart());
    if (tool === 'select') pickAt(cross, more || adding);
    else drawAt(cross, false);
  };
  /** Bend the chosen line by a number instead of pulling it. */
  const bendable = tool === 'select' && selected.length === 1 && s.entities.some((e) => e.id === selected[0] && e.kind !== 'circle') && !cornerOfArc(s, selected[0]!) ? selected[0]! : null;
  const startBend = () => {
    if (!bendable) return setMessage('Choose one line first. Then type how far it bends.');
    setDraft(null);
    setBending(true);
    focusSize.current = true;
  };
  const cannotBend = (id: string) => {
    const size = value.entities.find((x) => x.id === id)?.kind === 'arc' ? entitySize(value, id)! : null;
    if (!size?.typed) return setMessage('This line cannot bend: a size or a rule holds it. The rules are under More.');
    const typed = size.typed, text = L.len(size.mm, 2);
    setProblem({ text: `You typed ${text} for this curve, so it cannot bend.`, go: { label: `Let go of ${text}`, size: typed, run: () => { commit(letGo(value, typed), 'That size'); toDrawing(); } } });
  };
  const takeBend = (id: string, text: string) => {
    const v = text.trim() ? evaluateExpression(text) : 0;
    setDraft(null);
    if (v === null || Math.abs(toStored(v, L.unit)) > MAX_MM) return setMessage('Type a number, like 5.');
    const held = value.entities.find((x) => x.id === id)?.kind === 'arc' && entitySize(value, id)!.typed;
    const r = held ? null : bendBy(value, id, toStored(v, L.unit), outwards(value, id));
    if (!r) return cannotBend(id);
    setBending(false);
    if (r.lost.length) told.current = lostText(r.lost, id);
    if (commit(r.sketch, 'Bend')) say(v ? 'The line is bent.' : 'The line is straight.');
    else told.current = null;
  };
  /** Keys of the drawing, from the list of shortcuts. True when the key was one. */
  const act = (e: KeyLike & { repeat?: boolean; target: EventTarget | null }): boolean => {
    const key = resolveKey(keyOverrides(), e, ['sketch']), t = e.target instanceof Element ? e.target : null;
    if (!key) return false;
    const tools = TOOLS.find((k) => k.key === key.id), step = ARROWS[key.id];
    if (tools) {
      pick(tools.id, true);
      say(`${tools.label}. ${tools.id === 'select' ? '' : tools.hint}`);
    } else if (step) {
      // Not from other buttons: there the arrows have their own meaning.
      if (t !== svgRef.current && t !== sizeRef.current && !t?.matches('[data-testid^="sk-tool-"], [role="dialog"]')) return false;
      if (tool === 'ready' || tool === 'pencil') return false;
      const k = key.shift ? 10 * stepMm : stepMm;
      if (tool === 'trace') {
        if (trace) setTrace({ ...trace, x: trace.x + step[0] * k, y: trace.y + step[1] * k }, !!e.repeat);
        return true;
      }
      if (t !== sizeRef.current) toDrawing();
      if (tool === 'select' && selected.length && !adding) nudge(step[0] * k, step[1] * k, !!e.repeat);
      else {
        const from = cross ?? crossStart();
        setCrossAt([Number((from[0] + step[0] * k).toFixed(6)), Number((from[1] + step[1] * k).toFixed(6))]);
      }
    } else if (key.id === 'sketchPut') {
      if (t !== svgRef.current) return false;
      putDown(key.shift);
    } else if (key.id === 'sketchNext') goNext(key.shift ? -1 : 1);
    else if (key.id === 'sketchAdd') {
      if (!oneMore) return false;
      startAdding();
    } else if (key.id === 'sketchBend') startBend();
    else if (key.id === 'sketchFit') setView(fitView(value, trace));
    else return false;
    return true;
  };

  /** Where a point was pressed, until the pointer really moves: a click only chooses it. */
  const pressed = useRef<{ x: number; y: number } | null>(null);
  /** A line or shape that was pressed: it is dragged once the pointer really moves. */
  const grip = useRef<(() => void) | null>(null);
  /** The picture is being slid, with the space bar or another button than the left one; `slid`: the click that follows means nothing. */
  const slide = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const slid = useRef(false);
  const [space, setSpace] = useState(false);
  const spaceRef = useRef(false);
  const [sliding, setSliding] = useState(false);
  useEffect(() => {
    const hold = (on: boolean) => { spaceRef.current = on; setSpace(on); };
    const down = (e: KeyboardEvent) => {
      const t = e.target, svg = svgRef.current;
      if (e.key !== ' ' || e.ctrlKey || e.altKey || e.metaKey || !svg) return;
      // A button that has the focus keeps its key, and so does a field with something typed in it.
      if (t !== svg && t !== document.body && t !== svg.closest('[role="dialog"]') && !(t instanceof HTMLInputElement && t.dataset.testid === 'sk-size-field' && !ownUndo(t))) return;
      e.preventDefault();
      if (!e.repeat) hold(true);
    };
    const up = (e: KeyboardEvent) => { if (e.key === ' ') hold(false); };
    const off = () => hold(false);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', off);
    };
  }, []);
  /** The handles are taken from this far, px. */
  const HANDLE_PX = touch ? FINGER_PX : 9;
  const isAt = (at: readonly [number, number] | null | undefined, m: [number, number], px = HANDLE_PX) => !!at && Math.hypot(at[0] - m[0], at[1] - m[1]) <= px * pxMm();
  /** Pull a line in its middle to bend it; near the ends, and on a very short line, it is moved. */
  const bendUnder = (id: string, m: [number, number]) => {
    const e = s.entities.find((x) => x.id === id), mm = e && e.kind !== 'circle' && !cornerOfArc(s, id) ? Math.hypot(P.get(e.a)!.x - P.get(e.b)!.x, P.get(e.a)!.y - P.get(e.b)!.y) : 0;
    return mm > 0 && isAt(middleOf(s, id), m, Math.min(HANDLE_PX, mm / pxMm() / (touch ? 4 : 6)));
  };
  const startDrag = (e: React.PointerEvent, d: Drag, ids: string[]) => {
    const { pointerId } = e;
    grip.current = () => {
      svgRef.current!.setPointerCapture(pointerId);
      preview.begin(value);
      guidesRef.current = NO_GUIDES;
      setGuides(NO_GUIDES);
      setDrag(d);
      setSelected(ids);
      setDraft(null);
      setOver(null);
    };
    pressed.current = { x: e.clientX, y: e.clientY };
  };
  /** Bend the line under the pointer. A curve with a typed size keeps its bend. */
  const takeMiddle = (id: string, e: React.PointerEvent) => {
    const size = value.entities.find((x) => x.id === id)?.kind === 'arc' ? entitySize(value, id)! : null;
    if (!size?.typed) return startDrag(e, { point: '', base: value, bend: id }, [id]);
    grip.current = () => {
      setSelected([id]);
      cannotBend(id);
    };
    pressed.current = { x: e.clientX, y: e.clientY };
  };
  /** Round a corner by pulling, from its handle or from the rounding itself. */
  const takeCorner = (c: NonNullable<ReturnType<typeof cornerAt>>, e: React.PointerEvent) => {
    const m = toMm(e);
    startDrag(e, { point: '', base: value, round: { ...c, from: (m[0] - c.at[0]) * c.inward[0] + (m[1] - c.at[1]) * c.inward[1] } }, [c.point]);
  };
  /** Take hold of a line (`whole` off) or of a shape; the point of it nearest to the pointer is the one that snaps. */
  const take = (ids: string[], whole: boolean, e: React.PointerEvent) => {
    const { pointerId } = e, m = toMm(e), mine = new Set(ids);
    grip.current = () => {
      const own = value.entities.filter((x) => mine.has(x.id)), held = whole ? pointsWith(value, mine) : new Set(own.flatMap((x) => (x.kind === 'circle' ? [x.c] : Object.values(sharpEnds(x, rounded)))));
      const p = value.points.filter((q) => held.has(q.id) && !hidden.has(q.id)).sort((a, b) => Math.hypot(a.x - m[0], a.y - m[1]) - Math.hypot(b.x - m[0], b.y - m[1]))[0]!;
      const rest = { points: seen.points.filter((q) => !held.has(q.id)), entities: value.entities.filter((x) => x.kind === 'line' && !held.has(x.a) && !held.has(x.b)), constraints: [] };
      svgRef.current!.setPointerCapture(pointerId);
      preview.begin(value);
      guidesRef.current = NO_GUIDES;
      setDrag({ point: p.id, base: value, move: { ids, whole, from: [p.x, p.y], off: [p.x - m[0], p.y - m[1]], rest } });
      if (whole) chooseShape(ids);
      else setSelected(ids);
      setDraft(null);
      setOver(null);
    };
    pressed.current = { x: e.clientX, y: e.clientY };
  };
  /** Where the drag is now. Bending and rounding keep to the grid only. */
  const dragTo = (d: Drag, e: React.PointerEvent): DragTarget => {
    const m = toMm(e), free = e.altKey || !snapEnabled;
    if (d.bend) {
      const [x, y] = free ? m : gridPoint(m, snapMm);
      return { bend: d.bend, x, y, flat: e.altKey ? 0 : 5 * pxMm() };
    }
    if (d.round) {
      const { point, r, from, inward, reach, most } = d.round, c = d.base.points.find((p) => p.id === point)!;
      const pulled = (m[0] - c.x) * inward[0] + (m[1] - c.y) * inward[1] - from, to = Math.max(0, r + pulled / Math.max(reach, 0.15));
      return { round: point, r: Math.min(most, free ? to : gridValue(to, Math.min(snapMm, 0.5))) };
    }
    return targetOf(d, snapped(e));
  };
  const targetOf = (d: Drag, at: [number, number]): DragTarget => (d.move ? { ids: d.move.ids, whole: d.move.whole, dx: at[0] - d.move.from[0], dy: at[1] - d.move.from[1] } : { point: d.point, x: at[0], y: at[1] });
  const onPointerDown = (e: React.PointerEvent) => {
    grip.current = null;
    slid.current = false;
    onKnob.current = false;
    setCross(null);
    nudged.current = '';
    if (fingerDown(e)) return;
    tapAt.current = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null;
    if ((e.button || spaceRef.current) && !dragRef.current) {
      svgRef.current!.setPointerCapture(e.pointerId);
      slide.current = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy };
      slid.current = e.button === 0;
      setSliding(true);
      return;
    }
    setMessage(null);
    if (tool === 'select' && typing.current) {
      // The number is taken over first; a drag begun now would bring the old drawing back.
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    if (tool === 'trace') return traceDown(e);
    if (tool === 'pencil') {
      svgRef.current!.setPointerCapture(e.pointerId);
      setHover(null);
      return setPen([toMm(e)]);
    }
    if (e.pointerType === 'touch' && tool !== 'select' && tool !== 'ready') {
      svgRef.current!.setPointerCapture(e.pointerId);
      const at = snapped(e);
      stroke.current = { x: e.clientX, y: e.clientY, at, moved: false, began: false };
      setHover(at);
      return;
    }
    if (tool !== 'select' || e.button !== 0 || dragRef.current || preview.finishing) return;
    // The field with the size can lie in the way of the pull.
    svgRef.current!.setPointerCapture(e.pointerId);
    const m = toMm(e), more = e.shiftKey || adding, off = (p: readonly [number, number]) => Math.hypot(p[0] - m[0], p[1] - m[1]);
    // The handle and its corner lie close to each other: the nearer one is meant.
    const round = !more && corner && isAt(knob, m) && (!touch || off(knob!) <= off(corner.at));
    if (round) {
      onKnob.current = true;
      return takeCorner(corner, e);
    }
    const hit = hitTest(m);
    if (more) return;
    if (hit && P.has(hit)) {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      preview.begin(value);
      guidesRef.current = NO_GUIDES;
      const p = P.get(hit)!;
      setDrag({ point: hit, base: value, ...(touch ? { off: [p.x - m[0], p.y - m[1]] as [number, number] } : {}) });
      setSelected([hit]);
      pressed.current = { x: e.clientX, y: e.clientY };
    } else {
      const rounding = hit && cornerOfArc(value, hit), at = rounding && cornerAt(value, rounding);
      if (at) return takeCorner(at, e);
      if (hit && bendUnder(hit, m)) return takeMiddle(hit, e);
      const ids = hit ? [hit] : [...(shapeAt(shapes, toMm(e)) ?? [])];
      if (ids.length) take(ids, !hit, e);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (fingerMove(e)) return;
    // A key that scrolls the picture under the mouse does not move the mouse.
    const still = mouseAt.current.x === e.clientX && mouseAt.current.y === e.clientY;
    mouseAt.current = { x: e.clientX, y: e.clientY };
    if (cross && still) return;
    if (cross) setCross(null);
    const line = stroke.current;
    if (line && !line.moved && Math.hypot(e.clientX - line.x, e.clientY - line.y) >= FINGER_MOVES) {
      line.moved = true;
      if (!pending.length) {
        line.began = true;
        flushSync(() => drawAt(line.at, false));
      }
    }
    const from = slide.current;
    if (from) {
      const k = pxMm();
      return setView((v) => ({ ...v, cx: from.cx - (e.clientX - from.x) * k, cy: from.cy + (e.clientY - from.y) * k }));
    }
    if (penRef.current) return penMove(e);
    if (tool === 'trace') {
      const t = tracing.current, m = toMm(e);
      if (t) setTraceLive(pulledTrace(t.base, t.grip, m[0] - t.from[0], m[1] - t.from[1]));
      setPull(!!t || (!!trace && !!gripOf(trace, m, (touch ? FINGER_PX : 12) * pxMm())));
      return;
    }
    if (grip.current && pressed.current && Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) >= (touch ? FINGER_MOVES : 3)) {
      grip.current();
      grip.current = null;
    }
    const own = dragRef.current?.bend || dragRef.current?.round;
    if (!own) {
      const g = snapped(e);
      setHover(g);
      aim.current = g;
    }
    if (!dragRef.current) {
      const line = e.altKey ? null : lineUnder(toMm(e)), box = svgRef.current!.getBoundingClientRect();
      // On the way from a line to its signs they stay.
      const bySign = !line && over && signs.some((g) => { const c = signAt(g); return Math.abs(e.clientX - box.left - c.left) < g.rules.length * 12 + 10 && Math.abs(e.clientY - box.top - c.top) < 22; });
      if (!bySign) setOver(line);
      setPull(tool === 'select' && (isAt(knob, toMm(e)) || (!!line && bendUnder(line, toMm(e)))));
      setInside(tool === 'select' && !line && !!shapeAt(shapes, toMm(e)));
    }
    const d = dragRef.current;
    if (!d) return;
    if (pressed.current && Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) < (touch ? FINGER_MOVES : 3)) return;
    pressed.current = null;
    preview.move(dragTo(d, e));
  };
  const clickRef = useRef(onClick);
  clickRef.current = onClick;
  const onPointerUp = (e: React.PointerEvent) => {
    if (fingerUp(e)) return;
    const at = tapAt.current;
    tapAt.current = null;
    const tap = e.pointerType === 'touch' && at && !stroke.current?.moved && (pressed.current || !dragRef.current) && Math.hypot(e.clientX - at.x, e.clientY - at.y) < FINGER_MOVES;
    if (!tap) return release(e);
    // A tap counts when the finger is lifted: the browser sends no click for one soon after another touch.
    flushSync(() => release(e));
    svgRef.current!.focus({ preventScroll: true });
    clickRef.current(e);
  };
  const release = (e: React.PointerEvent) => {
    if (penRef.current) {
      penMove(e);
      return penUp();
    }
    const held = tracing.current;
    if (held) {
      // From the event, not from the last picture on the screen: letting go can come before it is drawn.
      tracing.current = null;
      const m = toMm(e), dx = m[0] - held.from[0], dy = m[1] - held.from[1];
      return Math.hypot(dx, dy) > pxMm() ? setTrace(pulledTrace(held.base, held.grip, dx, dy)) : setTraceLive(null);
    }
    const line = stroke.current;
    stroke.current = null;
    if (line?.moved) {
      // The browser may still call it a click.
      slid.current = true;
      setHover(null);
      return drawRef.current(snapped(e), false);
    }
    grip.current = null;
    if (slide.current) {
      slide.current = null;
      setSliding(false);
      return;
    }
    const d = dragRef.current;
    if (!d || preview.finishing) return;
    if (pressed.current) return onPointerCancel();
    // The release position is solved in full in the worker and committed when it answers.
    preview.end(dragTo(d, e));
  };
  const onPointerCancel = () => {
    setPen(null);
    tracing.current = null;
    setTraceLive(null);
    grip.current = null;
    slide.current = null;
    setSliding(false);
    if (!dragRef.current) return;
    preview.cancel();
    setLive(null);
    setDrag(null);
  };
  /** Zoom out by `f`; the place `m` stays where it is on the screen. */
  const zoom = (f: number, m?: [number, number]) => setView((v) => {
    const span = Math.min(5000, Math.max(1, v.span * f)), k = span / v.span;
    return m ? { span, cx: m[0] + (v.cx - m[0]) * k, cy: m[1] + (v.cy - m[1]) * k } : { ...v, span };
  });
  const onWheel = (e: React.WheelEvent) => {
    const m = toMm(e);
    const f = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    zoom(f, m);
  };
  const items = useMemo(() => sizeItems(s), [s]);
  /** The corner that is chosen, by its point or by its rounding. */
  const corner = useMemo(() => (tool === 'select' && selected.length === 1 ? cornerAt(s, cornerOfArc(s, selected[0]!) ?? (s.points.some((p) => p.id === selected[0]) ? selected[0]! : '')) : null), [s, tool, selected]);
  /** Where its handle is: in the middle of the rounding, or a little inside a sharp corner. */
  const knob = ((): readonly [number, number] | null => {
    if (!corner || corner.most < 0.1) return null;
    const arc = rounded.find((c) => c.point === corner.point)?.arc, mm = (touch ? 40 : 22) * pxMm();
    return arc ? middleOf(s, arc) : [corner.at[0] + corner.inward[0] * mm, corner.at[1] + corner.inward[1] * mm];
  })();
  const bend = bending && bendable ? bendOf(s, bendable, outwards(s, bendable)) : null;
  const chosen = bend !== null ? { ...items.find((i) => i.id === bendable)!, mm: Math.abs(bend) < 1e-9 ? 0 : bend, typed: null } : corner ? { id: corner.point, mm: corner.r, typed: null, at: { x: corner.at[0], y: corner.at[1], nx: -corner.inward[0], ny: -corner.inward[1] } }
    : tool === 'select' && selected.length === 1 ? (items.find((i) => i.id === selected[0]) ?? null) : null;
  /** The line that shows the handle to bend it. */
  const bends = tool === 'select' && !drag?.move && !drag?.round ? (drag?.bend ?? (selected.length === 1 && s.entities.some((e) => e.id === selected[0]) ? selected[0]! : over)) : null;
  const bow = bends && !cornerOfArc(s, bends) ? middleOf(s, bends) : null;
  const from = tool === 'line' && pending.length ? P.get(pending[pending.length - 1]!) : undefined;
  const towards = from ? (hover ?? (draft !== null ? aim.current : null)) : null;
  /** The end of the line being drawn: at the pointer, or at the typed length towards it. */
  const tip = ((): [number, number] | null => {
    if (!from || !towards) return null;
    const d = Math.hypot(towards[0] - from.x, towards[1] - from.y);
    const v = draft === null ? null : evaluateExpression(draft, toShown(d, L.unit));
    const k = v === null || !(v > 0) || d < 1e-9 ? 1 : Math.min(MAX_MM, toStored(v, L.unit)) / d;
    return [from.x + (towards[0] - from.x) * k, from.y + (towards[1] - from.y) * k];
  })();
  const drawn = from && tip ? { at: besideLine([from.x, from.y], tip), mm: Math.hypot(tip[0] - from.x, tip[1] - from.y) } : null;
  /** The size that can be typed now. */
  const target = drawn ? { ...drawn, typed: null, id: null } : chosen;
  const toDrawing = () => svgRef.current?.focus({ preventScroll: true });
  /** Take over what was typed in the size on the drawing. */
  const takeDraft = () => {
    if (draft === null || !target) return;
    if (target.id === null) return putCorner(draft, towards);
    const { id, typed } = target;
    if (bend !== null) return takeBend(id, draft);
    if (corner && (!draft.trim() || evaluateExpression(draft, toShown(target.mm, L.unit)) === 0)) return give((sk) => setCorner(sk, id, 0), L.len(0));
    if (!draft.trim() && typed) return void commit(letGo(value, typed), 'That size');
    const mm = readLength(draft, target.mm);
    if (mm === null) setDraft(null);
    else give((sk) => (corner ? setCorner(sk, id, mm) : setEntitySize(sk, id, mm)), L.len(mm));
  };
  const onSizeKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') return;
    e.stopPropagation();
    // As long as nothing is typed, the keys are those of the drawing.
    if (draft === null && !drawn && e.key !== 'Enter' && act(e)) return e.preventDefault();
    if (e.key === 'Enter') {
      takeDraft();
      typing.current = false;
      toDrawing();
    } else if (e.key === 'Escape') {
      typing.current = false;
      if (draft === null && !drawn && !bending) setSelected([]);
      setDraft(null);
      setBending(false);
      toDrawing();
    } else if (e.key === 'Delete' && draft === null && !drawn) {
      e.preventDefault();
      deleteSelected();
      toDrawing();
    }
  };
  // Leaving the field takes the number over, but a line being drawn waits for its corner. `typing` is
  // off when Enter or Escape already dealt with it.
  const onSizeBlur = () => { if (typing.current && !drawn) takeDraft(); };
  const shape = useMemo(() => {
    const ids = wholeShape(value, selected, shapes);
    return ids.size ? ids : undefined;
  }, [value, selected, shapes]);
  // ---- rules offered, and the signs of those that hold
  /** Lines and points that were chosen one by one: a shape chosen as one thing gets no offers. */
  const several = tool === 'select' && !drag && selected.length > 1 && asOne !== selected.join();
  const offers = useMemo(() => (several ? offersFor(value, selected) : []), [several, value, selected]);
  const rules = useMemo(() => drawnRules(value), [value]);
  const [marked, setMarked] = useState<DrawnRule | null>(null);
  /** Beside a line, circle or point, where its size stands. */
  const spotOf = (id: string): Spot | null => {
    const i = items.find((k) => k.id === id), p = P.get(id);
    return i ? i.at : p ? { x: p.x, y: p.y, nx: 0, ny: 1 } : null;
  };
  const signs = useMemo<SignPlace[]>(() => {
    if (tool !== 'select' || drag) return [];
    const clash = rules.find((r) => message?.go && r.ids.includes(message.go.size)), one = asOne === selected.join() && selected.length > 1;
    return [...new Set([...(one ? [] : selected), ...(over ? [over] : []), ...(clash ? clash.of.slice(0, 1) : [])])].flatMap((id): SignPlace[] => {
      const own = rules.filter((r) => r.of.includes(id)), item = items.find((k) => k.id === id), p = value.points.find((k) => k.id === id);
      // On the inner side of a line; under a circle, which can be small.
      const round = value.entities.find((k) => k.id === id && k.kind === 'circle');
      const at = item ? { ...item.at, y: item.at.y - (round ? item.mm : 0), nx: -item.at.nx, ny: -item.at.ny } : p ? { x: p.x, y: p.y, nx: 0, ny: -1 } : null;
      return own.length && at ? [{ id, at, of: item?.name ?? 'this point', rules: own }] : [];
    });
  }, [tool, drag, rules, message, selected, asOne, over, items, value]);
  // Nothing lies over the line, corner or dot that a finger wants to take.
  const beside = touch ? { ...stage, gap: FINGER_PX + 4 } : stage;
  const cell = signSize(touch);
  const signAt = (g: SignPlace) => place(g.at, g.rules.length * cell, cell, beside);
  /** Under what is chosen, or above it when there is no room, so the bar does not lie over it. */
  const barAt = ((): Spot | null => {
    if (!several || !offers.length) return null;
    const own = new Set(selected), box = sketchExtent(s, own), at = selected.flatMap((id) => P.get(id) ?? []);
    const xs = [...(box ? [box.min[0], box.max[0]] : []), ...at.map((p) => p.x)], ys = [...(box ? [box.min[1], box.max[1]] : []), ...at.map((p) => p.y)];
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, low = Math.min(...ys), high = Math.max(...ys), signs = touch ? 60 : 34;
    const below = (view.cy - low) * stage.scale + area.h / 2 + signs + 56 < area.h, above = (view.cy - high) * stage.scale + area.h / 2 > 56;
    return below || !above ? { x, y: low - signs / stage.scale, nx: 0, ny: -1 } : { x, y: high, nx: 0, ny: 1 };
  })();
  const startAdding = () => {
    setAdding(!adding);
    setProblem(adding ? null : { text: 'Now choose the other one.', soft: true });
    passed.current = selected[0] ?? '';
    toDrawing();
  };
  /** One thing is chosen: the button that chooses one more. */
  const oneMore = tool === 'select' && selected.length === 1 && !drag && !value.constraints.some((c) => c.id === selected[0]) ? (
    <button type="button" className={`sk-add ${adding ? 'on' : ''}`} aria-pressed={adding} aria-label="Choose one more" title="Choose one more, to give both a rule like Same length" data-testid="sk-add"
      onClick={startAdding}><Plus size={16} aria-hidden /></button>
  ) : null;
  const bare = oneMore && !target ? spotOf(selected[0]!) : null;
  const ofHole = !!shape && shapes.every((d) => !d.outline.some((id) => shape.has(id))) && shapes.some((d) => d.holes.some((q) => [...q.ids].some((id) => shape.has(id))));
  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  const [onChoose] = useState(() => (id: string) => chooseRef.current(id));

  const onKey = (e: React.KeyboardEvent) => {
    if (!isField(e.target) && act(e)) {
      e.preventDefault();
      e.stopPropagation();
    } else if (e.key === 'Escape' && penRef.current) {
      e.stopPropagation();
      setPen(null);
    } else if (e.key === 'Escape' && (tool === 'ready' || tool === 'trace')) {
      e.stopPropagation();
      pick('select', true);
    } else if (e.key === 'Escape' && pending.length) {
      e.stopPropagation();
      setPending([]);
    } else if (e.key === 'Escape' && adding) {
      e.stopPropagation();
      setAdding(false);
      setProblem(null);
    } else if (e.key === 'Escape' && cross && !selected.length) {
      e.stopPropagation();
      setCross(null);
      setHover(null);
      setOver(null);
    } else if (e.key === 'Escape' && selected.length && !(e.target instanceof HTMLInputElement)) {
      e.stopPropagation();
      setSelected([]);
      // The button that had the focus goes with what was chosen.
      if (svgRef.current!.parentElement!.contains(e.target as Node)) toDrawing();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.length && !(e.target instanceof HTMLInputElement)) {
      e.stopPropagation();
      deleteSelected();
      if (svgRef.current!.parentElement!.contains(e.target as Node)) toDrawing();
    } else if (target && (/^[0-9.,]$/.test(e.key) || (bending && e.key === '-')) && !e.ctrlKey && !e.metaKey && !e.altKey && e.target === svgRef.current) {
      // The key itself lands in the field, in place of what it shows.
      sizeRef.current?.focus({ preventScroll: true });
      sizeRef.current?.select();
    }
  };
  const keyRef = useRef(act);
  keyRef.current = act;
  // The page opens with the focus on the window itself, and there the keys of the drawing work too.
  useEffect(() => {
    const dialog = svgRef.current!.closest('[role="dialog"]');
    const on = (e: Event) => { if (e.target === dialog && keyRef.current(e as KeyboardEvent)) e.preventDefault(); };
    dialog?.addEventListener('keydown', on);
    return () => dialog?.removeEventListener('keydown', on);
  }, []);
  const deleteSelected = () => {
    // The rounding of a corner goes, not the lines beside it.
    if (corner?.r) return give((sk) => setCorner(sk, corner.point, 0), L.len(0));
    const cons = selected.filter((id) => value.constraints.some((c) => c.id === id));
    const items = selected.filter((id) => !cons.includes(id));
    let base: SketchData = { ...value, constraints: value.constraints.filter((c) => !cons.includes(c.id)) };
    // Without one of its lines there is no corner to round.
    for (const c of roundedCorners(value)) {
      const sharp = c.on.some((q) => items.includes(q)) && !c.on.every((q) => items.includes(q)) && roundCorner(base, c.point, 0);
      if (sharp && sharp.ok) base = sharp.sketch;
    }
    const all = new Set(items);
    const next = removeItems(base, [...items, ...roundedCorners(base).filter((c) => c.on.every((q) => all.has(q))).map((c) => c.arc)]);
    if (commit(next, 'Delete')) say('Deleted. Undo brings it back.');
    setSelected([]);
  };

  // ---- constraint availability from the selection
  const selPoints = selected.filter((id) => P.has(id));
  const selEnts = selected.map((id) => s.entities.find((e) => e.id === id)).filter((e): e is SketchEntity => !!e);
  const lines = selEnts.filter((e) => e.kind === 'line');
  const rounds = selEnts.filter((e) => e.kind !== 'line');
  const onlyPoints = selEnts.length === 0;
  const pts2 = onlyPoints && selPoints.length === 2 ? ([selPoints[0]!, selPoints[1]!] as const) : lines.length === 1 && selPoints.length === 0 && rounds.length === 0 ? ([(lines[0] as { a: string }).a, (lines[0] as { b: string }).b] as const) : null;
  const dim = (c: NewConstraint) => {
    const v = measure(value, { ...c, value: 0 } as never);
    if (v === null) return;
    const val = c.kind === 'distance' ? Math.max(v, 1e-3) : v;
    addC({ ...c, value: Number(val.toFixed(6)) } as NewConstraint);
  };
  const actions: Array<{ kind: ConstraintKind; enabled: boolean; run: () => void }> = [
    { kind: 'coincident', enabled: onlyPoints && selPoints.length === 2, run: () => addC({ kind: 'coincident', a: selPoints[0]!, b: selPoints[1]! }) },
    { kind: 'horizontal', enabled: lines.length >= 1 && selPoints.length === 0 && rounds.length === 0, run: () => addC(...lines.map((l) => ({ kind: 'horizontal' as const, line: l.id }))) },
    { kind: 'vertical', enabled: lines.length >= 1 && selPoints.length === 0 && rounds.length === 0, run: () => addC(...lines.map((l) => ({ kind: 'vertical' as const, line: l.id }))) },
    { kind: 'fixed', enabled: onlyPoints && selPoints.length >= 1, run: () => addC(...selPoints.map((p) => ({ kind: 'fixed' as const, point: p, x: P.get(p)!.x, y: P.get(p)!.y }))) },
    { kind: 'distance', enabled: !!pts2, run: () => pts2 && dim({ kind: 'distance', a: pts2[0], b: pts2[1] } as NewConstraint) },
    { kind: 'distanceX', enabled: !!pts2, run: () => pts2 && dim({ kind: 'distanceX', a: pts2[0], b: pts2[1] } as NewConstraint) },
    { kind: 'distanceY', enabled: !!pts2, run: () => pts2 && dim({ kind: 'distanceY', a: pts2[0], b: pts2[1] } as NewConstraint) },
    { kind: 'radius', enabled: rounds.length === 1 && lines.length === 0 && selPoints.length === 0, run: () => dim({ kind: 'radius', entity: rounds[0]!.id } as NewConstraint) },
    { kind: 'equal', enabled: selPoints.length === 0 && ((lines.length === 2 && rounds.length === 0) || (rounds.length === 2 && lines.length === 0)), run: () => addC({ kind: 'equal', e1: selEnts[0]!.id, e2: selEnts[1]!.id }) },
    { kind: 'parallel', enabled: lines.length === 2 && selEnts.length === 2 && selPoints.length === 0, run: () => addC({ kind: 'parallel', l1: lines[0]!.id, l2: lines[1]!.id }) },
    { kind: 'perpendicular', enabled: lines.length === 2 && selEnts.length === 2 && selPoints.length === 0, run: () => addC({ kind: 'perpendicular', l1: lines[0]!.id, l2: lines[1]!.id }) },
    { kind: 'angle', enabled: lines.length === 2 && selEnts.length === 2 && selPoints.length === 0, run: () => dim({ kind: 'angle', l1: lines[0]!.id, l2: lines[1]!.id } as NewConstraint) },
    { kind: 'pointOnLine', enabled: selPoints.length === 1 && lines.length === 1 && rounds.length === 0, run: () => addC({ kind: 'pointOnLine', point: selPoints[0]!, line: lines[0]!.id }) },
    { kind: 'pointOnCircle', enabled: selPoints.length === 1 && rounds.length === 1 && lines.length === 0, run: () => addC({ kind: 'pointOnCircle', point: selPoints[0]!, entity: rounds[0]!.id }) },
    { kind: 'tangent', enabled: lines.length === 1 && rounds.length === 1 && selPoints.length === 0, run: () => addC({ kind: 'tangent', line: lines[0]!.id, entity: rounds[0]!.id }) },
  ];
  const toggleConstruction = () => {
    const ids = new Set(selEnts.map((e) => e.id));
    commit({ ...value, entities: value.entities.map((e) => (ids.has(e.id) ? { ...e, construction: !e.construction } : e)) }, 'Helper line');
  };

  // ---- drawing
  const unit = pxMm();
  const h = view.span * 0.6;
  const vb = `${view.cx - view.span / 2} ${-view.cy - h / 2} ${view.span} ${h}`;
  const grid = gridStep(view.span);
  // The picture is as wide or as high as its place, so the squares fill all of it.
  const gw = Math.max(view.span, area.w * unit) / 2, gh = Math.max(h, area.h * unit) / 2;
  const gx0 = Math.floor((view.cx - gw) / grid) * grid;
  const gy0 = Math.floor((view.cy - gh) / grid) * grid;
  const gridLines: React.ReactNode[] = [];
  for (let x = gx0; x <= view.cx + gw; x += grid) gridLines.push(<line key={`gx${x}`} x1={x} x2={x} y1={-(view.cy + gh)} y2={-(view.cy - gh)} className={Math.abs(x) < grid / 2 ? 'sk-axis' : 'sk-grid'} />);
  for (let y = gy0; y <= view.cy + gh; y += grid) gridLines.push(<line key={`gy${y}`} y1={-y} y2={-y} x1={view.cx - gw} x2={view.cx + gw} className={Math.abs(y) < grid / 2 ? 'sk-axis' : 'sk-grid'} />);
  const failing = new Set(solved.failing);
  // A dragged point that its constraints keep elsewhere does not line up, whatever the pointer does.
  const held = drag ? P.get(drag.point) : null;
  const linesUp = (axis: 'x' | 'y', at: number | null | undefined) => at !== null && at !== undefined && (!drag || (!!held && Math.abs(held[axis] - at) < 1e-3));
  const show = hover && !over && (drag || tool !== 'select') ? guides : NO_GUIDES;
  const pendingPreview = (() => {
    if (from && tip) return <line x1={from.x} y1={-from.y} x2={tip[0]} y2={-tip[1]} className="sk-preview" />;
    if (!hover) return null;
    if (tool === 'rect' && pending.length) {
      const [x0, y0] = pending[0]!.split(',').map(Number) as [number, number];
      return <rect x={Math.min(x0, hover[0])} y={-Math.max(y0, hover[1])} width={Math.abs(hover[0] - x0)} height={Math.abs(hover[1] - y0)} className="sk-preview" />;
    }
    const a = P.get(pending[0] ?? ''), b = P.get(pending[1] ?? '');
    if (tool === 'arc' && a) return <polyline points={(b ? curveThrough([a.x, a.y], [b.x, b.y], hover, 5 * unit) : [[a.x, a.y], hover]).map(([x, y]) => `${x},${-y!}`).join(' ')} className="sk-preview" />;
    if (tool === 'circle' && a) return <circle cx={a.x} cy={-a.y} r={Math.hypot(hover[0] - a.x, hover[1] - a.y)} className="sk-preview" />;
    return null;
  })();
  // ---- what the next click, or letting go, will do: said beside the pointer before it happens
  const penLast = pen?.at(-1) ?? null, penJoin = penLast && pen!.length > 2 ? (penEnd(penLast) ?? (!penEnd(pen![0]!) && closesItself(pen!, penSizes()) ? pen![0]! : null)) : null;
  /** A line that can be closed: its first corner stands out, and grows when the pointer is on it. */
  const firstCorner = tool === 'line' && pending.length > 2 ? P.get(pending[0]!) : undefined;
  const onRing = show.point && linesUp('x', show.point[0]) && linesUp('y', show.point[1]) ? show.point : null;
  const closesNow = !!firstCorner && !!onRing && firstCorner.x === onRing[0] && firstCorner.y === onRing[1];
  const word = pen
    ? (penJoin && { at: penLast!, text: penEnd(penLast!) ? 'Joins this line' : 'Closes the shape' })
    : hover && !over && (drag ? !drag.bend && !drag.round : tool !== 'select' && tool !== 'ready' && tool !== 'trace')
      ? { at: tip ?? hover, text: snapWords({ sketch: seen, tool, ring: onRing, closes: closesNow, loose: !!onRing && looseEnd(value, onRing, ON_POINT) !== null, linesUp: linesUp('x', show.guideX) || linesUp('y', show.guideY),
        from: tool === 'rect' && pending.length ? (pending[0]!.split(',').map(Number) as [number, number]) : ((p) => (p ? [p.x, p.y] : null))(from ?? (pending.length === 1 ? P.get(pending[0]!) : undefined)), to: tip ?? hover, L }) }
      : null;

  const pick = (id: Tool, byMouse = false) => {
    ended.current = false;
    if (id !== tool) setPending([]);
    setTool(id);
    setAdding(false);
    setBending(false);
    setDraft(null);
    setInside(false);
    if (id !== 'select') setSelected([]);
    // After a click the space bar slides the picture; with the keyboard the focus stays on the button.
    if (byMouse) toDrawing();
  };
  /** Put down a ready-made shape, chosen, so it can be dragged to its place. */
  const putReady = (id: string) => {
    const { x, y, size } = roomFor(value, shapes, { x: view.cx, y: view.cy }, studioDefaults.stampFootprintMm, snapEnabled ? snapMm : 0.5);
    const r = addReadyShape(value, id, x, y, size);
    pick('select', true);
    if (!r) return setMessage('This drawing is full. Delete something first.');
    if (!commit(r.sketch, 'Ready-made shape')) return;
    chooseShape(r.ids);
    say('The shape is put down and chosen. The arrow keys move it.');
    if (value.entities.length) keepInView(r.sketch);
    else setView(fitView(r.sketch));
  };
  const tools = TOOLS.map((t) => (
    <button key={t.id} type="button" className={`btn ${tool === t.id ? 'on' : ''}`} aria-pressed={tool === t.id} title={`${withKey(t.label, t.key)}. ${t.hint}`} data-testid={`sk-tool-${t.id}`} onClick={(e) => pick(t.id, e.detail > 0)}>
      {page && <t.icon size={18} aria-hidden />}{t.label}
    </button>
  ));
  const remove = <button type="button" className="btn" disabled={!selected.length} onClick={deleteSelected} data-testid="sk-delete">{page && <Trash2 size={18} aria-hidden />}Delete</button>;
  /** Take hold of the picture; a hidden one is shown first. */
  const moveTrace = (byMouse: boolean) => {
    if (trace?.hidden) setTrace({ ...trace, hidden: false });
    pick('trace', byMouse);
  };
  const tracePart = page && (
    <>
      <button type="button" className={`btn ${tool === 'trace' ? 'on' : ''}`} aria-pressed={tool === 'trace'} data-testid="sk-trace" title="Lay a picture under the drawing and draw over it. You can also drop one here, or paste it"
        onClick={(e) => (trace ? moveTrace(e.detail > 0) : pictureInput.current!.click())}><ImageIcon size={18} aria-hidden />Trace a picture</button>
      <input ref={pictureInput} type="file" hidden accept="image/*,.svg" data-testid="sk-trace-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void addPicture(f); }} />
    </>
  );
  const showAll = <button type="button" className="btn" onClick={() => setView(fitView(value, trace))} data-testid="sk-fit">Show all</button>;
  const hint = <p className="hint"><Tap>{crossOn ? `The arrow keys move the cross, with Shift in big steps. Enter ${tool === 'select' ? 'chooses what is under it' : 'puts down a corner'}. Escape stops.` : tool === 'trace' ? TRACE_HINT : TOOLS.find((t) => t.id === tool)!.hint}</Tap></p>;
  const pointer = <p className="hint" data-testid="sk-pointer">{hover ? `Pointer: ${L.num(hover[0])}, ${L.len(hover[1])}` : '\u00a0'}</p>;
  const sizes = (
    <ShapeSize key={refused} sketch={s} title={!shape ? 'The whole drawing' : ofHole ? 'The chosen hole' : 'The chosen shape'} ids={shape} round={isRound(value, shape)} even={even} onEven={setEven}
      onSize={(side, mm) => give((sk) => resizeShape(sk, side, mm, even, shape), L.len(mm), () => (!even && resizeShape(value, side, mm, true, shape).ok ? 'With Keep proportions on it does.' : null))} />
  );
  const state = (
    <>
      <p className={`sketch-status ${status.tone}`} role="status" data-testid="sk-status">{status.text}</p>
      {closing && <button type="button" className="btn" onClick={closeShape} data-testid="sk-close">Close the shape</button>}
    </>
  );
  const stagePart = (
    <div className="sketch-stage" onDragOver={page && ((e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); })}
      onDrop={page && ((e) => { const file = [...e.dataTransfer.files].find(isPicture); if (file) { e.preventDefault(); void addPicture(file); } })}>
    <svg
      ref={svgRef}
      className={`sketch-canvas tool-${tool} ${pull ? 'over-handle' : over ? 'over-size' : inside && tool === 'select' ? 'over-shape' : ''} ${sliding ? 'sliding' : space ? 'can-slide' : ''}`}
      viewBox={vb}
      preserveAspectRatio="xMidYMid meet"
      tabIndex={0}
      role="application"
      aria-label="Drawing. The arrow keys move the cross or what is chosen. Enter puts down a corner, or chooses what is under the cross."
      data-testid={testId}
      data-view={JSON.stringify(view)}
      onClick={onClick}
      onTouchEnd={(e) => { if (e.cancelable) e.preventDefault(); }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => { if (fingerUp(e)) return; if (stroke.current?.began) setPending([]); stroke.current = null; onPointerCancel(); }}
      onPointerLeave={(e) => { setHover(null); if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('.sk-signs'))) setOver(null); setInside(false); setPull(false); }}
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={() => setPending([])}
    >
      <g>
        {trace && !trace.hidden && <TraceImage trace={trace} />}
        {gridLines}
        {axis === 'revolve' && <line x1={0} x2={0} y1={-(view.cy + h)} y2={-(view.cy - h)} className="sk-revolve-axis" />}
        {cookie && !('problem' in cookie.o) ? (
          <>
            <path className="sk-fill" d={outlinePath(cookie.o.outline[0]!.outer)} />
            {cookie.o.inside.rings.length > 0 && <path className="sk-pressed" data-testid="sk-pressed" fillRule="evenodd" d={cookie.o.inside.rings.map(outlinePath).join('')} />}
            {cookie.o.inside.lines.map((l, i) => <polyline key={i} className="sk-pressed-line" data-testid="sk-pressed-line" points={l.map(([x, y]) => `${x},${-y}`).join(' ')} />)}
          </>
        ) : sketchProfile(live ?? (solved.status === 'ok' ? solved.sketch : s)).regions.map((r, i) => (
          <path key={i} className="sk-fill" fillRule="evenodd" d={[r.outer, ...r.holes].map((l) => outlinePath(l.polygon)).join('')} />
        ))}
        {lit?.state === 'closed' && !drag && <path className="sk-lit" data-testid="sk-lit" fillRule="evenodd" d={[lit.polygon, ...lit.holes.map((q) => q.polygon)].map(outlinePath).join('')} />}
        {s.entities.map((e) => {
          const cls = `sk-ent ${e.construction ? 'construction' : ''} ${selected.includes(e.id) ? 'sel' : over === e.id || lit?.ids.has(e.id) || marked?.of.includes(e.id) ? 'over' : ''}`;
          if (e.kind === 'line') {
            const a = P.get(e.a)!, b = P.get(e.b)!;
            return <line key={e.id} x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} className={cls} data-id={e.id} />;
          }
          if (e.kind === 'circle') {
            const c = P.get(e.c)!;
            return <circle key={e.id} cx={c.x} cy={-c.y} r={e.r} className={cls} data-id={e.id} />;
          }
          const c = P.get(e.c)!, a = P.get(e.a)!, b = P.get(e.b)!;
          const pts = [...sampleSegment({ kind: 'arc', centre: [c.x, c.y], from: [a.x, a.y], to: [b.x, b.y], ccw: true }), [b.x, b.y] as [number, number]];
          return <polyline key={e.id} points={pts.map(([x, y]) => `${x},${-y}`).join(' ')} className={cls} data-id={e.id} />;
        })}
        {linesUp('x', show.guideX) && <path className="art-guide" data-testid="sk-guide-x" d={`M${show.guideX} ${-view.cy - view.span}V${-view.cy + view.span}`} />}
        {linesUp('y', show.guideY) && <path className="art-guide" data-testid="sk-guide-y" d={`M${view.cx - view.span} ${-show.guideY!}H${view.cx + view.span}`} />}
        {pendingPreview}
        {s.points.filter((p) => !hidden.has(p.id)).map((p) => (
          <circle key={p.id} cx={p.x} cy={-p.y} r={unit * (p === firstCorner ? (closesNow ? 9 : 6) : selected.includes(p.id) ? 5 : 3.5)} className={`sk-pt ${selected.includes(p.id) ? 'sel' : ''} ${p === firstCorner ? `first ${closesNow ? 'closes' : ''}` : pending.includes(p.id) ? 'pending' : !pending.length && loose.has(p.id) ? 'loose' : rounded.some((c) => c.point === p.id) ? 'sharp' : ''}`} data-id={p.id} />
        ))}
        {pen && <polyline className="sk-pen" data-testid="sk-pen" points={pen.map(([x, y]) => `${x},${-y}`).join(' ')} />}
        {penJoin && <circle className="art-snap-point" data-testid="sk-pen-joins" cx={penJoin[0]} cy={-penJoin[1]} r={unit * 9} />}
        {bow && <circle className="sk-handle" data-testid="sk-bend" cx={bow[0]} cy={-bow[1]} r={unit * 5} />}
        {knob && !drag?.move && !(drag && !drag.round) && <circle className="sk-handle" data-testid="sk-round" cx={knob[0]} cy={-knob[1]} r={unit * 5} />}
        {show.point && linesUp('x', show.point[0]) && linesUp('y', show.point[1]) && <circle className="art-snap-point" data-testid="sk-snap-point" cx={show.point[0]} cy={-show.point[1]} r={unit * 7} />}
        {trace && tool === 'trace' && (
          <g data-testid="sk-trace-frame">
            <path className="sk-frame" d={outlinePath(cornersOfTrace(trace))} />
            {cornersOfTrace(trace).map(([x, y], i) => <circle key={i} className="sk-handle" cx={x} cy={-y} r={unit * 6} />)}
          </g>
        )}
        {crossOn && <path className="sk-cross" data-testid="sk-cross" d={`M${cross[0] - 14 * unit} ${-cross[1]}h${28 * unit}M${cross[0]} ${-cross[1] - 14 * unit}v${28 * unit}`} />}
        {hover && !over && tool !== 'select' && tool !== 'trace' && <circle cx={(tip ?? hover)[0]} cy={-(tip ?? hover)[1]} r={unit * 4} className="sk-cursor" />}
      </g>
    </svg>
    {area.w > 0 && barAt && <OfferBar offers={offers} at={barAt} stage={stage} onTake={takeOffer} />}
    {area.w > 0 && <RuleSigns places={signs} stage={beside} touch={touch} clash={message?.go?.size ?? null} onLight={setMarked} onDrop={takeAway} />}
    {area.w > 0 && <SizeLabels items={items} stage={stage} L={L} chosen={chosen?.id ?? null} over={over} clash={message?.go?.size ?? null} through={pending.length > 0 || !!drag} onChoose={onChoose} />}
    {area.w > 0 && target && !drag && <SizeField key={target.id ?? 'live'} ref={sizeRef} at={target.at} stage={beside} L={L} mm={target.mm} typed={!!target.typed} draft={draft} live={!!drawn} what={bend !== null ? 'Bend' : corner ? 'Round' : null} more={oneMore && <>{bendable && !bending && <button type="button" className="sk-bend-key" data-testid="sk-bend-type" onClick={startBend}>Bend it</button>}{oneMore}</>} onDraft={setDraft} onKeyDown={onSizeKey} onBlur={onSizeBlur} />}
    {area.w > 0 && bare && <span className="sk-size-field bare" style={place(bare, 30, 30, beside)}>{oneMore}</span>}
    {area.w > 0 && word?.text && <SnapWord at={word.at} text={word.text} stage={stage} touch={touch} />}
    {tool === 'ready' && <ReadyShapes onPick={putReady} />}
    <p className="sr-only" aria-live="polite" data-testid="sk-say">{said}</p>
    {page && tool === 'line' && !value.points.length && !cross && !trace && <p className="draw-start" data-testid="sk-start"><Tap>Click to put down corners.<br />Click the first one again to finish.</Tap></p>}
    {page && tool === 'pencil' && !value.points.length && !pen && !trace && <p className="draw-start" data-testid="sk-start">Hold and draw your shape.<br />End near the start to close it.</p>}
    {page?.error && !message && <div className="alert alert-error sk-message" role="alert" data-testid="sketch-error">{page.error}</div>}
    {message && (
      <div className={`alert ${message.soft ? 'alert-soft' : 'alert-error'} sk-message`} role={message.soft ? 'status' : 'alert'} data-testid="sk-message">
        <span>{message.text}</span>
        {message.go && <button type="button" className="btn" data-testid="sk-let-go" onClick={message.go.run}>{message.go.label}</button>}
      </div>
    )}
    </div>
  );
  /** The rules that make a rounding are not for taking away one by one. */
  const ofRounding = roundingRules(value);
  const ruleWord = (c: Constraint) => ruleName(value, c);
  const morePart = (
    <details className="disclosure" open={more} onToggle={(e) => { moreOpen = e.currentTarget.open; setMore(e.currentTarget.open); }}>
      <summary data-testid="sk-more">More: exact sizes and rules</summary>
      <p className="hint">With Change, choose a line, a point or a circle first. Then these work on it.</p>
      <div className="sketch-tools" role="toolbar" aria-label="Sizes and rules">
        {actions.map((a) => (
          <button key={a.kind} type="button" className="btn small" disabled={!a.enabled} onClick={a.run} data-testid={`sk-c-${a.kind}`}>
            {RULE_WORDS[a.kind]}
          </button>
        ))}
        <button type="button" className="btn small" disabled={!selEnts.length} onClick={toggleConstruction} title="A helper line is there to draw by. It does not become part of the shape" data-testid="sk-construction">Helper line</button>
      </div>
      <ul className="constraint-list" data-testid="sk-constraints">
        {value.constraints.filter((c) => !ofRounding.has(c.id)).map((c) => (
          <li key={c.id} className={`${failing.has(c.id) ? 'bad' : ''} ${solved.redundant.includes(c.id) ? 'redundant' : ''} ${selected.includes(c.id) ? 'sel' : ''}`} onClick={() => setSelected([c.id])}>
            <span>{ruleWord(c)}</span>
            {DIMENSION_KINDS.has(c.kind) && 'value' in c && !ofCurve(value, c) && !rules.some((r) => r.ids.includes(c.id)) && (
              <NumberField
                key={refused}
                label=""
                value={c.value}
                unit={c.kind === 'angle' ? 'deg' : 'mm'}
                min={c.kind === 'distance' || c.kind === 'radius' ? 0.001 : undefined}
                testId={`sk-dim-${c.id}`}
                onCommit={(v) => give((sk) => changeSize(sk, c.id, v), c.kind === 'angle' ? `${v}°` : L.len(v))}
              />
            )}
            {solved.redundant.includes(c.id) && <span className="tag" title="The other rules already make it so">not needed</span>}
            <button type="button" className="icon-btn tiny" aria-label={`Take away: ${ruleWord(c)}`} onClick={(e) => { e.stopPropagation(); commit({ ...value, constraints: value.constraints.filter((k) => k.id !== c.id) }, 'Remove'); }}>×</button>
          </li>
        ))}
      </ul>
      {solved.status === 'ok' && value.points.length > 0 && <p className="hint" data-testid="sk-freedom">{freedomWords(solved.dof)}</p>}
      {page && pointer}
    </details>
  );
  const root = {
    'data-touch': touch || undefined,
    onPointerDownCapture: (e: React.PointerEvent) => { if ((e.pointerType === 'touch') !== touch) flushSync(() => setTouch(e.pointerType === 'touch')); },
    onKeyDown: onKey, onInput: () => { typing.current = true; }, onBlur: () => { typing.current = false; },
    onKeyDownCapture: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && e.target !== sizeRef.current) typing.current = false; },
  };

  if (page) {
    return (
      <div className="sketch-editor draw-page" {...root}>
        <div className="modal-head">
          {page.head}
          <span className="draw-zoom">
            <button type="button" className="icon-btn" aria-label="Zoom out" title="Zoom out. The wheel does it too" data-testid="sk-zoom-out" onClick={() => zoom(1.25)}><Minus size={18} aria-hidden /></button>
            {showAll}
            <button type="button" className="icon-btn" aria-label="Zoom in" title="Zoom in. The wheel does it too" data-testid="sk-zoom-in" onClick={() => zoom(1 / 1.25)}><Plus size={18} aria-hidden /></button>
          </span>
        </div>
        <div className="draw-body">
          <div className="draw-tools" role="toolbar" aria-orientation="vertical" aria-label="Drawing tools">
            {tools}
            <span className="draw-line" />
            {tracePart}
            {remove}
            <SnapSettings where="sketch" />
          </div>
          <div className="draw-middle">
            {hint}
            {stagePart}
          </div>
          <div className={`draw-side ${sideOpen ? 'open' : ''}`} id="draw-side">
            <ShapeList shapes={shapes} cookie={cookie?.parts ?? null} chosen={selected} onLight={setLit} onChoose={(d) => { pick('select'); chooseShape(d.ids); }} />
            {trace && <TracePanel trace={trace} moving={tool === 'trace'} sizes={page.sizes} onLive={setTraceLive} onChange={setTrace} onMove={() => (tool === 'trace' ? pick('select', true) : moveTrace(true))} onOther={() => pictureInput.current!.click()} />}
            {page.sizes && sizes}
            {page.side}
            {morePart}
          </div>
        </div>
        <div className="modal-actions draw-foot">
          <div className="sketch-state">{state}</div>
          <button type="button" className="btn draw-more" aria-expanded={sideOpen} aria-controls="draw-side" data-testid="sk-side" onClick={() => setSideOpen(!sideOpen)}><PanelRight size={18} aria-hidden /> Shapes and sizes</button>
          {page.foot}
        </div>
      </div>
    );
  }
  return (
    <div className="sketch-editor" {...root}>
      <div className="sketch-tools" role="toolbar" aria-label="Sketch tools">
        {tools}
        <span className="sketch-sep" />
        {remove}
        {showAll}
        <SnapSettings where="sketch" />
      </div>
      {hint}
      {stagePart}
      {panel && createPortal(sizes, panel)}
      {/* As high with the button as without, so nothing moves. */}
      <div className="sketch-state">{state}</div>
      {/* Always present, so the canvas never moves under the pointer. */}
      {pointer}
      {morePart}
    </div>
  );
}

/** A size that nobody typed: how round a corner is, or that the ends of a bent line are level or upright. */
function ofCurve(s: SketchData, c: Constraint): boolean {
  if (c.kind === 'radius') return !!cornerOfArc(s, c.entity);
  return (c.kind === 'distanceX' || c.kind === 'distanceY') && c.value === 0 && s.entities.some((e) => e.kind === 'arc' && ((e.a === c.a && e.b === c.b) || (e.a === c.b && e.b === c.a)));
}

const outlinePath = (p: readonly (readonly [number, number])[]) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${-y}`).join('') + 'Z';

function gridStep(span: number): number {
  const target = span / 25;
  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500];
  return steps.find((s) => s >= target) ?? 1000;
}

export function fitView(s: SketchData, trace?: Trace | null): { cx: number; cy: number; span: number } {
  // The middle of a flat curve can lie far away from what is drawn.
  const middles = new Set(s.entities.flatMap((e) => (e.kind === 'arc' ? [e.c] : []))), all = sketchExtent(s);
  const pts = [...s.points.filter((p) => !middles.has(p.id)).map((p) => [p.x, p.y] as const), ...(all ? [all.min, all.max] : []), ...(trace && !trace.hidden ? cornersOfTrace(trace) : [])];
  if (!pts.length) return { cx: 20, cy: 10, span: 80 };
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, span: Math.max(20, (maxX - minX) * 1.4, ((maxY - minY) * 1.4) / 0.6) };
}

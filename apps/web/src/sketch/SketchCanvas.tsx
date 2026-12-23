/**
 * Sketch editor canvas (spec §4.3): draw lines, rectangles, circles and arcs on a millimetre
 * grid, add geometric constraints and dimensions, and drag points while the solver keeps every
 * constraint. Conflicting constraints are refused with a message instead of distorting the sketch.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Circle, Heart, Minus, MousePointer2, PanelRight, Plus, Slash, Spline, Square, Trash2 } from 'lucide-react';
import { featureDefaults, studioDefaults, workspaceDefaults } from '@charm-studio/defaults';
import {
  addConstraint,
  addEntity,
  addReadyShape,
  addRectangle,
  addRules,
  changeSize,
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
  measure,
  middleOf,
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
import { toShown, toStored, useLengths } from '../state/units';
import { evaluateExpression } from '../ui/expr';
import { snapSketchPoint } from '../state/sketchSnap';
import { gridPoint, gridValue, NO_GUIDES, NOTHING_HELD, type SnapGuides } from '../state/snapping';
import { useWorkspace } from '../state/workspace';
import { SnapSettings } from '../ui/SnapSettings';
import { NOTHING_PENDING, type Pending } from './drawingHistory';
import { cookieOutline, cookieShapes, describeCookie } from './cookieOutline';
import { ReadyShapes, roomFor } from './ReadyShapes';
import { OfferBar, RuleSigns, type SignPlace } from './OfferBar';
import { ShapeSize, SizeField, SizeLabels, besideLine, place, sizeItems, type Spot, type Stage } from './SizeOnLine';
import { ShapeList } from './ShapeList';
import { ownUndo } from './ready';
import { clashText, describeSketch, freedomWords, RULE_NAMES, RULE_WORDS, ruleName } from './words';

type Tool = 'select' | 'line' | 'rect' | 'circle' | 'arc' | 'ready';


const TOOLS: Array<{ id: Tool; label: string; icon: typeof Slash; hint: string }> = [
  { id: 'select', label: 'Change', icon: MousePointer2, hint: 'Click a line or a corner and type its size. Pull its middle dot to bend it, drag it to move it. The + beside it, or Shift, chooses one more.' },
  { id: 'line', label: 'Line', icon: Slash, hint: 'Click to put down corners, or type a length and press Enter. Escape ends the line.' },
  { id: 'rect', label: 'Box', icon: Square, hint: 'Click one corner, then the opposite one.' },
  { id: 'circle', label: 'Circle', icon: Circle, hint: 'Click the middle, then a point on the edge.' },
  { id: 'arc', label: 'Curve', icon: Spline, hint: 'Click the middle of the circle the curve belongs to, then where the curve starts, then where it ends. It turns to the left.' },
  { id: 'ready', label: 'Ready-made', icon: Heart, hint: 'Choose a shape. It is put down as lines and curves that you can change.' },
];

/** Whether More was left open, for the next drawing of this visit. */
let moreOpen = false;

/** A snapped place is exactly on a point or not on it at all, mm. */
const ON_POINT = 1e-6;

export interface SketchCanvasProps {
  value: SketchData;
  /** A change, and what is being drawn after it. */
  onChange: (s: SketchData, pending: Pending) => void;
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
  page?: { /** The drawing becomes a cookie: what is inside its edge is pressed. */ cookie: boolean; head: React.ReactNode; side: React.ReactNode; foot: React.ReactNode; error: string | null; /** Wide and High; a cookie gets its size on the next page. */ sizes: boolean };
}

/** What went wrong, and the way out of it. */
interface Message { text: string; /** It worked, but there is something to know. */ soft?: boolean; go?: { label: string; size: string; run: () => void } }
/** Largest size that can be typed, mm. */
const MAX_MM = 10000;

/** What is dragged. `point` is the one that snaps; with `move` it stands for the lines that go along. */
interface Drag {
  point: string;
  base: SketchData;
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
  const change = (s: SketchData, at: string[] = []) => onChange(s, at.length ? { tool, at } : NOTHING_PENDING);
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
  const [view, setView] = useState(() => fitView(value));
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
      if (lost?.length) told.current = `A curve cannot keep “${lost[0] === 'equal' ? RULE_NAMES.sameLength : RULE_WORDS[lost[0]!]}”, so that rule was taken away. Undo brings it back.`;
    } else if (dragRef.current?.bend) setMessage('This line cannot bend: a size or a rule holds it. The rules are under More.');
    else if (dragRef.current?.move) setMessage('This is pinned, or tied to something that is. The rules are under More.');
    setLive(null);
    setDrag(null);
  });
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
  useEffect(() => {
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
  /** Where the pointer puts a point, with the snapping of the 2D view (state/sketchSnap); Alt turns it off. */
  const snapped = (e: { clientX: number; clientY: number; altKey: boolean }): [number, number] => {
    const d = dragRef.current, m = toMm(e);
    const { at, guides } = snapSketchPoint(d?.move?.rest ?? seen, d?.point ?? null, d?.move ? [m[0] + d.move.off[0], m[1] + d.move.off[1]] : m, {
      kinds: snapKinds, gridMm: snapEnabled ? snapMm : null, insetMm: 0, off: e.altKey, held: guidesRef.current.held ?? NOTHING_HELD,
      toleranceMm: workspaceDefaults.guideSnapPx / svgRef.current!.getScreenCTM()!.a,
    });
    guidesRef.current = guides;
    setGuides(guides);
    return at;
  };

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

  const addC = (c: NewConstraint) => {
    const next = addConstraint(value, c), rule = next.sketch.constraints.at(-1)!, [first, ...others] = refsOf(rule), r = solveDrawing(next.sketch);
    if (r.status === 'invalid' || (r.status === 'ok' && !isSqueezed(value, r.sketch))) {
      if (commit(next.sketch, RULE_WORDS[c.kind])) setSelected([]);
    } else give((sk) => addRules(sk, [c], [first!], others), `“${ruleName(next.sketch, rule)}”`);
  };
  const takeOffer = (o: Offer) => {
    commit(o.sketch, RULE_NAMES[o.name]);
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
    if (commit(sized, 'Line', closes ? [] : [...pending, end.id]) && closes) endLine();
  };
  /** Choose one more thing, or let go of it. A rounding stands for its corner. */
  const addToChoice = (id: string) => {
    const it = cornerOfArc(value, id) ?? id, whole = selected.length > 1 && asOne === selected.join();
    setAdding(false);
    setAsOne('');
    setSelected((cur) => (whole ? [it] : cur.includes(it) ? cur.filter((x) => x !== it) : [...cur, it]));
  };
  /** Choose a line or circle to give it its size; its field has the focus. */
  const choose = (id: string) => {
    setTool('select');
    setSelected([id]);
    setDraft(null);
    setOver(null);
    focusSize.current = true;
  };
  const focusSize = useRef(false);
  useEffect(() => {
    if (!focusSize.current) return;
    focusSize.current = false;
    sizeRef.current?.focus({ preventScroll: true });
    sizeRef.current?.select();
  });

  /** Pick the item under the pointer: a point first, then a line or curve. */
  const hitTest = (m: [number, number]): string | null => {
    const r = snapRadius();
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
    if (pending.length || tool === 'arc') return null;
    const hit = hitTest(raw), e = s.entities.find((x) => x.id === hit);
    return e && (tool === 'select' || (!e.construction && !(tool === 'line' && guidesRef.current.point))) ? e.id : null;
  };

  const onClick = (e: React.MouseEvent) => {
    if (drag || dragRef.current) return;
    if (tool === 'ready') return pick('select');
    if (slid.current) {
      slid.current = false;
      return;
    }
    const raw = toMm(e);
    const m = snapped(e);
    if (tool === 'select') {
      // Pressed without pulling: the corner stays chosen.
      if (onKnob.current) return;
      const hit = hitTest(raw), more = e.shiftKey || adding;
      // A click beside the second thing does not lose the first.
      if (!hit) return more && selected.length ? undefined : chooseShape(shapeAt(shapes, raw) ?? []);
      if (!more && !P.has(hit)) return choose(hit);
      if (more) addToChoice(hit);
      else setSelected([hit]);
      return;
    }
    const line = !e.altKey && lineUnder(raw);
    if (line) return choose(line);
    if (tool === 'rect') {
      if (!pending.length) {
        // The first corner is only remembered; the rectangle is created on the second click.
        setPending([`${m[0]},${m[1]}`]);
        return;
      }
      const [x0, y0] = pending[0]!.split(',').map(Number) as [number, number];
      setPending([]);
      if (Math.abs(m[0] - x0) < 1e-9 || Math.abs(m[1] - y0) < 1e-9) return setMessage('A box needs a width and a height.');
      commit(addRectangle(value, Math.min(x0, m[0]), Math.min(y0, m[1]), Math.max(x0, m[0]), Math.max(y0, m[1])), 'Box');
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
        return;
      }
      if (draft !== null) return putCorner(draft, m);
      if (prev === id) return;
      const l = addEntity(next, { kind: 'line', a: prev, b: id });
      next = keepStraight(l.sketch, l.id);
      // Clicking the first point closes the shape and ends the line.
      const closes = id === pending[0];
      if (commit(next, 'Line', closes ? [] : [...pending, id]) && closes) endLine();
      return;
    }
    if (tool === 'circle') {
      if (!pending.length) {
        change(next, [id]);
        return;
      }
      const c = next.points.find((p) => p.id === pending[0])!;
      const rr = Math.hypot(m[0] - c.x, m[1] - c.y);
      if (rr < 1e-6) return setPending([]);
      // The click only sets the radius; it does not leave a point behind.
      if (!commit(addEntity(value, { kind: 'circle', c: c.id, r: rr }).sketch, 'Circle')) setPending([]);
      return;
    }
    if (tool === 'arc') {
      if (pending.length < 2) {
        if (pending.includes(id)) return;
        change(next, [...pending, id]);
        return;
      }
      const c = next.points.find((p) => p.id === pending[0])!, a = next.points.find((p) => p.id === pending[1])!;
      const rr = Math.hypot(a.x - c.x, a.y - c.y);
      // The end lies on the arc's circle, in the direction clicked.
      const ang = Math.atan2(m[1] - c.y, m[0] - c.x);
      const end = pointAt(value, c.x + rr * Math.cos(ang), c.y + rr * Math.sin(ang), e.altKey ? ON_POINT : snapRadius());
      if (end.id === a.id || end.id === c.id || !commit(addEntity(end.sketch, { kind: 'arc', c: c.id, a: a.id, b: end.id }).sketch, 'Curve')) setPending([]);
    }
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
  const HANDLE_PX = 9;
  const isAt = (at: readonly [number, number] | null | undefined, m: [number, number], px = HANDLE_PX) => !!at && Math.hypot(at[0] - m[0], at[1] - m[1]) <= px * pxMm();
  /** Pull a line in its middle to bend it; near the ends, and on a very short line, it is moved. */
  const bendUnder = (id: string, m: [number, number]) => {
    const e = s.entities.find((x) => x.id === id), mm = e && e.kind !== 'circle' && !cornerOfArc(s, id) ? Math.hypot(P.get(e.a)!.x - P.get(e.b)!.x, P.get(e.a)!.y - P.get(e.b)!.y) : 0;
    return mm > 0 && isAt(middleOf(s, id), m, Math.min(HANDLE_PX, mm / pxMm() / 6));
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
    const typed = size.typed, text = L.len(size.mm, 2);
    grip.current = () => {
      setSelected([id]);
      setProblem({ text: `You typed ${text} for this curve, so it cannot bend.`, go: { label: `Let go of ${text}`, size: typed, run: () => { commit(letGo(value, typed), 'That size'); toDrawing(); } } });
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
    if (tool !== 'select' || e.button !== 0 || dragRef.current || preview.finishing) return;
    // The field with the size can lie in the way of the pull.
    svgRef.current!.setPointerCapture(e.pointerId);
    const m = toMm(e), more = e.shiftKey || adding, round = !more && corner && isAt(knob, m);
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
      setDrag({ point: hit, base: value });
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
    const from = slide.current;
    if (from) {
      const k = pxMm();
      return setView((v) => ({ ...v, cx: from.cx - (e.clientX - from.x) * k, cy: from.cy + (e.clientY - from.y) * k }));
    }
    if (grip.current && pressed.current && Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) >= 3) {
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
    if (pressed.current && Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) < 3) return;
    pressed.current = null;
    preview.move(dragTo(d, e));
  };
  const onPointerUp = (e: React.PointerEvent) => {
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
    const arc = rounded.find((c) => c.point === corner.point)?.arc, mm = 22 * pxMm();
    return arc ? middleOf(s, arc) : [corner.at[0] + corner.inward[0] * mm, corner.at[1] + corner.inward[1] * mm];
  })();
  const chosen = corner ? { id: corner.point, mm: corner.r, typed: null, at: { x: corner.at[0], y: corner.at[1], nx: -corner.inward[0], ny: -corner.inward[1] } }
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
    if (corner && (!draft.trim() || evaluateExpression(draft, toShown(target.mm, L.unit)) === 0)) return give((sk) => setCorner(sk, id, 0), L.len(0));
    if (!draft.trim() && typed) return void commit(letGo(value, typed), 'That size');
    const mm = readLength(draft, target.mm);
    if (mm === null) setDraft(null);
    else give((sk) => (corner ? setCorner(sk, id, mm) : setEntitySize(sk, id, mm)), L.len(mm));
  };
  const onSizeKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') return;
    e.stopPropagation();
    if (e.key === 'Enter') {
      takeDraft();
      typing.current = false;
      toDrawing();
    } else if (e.key === 'Escape') {
      typing.current = false;
      if (draft === null && !drawn) setSelected([]);
      setDraft(null);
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
  const signAt = (g: SignPlace) => place(g.at, g.rules.length * 24, 24, stage);
  /** Under what is chosen, or above it when there is no room, so the bar does not lie over it. */
  const barAt = ((): Spot | null => {
    if (!several || !offers.length) return null;
    const own = new Set(selected), box = sketchExtent(s, own), at = selected.flatMap((id) => P.get(id) ?? []);
    const xs = [...(box ? [box.min[0], box.max[0]] : []), ...at.map((p) => p.x)], ys = [...(box ? [box.min[1], box.max[1]] : []), ...at.map((p) => p.y)];
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, low = Math.min(...ys), high = Math.max(...ys), signs = 34;
    const below = (view.cy - low) * stage.scale + area.h / 2 + signs + 56 < area.h, above = (view.cy - high) * stage.scale + area.h / 2 > 56;
    return below || !above ? { x, y: low - signs / stage.scale, nx: 0, ny: -1 } : { x, y: high, nx: 0, ny: 1 };
  })();
  /** One thing is chosen: the button that chooses one more. */
  const oneMore = tool === 'select' && selected.length === 1 && !drag && !value.constraints.some((c) => c.id === selected[0]) ? (
    <button type="button" className={`sk-add ${adding ? 'on' : ''}`} aria-pressed={adding} aria-label="Choose one more" title="Choose one more, to give both a rule like Same length" data-testid="sk-add"
      onClick={() => { setAdding(!adding); setProblem(adding ? null : { text: 'Now click the other one.', soft: true }); toDrawing(); }}><Plus size={16} aria-hidden /></button>
  ) : null;
  const bare = oneMore && !target ? spotOf(selected[0]!) : null;
  const ofHole = !!shape && shapes.every((d) => !d.outline.some((id) => shape.has(id))) && shapes.some((d) => d.holes.some((q) => [...q.ids].some((id) => shape.has(id))));
  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  const [onChoose] = useState(() => (id: string) => chooseRef.current(id));

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && tool === 'ready') {
      e.stopPropagation();
      pick('select', true);
    } else if (e.key === 'Escape' && pending.length) {
      e.stopPropagation();
      setPending([]);
    } else if (e.key === 'Escape' && adding) {
      e.stopPropagation();
      setAdding(false);
      setProblem(null);
    } else if (e.key === 'Escape' && selected.length && !(e.target instanceof HTMLInputElement)) {
      e.stopPropagation();
      setSelected([]);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.length && !(e.target instanceof HTMLInputElement)) {
      e.stopPropagation();
      deleteSelected();
    } else if (target && /^[0-9.,]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && e.target === svgRef.current) {
      // The key itself lands in the field, in place of what it shows.
      sizeRef.current?.focus({ preventScroll: true });
      sizeRef.current?.select();
    }
  };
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
    commit(next, 'Delete');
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
    { kind: 'horizontal', enabled: lines.length >= 1 && selPoints.length === 0 && rounds.length === 0, run: () => lines.forEach((l) => addC({ kind: 'horizontal', line: l.id })) },
    { kind: 'vertical', enabled: lines.length >= 1 && selPoints.length === 0 && rounds.length === 0, run: () => lines.forEach((l) => addC({ kind: 'vertical', line: l.id })) },
    { kind: 'fixed', enabled: onlyPoints && selPoints.length >= 1, run: () => selPoints.forEach((p) => addC({ kind: 'fixed', point: p, x: P.get(p)!.x, y: P.get(p)!.y })) },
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
    if ((tool === 'circle' || tool === 'arc') && pending.length) {
      const c = P.get(pending[0]!);
      if (!c) return null;
      const rr = pending.length === 2 && P.get(pending[1]!) ? Math.hypot(P.get(pending[1]!)!.x - c.x, P.get(pending[1]!)!.y - c.y) : Math.hypot(hover[0] - c.x, hover[1] - c.y);
      return <circle cx={c.x} cy={-c.y} r={rr} className="sk-preview" />;
    }
    return null;
  })();

  const pick = (id: Tool, byMouse = false) => {
    ended.current = false;
    if (id !== tool) setPending([]);
    setTool(id);
    setAdding(false);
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
    if (value.entities.length) keepInView(r.sketch);
    else setView(fitView(r.sketch));
  };
  const tools = TOOLS.map((t) => (
    <button key={t.id} type="button" className={`btn ${tool === t.id ? 'on' : ''}`} aria-pressed={tool === t.id} title={t.hint} data-testid={`sk-tool-${t.id}`} onClick={(e) => pick(t.id, e.detail > 0)}>
      {page && <t.icon size={18} aria-hidden />}{t.label}
    </button>
  ));
  const remove = <button type="button" className="btn" disabled={!selected.length} onClick={deleteSelected} data-testid="sk-delete">{page && <Trash2 size={18} aria-hidden />}Delete</button>;
  const showAll = <button type="button" className="btn" onClick={() => setView(fitView(value))} data-testid="sk-fit">Show all</button>;
  const hint = <p className="hint">{TOOLS.find((t) => t.id === tool)!.hint}</p>;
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
    <div className="sketch-stage">
    <svg
      ref={svgRef}
      className={`sketch-canvas tool-${tool} ${pull ? 'over-handle' : over ? 'over-size' : inside && tool === 'select' ? 'over-shape' : ''} ${sliding ? 'sliding' : space ? 'can-slide' : ''}`}
      viewBox={vb}
      preserveAspectRatio="xMidYMid meet"
      tabIndex={0}
      data-testid={testId}
      data-view={JSON.stringify(view)}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={(e) => { setHover(null); if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('.sk-signs'))) setOver(null); setInside(false); setPull(false); }}
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={() => setPending([])}
    >
      <g>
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
          <circle key={p.id} cx={p.x} cy={-p.y} r={unit * (selected.includes(p.id) ? 5 : 3.5)} className={`sk-pt ${selected.includes(p.id) ? 'sel' : ''} ${pending.includes(p.id) ? 'pending' : !pending.length && loose.has(p.id) ? 'loose' : rounded.some((c) => c.point === p.id) ? 'sharp' : ''}`} data-id={p.id} />
        ))}
        {bow && <circle className="sk-handle" data-testid="sk-bend" cx={bow[0]} cy={-bow[1]} r={unit * 5} />}
        {knob && !drag?.move && !(drag && !drag.round) && <circle className="sk-handle" data-testid="sk-round" cx={knob[0]} cy={-knob[1]} r={unit * 5} />}
        {show.point && linesUp('x', show.point[0]) && linesUp('y', show.point[1]) && <circle className="art-snap-point" data-testid="sk-snap-point" cx={show.point[0]} cy={-show.point[1]} r={unit * 7} />}
        {hover && !over && tool !== 'select' && <circle cx={(tip ?? hover)[0]} cy={-(tip ?? hover)[1]} r={unit * 2.5} className="sk-cursor" />}
      </g>
    </svg>
    {area.w > 0 && barAt && <OfferBar offers={offers} at={barAt} stage={stage} onTake={takeOffer} />}
    {area.w > 0 && <RuleSigns places={signs} stage={stage} clash={message?.go?.size ?? null} onLight={setMarked} onDrop={takeAway} />}
    {area.w > 0 && <SizeLabels items={items} stage={stage} L={L} chosen={chosen?.id ?? null} over={over} clash={message?.go?.size ?? null} through={pending.length > 0 || !!drag} onChoose={onChoose} />}
    {area.w > 0 && target && !drag && <SizeField key={target.id ?? 'live'} ref={sizeRef} at={target.at} stage={stage} L={L} mm={target.mm} typed={!!target.typed} draft={draft} live={!!drawn} round={!!corner} more={oneMore} onDraft={setDraft} onKeyDown={onSizeKey} onBlur={onSizeBlur} />}
    {area.w > 0 && bare && <span className="sk-size-field bare" style={place(bare, 30, 30, stage)}>{oneMore}</span>}
    {tool === 'ready' && <ReadyShapes onPick={putReady} />}
    {page && tool === 'line' && !value.points.length && <p className="draw-start" data-testid="sk-start">Click to put down corners.<br />Click the first one again to finish.</p>}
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
            {remove}
            <SnapSettings where="sketch" />
          </div>
          <div className="draw-middle">
            {hint}
            {stagePart}
          </div>
          <div className={`draw-side ${sideOpen ? 'open' : ''}`} id="draw-side">
            <ShapeList shapes={shapes} cookie={cookie?.parts ?? null} chosen={selected} onLight={setLit} onChoose={(d) => { pick('select'); chooseShape(d.ids); }} />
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

export function fitView(s: SketchData): { cx: number; cy: number; span: number } {
  // The middle of a flat curve can lie far away from what is drawn.
  const middles = new Set(s.entities.flatMap((e) => (e.kind === 'arc' ? [e.c] : []))), all = sketchExtent(s);
  const pts = [...s.points.filter((p) => !middles.has(p.id)).map((p) => [p.x, p.y] as const), ...(all ? [all.min, all.max] : [])];
  if (!pts.length) return { cx: 20, cy: 10, span: 80 };
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, span: Math.max(20, (maxX - minX) * 1.4, ((maxY - minY) * 1.4) / 0.6) };
}

/**
 * Sketch editor canvas (spec §4.3): draw lines, rectangles, circles and arcs on a millimetre
 * grid, add geometric constraints and dimensions, and drag points while the solver keeps every
 * constraint. Conflicting constraints are refused with a message instead of distorting the sketch.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { featureDefaults, workspaceDefaults } from '@charm-studio/defaults';
import {
  addConstraint,
  addEntity,
  addRectangle,
  CONSTRAINT_LABELS,
  DIMENSION_KINDS,
  measure,
  pointAt,
  removeItems,
  sampleSegment,
  setDimension,
  sketchProfile,
  solveSketch,
  type Constraint,
  type ConstraintKind,
  type SketchData,
  type SketchEntity,
  type SolveResult,
} from '@charm-studio/sketch';
import { useApp } from '../state/app';
import type { SolveReply, SolveRequest } from './solve.worker';
import { NumberField } from '../ui/NumberField';
import { useLengths } from '../state/units';
import { snapSketchPoint } from '../state/sketchSnap';
import { NO_GUIDES, NOTHING_HELD, type SnapGuides } from '../state/snapping';
import { useWorkspace } from '../state/workspace';
import { SnapSettings } from '../ui/SnapSettings';

type Tool = 'select' | 'line' | 'rect' | 'circle' | 'arc';
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
type NewConstraint = DistributiveOmit<Constraint, 'id'>;

const TOOLS: Array<{ id: Tool; label: string; hint: string }> = [
  { id: 'select', label: 'Select', hint: 'Click points, lines and circles to select them (Shift adds). Drag points to move them.' },
  { id: 'line', label: 'Line', hint: 'Click to add points; click the first point to close the shape. Esc ends the line.' },
  { id: 'rect', label: 'Rectangle', hint: 'Click two opposite corners.' },
  { id: 'circle', label: 'Circle', hint: 'Click the centre, then a point on the circle.' },
  { id: 'arc', label: 'Arc', hint: 'Click the centre, the start, then the end (counter-clockwise).' },
];

/** A snapped place is exactly on a point or not on it at all, mm. */
const ON_POINT = 1e-6;

export interface SketchCanvasProps {
  value: SketchData;
  onChange: (s: SketchData) => void;
  /** Revolve sketches show the axis (x = 0). */
  axis?: 'revolve' | 'path' | null;
  testId?: string;
  /** Told when a point drag starts and when its result is committed (save waits for it). */
  onBusy?: (busy: boolean) => void;
}

type DragTarget = { point: string; x: number; y: number };

/** Full solve results by sketch object, so a drag's final result (solved in the worker) is not solved again here. */
const solvedSketches = new WeakMap<SketchData, SolveResult>();

/**
 * Point drags solved in a worker (review 2026-12-11, rounds 1 and 2). Each drag is one gesture:
 * previews go out one at a time, newest position only; on release the pointer-up position is solved
 * in full (with the degrees-of-freedom analysis) and committed when that answer arrives. Replies of
 * an earlier gesture are ignored, and no new drag starts while one is finishing. If the final
 * position cannot be solved, the gesture's last good preview is committed.
 */
function useDragSolver(onPreview: (s: SketchData) => void, onFinal: (s: SketchData | null) => void) {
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
  const settle = (sk: SketchData | null) => {
    st.finishing = false;
    st.final = null;
    cb.current.onFinal(sk ?? st.lastGood);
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
          settle(r.sketch);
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
/** Solve and describe a sketch for the status line. */
export function describeSketch(s: SketchData, r: SolveResult = solveSketch(s)): { text: string; tone: 'ok' | 'warn' | 'error' } {
  if (r.status === 'invalid') return { text: r.message ?? 'Invalid sketch', tone: 'error' };
  if (r.status === 'conflict') return { text: r.message ?? 'Conflicting constraints', tone: 'error' };
  const p = sketchProfile(r.sketch);
  const shapes = p.regions.length ? `${p.regions.length} closed shape${p.regions.length > 1 ? 's' : ''}${p.regions.some((g) => g.holes.length) ? ` with ${p.regions.reduce((k, g) => k + g.holes.length, 0)} hole(s)` : ''}` : p.chains.length ? `${p.chains.length} open line${p.chains.length > 1 ? 's' : ''}` : 'Empty';
  const dof = r.dof === 0 ? 'fully constrained' : `${r.dof} degree${r.dof > 1 ? 's' : ''} of freedom left`;
  return { text: `${shapes} · ${dof}${p.issues.length ? ` · ${p.issues[0]}` : ''}`, tone: p.issues.length ? 'warn' : 'ok' };
}

export function SketchCanvas({ value, onChange, axis = null, testId = 'sketch-canvas', onBusy }: SketchCanvasProps) {
  const L = useLengths();
  const svgRef = useRef<SVGSVGElement>(null);
  const snapEnabled = useApp((s) => s.project.settings.snapEnabled);
  const snapMm = useApp((s) => s.project.settings.snapMm);
  const snapKinds = useWorkspace((s) => s.snap);
  // What the pointer lines up with now; the handlers read the ref, as with the drag below.
  const guidesRef = useRef<SnapGuides>(NO_GUIDES);
  const [guides, setGuides] = useState<SnapGuides>(NO_GUIDES);
  const [tool, setTool] = useState<Tool>('line');
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [drag, setDragState] = useState<{ point: string; base: SketchData } | null>(null);
  // Pointer events can arrive before React re-renders (a quick click right after a drag), so the
  // handlers read the drag from a ref, never from a stale render (CI flake 2026-12-15).
  const dragRef = useRef<{ point: string; base: SketchData } | null>(null);
  const busyCb = useRef(onBusy);
  busyCb.current = onBusy;
  const setDrag = (d: { point: string; base: SketchData } | null) => {
    if (!dragRef.current !== !d) busyCb.current?.(!!d);
    dragRef.current = d;
    setDragState(d);
  };
  useEffect(() => () => { if (dragRef.current) busyCb.current?.(false); }, []);
  const [view, setView] = useState(() => fitView(value));
  // A drag shows the solver's live result without committing every step.
  const [live, setLive] = useState<SketchData | null>(null);
  const s = live ?? value;
  // Full analysis (status, failing and redundant constraints) for the committed sketch only: a
  // drag's live preview is already solved, in the worker (review 2026-12-11).
  const solved = useMemo(() => solvedSketches.get(value) ?? solveSketch(value), [value]);
  const status = drag ? { text: 'Moving a point…', tone: 'ok' as const } : describeSketch(value, solved);
  const preview = useDragSolver(setLive, (final) => {
    if (final) onChange(final);
    setLive(null);
    setDrag(null);
  });
  const P = useMemo(() => new Map(s.points.map((p) => [p.id, p])), [s]);

  useEffect(() => setPending([]), [tool]);

  /** Pixels → mm for sizes that should look constant on screen. */
  const pxMm = () => view.span / Math.max(200, svgRef.current?.clientWidth ?? 600);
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
    const { at, guides } = snapSketchPoint(value, dragRef.current?.point ?? null, toMm(e), {
      kinds: snapKinds, gridMm: snapEnabled ? snapMm : null, insetMm: 0, off: e.altKey, held: guidesRef.current.held ?? NOTHING_HELD,
      toleranceMm: workspaceDefaults.guideSnapPx / svgRef.current!.getScreenCTM()!.a,
    });
    guidesRef.current = guides;
    setGuides(guides);
    return at;
  };

  /** Commit a change: solve, refuse conflicts, keep the solved positions. */
  const commit = (next: SketchData, what = 'That change'): boolean => {
    const r = solveSketch(next);
    if (r.status !== 'ok') {
      setMessage(`${what} cannot be applied: ${r.status === 'invalid' ? r.message : 'it conflicts with the other constraints'}.`);
      return false;
    }
    setMessage(null);
    onChange(r.sketch);
    return true;
  };

  const addC = (c: NewConstraint) => {
    if (commit(addConstraint(value, c).sketch, CONSTRAINT_LABELS[c.kind])) setSelected([]);
  };

  /** Pick the item under the pointer: a point first, then a line or curve. */
  const hitTest = (m: [number, number]): string | null => {
    const r = snapRadius();
    let best: string | null = null;
    let bd = r;
    for (const p of s.points) {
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

  const onClick = (e: React.MouseEvent) => {
    if (drag) return;
    const raw = toMm(e);
    const m = snapped(e);
    if (tool === 'select') {
      const hit = hitTest(raw);
      if (!hit) return setSelected([]);
      setSelected((cur) => (e.shiftKey ? (cur.includes(hit) ? cur.filter((x) => x !== hit) : [...cur, hit]) : [hit]));
      return;
    }
    if (tool === 'rect') {
      if (!pending.length) {
        // The first corner is only remembered; the rectangle is created on the second click.
        setPending([`${m[0]},${m[1]}`]);
        return;
      }
      const [x0, y0] = pending[0]!.split(',').map(Number) as [number, number];
      setPending([]);
      if (Math.abs(m[0] - x0) < 1e-9 || Math.abs(m[1] - y0) < 1e-9) return setMessage('A rectangle needs a width and a height.');
      commit(addRectangle(value, Math.min(x0, m[0]), Math.min(y0, m[1]), Math.max(x0, m[0]), Math.max(y0, m[1])), 'Rectangle');
      return;
    }
    // Line, circle and arc tools work with real points.
    const r = pointAt(value, m[0], m[1], ON_POINT);
    let next = r.sketch;
    const id = r.id;
    if (tool === 'line') {
      const prev = pending[pending.length - 1];
      if (!prev) {
        onChange(next);
        setPending([id]);
        return;
      }
      if (prev === id) return;
      const a = next.points.find((p) => p.id === prev)!, b = next.points.find((p) => p.id === id)!;
      const l = addEntity(next, { kind: 'line', a: prev, b: id });
      next = l.sketch;
      // Exactly horizontal or vertical lines (snapping) keep that as a constraint, unless the
      // constraints there are already make it so.
      const kind = Math.abs(a.y - b.y) < 1e-9 ? 'horizontal' : Math.abs(a.x - b.x) < 1e-9 ? 'vertical' : null;
      if (kind) {
        const c = addConstraint(next, { kind, line: l.id });
        if (!solveSketch(c.sketch).redundant.includes(c.id)) next = c.sketch;
      }
      if (!commit(next, 'Line')) return;
      // Clicking the first point closes the shape and ends the line.
      setPending(id === pending[0] ? [] : [...pending, id]);
      return;
    }
    if (tool === 'circle') {
      if (!pending.length) {
        onChange(next);
        setPending([id]);
        return;
      }
      const c = next.points.find((p) => p.id === pending[0])!;
      const rr = Math.hypot(m[0] - c.x, m[1] - c.y);
      setPending([]);
      if (rr < 1e-6) return;
      // The click only sets the radius; it does not leave a point behind.
      commit(addEntity(value, { kind: 'circle', c: c.id, r: rr }).sketch, 'Circle');
      return;
    }
    if (tool === 'arc') {
      if (pending.length < 2) {
        onChange(next);
        setPending([...pending, id]);
        return;
      }
      const c = next.points.find((p) => p.id === pending[0])!, a = next.points.find((p) => p.id === pending[1])!;
      const rr = Math.hypot(a.x - c.x, a.y - c.y);
      // The end lies on the arc's circle, in the direction clicked.
      const ang = Math.atan2(m[1] - c.y, m[0] - c.x);
      const end = pointAt(value, c.x + rr * Math.cos(ang), c.y + rr * Math.sin(ang), e.altKey ? ON_POINT : snapRadius());
      setPending([]);
      if (end.id === a.id || end.id === c.id) return;
      commit(addEntity(end.sketch, { kind: 'arc', c: c.id, a: a.id, b: end.id }).sketch, 'Arc');
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (tool !== 'select' || e.button !== 0 || dragRef.current || preview.finishing) return;
    const hit = hitTest(toMm(e));
    if (hit && P.has(hit)) {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      preview.begin(value);
      guidesRef.current = NO_GUIDES;
      setDrag({ point: hit, base: value });
      setSelected([hit]);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = snapped(e);
    setHover(g);
    const d = dragRef.current;
    if (!d) return;
    preview.move({ point: d.point, x: g[0], y: g[1] });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || preview.finishing) return;
    // The release position is solved in full in the worker and committed when it answers.
    const g = snapped(e);
    preview.end({ point: d.point, x: g[0], y: g[1] });
  };
  const onPointerCancel = () => {
    if (!dragRef.current) return;
    preview.cancel();
    setLive(null);
    setDrag(null);
  };
  const onWheel = (e: React.WheelEvent) => {
    const m = toMm(e);
    const f = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    setView((v) => ({ span: Math.min(5000, Math.max(1, v.span * f)), cx: m[0] + (v.cx - m[0]) * f, cy: m[1] + (v.cy - m[1]) * f }));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && pending.length) {
      e.stopPropagation();
      setPending([]);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.length && !(e.target instanceof HTMLInputElement)) {
      e.stopPropagation();
      deleteSelected();
    }
  };
  const deleteSelected = () => {
    const cons = selected.filter((id) => value.constraints.some((c) => c.id === id));
    const items = selected.filter((id) => !cons.includes(id));
    const next = removeItems({ ...value, constraints: value.constraints.filter((c) => !cons.includes(c.id)) }, items);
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
    commit({ ...value, entities: value.entities.map((e) => (ids.has(e.id) ? { ...e, construction: !e.construction } : e)) }, 'Construction');
  };

  // ---- drawing
  const unit = pxMm();
  const h = view.span * 0.6;
  const vb = `${view.cx - view.span / 2} ${-view.cy - h / 2} ${view.span} ${h}`;
  const grid = gridStep(view.span);
  const gx0 = Math.floor((view.cx - view.span / 2) / grid) * grid;
  const gy0 = Math.floor((view.cy - h / 2) / grid) * grid;
  const gridLines: React.ReactNode[] = [];
  for (let x = gx0; x <= view.cx + view.span / 2; x += grid) gridLines.push(<line key={`gx${x}`} x1={x} x2={x} y1={-(view.cy + h / 2)} y2={-(view.cy - h / 2)} className={Math.abs(x) < grid / 2 ? 'sk-axis' : 'sk-grid'} />);
  for (let y = gy0; y <= view.cy + h / 2; y += grid) gridLines.push(<line key={`gy${y}`} y1={-y} y2={-y} x1={view.cx - view.span / 2} x2={view.cx + view.span / 2} className={Math.abs(y) < grid / 2 ? 'sk-axis' : 'sk-grid'} />);
  const failing = new Set(solved.failing);
  // A dragged point that its constraints keep elsewhere does not line up, whatever the pointer does.
  const held = drag ? P.get(drag.point) : null;
  const linesUp = (axis: 'x' | 'y', at: number | null | undefined) => at !== null && at !== undefined && (!drag || (!!held && Math.abs(held[axis] - at) < 1e-3));
  const show = hover && (drag || tool !== 'select') ? guides : NO_GUIDES;
  const pendingPreview = (() => {
    if (!hover) return null;
    if (tool === 'line' && pending.length) {
      const a = P.get(pending[pending.length - 1]!);
      return a && <line x1={a.x} y1={-a.y} x2={hover[0]} y2={-hover[1]} className="sk-preview" />;
    }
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

  return (
    <div className="sketch-editor" onKeyDown={onKey}>
      <div className="sketch-tools" role="toolbar" aria-label="Sketch tools">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" className={`btn ${tool === t.id ? 'on' : ''}`} aria-pressed={tool === t.id} title={t.hint} data-testid={`sk-tool-${t.id}`} onClick={() => setTool(t.id)}>
            {t.label}
          </button>
        ))}
        <span className="sketch-sep" />
        <button type="button" className="btn" disabled={!selEnts.length} onClick={toggleConstruction} title="Construction geometry guides constraints but is not part of the solid" data-testid="sk-construction">Construction</button>
        <button type="button" className="btn" disabled={!selected.length} onClick={deleteSelected} data-testid="sk-delete">Delete</button>
        <button type="button" className="btn" onClick={() => setView(fitView(value))} data-testid="sk-fit">Fit</button>
        <SnapSettings where="sketch" />
      </div>
      <p className="hint">{TOOLS.find((t) => t.id === tool)!.hint}</p>
      <svg
        ref={svgRef}
        className={`sketch-canvas tool-${tool}`}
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
        onPointerLeave={() => setHover(null)}
        onWheel={onWheel}
        onDoubleClick={() => setPending([])}
      >
        <g>
          {gridLines}
          {axis === 'revolve' && <line x1={0} x2={0} y1={-(view.cy + h)} y2={-(view.cy - h)} className="sk-revolve-axis" />}
          {sketchProfile(live ?? (solved.status === 'ok' ? solved.sketch : s)).regions.map((r, i) => (
            <path key={i} className="sk-fill" fillRule="evenodd" d={[r.outer, ...r.holes].map((l) => l.polygon.map(([x, y], j) => `${j ? 'L' : 'M'}${x},${-y}`).join('') + 'Z').join('')} />
          ))}
          {s.entities.map((e) => {
            const cls = `sk-ent ${e.construction ? 'construction' : ''} ${selected.includes(e.id) ? 'sel' : ''}`;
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
          {s.points.map((p) => (
            <circle key={p.id} cx={p.x} cy={-p.y} r={unit * (selected.includes(p.id) ? 5 : 3.5)} className={`sk-pt ${selected.includes(p.id) ? 'sel' : ''} ${pending.includes(p.id) ? 'pending' : ''}`} data-id={p.id} />
          ))}
          {show.point && linesUp('x', show.point[0]) && linesUp('y', show.point[1]) && <circle className="art-snap-point" data-testid="sk-snap-point" cx={show.point[0]} cy={-show.point[1]} r={unit * 7} />}
          {hover && tool !== 'select' && <circle cx={hover[0]} cy={-hover[1]} r={unit * 2.5} className="sk-cursor" />}
        </g>
      </svg>
      <p className={`sketch-status ${status.tone}`} data-testid="sk-status">{status.text}</p>
      {/* Always present, so the canvas never moves under the pointer. */}
      <p className="hint" data-testid="sk-pointer">{hover ? `Pointer: ${L.num(hover[0])}, ${L.len(hover[1])}` : '\u00a0'}</p>
      {message && <div className="alert alert-error" data-testid="sk-message">{message}</div>}
      <div className="sketch-constraints">
        <div className="sketch-tools" role="toolbar" aria-label="Constraints">
          {actions.map((a) => (
            <button key={a.kind} type="button" className="btn small" disabled={!a.enabled} onClick={a.run} data-testid={`sk-c-${a.kind}`}>
              {CONSTRAINT_LABELS[a.kind]}
            </button>
          ))}
        </div>
        <ul className="constraint-list" data-testid="sk-constraints">
          {value.constraints.map((c) => (
            <li key={c.id} className={`${failing.has(c.id) ? 'bad' : ''} ${solved.redundant.includes(c.id) ? 'redundant' : ''} ${selected.includes(c.id) ? 'sel' : ''}`} onClick={() => setSelected([c.id])}>
              <span>{CONSTRAINT_LABELS[c.kind]}</span>
              {DIMENSION_KINDS.has(c.kind) && 'value' in c && (
                <NumberField
                  label=""
                  value={c.value}
                  unit={c.kind === 'angle' ? 'deg' : 'mm'}
                  min={c.kind === 'distance' || c.kind === 'radius' ? 0.001 : undefined}
                  testId={`sk-dim-${c.id}`}
                  onCommit={(v) => (commit(setDimension(value, c.id, v), 'That dimension') ? undefined : 'Conflicts with other constraints')}
                />
              )}
              {solved.redundant.includes(c.id) && <span className="tag" title="Already implied by the other constraints">redundant</span>}
              <button type="button" className="icon-btn tiny" aria-label={`Remove ${CONSTRAINT_LABELS[c.kind]} constraint`} onClick={(e) => { e.stopPropagation(); commit({ ...value, constraints: value.constraints.filter((k) => k.id !== c.id) }, 'Remove'); }}>×</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function distanceToEntity(e: SketchEntity, m: [number, number], P: Map<string, { x: number; y: number }>): number {
  if (e.kind === 'line') {
    const a = P.get(e.a)!, b = P.get(e.b)!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((m[0] - a.x) * dx + (m[1] - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a.x + t * dx - m[0], a.y + t * dy - m[1]);
  }
  const c = P.get(e.c)!;
  const r = e.kind === 'circle' ? e.r : Math.hypot(P.get(e.a)!.x - c.x, P.get(e.a)!.y - c.y);
  return Math.abs(Math.hypot(m[0] - c.x, m[1] - c.y) - r);
}

function gridStep(span: number): number {
  const target = span / 25;
  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500];
  return steps.find((s) => s >= target) ?? 1000;
}

export function fitView(s: SketchData): { cx: number; cy: number; span: number } {
  const pts = s.points.map((p) => [p.x, p.y] as const);
  for (const e of s.entities) {
    if (e.kind === 'circle') {
      const c = s.points.find((p) => p.id === e.c);
      if (c) pts.push([c.x - e.r, c.y - e.r], [c.x + e.r, c.y + e.r]);
    }
  }
  if (!pts.length) return { cx: 20, cy: 10, span: 80 };
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, span: Math.max(20, (maxX - minX) * 1.4, ((maxY - minY) * 1.4) / 0.6) };
}

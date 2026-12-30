import { newId } from '@charm-studio/core';
import { nearestOnPath } from '@charm-studio/contours';
import { changePoints, handles, pointPaths, type PointAction } from '../state/points';
import { PictureActions, PieceSliders } from './PieceSliders';
import { ToolSize, lastSizes } from './ToolSize';
import { SLIDERS_ABOVE, SLIDERS_WIDE } from './besidePicture';
import { useLines } from '../state/lineMarks';
/**
 * 2D artwork view: an orthographic editor aligned to the stamp's artwork face. It edits the same
 * design the 3D model is built from (schema 14 `StampArtwork.design`) through state/artwork, so
 * both views, undo/redo and the panels always agree. Coordinates are artwork millimetres as the
 * cookie reads (Y up); the view only pans and zooms them.
 *
 * Mouse: click selects (Shift or Ctrl adds), drag moves, drag on empty space box-selects (pieces wholly inside the box), corner
 * handles resize, the round handle rotates (Shift: steps), wheel zooms, middle or right drag pans.
 * Moves and resizes snap (state/snapping, set up in the Snap menu); Alt turns that off while dragging. Keys: arrows nudge, Delete, Ctrl+D, Ctrl+A, Esc, F fits.
 * Cutting a line (W-09, K with one line selected): clicks pick two points on the line, the part
 * between them is highlighted, Enter or Delete removes it, O picks the other part of a closed
 * line, Esc stops. The same cut shows in the 3D view and the properties panel.
 * Tools at the left edge: Select; Cut (C), a straight line drawn across a piece separates it, and a
 * plain click still selects, so the part that is not wanted can be clicked and deleted; Eraser (E);
 * Push (P), which bends whatever lies around the pointer, or only the selected pieces.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PenTool, BoxSelect, Check, CircleDot, Cookie, Copy, Eraser, Eye, EyeOff, Group, Hand, Image, Maximize, MousePointer2, PaintBucket, Plus, Repeat2, Scissors, SquareSplitHorizontal, SquaresUnite, Trash2, Type, Ungroup, X } from 'lucide-react';
import type { CookieShape, CutLine } from '@charm-studio/contours';
import { workspaceDefaults } from '@charm-studio/defaults';
import type { CookieDesign, DesignEntity, ProfileRegion, StampNode } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { setSelection } from '../state/actions';
import { groupChosen, editPoints, addLinePoint, type ArtworkPayload, showStamp, copyPieces, moveLinePoint, movePieces, removeLinePoint, splitLineAt, pieceKey, removePieces, rotatePieces, scalePieces, setPiecesHidden, mergePieces, erasePicture, pushPicture, slicePicture, solidPieces } from '../state/artwork';
import { canUngroup, ungroup } from '../state/ungroup';
import { designBounds, groupChoices, makePiecesEditable, piecesBounds, type WaitingCuts } from '../state/design';
import { pushedPieces } from '../state/designOps';
import { entityFeatures } from '../state/artSnap';
import { dragEnd, dragTo, dropAt } from '../state/carry';
import { NO_GUIDES, NOTHING_HELD, snapMove, snapScale, sortPoints, type Box, type SnapGuides, type SnapOptions, type SnapScene, type XY } from '../state/snapping';
import { activeStamp, clearPieces, livePieces, selectPieces, setPrefs, useWorkspace } from '../state/workspace';
import { toast } from '../state/app';
import { keyLabel, useKeyLabels } from '../state/keyBindings';
import { fmt } from './expr';
import { openPage } from '../state/pages';
import { useSimple } from '../state/uiMode';
import { openAddPanel } from './Library';
import { pieceName } from './simpleParts';
import { twoFingers, type Dot } from './twoFingers';
import { rightClickTracker, showMenu } from './ContextMenu';
import { ART_LIBRARY_MIME } from '../state/cookieLibrary';
import { activeLineCut, applyLineCut, cancelLineCut, cutSpan, flipCutSide, putCutPoint, startLineCut } from '../state/lineCut';

const rightClick = rightClickTracker();
import { SnapSettings } from './SnapSettings';
import { useViewRoom } from './viewRoom';
import { rulerScale } from './rulerScale';
import { Rulers, RULER_BOTTOM_PX, RULER_LEFT_PX, rulersFit } from './Rulers';
import { useLengths } from '../state/units';
import { Tap } from './Tap';

export const ART_SHAPE_MIME = 'application/x-charm-studio-artshape';
export const ART_TEXT_MIME = 'application/x-charm-studio-arttext';

/** True when a drag carries something that can become artwork (a palette shape or text, or files). */
export const carriesArtwork = (dt: DataTransfer): boolean => dt.types.includes(ART_SHAPE_MIME) || dt.types.includes(ART_TEXT_MIME) || dt.types.includes(ART_LIBRARY_MIME) || dt.types.includes('Files');

/** What a drop carries: a palette shape, palette text or the first dropped file. */
export function artworkPayload(dt: DataTransfer): ArtworkPayload | null {
  const shape = dt.getData(ART_SHAPE_MIME) as CookieShape;
  if (shape) return { kind: 'shape', shape };
  const text = dt.getData(ART_TEXT_MIME);
  if (text) return { kind: 'text', text };
  const lib = dt.getData(ART_LIBRARY_MIME);
  if (lib) return { kind: 'library', id: lib };
  const file = dt.files[0];
  return file ? { kind: 'picture', file } : null;
}

type Pt = readonly [number, number];
const ringPath = (pts: readonly Pt[], close: boolean) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(4)} ${y.toFixed(4)}`).join('') + (close ? 'Z' : '');
const entityPath = (e: DesignEntity) => (e.kind === 'stroke' ? ringPath(e.path.points.map((q) => q.at), e.path.closed) : [e.outer, ...e.holes].map((c) => ringPath(c.segments.map((s) => s.start), true)).join(''));
const regionPath = (g: ProfileRegion) => [g.outer, ...g.holes].map((r) => ringPath(r as unknown as Pt[], true)).join('');
const area = (b: Box | null) => (b ? (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) : 0);
const centre = (b: Box): XY => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];

function regionsBounds(rs: readonly ProfileRegion[]): Box | null {
  let b: Box | null = null;
  for (const g of rs) {
    for (const [x, y] of g.outer) {
      b = b ? { min: [Math.min(b.min[0], x), Math.min(b.min[1], y)], max: [Math.max(b.max[0], x), Math.max(b.max[1], y)] } : { min: [x, y], max: [x, y] };
    }
  }
  return b;
}

interface View {
  cx: number;
  cy: number;
  /** Screen pixels per millimetre. */
  s: number;
}

type Drag =
  | { kind: 'nodes'; a: XY; b: XY; moved: boolean; piece: string; ids: string[]; anchors: string[] }
  | { kind: 'move'; start: XY; box: Box; dx: number; dy: number; guides: SnapGuides; moved: boolean; pick: { id: string; add: boolean } | null }
  | { kind: 'scale'; box: Box; anchor: XY; from: number; k: number; guides: SnapGuides }
  | { kind: 'rotate'; c: XY; from: number; deg: number }
  | { kind: 'box'; a: XY; b: XY; add: boolean; moved: boolean }
  | { kind: 'point'; id: string; k: number; at: XY; guides: SnapGuides; moved: boolean }
  | { kind: 'cut'; a: XY; b: XY; moved: boolean; pick: { id: string | null; add: boolean } }
  | { kind: 'erase'; pts: XY[] }
  | { kind: 'push'; a: XY; b: XY; moved: boolean; pick: { id: string | null; add: boolean } }
  | { kind: 'pan'; at: [number, number]; view: View };

/** The width the tools at the left edge cover; Fit keeps the picture clear of them. */
const TOOLS_PX = 68;
type Tool = 'points' | 'select' | 'cut' | 'erase' | 'push';

export function ArtworkView() {
  const project = useApp((s) => s.project);
  const selection = useApp((s) => s.selection);
  const stamp = useMemo(() => activeStamp(project, selection), [project, selection]);
  if (!stamp) return <EmptyArtwork stamps={Object.values(project.nodes).filter((n): n is StampNode => n.kind === 'stamp')} />;
  return <ArtworkCanvas key={stamp.id} stamp={stamp} />;
}

/** No picture to show: there is none, or several and none is chosen. The 3D Editor has this view only with a stamp (`shownView.ts`). */
function EmptyArtwork({ stamps }: { stamps: StampNode[] }) {
  const simple = useSimple(), hasStamps = stamps.length > 0;
  if (simple) {
    return (
      <div className="art-view art-empty" data-testid="artwork-view">
        <p className="art-empty-title">{hasStamps ? 'Which picture do you want to edit?' : 'No picture yet'}</p>
        <p className="hint"><Tap>{hasStamps ? 'Click a stamp in the list on the right.' : 'Make a cookie first. Its picture is then edited here.'}</Tap></p>
        {!hasStamps && (
          <div className="button-row">
            <button type="button" className="btn btn-primary" onClick={() => openPage('studio')}><Cookie aria-hidden /> Pick a shape</button>
            <button type="button" className="btn" onClick={() => openPage('picture')}><Image aria-hidden /> Use a picture</button>
            <button type="button" className="btn" onClick={() => openPage('text')}><Type aria-hidden /> Type some words</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="art-view art-empty" data-testid="artwork-view">
      <p className="art-empty-title">Which picture do you want to edit?</p>
      <div className="button-row">
        {stamps.map((s) => <button key={s.id} type="button" className="btn" data-testid="artwork-choose" onClick={() => setSelection([s.id])}>{s.name}</button>)}
      </div>
    </div>
  );
}

function ArtworkCanvas({ stamp }: { stamp: StampNode }) {
  const L = useLengths();
  const d: CookieDesign | undefined = stamp.artwork.design;
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const settings = useApp((s) => s.project.settings);
  const picked = useMemo(() => livePieces(stamp, pieceSel), [stamp, pieceSel]);
  const locked = stamp.locked;
  const lineCut = useWorkspace((s) => s.lineCut);
  const cut = d ? activeLineCut(stamp, lineCut, pieceSel) : null;
  const span = cut && d ? cutSpan(d, cut) : null;
  const cutLine = cut && d ? d.entities.find((e) => e.id === cut.id) : undefined;
  // One line selected: its points are shown and can be dragged (double-click adds or removes one),
  // and it can be cut (K).
  const oneLine = d && picked.length === 1 ? d.entities.find((e) => e.id === picked[0] && e.kind === 'stroke' && !e.locked) : undefined;
  const host = useRef<HTMLDivElement>(null);
  const room = useViewRoom(host);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [view, setView] = useState<View | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  /** The pointer that owns the gesture in progress and the pieces it started on. */
  const rightPress = useRef<Element | null>(null);
  const gesture = useRef<{ pointer: number; ids: string[]; project: unknown } | null>(null);
  /** Select pieces; the stamp itself becomes the selected object, so its properties are shown. */
  /** What the gesture in progress snaps to, and the moved pieces' own path points. */
  const snapTo = useRef<{ scene: SnapScene; own: XY[] } | null>(null);
  const snapPrefs = useWorkspace((s) => s.snap);
  const ruled = useWorkspace((s) => s.rulers) && rulersFit(size);
  const { tip } = useKeyLabels();
  const [chosenTool, setTool] = useState<Tool>('select');
  // Without pieces (an undo can take the split back) and during a line cut there is nothing for the tools to work on.
  const tool: Tool = d && !cut ? chosenTool : 'select';
  const [pointPick, setPointPick] = useState({ piece: '', ids: [] as string[], pinned: [] as string[] });
  const targetId = picked.includes(pointPick.piece) ? pointPick.piece : picked[0];
  const target = tool === 'points' && !locked ? d?.entities.find(e => !e.locked && e.id === targetId) : undefined;
  const allNodes = useMemo(() => target ? pointPaths(target).flatMap((path, ring) =>
    handles(path, pointPick.piece === target.id ? pointPick.pinned : []).map(i => ({ id: path.ids[i]!, at: path.points[i]!, ring, i }))) : [], [target, pointPick]);
  const anchors = allNodes.map(p => p.id);
  // Keep nearby rings legible at Fit. Zoom reveals the other handles. The full
  // anchor set still bounds a drag, so zoom never changes the shape of an edit.
  const nodes = useMemo(() => {
    const cells = new Set<string>();
    const s = (view?.s ?? 1) / 20;
    return allNodes.filter(p => {
      const cell = Math.round(p.at[0] * s) + ',' + Math.round(p.at[1] * s);
      if (cells.has(cell) && !pointPick.ids.includes(p.id)) return false;
      cells.add(cell);
      return true;
    });
  }, [allNodes, view, pointPick]);
  const selected = target?.id === pointPick.piece ? pointPick.ids.filter(id => anchors.includes(id)) : [];
  const selectNodes = (ids: string[]) => {
    if (target) setPointPick({ piece: target.id, ids, pinned: anchors });
  };
  const savePoints = (action: PointAction) => {
    if (!target || !editPoints(stamp.id, target.id, action)) return;
    if (action.kind === 'add') setPointPick({ piece: target.id, ids: [action.id], pinned: [action.id, ...anchors] });
    else selectNodes(action.kind === 'delete' ? [] : action.ids);
  };
  const nodeMove = (g: Extract<Drag, { kind: 'nodes' }>): PointAction => ({
    kind: 'move', ids: g.ids, anchors: g.anchors, dx: g.b[0] - g.a[0], dy: g.b[1] - g.a[1],
  });
  const moving = target && drag?.kind === 'nodes' && drag.moved && drag.piece === target.id ? changePoints(target, nodeMove(drag)) : null;
  const movingPaths = moving && pointPaths(moving);
  /** Cuts through one side of a loop, waiting for a second one; good for the design they were drawn on. */
  const [half, setHalf] = useState<{ design: CookieDesign; cuts: WaitingCuts } | null>(null);
  const waiting: WaitingCuts = tool === 'cut' && half && half.design === d ? half.cuts : {};
  const waitingLines = [...new Set(Object.values(waiting).flat())];
  const pieceBoxes = useMemo(() => (d?.entities ?? []).filter((e) => !e.excluded).flatMap((e) => piecesBounds(d!, [e.id]) ?? []), [d]);
  const ghost = useLines((s) => s.ghost?.stampId === stamp.id);
  const [toolMm, setToolMm] = useState(lastSizes);
  /** The size slider is in use: how large the tool is shows in the middle of the picture. */
  const [sizing, setSizing] = useState(false);
  const eraserMm = toolMm.erase, pushMm = toolMm.push / 2;
  const simple = useSimple();
  /** Cutting and erasing work on pieces, so an artwork that is still one block is split first. */
  const pickTool = (next: Tool) => {
    svg.current?.focus();
    if (next !== 'select' && locked) return;
    cancelLineCut();
    if (next !== 'select' && !d) {
      const r = makePiecesEditable(docStore.project.nodes[stamp.id] as StampNode);
      if (!r.ok) return toast(r.message, 'error');
    }
    showStamp(stamp.id);
    setHalf(null);
    setPointPick({ piece: '', ids: [], pinned: [] });
    setTool(next);
  };
  const choose = (ids: readonly string[], add: boolean) => {
    selectPieces(stamp, ids, add);
    showStamp(stamp.id);
  };
  const setDragBoth = (v: Drag | null) => {
    dragRef.current = v;
    setDrag(v);
  };

  // Everything drawn: design pieces, or the stamp's outlines while it has no editable design yet.
  const all = useMemo<Box | null>(() => (d ? designBounds(d) : regionsBounds([...stamp.artwork.silhouette, ...stamp.artwork.detail])), [d, stamp.artwork]);
  // What Fit shows: the outline and every piece, including pieces moved outside the outline.
  const extent = useMemo<Box | null>(() => {
    const p = d ? piecesBounds(d, d.entities.map((e) => e.id)) : null;
    if (!all || !p) return all ?? p;
    return { min: [Math.min(all.min[0], p.min[0]), Math.min(all.min[1], p.min[1])], max: [Math.max(all.max[0], p.max[0]), Math.max(all.max[1], p.max[1])] };
  }, [d, all]);
  const pieces = useMemo(() => {
    if (!d) return [];
    // Large pieces first, so smaller pieces inside them are drawn (and clicked) on top.
    return d.entities.map((e, i) => ({ e, i, path: entityPath(e), box: piecesBounds(d, [e.id]) })).sort((a, b) => area(b.box) - area(a.box));
  }, [d]);
  const selBox = useMemo(() => (d && picked.length ? piecesBounds(d, picked) : null), [d, picked]);

  useLayoutEffect(() => {
    const el = host.current!;
    const measure = () => setSize([el.clientWidth, el.clientHeight]);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    if (!extent || !size[0] || !size[1]) return;
    const m = 1 - 2 * workspaceDefaults.fitMargin, below = ruled ? RULER_BOTTOM_PX : 0;
    const left = (size[0] > 3 * TOOLS_PX ? TOOLS_PX : 0) + (ruled ? RULER_LEFT_PX : 0);
    const w = Math.max(extent.max[0] - extent.min[0], 1), h = Math.max(extent.max[1] - extent.min[1], 1);
    const s = Math.min(((size[0] - left) * m) / w, ((size[1] - below) * m) / h);
    setView({ cx: (extent.min[0] + extent.max[0]) / 2 - left / 2 / s, cy: (extent.min[1] + extent.max[1]) / 2 - below / 2 / s, s });
  }, [extent, size, ruled]);

  // Fit once the view has a size and something to show; afterwards the user's pan and zoom stay.
  useEffect(() => {
    if (!view) fit();
  }, [view, fit]);

  const toMm = (ev: { clientX: number; clientY: number }): XY => {
    const r = svg.current!.getBoundingClientRect();
    const v = view!;
    return [v.cx + (ev.clientX - r.left - r.width / 2) / v.s, v.cy - (ev.clientY - r.top - r.height / 2) / v.s];
  };
  const toPx = (p: Pt): [number, number] => [size[0] / 2 + (p[0] - view!.cx) * view!.s, size[1] / 2 - (p[1] - view!.cy) * view!.s];

  useEffect(() => {
    const el = host.current!;
    const onWheel = (ev: WheelEvent) => {
      if (!ev.ctrlKey && !ev.metaKey && (ev.target as Element).closest('.art-tools')) return;
      ev.preventDefault();
      const rect = svg.current!.getBoundingClientRect();
      const dx = ev.clientX - rect.left - rect.width / 2;
      const dy = ev.clientY - rect.top - rect.height / 2;
      setView(previous => {
        if (!previous) return previous;
        const [lo, hi] = workspaceDefaults.zoomRangePxPerMm;
        const s = Math.min(hi, Math.max(lo, previous.s * Math.exp(-ev.deltaY * 0.0015)));
        // Keep the artwork point under the cursor fixed across rapid wheel events.
        const delta = 1 / previous.s - 1 / s;
        return { s, cx: previous.cx + dx * delta, cy: previous.cy - dy * delta };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /** Collect what a gesture on `ids` can snap to: the pieces that stay put, built ones only, and the outline. */
  const aimAt = (ids: readonly string[]) => {
    const rest = pieces.filter((p) => p.box && !ids.includes(p.e.id) && !p.e.excluded);
    snapTo.current = {
      scene: { boxes: rest.map((p) => p.box!), frame: d?.outline?.length ? all : null, points: sortPoints(rest.flatMap((p) => entityFeatures(p.e))), outline: d?.outline?.map((c) => c.segments.map((s) => s.start)) ?? [] },
      own: pieces.filter((p) => ids.includes(p.e.id)).flatMap((p) => entityFeatures(p.e)),
    };
  };
  const snapOptions = (ev: { altKey: boolean }, last: SnapGuides): SnapOptions => ({
    held: last.held ?? NOTHING_HELD,
    kinds: snapPrefs, insetMm: snapPrefs.insetMm, gridMm: settings.snapEnabled ? settings.snapMm : null, toleranceMm: workspaceDefaults.guideSnapPx / view!.s, off: ev.altKey,
  });

  const pieceAt = (ev: React.PointerEvent): string | null => (ev.target as Element).getAttribute?.('data-piece');

  /** Drop the gesture in progress without changing the document. */
  const endGesture = () => {
    const own = gesture.current;
    gesture.current = null;
    snapTo.current = null;
    setDragBoth(null);
    if (own && svg.current?.hasPointerCapture(own.pointer)) svg.current.releasePointerCapture(own.pointer);
  };
  /** The fingers on the view, from its middle in pixels. Two of them move and zoom it; what the first one began is then given up. */
  const fingers = useRef(new Map<number, Dot>()), pinch = useRef<{ ids: readonly [number, number]; from: readonly [Dot, Dot]; view: View } | null>(null);
  /** What the press of the first finger chose, to take back, and what it does once it is lifted without a second one. */
  const press = useRef<{ takeBack: () => void; at: Dot; act?: () => void } | null>(null);
  const fromMiddle = (ev: React.PointerEvent): Dot => { const r = svg.current!.getBoundingClientRect(); return [ev.clientX - r.left - r.width / 2, ev.clientY - r.top - r.height / 2]; };
  /** A change that a mouse makes with its press. A finger makes it when it is lifted: until then it can be the first of two. */
  const onPress = (ev: React.PointerEvent, act: () => void) => {
    if (ev.pointerType !== 'touch' || !press.current) return act();
    press.current.act = act;
    svg.current!.setPointerCapture(ev.pointerId); // where it is lifted counts, wherever that is
  };
  /** True when the press is taken care of: it is a second finger. */
  const fingerDown = (ev: React.PointerEvent): boolean => {
    const down = fingers.current;
    if (ev.isPrimary) { down.clear(); pinch.current = null; }
    // A hand on the glass while a mouse or a pen is at work.
    if (gesture.current && !down.has(gesture.current.pointer)) return true;
    down.set(ev.pointerId, fromMiddle(ev));
    if (down.size === 1) {
      const pieceSel = useWorkspace.getState().pieceSel, points = pointPick;
      press.current = { at: fromMiddle(ev), takeBack: () => { useWorkspace.setState({ pieceSel }); setPointPick(points); } };
      return false;
    }
    if (dragRef.current) endGesture();
    for (const finger of down.keys()) svg.current!.setPointerCapture(finger);
    press.current?.takeBack();
    press.current = null;
    const [a, b] = [...down];
    if (!pinch.current && a && b && view) pinch.current = { ids: [a[0], b[0]], from: [a[1], b[1]], view };
    return true;
  };
  const fingerMove = (ev: React.PointerEvent) => {
    const down = fingers.current, p = pinch.current;
    if (!down.has(ev.pointerId)) return;
    down.set(ev.pointerId, fromMiddle(ev));
    if (p?.ids.includes(ev.pointerId)) setView(twoFingers(p.view, p.from, [down.get(p.ids[0])!, down.get(p.ids[1])!], workspaceDefaults.zoomRangePxPerMm));
  };
  const fingerUp = (ev: React.PointerEvent) => {
    fingers.current.delete(ev.pointerId);
    if (pinch.current?.ids.includes(ev.pointerId)) pinch.current = null;
  };
  /** True when the document changed under an edit gesture (undo, another panel): it is abandoned. */
  const stale = (g: Drag) => g.kind !== 'pan' && g.kind !== 'box' && gesture.current?.project !== docStore.project;
  /** Cancellation or capture loss ends the gesture only when it comes from the pointer that owns it. */
  const dropPointer = (ev: React.PointerEvent) => {
    if (dragRef.current && gesture.current?.pointer === ev.pointerId) endGesture();
  };

  // Right click (not a right drag, which pans): the actions for the piece under the pointer, or
  // for the view on empty space. A piece that was not selected becomes the selection first.
  const onMenu = (ev: React.MouseEvent) => {
    ev.preventDefault();
    if (!stamp || !d) return;
    const at = { clientX: ev.clientX, clientY: ev.clientY };
    // What was pressed, not what lies under the menu event: that one comes in whole pixels, which
    // can fall just beside a thin line or the edge of a piece.
    const press = rightPress.current;
    rightPress.current = null;
    rightClick.open(at, () => menuAt(at, press?.isConnected ? press : document.elementFromPoint(at.clientX, at.clientY)));
  };
  const menuAt = (ev: { clientX: number; clientY: number }, under: Element | null) => {
    if (!stamp || !d) return;
    // A point handle of the selected line belongs to that line.
    const id = under?.getAttribute('data-piece') ?? (under?.hasAttribute('data-point') && oneLine ? oneLine.id : null);
    const ids = id && !picked.includes(id) ? [id] : id ? picked : [];
    if (id && !picked.includes(id)) choose([id], false);
    const es = d.entities.filter((e) => ids.includes(e.id));
    const holes = es.some((e) => e.kind !== 'stroke' && (e.holes?.length ?? 0) > 0);
    const hidden = es.length > 0 && es.every((e) => e.excluded);
    const n = ids.length;
    const can = { ...groupChoices(d, ids), ungroup: canUngroup(d, ids) !== 'no' };
    const together = [
      can.group && { label: 'Group', icon: Group, keys: keyLabel('group'), disabled: locked, testId: 'menu-group', run: () => void groupChosen(stamp.id, ids) },
      can.ungroup && { label: 'Ungroup', icon: Ungroup, keys: keyLabel('ungroup'), disabled: locked, testId: 'menu-ungroup', run: () => void ungroup(stamp.id, ids) },
      can.merge && { label: 'Merge into one piece', icon: SquaresUnite, disabled: locked, testId: 'menu-merge', run: () => void mergePieces(stamp.id, ids) },
    ];
    const all = { label: 'Select all pieces', icon: BoxSelect, keys: keyLabel('selectAll'), testId: 'menu-select-all', run: () => choose(d.entities.map((e) => e.id), false) };
    if (simple) {
      showMenu(ev.clientX, ev.clientY, n ? 'Piece of the picture' : 'Picture', n ? [
        { label: 'Copy', icon: Copy, keys: keyLabel('duplicate'), disabled: locked, testId: 'menu-duplicate', run: () => void copyPieces(stamp.id, ids) },
        holes && { label: 'Fill in the middle', icon: PaintBucket, disabled: locked, testId: 'menu-solid', run: () => void solidPieces(stamp.id, ids) },
        ...together,
        { label: hidden ? 'Show on the stamp' : 'Hide from the stamp', icon: hidden ? Eye : EyeOff, disabled: locked, testId: 'menu-hide', run: () => void setPiecesHidden(stamp.id, ids, !hidden) },
        'separator',
        { label: n > 1 ? `Delete ${n} pieces` : 'Delete', icon: Trash2, keys: keyLabel('delete'), danger: true, disabled: locked, testId: 'menu-delete', run: () => void removePieces(stamp.id, ids) },
      ] : [
        { label: 'Add something', icon: Plus, disabled: locked, testId: 'menu-add', run: openAddPanel },
        all,
        { label: 'Show the whole picture', icon: Maximize, keys: keyLabel('fit'), testId: 'menu-fit', run: fit },
      ]);
      return;
    }
    showMenu(ev.clientX, ev.clientY, n ? 'Artwork piece' : 'Artwork view', n ? [
      { label: 'Copy', icon: Copy, keys: keyLabel('duplicate'), disabled: locked, testId: 'menu-duplicate', run: () => void copyPieces(stamp.id, ids) },
      holes && { label: 'Fill in the middle', icon: PaintBucket, disabled: locked, testId: 'menu-solid', run: () => void solidPieces(stamp.id, ids) },
      n === 1 && es[0]?.kind === 'stroke' && { label: 'Delete part of the line', icon: Scissors, keys: keyLabel('cutLine'), disabled: locked, testId: 'menu-cut-line', run: () => lineCutOf(ids[0]!) },
      n === 1 && es[0]?.kind === 'stroke' && { label: 'Split line here', icon: SquareSplitHorizontal, disabled: locked, testId: 'menu-split-line', run: () => { const made = splitLineAt(stamp.id, ids[0]!, toMm(ev)); if (made.length) choose(made, false); } },
      ...together,
      { label: hidden ? 'Build again' : 'Leave out of the stamp', icon: hidden ? Eye : EyeOff, disabled: locked, testId: 'menu-hide', run: () => void setPiecesHidden(stamp.id, ids, !hidden) },
      'separator',
      all,
      { label: 'Show the whole picture', icon: Maximize, keys: keyLabel('fit'), run: fit },
      'separator',
      { label: n > 1 ? `Delete ${n} pieces` : 'Delete', icon: Trash2, keys: keyLabel('delete'), danger: true, disabled: locked, testId: 'menu-delete', run: () => void removePieces(stamp.id, ids) },
    ] : [
      all,
      { label: 'Show the whole picture', icon: Maximize, keys: keyLabel('fit'), testId: 'menu-fit', run: fit },
    ]);
  };

  const onPointerDown = (ev: React.PointerEvent) => {
    if (ev.pointerType === 'touch' && fingerDown(ev)) return;
    // One gesture at a time: a second pointer never takes over a drag in progress.
    if (!view || dragRef.current || ev.button > 2) return;
    rightClick.down(ev);
    if (ev.button === 2) rightPress.current = ev.target as Element;
    svg.current!.focus();
    svg.current!.setPointerCapture(ev.pointerId);
    gesture.current = { pointer: ev.pointerId, ids: picked, project: docStore.project };
    if (ev.button === 1 || ev.button === 2) return setDragBoth({ kind: 'pan', at: [ev.clientX, ev.clientY], view });
    if (ev.button !== 0) return;
    const at = toMm(ev);
    if (cut && d) {
      // Cutting: a click picks a point on the line (snapped onto it); a click far from it does nothing.
      endGesture();
      const reach = (cutLine?.kind === 'stroke' ? cutLine.widthMm / 2 : 0) + workspaceDefaults.guideSnapPx * 2 / view.s;
      onPress(ev, () => { if (!locked && !putCutPoint(d, cut, at, undefined, reach)) toast('Click on the line to pick a point.', 'info'); });
      return;
    }
    const add = ev.shiftKey || ev.ctrlKey || ev.metaKey;
    if (d && tool === 'points') {
      // Resolve overlapping touch targets by distance, independent of SVG paint order.
      const reach = ev.pointerType === 'mouse' ? 8 : 22;
      const near = nodes.map(p => ({ ...p, distance: Math.hypot(at[0] - p.at[0], at[1] - p.at[1]) * view.s }))
        .filter(p => p.distance <= reach).sort((a, b) => a.distance - b.distance)[0];
      if (target && near) {
        const ids = add ? selected.includes(near.id) ? selected.filter(id => id !== near.id) : [...selected, near.id]
          : selected.includes(near.id) ? selected : [near.id];
        selectNodes(ids);
        if (!ids.includes(near.id)) return endGesture();
        return setDragBoth({ kind: 'nodes', piece: target.id, ids, anchors, a: at, b: at, moved: false });
      }
      endGesture();
      if (target) {
        const hit = pointPaths(target).map((path, ring) => ({ ...nearestOnPath(path, at), ring }))
          .sort((a, b) => a.distance - b.distance)[0]!;
        if (hit.distance * view.s <= reach) {
          // A point without a handle is meant as well when the click is just beside it: a second one on the same spot would fold the outline.
          const path = pointPaths(target)[hit.ring]!, ends = [hit.pos.seg, (hit.pos.seg + 1) % path.ids.length].map((i) => ({ i, px: Math.hypot(hit.point[0] - path.points[i]![0], hit.point[1] - path.points[i]![1]) * view.s }));
          const end = ends[1]!.px < ends[0]!.px ? ends[1]! : ends[0]!;
          if (end.px <= reach / 2) {
            const id = path.ids[end.i]!;
            setPointPick({ piece: target.id, ids: [id], pinned: [id, ...anchors] });
            return;
          }
          return onPress(ev, () => savePoints({ kind: 'add', ring: hit.ring, after: hit.pos.seg, at: [hit.point[0], hit.point[1]], id: newId('p') }));
        }
      }
      const id = pieceAt(ev);
      if (id && d.entities.find(e => e.id === id)?.locked) return toast('Unlock this piece to change its points.', 'info');
      setPointPick({ piece: id ?? '', ids: [], pinned: [] });
      return choose(id ? [id] : [], false);
    }
    if (d && tool === 'cut') return setDragBoth({ kind: 'cut', a: at, b: at, moved: false, pick: { id: pieceAt(ev), add } });
    if (d && tool === 'erase') return setDragBoth({ kind: 'erase', pts: [at] });
    if (d && tool === 'push') return setDragBoth({ kind: 'push', a: at, b: at, moved: false, pick: { id: pieceAt(ev), add } });
    const point = (ev.target as Element).getAttribute?.('data-point');
    if (point !== null && point !== undefined && oneLine && !locked) {
      aimAt([oneLine.id]);
      // A line point also lines up with the points before and after it, for level and upright parts.
      if (oneLine.kind === 'stroke') {
        const p = oneLine.path.points, k = Number(point), n = p.length;
        const beside = [k - 1, k + 1].map((i) => (oneLine.path.closed ? (i + n) % n : i)).filter((i) => i >= 0 && i < n && i !== k).map((i): Box => ({ min: p[i]!.at, max: p[i]!.at }));
        snapTo.current!.scene = { ...snapTo.current!.scene, boxes: [...snapTo.current!.scene.boxes, ...beside] };
      }
      return setDragBoth({ kind: 'point', id: oneLine.id, k: Number(point), at, guides: NO_GUIDES, moved: false });
    }
    const handle = (ev.target as Element).getAttribute?.('data-handle');
    if (handle && selBox && !locked) {
      const c = centre(selBox);
      if (handle === 'rotate') return setDragBoth({ kind: 'rotate', c, from: Math.atan2(at[1] - c[1], at[0] - c[0]), deg: 0 });
      // The corner opposite the grabbed one stays put.
      const anchor: XY = [handle.includes('w') ? selBox.max[0] : selBox.min[0], handle.includes('s') ? selBox.max[1] : selBox.min[1]];
      aimAt(picked);
      return setDragBoth({ kind: 'scale', box: selBox, anchor, from: Math.hypot(at[0] - anchor[0], at[1] - anchor[1]), k: 1, guides: NO_GUIDES });
    }
    const id = d ? pieceAt(ev) : null;
    if (!id || !d) return setDragBoth({ kind: 'box', a: at, b: at, add, moved: false });
    // A press on an unselected piece selects it now; on a selected one the choice waits for release,
    // so a group can be dragged without first collapsing the selection to one piece.
    const already = picked.includes(id);
    if (!already) choose([id], add);
    const ids = already ? picked : livePieces(stamp, useWorkspace.getState().pieceSel);
    const box = piecesBounds(d, ids);
    if (!box) return;
    // Selecting on the press does not change the document, so the gesture's revision still holds.
    gesture.current = { pointer: ev.pointerId, ids, project: docStore.project };
    aimAt(ids);
    setDragBoth({ kind: 'move', start: at, box, dx: 0, dy: 0, guides: NO_GUIDES, moved: false, pick: already ? { id, add } : null });
  };

  const onPointerMove = (ev: React.PointerEvent) => {
    if (!view) return;
    fingerMove(ev);
    const at = toMm(ev);
    useWorkspace.setState({ cursorMm: at });
    const g = dragRef.current;
    if (!g || gesture.current?.pointer !== ev.pointerId) return;
    if (stale(g)) return endGesture();
    if (g.kind === 'pan') return setView({ ...g.view, cx: g.view.cx - (ev.clientX - g.at[0]) / g.view.s, cy: g.view.cy + (ev.clientY - g.at[1]) / g.view.s });
    if (g.kind === 'box') return setDragBoth({ ...g, b: at, moved: g.moved || Math.hypot(at[0] - g.a[0], at[1] - g.a[1]) * view.s > workspaceDefaults.dragStartPx });
    if (g.kind === 'cut') {
      const dx = at[0] - g.a[0], dy = at[1] - g.a[1], len = Math.hypot(dx, dy);
      const step = (workspaceDefaults.rotateStepDeg * Math.PI) / 180, angle = Math.round(Math.atan2(dy, dx) / step) * step;
      const b: XY = ev.shiftKey ? [g.a[0] + len * Math.cos(angle), g.a[1] + len * Math.sin(angle)] : at;
      return setDragBoth({ ...g, b, moved: g.moved || len * view.s > workspaceDefaults.dragStartPx });
    }
    if (g.kind === 'push' || g.kind === 'nodes') return setDragBoth({ ...g, b: at, moved: g.moved || Math.hypot(at[0] - g.a[0], at[1] - g.a[1]) * view.s > workspaceDefaults.dragStartPx });
    if (g.kind === 'erase') {
      const last = g.pts[g.pts.length - 1]!;
      if (Math.hypot(at[0] - last[0], at[1] - last[1]) > eraserMm / 10) setDragBoth({ ...g, pts: [...g.pts, at] });
      return;
    }
    if (g.kind === 'rotate') {
      let deg = ((Math.atan2(at[1] - g.c[1], at[0] - g.c[0]) - g.from) * 180) / Math.PI;
      if (ev.shiftKey) deg = Math.round(deg / workspaceDefaults.rotateStepDeg) * workspaceDefaults.rotateStepDeg;
      return setDragBoth({ ...g, deg });
    }
    if (g.kind === 'scale') {
      const raw = g.from > 0 ? Math.max(0.01, Math.hypot(at[0] - g.anchor[0], at[1] - g.anchor[1]) / g.from) : 1;
      const { k, ...guides } = snapScale(g.box, g.anchor, raw, snapTo.current!.scene, snapOptions(ev, g.guides));
      return setDragBoth({ ...g, k, guides });
    }
    if (g.kind === 'point') {
      // Snaps like a piece with no size; spacing and the outline margin are about whole pieces.
      const o = snapOptions(ev, g.guides);
      const { dx, dy, ...guides } = snapMove({ min: at, max: at }, [], 0, 0, snapTo.current!.scene, { ...o, kinds: { ...o.kinds, spacing: false, inset: false } });
      const q: XY = [at[0] + dx, at[1] + dy];
      const e = d?.entities.find((x) => x.id === g.id);
      const from = e?.kind === 'stroke' ? e.path.points[g.k]?.at : undefined;
      const moved = g.moved || (!!from && Math.hypot(at[0] - from[0], at[1] - from[1]) * view.s > workspaceDefaults.dragStartPx);
      return setDragBoth({ ...g, at: q, guides, moved });
    }
    if (locked || !d) return;
    const rawX = at[0] - g.start[0], rawY = at[1] - g.start[1];
    const moved = g.moved || Math.hypot(rawX, rawY) * view.s > workspaceDefaults.dragStartPx;
    if (!moved) return;
    const { dx, dy, ...guides } = snapMove(g.box, snapTo.current!.own, rawX, rawY, snapTo.current!.scene, snapOptions(ev, g.guides));
    setDragBoth({ ...g, dx, dy, guides, moved });
  };

  const onPointerUp = (ev: React.PointerEvent) => {
    const first = fingers.current.has(ev.pointerId) ? press.current : null;
    if (first) press.current = null;
    fingerUp(ev);
    // Not when the finger went somewhere else first.
    if (first?.act && Math.hypot(fromMiddle(ev)[0] - first.at[0], fromMiddle(ev)[1] - first.at[1]) <= workspaceDefaults.tapPx) return first.act();
    const g = dragRef.current;
    const own = gesture.current;
    if (!g || !own || own.pointer !== ev.pointerId) return;
    const old = stale(g);
    endGesture();
    if (g.kind === 'pan' || old) return;
    if (g.kind === 'nodes') {
      if (g.moved && target?.id === g.piece && (g.a[0] !== g.b[0] || g.a[1] !== g.b[1])) savePoints(nodeMove(g));
      return;
    }
    if (g.kind === 'point') {
      if (g.moved) moveLinePoint(stamp.id, g.id, g.k, g.at);
      return;
    }
    if (g.kind === 'erase') return void erasePicture(stamp.id, g.pts, eraserMm);
    if (g.kind === 'push' && g.moved) return void pushPicture(stamp.id, { from: g.a, to: g.b, radius: pushMm });
    if (g.kind === 'cut' || g.kind === 'push') {
      if (g.kind === 'cut' && g.moved && d) {
        const line: CutLine = [g.a, g.b];
        const did = slicePicture(stamp.id, line, waiting);
        if (did === 'done') setHalf(null);
        else if (did !== 'nothing') setHalf({ design: d, cuts: { ...waiting, ...Object.fromEntries(did.loops.map((id) => [id, [...(waiting[id] ?? []), line]])) } });
      }
      else if (g.pick.id) choose([g.pick.id], g.pick.add);
      else if (!g.pick.add) clearPieces();
      return;
    }
    // Move, resize and rotate act on the pieces the gesture started on, whatever is selected now.
    const ids = g.kind === 'box' ? livePieces(stamp, useWorkspace.getState().pieceSel) : own.ids;
    if (g.kind === 'move') {
      if (g.moved) movePieces(stamp.id, ids, g.dx, g.dy);
      else if (g.pick) choose([g.pick.id], g.pick.add);
    } else if (g.kind === 'scale') scalePieces(stamp.id, ids, g.k, g.anchor);
    else if (g.kind === 'rotate') rotatePieces(stamp.id, ids, g.deg);
    else if (!g.moved) {
      if (!g.add) clearPieces();
    } else if (d) {
      const box: Box = { min: [Math.min(g.a[0], g.b[0]), Math.min(g.a[1], g.b[1])], max: [Math.max(g.a[0], g.b[0]), Math.max(g.a[1], g.b[1])] };
      // The box selects the pieces that lie wholly inside it, so details inside a large outline can
      // be picked without the outline around them.
      const hit = pieces.filter((p) => p.box && p.box.min[0] >= box.min[0] && p.box.min[1] >= box.min[1] && p.box.max[0] <= box.max[0] && p.box.max[1] <= box.max[1]).map((p) => p.e.id);
      if (hit.length) choose(g.add ? [...new Set([...ids, ...hit])] : hit, false);
      else if (!g.add) clearPieces();
    }
  };

  const onDoubleClick = (ev: React.MouseEvent) => {
    if (!oneLine || locked || tool !== 'select') return;
    // The view captures the pointer on every press, so the event's target is the canvas: find what
    // is under the pointer instead.
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    const point = under?.getAttribute('data-point');
    if (point !== null && point !== undefined) return void removeLinePoint(stamp.id, oneLine.id, Number(point));
    if (under?.getAttribute('data-piece') === oneLine.id) addLinePoint(stamp.id, oneLine.id, toMm(ev));
  };

  const lineCutOf = (id: string) => {
    setTool('select');
    startLineCut(stamp.id, id);
  };

  const onKeyDown = (ev: React.KeyboardEvent) => {
    const k = ev.key.toLowerCase();
    const ctrl = ev.ctrlKey || ev.metaKey;
    // While a drag is in progress no command runs; Escape abandons the drag.
    if (dragRef.current) {
      if (k === 'escape') endGesture();
      ev.stopPropagation();
      ev.preventDefault();
      return;
    }
    // Undo, redo, save, open, the view keys and help belong to the application.
    // V (hold to peek at every overlay) passes through as well.
    if (ctrl ? ['z', 'y', 's', 'o'].includes(k) : ['1', '2', '3', '?', 'v'].includes(k)) return;
    // Every other key stays in the artwork editor, with or without a selection: the 3D object
    // shortcuts (Delete, arrows, H, S, D...) never reach the stamp from here.
    ev.stopPropagation();
    let handled = true;
    if (cut && d && !ctrl) {
      if (k === 'escape') cancelLineCut();
      else if ((k === 'enter' || k === 'delete' || k === 'backspace') && span && !locked) void applyLineCut(stamp, cut);
      else if (k === 'o' && cutLine?.kind === 'stroke' && cutLine.path.closed) flipCutSide(cut);
      else if (k === 'f' || k === 'home') fit();
      // Other keys do nothing while cutting, so the line is not moved or deleted by accident.
      ev.preventDefault();
      return;
    }
    if (tool === 'points' && d) {
      const focus = (ev.target as Element).getAttribute('data-node');
      const ids = focus && !selected.includes(focus) ? [focus] : selected;
      const step = ev.shiftKey ? 1 : 0.1;
      const arrows: Record<string, XY> = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, step], arrowdown: [0, -step] };
      const delta = arrows[k];
      if (focus && (k === 'enter' || k === ' ')) selectNodes(ev.shiftKey ? [...new Set([...selected, focus])] : [focus]);
      else if (k === 'delete' || k === 'backspace') {
        if (ids.length) { svg.current?.focus(); savePoints({ kind: 'delete', ids }); }
      } else if (delta) {
        if (ids.length) savePoints({ kind: 'move', ids, anchors, dx: delta[0], dy: delta[1] });
      } else if (k === 'insert' && target && ids.length) {
        const node = allNodes.find(p => p.id === ids[0])!;
        const path = pointPaths(target)[node.ring]!;
        const after = !path.closed && node.i === path.points.length - 1 ? node.i - 1 : node.i;
        const a = path.points[after]!, b = path.points[(after + 1) % path.points.length]!;
        svg.current?.focus();
        savePoints({ kind: 'add', ring: node.ring, after, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], id: newId('p') });
      } else if (k === ']' || k === '[') {
        const choices = d.entities.filter(e => !e.locked);
        const index = choices.findIndex(e => e.id === target?.id);
        const next = choices[(Math.max(0, index) + (index < 0 ? 0 : k === ']' ? 1 : -1) + choices.length) % choices.length];
        if (next) { svg.current?.focus(); choose([next.id], false); setPointPick({ piece: next.id, ids: [], pinned: [] }); }
      } else if (k === 'escape') pickTool('select');
      else if (k === 'f') fit();
      else return;
      ev.preventDefault();
      return;
    }
    if (k === 'k' && !ctrl && oneLine && !locked) lineCutOf(oneLine.id);
    else if (k === 'c' && !ctrl) pickTool(tool === 'cut' ? 'select' : 'cut');
    else if (k === 'e' && !ctrl) pickTool(tool === 'erase' ? 'select' : 'erase');
    else if (k === 'p' && !ctrl) pickTool(tool === 'push' ? 'select' : 'push');
    else if (k === 'escape' && waitingLines.length) setHalf(null);
    else if (k === 'escape' && tool !== 'select') setTool('select');
    else if (k === 'f' || k === 'home') fit();
    else if (d && ctrl && k === 'a') choose(d.entities.map((e) => e.id), false);
    else handled = pieceKey(ev) || ['delete', 'backspace', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k) || (ctrl && (k === 'd' || k === 'g'));
    if (handled) ev.preventDefault();
  };

  const onDrop = (ev: React.DragEvent) => {
    const what = artworkPayload(ev.dataTransfer);
    if (!what || !view) return;
    ev.preventDefault();
    void dropAt(ev, '2d', what);
    svg.current?.focus();
  };

  // ---- drawing
  /** What a push has bent so far, drawn in place of the pieces themselves: the same pieces the release will change. */
  const pushed = useMemo(() => {
    if (drag?.kind !== 'push' || !drag.moved || !d) return null;
    const push = { from: drag.a, to: drag.b, radius: pushMm };
    const hit = pushedPieces(d, push, picked.length ? picked : undefined, () => '');
    return new Map(hit.pieces.map((e) => [e.id, entityPath(e)]));
  }, [drag, d, picked, pushMm]);
  const v = view;
  const v0 = view;
  const scale = useMemo(() => rulerScale(v?.s ?? 1, L.unit), [v?.s, L.unit]);
  const { step, every } = scale;
  const grid = useMemo(() => {
    if (!v || !size[0]) return { minor: '', major: '' };
    const x0 = v.cx - size[0] / 2 / v.s, x1 = v.cx + size[0] / 2 / v.s, y0 = v.cy - size[1] / 2 / v.s, y1 = v.cy + size[1] / 2 / v.s;
    let minor = '', major = '';
    for (let i = Math.ceil(x0 / step); i * step <= x1; i++) {
      const seg = `M${i * step} ${y0}V${y1}`;
      if (i % every === 0) major += seg;
      else minor += seg;
    }
    for (let j = Math.ceil(y0 / step); j * step <= y1; j++) {
      const seg = `M${x0} ${j * step}H${x1}`;
      if (j % every === 0) major += seg;
      else minor += seg;
    }
    return { minor, major };
  }, [v, size, step, every]);

  const preview = drag && (drag.kind === 'move' || drag.kind === 'scale' || drag.kind === 'rotate') ? drag : null;
  const guides = drag?.kind === 'move' || drag?.kind === 'scale' || drag?.kind === 'point' ? drag.guides : null;
  const previewTransform = !preview
    ? undefined
    : preview.kind === 'move'
      ? `translate(${preview.dx} ${preview.dy})`
      : preview.kind === 'scale'
        ? `translate(${preview.anchor[0]} ${preview.anchor[1]}) scale(${preview.k}) translate(${-preview.anchor[0]} ${-preview.anchor[1]})`
        : `rotate(${preview.deg} ${preview.c[0]} ${preview.c[1]})`;
  // The selection frame follows a move or resize live; while rotating it stays hidden.
  const liveBox: Box | null = !selBox
    ? null
    : preview?.kind === 'move'
      ? { min: [selBox.min[0] + preview.dx, selBox.min[1] + preview.dy], max: [selBox.max[0] + preview.dx, selBox.max[1] + preview.dy] }
      : preview?.kind === 'scale'
        ? {
            min: [preview.anchor[0] + (selBox.min[0] - preview.anchor[0]) * preview.k, preview.anchor[1] + (selBox.min[1] - preview.anchor[1]) * preview.k],
            max: [preview.anchor[0] + (selBox.max[0] - preview.anchor[0]) * preview.k, preview.anchor[1] + (selBox.max[1] - preview.anchor[1]) * preview.k],
          }
        : preview?.kind === 'rotate'
          ? null
          : selBox;
  const frame = v && liveBox ? { a: toPx([liveBox.min[0], liveBox.max[1]]), b: toPx([liveBox.max[0], liveBox.min[1]]) } : null;
  const first = d && picked.length ? d.entities.find((e) => e.id === picked[0]) : undefined;
  const anyHoles = !!d && picked.some((id) => {
    const e = d.entities.find((x) => x.id === id);
    return !!e && e.kind !== 'stroke' && e.holes.length > 0;
  });
  const inset = 8 + (ruled ? RULER_LEFT_PX : 0);
  const contextTop = !frame ? 0 : frame.a[1] - 74 > 40 ? frame.a[1] - 74 : Math.min(size[1] - 44 - (ruled ? RULER_BOTTOM_PX : 0), frame.b[1] + 26);
  // Prefer the outside of the picture so the bar leaves neighbouring pieces available for Shift-click.
  const contextWidth = simple && !cut ? 224 : 300;
  // Clear of the tools at the left, and of the properties, which have the same buttons.
  const contextLeft = Math.max(inset, room?.left ?? 0), contextRight = Math.min(size[0] - 8, room?.right ?? Infinity);
  const contextFits = !room || contextRight - contextLeft >= contextWidth || !document.querySelector('.props-window');
  // The box with the sliders goes where it hides least of the chosen pieces and of the others, so that they can still be clicked, and not far off.
  const sliderAt = ((): [number, number] => {
    if (!frame) return [0, 0];
    const left = room?.left ?? inset, right = Math.min(size[0] - 8, room?.right ?? Infinity), top = room?.top ?? 44, bottom = size[1] - SLIDERS_ABOVE, w = SLIDERS_WIDE, h = SLIDERS_ABOVE - 6;
    const px = (b: { min: readonly number[]; max: readonly number[] }) => { const p = toPx([b.min[0]!, b.max[1]!]), q = toPx([b.max[0]!, b.min[1]!]); return [p[0], p[1], q[0], q[1]]; };
    const others = pieceBoxes.map(px), mine = [frame.a[0], frame.a[1] - 24, frame.b[0], frame.b[1] + 20], bar = [contextLeft, contextTop - 4, contextLeft + contextWidth, contextTop + 40];
    bar[0] = Math.min(Math.max(contextLeft, (frame.a[0] + frame.b[0]) / 2 - contextWidth / 2), Math.max(contextLeft, contextRight - contextWidth));
    bar[2] = bar[0]! + contextWidth;
    const mx = (frame.a[0] + frame.b[0]) / 2 - w / 2, my = (frame.a[1] + frame.b[1] - h) / 2;
    const spots = [[mx, contextTop - h - 4], [mx, frame.a[1] - 24 - h], [mx, frame.b[1] + 22], [mx, contextTop + 42], [frame.b[0] + 14, my], [frame.a[0] - 14 - w, my], [left, top], [right - w, top], [left, bottom], [right - w, bottom], [left, my], [right - w, my]]
      .map(([x, y]) => [Math.min(Math.max(left, x!), right - w), Math.min(Math.max(top, y!), bottom)] as const);
    const over = (x: number, y: number, b: readonly number[]) => Math.max(0, Math.min(x + w, b[2]!) - Math.max(x, b[0]!)) * Math.max(0, Math.min(y + h, b[3]!) - Math.max(y, b[1]!));
    const cost = ([x, y]: readonly [number, number]) => 4 * over(x, y, mine) + 8 * over(x, y, bar) + others.reduce((m, b) => { const o = over(x, y, b); return m + (o ? 20_000 + o : 0); }, 0) + 25 * Math.hypot(x - mx, y - my);
    const best = spots.reduce((m, q) => (cost(q) < cost(m) ? q : m));
    return [best[0] + w / 2, best[1]];
  })();
  const allHidden = !!d && picked.length > 0 && picked.every((id) => d.entities.find((e) => e.id === id)?.excluded);

  const sized = d && (tool === 'erase' || tool === 'push') && (
    <div className="art-tip sized" data-testid="artwork-tip">
      <ToolSize key={tool} tool={tool} mm={toolMm[tool]} onSize={(mm) => setToolMm((was) => ({ ...was, [tool]: mm }))} onHold={setSizing} onDone={() => svg.current?.focus()} />
      {picked.length > 0 && <span>{picked.length > 1 ? 'Only the chosen pieces' : 'Only the chosen piece'}</span>}
      <span className="sr-only">{tool === 'push' ? 'Drag an edge or a line to bend it.' : 'Drag over what you want to rub out.'}</span>
    </div>
  );
  return (
    <div className={`art-view${ruled ? ' ruled' : ''}`} ref={host} data-testid="artwork-view" onDragOver={(e) => { if (carriesArtwork(e.dataTransfer)) { e.preventDefault(); dragTo(e, '2d'); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) dragEnd(); }} onDrop={onDrop} onContextMenu={onMenu} onKeyDown={onKeyDown}>
      <style>{'.art-canvas .art-piece[data-piece]:hover { fill: var(--accent); filter: brightness(1.25); } .art-canvas .art-piece.line[data-piece]:hover { fill: none; stroke: var(--accent); }'}</style>
      <svg
        ref={svg}
        className={`art-canvas${drag?.kind === 'pan' ? ' panning' : ''}${cut || tool !== 'select' ? ' cutting' : ''}`}
        width={size[0]}
        height={size[1]}
        tabIndex={0}
        role="application"
        aria-label={`${simple ? 'Picture' : '2D artwork'} of ${stamp.name}: click a piece to select it, drag to move it`}
        data-testid="artwork-canvas"
        data-view={v0 ? `${v0.cx} ${v0.cy} ${v0.s}` : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={onDoubleClick}
        onPointerCancel={(ev) => { if (fingers.current.has(ev.pointerId)) press.current = null; fingerUp(ev); dropPointer(ev); }}
        onLostPointerCapture={dropPointer}
        onPointerLeave={() => useWorkspace.setState({ cursorMm: null })}
      >
        {v && (
          <g transform={`translate(${size[0] / 2} ${size[1] / 2}) scale(${v.s} ${-v.s}) translate(${-v.cx} ${-v.cy})`}>
            <path className="art-grid" d={grid.minor} />
            <path className="art-grid major" d={grid.major} />
            <path className="art-axis" d={`M${v.cx - size[0] / v.s} 0H${v.cx + size[0] / v.s}M0 ${v.cy - size[1] / v.s}V${v.cy + size[1] / v.s}`} />
            {d
              ? d.outline?.map((c) => <path key={c.id} className="art-outline" d={ringPath(c.segments.map((s) => s.start), true)} />)
              : stamp.artwork.silhouette.map((g, i) => <path key={i} className="art-outline" d={regionPath(g)} />)}
            {!d && stamp.artwork.detail.map((g, i) => <path key={i} className="art-piece fixed" d={regionPath(g)} />)}
            {pieces.filter((p) => !picked.includes(p.e.id)).map((p) => <Piece key={p.e.id} e={p.e} i={p.i} path={pushed?.get(p.e.id) ?? p.path} on={false} />)}
            <g transform={previewTransform} style={ghost ? { opacity: 0.3 } : undefined}>
              {pieces.filter((p) => picked.includes(p.e.id)).map((p) => <Piece key={p.e.id} e={p.e} i={p.i} path={moving?.id === p.e.id ? entityPath(moving) : pushed?.get(p.e.id) ?? p.path} on />)}
            </g>
            {ghost && <PictureGhost px={v.s} />}
            {span && <polyline className="art-cut" data-testid="artwork-cut-preview" points={span.map((q) => `${q[0]},${q[1]}`).join(' ')} style={{ strokeWidth: (cutLine?.kind === 'stroke' ? cutLine.widthMm : 1) + 4 / v.s }} />}
            {cut?.pts.map((q, k) => q[0] !== undefined && q[1] !== undefined && (
              <circle key={k} className="art-cut-point" data-testid={`artwork-cut-point-${k}`} cx={q[0]} cy={q[1]} r={5 / v.s} style={{ strokeWidth: 1.5 / v.s }} />
            ))}
            {waitingLines.map(([a, b], i) => <path key={i} className="art-slice" data-testid="artwork-slice-waiting" d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} />)}
            {drag?.kind === 'cut' && drag.moved && <path className="art-slice" data-testid="artwork-slice" d={`M${drag.a[0]} ${drag.a[1]}L${drag.b[0]} ${drag.b[1]}`} />}
            {drag?.kind === 'erase' && <polyline className="art-cut" data-testid="artwork-erase" points={[...drag.pts, drag.pts[drag.pts.length - 1]!].map((q) => `${q[0]},${q[1]}`).join(' ')} style={{ strokeWidth: eraserMm }} />}
            {(tool === 'erase' || tool === 'push') && <ToolRing mm={toolMm[tool]} px={v.s} soft={tool === 'push'} middle={sizing ? [v.cx, v.cy] : null} />}
            {guides?.inset && d?.outline && (
              <g data-testid="snap-inset-band">
                <clipPath id="art-inset-clip"><path clipRule="evenodd" d={d.outline.map((c) => ringPath(c.segments.map((s) => s.start), true)).join('')} /></clipPath>
                {/* Centred on the outline and clipped to its inside, so half the width shows: the margin. */}
                <path className="art-inset" clipPath="url(#art-inset-clip)" style={{ strokeWidth: 2 * snapPrefs.insetMm }} d={d.outline.map((c) => ringPath(c.segments.map((s) => s.start), true)).join('')} />
              </g>
            )}
            {guides && guides.guideX !== null && <path className="art-guide" data-testid="snap-guide-x" d={`M${guides.guideX} ${v.cy - size[1] / v.s}V${v.cy + size[1] / v.s}`} />}
            {guides && guides.guideY !== null && <path className="art-guide" data-testid="snap-guide-y" d={`M${v.cx - size[0] / v.s} ${guides.guideY}H${v.cx + size[0] / v.s}`} />}
            {drag?.kind === 'box' && drag.moved && (
              <rect className="art-marquee" x={Math.min(drag.a[0], drag.b[0])} y={Math.min(drag.a[1], drag.b[1])} width={Math.abs(drag.b[0] - drag.a[0])} height={Math.abs(drag.b[1] - drag.a[1])} />
            )}
          </g>
        )}
        {v && nodes.map((p, i) => {
          const [x, y] = toPx(movingPaths?.[p.ring]?.points[p.i] ?? p.at);
          return <circle key={p.id} data-node={p.id} role="button" aria-label={`Point ${i + 1}`} aria-pressed={selected.includes(p.id)}
            tabIndex={0} className="art-node" cx={x} cy={y} r={5} />;
        })}
        {frame && liveBox && !pushed && tool !== 'points' && (
          <g className="art-frame" data-testid="artwork-frame">
            <rect x={frame.a[0]} y={frame.a[1]} width={Math.max(0, frame.b[0] - frame.a[0])} height={Math.max(0, frame.b[1] - frame.a[1])} />
            {!locked && !preview && !cut && tool === 'select' && (
              <>
                <line x1={(frame.a[0] + frame.b[0]) / 2} y1={frame.a[1]} x2={(frame.a[0] + frame.b[0]) / 2} y2={frame.a[1] - 18} />
                <circle className="art-handle rotate" data-handle="rotate" data-testid="artwork-handle-rotate" cx={(frame.a[0] + frame.b[0]) / 2} cy={frame.a[1] - 18} r={5} />
                {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                  <rect key={h} className={`art-handle ${h}`} data-handle={h} data-testid={`artwork-handle-${h}`} x={(h.includes('w') ? frame.a[0] : frame.b[0]) - 4.5} y={(h.includes('n') ? frame.a[1] : frame.b[1]) - 4.5} width={9} height={9} />
                ))}
              </>
            )}
            {/* A gap below the piece is labelled in the same place; a move does not change the size. */}
            {!(preview?.kind === 'move' && guides?.gaps.some((g) => g.axis === 1)) && (
              <text className="art-size" x={(frame.a[0] + frame.b[0]) / 2} y={frame.b[1] + 16} textAnchor="middle" data-testid="artwork-size">
                {L.seen(liveBox.max[0] - liveBox.min[0], liveBox.max[1] - liveBox.min[1])}
              </text>
            )}
          </g>
        )}
        {oneLine?.kind === 'stroke' && v && !preview && tool === 'select' && (() => {
          const pts = oneLine.path.points.map((q, k) => (drag?.kind === 'point' && drag.id === oneLine.id && drag.k === k ? drag.at : q.at));
          const px = pts.map((q) => toPx(q));
          return (
            <g className="art-points" data-testid="artwork-points">
              {drag?.kind === 'point' && drag.moved && <polyline className="art-point-line" points={[...px, ...(oneLine.path.closed ? [px[0]!] : [])].map((q) => q.join(',')).join(' ')} />}
              {!locked && px.map((q, k) => <circle key={k} className="art-handle point" data-point={k} data-testid={`artwork-point-${k}`} cx={q[0]} cy={q[1]} r={4} />)}
            </g>
          );
        })()}
        {guides?.point && <circle className="art-snap-point" data-testid="snap-point" cx={toPx(guides.point)[0]} cy={toPx(guides.point)[1]} r={5} />}
        {guides?.gaps.map((g, i) => {
          const a = toPx(g.axis === 0 ? [g.from, g.at] : [g.at, g.from]), b = toPx(g.axis === 0 ? [g.to, g.at] : [g.at, g.to]);
          const [tx, ty] = g.axis === 0 ? [0, 4] : [4, 0];
          return (
            <g key={i} className="art-gap" data-testid="snap-gap">
              <path d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}M${a[0] - tx} ${a[1] - ty}l${2 * tx} ${2 * ty}M${b[0] - tx} ${b[1] - ty}l${2 * tx} ${2 * ty}`} />
              <text x={(a[0] + b[0]) / 2 + (g.axis === 0 ? 0 : 7)} y={(a[1] + b[1]) / 2 + (g.axis === 0 ? -6 : 4)} textAnchor={g.axis === 0 ? 'middle' : 'start'}>{L.num(g.to - g.from, g.to - g.from < 1 ? 2 : 1)}</text>
            </g>
          );
        })}
        {drag?.kind === 'rotate' && v && (
          <text className="art-size" x={toPx(drag.c)[0]} y={toPx(drag.c)[1]} textAnchor="middle">{fmt(drag.deg, 1)}°</text>
        )}
      </svg>
      {ruled && v && <Rulers size={size} view={v} scale={scale} box={liveBox} />}

      {/* A tool with a size has it right under the bar, and hangs from it, so the two never lie over each other. */}
      {simple ? (
        <div className="art-bar simple" role="toolbar" aria-label="Picture">
          <span className="art-title" title={stamp.name}>{stamp.name}</span>
          <button type="button" className="btn btn-small" disabled={locked} title="Add a shape, words or a picture to this stamp" data-testid="artwork-add" onClick={openAddPanel}><Plus aria-hidden /> Add</button>
          <SnapSettings />
          <button type="button" className="btn btn-small art-show-all" title={tip('Show the whole picture', 'fit')} data-testid="artwork-fit" onClick={fit}><Maximize aria-hidden /> Show all</button>
          <button type="button" className="btn btn-small btn-primary" title="Close the picture. Every change is already kept." data-testid="artwork-done" onClick={() => { clearPieces(); setPrefs({ view: '3d' }); }}><Check aria-hidden /> Done</button>
          {sized}
        </div>
      ) : (
      <div className="art-bar" role="toolbar" aria-label="2D artwork view">
        <span className="art-title" title="Artwork as the cookie reads; heights are measured from the stamp's working face">{stamp.name}</span>
        <button type="button" className="icon-btn" title={tip('Fit the artwork in the view', 'fit')} aria-label="Fit artwork" data-testid="artwork-fit" onClick={fit}><Maximize size={14} /></button>
        {v && <span className="art-zoom" data-testid="artwork-zoom">{fmt(v.s, 1)} px/mm · grid {L.len(step)}</span>}
        <SnapSettings />
        {sized}
      </div>
      )}

      <div className="art-tools" role="toolbar" aria-orientation="vertical" aria-label="Picture tools" data-testid="artwork-tools" style={{ maxHeight: "calc(100% - 110px)", overflowY: "auto" }}>
        {([['select', 'Select', MousePointer2, 'Click a piece to choose it, drag to move it'], ['cut', 'Cut', Scissors, tip('Draw a line across a piece to cut it in two', 'artCut')], ['erase', 'Eraser', Eraser, tip('Rub out part of the picture', 'artErase')], ['push', 'Push', Hand, tip('Drag an edge to bend it', 'artPush')], ['points', 'Points', PenTool, 'Move, add or remove points on a piece']] as const).map(([id, word, Icon, title]) => (
          <button key={id} type="button" style={{ fontSize: 12 }} className={`art-tool${tool === id ? ' on' : ''}`} aria-pressed={tool === id} disabled={locked && id !== 'select'} title={title} data-testid={`artwork-tool-${id}`} onClick={() => pickTool(id)}>
            <Icon aria-hidden /> <span>{word}</span>
          </button>
        ))}
        <PictureActions stamp={stamp} select={() => pickTool('select')} />
      </div>

      {d && (tool === 'cut' || tool === 'points') && (
        <div className="art-tip" data-testid="artwork-tip">
          {tool === 'points' && selected.length > 0 && <button className="btn btn-small" type="button" onClick={() => { svg.current?.focus(); savePoints({ kind: 'delete', ids: selected }); }}>Delete {selected.length === 1 ? 'point' : 'points'}</button>}
          <span><Tap>{tool === 'points' ? target ? 'Drag a point. Tap an edge to add one. Zoom for detail. Shift-click selects more. Arrows move, Insert adds.' : 'Choose a piece to see its points. Use [ or ] to browse pieces, then Tab to a point.' : waitingLines.length ? 'This piece is a closed loop. Cut it in a second place too.' : 'Draw a line across a piece. Then click the part you do not want.'}</Tap></span>
        </div>
      )}

      {!d && (
        <div className="art-banner">
          <span>{simple ? 'To move or change parts of the picture, split it into pieces.' : 'This artwork is still one block.'}</span>
          <button type="button" className="btn btn-primary" disabled={locked} data-testid="artwork-make-pieces"
            onClick={() => {
              const r = makePiecesEditable(docStore.project.nodes[stamp.id] as StampNode);
              if (!r.ok) toast(r.message, 'error');
            }}>
            {simple ? 'Split into pieces' : 'Edit pieces separately'}
          </button>
        </div>
      )}

      {d && frame && first && !preview && !cut && (tool === 'select' || tool === 'cut') && !drag && (
        <PieceSliders stamp={stamp} ids={picked} x={sliderAt[0]} y={sliderAt[1]} />
      )}
      {d && frame && first && !preview && tool !== 'erase' && tool !== 'points' && tool !== 'push' && drag?.kind !== 'cut' && (cut || contextFits) && (
        <div className="art-context" role="toolbar" aria-label="Selected pieces" data-testid="artwork-context"
          style={{ left: Math.min(Math.max(contextLeft, (frame.a[0] + frame.b[0]) / 2 - contextWidth / 2), Math.max(contextLeft, contextRight - contextWidth)), top: Math.max(contextTop, room?.top ?? 0) }}>
          {cut ? (
            <>
              <span className="art-cut-hint" data-testid="artwork-cut-hint"><Tap>{span ? 'Highlighted part goes' : cut.pts.length && cut.pts[0]?.[1] !== undefined ? 'Click the second point' : 'Click the first point'}</Tap></span>
              <button type="button" className="btn btn-small btn-primary" disabled={locked || !span} title={tip('Delete the highlighted part', 'cutApply')} data-testid="artwork-cut-apply" onClick={() => void applyLineCut(stamp, cut)}>
                <Scissors size={14} /> Delete part
              </button>
              {cutLine?.kind === 'stroke' && cutLine.path.closed && (
                <button type="button" className="icon-btn" disabled={!span} title={tip('Remove the other part of the loop', 'cutSide')} aria-label="Other part" data-testid="artwork-cut-side" onClick={() => flipCutSide(cut)}><Repeat2 size={15} /></button>
              )}
              <button type="button" className="icon-btn" title="Stop cutting (Esc)" aria-label="Stop cutting" data-testid="artwork-cut-cancel" onClick={cancelLineCut}><X size={15} /></button>
            </>
          ) : simple ? (
            <>
              <button type="button" className="btn btn-small" disabled={locked} title={tip('Make a copy', 'duplicate')} data-testid="artwork-duplicate" onClick={() => copyPieces(stamp.id, picked)}><Copy aria-hidden /> Copy</button>
              <button type="button" className="btn btn-small" disabled={locked} title={allHidden ? 'Put it back on the stamp' : 'Leave it off the stamp. You can show it again.'} data-testid="artwork-hide" onClick={() => setPiecesHidden(stamp.id, picked, !allHidden)}>{allHidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />} {allHidden ? 'Show' : 'Hide'}</button>
              <button type="button" className="btn btn-small" disabled={locked} title={tip('Delete', 'delete')} data-testid="artwork-delete" onClick={() => removePieces(stamp.id, picked)}><Trash2 aria-hidden /> Delete</button>
            </>
          ) : (
            <>
            <button type="button" className="icon-btn" disabled={locked} title={tip('Copy', 'duplicate')} aria-label="Copy" data-testid="artwork-duplicate" onClick={() => copyPieces(stamp.id, picked)}><Copy size={15} /></button>
            {anyHoles && <button type="button" className="icon-btn" disabled={locked} title="Fill its holes (make it solid)" aria-label="Make solid" data-testid="artwork-solid" onClick={() => solidPieces(stamp.id, picked)}><CircleDot size={15} /></button>}
            <button type="button" className="icon-btn" disabled={locked} title={allHidden ? 'Build these pieces again' : 'Leave these pieces out of the stamp (kept in the design)'} aria-label={allHidden ? 'Build pieces' : 'Leave pieces out'} data-testid="artwork-hide" onClick={() => setPiecesHidden(stamp.id, picked, !allHidden)}>
              {allHidden ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            <button type="button" className="icon-btn danger" disabled={locked} title={tip('Delete', 'delete')} aria-label="Delete" data-testid="artwork-delete" onClick={() => removePieces(stamp.id, picked)}><Trash2 size={15} /></button>
              {oneLine && <button type="button" className="icon-btn" disabled={locked} title={tip('Delete part of this line', 'cutLine')} aria-label="Cut line" data-testid="artwork-cut-start" onClick={() => lineCutOf(oneLine.id)}><Scissors size={15} /></button>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The new lines over the picture while a slider moves; on its own, so that a step does not draw the whole view again. */
function PictureGhost({ px }: { px: number }) {
  const ghost = useLines((s) => s.ghost);
  return ghost && <path data-testid="line-ghost" d={ghost.regions.map(regionPath).join('')} fillRule="evenodd" pointerEvents="none" style={{ fill: 'var(--accent)', fillOpacity: 0.75, stroke: 'var(--accent)', strokeWidth: 1 / px }} />;
}

/** The size of the eraser or of the Push tool: under the pointer, or in the `middle` while its slider is used. */
function ToolRing({ mm, px, soft, middle }: { mm: number; px: number; soft: boolean; middle: readonly [number, number] | null }) {
  const cursor = useWorkspace((s) => s.cursorMm), at = middle ?? cursor;
  return at && <circle className={soft ? 'art-eraser soft' : 'art-eraser'} data-testid="artwork-tool-ring" cx={at[0]} cy={at[1]} r={mm / 2} style={{ strokeWidth: 1.5 / px }} />;
}

function Piece({ e, i, path, on }: { e: DesignEntity; i: number; path: string; on: boolean }) {
  return (
    <path
      d={path}
      data-piece={e.id}
      data-testid={`artwork-piece-${i}`}
      className={`art-piece${on ? ' on' : ''}${e.excluded ? ' off' : ''}${e.kind === 'stroke' ? ' line' : ''}`}
      style={e.kind === 'stroke' ? { strokeWidth: e.widthMm } : undefined}
    >
      <title>{pieceName(e, i)}</title>
    </path>
  );
}

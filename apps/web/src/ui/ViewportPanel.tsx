import { InsidePanel } from './LookInside';
import { filamentById } from '@charm-studio/catalog';
import { useStampPreview } from './useStampPreview';
import { TextOnModel } from './TextOnModel';
import { HolesInView } from '../mechanical/HolesInView';
import { holePick, useHoles } from '../mechanical/holes';
import { PoseInView } from '../pose/PoseInView';
import { posePick, usePose } from '../pose/pose';
import { textPick, useModelText } from '../state/modelText';

import { showStamp } from '../state/artwork';
import { LineGhost } from './LineGhost';
import { PictureActions, PieceSliders } from './PieceSliders';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { aabb, quatFromEulerDeg, mat4 } from '@charm-studio/core';
import { cutPieceOfSet, type StampNode, onSide, rootOf, topLevelSelection, transformToMatrix, type PrimitiveKind } from '@charm-studio/document';
import { Viewport, dimensionGap, everythingDetail, finishFromFilament, type DetailFlags, type ViewItem } from '@charm-studio/render';
import { DetailPanel } from './DetailPanel';
import { useLengths } from '../state/units';
import { besidePicture, SLIDERS_ABOVE } from './besidePicture';
import { docStore, useApp, viewportRef } from '../state/app';
import { geometryFor, slotOf, usePrinting } from '../printing/printing';
import { ViewCube } from './ViewCube';
import { SixViews } from './SixViews';
import { hasViews, useHasStamp, useShownView } from '../state/shownView';
import { modelInView, useModel } from '../split/model';
import { PlateBar } from './PlateBar';
import { artworkPayload, carriesArtwork } from './ArtworkView';
import { dragEnd, dragTo, dropAt } from '../state/carry';
import { openedPage } from '../state/pages';
import { keyLabel } from '../state/keyBindings';
import { artworkPointFromWorld, worldPointFromArtwork } from '../state/artworkFrame';
import { activeLineCut, complete, cutSpan, lineCutPick } from '../state/lineCut';
import { piecesBounds } from '../state/design';
import { floatingOver, pieceTheme, pictureBox, pieceUnder, piecesSize, showPieces, stampOfPieces, type PointedPiece } from './pieceView';
import { useViewRoom } from './viewRoom';
import { useShownTheme } from './theme';
import { cookiePreviewDefaults } from '@charm-studio/defaults';
import { chooseFace, clickMeansFace, useFace } from '../state/face';
import { notedPlaces } from '../state/faults';
import { clearPieces, livePieces, selectPieces, useWorkspace } from '../state/workspace';
import { cutLine, useSplit } from '../state/split';
import { beginPartSnap, hasHandlesToResize, snapPartDrag } from '../state/partSnap';
import { useAppTab, useSimple, useUiMode } from '../state/uiMode';
import { BoxSelect, Compass, Maximize, Plus } from 'lucide-react';
import { openAddPanel } from './Library';
import { sideEntries } from './partMenus';
import * as A from '../state/actions';
import { rightClickTracker, showMenu } from './ContextMenu';
import { showObjectMenu } from './objectMenu';
import { useCookiePreview } from './cookiePreview';
import { CookieHover, useCookieOnHover } from './CookieHover';
import {
  commitGizmo,
  measurePick,
  placeSelectionOnFace,
  resetWorkplane,
  setSelection,
  setWorkplaneFromHit,
  toggleSelection,
} from '../state/actions';
import { Tap } from './Tap';

/** Last mesh key shown per node, so objects stay visible while new geometry is computed. */
const shownMeshKey = new Map<string, string>();

const rightClick = rightClickTracker();

/** Escape belongs to what is being typed in, not to the view. A slider is not that. */
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.matches('input:not([type="range"]), textarea, select'));

/** The second press of a double click does not let go of what the first one chose. */
const DOUBLE_MS = 400;

function StampSliders({ stamp, ids }: { stamp: StampNode; ids: string[] }) {
  const [anchor, setAnchor] = useState<[number, number] | null>(null);
  const host = useRef<HTMLDivElement>(null), room = useViewRoom(host);
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const d = stamp.artwork.design!;
    const box = piecesBounds(d, ids);
    if (!box) return;
    const heights = new Map(d.treatments.map(t => [t.id, t.heightMm]));
    const levels = d.entities.filter(e => ids.includes(e.id)).map(e => heights.get(e.treatmentId) ?? 0);
    const points = [box.min[0], box.max[0]].flatMap(x => [box.min[1], box.max[1]].flatMap(y =>
      [Math.min(...levels), Math.max(...levels)].map(h => worldPointFromArtwork(docStore.project, stamp, [x, y], stamp.settings.mode === 'emboss' ? -h : h))));
    // Above or below the pieces the box keeps clear of their width line too.
    const size = piecesSize(docStore.project, stamp, ids)!, gap = dimensionGap(size.box.min, size.box.max);
    const wide = [size.box.min[0], size.box.max[0]].map((x) => mat4.transformPoint(size.matrix, [x, size.far[0] ? size.box.max[1] + gap : size.box.min[1] - gap, size.box.min[2]]));
    const all = pictureBox(d) ?? box;
    const picture = [all.min[0], all.max[0]].flatMap((x) => [all.min[1], all.max[1]].map((y) => worldPointFromArtwork(docStore.project, stamp, [x, y], 0)));
    const span = (of: typeof points) => {
      const q = of.map((p) => vp.screenPoint(p)), x = q.map((p) => p[0]), y = q.map((p) => p[1]);
      return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
    };
    const update = () => {
      if (!points.length) return setAnchor(null);
      const own = span(points), line = span(wide), whole = span(picture), x = (own.left + own.right) / 2;
      const beside = room && besidePicture(room, whole, x, (own.top + own.bottom) / 2);
      const top = Math.min(own.top, line.top - 12), bottom = Math.max(own.bottom, line.bottom + 12);
      setAnchor(beside ?? [x, top > SLIDERS_ABOVE + 44 ? top - SLIDERS_ABOVE : bottom + 16]);
    };
    update();
    vp.controls.addEventListener('change', update);
    const observer = new ResizeObserver(update);
    observer.observe(vp.renderer.domElement);
    return () => {
      observer.disconnect();
      vp.controls.removeEventListener('change', update);
    };
  }, [stamp, ids, room]);
  // The sizes keep clear of the box, so they are placed again once it has moved.
  useEffect(() => { viewportRef.current?.requestRender(); }, [anchor]);
  return <><div ref={host} hidden />{anchor && <PieceSliders stamp={stamp} ids={ids} x={anchor[0]} y={anchor[1]} />}</>;
}

/** What a page shows of the design where the view is only for looking (the phone page, W-27). */
export interface ViewOnly { parts: ReadonlySet<string>; cookies: boolean; detail: DetailFlags }

export function ViewportPanel({ only }: { only?: ViewOnly }) {
  const L = useLengths();
  const theme = useShownTheme();
  /** The view exists: children connect to it only then, since their effects run before this one's. */
  const [ready, setReady] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const meshes = useApp((s) => s.meshes);
  const selection = useApp((s) => s.selection);
  const gizmoMode = useApp((s) => s.gizmoMode);
  const tool = useApp((s) => s.tool);
  const renderMode = useApp((s) => s.renderMode);
  const catalog = usePrinting((s) => s.catalog);
  const activePlate = usePrinting((s) => s.activePlate);
  const detail = useApp((s) => s.detail);
  const detailPeek = useApp((s) => s.detailPeek);
  const resultsProject = useApp((s) => s.resultsProject);
  const failed = useApp(s => s.kernelStatus === 'error');
  const preview = useStampPreview(project, failed ? null : resultsProject);
  const boring = useHoles((s) => !!s.draft || !!s.placing), posing = usePose((s) => !!s.step);
  const writing = useModelText((s) => !!s.draft || s.placing), textOthers = useModelText((s) => s.others);
  const measure = useApp((s) => s.measure);
  const lineCut = useWorkspace((s) => s.lineCut);
  const [pointedPiece, setHover] = useState<PointedPiece | null>(null);
  const hover = pointedPiece && project.nodes[pointedPiece.stamp.id] === pointedPiece.stamp ? pointedPiece : null;
  const hoverId = useApp(s => s.hoverId);
  const view = useWorkspace(s => s.view);
  const chosen = selection.length === 1 ? project.nodes[selection[0]!] : null;
  const picture = chosen?.kind === 'stamp' && !cutPieceOfSet(project, chosen.id) ? chosen : null;
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const face = useFace((s) => s.face);
  const selectedPieces = useMemo(() => livePieces(picture, pieceSel), [picture, pieceSel]);
  const splitter = useAppTab() === 'splitter';
  const split = useSplit();
  const cutting = !!lineCut || (splitter && split.cutting) || writing || boring || posing;
  // 3D Splitter: where the chosen part would be cut.
  const splitLine = useMemo(() => {
    const n = selection.length === 1 ? project.nodes[selection[0]!] : undefined;
    const b = splitter && split.cutting && n?.parentId === null && resultsProject === project ? results.get(n.id)?.bounds : null;
    return b ? cutLine(b, split.axis, split.at) : null;
  }, [splitter, split, selection, project, results, resultsProject]);
  // A 3D model lies over this view, with the same buttons of its own.
  const covered = useModel(modelInView) && splitter;
  const tab = useAppTab(), stamped = useHasStamp(), shownView = useShownView();
  const simple = useSimple();
  const flatView = useWorkspace((s) => s.flatView);
  const cubeCorner = useWorkspace((s) => s.cubeCorner);
  const side = useApp((s) => s.side);
  // The 3D Splitter is about cutting parts; a cookie on the plate would be in the way.
  const cookieOnHover = useCookieOnHover();
  useCookiePreview(only ? !only.cookies : cookieOnHover || splitter, !!only);

  useEffect(() => {
    const vp = new Viewport(host.current!);
    vp.renderer.domElement.setAttribute('role', 'img');
    vp.renderer.domElement.setAttribute('aria-label', 'Your design in 3D');
    viewportRef.current = vp;
    // `useTheme` only hears of a change of theme, and this view may come later, as after the phone page.
    vp.setTheme(document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light');
    vp.floating = () => floatingOver(host.current!);
    let chosenAt = -Infinity;
    setReady(true);
    vp.setWorkplane(docStore.project.settings.workplane);
    vp.onPick = (hit, ev) => {
      const { tool } = useApp.getState();
      if (tool === 'workplane') {
        if (hit) void setWorkplaneFromHit(hit);
        else resetWorkplane();
        return;
      }
      if (tool === 'measure') {
        if (hit) void measurePick(hit);
        return;
      }
      if (tool === 'placeOnFace') {
        if (hit) void placeSelectionOnFace(hit);
        else useApp.setState({ tool: 'select' });
        return;
      }
      if (posePick(hit, ev) || holePick(hit) || textPick(hit)) return;
      // Cutting a line (W-09): clicks on the stamp pick the cut's points and keep the selection.
      if (useWorkspace.getState().lineCut && lineCutPick(hit ? artworkPointFromWorld(docStore.project, hit.id, hit.point) : null)) return;
      const additive = ev.shiftKey || ev.ctrlKey || ev.metaKey;
      if (!hit) {
        if (!additive) setSelection([]);
        return;
      }
      const id = rootOf(docStore.project, hit.id);
      const n = docStore.project.nodes[id];
      if (n?.locked && !additive) {
        setSelection([id]);
        return;
      }
      const piece = pieceUnder(hit);
      const pieces = livePieces(piece?.stamp ?? null, useWorkspace.getState().pieceSel);
      if (piece) {
        // A second click on the only chosen piece lets it go; the stamp stays chosen.
        const again = !additive && pieces.length === piece.ids.length && pieces.every((p) => piece.ids.includes(p));
        if (again) {
          if (ev.timeStamp - chosenAt > DOUBLE_MS) clearPieces();
          return;
        }
        chosenAt = ev.timeStamp;
        selectPieces(piece.stamp, piece.ids, additive);
        showStamp(piece.stamp.id);
        return;
      }
      if (additive) toggleSelection(id);
      // A second click goes from the part to the side under the pointer.
      else if (!useWorkspace.getState().pieceSel.ids.length && clickMeansFace(id)) void chooseFace(hit);
      else setSelection([id]);
    };
    vp.onBoxSelect = (ids, additive) => {
      const unlocked = ids.filter((id) => !docStore.project.nodes[id]?.locked);
      setSelection(additive ? [...useApp.getState().selection, ...unlocked] : unlocked);
    };
    vp.onGizmoStart = beginPartSnap;
    vp.snapGizmo = snapPartDrag;
    vp.onGizmoEnd = (r) => commitGizmo(r);
    vp.onProgress = (samples, total) => {
      // Throttled: the panel shows progress in steps, and always the final count.
      if (samples === total || samples % 4 === 1) useApp.setState({ photoreal: { samples, total, on: true } });
    };
    vp.onPicture = (on) => useApp.setState({ photoreal: { samples: 0, total: 0, on } });
    vp.onHover = (hit) => {
      const next = useApp.getState().tool === 'select' ? pieceUnder(hit) : null;
      setHover(old => old?.stamp === next?.stamp && old?.ids.join() === next?.ids.join() ? old : next);
      const id = hit ? rootOf(docStore.project, hit.id) : null;
      if (useApp.getState().hoverId !== id) useApp.setState({ hoverId: id });
    };
    (window.__charmStudio ??= {}).viewport = vp;
    return () => {
      vp.dispose();
      viewportRef.current = null;
    };
  }, []);

  useEffect(() => {
    viewportRef.current?.setRenderMode(renderMode);
  }, [renderMode]);

  useEffect(() => {
    viewportRef.current?.setFlat(flatView);
  }, [flatView]);

  // Detail level; holding V shows everything for a moment.
  useEffect(() => {
    viewportRef.current?.setDetail(detailPeek ? everythingDetail() : only?.detail ?? detail);
  }, [detail, detailPeek, only]);

  // Dimensions of the selection from the exact kernel bounds, as the status bar measures them, and
  // only while those bounds describe the current document (never stale or display-mesh sizes).
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    // Chosen pieces: their width and height, the numbers and the unit of the 2D view. They come from the design, so there is nothing to wait for.
    const pieces = !splitter && picture?.visible && selectedPieces.length ? piecesSize(project, picture, selectedPieces) : null;
    if (pieces) return vp.setDimensions(pieces.box, L.seen, { ...pieces, colour: pieceTheme().chosen });
    const current = resultsProject === project;
    const boxes = current ? selection.map((id) => results.get(id)?.bounds).filter((b): b is NonNullable<typeof b> => !!b) : [];
    vp.setDimensions(boxes.length ? aabb.unionAll(boxes) : null, L.seen);
  }, [project, results, resultsProject, selection, L, picture, selectedPieces, theme, splitter]);

  // A line cut in progress (W-09): its points and the part it removes, drawn on the stamp's artwork
  // at the line's top (raised) or on the working face (engraved), the same marks as in 2D.
  // Without one: the spots that the notes about the parts are about.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const stamp = lineCut ? project.nodes[lineCut.stampId] : undefined;
    const d = stamp?.kind === 'stamp' ? stamp.artwork.design : undefined;
    const cut = stamp?.kind === 'stamp' && d ? activeLineCut(stamp, lineCut, pieceSel) : null;
    if (splitLine) return void vp.setMarks([splitLine]);
    if (!cut || !d || stamp?.kind !== 'stamp') return void vp.setMarks([], resultsProject === project ? notedPlaces(project, results, selection) : [], cookiePreviewDefaults.thinColour);
    const line = d.entities.find((e) => e.id === cut.id);
    const lift = stamp.settings.mode === 'emboss' ? (d.treatments.find((t) => t.id === line?.treatmentId)?.heightMm ?? 0) : 0;
    const w = (at: readonly [number, number]) => worldPointFromArtwork(project, stamp, [at[0], at[1]], lift);
    const span = cutSpan(d, cut);
    vp.setMarks(span ? [span.map(w)] : [], cut.pts.filter(complete).map(w));
  }, [project, lineCut, pieceSel, splitLine, results, resultsProject, selection]);

  /** The one colour a part is drawn in; null when it has several. */
  const partColour = useCallback((id: string) => {
    const slot = slotOf(project, id), product = catalog && slot?.productId ? filamentById(catalog, slot.productId) : undefined;
    const many = product?.colours.some((c) => c.name === slot?.colourName && (!slot.colourCode || c.code === slot.colourCode) && c.hex.length > 1);
    return many ? null : slot?.hex ?? project.nodes[id]?.color ?? null;
  }, [project, catalog]);

  // The chosen side of a part, or the chosen pieces of the picture (here, in the 2D view or in the list): the whole of each piece in
  // the colour of the 2D view.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (face?.project === project) {
      vp.setPieceTint('chosen', null);
      return vp.setHighlight(face.loops, false, face.fill);
    }
    const stamp = splitter ? null : stampOfPieces(project, pieceSel.stampId);
    showPieces(vp, 'chosen', project, stamp, livePieces(stamp, pieceSel), stamp && partColour(rootOf(project, stamp.id)));
  }, [pieceSel, project, face, theme, partColour, splitter]);

  // The piece under the pointer. One that is chosen already stays in its own colour.
  const pointed = hover && tool === 'select' && !(pieceSel.stampId === hover.stamp.id && hover.ids.every((id) => pieceSel.ids.includes(id))) ? hover : null;
  useEffect(() => {
    const stamp = pointed?.stamp ?? null;
    if (viewportRef.current) showPieces(viewportRef.current, 'hover', project, stamp, pointed?.ids ?? [], stamp && partColour(rootOf(project, stamp.id)), livePieces(stamp, pieceSel).length > 0);
  }, [pointed, project, theme, pieceSel, partColour]);

  // Escape lets go of the pieces first and keeps the stamp, as in the 2D view. There, and beside it, the picture's own keys do this.
  useEffect(() => {
    if (view !== '3d' || !selectedPieces.length) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || typing(e.target) || openedPage() || useApp.getState().helpOpen || useApp.getState().tool !== 'select' || useWorkspace.getState().lineCut || document.querySelector('[role="menu"], [role="dialog"], .help-text')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      clearPieces();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [view, selectedPieces]);

  // The row under the pointer in the object list: its part stands out here.
  const pointedRow = useWorkspace((s) => s.pointedRow);
  useEffect(() => { viewportRef.current?.setPointed(pointedRow && project.nodes[pointedRow] ? rootOf(project, pointedRow) : hover ? null : hoverId); }, [pointedRow, project, hoverId, hover]);

  // Measure tool: the picked exact points and the distance between them.
  useEffect(() => {
    const on = tool === 'measure';
    viewportRef.current?.setMeasure(on ? (measure.a?.point ?? null) : null, on ? (measure.b?.point ?? null) : null, (mm) => L.len(mm));
  }, [measure, tool, L]);

  /** The stamp whose pieces are chosen: they stand out, not the stamp. */
  const pieceStamp = splitter ? null : stampOfPieces(project, pieceSel.stampId);
  const quietId = pieceStamp && livePieces(pieceStamp, pieceSel).length ? rootOf(project, pieceStamp.id) : null;

  // Sync display items: root objects only (groups display their boolean result).
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const selRoots = new Set(topLevelSelection(project, selection));
    const items: ViewItem[] = [];
    const shown = onSide(project, side).nodes;
    for (const id of project.rootIds) {
      const n = project.nodes[id];
      if (!n || !shown[id]!.visible || (only && !only.parts.has(id))) continue;
      const r = results.get(id);
      let key = r?.meshKey ?? undefined;
      if (!key || !meshes.has(key)) key = shownMeshKey.get(id);
      const provisional = preview?.id === id ? preview : textOthers?.id === id ? textOthers : null;
      const mesh = provisional?.mesh ?? (key ? meshes.get(key) : undefined);
      if (provisional) key = provisional.key;
      if (!key || !mesh) continue;
      if (!provisional) shownMeshKey.set(id, key);
      const slot = slotOf(project, id);
      const product = catalog && slot?.productId ? filamentById(catalog, slot.productId) : undefined;
      const colour = product?.colours.find((c) => c.name === slot?.colourName && (!slot.colourCode || c.code === slot.colourCode));
      items.push({
        id,
        meshKey: key,
        mesh,
        matrix: transformToMatrix(n.transform),
        // Parts show their filament's colour once the project lists filaments (spec §14.2).
        color: slot?.hex ?? n.color,
        ...(!mesh.colours && colour && colour.kind !== 'single' && colour.hex.length > 1 ? { pattern: { kind: colour.kind, hex: colour.hex } } : {}),
        finish: colour?.translucent ? 'translucent' : slot ? finishFromFilament(slot.type, slot.name + ' ' + (product?.finish ?? '')) : 'basic',
        role: n.role,
        selected: selRoots.has(id),
        locked: n.locked,
        quiet: id === quietId,
        error: !!r?.error,
      });
    }
    vp.setItems(items);
  }, [project, results, meshes, selection, side, preview, catalog, only, quietId, textOthers]);

  // Plates: size from the printer, one per project plate, with excluded zones.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const g = geometryFor(project, catalog);
    const toCentred = (r: { x0: number; y0: number; x1: number; y1: number }) => ({
      x0: r.x0 - g.bed.x0 - g.widthMm / 2,
      y0: r.y0 - g.bed.y0 - g.depthMm / 2,
      x1: r.x1 - g.bed.x0 - g.widthMm / 2,
      y1: r.y1 - g.bed.y0 - g.depthMm / 2,
    });
    const smallest = g.extruders.reduce((a, e) => ((e.area.x1 - e.area.x0) * (e.area.y1 - e.area.y0) < (a.x1 - a.x0) * (a.y1 - a.y0) ? e.area : a), g.bed);
    const reach = g.extruders.length > 1 && (smallest.x1 - smallest.x0 < g.widthMm || smallest.y1 - smallest.y0 < g.depthMm) ? toCentred(smallest) : null;
    vp.setPlates({
      width: g.widthMm,
      depth: g.depthMm,
      pitch: g.pitchMm,
      names: project.printing.plates.map((p) => p.name),
      excluded: g.excluded.map(toCentred),
      reach,
      active: Math.min(activePlate, project.printing.plates.length - 1),
    });
    // Plates depend only on the printing setup, not on geometry edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.printing, catalog, activePlate]);

  // Gizmo placement follows the selection.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const shown = onSide(project, side).nodes;
    const roots = topLevelSelection(project, selection).filter((id) => {
      const n = shown[id];
      return n && n.visible && !n.locked;
    });
    // While a line is being cut the clicks on the stamp pick points, so the move handles are hidden.
    if (tool !== 'select' || roots.length === 0 || cutting || selectedPieces.length) {
      vp.setGizmo([], gizmoMode, null);
      return;
    }
    const first = project.nodes[roots[0]!]!;
    const pivot = mat4.compose(first.transform.position, roots.length === 1 ? quatFromEulerDeg(first.transform.rotation) : [0, 0, 0, 1]);
    const mode = gizmoMode === 'scale' && (roots.length !== 1 || !hasHandlesToResize(first)) ? 'translate' : gizmoMode;
    vp.setGizmo(roots, mode, pivot);
  }, [project, selection, gizmoMode, tool, cutting, side, selectedPieces]);

  // Dropped from the Add panel or from outside: the same plan as the preview (state/carry).
  const onDrop = (e: React.DragEvent) => {
    const what = artworkPayload(e.dataTransfer) ?? (e.dataTransfer.getData('application/x-charm-studio-primitive') as PrimitiveKind);
    if (!what) return dragEnd();
    e.preventDefault();
    void dropAt(e, '3d', what);
  };

  // Right click (a right drag moves the camera): the actions for the object under the pointer. An
  // object that was not selected becomes the selection first; on empty space the menu is the view's.
  const onMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (tool !== 'select') return;
    const at = { clientX: e.clientX, clientY: e.clientY };
    rightClick.open(at, () => menuAt(at));
  };
  const menuAt = (e: { clientX: number; clientY: number }) => {
    const vp = viewportRef.current;
    if (!vp || useApp.getState().tool !== 'select') return;
    const p = docStore.project;
    const hit = vp.pick(e);
    const id = hit ? rootOf(p, hit.id) : null;
    if (!id) {
      showMenu(e.clientX, e.clientY, '3D view', [
        useUiMode.getState().tab !== 'splitter' && { label: 'Add something', icon: Plus, testId: 'menu-add', run: openAddPanel },
        { label: 'Select everything', icon: BoxSelect, keys: keyLabel('selectAll'), disabled: !p.rootIds.length, testId: 'menu-select-all', run: () => A.selectAll() },
        { label: 'Show everything', icon: Maximize, keys: keyLabel('fitAll'), disabled: !p.rootIds.length, testId: 'menu-fit-all', run: () => A.fitAll() },
        { label: 'Look from', icon: Compass, testId: 'menu-look', items: sideEntries() },
      ]);
      return;
    }
    // On a piece of a picture the menu has that piece, or all chosen ones when it is one of them.
    const under = pieceUnder(hit)?.ids, chosen = useWorkspace.getState().pieceSel.ids;
    showObjectMenu(e.clientX, e.clientY, id, under ? { pieces: under.some((x) => chosen.includes(x)) ? chosen : under } : {});
  };

  return (
    <div
      className={`viewport tool-${tool}`}
      ref={host}
      data-testid="viewport"
      data-cube={cubeCorner}
      onDragOver={(e) => {
        const art = carriesArtwork(e.dataTransfer);
        const basic = e.dataTransfer.types.includes('application/x-charm-studio-primitive');
        if (art || basic) {
          dragTo(e, '3d');
          e.preventDefault();
        }
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) dragEnd(); }}
      onDrop={onDrop}
      onPointerDownCapture={(e) => rightClick.down(e)}
      onContextMenu={onMenu}
    >
      {ready && meshes.size > 0 && !covered && tab === 'editor' && shownView !== '2d' && <InsidePanel view={viewportRef} />}
      <PlateBar />
      {picture && !splitter && view === '3d' && (
        <div className="picture-room">
          <div role="toolbar" aria-label="Picture tools" className="picture-bar"><PictureActions stamp={picture} /></div>
        </div>
      )}
      {picture && view !== '2d' && !splitter && !cutting && tool === 'select' && selectedPieces.length > 0 && <StampSliders stamp={picture} ids={selectedPieces} />}
      <LineGhost />
      {ready && !only && <TextOnModel host={host} />}
      {ready && !only && <HolesInView host={host} />}
      {ready && !only && <PoseInView host={host} />}
      {preview && view !== '2d' && <span className="viewport-hint" style={{ top: 'auto', bottom: 40 }}>Quick preview &middot; Building exact stamp&hellip;</span>}
      {ready && !covered && <ViewCube view={() => viewportRef.current} home={() => A.viewFrom([1, -1.4, 1])} fit={A.fitAll} />}
      {ready && !covered && !only && shownView === '3d' && <SixViews of={[meshes, project.nodes, project.rootIds, side]} within={hasViews(tab, stamped) ? null : '.workspace'}
        pictures={(ways, px) => viewportRef.current?.sidePictures(ways, px) ?? []} look={A.viewFrom} />}
      <DetailPanel />
      {!splitter && <CookieHover host={host} />}
      {tool !== 'select' && (
        <div className="viewport-hint"><Tap>
          {tool === 'workplane'
            ? simple ? 'Click the surface you want to build on · Esc to stop' : 'Click a face to set the workplane · click empty space to reset · Esc to cancel'
            : simple ? 'Click a surface to put the part on it · Esc to stop' : 'Click a face to place the selected object on it · Esc to cancel'}
        </Tap></div>
      )}
    </div>
  );
}

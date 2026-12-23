import { filamentById } from '@charm-studio/catalog';
import { useStampPreview } from './useStampPreview';
import { pointInRing } from '@charm-studio/contours';
import { showStamp } from '../state/artwork';
import { LineGhost } from './LineGhost';
import { PictureActions, PieceSliders, SLIDERS_ABOVE } from './PieceSliders';
import { useEffect, useMemo, useRef, useState } from 'react';
import { aabb, quatFromEulerDeg, mat4, type Vec3 } from '@charm-studio/core';
import { cutPieceOfSet, worldMatrix, type StampNode, onSide, rootOf, topLevelSelection, transformToMatrix, type PrimitiveKind } from '@charm-studio/document';
import { Viewport, everythingDetail, finishFromFilament, type DetailFlags, type ViewItem, type PickHit } from '@charm-studio/render';
import { DetailPanel } from './DetailPanel';
import { useLengths } from '../state/units';
import { docStore, useApp, viewportRef } from '../state/app';
import { geometryFor, slotOf, usePrinting } from '../printing/printing';
import { ViewCube } from './ViewCube';
import { PlateBar } from './PlateBar';
import { artworkPayload, carriesArtwork } from './ArtworkView';
import { dragEnd, dragTo, dropAt } from '../state/carry';
import { keyLabel } from '../state/keyBindings';
import { artworkPointFromWorld, worldPointFromArtwork } from '../state/artworkFrame';
import { activeLineCut, complete, cutSpan, lineCutPick } from '../state/lineCut';
import { piecesBounds, piecesRegions } from '../state/design';
import { chooseFace, clickMeansFace, useFace } from '../state/face';
import { livePieces, selectPieces, useWorkspace } from '../state/workspace';
import { cutLine, useSplit } from '../state/split';
import { beginPartSnap, snapPartDrag } from '../state/partSnap';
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

/** Last mesh key shown per node, so objects stay visible while new geometry is computed. */
const shownMeshKey = new Map<string, string>();

const rightClick = rightClickTracker();

// Cache the outlines while the immutable design stays the same, including expanded strokes.
const hitBoxes = new WeakMap<object, ReturnType<typeof piecesBounds>>();
const outlines = new WeakMap<object, ReturnType<typeof piecesRegions>>();
function pictureHit(hit: PickHit | null) {
  const p = docStore.project;
  const target = hit && artworkPointFromWorld(p, hit.id, hit.point);
  if (!target || !hit) return null;
  const { stamp, at } = target;
  const d = stamp.artwork.design;
  if (!d || stamp.parentId || stamp.locked || useUiMode.getState().tab === 'splitter' || cutPieceOfSet(p, stamp.id)) return null;
  const z = mat4.transformPoint(mat4.invertRigid(worldMatrix(p, stamp.id)), hit.point)[2] - stamp.settings.backingMm;
  if (stamp.settings.mode === 'emboss' ? z >= -0.001 : z <= 0.001) return null;
  for (const e of d.entities) {
    if (e.excluded) continue;
    if (!hitBoxes.has(e)) hitBoxes.set(e, piecesBounds({ ...d, entities: [e] }, [e.id]));
    const box = hitBoxes.get(e);
    if (!box || at[0] < box.min[0] || at[0] > box.max[0] || at[1] < box.min[1] || at[1] > box.max[1]) continue;
    let regions = outlines.get(e);
    if (!regions) {
      regions = piecesRegions({ ...d, entities: [e] }, [e.id]);
      outlines.set(e, regions);
    }
    if (regions.some(g => pointInRing(at, g.outer) && !g.holes.some(h => pointInRing(at, h)))) return { stamp, id: e.id };
  }
  return null;
}

function StampSliders({ stamp, ids }: { stamp: StampNode; ids: string[] }) {
  const [anchor, setAnchor] = useState<[number, number] | null>(null);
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
    const update = () => {
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (const point of points) {
        const [x, y] = vp.screenPoint(point);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      setAnchor(points.length ? [(left + right) / 2, top > SLIDERS_ABOVE + 44 ? top - SLIDERS_ABOVE : bottom + 16] : null);
    };
    update();
    vp.controls.addEventListener('change', update);
    const observer = new ResizeObserver(update);
    observer.observe(vp.renderer.domElement);
    return () => {
      observer.disconnect();
      vp.controls.removeEventListener('change', update);
    };
  }, [stamp, ids]);
  return anchor && <PieceSliders stamp={stamp} ids={ids} x={anchor[0]} y={anchor[1]} />;
}

/** What a page shows of the design where the view is only for looking (the phone page, W-27). */
export interface ViewOnly { parts: ReadonlySet<string>; cookies: boolean; detail: DetailFlags }

export function ViewportPanel({ only }: { only?: ViewOnly }) {
  const L = useLengths();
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
  const measure = useApp((s) => s.measure);
  const lineCut = useWorkspace((s) => s.lineCut);
  const [pointedPiece, setHover] = useState<ReturnType<typeof pictureHit>>(null);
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
  const cutting = !!lineCut || (splitter && split.cutting);
  // 3D Splitter: where the chosen part would be cut.
  const splitLine = useMemo(() => {
    const n = selection.length === 1 ? project.nodes[selection[0]!] : undefined;
    const b = splitter && split.cutting && n?.parentId === null && resultsProject === project ? results.get(n.id)?.bounds : null;
    return b ? cutLine(b, split.axis, split.at) : null;
  }, [splitter, split, selection, project, results, resultsProject]);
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
      const piece = pictureHit(hit);
      if (piece) {
        selectPieces(piece.stamp, [piece.id], additive);
        showStamp(piece.stamp.id);
        return;
      }
      if (additive) toggleSelection(id);
      // A second click goes from the part to the side under the pointer.
      else if (clickMeansFace(id)) void chooseFace(hit);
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
      const next = useApp.getState().tool === 'select' ? pictureHit(hit) : null;
      setHover(old => old?.stamp === next?.stamp && old?.id === next?.id ? old : next);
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
    const current = resultsProject === project;
    const boxes = current ? selection.map((id) => results.get(id)?.bounds).filter((b): b is NonNullable<typeof b> => !!b) : [];
    vp.setDimensions(boxes.length ? aabb.unionAll(boxes) : null, (mm) => L.len(mm));
  }, [project, results, resultsProject, selection, L]);

  // A line cut in progress (W-09): its points and the part it removes, drawn on the stamp's artwork
  // at the line's top (raised) or on the working face (engraved), the same marks as in 2D.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const stamp = lineCut ? project.nodes[lineCut.stampId] : undefined;
    const d = stamp?.kind === 'stamp' ? stamp.artwork.design : undefined;
    const cut = stamp?.kind === 'stamp' && d ? activeLineCut(stamp, lineCut, pieceSel) : null;
    if (splitLine) return void vp.setMarks([splitLine]);
    if (!cut || !d || stamp?.kind !== 'stamp') return void vp.setMarks([]);
    const line = d.entities.find((e) => e.id === cut.id);
    const lift = stamp.settings.mode === 'emboss' ? (d.treatments.find((t) => t.id === line?.treatmentId)?.heightMm ?? 0) : 0;
    const w = (at: readonly [number, number]) => worldPointFromArtwork(project, stamp, [at[0], at[1]], lift);
    const span = cutSpan(d, cut);
    vp.setMarks(span ? [span.map(w)] : [], cut.pts.filter(complete).map(w));
  }, [project, lineCut, pieceSel, splitLine]);

  // The chosen side of a part, or artwork pieces selected in the 2D view (or the pieces panel): their outlines on the stamp, at
  // each piece's top, so the same selection shows in 3D.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (face?.project === project) return vp.setHighlight(face.loops, false, face.fill);
    const stamp = pieceSel.stampId ? project.nodes[pieceSel.stampId] : undefined;
    const d = stamp?.kind === 'stamp' ? stamp.artwork.design : undefined;
    if (!stamp || stamp.kind !== 'stamp' || !d || !stamp.visible) return vp.setHighlight(null);
    const height = new Map(d.treatments.map((t) => [t.id, t.heightMm]));
    const loops: Vec3[][] = [];
    for (const id of livePieces(stamp, pieceSel)) {
      const e = d.entities.find((x) => x.id === id);
      if (!e || e.excluded) continue;
      const h = height.get(e.treatmentId) ?? 0;
      for (const g of piecesRegions(d, [id])) for (const ring of [g.outer, ...g.holes]) loops.push(ring.map((q) => worldPointFromArtwork(project, stamp, [q[0], q[1]], stamp.settings.mode === 'emboss' ? -h : h)));
    }
    vp.setHighlight(loops);
  }, [pieceSel, project, face]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (!hover || tool !== 'select') return vp.setHighlight(null, true);
    const { stamp, id } = hover;
    const d = stamp.artwork.design!;
    const e = d.entities.find(e => e.id === id)!;
    const h = d.treatments.find(t => t.id === e.treatmentId)?.heightMm ?? 0;
    const loops = (outlines.get(e) ?? []).flatMap(g => [g.outer, ...g.holes].map(ring =>
      ring.map(q => worldPointFromArtwork(project, stamp, [q[0], q[1]], stamp.settings.mode === 'emboss' ? -h : h))));
    vp.setHighlight(loops, true);
  }, [hover, project, tool]);

  // The row under the pointer in the object list: its part stands out here.
  const pointedRow = useWorkspace((s) => s.pointedRow);
  useEffect(() => { viewportRef.current?.setPointed(pointedRow && project.nodes[pointedRow] ? rootOf(project, pointedRow) : hover ? null : hoverId); }, [pointedRow, project, hoverId, hover]);

  // Measure tool: the picked exact points and the distance between them.
  useEffect(() => {
    const on = tool === 'measure';
    viewportRef.current?.setMeasure(on ? (measure.a?.point ?? null) : null, on ? (measure.b?.point ?? null) : null, (mm) => L.len(mm));
  }, [measure, tool, L]);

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
      const provisional = preview?.id === id ? preview : null;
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
        error: !!r?.error,
      });
    }
    vp.setItems(items);
  }, [project, results, meshes, selection, side, preview, catalog, only]);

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
    const mode = gizmoMode === 'scale' && (roots.length !== 1 || first.kind !== 'primitive') ? 'translate' : gizmoMode;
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
    showObjectMenu(e.clientX, e.clientY, id);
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
      <PlateBar />
      {picture && !splitter && view === '3d' && (
        <div className="picture-room">
          <div role="toolbar" aria-label="Picture tools" className="picture-bar"><PictureActions stamp={picture} /></div>
        </div>
      )}
      {picture && view !== '2d' && !splitter && !cutting && tool === 'select' && selectedPieces.length > 0 && <StampSliders stamp={picture} ids={selectedPieces} />}
      <LineGhost />
      {preview && view !== '2d' && <span className="viewport-hint" style={{ top: 'auto', bottom: 40 }}>Quick preview &middot; Building exact stamp&hellip;</span>}
      {ready && <ViewCube />}
      <DetailPanel />
      {!splitter && <CookieHover host={host} />}
      {tool !== 'select' && (
        <div className="viewport-hint">
          {tool === 'workplane'
            ? simple ? 'Click the surface you want to build on · Esc to stop' : 'Click a face to set the workplane · click empty space to reset · Esc to cancel'
            : simple ? 'Click a surface to put the part on it · Esc to stop' : 'Click a face to place the selected object on it · Esc to cancel'}
        </div>
      )}
    </div>
  );
}

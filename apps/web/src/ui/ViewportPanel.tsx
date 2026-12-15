import { useEffect, useRef, useState } from 'react';
import { aabb, quatFromEulerDeg, mat4, type Vec3 } from '@charm-studio/core';
import { rootOf, topLevelSelection, transformToMatrix, type PrimitiveKind } from '@charm-studio/document';
import { Viewport, everythingDetail, finishFromFilament, type ViewItem } from '@charm-studio/render';
import { PhotorealPanel } from './PhotorealPanel';
import { DetailPanel } from './DetailPanel';
import { fmt } from './expr';
import { docStore, toast, useApp, viewportRef } from '../state/app';
import { geometryFor, slotOf, usePrinting } from '../printing/printing';
import { ViewCube } from './ViewCube';
import { PlateBar } from './PlateBar';
import { artworkPayload, carriesArtwork } from './ArtworkView';
import { dropOnStamp } from '../state/artwork';
import { artDrag } from '../state/artDrag';
import { keyLabel } from '../state/keyBindings';
import { artTarget, footprint, shapePlan, type ShapeOptions } from '../state/placement';
import { artworkPointFromWorld, worldPointFromArtwork } from '../state/artworkFrame';
import { activeLineCut, complete, cutSpan, lineCutPick } from '../state/lineCut';
import { piecesRegions } from '../state/design';
import { livePieces, useWorkspace } from '../state/workspace';
import { useSimple } from '../state/uiMode';
import { openAddPanel } from './Library';
import * as A from '../state/actions';
import { rightClickTracker, showMenu } from './ContextMenu';
import { showObjectMenu } from './objectMenu';
import { useCookiePreview } from './cookiePreview';
import {
  addPrimitiveAt,
  faceTransform,
  addPrimitiveOnFace,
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

export function ViewportPanel() {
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
  const measure = useApp((s) => s.measure);
  const lineCut = useWorkspace((s) => s.lineCut);
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const cutting = !!lineCut;
  const simple = useSimple();
  useCookiePreview();

  useEffect(() => {
    const vp = new Viewport(host.current!);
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
      if (additive) toggleSelection(id);
      else setSelection([id]);
    };
    vp.onBoxSelect = (ids, additive) => {
      const unlocked = ids.filter((id) => !docStore.project.nodes[id]?.locked);
      setSelection(additive ? [...useApp.getState().selection, ...unlocked] : unlocked);
    };
    vp.onGizmoEnd = (r) => commitGizmo(r);
    vp.onProgress = (samples, total) => {
      // Throttled: the panel shows progress in steps, and always the final count.
      if (samples === total || samples % 4 === 1) useApp.setState({ photoreal: { samples, total } });
    };
    vp.onHover = (hit) => {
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

  // Detail level; holding V shows everything for a moment.
  useEffect(() => {
    viewportRef.current?.setDetail(detailPeek ? everythingDetail() : detail);
  }, [detail, detailPeek]);

  // Dimensions of the selection from the exact kernel bounds, as the status bar measures them, and
  // only while those bounds describe the current document (never stale or display-mesh sizes).
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const current = resultsProject === project;
    const boxes = current ? selection.map((id) => results.get(id)?.bounds).filter((b): b is NonNullable<typeof b> => !!b) : [];
    vp.setDimensions(boxes.length ? aabb.unionAll(boxes) : null, (mm) => `${fmt(mm)} mm`);
  }, [project, results, resultsProject, selection]);

  // A line cut in progress (W-09): its points and the part it removes, drawn on the stamp's artwork
  // at the line's top (raised) or on the working face (engraved), the same marks as in 2D.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const stamp = lineCut ? project.nodes[lineCut.stampId] : undefined;
    const d = stamp?.kind === 'stamp' ? stamp.artwork.design : undefined;
    const cut = stamp?.kind === 'stamp' && d ? activeLineCut(stamp, lineCut, pieceSel) : null;
    if (!cut || !d || stamp?.kind !== 'stamp') return void vp.setMarks([]);
    const line = d.entities.find((e) => e.id === cut.id);
    const lift = stamp.settings.mode === 'emboss' ? (d.treatments.find((t) => t.id === line?.treatmentId)?.heightMm ?? 0) : 0;
    const w = (at: readonly [number, number]) => worldPointFromArtwork(project, stamp, [at[0], at[1]], lift);
    const span = cutSpan(d, cut);
    vp.setMarks(span ? [span.map(w)] : [], cut.pts.filter(complete).map(w));
  }, [project, lineCut, pieceSel]);

  // Artwork pieces selected in the 2D view (or the pieces panel): their outlines on the stamp, at
  // each piece's top, so the same selection shows in 3D.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const stamp = pieceSel.stampId ? project.nodes[pieceSel.stampId] : undefined;
    const d = stamp?.kind === 'stamp' ? stamp.artwork.design : undefined;
    if (!stamp || stamp.kind !== 'stamp' || !d || !stamp.visible) return vp.setHighlight(null);
    const height = new Map(d.treatments.map((t) => [t.id, t.heightMm]));
    const loops: Vec3[][] = [];
    for (const id of livePieces(stamp, pieceSel)) {
      const e = d.entities.find((x) => x.id === id);
      if (!e || e.excluded) continue;
      const h = height.get(e.treatmentId) ?? 0;
      for (const g of piecesRegions(d, [id])) for (const ring of [g.outer, ...g.holes]) loops.push(ring.map((q) => worldPointFromArtwork(project, stamp, [q[0], q[1]], h)));
    }
    vp.setHighlight(loops);
  }, [pieceSel, project]);

  // Measure tool: the picked exact points and the distance between them.
  useEffect(() => {
    const on = tool === 'measure';
    viewportRef.current?.setMeasure(on ? (measure.a?.point ?? null) : null, on ? (measure.b?.point ?? null) : null, (mm) => `${fmt(mm, 4)} mm`);
  }, [measure, tool]);

  // Sync display items: root objects only (groups display their boolean result).
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const selRoots = new Set(topLevelSelection(project, selection));
    const items: ViewItem[] = [];
    for (const id of project.rootIds) {
      const n = project.nodes[id];
      if (!n || !n.visible) continue;
      const r = results.get(id);
      let key = r?.meshKey ?? undefined;
      if (!key || !meshes.has(key)) key = shownMeshKey.get(id);
      const mesh = key ? meshes.get(key) : undefined;
      if (!key || !mesh) continue;
      shownMeshKey.set(id, key);
      const slot = slotOf(project, id);
      items.push({
        id,
        meshKey: key,
        mesh,
        matrix: transformToMatrix(n.transform),
        // Parts show their filament's colour once the project lists filaments (spec §14.2).
        color: slot?.hex ?? n.color,
        finish: slot ? finishFromFilament(slot.type, slot.name) : 'basic',
        role: n.role,
        selected: selRoots.has(id),
        locked: n.locked,
        error: !!r?.error,
      });
    }
    vp.setItems(items);
  }, [project, results, meshes, selection]);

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
    const roots = topLevelSelection(project, selection).filter((id) => {
      const n = project.nodes[id];
      return n && n.visible && !n.locked;
    });
    // While a line is being cut the clicks on the stamp pick points, so the move handles are hidden.
    if (tool !== 'select' || roots.length === 0 || cutting) {
      vp.setGizmo([], gizmoMode, null, { move: null, rotateDeg: null });
      return;
    }
    const first = project.nodes[roots[0]!]!;
    const pivot = mat4.compose(first.transform.position, roots.length === 1 ? quatFromEulerDeg(first.transform.rotation) : [0, 0, 0, 1]);
    const mode = gizmoMode === 'scale' && (roots.length !== 1 || first.kind !== 'primitive') ? 'translate' : gizmoMode;
    const s = project.settings;
    vp.setGizmo(roots, mode, pivot, {
      move: s.snapEnabled ? s.snapMm : null,
      rotateDeg: s.snapEnabled ? s.rotationSnapDeg : null,
    });
  }, [project, selection, gizmoMode, tool, cutting]);

  // Artwork dragged over the view (W-06): the stamp face it would attach to lights up, with a ghost
  // of the piece at the exact landing point, and a label names the target.
  const [dropHint, setDropHint] = useState<{ x: number; y: number; left: boolean; text: string; ok: boolean } | null>(null);
  const dragFrame = useRef(0);
  const clearDrop = () => {
    cancelAnimationFrame(dragFrame.current);
    viewportRef.current?.setDropPreview(null);
    setDropHint(null);
  };
  const previewDrop = (e: { clientX: number; clientY: number; altKey: boolean }, artwork: boolean) => {
    const { clientX, clientY, altKey } = e;
    cancelAnimationFrame(dragFrame.current);
    dragFrame.current = requestAnimationFrame(() => {
      const vp = viewportRef.current, box = host.current?.getBoundingClientRect();
      if (!vp || !box) return;
      const p = docStore.project, drag = artDrag(), from = drag ? `${drag.label} → ` : '';
      // Near the right edge the label goes on the pointer's left, so it is never cut off.
      const hint = (ok: boolean, text: string) => setDropHint({ x: clientX - box.left, y: clientY - box.top, left: box.right - clientX < 260, ok, text });
      if (artwork) {
        const t = artTarget(vp, { clientX, clientY }, p, useApp.getState().selection, useWorkspace.getState().placeMode);
        if (!t.ok) {
          vp.setDropPreview(null);
          return hint(false, t.reason);
        }
        const world = (x: number, y: number) => worldPointFromArtwork(p, t.stamp, [x, y]);
        vp.setDropPreview({
          face: t.stamp.artwork.silhouette.flatMap((g) => [g.outer, ...g.holes].map((r) => r.map((q) => world(q[0], q[1])))),
          ghost: (drag?.outlines ?? []).map((r) => r.map(([x, y]) => world(x + t.at[0], y + t.at[1]))),
          at: world(t.at[0], t.at[1]),
        });
        return hint(true, `${from}${t.stamp.name}${simple ? '' : ', artwork base'}`);
      }
      const kind = drag?.primitive;
      if (!kind) return;
      const plan = shapePlan(vp, { clientX, clientY }, p, useApp.getState().selection, kind, placeOptions(altKey));
      if (!plan.ok) {
        vp.setDropPreview(null);
        return hint(false, plan.reason);
      }
      const o = placeOptions(altKey);
      const t = plan.on === 'face' ? faceTransform(kind, plan.hit.point, plan.hit.normal, { offsetMm: o.offsetMm, snap: o.snapMm !== null }) : plan.transform;
      const base = footprint(kind, t);
      vp.setDropPreview({ face: [], ghost: [base], at: [0, 1, 2].map((a) => (base[0]![a]! + base[2]![a]!) / 2) as Vec3 });
      hint(true, `${from}${plan.label}${o.offsetMm ? `, ${fmt(o.offsetMm)} mm off` : ''}`);
    });
  };
  /** The status bar's placement settings; Alt ignores the grid for this drop. */
  const placeOptions = (alt: boolean): ShapeOptions => {
    const { placeMode, placeOffsetMm } = useWorkspace.getState(), s = docStore.project.settings;
    return { mode: placeMode, offsetMm: placeOffsetMm, snapMm: s.snapEnabled && !alt ? s.snapMm : null };
  };

  const onDrop = (e: React.DragEvent) => {
    clearDrop();
    const vp = viewportRef.current;
    const p = docStore.project, selection = useApp.getState().selection;
    // Artwork (shape, text or picture): lands on the artwork base of the stamp under the cursor
    // (its height on the model is ignored, so existing raised artwork never lifts it).
    const art = artworkPayload(e.dataTransfer);
    if (art) {
      e.preventDefault();
      if (vp) void dropOnStamp(artTarget(vp, e, p, selection, useWorkspace.getState().placeMode), art);
      return;
    }
    const kind = e.dataTransfer.getData('application/x-charm-studio-primitive') as PrimitiveKind;
    if (!kind) return;
    e.preventDefault();
    if (!vp) return;
    // The same plan as the preview: one undo step, in world coordinates.
    const o = placeOptions(e.altKey);
    const plan = shapePlan(vp, e, p, selection, kind, o);
    if (!plan.ok) return toast(`${plan.reason}.`, 'warning');
    if (plan.on === 'face') void addPrimitiveOnFace(kind, plan.hit, { offsetMm: o.offsetMm, snap: o.snapMm !== null });
    else addPrimitiveAt(kind, plan.transform);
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
        simple && { label: 'Add something', testId: 'menu-add', run: openAddPanel },
        { label: simple ? 'Select everything' : 'Select all', keys: keyLabel('selectAll'), disabled: !p.rootIds.length, testId: 'menu-select-all', run: () => A.selectAll() },
        { label: simple ? 'See everything' : 'Fit all', keys: keyLabel('fitAll'), disabled: !p.rootIds.length, testId: 'menu-fit-all', run: () => A.fitAll() },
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
      onDragOver={(e) => {
        const art = carriesArtwork(e.dataTransfer);
        const basic = e.dataTransfer.types.includes('application/x-charm-studio-primitive');
        if (art || basic) {
          previewDrop(e, art);
          e.preventDefault();
        }
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) clearDrop(); }}
      onDrop={onDrop}
      onPointerDownCapture={(e) => rightClick.down(e)}
      onContextMenu={onMenu}
    >
      {dropHint && <div className={`drop-hint${dropHint.ok ? '' : ' bad'}`} data-testid="drop-hint" style={{ left: dropHint.x + (dropHint.left ? -14 : 14), top: dropHint.y + 14, transform: dropHint.left ? 'translateX(-100%)' : undefined }}>{dropHint.text}</div>}
      <PlateBar />
      {ready && <ViewCube />}
      {renderMode === 'photoreal' && <PhotorealPanel />}
      <DetailPanel />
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

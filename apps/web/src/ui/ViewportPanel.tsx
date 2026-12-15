import { useEffect, useRef } from 'react';
import { aabb, quatFromEulerDeg, mat4 } from '@charm-studio/core';
import { commands, rootOf, topLevelSelection, transformToMatrix, type PrimitiveKind } from '@charm-studio/document';
import { Viewport, everythingDetail, finishFromFilament, type ViewItem } from '@charm-studio/render';
import { PhotorealPanel } from './PhotorealPanel';
import { DetailPanel } from './DetailPanel';
import { fmt } from './expr';
import { docStore, useApp, viewportRef } from '../state/app';
import { geometryFor, slotOf, usePrinting } from '../printing/printing';
import { PlateBar } from './PlateBar';
import { artworkPayload, carriesArtwork } from './ArtworkView';
import { dropOnStamp, showStamp } from '../state/artwork';
import * as A from '../state/actions';
import { setPrefs, stampOf, useWorkspace } from '../state/workspace';
import { rightClickTracker, showMenu } from './ContextMenu';
import { useCookiePreview } from './cookiePreview';
import {
  addPrimitive,
  addPrimitiveAtPlatePoint,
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
  useCookiePreview();

  useEffect(() => {
    const vp = new Viewport(host.current!);
    viewportRef.current = vp;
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
    if (tool !== 'select' || roots.length === 0) {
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
  }, [project, selection, gizmoMode, tool]);

  const onDrop = (e: React.DragEvent) => {
    // Artwork (shape, text or picture): lands on the artwork base of the stamp under the cursor
    // (its height on the model is ignored, so existing raised artwork never lifts it).
    const art = artworkPayload(e.dataTransfer);
    if (art) {
      e.preventDefault();
      void dropOnStamp(viewportRef.current?.pick(e, false) ?? null, art);
      return;
    }
    const kind = e.dataTransfer.getData('application/x-charm-studio-primitive') as PrimitiveKind;
    if (!kind) return;
    e.preventDefault();
    const vp = viewportRef.current;
    if (!vp) return;
    // Dropped on an object: rest on that exact face. On the plate: at that plate point.
    // Both are a single undo step and use world coordinates, whatever the active workplane.
    const hit = vp.pick(e, false);
    if (hit) {
      void addPrimitiveOnFace(kind, hit);
      return;
    }
    const at = vp.pickPlate(e);
    if (at) addPrimitiveAtPlatePoint(kind, at);
    else void addPrimitive(kind);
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
        { label: 'Select all', keys: 'Ctrl+A', disabled: !p.rootIds.length, testId: 'menu-select-all', run: () => A.selectAll() },
        { label: 'Fit all', keys: 'Home', disabled: !p.rootIds.length, testId: 'menu-fit-all', run: () => A.fitAll() },
      ]);
      return;
    }
    let ids = useApp.getState().selection;
    if (!ids.includes(id)) {
      setSelection([id]);
      ids = [id];
    }
    const nodes = ids.map((k) => p.nodes[k]!).filter(Boolean);
    const n = p.nodes[id]!;
    const locked = nodes.some((x) => x.locked);
    const stamp = ids.length === 1 ? stampOf(p, id) : null;
    // Every action works on the objects this menu was opened for: they are made the selection
    // again first, and nothing happens if one of them is gone.
    const on = (act: () => void) => () => {
      const now = docStore.project;
      if (!ids.every((k) => now.nodes[k])) return;
      const sel = useApp.getState().selection;
      if (sel.length !== ids.length || !ids.every((k) => sel.includes(k))) setSelection(ids);
      act();
    };
    showMenu(e.clientX, e.clientY, n.name, [
      stamp && { label: 'Edit artwork', testId: 'menu-edit-artwork', run: on(() => {
        if (useWorkspace.getState().view === '3d') setPrefs({ view: 'split' });
        showStamp(stamp.id);
      }) },
      stamp && 'separator',
      { label: 'Duplicate', keys: 'Ctrl+D', disabled: locked, testId: 'menu-duplicate', run: on(() => A.duplicateSelection()) },
      ids.length > 1 && { label: 'Group', keys: 'Ctrl+G', disabled: locked, testId: 'menu-group', run: on(() => void A.groupSelection()) },
      nodes.some((x) => x.kind === 'group') && { label: 'Ungroup', keys: 'Ctrl+Shift+G', disabled: locked, testId: 'menu-ungroup', run: on(() => A.ungroupSelection()) },
      'separator',
      { label: 'Fit to view', testId: 'menu-fit', run: on(() => A.fitSelection()) },
      { label: 'Hide', keys: 'H', testId: 'menu-hide', run: on(() => commands.setVisible(docStore, ids, false)) },
      { label: locked ? 'Unlock' : 'Lock', testId: 'menu-lock', run: on(() => commands.setLocked(docStore, ids, !locked)) },
      'separator',
      { label: ids.length > 1 ? `Delete ${ids.length} objects` : 'Delete', keys: 'Del', danger: true, disabled: locked, testId: 'menu-delete', run: on(() => A.deleteSelection()) },
    ]);
  };

  return (
    <div
      className={`viewport tool-${tool}`}
      ref={host}
      data-testid="viewport"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-charm-studio-primitive') || carriesArtwork(e.dataTransfer)) e.preventDefault();
      }}
      onDrop={onDrop}
      onPointerDownCapture={(e) => rightClick.down(e)}
      onContextMenu={onMenu}
    >
      <PlateBar />
      {renderMode === 'photoreal' && <PhotorealPanel />}
      <DetailPanel />
      {tool !== 'select' && (
        <div className="viewport-hint">
          {tool === 'workplane' ? 'Click a face to set the workplane · click empty space to reset · Esc to cancel' : 'Click a face to place the selected object on it · Esc to cancel'}
        </div>
      )}
    </div>
  );
}

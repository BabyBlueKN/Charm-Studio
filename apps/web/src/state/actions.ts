import { objectsChosen } from './workspace';
import { closePages } from './pages';
import { readProjectFile } from './readProjectFile';
import { keyLabel } from './keyBindings';
import { leaveModel } from '../split/model';
import { layersFor, loadCatalog, planArrange, tellUnplaced } from '../printing/printing';
import { aabb, mat4, vec3, type Aabb, type Vec3 } from '@charm-studio/core';
import { nearestFree } from './nearestFree';
import {
  commands,
  hasFixedPrintPart,
  FILE_EXTENSION,
  matrixToTransform,
  checkLength,
  MAX_PROJECT_CHARS,
  primitiveDefs,
  profileSize,
  rootOf,
  topLevelSelection,
  transformToMatrix,
  worldMatrix,
  type Axis,
  type AlignMode,
  type NodeId,
  type PrimitiveKind,
  type Role,
  type Workplane,
  createProject,
  DocumentStore,
  defaultFeature,
  FEATURE_LABELS,
  type FeatureKind,
  type ImportedPart,
  type FaceInfo,
} from '@charm-studio/document';
import { CUTTER_MISMATCH, mismatchedCutters, backwardsNote, stampsBackwards, wordCheck, wordWarnings } from './backwards';
import { looseParts } from './flow';
import { joinModel, modelIn } from './joinModel';
import { cutPlace, useSplit } from './split';
import { turnedDown } from './wayUp';
import type { ExactFaceHit, PropertiesResult } from '@charm-studio/kernel/browser';
import { isLong } from '@charm-studio/persistence';
import { faceXDir, fileNameFor, joinDesigns, NotNow, onSide, restOnFace, sidesOf, solidZones, type Project, type Transform } from '@charm-studio/document';
import { downloadBytes, safeFileName } from '@charm-studio/io';
import type { DetailFlags, GizmoResult, RenderMode } from '@charm-studio/render';
import { designName, keepBeforeLeaving, openedDesign, readDesign, tellOlder } from './designs';
import { textOf } from './longTexts';
import { keepLeftovers, newest, type Opened } from './newest';
import { clearWhenKept, fileOfTab, linkFile, loadEmpty, notSavedInTab, restoreTabs, goToPlace, onlyIn, roomForDesign, rowOf, sameFile, savedInTab, saveTabs, showDesign, useTabs, whoseFile, withOwnId } from './tabs';
import { isJoined, useUiMode } from './uiMode';
import { boundsOf, DETAIL_STORAGE_KEY, docStore, kernel, localBoundsOf, markSaved, onShownSide, resultsAreCurrent, staysHere, storage, tessellationFor, toast, useApp, viewportRef, type Tool } from './app';
import { didNotWork, partsNotReady, plural, tooLargeWords, withDetails } from './wording';
import type { WayGoal } from '@charm-studio/mesh';
import * as Comlink from 'comlink';
import type { WayUpApi } from './wayUp.worker';
import { lengths } from './units';
import { keepLines } from './pictureLines';
import { takeTyped, wordsSettled } from './textEdit';

const sel = () => useApp.getState().selection;
const project = () => docStore.project;

function run(label: string, fn: () => void): void {
  try {
    fn();
  } catch (e) {
    if (e instanceof NotNow) return;
    toast(didNotWork(label, e), 'error');
  }
}

/**
 * Actions that need exact bounds wait until the kernel has evaluated the latest state, and refuse
 * to run on results that do not match the current document (failed or stale evaluation).
 */
async function withBounds(label: string, fn: () => void): Promise<void> {
  const here = staysHere(label);
  const ok = await kernel.whenIdle();
  if (!here()) return;
  if (!ok || !resultsAreCurrent()) {
    toast(partsNotReady(label, kernel.lastError), 'error', 7000);
    return;
  }
  run(label, fn);
}

// ---------------------------------------------------------------- placement on faces

/** Snap only the in-plane components of horizontal faces; other faces keep the exact point. */
function snapOnPlane(p: Vec3, n: Vec3): Vec3 {
  if (Math.abs(Math.abs(n[2]) - 1) < 1e-9) {
    const s = snapVec([p[0], p[1], 0]);
    return [s[0], s[1], p[2]];
  }
  return p;
}

function placementOnFace(point: Vec3, normal: Vec3, localBounds: Aabb, mirror: [boolean, boolean, boolean]): Transform {
  return restOnFace(snapOnPlane(point, vec3.normalize(normal)), normal, localBounds, mirror);
}

/**
 * Exact face point and normal on the trimmed B-rep face. Returns null (with a message) if the
 * face cannot be resolved exactly, or if the document changed while the kernel was answering:
 * display triangles are never used to define persistent geometry. `describe` also measures the face.
 */
export async function exactHit(hit: { id: NodeId; point: Vec3; normal: Vec3 }, label: string, describe = false): Promise<ExactFaceHit | null> {
  const p = project();
  const root = rootOf(p, hit.id);
  let exact: ExactFaceHit | null;
  try {
    exact = await kernel.resolveFace({ nodes: p.nodes, rootIds: p.rootIds, id: root, point: hit.point, normal: hit.normal, describe });
  } catch (e) {
    toast(didNotWork(label, e), 'error');
    return null;
  }
  if (project() !== p) {
    toast('The design changed while you clicked. Click the same place again.', 'warning');
    return null;
  }
  if (!exact) {
    toast('There is no flat side exactly there. Click closer to the middle of a side.', 'warning');
    return null;
  }
  return exact;
}

export function setSelection(ids: NodeId[]): void {
  objectsChosen();
  useApp.setState({ selection: [...new Set(ids)].filter((id) => project().nodes[id]) });
}

export function toggleSelection(id: NodeId): void {
  const s = sel();
  setSelection(s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
}

export function selectAll(): void {
  setSelection(project().rootIds.filter((id) => onShownSide(id) && project().nodes[id]?.visible && !project().nodes[id]?.locked));
}

/** A free place along +X for something of this size, so new objects don't overlap others. Null when another design was opened meanwhile. */
export async function freePlace(size: Vec3): Promise<Vec3 | null> {
  // Uses one snapshot: the bounds and the object list must describe the same document state.
  const here = staysHere('Add');
  const ok = await kernel.whenIdle();
  if (!here()) return null;
  const p = project();
  const boxes = ok && resultsAreCurrent() ? p.rootIds.map((id) => boundsOf(id)).filter((b): b is Aabb => !!b) : [];
  for (let i = 0; i < 40; i++) {
    const x = i * (size[0] + 5);
    const candidate: Aabb = { min: [x - size[0] / 2 - 2, -size[1] / 2 - 2, 0], max: [x + size[0] / 2 + 2, size[1] / 2 + 2, size[2]] };
    if (!boxes.some((b) => overlaps(b, candidate))) return [x, 0, 0];
  }
  return [0, 0, 0];
}

/** Place a new object in free space on the active workplane (or at a given plate point). */
export async function addPrimitive(kind: PrimitiveKind, at?: Vec3): Promise<void> {
  const offset = at ? snapVec(at) : project().settings.workplane ? ([0, 0, 0] as Vec3) : await freePlace(primitiveDefs[kind].size(primitiveDefs[kind].defaults));
  if (!offset) return;
  run('Add', () => {
    const id = commands.addPrimitive(docStore, kind, { offset });
    setSelection([id]);
  });
}

/** One click in the list of Edit (owner's walk, 2026-12-31): in sight and free, whatever stands in the middle. */
export async function addNear(kind: PrimitiveKind): Promise<void> {
  if (project().settings.workplane) return addPrimitive(kind);
  const here = staysHere('Add'), ok = await kernel.whenIdle();
  if (!here()) return;
  const boxes = ok && resultsAreCurrent() ? project().rootIds.map((id) => boundsOf(id)).filter((b): b is Aabb => !!b) : [];
  const { snapEnabled, snapMm } = project().settings;
  await addPrimitive(kind, nearestFree(boxes, primitiveDefs[kind].size(primitiveDefs[kind].defaults), snapEnabled ? snapMm : 0));
}

function overlaps(a: Aabb, b: Aabb): boolean {
  return a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[1] < b.max[1] && a.max[1] > b.min[1];
}

function snapVec(v: Vec3): Vec3 {
  const { snapEnabled, snapMm } = project().settings;
  if (!snapEnabled) return v;
  return [Math.round(v[0] / snapMm) * snapMm, Math.round(v[1] / snapMm) * snapMm, v[2]];
}

export function deleteSelection(): void {
  const ids = editableSelection();
  if (ids.length === 0) return;
  const before = project();
  let followers: NodeId[] = [];
  run('Delete', () => {
    followers = commands.delete(docStore, ids);
  });
  if (followers.length) toast(`Also deleted ${followers.map((id) => `"${before.nodes[id]?.name ?? 'cutter'}"`).join(', ')}, which follow${followers.length === 1 ? 's' : ''} the deleted stamp. Undo brings both back.`, 'info', 6000);
  setSelection([]);
}

/** Selection minus locked nodes (locked objects cannot be edited). */
export function editableSelection(): NodeId[] {
  const p = project();
  return sel().filter((id) => {
    let cur: NodeId | null = id;
    while (cur) {
      const n: (typeof p.nodes)[string] | undefined = p.nodes[cur];
      if (!n) return false;
      if (n.locked) return false;
      cur = n.parentId;
    }
    return true;
  });
}

/** The last copy made, so "Copy again" can repeat the step the copy was moved by (W-39). */
let lastCopy: { from: NodeId[]; to: NodeId[] } | null = null;

export function duplicateSelection(): void {
  const ids = editableSelection();
  if (ids.length === 0) return;
  run('Copy', () => {
    const made = commands.duplicate(docStore, ids);
    lastCopy = { from: topLevelSelection(project(), ids), to: made };
    setSelection(made);
  });
}

/** How far the last copy is from its original, when the copies are what is selected now. */
export function copyStep(): Vec3 | null {
  const p = project();
  const sel = topLevelSelection(p, editableSelection());
  if (!lastCopy || !sel.length || sel.length !== lastCopy.to.length || !sel.every((id) => lastCopy!.to.includes(id))) return null;
  const a = p.nodes[lastCopy.from[0]!], b = p.nodes[lastCopy.to[0]!];
  if (!a || !b) return null;
  const d = vec3.sub(b.transform.position, a.transform.position);
  return d.every((v) => Math.abs(v) < 1e-6) ? null : d;
}

/** Copy the copies again, moved by the same step as last time: one undo step. */
export function repeatCopy(): void {
  const step = copyStep();
  if (!step) return toast('Copy a part and move the copy first. Copy again then repeats that move.', 'warning');
  const ids = lastCopy!.to;
  run('Copy again', () => {
    const made = commands.duplicate(docStore, ids, step);
    lastCopy = { from: ids, to: made };
    setSelection(made);
  });
}

/** Move the selected parts by a typed distance (W-39). */
export function moveBy(delta: Vec3): void {
  if (delta.every((v) => v === 0)) return;
  nudge(delta);
}

export async function groupSelection(): Promise<void> {
  const ids = topLevelOrSiblings(editableSelection());
  if (ids.length < 2) return toast('Select two or more parts first, then join them.', 'warning');
  // An opened 3D model has no exact shape to put in a group: the parts become one skin.
  if (modelIn(project(), ids)) return void (await joinModel(ids, 'join'));
  await withBounds('Join', () => setSelection([commands.group(docStore, ids, boundsOf)]));
}

/** Use the selection as-is if all share a parent; otherwise promote to top-level ancestors. */
function topLevelOrSiblings(ids: NodeId[]): NodeId[] {
  const p = project();
  const parents = new Set(ids.map((id) => p.nodes[id]?.parentId ?? null));
  return parents.size <= 1 ? ids : topLevelSelection(p, ids);
}

export function ungroupSelection(): void {
  const ids = editableSelection().filter((id) => project().nodes[id]?.kind === 'group');
  if (ids.length === 0) return toast('Select joined parts first, then split them up.', 'warning');
  run('Split up', () => setSelection(commands.ungroup(docStore, ids)));
}

/** Put a cut part back together, from one of its pieces. */
export function putBackTogether(piece: NodeId): void {
  run('Put back together', () => setSelection(commands.ungroup(docStore, [piece])));
}

/** Cut a part straight. The pieces are built and checked first: a cut that would spoil the part is not made. */
export async function cutInTwo(id: NodeId, axis: Axis, at: number): Promise<void> {
  if (useSplit.getState().trying) return;
  const before = project(), here = staysHere('Cut'), box = boundsOf(id);
  if (!box || !resultsAreCurrent()) return;
  useSplit.setState({ trying: true });
  let giveUp!: () => void;
  const givenUp = new Promise<null>((done) => (giveUp = () => done(null)));
  const long = setTimeout(() => useSplit.setState({ giveUp: () => { kernel.stopCut(); giveUp(); } }), 1500);
  try {
    const place = cutPlace(box, axis, at), trial = new DocumentStore(before), pieces = commands.cutStraight(trial, id, axis, place, box);
    const made = await Promise.race([kernel.canCut(trial.project, id, pieces), givenUp]);
    if (made === null) return toast('Stopped. Nothing was cut.', 'info');
    if (!here()) return;
    if (project() !== before) return toast('The design changed in the meantime. Please try again.', 'warning');
    if (!made) return toast('The part cannot be cut here without damage, so nothing was changed. Move the cut a little and try again.', 'warning', 7000);
    setSelection([commands.cutStraight(docStore, id, axis, place, box)[0]]);
    toast('Cut in two. Both parts are in the list.', 'success');
  } catch (e) {
    toast(didNotWork('Cut', e), 'warning');
  } finally {
    clearTimeout(long);
    useSplit.setState({ trying: false, giveUp: null });
  }
}

export function setRole(role: Role): void {
  const ids = editableSelection();
  if (ids.length === 0) return;
  run('Solid or cut-out', () => commands.setRole(docStore, ids, role));
}

export async function alignSelection(axis: Axis, mode: AlignMode): Promise<void> {
  const ids = editableSelection();
  if (ids.length < 2) return toast('Select two or more parts first, then line them up.', 'warning');
  await withBounds('Align', () => commands.align(docStore, ids, axis, mode, boundsOf));
}

export async function alignToKey(axis: Axis, mode: AlignMode): Promise<void> {
  const ids = editableSelection();
  if (ids.length < 2) return toast('Select the parts to line up, and last the part that should stay where it is.', 'warning');
  const key = ids[ids.length - 1]!;
  await withBounds('Align', () => commands.align(docStore, ids, axis, mode, boundsOf, key));
}

export async function distributeSelection(axis: Axis): Promise<void> {
  const ids = editableSelection();
  await withBounds('Distribute', () => commands.distribute(docStore, ids, axis, boundsOf));
}

export async function mirrorSelection(axis: Axis): Promise<void> {
  const ids = editableSelection();
  if (ids.length === 0) return;
  await withBounds('Mirror', () => commands.mirror(docStore, ids, axis, boundsOf));
}

export async function dropSelection(): Promise<void> {
  const ids = topLevelSelection(project(), editableSelection());
  if (ids.length === 0) return;
  await withBounds('Drop', () => commands.dropToPlate(docStore, ids, boundsOf));
}

export function nudge(delta: Vec3): void {
  const ids = topLevelSelection(project(), editableSelection());
  if (ids.length === 0) return;
  run('Move', () =>
    commands.setTransforms(
      docStore,
      ids.map((id) => {
        const t = project().nodes[id]!.transform;
        return { id, transform: { ...t, position: vec3.add(t.position, delta) } };
      }),
      'Nudge',
    ),
  );
}

export function setTool(tool: Tool): void {
  if (tool === 'placeOnFace' && topLevelSelection(project(), editableSelection()).length !== 1) {
    toast('Select one part first, then click the side to put it on.', 'warning');
    return;
  }
  useApp.setState({ tool });
}

/** Start measuring from nothing, or stop. */
export function toggleMeasure(): void {
  setTool(useApp.getState().tool === 'measure' ? 'select' : 'measure');
  useApp.setState({ measure: { a: null, b: null } });
}

/** An exact point, direction and frame of a side of a part. */
export interface ExactSide { point: Vec3; normal: Vec3; face: FaceInfo }

const buildsHere = () => {
  const key = keyLabel('workplane');
  toast(`You now build on this side: new parts land here. To go back, ${key ? `press ${key}` : 'choose Surface'} and click an empty spot.`, 'info');
};

/** Build on a flat side that is chosen already: from its middle, square to its edges. */
export function buildOnSide({ face }: ExactSide): void {
  run('Building on this side', () => commands.setWorkplane(docStore, { origin: face.origin, normal: face.axes.n, xDir: face.axes.x }));
  buildsHere();
}

/** Turn the part so that this side lies on the plate. */
export async function layOnPlate(id: NodeId, side: ExactSide): Promise<void> {
  const before = project(), here = staysHere('Put on the plate');
  const n = before.nodes[id];
  if (!n || n.parentId || hasFixedPrintPart(before, id)) return;
  try {
    const [mesh] = await kernel.exportMeshes(before, [id]);
    if (!here() || !mesh) return;
    if (project() !== before) return toast('The design changed in the meantime. Please try again.', 'warning');
    run('Put on the plate', () => commands.setTransform(docStore, id, turnedDown(n.transform, side.normal, mesh.positions)));
  } catch (e) {
    toast(didNotWork('Put on the plate', e), 'error');
  }
}

/** Measure from a side that is chosen already: the next click is the second one. */
export function measureFrom({ point, normal }: ExactSide): void {
  useApp.setState({ tool: 'measure', measure: { a: { point, normal }, b: null } });
}

/** Looked into, the face of the cut is none of the part's own: nothing is built on it, laid on it or measured from it. Says so; the tool stays for the next click. */
function cutOpen(hit: { inner?: true }): boolean {
  if (hit.inner) toast('Click a side of the part, not where it is cut open.', 'info');
  return !!hit.inner;
}
/** Set the workplane on a picked face, using the exact B-rep point and normal (undoable). */
export async function setWorkplaneFromHit(hit: { id: NodeId; point: Vec3; normal: Vec3; inner?: true }): Promise<void> {
  if (cutOpen(hit)) return;
  useApp.setState({ tool: 'select' });
  const exact = await exactHit(hit, 'Building on this side');
  if (!exact) return;
  const n = vec3.normalize(exact.normal);
  const wp: Workplane = { origin: exact.point, normal: n, xDir: faceXDir(n) };
  run('Building on this side', () => commands.setWorkplane(docStore, wp));
  buildsHere();
}

export function resetWorkplane(): void {
  useApp.setState({ tool: 'select' });
  if (project().settings.workplane) run('Building on this side', () => commands.setWorkplane(docStore, null));
}

/** Move the selected object so it rests on the clicked face (exact face, exact local bounds). */
export async function placeSelectionOnFace(hit: { id: NodeId; point: Vec3; normal: Vec3; inner?: true }): Promise<void> {
  if (cutOpen(hit)) return;
  useApp.setState({ tool: 'select' });
  const ids = topLevelSelection(project(), editableSelection());
  if (ids.length !== 1) return;
  const id = ids[0]!;
  if (rootOf(project(), hit.id) === id) return toast('Click a side of another part.', 'warning');
  const ok = await kernel.whenIdle();
  const lb = localBoundsOf(id);
  if (!ok || !resultsAreCurrent() || !lb) return toast(partsNotReady('Place on a side'), 'error');
  const before = project();
  const exact = await exactHit(hit, 'Place on face');
  if (!exact) return;
  if (project() !== before) return toast('The design changed while you clicked. Please try again.', 'warning');
  const n = project().nodes[id];
  if (!n) return;
  const t = placementOnFace(exact.point, exact.normal, lb, [...n.transform.mirror]);
  run('Place on face', () => commands.setTransform(docStore, id, t));
}

function wayUpWorker() {
  const worker = new Worker(new URL('./wayUp.worker.ts', import.meta.url), { type: 'module', name: 'way-up' });
  return { api: Comlink.wrap<WayUpApi>(worker), stop: () => worker.terminate() };
}

/** Compute suggestions only. Applying one is a separate, undoable action. */
export async function bestWayUpSelection(id: string, goal: WayGoal, signal: AbortSignal) {
  const before = project();
  const node = before.nodes[id];
  const here = staysHere('Best way up');
  const current = () => !signal.aborted && project() === before && here() && topLevelSelection(before, editableSelection())[0] === id;
  if (!node || hasFixedPrintPart(before, id)) return;
  const ok = await kernel.whenIdle();
  if (!current()) return;
  if (!ok || !resultsAreCurrent()) throw new Error(partsNotReady('Best way up', kernel.lastError));
  const [mesh] = await kernel.exportMeshes(before, [id]);
  if (!current() || !mesh) return;
  const worker = wayUpWorker();
  signal.addEventListener('abort', worker.stop);
  try {
    const result = await worker.api.choices(mesh.positions, mesh.indices, node.transform, goal);
    if (!current()) return;
    return { ...result, choose(index: number) {
      if (!current()) return;
      const pick = result.picks[index]!;
      if (pick.down[2] < -0.999999 && Math.abs(node.transform.position[2] - pick.transform.position[2]) < 1e-6) {
        return toast('This part is already that way up.', 'info');
      }
      run('Best way up', () => commands.setTransform(docStore, id, pick.transform));
      toast(`Turned so it needs about ${Math.round(pick.supportMm3)} mm³ of support. Undo puts it back.`, 'success');
    } };
  } finally {
    signal.removeEventListener('abort', worker.stop);
    worker.stop();
  }
}

/** Commit a gizmo drag as document commands. */
export function commitGizmo(r: GizmoResult): void {
  const ids = topLevelSelection(project(), editableSelection());
  if (ids.length === 0) return;
  if (r.mode === 'scale') {
    if (ids.length !== 1) return;
    const id = ids[0]!;
    const n = project().nodes[id]!;
    if (n.kind === 'group') return toast('A group cannot be resized. Resize the parts inside it instead.', 'warning');
    const { snapEnabled, snapMm } = project().settings;
    if (n.kind === 'profile') {
      const size = profileSize(n.regions, n.height);
      const factors = r.scale.map((f, i) => {
        if (Math.abs(Math.abs(f) - 1) < 1e-9) return 1;
        const target = Math.abs(size[i]! * f);
        const snapped = snapEnabled ? Math.max(snapMm, Math.round(target / snapMm) * snapMm) : target;
        return snapped / size[i]!;
      }) as Vec3;
      if (factors.every((f) => f === 1)) return;
      run('Resize', () => commands.resize(docStore, id, factors));
      return;
    }
    if (n.kind === 'cutter') return toast('The cutter follows its stamp. Resize the stamp and the cutter changes with it.', 'warning');
    if (n.kind === 'text') return toast('Change the letter size in the panel on the right.', 'warning');
    if (n.kind === 'stamp' && n.settings.backing.shape !== 'auto') {
      // Shaped backings: the gizmo sets the backing size; the design keeps its size.
      const info = useApp.getState().results.get(id)?.info;
      if (!info?.widthMm || !info.depthMm) return;
      const dragged = [0, 1].filter((i) => Math.abs(Math.abs(r.scale[i]!) - 1) > 1e-9);
      if (dragged.length === 0) return toast('Change the height of a stamp in its properties: stamp thickness, and how deep the picture presses.', 'warning');
      const snap = (v: number) => (snapEnabled ? Math.max(snapMm, Math.round(v / snapMm) * snapMm) : v);
      const b = n.settings.backing;
      const w = dragged.includes(0) ? snap(info.widthMm * Math.abs(r.scale[0]!)) : info.widthMm;
      const h = dragged.includes(1) ? snap(info.depthMm * Math.abs(r.scale[1]!)) : info.depthMm;
      const uniform = b.shape === 'square' || b.shape === 'circle';
      const s = Math.max(w, h);
      run('Resize', () => commands.setStampSettings(docStore, id, { backing: { ...b, sizing: 'manual', widthMm: uniform ? s : w, heightMm: uniform ? s : h } }));
      return;
    }
    if (n.kind === 'stamp' && n.artwork.text) return toast('This stamp is as big as its letters. Change the letter size in the panel on the right, or choose a stamp shape and resize that.', 'warning');
    if (n.kind === 'handle') return toast('Change the size of the handle in its properties.', 'warning');
    if (n.kind === 'lockPart') return toast('Lock parts come in one size, so that every lock fits every set.', 'warning');
    if (n.kind === 'stamp') {
      // The artwork scales in XY with its proportions; heights come from the stamp settings.
      const fs = profileSize(n.artwork.silhouette, 1);
      const dragged = [0, 1].filter((i) => Math.abs(Math.abs(r.scale[i]!) - 1) > 1e-9);
      if (dragged.length === 0) return toast('Change the height of a stamp in its properties: stamp thickness, and how deep the picture presses.', 'warning');
      const i = dragged[0]!;
      const target = Math.abs(fs[i]! * r.scale[i]!);
      const snapped = snapEnabled ? Math.max(snapMm, Math.round(target / snapMm) * snapMm) : target;
      const f = snapped / fs[i]!;
      if (f === 1) return;
      run('Resize', () => commands.resize(docStore, id, [f, f, 1]));
      return;
    }
    if (n.kind === 'mesh') {
      const factors = r.scale.map((f) => (Math.abs(Math.abs(f) - 1) < 1e-9 ? 1 : Math.abs(f))) as Vec3;
      if (!factors.every((f) => f === 1)) run('Resize', () => commands.resize(docStore, id, factors));
      return;
    }
    if (n.kind !== 'primitive') return toast('Change the size of this part in its drawing or its properties. The handles here only move and turn it.', 'warning');
    const def = primitiveDefs[n.primitive];
    // The drag has snapped the size already (state/partSnap); untouched dimensions are kept exactly.
    const factors = r.scale.map((f) => (Math.abs(Math.abs(f) - 1) < 1e-9 ? 1 : Math.abs(f))) as Vec3;
    if (factors.every((f) => f === 1)) return;
    run('Resize', () => {
      commands.resize(docStore, id, factors);
      const changedXY = factors[0] !== 1 || factors[1] !== 1;
      if (def.uniformXY && changedXY && factors[0] !== factors[1]) {
        const s = def.size((project().nodes[id] as typeof n).params);
        toast(`${def.label} stays round, so width and depth change together. It is now ${lengths().size(s)}`, 'info', 6000);
      }
    });
    return;
  }
  if (r.mode === 'translate') {
    if (r.move.every((d) => d === 0)) return;
    // A direction that was not dragged keeps its value as it was typed, and so does the turn.
    const moves = ids.map((id) => {
      const t = project().nodes[id]!.transform;
      return { id, transform: { ...t, position: t.position.map((v, a) => (r.move[a] ? v + r.move[a]! : v)) as Vec3 } };
    });
    return run('Move', () => commands.setTransforms(docStore, moves, 'Move'));
  }
  const updates = ids.map((id) => {
    const world = worldMatrix(project(), id);
    const next = mat4.multiply(r.delta, world);
    const t = matrixToTransform(next);
    // A pure rotation/translation never changes handedness, so keep the user's mirror flags
    // and recompute the rotation that reproduces the same matrix with them.
    const old = project().nodes[id]!.transform;
    if (old.mirror.some(Boolean)) {
      const flip = transformToMatrix({ position: [0, 0, 0], rotation: [0, 0, 0], mirror: old.mirror });
      const rot = matrixToTransform(mat4.multiply(next, flip)); // next · M⁻¹ (M is its own inverse)
      return { id, transform: { position: t.position, rotation: rot.rotation, mirror: [...old.mirror] as [boolean, boolean, boolean] } };
    }
    return { id, transform: t };
  });
  run('Rotate', () => commands.setTransforms(docStore, updates, 'Rotate'));
}

// ---------------------------------------------------------------- files

/** Saves run one at a time, in order, so an older write can never land after a newer one. */
let saveQueue: Promise<void> = Promise.resolve();

/** The latest run; closing My designs ends it. `buildingRun` is the one whose shapes the kernel works on. */
let togetherRun = 0, buildingRun = 0;
useApp.subscribe((s, prev) => { if (prev.designsOpen && !s.designsOpen) togetherRun++; });

/**
 * Several kept designs as one new design, to print them together: stamps and cutters on plates of
 * their own. The kept designs do not change. The shapes are built one design after another while My
 * designs is still open, so a long list never meets the time limit of a single build; closing the
 * page stops it. `told` hears which design is being built.
 */
export async function openTogether(ids: readonly string[], told: (n: number) => void): Promise<void> {
  const epoch = docStore.loadEpoch, revision = docStore.revision, mine = ++togetherRun;
  const stopped = () => togetherRun !== mine || docStore.loadEpoch !== epoch || docStore.revision !== revision;
  const quality = () => tessellationFor(useApp.getState().renderMode);
  let built = false;
  try {
    // First, so that the open design is joined as it is now when it is one of the chosen ones.
    await keepBeforeLeaving();
    if (stopped()) return;
    const list: Project[] = [];
    for (const id of ids) {
      const d = await readDesign(id);
      if (!d) throw new Error('One of these designs is not here any more.');
      if (d.older) tellOlder(id, d.older);
      list.push(d.project);
    }
    const all = joinDesigns(list, `${list.length} designs together`);
    let shown: Project | null = null;
    // Parts come design by design, so the first parts of the list are the first designs.
    let upTo = 0;
    for (const [i, d] of list.entries()) {
      if (stopped()) return;
      told(i + 1);
      upTo += d.rootIds.length;
      built = true;
      buildingRun = mine;
      shown = { ...all, rootIds: all.rootIds.slice(0, upTo) };
      kernel.update(shown, quality());
      if (!(await kernel.whenIdle())) throw new Error(kernel.lastError ?? `“${d.name}” could not be built.`);
    }
    if (stopped()) return;
    if (useApp.getState().resultsProject !== shown) throw new Error('The shapes were not ready. Please try again.');
    const at = planArrange(all, useApp.getState().results);
    const nodes = { ...all.nodes };
    for (const m of at?.moves ?? []) nodes[m.id] = { ...nodes[m.id]!, transform: m.transform };
    const ready: Project = { ...all, nodes, printing: { ...all.printing, plates: at?.plates ?? all.printing.plates } };
    closePages();
    built = false;
    roomForDesign();
    docStore.load(ready);
    openedDesign(null, false);
    useApp.setState({ selection: [], fileName: null });
    await fitWhenReady();
    if (at) tellUnplaced(ready, at);
    const printer = ready.printing.printer?.modelName;
    if (printer && list.some((d) => d.printing.printer?.modelId !== ready.printing.printer?.modelId)) toast(`Some of these designs were set to another printer. All are set to ${printer} now.`, 'info', 7000);
  } catch (e) {
    toast(withDetails('These designs did not open together.', e), 'error', 8000);
  } finally {
    // Stopped or failed: back to the shapes of the design that is still open.
    if (built && buildingRun === mine) kernel.update(docStore.project, quality());
  }
}

/** What is new or comes from a file as shapes is in the tile Edit of the 3D Editor. */
const toEdit = (): void => { const { tab, from } = useUiMode.getState(); if (tab === 'splitter' || tab === 'print') goToPlace(from === 'cookie' ? 'cookie' : 'editor'); };

/** A new design in a tab of its own; an empty tab is used again. */
export function newProject(): void {
  closePages();
  leaveModel();
  toEdit();
  roomForDesign();
  loadEmpty();
}

/**
 * Room for a cookie set. A design of only handles or locks is a print of its own, so the set gets a new
 * design and the two are not printed together. Call it right before adding the set.
 */
export function roomForSet(): void {
  const loose = looseParts(project());
  if (!loose) return;
  roomForDesign();
  loadEmpty();
  toast(`This is a new design. Your ${loose} are still in their own tab.`, 'info', 7000);
}

/** Show the whole design once it is built, if it is still the one on screen. */
export async function fitWhenReady(stillWanted = () => true): Promise<void> {
  const epoch = docStore.loadEpoch;
  await kernel.whenIdle();
  if (docStore.loadEpoch === epoch && stillWanted()) fitAll();
}

export function saveProject(saveAs = false): Promise<void> {
  // The design that is on screen now, also when an earlier save is still running and another one is shown by then.
  takeTyped();
  const asked = toSave();
  const next = saveQueue.then(() => saveNow(saveAs, docStore.loadEpoch === asked.epoch ? toSave() : asked));
  saveQueue = next.catch(() => undefined);
  return next;
}

const toSave = () => ({ epoch: docStore.loadEpoch, p: project(), revision: docStore.revision, tab: useTabs.getState().active, fileName: useApp.getState().fileName });

async function saveNow(saveAs: boolean, asked: ReturnType<typeof toSave>): Promise<void> {
  let { p, revision } = asked;
  const { epoch, tab } = asked, name = safeFileName(asked.fileName ?? fileNameFor(p), FILE_EXTENSION), own = fileOfTab(tab, p.id);
  let chosen: FileSystemFileHandleLike | null = null, theirs: Awaited<ReturnType<typeof whoseFile>> = null;
  /** A file that was chosen is empty from then on. What was in it of an open design may not be lost, nor count as saved. */
  const undo = async (): Promise<string | null> => {
    if (!chosen) return null;
    if (theirs) return await theirs.putBack() ? null : `“${chosen.name}” is empty now, and “${theirs.name}” could not be written back into it. Save “${theirs.name}” again.`;
    if (own && await sameFile(chosen, own)) notSavedInTab(tab, p);
    return null;
  };
  try {
    // Before a file is chosen, which empties it: a design that could not be opened again is not saved. A large one is written while the person chooses.
    checkLength(p);
    let text = textOf(p);
    text.catch(() => undefined);
    if (!isLong(p)) await text;
    let handle = own;
    if (window.showSaveFilePicker && (saveAs || !handle)) {
      handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'Charm Studio project', accept: { 'application/json': [FILE_EXTENSION] } }],
      });
      chosen = handle;
    }
    // Whose file it is comes before anything that can fail, so that what was in it can be put back.
    if (handle) theirs = await whoseFile(handle, tab);
    // Asked for the place first: a browser opens that window only right after the click. Then words that were just typed are drawn.
    await wordsSettled();
    if (docStore.loadEpoch === epoch) {
      const now = toSave();
      revision = now.revision;
      if (now.p !== p) { p = now.p; text = textOf(p); text.catch(() => undefined); }
    }
    if (handle) {
      if (theirs && !confirm(`“${handle.name}” is the file of “${theirs.name}”, which is open in another tab. Save “${designName(p)}” over it?`)) {
        const lost = await undo();
        if (lost) toast(`Nothing was saved. ${lost}`, 'error', 15_000); else toast('Nothing was saved. Save again and choose another name.', 'info', 7000);
        return;
      }
      // Whole before the file is touched.
      const whole = await text, w = await handle.createWritable();
      await w.write(new Blob([whole], { type: 'application/json' }));
      await w.close();
      // The next save of the other design must not take it back.
      theirs?.letGo();
      chosen = null;
    } else {
      const whole = await text;
      downloadBytes(typeof whole === 'string' ? new TextEncoder().encode(whole) : new Uint8Array(await whole.arrayBuffer()), name, 'application/json');
    }
    const savedAs = handle?.name ?? name;
    if (docStore.loadEpoch !== epoch) {
      // Another design is on screen by now: nothing about that one (file, name, saved state) may change.
      savedInTab(tab, p, handle, savedAs);
      toast(`Your earlier design is saved in ${savedAs}. The design you have open now is not linked to that file: save it on its own.`, 'info', 7000);
      return;
    }
    if (handle) linkFile(handle);
    useApp.setState({ fileName: savedAs });
    // Edits made while the write was in progress keep the document dirty.
    markSaved(revision);
    void keepLines();
    toast('Your project is saved.', 'success');
  } catch (e) {
    if ((e as { name?: string }).name === 'AbortError') return;
    const large = tooLargeWords(e);
    const lost = await undo(), words = large ?? withDetails('Your project was not saved. Try again, or save it under another name.', e);
    toast(lost ? `${lost} ${words}` : words, 'error', large || lost ? 15_000 : 8000);
  }
}

export function openShapes(p: Project): void {
  closePages();
  leaveModel();
  toEdit();
  roomForDesign();
  docStore.load(p);
  openedDesign(null, false);
  const first = p.rootIds.find(id => { const n = p.nodes[id]; return n?.kind === 'mesh' && n.paint; });
  useApp.setState({ selection: first ? [first] : [], fileName: null });
  void fitWhenReady();
}

/** The parts of a STEP file, in a tab of their own. Opening them is one undo step. */
export function openExactShapes(fileName: string, parts: readonly ImportedPart[]): void {
  closePages();
  leaveModel();
  toEdit();
  roomForDesign();
  docStore.load(createProject(fileName.replace(/\.[^.]*$/, '').trim().slice(0, 200) || undefined));
  openedDesign(null, false);
  // It holds nothing yet that could say what it is: exact shapes are a 3D design (W-82).
  if (isJoined()) { onlyIn('editor'); goToPlace('editor'); }
  const ids = commands.addImported(docStore, parts);
  useApp.setState({ selection: ids.length === 1 ? ids : [], fileName: null });
  void fitWhenReady();
}

// Decoding and validating millions of packed coordinates must not block the editor.
function readLargeProject(file: File): Promise<Project> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./projectFile.worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = () => { worker.terminate(); reject(Error('Could not read this project.')); };
    worker.onmessage = ({data}: MessageEvent<{project: Project} | {error: string}>) => {
      worker.terminate();
      if ('error' in data) reject(Error(data.error));
      else resolve(data.project);
    };
    worker.postMessage(file);
  });
}

/** Reads a design that was saved as a file. It is not opened. */
export async function readDesignFile(file: File): Promise<Project> {
  // Refuse oversized files before reading them (the parser checks the exact limit).
  // Letters with accents take more than one byte, and up to here every file still fits in one text.
  if (file.size > MAX_PROJECT_CHARS * 1.02) throw new Error(`This file is too big to open: ${(file.size / 2 ** 20).toFixed(0)} MB, and the most is ${Math.round(MAX_PROJECT_CHARS / 2 ** 20)} MB.`);
  return file.size > 4 * 1024 * 1024 ? readLargeProject(file) : readProjectFile(file);
}

export async function openProjectFile(file: File): Promise<void> {
  const epoch = docStore.loadEpoch;
  try {
    const p = await readDesignFile(file);
    // Validate first, then protect edits made while the file was being read.
    if (docStore.loadEpoch !== epoch) return;
    closePages();
    leaveModel();
    roomForDesign();
    docStore.load(withOwnId(p));
    openedDesign(null, true);
    // An empty project schedules no autosave, so the previous design's snapshot would stay this
    // tab's recovery record (review round 2, 2026-12-11). A non-empty one replaces it.
    if (p.rootIds.length === 0) clearWhenKept();
    useApp.setState({ selection: [], fileName: file.name });
    await fitWhenReady();
    toast(`Opened ${file.name}`, 'success');
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error', 8000);
  }
}

/** Open one of "My designs": its own tab when it is open already. */
export async function openDesign(id: string): Promise<void> {
  const epoch = docStore.loadEpoch;
  const leave = () => {
    closePages();
    leaveModel();
  };
  try {
    if (await showDesign(id, leave)) return;
    const d = await readDesign(id);
    if (!d) throw new Error('This design is not here any more.');
    if (docStore.loadEpoch !== epoch) return;
    leave();
    roomForDesign();
    docStore.load(withOwnId(d.project));
    openedDesign(d.link, true);
    if (d.older) tellOlder(id, d.older);
    // The row of tabs was written before this one had its entry.
    saveTabs();
    useApp.setState({ selection: [], fileName: null });
    await fitWhenReady();
  } catch (e) {
    toast(withDetails('This design did not open.', e), 'error', 8000);
  }
}

/** What goes into each shape file: everything in one, or the stamps and the cutters in one each when they are apart (they share their places, so never in one file). */
function shapeFiles(p: Project, onlySelection: boolean): { name: string; ids?: NodeId[] }[] {
  const name = fileNameFor(p);
  if (onlySelection) return [{ name, ids: topLevelSelection(p, sel()) }];
  if (!p.printing.apart) return [{ name }];
  return sidesOf(p).flatMap((side) => {
    const v = onSide(p, side), ids = p.rootIds.filter((id) => v.nodes[id]!.visible && v.nodes[id]!.role === 'solid');
    return ids.length ? [{ name: `${name.slice(0, 80)} - ${side === 'cutters' ? 'Cutters' : 'Stamps'}`, ids }] : [];
  });
}

/** What such a file cannot say: which places are to print solid. Empty when there are none. */
function noSolid(p: Project, files: readonly { ids?: NodeId[] }[]): string {
  const ids = new Set(files.flatMap((f) => f.ids ?? p.rootIds.filter((id) => p.nodes[id]!.visible))), n = [...ids].reduce((s, id) => s + solidZones(p, id).length, 0);
  return n ? ` It cannot say that the plastic round ${n === 1 ? 'the screw hole' : `the ${n} screw holes`} prints solid. The file for Bambu Studio does.` : '';
}

export const mirrorCutter = (id: NodeId): void => run('Mirror the cutter', () => {
  const cutter = mismatchedCutters(project()).find(c => c.id === id);
  if (!cutter || cutter.locked) return;
  const [x, y, z] = cutter.transform.mirror;
  commands.setTransform(docStore, id, { mirror: [!x, y, z] });
});

/** Flips the picture of stamps whose words would read backwards, in one step for Undo. Only for a button: nothing is flipped by itself. */
export const flipRight = (ids: readonly NodeId[]): void => run('Flip picture', () => docStore.oneStep(() => {
  for (const id of ids) {
    const n = project().nodes[id];
    if (n?.kind !== 'stamp') continue;
    const check = wordCheck(project(), n);
    if (check.backwards && !check.mixed) commands.setStampSettings(docStore, id, { mirror: !n.settings.mirror });
  }
}));

/** Said when shapes are saved, with what the person has to know of them: some ways to here have no page that says it before. */
function savedShapes(p: Project, files: readonly { ids?: NodeId[] }[], text: string): void {
  const back = files.some((f) => !f.ids) ? stampsBackwards(p) : stampsBackwards(p, files.flatMap((f) => f.ids!));
  const { mixed, flippable } = wordWarnings(p, back);
  const mismatch = mismatchedCutters(p).find(c => files.some(f => !f.ids || f.ids.includes(c.id) || f.ids.includes(c.stampId!)));
  const more = [
    noSolid(p, files),
    mismatch ? " " + CUTTER_MISMATCH : "",
    project() === p ? '' : ' You changed the design while the file was made, and that is not in it. Save it again to have the change.',
    mixed.length ? ' ' + mixed.join(' ') : '',
    flippable.length ? ` ${backwardsNote(p, flippable)} Flip the picture and save again.` : '',
  ];
  toast(text + more.join(''), more.slice(1).some(Boolean) ? 'warning' : 'success', more.some(Boolean) ? 9000 : undefined, mismatch && !mismatch.locked ? { label: 'Mirror the cutter', run: () => mirrorCutter(mismatch.id) } : flippable.length ? { label: 'Flip the picture', run: () => flipRight(flippable) } : undefined);
}

/** Save one after another: browsers can drop a download that starts in the same moment as another. */
async function saveEach(files: { bytes: Uint8Array; name: string }[], type: string): Promise<void> {
  for (const [i, f] of files.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 400));
    downloadBytes(f.bytes, f.name, type);
  }
}

export async function exportStl(onlySelection: boolean): Promise<void> {
  await wordsSettled();
  const p = project();
  try {
    const files = shapeFiles(p, onlySelection);
    toast(files.length > 1 ? 'Making the STL files…' : 'Making the STL file…', 'info', 1500);
    let objects = 0;
    const made: { bytes: Uint8Array; name: string }[] = [];
    for (const f of files) {
      const r = await kernel.exportStl(p, f.ids);
      objects += r.objects;
      made.push({ bytes: r.bytes, name: safeFileName(f.name, '.stl') });
    }
    await saveEach(made, 'model/stl');
    void keepLines();
    savedShapes(p, files, made.length > 1 ? `Saved ${made.length} STL files with ${plural(objects, 'part')}. They hold shapes only and have not been checked for printing.` : `Saved the STL file with ${plural(objects, 'part')}. It holds shapes only and has not been checked for printing.`);
  } catch (e) {
    toast(didNotWork('Saving the STL file', e), 'error', 8000);
  }
}

export async function exportStep(onlySelection: boolean): Promise<void> {
  await wordsSettled();
  const p = project();
  try {
    const files = shapeFiles(p, onlySelection);
    toast(files.length > 1 ? 'Making the STEP files…' : 'Making the STEP file…', 'info', 1500);
    const made: { bytes: Uint8Array; name: string }[] = [];
    for (const f of files) made.push({ bytes: await kernel.exportStep(p, f.ids), name: safeFileName(f.name, '.step') });
    await saveEach(made, 'model/step');
    void keepLines();
    savedShapes(p, files, made.length > 1 ? `Saved ${made.length} STEP files, with exact shapes in millimeters.` : 'Saved the STEP file, with exact shapes in millimeters.');
  } catch (e) {
    toast(didNotWork('Saving the STEP file', e), 'error', 8000);
  }
}

// ---------------------------------------------------------------- view

/** Every part that is shown, with the finished cookie beside it. */
function shownBoxes(): Aabb[] {
  const boxes = project().rootIds.filter(onShownSide).map((id) => boundsOf(id)).filter((b): b is Aabb => !!b), cookies = viewportRef.current?.cookieBox();
  return boxes.length && cookies ? [...boxes, cookies] : boxes;
}

/** The view that showed everything, and the room it was made for. */
let whole: { box: Aabb; view: string } | null = null;
const viewNow = (): string => JSON.stringify(viewportRef.current?.cameraView() ?? null);

export function fitAll(): void {
  const boxes = shownBoxes(), box = boxes.length ? aabb.unionAll(boxes) : null;
  viewportRef.current?.fit(box);
  whole = box && { box, view: viewNow() };
}

/** The cookie comes a moment after the parts, or moves when they grow: still everything in view, unless someone has turned or moved the view. */
export function keepCookieInView(): void {
  const c = viewportRef.current?.cookieBox();
  if (!c || !whole || whole.view !== viewNow()) return;
  const { min, max } = whole.box;
  if ([0, 1, 2].some((i) => c.min[i]! < min[i]! - 0.01 || c.max[i]! > max[i]! + 0.01)) fitAll();
}

export function fitSelection(): void {
  const boxes = sel().map((id) => boundsOf(id)).filter((b): b is Aabb => !!b);
  if (boxes.length === 0) return fitAll();
  viewportRef.current?.fit(aabb.unionAll(boxes));
}

export function viewFrom(dir: Vec3): void {
  const boxes = shownBoxes();
  viewportRef.current?.fit(boxes.length ? aabb.unionAll(boxes) : null, dir);
}

export function renameProject(name: string): void {
  if (name.trim() && name.trim() !== project().name) run('Rename', () => commands.setProjectName(docStore, name));
}

/** Change which overlays the view draws and remember it in this browser. Not undoable: only the view changes. */
export function setDetail(flags: DetailFlags): void {
  useApp.setState({ detail: { ...flags } });
  try {
    localStorage.setItem(DETAIL_STORAGE_KEY, JSON.stringify(flags));
  } catch {
    // Storage full or blocked: the setting still applies for this session.
  }
}

export function setRenderMode(mode: RenderMode): void {
  useApp.setState({ renderMode: mode });
  kernel.update(project(), tessellationFor(mode));
}

/** Make the photorealistic picture of the view as it is now, once the finest shapes are there. */
export async function takePicture(): Promise<void> {
  const [catalog] = await Promise.all([loadCatalog(), kernel.whenIdle()]);
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  viewportRef.current?.takePicture(layersFor(project(), useApp.getState().results, catalog));
}

/** Download the current view as a PNG (the photorealistic image when that mode is on). */
export function saveViewImage(): void {
  const vp = viewportRef.current;
  if (!vp) return;
  const a = document.createElement('a');
  a.href = vp.screenshot();
  a.download = `${(project().name || 'render').replace(/[\\/:*?"<>|]+/g, '_')}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function undo(): void {
  // A page edits a draft of the document as it was; changing the document under it ends the page.
  closePages();
  docStore.undo();
}
export function redo(): void {
  closePages();
  docStore.redo();
}

export async function recover(accept: boolean): Promise<void> {
  const r = useApp.getState().recovery;
  if (!r) return;
  useApp.setState({ recovery: null });
  storage.took(r);
  if (!accept) {
    // Declining removes the crashed tab's snapshot (only if that tab is really gone).
    await storage.discard(r);
    return keepLeftovers();
  }
  // Copy the snapshot into this tab's own record first; the crashed tab's copy is removed in the
  // same transaction, so there is always exactly one durable copy.
  const own = withOwnId(r.project).id, other = own === r.project.id ? undefined : own;
  const adopted = await storage.adopt(r, other);
  if (!adopted) {
    toast(withDetails('Your design is open, but this browser could not store it again. Save it as a file to be safe. The earlier copy was kept.', storage.error), 'warning', 8000);
  }
  // Asked for by hand: also when it was deleted from My designs since.
  const found = await newest(r), newer = found.gone ? { ...found, safe: false } : found;
  roomForDesign();
  restoreSnapshot(other ? { ...newer, project: { ...newer.project, id: other } } : newer);
  // The other tabs of that window come back too, unless something was opened here since.
  await restoreTabs(rowOf(r.sessionId));
  await fitWhenReady();
  toast('Your design is back.', 'success');
  // Another one of that window can still wait.
  await keepLeftovers();
}

/** Browser snapshots have no verified link to a saved project file. */
export function restoreSnapshot(s: Opened): void {
  closePages();
  docStore.load(s.project);
  // When it is newer than its entry in My designs, it is kept again.
  openedDesign(s.kept ?? null, s.safe, s.step);
  markSaved(-1);
}

// ---------------------------------------------------------------- advanced modelling (Phase 8)

/** The single unlocked top-level object a feature would apply to, or null. */
export function featureTarget(): NodeId | null {
  const roots = topLevelSelection(project(), editableSelection());
  return roots.length === 1 ? roots[0]! : null;
}

/** Append a feature (with its defaults) to the selected object's history. `at`: the end of the part it is for. */
export function addFeature(kind: FeatureKind, at?: 'top' | 'bottom'): void {
  const id = featureTarget();
  if (!id) return toast('Select one part that is not locked first.', 'warning');
  run(FEATURE_LABELS[kind], () => {
    const f = defaultFeature(kind);
    if (at && (f.kind === 'fillet' || f.kind === 'chamfer')) f.edges = at;
    if (at && f.kind === 'shell') f.open = at;
    // Start with a visible result: copies one object-width apart, or turning about a point
    // beside the object (a pattern about its own centre would stack the copies).
    if (f.kind === 'circularPattern') {
      const lb = localBoundsOf(id);
      if (lb) Object.assign(f, { centreX: Number((lb.min[0] - (lb.max[0] - lb.min[0])).toFixed(3)), centreY: Number(((lb.min[1] + lb.max[1]) / 2).toFixed(3)) });
    }
    if (f.kind === 'linearPattern') {
      const lb = localBoundsOf(id);
      if (lb) Object.assign(f, { spacingMm: Number((lb.max[0] - lb.min[0] + 5).toFixed(3)) });
    }
    commands.addFeature(docStore, id, f);
  });
}

/** Exact properties of the selected objects (one or two). */
export async function measureSelection(): Promise<PropertiesResult | null> {
  const ids = topLevelSelection(project(), sel());
  if (ids.length < 1 || ids.length > 2) {
    toast('Select one or two parts to measure.', 'warning');
    return null;
  }
  try {
    return await kernel.properties(project(), ids);
  } catch (e) {
    toast(didNotWork('Measuring', e), 'error', 7000);
    return null;
  }
}

/** Measure tool: each click picks an exact face point; two picks give the distance. */
export async function measurePick(hit: { id: NodeId; point: Vec3; normal: Vec3; inner?: true }): Promise<void> {
  if (cutOpen(hit)) return;
  const exact = await exactHit(hit, 'Measure');
  if (!exact) return;
  const m = useApp.getState().measure;
  const pick = { point: exact.point as [number, number, number], normal: exact.normal as [number, number, number] };
  useApp.setState({ measure: !m.a || m.b ? { a: pick, b: null } : { a: m.a, b: pick } });
}

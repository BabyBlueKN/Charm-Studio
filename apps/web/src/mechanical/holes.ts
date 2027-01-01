/**
 * Holes for hardware in the 3D Editor (W-86, docs/design/MECHANICAL.md): which kind is being placed, which hole is open, and how a change goes
 * into the design. In a part of our own a hole is a step of its history and is cut exactly; in an opened model the worker cuts it into the
 * triangles. Both are one step back each.
 */
import * as Comlink from 'comlink';
import { create } from 'zustand';
import { mat4, newId, vec3, type Vec3 } from '@charm-studio/core';
import { mechanicalDefaults as D } from '@charm-studio/defaults';
import { chosen, commands, faceAxes, firstChoice, hasFixedPrintPart, HOLE_LABELS, holeAsk, holesOf, isEffectivelyLocked, isMirrored, plainHole, putHoles, ringAsk, rootOf, solidRound, takeHolesOut, threadsTurned, transformToMatrix, validateHole, wallWanted, type HardwareHole, type HoleChoice, type HoleNumbers, type HoleType, type MeshHole, type MeshNode, type NodeId, type Project } from '@charm-studio/document';
import type { ExactWalls } from '@charm-studio/kernel/browser';
import { wallsRound, type HoleWalls } from '@charm-studio/mesh';
import type { PickHit } from '@charm-studio/render';
import { slotOf } from '../printing/printing';
import { exactHit } from '../state/actions';
import { docStore, kernel, toast, useApp, viewportRef } from '../state/app';
import { finish as finishText, stopPlacing as stopText, useModelText } from '../state/modelText';
import { wallAsk } from './onMesh';
import type { HoleApi } from './onMesh.worker';
import { inHole } from './shape';

export interface HolesState {
  /** Waiting for a click on the place. */
  placing: HoleType | null;
  /** The hole being changed, and its part. */
  nodeId: NodeId | null;
  holeId: string | null;
  draft: HardwareHole | null;
  /** Shown, and not in the design yet. */
  pending: boolean;
  busy: boolean;
  error: string | null;
  /** Too little plastic round it, when that is so. */
  walls: HoleWalls | null;
  /** The plastic beside it, where that is less than the solid ring round it wants, mm. */
  ringMm: number | null;
  /** Where it would go, while a place is chosen. */
  over: { nodeId: NodeId; hole: HardwareHole } | null;
}
const CLOSED: HolesState = { placing: null, nodeId: null, holeId: null, draft: null, pending: false, busy: false, error: null, walls: null, ringMm: null, over: null };
export const useHoles = create<HolesState>(() => CLOSED);
const get = useHoles.getState, set = useHoles.setState;

/** The way each kind was chosen last, for the next one. */
const last = new Map<HoleType, HoleChoice>();
const choice = (type: HoleType): HoleChoice => last.get(type) ?? firstChoice(type);

/** The holes of a part that can be changed. */
export function holesOn(p: Project, id: NodeId): MeshHole[] {
  const n = p.nodes[id];
  if (n?.kind === 'mesh') return holesOf(n);
  return (n?.features ?? []).flatMap((f) => (f.kind === 'hardware' && !f.suppressed ? [{ ...plainHole(f), id: f.id }] : []));
}

/** Why there can be no hole in this part; null when there can. */
export function whyNoHole(p: Project, id: NodeId): string | null {
  const n = p.nodes[id];
  if (!n) return 'Click a part.';
  if (hasFixedPrintPart(p, id)) return 'Parts of a cookie set keep their shape. Holes for screws go into other parts.';
  if (n.role === 'hole') return 'This is a hole itself. Click a solid part.';
  if (isEffectivelyLocked(p, id)) return 'This part is locked. Unlock it in the list of parts first.';
  if (holesOn(p, id).length >= D.limits.holesPerPart) return `A part can have ${D.limits.holesPerPart} such holes at most.`;
  return null;
}

export function startHole(type: HoleType): void {
  if (get().placing === type) return stopPlacing();
  finish();
  finishText(); stopText();
  useApp.setState({ tool: 'select' });
  set({ ...CLOSED, placing: type });
}
export const stopPlacing = (): void => { if (get().placing) set({ placing: null, over: null }); };

export const matrixOf = (id: NodeId): number[] => transformToMatrix(docStore.project.nodes[id]!.transform);
/** A place in the world, in the part's own coordinates. */
function local(id: NodeId, point: Vec3, normal: Vec3): { point: Vec3; normal: Vec3 } {
  const back = mat4.invertRigid(matrixOf(id)), at = mat4.transformPoint(back, point);
  return { point: at, normal: vec3.normalize(vec3.sub(mat4.transformPoint(back, vec3.add(point, normal)), at)) };
}
const boxOf = (id: NodeId) => useApp.getState().results.get(id)?.localBounds ?? null;

/** The way a nut slides out to the nearest side of the part: a quarter turn that is the shortest. */
function nearestSide(id: NodeId, point: Vec3, normal: Vec3): number {
  const box = boxOf(id), { x, y } = faceAxes(normal);
  if (!box) return 0;
  const far = (w: Vec3): number => Math.min(...w.map((v, d) => (Math.abs(v) < 1e-6 ? Infinity : ((v > 0 ? box.max[d]! : box.min[d]!) - point[d]!) / v)));
  return [0, 90, 180, -90].map((deg) => { const a = (deg * Math.PI) / 180; return [far(vec3.add(vec3.scale(x, Math.cos(a)), vec3.scale(y, Math.sin(a)))), deg] as const; }).sort((a, b) => a[0] - b[0])[0]![1];
}
const holeHere = (id: NodeId, c: HoleChoice & HoleNumbers, at: { point: Vec3; normal: Vec3 }): HardwareHole => ({ ...c, own: false, ...at, turnDeg: c.type === 'nut' && c.nutFrom === 'side' ? nearestSide(id, at.point, at.normal) : 0 });

/** The pointer moves over a part while a place is chosen. */
export function hover(ev: { clientX: number; clientY: number }): void {
  const { placing } = get(), hit = placing ? viewportRef.current?.pick(ev) : null, id = hit ? rootOf(docStore.project, hit.id) : null;
  if (!placing) return;
  set({ over: hit && id && !whyNoHole(docStore.project, id) ? { nodeId: id, hole: holeHere(id, chosen(choice(placing), {}), local(id, hit.point, hit.smooth ?? hit.normal)) } : null });
}

/** A click on the view. True when it was for a hole and nothing else is to happen. */
export function holePick(hit: PickHit | null): boolean {
  const s = get();
  if (s.placing) {
    if (!hit) { toast('Click on a part, at the place for the hole.', 'info'); return true; }
    const id = rootOf(docStore.project, hit.id), why = whyNoHole(docStore.project, id);
    if (why) toast(why, 'info', 6000); else void placeAt(id, hit, s.placing);
    return true;
  }
  const id = hit ? rootOf(docStore.project, hit.id) : null;
  if (hit && id && !isEffectivelyLocked(docStore.project, id) && useApp.getState().selection.length <= 1) {
    const at = local(id, hit.point, hit.normal).point, found = holesOn(docStore.project, id).filter((h) => inHole(h, at)).pop();
    if (found) { openHole(id, found.id); return true; }
  }
  if (s.draft) { finish(); return id === s.nodeId; }
  return false;
}

/** The place and the way of the face there: exact on a part of our own, on a model the way its skin runs. */
async function placeOf(id: NodeId, hit: PickHit): Promise<{ point: Vec3; normal: Vec3 } | null> {
  if (docStore.project.nodes[id]!.kind === 'mesh') return local(id, hit.point, hit.smooth ?? hit.normal);
  const exact = await exactHit(hit, 'Place the hole');
  return exact && local(id, exact.point, exact.normal);
}

async function placeAt(id: NodeId, hit: PickHit, type: HoleType): Promise<void> {
  set({ busy: true });
  const at = await placeOf(id, hit).catch(() => null);
  set({ busy: false });
  if (!at || get().placing !== type || !docStore.project.nodes[id]) return;
  useApp.setState({ selection: [id] });
  set({ ...CLOSED, nodeId: id, draft: holeHere(id, chosen(choice(type), {}), at), pending: true });
  docStore.endCoalesce();
  commit('place');
}

export function openHole(id: NodeId, holeId: string): void {
  const h = holesOn(docStore.project, id).find((x) => x.id === holeId);
  if (!h || get().holeId === holeId) return;
  finish(); finishText(); stopText();
  useApp.setState({ selection: [id], tool: 'select' });
  set({ ...CLOSED, nodeId: id, holeId, draft: plainHole(h) });
  measure();
}

/** Done with this hole: what is still waiting goes into the design first. */
export function finish(): void {
  const s = get();
  if (s.draft && s.pending && timer !== undefined) commit(step);
  clearTimeout(timer); timer = undefined;
  if (s.draft) last.set(s.draft.type, { type: s.draft.type, size: s.draft.size, fit: s.draft.fit, insertMm: s.draft.insertMm, nut: s.draft.nut, nutFrom: s.draft.nutFrom });
  if (s.draft || s.placing) set(CLOSED);
}

let timer: ReturnType<typeof setTimeout> | undefined, step = '';
const PAUSE_MS = 250;
/** Another choice (size, kind of nut): its numbers follow. */
export function choose(patch: Partial<HoleChoice>): void {
  const { draft, nodeId } = get();
  if (!draft || !nodeId) return;
  const next: HardwareHole = { ...draft, ...chosen(draft, patch), own: draft.own && draft.type === 'bearing' && !!patch.fit };
  if (patch.nutFrom === 'side') next.turnDeg = nearestSide(nodeId, draft.point, draft.normal);
  docStore.endCoalesce();
  change(next, { key: Object.keys(patch).join(), now: true });
}
/** `live`: still being dragged, so not in the design yet. `key`: changes with the same one, one after the other, are one step back. */
export function change(patch: Partial<HardwareHole>, { key = '', live = false, now = false }: { key?: string; live?: boolean; now?: boolean } = {}): string | undefined {
  const { draft } = get();
  if (!draft) return;
  const next = { ...draft, ...patch }, wrong = validateHole(next);
  if (wrong) return wrong;
  clearTimeout(timer); timer = undefined;
  step = key;
  set({ draft: next, pending: true, error: null });
  if (!live) timer = setTimeout(() => { timer = undefined; commit(key); }, now ? 0 : PAUSE_MS);
}

/** Goes up with every undo, redo and opened design: what was planned before that is not put into the design any more. */
let turn = 0;
let worker: { it: Worker; api: Comlink.Remote<HoleApi> } | null = null, resting: ReturnType<typeof setTimeout> | undefined;
const working = (): Comlink.Remote<HoleApi> => { clearTimeout(resting); if (!worker) { const it = new Worker(new URL('./onMesh.worker.ts', import.meta.url), { type: 'module', name: 'holes-in-models' }); worker = { it, api: Comlink.wrap<HoleApi>(it) }; } return worker.api; };
/** Its memory goes back to the computer when no hole was made for a while. */
const rest = (): void => { clearTimeout(resting); resting = setTimeout(() => { worker?.it.terminate(); worker = null; }, 60_000); };
let making: Promise<unknown> = Promise.resolve(), many = 0;

/** Makes the holes of an opened model as `list` says and puts them into the design. The words of what is wrong, else null. */
function onModel(id: NodeId, list: (now: MeshHole[]) => MeshHole[], label: string, opts: { coalesceKey?: string; amendLast?: () => boolean } = {}): Promise<string | null> {
  const plan = turn, job = making.then(async (): Promise<string | null> => {
    for (let go = 0; go < 4; go++) {
      const node = docStore.project.nodes[id];
      if (plan !== turn || node?.kind !== 'mesh') return null;
      const next = list(holesOf(node));
      if (!next.length) { takeHolesOut(docStore, id, label); return null; }
      const slot = slotOf(docStore.project, id), mirrored = isMirrored(docStore.project.nodes, id), made = await working().make(node as MeshNode, next, { hex: slot?.hex ?? node.color, filamentId: slot?.id ?? null }, mirrored);
      if (plan !== turn) return null;
      if (docStore.project.nodes[id] !== node || isMirrored(docStore.project.nodes, id) !== mirrored) continue; // changed meanwhile: made again on the part as it is now
      if (!made.holed) return made.problem;
      putHoles(docStore, id, made.holed, label, { ...(opts.coalesceKey && { coalesceKey: opts.coalesceKey }), ...(opts.amendLast?.() && { amendLast: true }) });
      return null;
    }
    return 'The part keeps changing, so the hole could not be made. Try it again.';
  });
  making = job.catch(() => undefined).finally(rest);
  return job;
}

function commit(key: string): void {
  const { draft, nodeId, holeId } = get(), n = nodeId ? docStore.project.nodes[nodeId] : undefined;
  if (!draft || !nodeId || !n) return;
  const label = holeId ? 'Change hole' : `Add ${HOLE_LABELS[draft.type].toLowerCase()}`, own = ++many;
  if (n.kind !== 'mesh') {
    try {
      if (holeId) commands.updateFeature(docStore, nodeId, holeId, draft, `hole ${holeId} ${key}`);
      const id = holeId ?? commands.addFeature(docStore, nodeId, { kind: 'hardware', ...draft });
      set({ holeId: id, pending: false, error: null });
    } catch (e) { set({ error: e instanceof Error ? e.message : String(e) }); }
    return;
  }
  const id = holeId ?? newId();
  set({ holeId: id, busy: true });
  void onModel(nodeId, (now) => (now.some((h) => h.id === id) ? now.map((h) => (h.id === id ? { ...draft, id } : h)) : [...now, { ...draft, id }]), label, { coalesceKey: `hole ${id} ${key}` })
    .catch((e: unknown) => (e instanceof Error ? e.message : String(e)))
    .then((error) => { if (own === many && get().holeId === id) set({ busy: false, error, ...(!error && get().draft === draft && { pending: false }) }); else if (error) toast(error, 'warning', 7000); });
}

export function deleteHole(): void {
  const { nodeId, holeId, draft } = get();
  clearTimeout(timer); timer = undefined;
  set(CLOSED);
  if (!nodeId || !holeId || !draft) return;
  dropHole(nodeId, holeId);
}
export function dropHole(nodeId: NodeId, holeId: string): void {
  docStore.endCoalesce();
  many++;
  if (docStore.project.nodes[nodeId]?.kind !== 'mesh') return commands.removeFeature(docStore, nodeId, holeId);
  void onModel(nodeId, (now) => now.filter((h) => h.id !== holeId), 'Delete hole').then((e) => { if (e) toast(e, 'warning', 7000); }, (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'warning'));
}

/** The hole goes to where the pointer is on its part. Over the hole itself the face it is in counts, not its floor. */
export function dragHole(ev: { clientX: number; clientY: number }): PickHit | null {
  const { nodeId, draft } = get(), vp = viewportRef.current;
  if (!nodeId || !draft || !vp) return null;
  let hit = vp.pick(ev, true, nodeId);
  if (!hit) return null;
  const had = holesOn(docStore.project, nodeId).find((h) => h.id === get().holeId), at = local(nodeId, hit.point, hit.normal);
  if (had && inHole(had, at.point)) {
    const m = matrixOf(nodeId), o = mat4.transformPoint(m, had.point), n = vec3.sub(mat4.transformPoint(m, vec3.add(had.point, had.normal)), o), p = vp.pickPlane(ev, o, n);
    if (!p) return null;
    hit = { id: hit.id, point: p, normal: n };
  }
  change(local(nodeId, hit.point, hit.smooth ?? hit.normal), { key: 'move', live: true });
  return hit;
}
/** The pointer was let go: now it goes into the design, exactly on the face. */
export async function dropped(hit: PickHit | null): Promise<void> {
  const { nodeId, draft, holeId } = get();
  if (!nodeId || !draft) return;
  const at = hit && !inOwnHole(nodeId, holeId, hit) ? await placeOf(nodeId, hit).catch(() => null) : null;
  if (get().holeId !== holeId || !get().draft) return;
  docStore.endCoalesce();
  change(at ?? {}, { key: 'move', now: true });
}
const inOwnHole = (id: NodeId, holeId: string | null, hit: PickHit): boolean => { const h = holesOn(docStore.project, id).find((x) => x.id === holeId); return !!h && inHole(h, local(id, hit.point, hit.normal).point); };

/** Where it is on its face, from the middle of the part: to the right and up, as the face is seen. */
export function placeNow(): { right: number; up: number } | null {
  const { nodeId, draft } = get(), box = nodeId ? boxOf(nodeId) : null;
  if (!draft || !box) return null;
  const { x, y } = faceAxes(draft.normal), d = vec3.sub(draft.point, [0, 1, 2].map((k) => (box.min[k]! + box.max[k]!) / 2) as Vec3);
  return { right: vec3.dot(d, x), up: vec3.dot(d, y) };
}
export function movePlace(to: { right?: number; up?: number }): string | undefined {
  const { nodeId, draft } = get(), now = placeNow(), box = nodeId ? boxOf(nodeId) : null;
  if (!draft || !now || !box) return;
  const { x, y } = faceAxes(draft.normal), point = vec3.add(draft.point, vec3.add(vec3.scale(x, (to.right ?? now.right) - now.right), vec3.scale(y, (to.up ?? now.up) - now.up)));
  if (point.some((v, d) => v < box.min[d]! - 0.01 || v > box.max[d]! + 0.01)) return 'That is beside the part.';
  return change({ point }, { key: 'place' });
}

/** Looks how much plastic is left, on the part as it is shown now. */
function measure(): void {
  const s = get(), { project, resultsProject, results, meshes } = useApp.getState();
  if (!s.draft || !s.nodeId || !s.holeId || s.pending || resultsProject !== project) return;
  const r = results.get(s.nodeId), mesh = r?.meshKey ? meshes.get(r.meshKey) : undefined;
  if (r?.error) return set({ error: r.error.replace(/^Feature \d+: /, ''), walls: null, ringMm: null });
  if (!mesh) return;
  const solid = solidRound(s.draft), ring = solid && ringAsk(s.draft, (solid.wideMm - solid.holeMm) / 2), say = (walls: HoleWalls, ringMm: number | null): void => set({ walls: walls.besideMm === null && walls.underMm === null ? null : walls, ringMm, error: null });
  // An opened model is its triangles; every other part is measured on its exact solid, off the screen's thread.
  if (project.nodes[s.nodeId]?.kind === 'mesh') return say(wallsRound(mesh, wallAsk(s.draft, true)), ring && wallsRound(mesh, { ...ring, cut: true }).besideMm);
  if (asking) { again = true; return; }
  asking = true;
  const { draft, nodeId, holeId } = s;
  void kernel.holeWalls(project, nodeId, holeId, [holeAsk(draft), ...(ring ? [ring] : [])]).catch(() => null).then((all) => {
    asking = false;
    const now = get(), stale = now.draft !== draft || now.nodeId !== nodeId || now.holeId !== holeId || useApp.getState().project !== project;
    if (again || stale) { again = false; measure(); return; }
    if (all) say(wallsOf(all[0]!, draft), all[1] ? leastBeside(all[1]) : null);
  });
}
/** One question to the engine at a time; the newest is asked after it. */
let asking = false, again = false;
const leastBeside = (w: ExactWalls): number | null => w.besideMm.reduce((a: number | null, b) => (a === null || (b !== null && b < a) ? b : a), null);
/** Open to the side, its end is open there too: that is said once. What is only just less than asked for is enough. */
function wallsOf(w: ExactWalls, h: HardwareHole): HoleWalls {
  const beside = leastBeside(w), told = (v: number | null, want: number): number | null => (v !== null && v < want - 1e-3 ? v : null);
  return { besideMm: told(beside, wallWanted(h)), underMm: beside !== null && beside <= 0 && w.underMm !== null && w.underMm <= 0 ? null : told(w.underMm, D.print.floorMm) };
}

// Whatever happens to the design from elsewhere wins: undo, another design, the part or its selection gone.
docStore.subscribe((p, kind) => {
  const s = get();
  if (kind !== 'edit') { turn++; clearTimeout(timer); timer = undefined; }
  if (kind === 'load') { last.clear(); set(CLOSED); return; }
  if (s.draft && s.nodeId && kind !== 'edit') {
    const now = s.holeId ? holesOn(p, s.nodeId).find((h) => h.id === s.holeId) : undefined;
    if (!now) set(CLOSED); else set({ draft: plainHole(now), pending: false, busy: false, error: null });
  } else if (s.draft && s.nodeId && !p.nodes[s.nodeId]) set(CLOSED);
  // A model that was made larger or smaller: a hole for an M3 screw is one again, as part of that same step.
  // The same for one that was mirrored: its threads are cut the other way round, so that they still take an ordinary bolt.
  if (kind === 'edit') for (const n of Object.values(p.nodes)) {
    if (n.kind !== 'mesh' || !n.holes) continue;
    const turned = threadsTurned(p.nodes, n);
    if (turned ? turning.has(n.id) : !n.holes.stretched || seen.has(n.holes)) continue;
    seen.add(n.holes);
    const mark = docStore.historyMark();
    if (turned) {
      turning.add(n.id);
      void onModel(n.id, (now) => now, 'Make the threads again', { amendLast: () => docStore.historyMark() === mark })
        .then((e) => { if (e) toast(`${e} The thread of this mirrored part turns the wrong way now, so an ordinary bolt does not go in.`, 'warning', 9000); }, (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'warning')).finally(() => turning.delete(n.id));
      continue;
    }
    void onModel(n.id, (now) => now, 'Make the holes again', { amendLast: () => docStore.historyMark() === mark })
      .then((e) => toast(e ?? 'The holes for screws keep their own size.', e ? 'warning' : 'info', e ? 7000 : undefined), (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'warning'));
  }
});
const seen = new WeakSet<object>(), turning = new Set<NodeId>();
useApp.subscribe((s, was) => {
  const h = get();
  if (h.nodeId && s.selection !== was.selection && !(s.selection.length === 1 && s.selection[0] === h.nodeId)) finish();
  if (s.tool !== was.tool && s.tool !== 'select') finish();
  if (s.results !== was.results || s.resultsProject !== was.resultsProject || s.meshes !== was.meshes) measure();
});
// Text on a model and a hole are never open together.
useModelText.subscribe((s) => { if ((s.placing || s.draft) && (get().placing || get().draft)) finish(); });

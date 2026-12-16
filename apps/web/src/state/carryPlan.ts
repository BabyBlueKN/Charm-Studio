/**
 * Where the carried thing would go for a pointer position, what to draw there, and how to make it
 * real (W-17). The preview and the placement come from one plan. Flat faces are measured by the
 * kernel in the background as soon as the pointer reaches them; until it answers the display mesh
 * stands in, and nothing is ever placed before the kernel has confirmed the face.
 */
import { mat4, vec3, type Aabb, type Vec3 } from '@charm-studio/core';
import { workspaceDefaults } from '@charm-studio/defaults';
import { commands, faceAxes, nextColor, rootOf, transformToMatrix, type FaceInfo, type NodeId, type ProfileRegion, type Project, type StampNode, type Transform } from '@charm-studio/document';
import type { DropPreview } from '@charm-studio/render';
import { exactHit, setSelection } from './actions';
import { docStore, kernel, localBoundsOf, resultsAreCurrent, staysHere, toast, useApp, viewportRef } from './app';
import { addArtwork, addRegionsPiece } from './artwork';
import { worldPointFromArtwork } from './artworkFrame';
import { artScene, snapArtwork } from './artSnap';
import { artSolid, prepare, RAISED_MM, type Art, type CarryItem, type Existing, type Solid } from './carryItems';
import { addedTextSpec } from './artworkSources';
import { faceFromLoops, faceGaps, fromFace, gridLines, guideLines, shownStep, snapFace, standOn, type Body, type SnapFace } from './faceSnap';
import { artTarget, artworkFaceAt, handPlaced, PLATE_SURFACE, placeOn, shapePlan, type Faces, type Hit, type PlacedPlan, type Placing, type ShapeOptions, type Surface } from './placement';
import type { SnapGuides, SnapOptions, XY } from './snapping';
import { activeStamp, useWorkspace } from './workspace';
import { lengths } from './units';

export interface PointerAt { clientX: number; clientY: number; altKey: boolean }
export type Where = '3d' | '2d';

/** The ghost in the 2D view, in artwork millimetres, with the view it was planned in. */
export interface Ghost2d {
  outlines: XY[][];
  at: XY;
  guides: SnapGuides;
  /** Centre (mm) and zoom (px per mm) of the view. */
  view: [number, number, number];
  rect: { left: number; top: number; width: number; height: number };
}

export type Plan =
  | {
      ok: true;
      text: string;
      preview: DropPreview | null;
      ghost2d?: Ghost2d;
      /** Make it real. `quiet`: without a message (several in a row). */
      commit: (quiet?: boolean) => Promise<boolean> | boolean;
      /** Something it may get in the way of. */
      warn?: string;
      /** The surface it goes on, which can be kept. */
      surface?: Surface;
    }
  | { ok: false; text: string };

const mm = (v: number): string => lengths().len(v, 2);

// ---------------------------------------------------------------- faces

/** Exact faces the kernel has measured. The key names the geometry and its place, so it never goes stale. */
const exactFaces = new Map<string, FaceInfo>();
const snapFaces = new Map<string, SnapFace>();
const asked = new Set<string>();
let measured: () => void = () => {};
/** Called when the kernel has measured a face that was asked for. */
export const onFaceMeasured = (fn: () => void): void => { measured = fn; };

function remember(key: string, f: FaceInfo): void {
  if (exactFaces.size > 256) exactFaces.clear();
  exactFaces.set(key, f);
}

/** Building the exact solid of a stamp or cutter can take seconds: it is left until something is placed there. */
const slowToMeasure = (p: Project, id: NodeId): boolean => {
  const n = p.nodes[id];
  return !!n && (n.kind === 'stamp' || n.kind === 'cutter' || (n.kind === 'group' && n.childIds.some((c) => slowToMeasure(p, c))));
};

/** The face that was hit: exact when the kernel has answered, from the display mesh until then. */
function faceOf(hit: Hit): SnapFace | null {
  const f = viewportRef.current?.faceOf(hit);
  if (!f) return null;
  const p = docStore.project, root = rootOf(p, hit.id);
  // A curved face turns under the pointer: its frame follows the surface there.
  if (!f.planar) return snapFace(faceFromLoops({ planar: false, normal: hit.smooth ?? hit.normal, middle: f.middle, loops: [] }), [], null, 0);
  const exact = exactFaces.get(f.key), key = `${f.key}${exact ? '|exact' : ''}`;
  if (!exact && !slowToMeasure(p, root)) measureFace(f.key, hit, root);
  let s = snapFaces.get(key);
  if (!s) {
    const box = localBoundsOf(root), n = p.nodes[root];
    s = snapFace(exact ?? faceFromLoops(f), f.loops, box && n ? { box, matrix: transformToMatrix(n.transform) } : null, workspaceDefaults.snapCornerDeg);
    if (snapFaces.size > 64) snapFaces.clear();
    snapFaces.set(key, s);
  }
  return s;
}

/** Ask the kernel for the exact face in the background. */
function measureFace(key: string, hit: Hit, root: NodeId): void {
  if (asked.has(key) || asked.size > 2 || !resultsAreCurrent()) return;
  asked.add(key);
  const p = docStore.project;
  kernel.resolveFace({ nodes: p.nodes, rootIds: p.rootIds, id: root, point: hit.point, normal: hit.normal, describe: true })
    .then((r) => {
      if (!r?.face?.planar) return;
      remember(key, r.face);
      measured();
    })
    .catch(() => undefined) // Placing asks again and reports the problem.
    .finally(() => asked.delete(key));
}

// ---------------------------------------------------------------- drawing

/**
 * What is drawn on a surface is kept while the surface and the grid step are the same, so it stays
 * on the graphics card and following the pointer stays cheap.
 */
const drawn = new WeakMap<object, { outline?: Vec3[][]; step?: number; grid?: Vec3[] }>();
const drawnOn = (surface: object) => {
  let d = drawn.get(surface);
  if (!d) drawn.set(surface, (d = {}));
  return d;
};
const outlineOf = (surface: object, make: () => Vec3[][]): Vec3[][] => (drawnOn(surface).outline ??= make());
function gridOf(surface: object, step: number, make: () => Vec3[]): Vec3[] {
  const d = drawnOn(surface);
  if (d.step !== step || !d.grid) Object.assign(d, { step, grid: make() });
  return d.grid!;
}
const NO_LOOPS: Vec3[][] = [];
/** Grid lines drawn on each side of the shape on a curved face. */
const PATCH = 4;

// ---------------------------------------------------------------- solids

/** The placement settings of the status bar; Alt turns snapping off. */
function shapeOptions(alt: boolean): ShapeOptions {
  const { placeMode, placeOffsetMm } = useWorkspace.getState(), s = docStore.project.settings;
  return { mode: placeMode, offsetMm: placeOffsetMm, snapMm: s.snapEnabled ? s.snapMm : null, off: alt, snapPx: workspaceDefaults.guideSnapPx };
}

/** Something that becomes, or is, an object of its own. */
interface SolidThing {
  label: string;
  placing: Placing;
  solid: DropPreview['solid'];
  colour: string;
  /** Put it in the document, one undo step. Returns its ID. */
  make: (confirm: (body: Body) => Transform) => NodeId | Promise<NodeId | null> | null;
}

function solidPreview(item: SolidThing, plan: PlacedPlan, o: ShapeOptions): DropPreview {
  const f = plan.face, { body } = item.placing, onFace = plan.on === 'face';
  const at = (q: XY) => fromFace(f, q);
  const step = o.snapMm ? shownStep(o.snapMm, viewportRef.current!.mmPerPixel(plan.at)) : null;
  let grid: Vec3[] = [];
  if (step && onFace) {
    if (f.planar) grid = gridOf(f, step, () => gridLines(f.loops, step).flatMap(([a, b]) => [at(a), at(b)]));
    else {
      // Where the shape touches a curved face: a small square of the grid it snaps to.
      const [u, v] = plan.snap.at.map((q) => Math.round(q / step) * step) as XY, r = PATCH * step;
      for (let k = -PATCH; k <= PATCH; k++) grid.push(at([u + k * step, v - r]), at([u + k * step, v + r]), at([u - r, v + k * step]), at([u + r, v + k * step]));
    }
  }
  return {
    at: plan.at,
    face: onFace && f.planar ? outlineOf(f, () => f.loops.map((l) => l.map(at))) : NO_LOOPS,
    solid: item.solid ?? null,
    colour: item.colour,
    matrix: transformToMatrix(plan.transform),
    grid,
    guides: guideLines(f, body, plan.snap).flatMap(([a, b]) => [at(a), at(b)]),
    gaps: onFace ? faceGaps(f, body, plan.snap.at).map((g) => ({ from: at(g.from), to: at(g.to), text: mm(g.mm) })) : [],
  };
}

/** What a shape of its own could get in the way of, in a few words; null when nothing. It never stops the placement. */
export function fitWarning(p: Project, plan: Pick<PlacedPlan, 'hit' | 'transform'>, box: Aabb): string | null {
  const m = transformToMatrix(plan.transform);
  const low = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => mat4.transformPoint(m, [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]])[2]);
  const n = plan.hit && p.nodes[rootOf(p, plan.hit.id)];
  if (n?.kind === 'cutter') return 'This may stop the cutter from fitting or cutting cleanly';
  if (n?.kind === 'handle') return 'This may stop the handle from fitting';
  if (n?.kind === 'stamp') {
    const up = mat4.transformDirection(mat4.invertRigid(transformToMatrix(n.transform)), plan.hit!.normal)[2];
    if (up > 0.5) return 'This may stop the stamp from pressing properly';
    if (up < -0.5) return 'This may get in the way of the handle';
    return 'This may stop the stamp from fitting its cutter';
  }
  return Math.min(...low) < -0.01 ? 'This reaches below the build surface' : null;
}

function solidPlan(item: SolidThing, e: PointerAt, kept: Surface | null, text: (where: string) => string = (w) => `${item.label} ${w}`): Plan {
  const vp = viewportRef.current;
  if (!vp) return { ok: false, text: 'The 3D view is not ready' };
  const o = shapeOptions(e.altKey);
  if (item.placing.plateOnly) o.offsetMm = 0;
  const p = docStore.project;
  const plan = shapePlan(vp, e, p, useApp.getState().selection, item.placing, o, FACES, kept);
  if (!plan.ok) return { ok: false, text: plan.reason };
  const px = vp.mmPerPixel(plan.point);
  const own = item.placing.plateOnly ? null : fitWarning(p, plan, unturned(item.placing.body));
  return {
    ok: true,
    text: `${text(plan.label === 'free' ? 'at the pointer' : `on ${plan.label}`)}${o.offsetMm ? `, ${mm(o.offsetMm)} off` : ''}`,
    ...(own ? { warn: own } : {}),
    ...(plan.surface && !item.placing.plateOnly ? { surface: plan.surface } : {}),
    preview: solidPreview(item, plan, o),
    commit: (quiet) => commitSolid(item, plan, o, px, quiet),
  };
}

/** The body's box before its turn: what its transform applies to. Only exact for upright bodies, which is enough for a warning. */
const unturned = (b: Body): Aabb => {
  const inv = mat4.invertRigid(b.turn as number[]), { min, max } = b.box;
  const cs = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => mat4.transformPoint(inv, [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]));
  return { min: [0, 1, 2].map((a) => Math.min(...cs.map((c) => c[a]!))) as Vec3, max: [0, 1, 2].map((a) => Math.max(...cs.map((c) => c[a]!))) as Vec3 };
};

/**
 * The placement on the exact face, for any body (the true outlines of a dropped picture are only
 * known now). null (with a message) when the kernel cannot confirm the face.
 */
async function confirmed(plan: PlacedPlan, o: ShapeOptions, mmPerPx: number): Promise<((body: Body) => Transform) | null> {
  const asPlanned = (body: Body) => standOn(plan.face, body, plan.snap.at, o.offsetMm);
  if (!plan.hit) return asPlanned;
  const f = viewportRef.current?.faceOf(plan.hit);
  if (f?.planar) {
    // The plan was already made on the exact face of the geometry as it is now.
    if (resultsAreCurrent() && exactFaces.get(f.key)?.origin === plan.face.origin) return asPlanned;
    const x = await exactHit(plan.hit, 'Place', true);
    if (!x) return null;
    if (x.face?.planar) {
      remember(f.key, x.face);
      const face = { ...snapFace(x.face, f.loops, null, workspaceDefaults.snapCornerDeg), object: plan.face.object };
      return (body) => placeOn({ mmPerPixel: () => mmPerPx }, plan.hit, face, plan.point, body, o, plan.label).transform;
    }
  }
  // A curved face: the exact surface and its direction where the shape touches it.
  const n = plan.face.axes.n;
  const x = await exactHit({ ...plan.hit, point: vec3.sub(plan.at, vec3.scale(n, o.offsetMm)), normal: n }, 'Place');
  return x && ((body) => standOn({ origin: x.point, axes: faceAxes(x.normal) }, body, [0, 0], o.offsetMm));
}

async function commitSolid(item: SolidThing, plan: PlacedPlan, o: ShapeOptions, mmPerPx: number, quiet = false): Promise<boolean> {
  try {
    const at = await confirmed(plan, o, mmPerPx), id = at && await item.make(at);
    if (!id) return false;
    setSelection([id]);
    if (!quiet) placedMessage(`${docStore.project.nodes[id]?.name ?? item.label} placed`);
    return true;
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), 'error');
    return false;
  }
}

/** Say what was placed, with an Undo button that only ever takes back that one step. */
function placedMessage(text: string): void {
  const mark = docStore.historyMark();
  toast(text, 'success', 5000, {
    label: 'Undo',
    run: () => {
      if (mark && docStore.historyMark() === mark) docStore.undo();
      else toast('Something else has changed since. Use Undo at the top to go back step by step.', 'info');
    },
  });
}

/** A new object was put there by hand: it stays there. */
const keepPlace = (id: NodeId): NodeId => { handPlaced.add(id); return id; };

const primitiveThing = (item: Solid): SolidThing => ({
  label: item.label, placing: item.placing, solid: item.ghost, colour: nextColor(docStore.project),
  make: (at) => keepPlace(commands.addPrimitive(docStore, item.primitive, { transform: at(item.placing.body) })),
});
const existingThing = (item: Existing): SolidThing => ({
  label: item.label, placing: item.placing, solid: item.id, colour: docStore.project.nodes[item.id]?.color ?? nextColor(docStore.project),
  make: (at) => {
    if (!docStore.project.nodes[item.id]) return null;
    commands.setTransform(docStore, item.id, at(item.placing.body));
    return item.id;
  },
});
/** Artwork off a stamp's artwork face: an extruded outline, or text that can still be edited. */
const raisedThing = (item: Art): SolidThing => {
  const now = artSolid(item);
  return {
    label: item.label || 'Shape', placing: now.placing, solid: now.ghost, colour: nextColor(docStore.project),
    make: async (at) => {
      const here = staysHere('Add');
      const ready = item.ready ?? (await prepare(item)).ready;
      if (!ready || !here()) return null;
      const regions = ready.regions as ProfileRegion[], transform = at(artSolid({ ready, outlines: [] }).placing.body);
      if (item.payload.kind === 'text') return keepPlace(commands.addText(docStore, { text: addedTextSpec(item.payload.text.trim()), regions, heightMm: RAISED_MM, transform }));
      const name = item.label || ready.name;
      return keepPlace(commands.addProfile(docStore, { name: name[0]!.toUpperCase() + name.slice(1), regions, height: RAISED_MM, transform }));
    },
  };
};

// ---------------------------------------------------------------- surfaces to choose from

const faceKey = (hit: Hit): string | undefined => viewportRef.current?.faceOf(hit)?.key;
const FACES: Faces = { of: faceOf, key: faceKey };
const artKey = (p: Project, hit: Hit): string | undefined => { const s = artworkFaceAt(p, hit); return s ? `art|${s.id}` : undefined; };

/** Every surface under the pointer, nearest first, the build plate too. */
function surfacesAt(item: CarryItem, e: PointerAt): (Surface & { d: number })[] {
  const vp = viewportRef.current;
  if (!vp) return [];
  const p = docStore.project, out: (Surface & { d: number })[] = [];
  vp.pickAll(e, null, item.kind === 'object' ? item.id : null).forEach((hit, d) => {
    const key = (item.kind === 'art' && artKey(p, hit)) || faceKey(hit);
    // A flat face is crossed once; a round one is met again on its far side.
    if (key && !out.some((s) => s.key === key && s.hit && vec3.dot(s.hit.normal, hit.normal) > 0)) out.push({ key, hit, d });
  });
  if (vp.pickPlate(e)) out.push({ ...PLATE_SURFACE, d: Infinity });
  return out;
}

/** The next surface behind `now` under the pointer; after the last one, the first again. */
export function surfaceBehind(item: CarryItem, e: PointerAt, now: Surface | null): Surface | null {
  const all = surfacesAt(item, e);
  const gap = (s: Surface) => (s.hit && now?.hit ? vec3.length(vec3.sub(s.hit.point, now.hit.point)) : 0);
  const here = all.filter((s) => s.key === now?.key).sort((a, b) => gap(a) - gap(b))[0];
  const next = all[(here ? all.indexOf(here) + 1 : 0) % Math.max(1, all.length)];
  return next ? { key: next.key, hit: next.hit } : null;
}

/** Whether a kept surface is still there, unchanged (its object may have been edited, moved or deleted). */
export function stillThere(s: Surface): boolean {
  if (!s.hit) return true;
  const p = docStore.project;
  if (!p.nodes[s.hit.id]) return false;
  return s.key.startsWith('art|') ? artKey(p, s.hit) === s.key : faceKey(s.hit) === s.key;
}

// ---------------------------------------------------------------- artwork

/** A file from outside has no outline before it is dropped: its middle goes on the grid, and nothing lines up with it. */
const artOptions = (item: Art, e: PointerAt, mmPerPx: number): SnapOptions => {
  const { snap } = useWorkspace.getState(), s = docStore.project.settings;
  return { kinds: item.outlines.length ? snap : { edges: false, points: false, spacing: false, inset: false }, insetMm: snap.insetMm, gridMm: s.snapEnabled ? s.snapMm : null, toleranceMm: workspaceDefaults.guideSnapPx * mmPerPx, off: e.altKey };
};
const commitArt = (item: Art, stamp: StampNode, at: XY) => async (quiet = false): Promise<boolean> => {
  const ok = item.ready ? addRegionsPiece(stamp.id, item.ready.regions, item.ready.name, item.ready.origin, at) : await addArtwork(stamp.id, item.payload, at);
  if (ok && !quiet) placedMessage(`${item.label || 'Shape'} added to the stamp picture`);
  return ok;
};
const IN_PICTURE = 'Part of the stamp picture';

function artPlan3d(item: Art, e: PointerAt, kept: Surface | null): Plan {
  const vp = viewportRef.current;
  if (!vp) return { ok: false, text: 'The 3D view is not ready' };
  const p = docStore.project;
  const t = artTarget(vp, e, p, useApp.getState().selection, useWorkspace.getState().placeMode, kept);
  if (!t.ok) return 'reason' in t ? { ok: false, text: t.reason } : solidPlan(raisedThing(item), e, kept, (w) => `Separate raised shape ${w}`);
  const { stamp } = t, w = (q: XY, lift = 0) => worldPointFromArtwork(p, stamp, q, lift);
  const px = vp.mmPerPixel(w(t.at)), o = artOptions(item, e, px), s = snapArtwork(stamp, item.outlines, t.at, o);
  const rings = stamp.artwork.silhouette.flatMap((g) => [g.outer, ...g.holes] as XY[][]);
  // Artwork millimetres to the world: this also mirrors the piece when the stamp does.
  const zero = w([0, 0]), x = vec3.sub(w([1, 0]), zero), y = vec3.sub(w([0, 1]), zero), z = vec3.sub(w([0, 0], 1), zero), at = w(s.at);
  const surface = artSurface(stamp, zero, x), step = o.gridMm ? shownStep(o.gridMm, px) : null;
  const { min, max } = artScene(stamp).frame ?? { min: [-50, -50], max: [50, 50] };
  return {
    ok: true,
    text: IN_PICTURE,
    surface: t.surface,
    commit: commitArt(item, stamp, s.at),
    preview: {
      at,
      face: outlineOf(surface, () => rings.map((r) => r.map((q) => w(q)))),
      outline: item.outlines.length ? flat(item.outlines) : NO_LOOPS,
      matrix: [...x, 0, ...y, 0, ...z, 0, ...at, 1],
      grid: step ? gridOf(surface, step, () => gridLines(rings, step).flatMap(([a, b]) => [w(a), w(b)])) : [],
      guides: [
        ...(s.guideX !== null ? [w([s.guideX, min[1] - 2]), w([s.guideX, max[1] + 2])] : []),
        ...(s.guideY !== null ? [w([min[0] - 2, s.guideY]), w([max[0] + 2, s.guideY])] : []),
      ],
      gaps: s.gaps.map((g) => ({ from: w(g.axis === 0 ? [g.from, g.at] : [g.at, g.from]), to: w(g.axis === 0 ? [g.to, g.at] : [g.at, g.to]), text: mm(g.to - g.from) })),
    },
  };
}

/** One object per stamp artwork and place, to keep its drawn outline and grid by. */
let lastSurface: { artwork: unknown; key: string } | null = null;
function artSurface(stamp: StampNode, zero: Vec3, x: Vec3): object {
  const key = [...zero, ...x].join();
  if (lastSurface?.artwork !== stamp.artwork || lastSurface.key !== key) lastSurface = { artwork: stamp.artwork, key };
  return lastSurface;
}
const flats = new WeakMap<XY[][], Vec3[][]>();
function flat(loops: XY[][]): Vec3[][] {
  let f = flats.get(loops);
  if (!f) flats.set(loops, (f = loops.map((l) => l.map(([x, y]): Vec3 => [x, y, 0]))));
  return f;
}

/** The 2D view on screen: its centre, zoom and place. */
function canvas2d(): Pick<Ghost2d, 'view' | 'rect'> | null {
  const el = document.querySelector<SVGSVGElement>('.art-canvas'), v = el?.dataset.view?.split(' ').map(Number);
  if (!el || v?.length !== 3 || v.some((n) => !Number.isFinite(n))) return null;
  const { left, top, width, height } = el.getBoundingClientRect();
  return { view: v as [number, number, number], rect: { left, top, width, height } };
}

function artPlan2d(item: Art, e: PointerAt): Plan {
  const stamp = activeStamp(docStore.project, useApp.getState().selection), c = canvas2d();
  if (!stamp || !c) return { ok: false, text: 'Select a stamp first, then add this to it' };
  if (stamp.locked) return { ok: false, text: `${stamp.name} is locked` };
  const [cx, cy, s] = c.view, { rect } = c;
  const raw: XY = [cx + (e.clientX - rect.left - rect.width / 2) / s, cy - (e.clientY - rect.top - rect.height / 2) / s];
  const { at, ...guides } = snapArtwork(stamp, item.outlines, raw, artOptions(item, e, 1 / s));
  return { ok: true, text: IN_PICTURE, preview: null, ghost2d: { outlines: item.outlines, at, guides, ...c }, commit: commitArt(item, stamp, at) };
}

export function planFor(item: CarryItem, e: PointerAt, where: Where, kept: Surface | null = null): Plan {
  if (item.kind === 'art') return where === '3d' ? artPlan3d(item, e, kept) : artPlan2d(item, e);
  return where === '3d' ? solidPlan(item.kind === 'solid' ? primitiveThing(item) : existingThing(item), e, kept) : { ok: false, text: 'Solid shapes go in the 3D view' };
}

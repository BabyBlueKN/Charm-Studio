/**
 * What the handles of the 3D view snap to: the other parts and the plate, as a scene for
 * `snapping.ts`, and the lines and measures that show it. Everything is collected once when a drag
 * begins; while it lasts only boxes are compared, never meshes.
 */
import { create } from 'zustand';
import { mat4, vec3, type Aabb, type Vec3 } from '@charm-studio/core';
import { printingDefaults, workspaceDefaults } from '@charm-studio/defaults';
import { meshSize, primitiveDefs, transformToMatrix, type NodeId, type Project, type SceneNode } from '@charm-studio/document';
import type { GizmoDrag, GizmoSnap } from '@charm-studio/render';
import { geometryFor, usePrinting } from '../printing/printing';
import { docStore, onShownSide, useApp, viewportRef } from './app';
import { boxGap2, nearestBoxes, NOTHING_HELD, snapPart, snapSize, snapTurn, type Held, type PartBox, type PartScene, type PartSnap } from './snapping';
import { lengths } from './units';
import { useWorkspace } from './workspace';

type Axis = 0 | 1 | 2;
const WORLD: readonly Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** Directions closer than this count as the same. */
const SAME_WAY = 1 - 1e-9;

interface Part extends PartBox {
  id: NodeId;
  /** Its own directions in the world. */
  frame: readonly Vec3[];
}
/** Whether the three sides of an opened model change together: with the handles and beside its size. On again each time the app starts. */
export const useLinkedSides = create<{ on: boolean }>(() => ({ on: true }));
/** What the Resize handles work on: basic shapes, and models opened as triangles. */
export const hasHandlesToResize = (n: SceneNode | undefined): boolean => n?.kind === 'primitive' || n?.kind === 'mesh';
/** How big it is along its own directions, before any turn. */
function ownSize(n: SceneNode): Vec3 | null {
  if (n.kind === 'primitive') return primitiveDefs[n.primitive].size(n.params);
  return n.kind === 'mesh' ? [...meshSize(n)] : null;
}
interface Drag extends PartScene {
  boxes: Part[];
  /** All dragged parts together. */
  box: Aabb;
  /** The part the handles stand on: the grid counts from it, and a turn or a new size is about it. */
  first: Part;
  at: Vec3;
  held: Held;
}
let drag: Drag | null = null;

const frameOf = (p: Project, id: NodeId): Vec3[] => {
  const m = transformToMatrix({ ...p.nodes[id]!.transform, mirror: [false, false, false] });
  return [0, 1, 2].map((c): Vec3 => [m[c * 4]!, m[c * 4 + 1]!, m[c * 4 + 2]!]);
};

/**
 * The exact world box of a part. The kernel is still at work right after a change: a part that was
 * only moved keeps its box there, and any other is measured as it is drawn.
 */
function boxOfPart(p: Project, id: NodeId): Aabb | null {
  const { results, resultsProject: was } = useApp.getState();
  const box = results.get(id)?.bounds, before = was?.nodes[id], now = p.nodes[id]!;
  if (box && was === p) return box;
  // A group and a cutter also change with other parts.
  if (box && before && now.kind !== 'group' && now.kind !== 'cutter') {
    const { transform: a, ...x } = before as unknown as Record<string, unknown> & { transform: typeof now.transform }, { transform: b, ...y } = now as unknown as typeof before & Record<string, unknown>;
    const same = Object.keys({ ...x, ...y }).every((k) => (x as Record<string, unknown>)[k] === (y as Record<string, unknown>)[k]);
    if (same && String([a.rotation, a.mirror]) === String([b.rotation, b.mirror])) {
      const d = vec3.sub(b.position, a.position);
      return { min: vec3.add(box.min, d), max: vec3.add(box.max, d) };
    }
  }
  return viewportRef.current?.drawnBox(id) ?? null;
}

/** A drag of the handles begins: collect what stays put. */
export function beginPartSnap(ids: readonly NodeId[]): void {
  drag = null;
  const p = docStore.project, parts: Part[] = [];
  for (const id of p.rootIds) {
    if (!p.nodes[id]?.visible || !onShownSide(id)) continue;
    const b = boxOfPart(p, id);
    if (b) parts.push({ id, min: b.min, max: b.max, frame: frameOf(p, id) });
  }
  const mine = parts.filter((x) => ids.includes(x.id)), first = mine.find((x) => x.id === ids[0]);
  if (!first) return;
  const g = geometryFor(p, usePrinting.getState().catalog);
  drag = {
    first, at: p.nodes[first.id]!.transform.position, held: NOTHING_HELD,
    box: { min: [0, 1, 2].map((a) => Math.min(...mine.map((x) => x.min[a as Axis]))) as Vec3, max: [0, 1, 2].map((a) => Math.max(...mine.map((x) => x.max[a as Axis]))) as Vec3 },
    boxes: parts.filter((x) => !ids.includes(x.id)),
    plates: p.printing.plates.map((_, i): PartBox => ({ min: [i * g.pitchMm - g.widthMm / 2, -g.depthMm / 2, 0], max: [i * g.pitchMm + g.widthMm / 2, g.depthMm / 2, 0] })),
  };
}

/** Where the drag goes instead of where the pointer has it. */
export function snapPartDrag(g: GizmoDrag): GizmoSnap | null {
  const vp = viewportRef.current;
  if (!drag || !vp) return null;
  // A press on a handle is not a drag yet: nothing jumps under it.
  if (!g.free && g.travelPx < workspaceDefaults.dragStartPx) return { move: [0, 0, 0], turnDeg: 0, scale: [1, 1, 1], guides: [], gaps: [] };
  return g.mode === 'translate' ? moved(drag, g) : g.mode === 'rotate' ? turned(drag, g) : sized(drag, g);
}

const middleOf = (b: PartBox): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
const reach = (at: Vec3, way: Vec3): number => workspaceDefaults.guideSnapPx * viewportRef.current!.mmPerPixelAlong(at, way);
const label = (mm: number): string => lengths().len(mm, 2);

// ---------------------------------------------------------------- moving

function moved(d: Drag, g: GizmoDrag): GizmoSnap {
  const { snap } = useWorkspace.getState(), s = docStore.project.settings, at = vec3.add(middleOf(d.box), g.move);
  const r = snapPart(d.box, g.move, d, {
    kinds: snap, axes: g.axes, gridMm: s.snapEnabled ? s.snapMm : null, gridFrom: d.at,
    toleranceMm: WORLD.map((w) => reach(at, w)) as Vec3, gapMm: printingDefaults.arrangeSpacingMm, nearest: workspaceDefaults.snapNearestParts, off: g.free, held: d.held,
  });
  d.held = r.held ?? NOTHING_HELD;
  const box: PartBox = { min: vec3.add(d.box.min, r.d), max: vec3.add(d.box.max, r.d) };
  return { move: r.d, ...moveGuides(r, box, d, GUIDE_PX * viewportRef.current!.mmPerPixel(at)) };
}
/** How far a line runs on past the parts it joins, px. */
const GUIDE_PX = 12;

/** The lines that show what a moved part lines up with: from it to the part, or across the plate. */
export function moveGuides(r: Pick<PartSnap, 'guides' | 'gaps' | 'point'>, box: PartBox, scene: PartScene, over: number): Pick<GizmoSnap, 'guides' | 'gaps'> {
  const guides: Vec3[] = [], touches = (b: PartBox, a: number, v: number) => [b.min[a]!, (b.min[a]! + b.max[a]!) / 2, b.max[a]!].some((x) => Math.abs(x - v) < 1e-6);
  r.guides.forEach((v, a) => {
    if (v === null) return;
    const other = nearestBoxes(scene.boxes.filter((b) => touches(b, a, v)), box, 1)[0] ?? nearestBoxes(scene.plates.filter((b) => touches(b, a, v)), box, 1)[0];
    if (!other) return;
    // Along the direction in which the two are further apart; level with the lower one, on the near side.
    const [p, q] = ([0, 1, 2] as const).filter((c) => c !== a) as [Axis, Axis];
    const apart = (c: Axis) => Math.max(other.min[c] - box.max[c], box.min[c] - other.max[c]);
    const along = apart(q) > apart(p) ? q : p, across = along === p ? q : p;
    const from: Vec3 = [0, 0, 0];
    from[a as Axis] = v;
    from[across] = Math.min(other.max[across], Math.max(other.min[across], box.min[across]));
    const to: Vec3 = [...from];
    from[along] = Math.min(box.min[along], other.min[along]) - over;
    to[along] = Math.max(box.max[along], other.max[along]) + over;
    guides.push(from, to);
  });
  if (r.point) for (const w of WORLD) guides.push(vec3.sub(r.point as Vec3, vec3.scale(w, over / 2)), vec3.add(r.point as Vec3, vec3.scale(w, over / 2)));
  const gaps = r.gaps.map(({ axis, from, to }) => {
    const p: Vec3 = [...middleOf(box)], q: Vec3 = [...p];
    // Along the foot of the part.
    if (axis !== 2) p[2] = q[2] = box.min[2];
    p[axis] = from;
    q[axis] = to;
    return { from: p, to: q, text: label(to - from) };
  });
  return { guides, gaps };
}

// ---------------------------------------------------------------- turning

/** The turn about `axis` that brings direction `u` to `v`, both square to it, degrees. */
const turnTo = (axis: Vec3, u: Vec3, v: Vec3): number => (Math.atan2(vec3.dot(axis, vec3.cross(u, v)), vec3.dot(u, v)) * 180) / Math.PI;
const square = (frame: readonly Vec3[], axis: Vec3): Vec3 | null => {
  const c = frame.findIndex((f) => Math.abs(vec3.dot(f, axis)) > SAME_WAY);
  return c < 0 ? null : frame[(c + 1) % 3]!;
};

function turned(d: Drag, g: GizmoDrag): GizmoSnap {
  const { snap } = useWorkspace.getState(), s = docStore.project.settings, axis = g.turnAxis;
  const own = snap.edges ? square(d.first.frame, axis) : null;
  // Straight on the plate comes first, then parallel to a neighbour that stands another way.
  const ways: { deg: number; part: Part | null }[] = [];
  if (own) {
    const add = (frame: readonly Vec3[], part: Part | null) => {
      const to = square(frame, axis);
      const deg = to && turnTo(axis, own, to);
      if (deg !== null && !ways.some((w) => Math.abs((((deg - w.deg) % 90) + 135) % 90 - 45) < 1e-6)) ways.push({ deg, part });
    };
    add(WORLD, null);
    for (const b of nearestBoxes(d.boxes, d.box, workspaceDefaults.snapNearestParts)) add(b.frame, b);
  }
  const r = snapTurn(g.turnDeg, { stepDeg: s.snapEnabled ? s.rotationSnapDeg : null, parallel: ways.map((w) => w.deg), toleranceDeg: workspaceDefaults.guideSnapPx * g.degPerPx, off: g.free, held: d.held });
  d.held = r.held ?? NOTHING_HELD;
  const part = r.parallel === null ? null : ways[r.parallel]!.part, guides: Vec3[] = [];
  if (own && part) {
    // The same direction through both parts.
    const m = mat4.multiply(turnMatrix(axis, r.deg), [...own, 0, ...own, 0, ...own, 0, 0, 0, 0, 1]), way: Vec3 = [m[0]!, m[1]!, m[2]!];
    for (const b of [d.first, part]) {
      const c = middleOf(b), half = Math.sqrt(boxGap2({ min: b.min, max: b.min }, { min: b.max, max: b.max })) * 0.6;
      guides.push(vec3.sub(c, vec3.scale(way, half)), vec3.add(c, vec3.scale(way, half)));
    }
  }
  const top: Vec3 = [...middleOf(d.box)];
  top[2] = d.box.max[2];
  const deg = Number(r.deg.toFixed(1));
  return { turnDeg: r.deg, guides, gaps: deg ? [{ from: top, to: top, text: `${deg}°` }] : [] };
}
function turnMatrix([x, y, z]: Vec3, deg: number): number[] {
  const a = (deg * Math.PI) / 360, s = Math.sin(a);
  return mat4.compose([0, 0, 0], [x * s, y * s, z * s, Math.cos(a)]);
}

// ---------------------------------------------------------------- resizing

/** How big a part is along a direction, if one of its own directions runs that way; else its box says nothing. */
function sizeAlong(p: Project, b: Part, way: Vec3): number | null {
  const n = p.nodes[b.id]!, c = b.frame.findIndex((f) => Math.abs(vec3.dot(f, way)) > SAME_WAY);
  if (c < 0) return null;
  const own = n.features?.length ? null : ownSize(n);
  if (own) return own[c as Axis];
  const w = WORLD.findIndex((f) => Math.abs(vec3.dot(f, way)) > SAME_WAY);
  return w < 0 || !b.frame.every((f) => WORLD.some((q) => Math.abs(vec3.dot(f, q)) > SAME_WAY)) ? null : b.max[w as Axis] - b.min[w as Axis];
}

function sized(d: Drag, g: GizmoDrag): GizmoSnap | null {
  const p = docStore.project, n = p.nodes[d.first.id], own = n && ownSize(n);
  if (!n || !own) return null;
  const { snap } = useWorkspace.getState(), s = p.settings, centre = middleOf(d.first);
  const near = snap.edges ? nearestBoxes(d.boxes, d.box, workspaceDefaults.snapNearestParts) : [];
  const held: (number | null)[] = [null, null, null];
  const each = ([0, 1, 2] as const).filter((a) => g.axes[a] && own[a] > 0).map((a) => {
    const way = d.first.frame[a]!, raw = own[a] * Math.abs(g.scale[a]);
    const same = near.map((b) => ({ b, size: sizeAlong(p, b, way) })).filter((x): x is { b: Part; size: number } => x.size !== null);
    // The side moves less than the size changes when the part grows to both sides.
    const base = vec3.dot(vec3.sub(centre, n.transform.position), way), side = Math.abs(base) + own[a] / 2;
    const r = snapSize(raw, same.map((x) => x.size), { gridMm: s.snapEnabled ? s.snapMm : null, toleranceMm: (reach(centre, way) * own[a]) / side, off: g.free, held: d.held[a] === undefined ? [] : [d.held[a]] });
    held[a] = r.held?.[0] ?? null;
    return { a, way, raw, size: r.size, by: r.same === null ? null : same[r.same]!.b };
  });
  d.held = held;
  // The middle handle keeps the proportions, and an opened model does with every handle unless that is
  // switched off beside its size: one direction lands, the others follow.
  const linked = n.kind === 'mesh' && useLinkedSides.getState().on;
  if (each.length === 3 || linked && each.length > 1) {
    const pull = (e: (typeof each)[number]) => Math.abs(e.size / e.raw - 1);
    const lead = each.filter((e) => e.by).sort((x, y) => pull(x) - pull(y))[0] ?? each.reduce((x, y) => (own[y.a] > own[x.a] ? y : x));
    for (const e of each) {
      if (e === lead) continue;
      e.size = (own[e.a] * lead.size) / own[lead.a];
      e.by = null;
    }
  }
  const scale: Vec3 = [1, 1, 1], gaps: GizmoSnap['gaps'][number][] = [];
  for (const e of each) scale[e.a] = e.size / own[e.a];
  if (linked && each[0]) scale.fill(scale[each[0].a]);
  const measure = (c: Vec3, way: Vec3, size: number) => gaps.push({ from: vec3.sub(c, vec3.scale(way, size / 2)), to: vec3.add(c, vec3.scale(way, size / 2)), text: label(size) });
  for (const e of each) {
    if (each.length > 1 && !e.by) continue;
    // Where the middle of the part is at its new size.
    const c = d.first.frame.reduce<Vec3>((q, way, a) => vec3.add(q, vec3.scale(way, vec3.dot(vec3.sub(centre, n.transform.position), way) * (scale[a as Axis] - 1))), centre);
    measure(c, e.way, e.size);
    if (e.by) measure(middleOf(e.by), e.way, e.size);
  }
  return { scale, guides: [], gaps };
}

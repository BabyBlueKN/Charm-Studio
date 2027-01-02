/** What a person points at on a part (CX-56): `pickModel` and `pickPart` of packages/mesh for the tool Click a part, without the worker round them. */
import { splitterDefaults } from '@charm-studio/defaults';
import { type CutAway, choiceShape, figureParts, packChoice, paletteOf, withoutSpecks, neighboursOf, pickModel, pickPart, rayHit, thingAt, type PickedArea, type PickModel, type PickReason, type PickSizes, type TriMesh, type Vec3, areaAt, brushed, giveTo, handOf, ownersOf, settleStroke, sizesAt, takeFrom, TriTree, withHand, type AreaSizes, type Hand, type Picked, straySpotsHome, cutFrom, type WholeFigure } from '@charm-studio/mesh';
import { frontFromEyes, nameParts, plainNames } from './figure';
import type { Box } from './partSize';
import { maskOf } from './planShape';

/** What lights up, in the part's own place. */
export interface PickShape { positions: Float32Array; indices: Uint32Array; edge: Float32Array }
/** A thing with a name, to choose without pointing at it, and a triangle in it. */
export interface PickName { name: string; triangle: number }
export interface PickTouch { triangle: number; at: Vec3 }
/** A click on the model. `size`: which of the areas round it was chosen instead of the one it takes by itself. */
export interface PickClick { triangle: number; out: boolean; size?: number }
/** What the area is made of: clicks, and what each stroke of the brush did (`stroke`). */
export interface PickAsk { points: readonly PickClick[]; strokes: readonly Hand[] }
/** A stroke of the brush as it was drawn. `settle`: its edge goes to the groove or the colour line beside it. */
export interface PickStroke { eye: Vec3; ways: Vec3[]; radiusMm: number; add: boolean; settle: boolean; /** What Look inside cuts away: it goes through that. */ cut?: CutAway | undefined }
/** What was chosen, without its triangles. `loops`: how many closed edges it has; a cut goes along the longest. */
export interface PickArea { kind: PickedArea['kind']; side: PickedArea['side']; name: string | null; areaMm2: number; loops: number; way: Vec3; /** A place on its skin, about in the middle: which piece it became. */ at: Vec3; /** The line round it, where one line goes all the way round. */ line: Vec3[] | null }
export interface PickShown {
  shape: PickShape | null;
  reason: PickReason | null;
  /** Points that gave nothing, by their place among those that add. */
  missed: { point: number; reason: PickReason }[];
  areas: PickArea[];
  /** The longest edge of the largest area: the line to cut along. */
  loop: Vec3[] | null;
  /** All that was chosen, as the text it is kept with (`packChoice`): for a cut along the whole edge of it, however many places it has. */
  text: string | null;
  /** How large the largest area is, by its skin. */
  box: Box | null;
  /** Which of the areas round the last click that adds it has, from small to large, and how many there are. */
  size: { at: number; of: number } | null;
}

const D = splitterDefaults;
export const pickSizes = (): PickSizes => ({ ...D.pick, mostColours: D.filaments.most, limbs: D.limbs, limbEdge: { ...D.limbEdge, outlineMm: D.partPlan.outlineMm }, loop: D.edgeCut });

/** The areas of a figure of several large colours, hair, face, sleeves and dress, and the way it faces by its eyes; null for any other. */
function manyParts(mesh: TriMesh, rgb: Uint8Array, known?: Vec3) {
  const { of, colours } = paletteOf(mesh, rgb, D.filaments.most, D.manyColours.paletteOne), palette = withoutSpecks(mesh, mesh.source ? of.map((c, t) => (mesh.source![t] === -1 ? 255 : c)) : of, D.project.leastPatchMm2), list = colours.map((c) => c.rgb);
  const found = figureParts(mesh, palette, list, (t) => [rgb[3 * t]!, rgb[3 * t + 1]!, rgb[3 * t + 2]!], D.manyColours);
  return found && { parts: found.parts, list, front: known ?? frontFromEyes(mesh, found.parts.slice(1), found.parts.reduce((s, q) => s + q.areaMm2, 0)) ?? ([0, -1, 0] as Vec3) };
}
/** Those areas with their names as in the plan of Split it for me. */
function namedParts(mesh: TriMesh, rgb: Uint8Array, whole?: WholeFigure): { list: { triangles: Uint8Array; name: string | null }[]; front: Vec3 } | null {
  const found = manyParts(mesh, rgb, whole?.front);
  if (!found) return null;
  const { list, front } = found, cut = cutFrom(mesh, whole, D.pick.cut);
  const own = straySpotsHome(mesh, found.parts.map((q) => q.triangles), rgb, D.straySpots);
  return { list: nameParts(mesh, found.parts, list, { front, cut }).map((name, i) => ({ triangles: own[i]!, name: name || 'Body' })), front };
}

/** The way a whole figure faces, as `PickJob.front` has it: from its eyes, else from its shape. For one that is cut before anything looked it over; some seconds on a large one. */
export function facingOf(mesh: TriMesh, colours: Uint8Array | null): Vec3 {
  return (colours && manyParts(mesh, colours))?.front ?? pickModel(mesh, pickSizes(), { colours }).front ?? [0, -1, 0];
}

type Sourced = TriMesh & { source: Int32Array };
export class PickJob {
  readonly model: PickModel;
  /** The way the figure faces: for the parts that are cut from it (`WholeFigure`). */
  readonly front: Vec3;
  private readonly near: Int32Array;
  private readonly on: Uint8Array;
  /** `whole`: the figure as it was before it was cut, when this is one part of it: what something is, is told by where it was. */
  constructor(private readonly mesh: TriMesh, colours: Uint8Array | null, whole?: WholeFigure) {
    const parts = colours && namedParts(mesh, colours, whole);
    this.model = pickModel(mesh, pickSizes(), { colours, parts: parts && parts.list, ...(whole && { whole }) });
    this.front = whole?.front ?? parts?.front ?? this.model.front ?? [0, -1, 0];
    this.plainNames(colours, this.front);
    this.near = this.model.inner?.tree.neighbours ?? neighboursOf(mesh.indices, mesh.positions.length / 3);
    this.on = new Uint8Array(mesh.indices.length / 3);
  }
  /** What is not known for sure on a part that was cut is called by its colour and its place on that part. */
  private plainNames(colours: Uint8Array | null, front: Vec3): void {
    const { mesh, model: { things } } = this, unsure = things.filter((g) => g.unsure), had = new Map<string, number>(), n = mesh.indices.length / 3;
    plainNames(mesh, unsure.map((g) => { const triangles = new Uint8Array(n); for (const t of g.triangles) triangles[t] = 1; return { triangles }; }), front, colours && ((t) => (mesh.source?.[t] === -1 ? null : [colours[3 * t]!, colours[3 * t + 1]!, colours[3 * t + 2]!]))).forEach((name, i) => {
      const k = (had.get(name) ?? 0) + 1;
      had.set(name, k);
      Object.assign(unsure[i]!, { name: k > 1 ? `${name} ${k}` : name });
    });
  }
  /** What was found that has a name, the arms and legs first and what has only a colour and a place last; of two with the same name both, told apart by a number. */
  names(): PickName[] { return this.named().map(({ name, triangle }) => ({ name, triangle })); }
  /** What the plan of Split it for me found on this part is called what it is called here, where that is the same thing; null for any other, and for all but the closest of several. */
  namesOf(objects: readonly string[]): (string | null)[] {
    const named = this.named(), share = D.partNames.oneShare, best = named.map((): { at: number; alike: number } => ({ at: -1, alike: share }));
    objects.forEach((o, at) => {
      if (!o) return;
      const on = maskOf(this.mesh as Sourced, o), all = on.reduce((s, v) => s + v, 0);
      named.forEach(({ of }, k) => {
        let both = 0;
        for (const t of of) both += on[t] ?? 0;
        const alike = Math.min(both / (all || 1), both / of.length);
        if (alike > best[k]!.alike) best[k] = { at, alike };
      });
    });
    return objects.map((_, at) => named.filter((_n, k) => best[k]!.at === at).at(0)?.name ?? null);
  }
  private named(): (PickName & { of: ArrayLike<number> & Iterable<number> })[] {
    const list: (PickName & { of: ArrayLike<number> & Iterable<number> })[] = [];
    this.model.things.forEach((g) => {
      if (!g.name) return;
      const had = (n: string): boolean => list.some((q) => q.name === n) || (n !== g.name && this.model.things.some((o) => o.name === n));
      let name = g.name;
      for (let k = 2; had(name); k++) name = `${g.name} ${k}`;
      // One that a click on takes this very thing: of its skin, never of the flat face that a cut left in it, which lies first in a part. What
      // cannot be taken off, a loose piece, has no name to choose.
      const at = this.model.things.indexOf(g), own = g.triangles.find((t) => this.mesh.source?.[t] !== -1 && thingAt(this.model, t) === at);
      if (own !== undefined && !pickPart(this.model, { add: [own] }).reason) list.push({ name, triangle: own, of: g.triangles });
    });
    return list.sort((a, b) => Number(a.name.includes(',')) - Number(b.name.includes(',')) || a.name.localeCompare(b.name));
  }
  /** The triangle under a click, and the place on it. */
  touch(from: Vec3, way: Vec3): PickTouch | null {
    const t = rayHit(this.mesh, from, way), { positions: p, indices: x } = this.mesh;
    if (t < 0) return null;
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => p[3 * x[3 * t + k]! + i]!)) as [Vec3, Vec3, Vec3], u = b.map((v, i) => v - a[i]!), v = c.map((q, i) => q - a[i]!);
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], dot = (q: readonly number[]): number => q[0]! * n[0]! + q[1]! * n[1]! + q[2]! * n[2]!;
    const far = (dot(a) - dot(from)) / dot(way);
    return { triangle: t, at: from.map((q, i) => q + far * way[i]!) as Vec3 };
  }
  /** What a click there would take. `had`: what is lit up already, so that it is not sent again. */
  under(from: Vec3, way: Vec3, had: number): { thing: number; shape: PickShape | null } {
    const hit = this.touch(from, way), thing = hit ? thingAt(this.model, hit.triangle) : -1;
    if (thing < 0 || thing === had) return { thing, shape: null };
    const { triangles } = this.model.things[thing]!;
    for (const t of triangles) this.on[t] = 1;
    const shape = choiceShape(this.mesh, this.near, this.on);
    for (const t of triangles) this.on[t] = 0;
    return { thing, shape };
  }
  /** The middle of the triangle that lies nearest to the middle of them all. */
  private middle(triangles: Uint32Array): Vec3 {
    const { positions: p, indices: x } = this.mesh, of = (t: number): Vec3 => [0, 1, 2].map((i) => (p[3 * x[3 * t]! + i]! + p[3 * x[3 * t + 1]! + i]! + p[3 * x[3 * t + 2]! + i]!) / 3) as Vec3, all: Vec3 = [0, 0, 0];
    for (const t of triangles) of(t).forEach((v, k) => { all[k] = all[k]! + v / triangles.length; });
    let best = of(triangles[0]!), far = Infinity;
    for (const t of triangles) { const q = of(t), d = Math.hypot(q[0] - all[0], q[1] - all[1], q[2] - all[2]); if (d < far) { far = d; best = q; } }
    return best;
  }
  /** Only the skin of one part of a plan can be taken from now on: the one that is clicked first. Null: no plan. */
  inPlan(objects: readonly string[] | null): void {
    this.owner = objects && ownersOf(objects.map((o) => (o ? maskOf(this.mesh as Sourced, o) : null)), this.on.length);
    this.sizes.clear();
    this.areas.clear();
  }
  pick(ask: PickAsk): PickShown {
    const r = this.found(ask), { mesh } = this, largest = r.areas[0], add = ask.points.filter((p) => !p.out).at(-1), all = add && this.sizesOf(add.triangle, this.within(ask));
    const shape = r.areas.length ? choiceShape(mesh, this.near, r.on) : null, min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    // The edge as it will be cut, not from triangle to triangle.
    if (shape && r.areas.every((a) => a.edges.length)) shape.edge = Float32Array.from(r.areas.flatMap((a) => a.edges.flatMap(({ points: q }) => q.flatMap((v, i) => [...v, ...q[(i + 1) % q.length]!]))));
    if (largest) for (const t of largest.triangles) for (let k = 0; k < 9; k++) { const c = k % 3, v = mesh.positions[3 * mesh.indices[3 * t + (k - c) / 3]! + c]!; if (v < min[c]!) min[c] = v; if (v > max[c]!) max[c] = v; }
    return {
      shape, reason: r.reason, missed: r.missed,
      areas: r.areas.map(({ kind, side, name, areaMm2, edges, way, triangles }) => ({ kind, side, name, areaMm2, loops: edges.length, way, at: this.middle(triangles), line: edges.length === 1 ? edges[0]!.points : null })), loop: largest?.edges[0]?.points ?? null,
      box: largest ? { min, max } : null, size: add && all && all.of.length > 1 && !r.missed.length ? { at: add.size ?? all.start, of: all.of.length } : null,
      text: r.areas.length ? packChoice(mesh as Parameters<typeof packChoice>[0], r.on) : null,
    };
  }
  /** What a stroke of the brush over what is chosen does to it, for `pick`; null when it met nothing, or nothing would be left. */
  stroke(ask: PickAsk, { eye, ways, radiusMm, add, settle, cut }: PickStroke): Hand | null {
    const { mesh, near } = this, tree = this.model.inner?.tree, under = tree && brushed(mesh, near, (this.tree ??= new TriTree(mesh.positions, mesh.indices)), eye, ways, radiusMm, undefined, cut);
    if (!tree || !under) return null;
    if (mesh.source) for (let t = 0; t < under.length; t++) if (mesh.source[t] === -1) under[t] = 0;
    if (!under.includes(1)) return null;
    const before = this.found(ask, true).on, was = [before], painted = add ? giveTo(near, was, under, 0) : takeFrom(mesh, near, was, under, 0), left = painted[0]!;
    // Nothing would be left of it: that is Undo, or another click.
    if (!add && !left.includes(1)) return null;
    const after = (settle ? settleStroke(mesh, tree, was, painted, under, 0, D.planFix.settle, radiusMm) : painted)[0]!, had = new Uint8Array(before.length);
    for (const { more, less } of ask.strokes) for (const list of [more, less]) for (const t of list) had[t] = 1;
    return handOf(before, after, under, add, had);
  }
  /** What is chosen as the plan keeps it. */
  object(ask: PickAsk): string { return packChoice(this.mesh as Sourced, this.found(ask, true).on); }

  private owner: Int32Array | null = null;
  private tree: TriTree | null = null;
  private readonly sizes = new Map<number, AreaSizes>();
  private readonly areas = new Map<string, Uint32Array>();
  /** Where the area may lie: on the part of the plan that the first click is on. */
  private within({ points }: PickAsk): Uint8Array | null {
    const { owner } = this, first = points.find((p) => !p.out);
    if (!owner || !first) return null;
    const on = new Uint8Array(owner.length), of = owner[first.triangle]!;
    for (let t = 0; t < on.length; t++) if (owner[t] === of) on[t] = 1;
    return on;
  }
  private sizesOf(triangle: number, within: Uint8Array | null): AreaSizes {
    let s = this.sizes.get(triangle);
    if (!s) this.sizes.set(triangle, (s = sizesAt(this.model, triangle, within)));
    return s;
  }
  private found({ points, strokes }: PickAsk, light = false): Picked {
    const adds = points.filter((p) => !p.out), outs = points.filter((p) => p.out).map((p) => p.triangle), { model } = this, within = this.within({ points, strokes });
    const sized = adds.map(({ triangle, size }): Uint32Array | null => {
      const own = thingAt(model, triangle);
      // On the body itself nothing stands out, and that is said.
      if (size === undefined && !within && own < 0) return null;
      const { of, start } = this.sizesOf(triangle, within), at = Math.max(0, Math.min(of.length - 1, size ?? start));
      if (!of.length || (size === undefined && of[at] === -1 - own && !within)) return null;
      const key = `${triangle} ${of[at]}`;
      let list = this.areas.get(key);
      if (!list) this.areas.set(key, (list = areaAt(model, of[at]!, triangle, within)));
      return list;
    });
    const r = pickPart(model, { add: adds.map((p) => p.triangle), out: outs, sized, light: light || !!strokes.length });
    return withHand(model, r, strokes, within, outs, light);
  }
}

/** Free what touches (CX-73), apart from the worker it runs in, so that it can be tested without one: what of a model touches something else, and the air under it. */
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { checkMesh, choiceShape, crossings, likeOf, loadEngine, madeLike, MeshError, packChoice, painted, pickPart, roundingOf, slit, smallGaps, unpackChoice, type MeshHealth, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import type { PickJob, PickShape } from './pickJob';
import { cleanColours } from './freeColours';
import type { FreeSizes, FreeThing, SlitCut } from './recipe';

type Mesh = TriMesh & { source: Int32Array };
/** Where a thing stays joined: the skin beside its edge there, packed, a place on that edge, and what to light up. */
export interface Joint { joined: string; at: Vec3; shape: PickShape }
/** Something on the model that touches the rest. `sure`: it is known where it has to stay joined; else `guess` is only shown, and a person says whether it is right. */
export interface Touching { name: string; triangle: number; object: string; joined: string | null; sure: boolean; guess: Joint | null; touchMm: number; shape: PickShape }
/** What became of one thing: null when it came free, or why not, in words. */
export type FreeResult = string | null;
export interface FreeMade { mesh: Mesh | null; health: MeshHealth | null; results: FreeResult[]; /** For each thing: whether the gap was cut into what it lies on, and how much of that is left there, mm. */ slits: ({ leftMm: number } | null)[] }

const D = splitterDefaults.free;
const at = (p: ArrayLike<number>, v: number): Vec3 => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!];

/** By the names of the parts of a figure (`figure.ts`). What a thing goes into or is held by; the head; what other things lie against; and what cannot hang free. */
const HOLDS = /sleeve|glove|\barms?$/i, ARM = /\b(arms?|hand)$/i, HEAD = /face|head/i, BODY = /body|bodice|skirt|hair$|legs|underside/i, CLOTHES = /body|bodice|skirt/i;
const FIXED = /eye|mouth|belly|face$|head$|body|bodice|sleeve|skirt|neck|band|claw|leg|foot|underside/i;
/** The way each triangle faces, evened over its neighbours, length 1. */
function facings({ positions: p, indices: x }: TriMesh, near: Int32Array): Float32Array {
  const long = (f: Float32Array): Float32Array => { for (let i = 0; i < f.length; i += 3) { const l = Math.hypot(f[i]!, f[i + 1]!, f[i + 2]!) || 1; for (let k = 0; k < 3; k++) f[i + k]! /= l; } return f; };
  let f: Float32Array = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 3) {
    const [a, b, c] = [at(p, x[i]!), at(p, x[i + 1]!), at(p, x[i + 2]!)], u = b.map((v, k) => v - a[k]!), v = c.map((q, k) => q - a[k]!);
    f.set([u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], i);
  }
  long(f);
  for (let turn = 0; turn < D.facingTurns; turn++) f = long(Float32Array.from(f, (v, i) => { const t = 3 * Math.floor(i / 3), k = i - t; return v + [0, 1, 2].reduce((s, j) => s + (near[t + j]! < 0 ? 0 : f[3 * near[t + j]! + k]!), 0); }));
  return f;
}

/** Finds what touches something else, on a model that was looked over once. */
export class TouchFinder {
  private readonly mesh: Mesh;
  private readonly near: Int32Array;
  private facing: Float32Array | null = null;
  /** On what the tool Click a part has worked out already. */
  constructor(private readonly picks: PickJob) {
    const { inner } = picks.model;
    if (!inner) throw new Error('Nothing can be chosen on this model. Press “Do it all for me” first.');
    this.mesh = inner.mesh as Mesh;
    this.near = inner.tree.neighbours;
  }
  /** What a click takes; null beside the model, or where nothing stands out. */
  click(from: Vec3, way: Vec3): Touching | null {
    const hit = this.picks.touch(from, way);
    return hit && this.of(hit.triangle, null);
  }
  /** All that has a name, can hang free, and lies against something else; what touches longest first. */
  all(): Touching[] {
    const list = this.picks.names().flatMap(({ name, triangle }) => (FIXED.test(name) ? [] : this.of(triangle, name) ?? [])).filter((t) => t.touchMm >= D.leastTouchMm);
    return list.sort((a, b) => Number(b.sure) - Number(a.sure) || b.touchMm - a.touchMm);
  }
  /**
   * Of a thing: where it lies against the body, clothes or hair it is to come free. It stays joined to what it goes into or holds: a sleeve, an
   * arm, something smaller. With nothing of that kind beside it, where it stays joined is a guess. Skin that is the face and the arms in one comes
   * free only where the arms lie on the clothes (`armsOn`).
   */
  private of(triangle: number, called: string | null): Touching | null {
    const { mesh, near, picks } = this, { positions: p, indices: x } = mesh, inner = picks.model.inner, { on, areas } = pickPart(picks.model, { add: [triangle] });
    if (!inner || !areas.length) return null;
    const { things, at: smallest } = inner, name = called ?? areas[0]!.name, area = areas.reduce((s, a) => s + a.areaMm2, 0), kinds = new Map<number, boolean>();
    const opens = (k: number): boolean => {
      const beside = things[k]?.name ?? '';
      if (k < 0) return true;
      if (HOLDS.test(beside) || (/hair/i.test(name ?? '') && HEAD.test(beside)) || (HEAD.test(beside) && !ARM.test(name ?? ''))) return false;
      return BODY.test(beside) || things[k]!.areaMm2 > area;
    };
    const joined = new Uint8Array(on.length), rest = { mm: 0, held: false }, skin = HEAD.test(name ?? '') && ARM.test(name ?? ''), lies = skin ? this.armsOn(on, (u) => CLOTHES.test(things[smallest[u]!]?.name ?? '') || smallest[u]! < 0) : null;
    let touchMm = 0;
    for (let i = 0; i < x.length; i++) {
      const t = Math.floor(i / 3), u = near[i]!;
      if (!on[t] || u < 0 || on[u]) continue;
      const k = smallest[u]!, a = at(p, x[i]!), b = at(p, x[i % 3 === 2 ? i - 2 : i + 1]!), mm = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (lies) {
        // The line between two colours may run beside the crease here, so all of it counts.
        if (lies.has(i)) touchMm += mm; else { joined[u] = 1; rest.mm += mm; }
        continue;
      }
      if (!kinds.has(k)) kinds.set(k, opens(k));
      if (!kinds.get(k)) { joined[u] = 1; rest.mm += mm; rest.held ||= ARM.test(things[k]!.name ?? '') || HOLDS.test(things[k]!.name ?? ''); } else if (this.valley(t, u)) touchMm += mm;
    }
    const known = rest.mm >= D.leastJoinMm, sure = known && (lies ? lies.size > 0 : rest.held || ARM.test(name ?? '') || /hair/i.test(name ?? '')), { shape } = picks.pick({ points: [{ triangle, out: false }], strokes: [] });
    return shape && { name: lies?.size ? 'Arms' : name ?? 'This part', triangle, object: packChoice(mesh, on), joined: known ? packChoice(mesh, joined) : null, sure, guess: sure ? null : known ? this.jointOf(on, joined) : this.guess(on), touchMm, shape };
  }
  /**
   * Of skin that is face and arms in one: the edges where an arm or a hand lies on the clothes, by their place in `indices`. Each such place has an
   * outline of its own; the longest beside clothes is the neckline. Where an arm comes out of a sleeve the skin faces outward all along, away from it.
   */
  private armsOn(on: Uint8Array, clothes: (u: number) => boolean): Set<number> {
    const { near } = this, f = this.facing ??= facings(this.mesh, near);
    const lines = this.outlines(on).map(({ edges, mm, area }) => {
      const l = { edges, area, mm: mm.reduce((s, v) => s + v, 0), dress: 0, faces: [0, 0, 0] as Vec3 };
      edges.forEach((i, j) => { if (clothes(near[i]!)) l.dress += mm[j]!; for (let k = 0; k < 3; k++) l.faces[k]! += mm[j]! * f[3 * Math.floor(i / 3) + k]!; });
      return l;
    });
    const beside = lines.filter((l) => l.dress > l.mm / 2), neck = beside.reduce((m, l) => Math.max(m, l.mm), 0);
    const outward = (l: { mm: number; faces: Vec3; area: Vec3 }): number => l.faces.reduce((s, v, k) => s + v * l.area[k]!, 0) / (l.mm * Math.hypot(...l.area) || 1);
    return new Set(beside.filter((l) => l.mm < neck && l.mm >= D.arms.leastMm && l.dress >= D.arms.dress * l.mm && outward(l) < D.arms.mostOutward).flatMap((l) => l.edges));
  }
  /** The closed outlines of a thing: their edges by their place in `indices`, how long each is, and the area inside with the way it faces. */
  private outlines(on: Uint8Array): { edges: number[]; mm: number[]; area: Vec3 }[] {
    const { near } = this, { positions: p, indices: x } = this.mesh, up = new Map<number, number>(), root = (v: number): number => { let r = v; while (up.has(r)) r = up.get(r)!; return r; };
    const rim: number[] = [], end = (i: number): number => x[i % 3 === 2 ? i - 2 : i + 1]!;
    for (let i = 0; i < x.length; i++) {
      if (!on[Math.floor(i / 3)] || near[i]! < 0 || on[near[i]!]) continue;
      rim.push(i);
      const a = root(x[i]!), b = root(end(i));
      if (a !== b) up.set(a, b);
    }
    const lines = new Map<number, { edges: number[]; mm: number[]; area: Vec3 }>();
    for (const i of rim) {
      const a = at(p, x[i]!), b = at(p, end(i)), key = root(x[i]!), l = lines.get(key) ?? { edges: [], mm: [], area: [0, 0, 0] };
      lines.set(key, l);
      l.edges.push(i);
      l.mm.push(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
      for (let k = 0; k < 3; k++) { const m = (k + 1) % 3, n = (k + 2) % 3; l.area[k]! += (a[m]! * b[n]! - a[n]! * b[m]!) / 2; }
    }
    return [...lines.values()];
  }
  /** Where a thing may stay joined when nothing says it: the largest of its contacts, or with only one the highest place on its edge, at an end. Only to be shown and asked about. */
  private guess(on: Uint8Array): Joint | null {
    const { positions: p, indices: x } = this.mesh, lines = this.outlines(on).sort((a, b) => Math.hypot(...b.area) - Math.hypot(...a.area)), line = lines[0];
    if (!line) return null;
    if (lines.length > 1) { const all = new Uint8Array(on.length); for (const i of line.edges) all[this.near[i]!] = 1; return this.jointOf(on, all); }
    const points = line.edges.map((i) => at(p, x[i]!)), mid = [0, 1, 2].map((k) => points.reduce((s, q) => s + q[k]!, 0) / points.length), top = points.reduce((m, q) => Math.max(m, q[2]), -Infinity);
    const out = (q: Vec3): number => Math.hypot(q[0] - mid[0]!, q[1] - mid[1]!, q[2] - mid[2]!), high = points.filter((q) => q[2] >= top - 1e-3);
    return this.joinNear(on, high.reduce((a, b) => (out(b) > out(a) + 1e-3 ? b : a)));
  }
  /** A joint to look at: the skin on both sides of its edge, wide enough to be seen. */
  private jointOf(on: Uint8Array, joined: Uint8Array): Joint | null {
    const { near, mesh } = this, { positions: p, indices: x } = mesh, seen = new Uint8Array(on.length), row: { t: number; from: Vec3 }[] = [], points: Vec3[] = [];
    for (let i = 0; i < x.length; i++) { const t = Math.floor(i / 3), u = near[i]!; if (on[t] && u >= 0 && !on[u] && joined[u]) { const from = at(p, x[i]!); points.push(from); row.push({ t, from }, { t: u, from }); } }
    if (!points.length) return null;
    for (let q = row.pop(); q; q = row.pop()) {
      const { t, from } = q;
      if (seen[t] || Math.min(...[0, 1, 2].map((k) => { const c = at(p, x[3 * t + k]!); return Math.hypot(c[0] - from[0], c[1] - from[1], c[2] - from[2]); })) > D.showMm) continue;
      seen[t] = 1;
      for (let k = 0; k < 3; k++) if (near[3 * t + k]! >= 0) row.push({ t: near[3 * t + k]!, from });
    }
    const mid = [0, 1, 2].map((k) => points.reduce((s, q) => s + q[k]!, 0) / points.length), far = (q: Vec3): number => Math.hypot(q[0] - mid[0]!, q[1] - mid[1]!, q[2] - mid[2]!);
    return { joined: packChoice(mesh, joined), at: points.reduce((a, b) => (far(b) < far(a) ? b : a)), shape: choiceShape(mesh, near, seen) };
  }
  /** Whether the skin goes inward between two neighbours, as where one thing lies against another. */
  private valley(t: number, u: number): boolean {
    const { positions: p, indices: x } = this.mesh, mid = (q: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * q]! + k]! + p[3 * x[3 * q + 1]! + k]! + p[3 * x[3 * q + 2]! + k]!) / 3) as Vec3;
    const a = mid(t), b = mid(u), way = a.map((v, k) => b[k]! - v), far = Math.hypot(...way) || 1, f = this.facing ??= facings(this.mesh, this.near);
    return way.reduce((s, w, k) => s + (w * (f[3 * t + k]! - f[3 * u + k]!)) / far, 0) > D.leastValley;
  }
  /** Where a click says a thing is to stay joined: the skin beside its edge, round the place on that edge nearest to the click. Null beside the model. */
  joinAt(object: string, from: Vec3, way: Vec3): Joint | null {
    const hit = this.picks.touch(from, way);
    return hit && this.joinNear(unpackChoice(this.mesh, object, this.near), hit.at);
  }
  private joinNear(on: Uint8Array, to: Vec3): Joint | null {
    const { mesh, near } = this, { positions: p, indices: x } = mesh, rim: number[] = [], beside: number[] = [], joined = new Uint8Array(on.length);
    on.forEach((yes, t) => { if (yes) for (let k = 0; k < 3; k++) { const u = near[3 * t + k]!; if (u >= 0 && !on[u]) { const a = x[3 * t + k]!; rim.push(a, x[3 * t + ((k + 1) % 3)]!, a); beside.push(u); } } });
    if (!rim.length) return null;
    const far = (a: ArrayLike<number>, b: readonly number[], i = 0): number => Math.hypot(a[i]! - b[0]!, a[i + 1]! - b[1]!, a[i + 2]! - b[2]!), best = beside.reduce((m, _, i) => (far(p, to, 3 * rim[3 * i]!) < far(p, to, 3 * rim[3 * m]!) ? i : m), 0), place = at(p, rim[3 * best]!);
    beside.forEach((u, i) => { if (i === best || far(p, place, 3 * rim[3 * i]!) <= D.joinMm) joined[u] = 1; });
    const joint = this.jointOf(on, joined);
    return joint && { ...joint, at: place };
  }
}

/** The engine says itself why, one kind for several reasons; only where the app has a button for it that is said here. */
const SAID: Partial<Record<string, string>> = { 'not-closed': 'The model has holes. Press “Do it all for me” first, then try again.' };
/** Why a thing did not come free, in plain words. */
export const refused = (e: unknown): string => (e instanceof MeshError ? SAID[e.code] ?? e.message : 'This one could not be done here.');

/** Which triangle of the mesh before each one of the mesh after came from. */
const parent = (s: number): number => Math.max(s, likeOf(s));

/**
 * Whether a model is worse than the one it was made from, anywhere: no longer sound, in more pieces, or going through itself where it did not.
 * What it had before is no fault of this step. `from`: the triangle of `was` each one came from, below 0 for new ones (`likeOf`).
 */
export function worse(was: TriMesh, now: TriMesh, from: Int32Array, health: MeshHealth, pieces: number): boolean {
  if (!health.ready || health.shells > pieces) return true;
  if (!health.issues.some((i) => i.kind === 'self-intersecting')) return false;
  // Skin that stayed as it was can only meet what changed: nothing else has to be looked at.
  const stayed = (t: number): boolean => from[t]! >= 0 && [0, 1, 2].every((k) => [0, 1, 2].every((i) => now.positions[3 * now.indices[3 * t + k]! + i] === was.positions[3 * was.indices[3 * from[t]! + k]! + i]));
  const changed = Uint8Array.from(from, (_, t) => Number(!stayed(t))), least = 4 * roundingOf(now.positions), found = crossings(now.positions, now.indices, (t) => !!changed[t]).filter((c) => c.depthMm > least);
  if (!found.length) return false;
  // The same two have to have met before: that each met something says nothing. New skin met nothing yet.
  const two = (a: number, b: number): string => `${Math.min(a, b)},${Math.max(a, b)}`, before = new Set(found.flatMap((c) => [from[c.a]!, from[c.b]!])), old = new Set(crossings(was.positions, was.indices, (t) => before.has(t)).map((c) => two(c.a, c.b)));
  return found.some((c) => from[c.a]! < 0 || from[c.b]! < 0 || !old.has(two(from[c.a]!, from[c.b]!)));
}
const WORSE = 'Freeing it would damage the surface somewhere, so it was left as it was. Try another gap, or another place where it stays joined.';

/**
 * Frees one thing after the other, each on what the ones before left. What is refused leaves the model as it was, and the others go on.
 * A thing is lifted off a little (`smallGaps`); where that cannot be done, and `cut` says how, the gap goes into what it lies on (`slit`).
 * No mesh when nothing came free.
 */
export async function freeJob(input: Mesh, things: readonly FreeThing[], sizes: FreeSizes, colours: Uint8Array | null, onThing?: (index: number) => void, cut?: SlitCut): Promise<FreeMade> {
  const engine = await loadEngine(wasmUrl), results: FreeResult[] = [], slits: FreeMade['slits'] = [];
  // The masks are worked out before anything changes, and carried along by the triangles each step came from.
  let mesh = input, health: MeshHealth | null = null, paint = colours, masks = things.map((t) => ({ on: unpackChoice(input, t.object), joined: t.joined ? unpackChoice(input, t.joined) : null }));
  for (const [i, thing] of things.entries()) {
    onThing?.(i);
    const { on, joined } = masks[i]!, { positions, indices, source: was } = mesh, plain = { positions, indices, source: Int32Array.from(was.keys()) }, pin = joined ? { triangles: joined } : undefined;
    // The engine takes one closed piece only, so that is what there was.
    const tried = <R extends { mesh: Mesh }>(r: R): R & { now: MeshHealth } => { const now = checkMesh(engine, r.mesh); if (worse(mesh, r.mesh, r.mesh.source, now, 1)) throw new MeshError('held', WORSE); return { ...r, now }; };
    try {
      let r: { mesh: Mesh; now: MeshHealth; leftMm?: number };
      try {
        if (thing.slit) throw new MeshError('held', WORSE);
        r = tried(smallGaps(plain, on, sizes, pin, paint ? { colours: paint } : {}));
      } catch (e) {
        // A model with holes, or a choice that is none, is no better for the other way.
        if (!cut || !(e instanceof MeshError) || e.code === 'not-closed') throw e;
        try { r = tried(slit(engine, plain, on, sizes, { ...cut, gapMm: sizes.gapMm }, pin)); } catch (second) { throw second instanceof MeshError && !thing.slit ? e : second; }
      }
      const from = painted(r.mesh).source, { now } = r;
      health = now;
      // By what each triangle is shown as: skin beside the edge that went to the other side belongs to that side from here on, and has its colour.
      const carried = (m: Uint8Array): Uint8Array => Uint8Array.from(from, (s) => m[parent(s)]!);
      mesh = { positions: r.mesh.positions, indices: r.mesh.indices, source: Int32Array.from(from, (s) => (s >= 0 ? was[s]! : madeLike(Math.max(0, parent(was[parent(s)]!))))) };
      masks = masks.map((m) => ({ on: carried(m.on), joined: m.joined && carried(m.joined) }));
      if (paint) {
        const had = paint, shown = Uint8Array.from({ length: 3 * from.length }, (_, k) => had[3 * parent(from[Math.floor(k / 3)]!) + (k % 3)]!), like = cleanColours(mesh, Uint8Array.from(from, (s) => Number(s < 0)), masks[i]!.on, shown, sizes), { source } = mesh;
        paint = Uint8Array.from(shown, (v, k) => { const d = like[Math.floor(k / 3)]!; return d < 0 ? v : shown[3 * d + (k % 3)]!; });
        mesh = { ...mesh, source: source.map((s, t) => (like[t]! < 0 ? s : madeLike(Math.max(0, parent(source[like[t]!]!))))) };
      }
      results.push(null);
      slits.push(r.leftMm === undefined ? null : { leftMm: r.leftMm });
    } catch (e) {
      // A memory failure is not a refusal of this one thing.
      if (e instanceof RangeError) throw e;
      results.push(refused(e));
      slits.push(null);
    }
  }
  return { mesh: mesh === input ? null : mesh, health, results, slits };
}

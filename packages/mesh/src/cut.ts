/**
 * Straight cut, through everything the plane meets or only through chosen places (one wrist, not the hip).
 *
 * The plane divides the model into pieces; every place where it passes through material joins one piece above to one below.
 * Chosen places come apart and the others are joined again, so the parts are whatever still hangs together.
 *
 * Run checkMesh first: shells that overlap look fine to the cutting library and give wrong volumes.
 */
import type { Manifold } from 'manifold-3d';
import { bentTool, type Bend } from './bentPlane';
import { findBodies, pickBodies, roundingOf } from './bodies';
import { Solids, withSolids, type Engine } from './engine';
import { checkCut, refusal, refusedThrough, throughItself, type GateReport } from './gates';
import { connect, edges, triangleArea, volume } from './topology';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface Plane {
  /** Any length but zero. Points to the side called "above". */
  normal: Vec3;
  /** A point on the plane. */
  point: Vec3;
}

/** One place where the plane passes through material. */
export interface CutPlace {
  id: number;
  areaMm2: number;
  centre: Vec3;
  /** Cut face as triangles, for highlighting and picking. */
  face: TriMesh;
}

export interface CutPart {
  mesh: TriMesh;
  volumeMm3: number;
  /** Chosen places where this part came loose: above (it lies on the side the normal points to) or below. */
  cutAt: { place: number; side: 'above' | 'below' }[];
  /** Where it goes when the parts move apart: 1 the way the normal points, -1 the other way, 0 nowhere. */
  side: -1 | 0 | 1;
}

export interface CutResult {
  /** Largest first. */
  parts: CutPart[];
  places: CutPlace[];
  /** How far the plane was moved along its normal where something began or ended right at its height: the largest over the bodies, 0.06 mm at most. */
  planeMovedMm: number;
  gates: GateReport;
}

export interface Piece {
  /** Where its body was cut, along the normal. */
  offset: number;
  /** None for a body the plane does not reach. */
  solid?: Manifold;
  body: number;
  side: 'above' | 'below';
  mesh: Local;
  volume: number;
  places: number[];
}
export type Local = TriMesh & { source: Int32Array };

/** Places the plane passes through, largest first. Ids are stable for the same model and plane. */
export function findPlaces(engine: Engine, mesh: TriMesh, plane: Plane): CutPlace[] {
  return withCutter(engine, mesh, (c) => c.places(plane));
}

/** Cuts at the chosen places, or at all of them. Throws instead of returning a result that fails a gate. */
export function cutAtPlane(engine: Engine, mesh: TriMesh, plane: Plane, chosen?: readonly number[], bend?: Bend): CutResult {
  return withCutter(engine, mesh, (c) => c.cut(plane, chosen, bend));
}

function withCutter<T>(engine: Engine, mesh: TriMesh, job: (c: Cutter) => T): T {
  const c = new Cutter(engine, mesh);
  try {
    return job(c);
  } finally {
    c.dispose();
  }
}

/**
 * One model, ready to be cut again and again: what does not depend on the plane is worked out once, and the last plane is remembered, so
 * looking for places while a plane is moved, and then cutting there, do not repeat each other's work. Holds memory until `dispose`.
 */
export class Cutter {
  private readonly model: Local;
  private readonly solids = new Solids();
  private prepared: Prepared | null = null;
  private last: { plane: UnitPlane; bend?: Bend; division: Division; solids: Solids } | null = null;

  constructor(private readonly engine: Engine, mesh: TriMesh) {
    this.model = connect(mesh);
  }

  /** `bend`: the face goes to a line near the plane at one side (`bentPlane.ts`). */
  places(plane: Plane, bend?: Bend): CutPlace[] {
    return this.divide(unit(plane), bend).places;
  }

  cut(plane: Plane, chosen?: readonly number[], bend?: Bend): CutResult {
    const u = unit(plane);
    return withSolids((own) => join(this.engine, this.model, u, this.divide(u, bend), chosen, own, !!bend));
  }

  dispose(): void {
    this.forget();
    this.prepared = null;
    this.solids.free();
  }

  private forget(): void {
    this.last?.solids.free();
    this.last = null;
  }

  private divide(u: UnitPlane, bend?: Bend): Division {
    const l = this.last;
    if (l && l.bend === bend && l.plane.offset === u.offset && l.plane.normal.every((v, k) => v === u.normal[k])) return l.division;
    this.forget();
    this.prepared ??= prepare(this.engine, this.model, this.solids.own);
    const solids = new Solids();
    try {
      const division = divide(this.prepared, u, solids.own, bend && ((positions, offset) => bentTool(this.engine, positions, u.normal, offset, bend)));
      this.last = { plane: u, ...(bend && { bend }), division, solids };
      return division;
    } catch (e) {
      solids.free();
      throw e;
    }
  }
}

/** Puts the pieces together again at the places that are not cut, and checks the result. */
function join(engine: Engine, model: Local, u: UnitPlane, { pieces, places, originalId }: Division, chosen: readonly number[] | undefined, own: Own, bent = false): CutResult {
  const pick = new Set(chosen ?? places.map((p) => p.id));
  if (!pick.size) throw new MeshError('bad-pick', 'Choose at least one place to cut.');
  for (const id of pick) if (!places[id]) throw new MeshError('bad-pick', `The plane has no place ${id}.`);

  // Pieces that stay joined: same group.
  const group = pieces.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
  const ends = places.map((p) => pieces.flatMap((q, i) => (q.places.includes(p.id) ? [i] : [])));
  for (const p of places) if (!pick.has(p.id)) group[root(ends[p.id]![0]!)] = root(ends[p.id]![1]!);
  for (const id of pick) {
    if (root(ends[id]![0]!) === root(ends[id]![1]!)) {
      throw new MeshError('still-joined', 'The model is still joined at another place the plane passes through. Choose that place too.');
    }
  }
  // Hollow spaces go with the piece around them.
  pieces.forEach((q, i) => {
    if (!(q.volume < 0)) return;
    try {
      group[i] = root(around(pieces, i));
    } catch (e) {
      // Where the surface passes through itself, a piece inside out is no hollow.
      if (e instanceof MeshError && throughItself(model, () => true)) throw refusedThrough();
      throw e;
    }
  });

  const members = new Map<number, Piece[]>();
  pieces.forEach((q, i) => {
    const r = root(i);
    members.set(r, [...(members.get(r) ?? []), q]);
  });
  const local = [...members.values()].map((m) => {
    const solid = m.filter((q) => q.volume > 0), hollow = m.filter((q) => q.volume < 0);
    const body = solid.length === 1 ? solid[0]!.mesh : read(own(engine.Manifold.union(solid.map((q) => q.solid!))), originalId);
    return { mesh: concat([body, ...hollow.map((q) => q.mesh)]), members: m };
  });

  const gates = checkCut(model, local.map((l) => l.mesh), bent ? null : { normal: u.normal, offsets: local.map((l) => l.members[0]!.offset) }, !bent && pick.size === places.length);
  if (!gates.passed) throw refusal(model, local.map((l) => l.mesh), gates, 'Move the plane a little and try again.');
  // A part on both sides of the plane stays where it is. A loose body beside the plane, such as an eye in a head, goes with the largest part there.
  const sideOf = (l: (typeof local)[number]): -1 | 0 | 1 => (l.members.every((q) => q.side === 'above') ? 1 : l.members.every((q) => q.side === 'below') ? -1 : 0);
  const size = cachedMeasure(volume);
  const reached = local.filter((l) => l.members.some((q) => q.places.length)).sort((a, b) => size(b.mesh) - size(a.mesh));
  // A loose speck that the plane does not touch, such as a stray shell in a generated model, is no part of its own: it stays with the largest
  // part on its side when it lies beside it, as it was in the model before. One far from every part stays a part of its own.
  const box = cachedMeasure((m: TriMesh): [Vec3, Vec3] => {
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.positions.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k]!, m.positions[i]!); hi[k] = Math.max(hi[k]!, m.positions[i]!); }
    return [lo, hi];
  });
  const beside = (a: TriMesh, b: TriMesh): boolean => {
    const [al, ah] = box(a), [bl, bh] = box(b);
    return [0, 1, 2].every((k) => al[k]! <= bh[k]! + SPECK_NEAR_MM && bl[k]! <= ah[k]! + SPECK_NEAR_MM);
  };
  const specks = new Map<(typeof local)[number], (typeof local)[number]>();
  for (const l of reached.length ? local : []) {
    if (reached.includes(l) || Math.abs(size(l.mesh)) >= SPECK_MM3) continue;
    const to = reached.find((r) => r.members.some((q) => q.side === l.members[0]!.side)) ?? reached[0]!;
    if (beside(l.mesh, to.mesh)) specks.set(l, to);
  }
  attachSpecks(specks);
  const parts = local
    .filter((l) => !specks.has(l))
    .map((l): CutPart => {
      const cutAt = l.members.flatMap((q) => q.places.filter((id) => pick.has(id)).map((place) => ({ place, side: q.side })));
      return {
        mesh: { ...l.mesh, source: l.mesh.source.map((s) => (s < 0 ? -1 : model.source[s]!)) },
        volumeMm3: size(l.mesh),
        cutAt,
        side: sideOf(reached.includes(l) ? l : (reached.find((r) => r.members.some((q) => q.side === l.members[0]!.side)) ?? l)),
      };
    })
    .sort((a, b) => b.volumeMm3 - a.volumeMm3);
  return { parts, places, planeMovedMm: pieces.reduce((m, q) => (q.places.length && Math.abs(q.offset - u.offset) > Math.abs(m) ? q.offset - u.offset : m), 0), gates };
}

interface UnitPlane {
  normal: Vec3;
  offset: number;
}

function unit({ normal, point }: Plane): UnitPlane {
  const l = Math.hypot(...normal);
  if (!(l > 0) || !Number.isFinite(l) || !point.every(Number.isFinite)) throw new MeshError('bad-pick', 'The cutting plane has no direction.');
  const n = normal.map((v) => v / l) as Vec3;
  return { normal: n, offset: n[0] * point[0] + n[1] * point[1] + n[2] * point[2] };
}

/** A loose body smaller than this is not a part of its own, mm3. */
const SPECK_MM3 = 1;
/** ...when it lies within this of that part's box, mm. */
const SPECK_NEAR_MM = 1;

// Only reached parts receive specks, so no destination is itself a speck.
export function attachSpecks<T extends { mesh: Local }>(specks: Map<T, T>): void {
  const groups = new Map<T, Local[]>();
  for (const [l, to] of specks) {
    let group = groups.get(to);
    if (!group) {
      group = [to.mesh];
      groups.set(to, group);
    }
    group.push(l.mesh);
  }
  for (const [to, group] of groups) to.mesh = concat(group);
}

// Scoped to one operation. Concatenation creates a new mesh with its own volume.
export function cachedMeasure<T>(measure: (mesh: TriMesh) => T) {
  const values = new Map<TriMesh, T>();
  return (mesh: TriMesh): T => {
    const known = values.get(mesh);
    if (known !== undefined) return known;
    const value = measure(mesh);
    values.set(mesh, value);
    return value;
  };
}

/** Something that begins or ends this close to the plane makes the answer depend on rounding, also in files with two decimals. */
const CLOSE = 0.009;
/** How far the plane then moves, in mm: the first of these that is free of flat faces. */
const MOVES = [0.02, 0.026, 0.034, 0.045, 0.06];
/** A surface this close to level (cosine), and this large in all, counts as a flat face even when its corners are not quite at one height. */
const NEARLY_LEVEL = 0.99, NEARLY_LEVEL_MM2 = 1;

/**
 * Where to cut one body. Usually as asked. But where a tip, an arch, a notch or a flat face lies level with the plane, the cut would
 * leave crumbs or films. What should come apart is clear all the same: above, what hangs together just above the plane; below, what
 * hangs together just below it. The plane moves to the side where a single cut gives both.
 */
function settle(body: TriMesh, plane: UnitPlane, split: (offset: number) => Manifold[], own: Own): number {
  const { positions: p, indices: x } = body, [nx, ny, nz] = plane.normal;
  const height = new Float64Array(p.length / 3);
  for (let v = 0; v < height.length; v++) height[v] = nx * p[3 * v]! + ny * p[3 * v + 1]! + nz * p[3 * v + 2]! - plane.offset;
  const rounding = roundingOf(p), close = Math.max(CLOSE, 4 * rounding);

  // Flat faces: the plane passes over what ends here and under what begins here, never shaving a wafer off either.
  const flat = (from: number, to = from): { tops: boolean; undersides: boolean } => {
    const out = { tops: false, undersides: false };
    let up = 0, down = 0; // area of nearly level faces
    for (let i = 0; i < x.length; i += 3) {
      const c = [x[i]!, x[i + 1]!, x[i + 2]!] as const;
      const h0 = height[c[0]]!, h1 = height[c[1]]!, h2 = height[c[2]]!, lowest = Math.min(h0, h1, h2), highest = Math.max(h0, h1, h2);
      if (lowest < from - close || highest > to + close) continue;
      const [a, b, d] = c.map((v) => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]) as [Vec3, Vec3, Vec3];
      const u = b.map((v, k) => v - a[k]!) as Vec3, w = d.map((v, k) => v - a[k]!) as Vec3;
      const facing = nx * (u[1] * w[2] - u[2] * w[1]) + ny * (u[2] * w[0] - u[0] * w[2]) + nz * (u[0] * w[1] - u[1] * w[0]);
      if (highest - lowest <= 8 * rounding) {
        if (facing > 0) out.tops = true;
        if (facing < 0) out.undersides = true;
      } else if (Math.abs(facing) > NEARLY_LEVEL * Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])) {
        if (facing > 0) up += facing / 2;
        else down -= facing / 2;
      }
    }
    return { tops: out.tops || up > NEARLY_LEVEL_MM2, undersides: out.undersides || down > NEARLY_LEVEL_MM2 };
  };
  // A plain step has a flat face without anything beginning or ending there.
  const here = flat(0);
  if (!here.tops && !here.undersides && !hasEvent(x, height, close)) return plane.offset;
  const scale = Math.max(1, (8 * rounding) / MOVES[0]!);
  const free = (side: 1 | -1): number | undefined =>
    MOVES.map((m) => side * m * scale).find((at) => {
      const f = flat(at);
      return !f.tops && !f.undersides;
    });
  const up = free(1), down = free(-1);
  if (up !== undefined && down !== undefined) {
    // Pieces on either side, hollow ones included, for the plane a little higher and a little lower.
    const pieces = (at: number): [Manifold[], Manifold[]] =>
      split(plane.offset + at).map((half) => half.decompose().filter((s) => Math.abs(own(s).volume()) > rounding * s.surfaceArea())) as [Manifold[], Manifold[]];
    const high = pieces(up), low = pieces(down);
    // Nor may it jump over a face it should stay below, or above: that would shave a wafer off too.
    const upFits = !flat(0, up).undersides && samePieces(high[1], low[1], plane.normal, -1), downFits = !flat(down, 0).tops && samePieces(low[0], high[0], plane.normal, 1);
    if (upFits && !(downFits && here.undersides)) return plane.offset + up;
    if (downFits) return plane.offset + down;
  }
  throw new MeshError('level', 'Right at this height some of the model ends and some begins. Move the plane up or down a little.');
}

/**
 * Whether two cuts at slightly different heights give the same pieces on one side. Equal numbers are not enough: two may join while another
 * appears. A piece is known by its corner farthest from the plane; when pieces join, the corner of one of them is missing.
 */
function samePieces(a: readonly Manifold[], b: readonly Manifold[], [nx, ny, nz]: Vec3, side: 1 | -1): boolean {
  if (a.length !== b.length) return false;
  if (a.length < 2) return true;
  const farthest = (solid: Manifold): string => {
    const { vertProperties: p, numProp } = solid.getMesh64();
    let best = 0, far = -Infinity;
    for (let v = 0; v < p.length; v += numProp) {
      const d = side * (nx * p[v]! + ny * p[v + 1]! + nz * p[v + 2]!);
      const ahead = d - far || p[v]! - p[best]! || p[v + 1]! - p[best + 1]! || p[v + 2]! - p[best + 2]!;
      if (ahead > 0) [best, far] = [v, d];
    }
    return `${p[best]},${p[best + 1]},${p[best + 2]}`;
  };
  const known = b.map(farthest).sort();
  return a.map(farthest).sort().every((k, i) => k === known[i]);
}

/** Whether the outline on the plane changes its make-up within `close` of it: at a tip, a pit, a saddle or a flat face. */
function hasEvent(x: Uint32Array, height: Float64Array, close: number): boolean {
  const turns = new Map<number, number>();
  for (let i = 0; i < x.length; i++) if (Math.abs(height[x[i]!]!) <= close) turns.set(x[i]!, 0);
  if (!turns.size) return false;
  const higher = (a: number, b: number): boolean => height[a]! > height[b]! || (height[a] === height[b] && a > b);
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!, n = turns.get(v);
    if (n === undefined) continue;
    const f = i - (i % 3), a = x[f + ((i - f + 1) % 3)]!, b = x[f + ((i - f + 2) % 3)]!;
    if (higher(a, v) !== higher(b, v)) turns.set(v, n + 1);
  }
  // Around an ordinary corner the surface goes up once and down once.
  for (const n of turns.values()) if (n !== 2) return true;
  return false;
}

export type Own = <S extends Manifold>(solid: S) => S;

interface Prepared { originalId: number; bodies: { part: Local; volume: number; solid(): Manifold; split(offset: number, normal: Vec3, own: Own): Manifold[] }[] }
interface Division { pieces: Piece[]; places: CutPlace[]; originalId: number }

/** All that is the same for every plane. */
/** The bodies of a model that is closed: what `prepare` makes solids of. */
export interface Body { part: Local; volume: number }
export function bodiesIn(model: TriMesh): Body[] {
  const e = edges(model.indices);
  if (!e.shells || e.open.length || e.nonManifold.length || e.flipped.length) throw new MeshError('not-closed', 'The model has holes or faulty edges. Repair it before cutting.');
  const { bodies, insideOut, flat } = findBodies(model, e);
  if (insideOut.length || flat.length) throw new MeshError('not-closed', 'The model has a shell that is inside out or has no thickness. Repair it before cutting.');
  return pickBodies(model, e.shell, bodies).map((part) => ({ part, volume: volume(part) }));
}
/** `parts`: of the same model, when they are known. The solids are made anew each time: the library puts the triangles of a cut in the order in which its solids were made. */
export function prepare(engine: Engine, model: TriMesh, own: Own, parts: readonly Body[] = bodiesIn(model)): Prepared {
  const originalId = engine.Manifold.reserveIDs(1);
  return {
    originalId,
    // One body at a time: the library would fuse bodies that touch exactly, such as an inlay and the plate around it.
    bodies: parts.map(({ part, volume }) => {
      let whole: Manifold | undefined;
      const solid = (): Manifold => (whole ??= own(
        new engine.Manifold(
          new engine.Mesh64({
            numProp: 3,
            vertProperties: Float64Array.from(part.positions),
            triVerts: part.indices,
            runIndex: new Uint32Array([0, part.indices.length]),
            runOriginalID: new Uint32Array([originalId]),
            faceID: Uint32Array.from(part.source), // keeps every triangle recognisable
          }),
        ),
      ));
      return { part, volume, solid, split: (offset, normal, mine) => solid().splitByPlane(normal, offset).map(mine) };
    }),
  };
}

/** `tool`: all above a face that is not flat everywhere, for a body cut at this offset; null: it is flat after all. */
function divide({ originalId, bodies }: Prepared, plane: UnitPlane, own: Own, tool?: (positions: Float32Array, offset: number) => Manifold | null): Division {
  const pieces: Piece[] = [], found: { face: TriMesh; pieces: [Piece, Piece] }[] = [];
  bodies.forEach(({ part, volume: whole, solid, split: splitBody }, body) => {
    const { positions: p } = part, split = (offset: number): Manifold[] => splitBody(offset, plane.normal, own);
    const offset = settle(part, plane, split, own);
    let lo = Infinity, hi = -Infinity;
    for (let v = 0; v < p.length; v += 3) {
      const d = plane.normal[0] * p[v]! + plane.normal[1] * p[v + 1]! + plane.normal[2] * p[v + 2]! - offset;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    const above = tool?.(p, offset);
    if (above) own(above);
    if (!above && (lo >= 0 || hi <= 0)) {
      pieces.push({ offset, body, side: lo >= 0 ? 'above' : 'below', mesh: part, volume: whole, places: [] });
      return;
    }
    const mine: Piece[] = [];
    (above ? solid().split(above).map(own) : split(offset)).forEach((half, h) => {
      for (const s of half.decompose()) {
        const piece = own(s), mesh = read(piece, originalId);
        mine.push({ offset, solid: piece, body, side: h ? 'below' : 'above', mesh, volume: volume(mesh), places: [] });
      }
    });
    found.push(...matchFaces(mine));
    pieces.push(...mine);
  });
  if (!found.length) throw new MeshError('misses-model', 'The plane does not pass through the model.');

  const places = found
    .map((f) => ({ ...f, ...measure(f.face) }))
    .sort((a, b) => b.areaMm2 - a.areaMm2 || a.centre[0] - b.centre[0] || a.centre[1] - b.centre[1] || a.centre[2] - b.centre[2])
    .map((p, id): CutPlace => {
      for (const q of p.pieces) q.places.push(id);
      return { id, areaMm2: p.areaMm2, centre: p.centre, face: p.face };
    });
  return { pieces, places, originalId };
}

/** Pairs each cut face above with the same face seen from below: they share their corners. */
function matchFaces(pieces: readonly Piece[]): { face: TriMesh; pieces: [Piece, Piece] }[] {
  const above = pieces.flatMap((piece) => (piece.side === 'above' ? cutFaces(piece.mesh).map((face) => ({ face, piece })) : []));
  const at = new Map<string, number[]>();
  const key = (f: TriMesh, v: number): string => `${f.positions[3 * v]},${f.positions[3 * v + 1]},${f.positions[3 * v + 2]}`;
  above.forEach(({ face }, i) => {
    for (let v = 0; v < face.positions.length / 3; v++) {
      const k = key(face, v), l = at.get(k);
      if (l) l.push(i);
      else at.set(k, [i]);
    }
  });
  const match = new Map<number, Piece>();
  let below = 0;
  for (const piece of pieces) {
    if (piece.side === 'above') continue;
    for (const face of cutFaces(piece.mesh)) {
      below++;
      const votes = new Map<number, number>();
      for (let v = 0; v < face.positions.length / 3; v++) for (const i of at.get(key(face, v)) ?? []) votes.set(i, (votes.get(i) ?? 0) + 1);
      const best = [...votes].sort((a, b) => b[1] - a[1])[0];
      if (best) match.set(best[0], piece);
    }
  }
  if (match.size !== above.length || below !== above.length) throw new MeshError('cut-failed', 'The plane only just touches part of the model. Move it a little and try again.');
  return above.map(({ face, piece }, i) => ({ face, pieces: [piece, match.get(i)!] }));
}

/** Triangles of a solid, with the model triangle each one lies on, or -1 on a cut face. `puts`: numbers of what was put there, whose faces have -2. */
export function read(solid: Manifold, originalId: number, puts?: ReadonlySet<number>): Local {
  const m = solid.getMesh64();
  if (m.numProp !== 3) throw new MeshError('cut-failed', 'Unexpected vertex data from the cutting library.');
  const source = new Int32Array(m.triVerts.length / 3).fill(-1);
  for (let r = 0; r < m.runOriginalID.length; r++) {
    const put = puts?.has(m.runOriginalID[r]!);
    if (m.runOriginalID[r] !== originalId && !put) continue;
    for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) source[t] = put ? -2 : m.faceID[t]!;
  }
  // Rounding to 32 bits can bring two corners together; joining them drops the triangles that vanish.
  return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts, source });
}

export function concat(meshes: Local[]): Local {
  if (meshes.length === 1) return meshes[0]!;
  const sum = (f: (m: Local) => number): number => meshes.reduce((n, m) => n + f(m), 0);
  const out: Local = { positions: new Float32Array(sum((m) => m.positions.length)), indices: new Uint32Array(sum((m) => m.indices.length)), source: new Int32Array(sum((m) => m.source.length)) };
  let v = 0, i = 0;
  for (const m of meshes) {
    out.positions.set(m.positions, v);
    for (let k = 0; k < m.indices.length; k++) out.indices[i + k] = m.indices[k]! + v / 3;
    out.source.set(m.source, i / 3);
    v += m.positions.length;
    i += m.indices.length;
  }
  return out;
}

function cutFaces(mesh: Local): TriMesh[] {
  const cut: number[] = [];
  mesh.source.forEach((s, t) => {
    if (s < 0) cut.push(mesh.indices[3 * t]!, mesh.indices[3 * t + 1]!, mesh.indices[3 * t + 2]!);
  });
  if (!cut.length) return [];
  const { shell, shells } = edges(Uint32Array.from(cut));
  const out = Array.from({ length: shells }, () => ({ remap: new Map<number, number>(), positions: [] as number[], indices: [] as number[] }));
  cut.forEach((v, i) => {
    const f = out[shell[(i / 3) | 0]!]!;
    let n = f.remap.get(v);
    if (n === undefined) {
      f.remap.set(v, (n = f.remap.size));
      f.positions.push(mesh.positions[3 * v]!, mesh.positions[3 * v + 1]!, mesh.positions[3 * v + 2]!);
    }
    f.indices.push(n);
  });
  return out.map((f) => ({ positions: Float32Array.from(f.positions), indices: Uint32Array.from(f.indices) }));
}

function measure({ positions: p, indices: x }: TriMesh): { areaMm2: number; centre: Vec3 } {
  let areaMm2 = 0;
  const c: Vec3 = [0, 0, 0];
  for (let t = 0; t < x.length / 3; t++) {
    const a = triangleArea(p, x, t);
    areaMm2 += a;
    for (let k = 0; k < 3; k++) c[k]! += (a * (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!)) / 3;
  }
  return { areaMm2, centre: areaMm2 ? (c.map((v) => v / areaMm2) as Vec3) : [p[0]!, p[1]!, p[2]!] };
}

/** The piece of the same body, on the same side, that surrounds a hollow one. */
export function around(pieces: readonly Piece[], hollow: number): number {
  const h = pieces[hollow]!;
  const near = pieces.flatMap((q, i) => (q.volume > -h.volume && q.body === h.body && q.side === h.side ? [i] : [])).sort((a, b) => pieces[a]!.volume - pieces[b]!.volume);
  const home = near.find((i) => {
    const both = concat([pieces[i]!.mesh, h.mesh]);
    return !findBodies(both, edges(both.indices)).insideOut.length;
  });
  if (home === undefined) throw new MeshError('cut-failed', 'A hollow space could not be placed. Move the plane a little and try again.');
  return home;
}

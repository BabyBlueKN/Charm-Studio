/**
 * Straight cut, through everything the plane meets or only through chosen places (one wrist, not the hip).
 *
 * The plane divides the model into pieces; every place where it passes through material joins one piece above to one below.
 * Chosen places come apart and the others are joined again, so the parts are whatever still hangs together.
 *
 * Run checkMesh first: shells that overlap look fine to the cutting library and give wrong volumes.
 */
import type { Manifold } from 'manifold-3d';
import { findBodies, pick as pickShells, roundingOf } from './bodies';
import { withSolids, type Engine } from './engine';
import { checkCut, type GateReport } from './gates';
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
}

export interface CutResult {
  /** Largest first. */
  parts: CutPart[];
  places: CutPlace[];
  /** How far the plane was moved along its normal where it lay level with a face or a tip: the largest over the bodies, a few hundredths of a mm at most. */
  planeMovedMm: number;
  gates: GateReport;
}

interface Piece {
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
type Local = TriMesh & { source: Int32Array };

/** Places the plane passes through, largest first. Ids are stable for the same model and plane. */
export function findPlaces(engine: Engine, mesh: TriMesh, plane: Plane): CutPlace[] {
  return withSolids((own) => divide(engine, connect(mesh), unit(plane), own).places);
}

/** Cuts at the chosen places, or at all of them. Throws instead of returning a result that fails a gate. */
export function cutAtPlane(engine: Engine, mesh: TriMesh, plane: Plane, chosen?: readonly number[]): CutResult {
  return withSolids((own) => {
    const model = connect(mesh), u = unit(plane);
    const { pieces, places, originalId } = divide(engine, model, u, own);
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
      if (q.volume < 0) group[i] = root(around(pieces, i));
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

    const gates = checkCut(model, local.map((l) => l.mesh), { normal: u.normal, offsets: local.map((l) => l.members[0]!.offset) }, pick.size === places.length);
    if (!gates.passed) throw new MeshError('cut-failed', `The cut did not pass its checks (${gates.failed.join(', ')}). Move the plane a little and try again.`);
    const parts = local
      .map((l): CutPart => ({
        mesh: { ...l.mesh, source: l.mesh.source.map((s) => (s < 0 ? -1 : model.source[s]!)) },
        volumeMm3: volume(l.mesh),
        cutAt: l.members.flatMap((q) => q.places.filter((id) => pick.has(id)).map((place) => ({ place, side: q.side }))),
      }))
      .sort((a, b) => b.volumeMm3 - a.volumeMm3);
    return { parts, places, planeMovedMm: pieces.reduce((m, q) => (q.places.length && Math.abs(q.offset - u.offset) > Math.abs(m) ? q.offset - u.offset : m), 0), gates };
  });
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

const NUDGE = 0.005;

/**
 * Where to cut one body. A plane level with a flat face, a tip or a ridge has no clear answer there, and rounding would decide it.
 * The plane then moves by 0.005 mm, or a few times that, to the side where no thin sheet or crumb is left behind: past the end of
 * what stops at this height, or just under what begins there (at the top of two legs: through the legs).
 */
function settle(body: TriMesh, plane: UnitPlane): number {
  const { positions: p, indices: x } = body, [nx, ny, nz] = plane.normal;
  const height = new Float64Array(p.length / 3);
  for (let v = 0; v < height.length; v++) height[v] = nx * p[3 * v]! + ny * p[3 * v + 1]! + nz * p[3 * v + 2]!;
  const near = 4 * roundingOf(p), step = Math.max(NUDGE, 4 * near);

  /** Which way the plane must move to get clear: 1 up, -1 down, 0 nothing in the way, undefined both. */
  const way = (offset: number): 1 | -1 | 0 | undefined => {
    const sign = height.map((h) => (Math.abs(h - offset) <= near ? 0 : Math.sign(h - offset)));
    let up = false, down = false;
    const around = new Map<number, number>(); // level corner: what its neighbours do, 1 above, 2 below, 4 level
    const ridge = new Map<string, number>(); // level edge: sum of the sides its two triangles go to
    for (let i = 0; i < x.length; i += 3) {
      const c = [x[i]!, x[i + 1]!, x[i + 2]!] as const, s = [sign[c[0]]!, sign[c[1]]!, sign[c[2]]!] as const;
      if (s[0] && s[1] && s[2]) continue;
      if (!s[0] && !s[1] && !s[2]) {
        const [a, b, d] = c.map((v) => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]) as [Vec3, Vec3, Vec3];
        const u = b.map((v, k) => v - a[k]!) as Vec3, w = d.map((v, k) => v - a[k]!) as Vec3;
        const facing = nx * (u[1] * w[2] - u[2] * w[1]) + ny * (u[2] * w[0] - u[0] * w[2]) + nz * (u[0] * w[1] - u[1] * w[0]);
        if (facing > 0) up = true;
        if (facing < 0) down = true;
      }
      for (let k = 0; k < 3; k++) {
        if (s[k]) continue;
        const l = (k + 1) % 3, m = (k + 2) % 3;
        for (const o of [l, m]) around.set(c[k]!, (around.get(c[k]!) ?? 0) | (s[o]! > 0 ? 1 : s[o]! < 0 ? 2 : 4));
        if (!s[l]) {
          const key = c[k]! < c[l]! ? `${c[k]},${c[l]}` : `${c[l]},${c[k]}`;
          ridge.set(key, (ridge.get(key) ?? 0) + s[m]!);
        }
      }
    }
    for (const n of around.values()) {
      if (n === 2) up = true;
      if (n === 1) down = true;
    }
    for (const n of ridge.values()) {
      if (n === -2) up = true;
      if (n === 2) down = true;
    }
    return up && down ? undefined : up ? 1 : down ? -1 : 0;
  };
  const first = way(plane.offset);
  if (first === 0) return plane.offset;
  if (first) {
    for (let k = 1; k <= 8; k++) {
      const offset = plane.offset + first * k * step;
      if (way(offset) === 0) return offset;
    }
  }
  throw new MeshError('level', 'The plane is level with faces that end there and faces that begin there. Move it up or down a little.');
}

type Own = <S extends Manifold>(solid: S) => S;

function divide(engine: Engine, model: TriMesh, plane: UnitPlane, own: Own): { pieces: Piece[]; places: CutPlace[]; originalId: number } {
  const e = edges(model.indices);
  if (!e.shells || e.open.length || e.nonManifold.length || e.flipped.length) throw new MeshError('not-closed', 'The model has holes or faulty edges. Repair it before cutting.');
  const { bodies, insideOut, flat } = findBodies(model, e);
  if (insideOut.length || flat.length) throw new MeshError('not-closed', 'The model has a shell that is inside out or has no thickness. Repair it before cutting.');
  const originalId = engine.Manifold.reserveIDs(1);
  const pieces: Piece[] = [], found: { face: TriMesh; pieces: [Piece, Piece] }[] = [];

  // One body at a time: the library would fuse bodies that touch exactly, such as an inlay and the plate around it.
  bodies.forEach((shells, body) => {
    const part = pickShells(model, e.shell, shells), { positions: p } = part, offset = settle(part, plane);
    let lo = Infinity, hi = -Infinity;
    for (let v = 0; v < p.length; v += 3) {
      const d = plane.normal[0] * p[v]! + plane.normal[1] * p[v + 1]! + plane.normal[2] * p[v + 2]! - offset;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    if (lo >= 0 || hi <= 0) {
      pieces.push({ offset, body, side: lo >= 0 ? 'above' : 'below', mesh: part, volume: volume(part), places: [] });
      return;
    }
    const solid = own(
      new engine.Manifold(
        new engine.Mesh64({
          numProp: 3,
          vertProperties: Float64Array.from(p),
          triVerts: part.indices,
          runIndex: new Uint32Array([0, part.indices.length]),
          runOriginalID: new Uint32Array([originalId]),
          faceID: Uint32Array.from(part.source), // keeps every triangle recognisable
        }),
      ),
    );
    const mine: Piece[] = [];
    solid.splitByPlane(plane.normal, offset).map(own).forEach((half, h) => {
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

/** Triangles of a solid, with the model triangle each one lies on, or -1 on a cut face. */
function read(solid: Manifold, originalId: number): Local {
  const m = solid.getMesh64();
  if (m.numProp !== 3) throw new MeshError('cut-failed', 'Unexpected vertex data from the cutting library.');
  const source = new Int32Array(m.triVerts.length / 3).fill(-1);
  for (let r = 0; r < m.runOriginalID.length; r++) {
    if (m.runOriginalID[r] !== originalId) continue;
    for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) source[t] = m.faceID[t]!;
  }
  // Rounding to 32 bits can bring two corners together; joining them drops the triangles that vanish.
  return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts, source });
}

function concat(meshes: Local[]): Local {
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
function around(pieces: readonly Piece[], hollow: number): number {
  const h = pieces[hollow]!;
  const near = pieces.flatMap((q, i) => (q.volume > -h.volume && q.body === h.body && q.side === h.side ? [i] : [])).sort((a, b) => pieces[a]!.volume - pieces[b]!.volume);
  const home = near.find((i) => {
    const both = concat([pieces[i]!.mesh, h.mesh]);
    return !findBodies(both, edges(both.indices)).insideOut.length;
  });
  if (home === undefined) throw new MeshError('cut-failed', 'A hollow space could not be placed. Move the plane a little and try again.');
  return home;
}

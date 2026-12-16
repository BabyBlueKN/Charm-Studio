/**
 * Straight cut, through everything the plane meets or only through chosen places (one wrist, not the hip).
 *
 * The plane divides the model into pieces; every place where it passes through material joins one piece above to one below.
 * Chosen places come apart and the others are joined again, so the parts are whatever still hangs together.
 *
 * Run checkMesh first: shells that overlap look fine to the cutting library and give wrong volumes.
 */
import type { Manifold } from 'manifold-3d';
import { withSolids, type Engine } from './engine';
import { checkCut, type GateReport } from './gates';
import { connect, edges, triangleArea, volume } from './topology';
import { TriTree } from './tree';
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
  gates: GateReport;
}

interface Piece {
  solid: Manifold;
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
      const body = solid.length === 1 ? solid[0]!.mesh : read(own(engine.Manifold.union(solid.map((q) => q.solid))), originalId);
      return { mesh: concat([body, ...hollow.map((q) => q.mesh)]), members: m };
    });

    const gates = checkCut(model, local.map((l) => l.mesh), u);
    if (!gates.passed) throw new MeshError('cut-failed', `The cut did not pass its checks (${gates.failed.join(', ')}). Move the plane a little and try again.`);
    const parts = local
      .map((l): CutPart => ({
        mesh: { ...l.mesh, source: l.mesh.source.map((s) => (s < 0 ? -1 : model.source[s]!)) },
        volumeMm3: volume(l.mesh),
        cutAt: l.members.flatMap((q) => q.places.filter((id) => pick.has(id)).map((place) => ({ place, side: q.side }))),
      }))
      .sort((a, b) => b.volumeMm3 - a.volumeMm3);
    return { parts, places, gates };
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

type Own = <S extends Manifold>(solid: S) => S;

function divide(engine: Engine, model: TriMesh, plane: UnitPlane, own: Own): { pieces: Piece[]; places: CutPlace[]; originalId: number } {
  const e = edges(model.indices);
  if (!e.shells || e.open.length || e.nonManifold.length || e.flipped.length) throw new MeshError('not-closed', 'The model has holes or faulty edges. Repair it before cutting.');
  const originalId = engine.Manifold.reserveIDs(1);
  const solid = own(
    new engine.Manifold(
      new engine.Mesh64({
        numProp: 3,
        vertProperties: Float64Array.from(model.positions),
        triVerts: model.indices,
        runIndex: new Uint32Array([0, model.indices.length]),
        runOriginalID: new Uint32Array([originalId]),
        faceID: Uint32Array.from({ length: model.indices.length / 3 }, (_, t) => t), // keeps every triangle recognisable
      }),
    ),
  );
  const halves = solid.splitByPlane(plane.normal, plane.offset).map(own);
  const pieces: Piece[] = [];
  halves.forEach((half, h) => {
    for (const s of half.decompose()) {
      const piece = own(s), mesh = read(piece, originalId);
      if (mesh.indices.length) pieces.push({ solid: piece, side: h ? 'below' : 'above', mesh, volume: volume(mesh), places: [] });
    }
  });

  // Cut faces above, then the same faces seen from below: they share their corners.
  const above = pieces.flatMap((piece) => (piece.side === 'above' ? cutFaces(piece.mesh).map((face) => ({ face, piece })) : []));
  if (!above.length) throw new MeshError('misses-model', 'The plane does not pass through the model.');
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

  const places = above
    .map(({ face, piece }, i) => ({ ...measure(face), face, pieces: [piece, match.get(i)!] }))
    .sort((a, b) => b.areaMm2 - a.areaMm2 || a.centre[0] - b.centre[0] || a.centre[1] - b.centre[1] || a.centre[2] - b.centre[2])
    .map((p, id): CutPlace => {
      for (const q of p.pieces) q.places.push(id);
      return { id, areaMm2: p.areaMm2, centre: p.centre, face: p.face };
    });
  return { pieces, places, originalId };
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

/** The smallest solid piece that encloses a hollow one. */
function around(pieces: readonly Piece[], hollow: number): number {
  const { positions: p, indices: x } = pieces[hollow]!.mesh;
  const from = [0, 1, 2].map((k) => (p[3 * x[0]! + k]! + p[3 * x[1]! + k]! + p[3 * x[2]! + k]!) / 3);
  let best = -1;
  pieces.forEach((q, i) => {
    if (q.volume <= 0 || (best >= 0 && q.volume >= pieces[best]!.volume)) return;
    let winding = 0;
    new TriTree(q.mesh.positions, q.mesh.indices).ray(from, [0.5773, 0.5211, 0.6286], (_t, _d, side) => (winding += side));
    if (winding > 0) best = i;
  });
  if (best < 0) throw new MeshError('cut-failed', 'The model has an inside-out shell. Repair it before cutting.');
  return best;
}

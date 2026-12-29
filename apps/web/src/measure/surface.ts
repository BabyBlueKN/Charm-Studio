import { BufferAttribute, BufferGeometry, DoubleSide, Line3, Ray, Triangle, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Vec3 } from '@charm-studio/core';

export interface Source { id: string; positions: Float32Array; indices: Uint32Array }
export interface Spot { point: Vec3; normal: Vec3; kind: 'Surface' | 'Face' | 'Corner' | 'Edge' | 'Centre'; diameter?: number }
export interface Reading { id: string; a: Spot; b?: Spot }
export interface Scan { min?: Reading; thin: Float32Array; missed: number }

const vector = (p: Vec3) => new Vector3(...p);
const spot = (p: Vector3, n: Vector3, kind: Spot['kind'] = 'Face'): Spot => ({ point: p.toArray(), normal: n.toArray(), kind });
const epsilon = 0.00001;
/** Two sides make a wall when they face each other, up to about 25 degrees off. At a slanted edge or a pointed corner the line leaves through the side next to it: that is no wall. */
const FACING = -0.9;
/** A wall just as thick as the limit is not thinner, whatever is rounded, mm. */
const SAME = 0.001;
/** A triangle smaller than this (mm²) with its other side nearer than this (mm) is a fold of the mesh, as rounded edges leave them, and no wall. */
const FOLD = { area: 0.0001, mm: 0.01 };

export function gap(a: Spot, b: Spot) {
  const d = vector(b.point).sub(vector(a.point)), n = vector(a.normal);
  const straight = d.dot(n);
  if (a.kind === 'Face' && b.kind === 'Face' && Math.abs(n.dot(vector(b.normal))) > 0.999999 && Math.abs(straight) > epsilon) {
    return vector(a.point).addScaledVector(n, straight).toArray();
  }
  return b.point;
}

/** A complete, nearly circular rim in any orientation. Reject arcs and uneven polygons. */
function circle(loop: Vector3[]) {
  const count = loop.length;
  if (count < 12) return;
  const a = loop[0]!, u = loop[Math.floor(count / 3)]!.clone().sub(a), v = loop[Math.floor(2 * count / 3)]!.clone().sub(a);
  const axis = u.clone().cross(v), den = 2 * axis.lengthSq();
  if (den < 1e-14) return;
  const centre = v.clone().cross(axis).multiplyScalar(u.lengthSq()).addScaledVector(axis.clone().cross(u), v.lengthSq()).divideScalar(den).add(a);
  axis.normalize();
  const r = centre.distanceTo(a), tol = Math.max(0.0001, r * 0.0001);
  let length = 0;
  for (const [i, p] of loop.entries()) {
    const chord = p.distanceTo(loop[(i + 1) % count]!);
    if (chord > 0.55 * r || Math.abs(p.distanceTo(centre) - r) > tol || Math.abs(p.clone().sub(centre).dot(axis)) > tol) return;
    length += chord;
  }
  if (Math.abs(length / r - 2 * Math.PI) < 0.1) return { centre, axis, r };
}

export class Surface {
  readonly tree: MeshBVH;
  private edges?: [Vector3, Vector3][];
  private rings: NonNullable<ReturnType<typeof circle>>[] = [];
  constructor(readonly source: Source) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(source.positions, 3));
    geometry.setIndex(new BufferAttribute(source.indices, 1));
    this.tree = new MeshBVH(geometry, { indirect: true });
  }

  /** Only actual creases and open boundaries. Match duplicate STL vertices without editing the input. */
  private features() {
    if (this.edges) return this.edges;
    const { indices, positions } = this.source, ids = new Map<string, number>(), points: Vector3[] = [];
    const canonical = new Uint32Array(positions.length / 3);
    for (let i = 0; i < canonical.length; i++) {
      const p = new Vector3().fromArray(positions, 3 * i), key = [p.x, p.y, p.z].map(x => Math.round(x * 1e5)).join(',');
      if (!ids.has(key)) ids.set(key, points.push(p) - 1);
      canonical[i] = ids.get(key)!;
    }
    const size = points.length, first = new Map<number, Vector3>(), edges: [Vector3, Vector3][] = [], links = new Map<number, number[]>();
    const link = (a: number, b: number) => { if (!links.has(a)) links.set(a, []); links.get(a)!.push(b); };
    const keep = (a: number, b: number) => { edges.push([points[a]!, points[b]!]); link(a, b); link(b, a); };
    for (let i = 0; i < indices.length; i += 3) {
      const abc = [0, 1, 2].map(k => canonical[indices[i + k]!]!);
      const n = Triangle.getNormal(points[abc[0]!]!, points[abc[1]!]!, points[abc[2]!]!, new Vector3());
      for (let k = 0; k < 3; k++) {
        const a = abc[k]!, b = abc[(k + 1) % 3]!, key = Math.min(a, b) * size + Math.max(a, b), prev = first.get(key);
        if (!prev) first.set(key, n);
        else { if (prev.dot(n) < 0.85) keep(a, b); first.delete(key); }
      }
    }
    for (const key of first.keys()) keep(Math.floor(key / size), key % size);
    const seen = new Set<number>();
    for (const start of links.keys()) {
      let prev = -1, at = start;
      const loop: Vector3[] = [];
      while (!seen.has(at) && links.get(at)?.length === 2) {
        seen.add(at);
        loop.push(points[at]!);
        const pair = links.get(at)!;
        [prev, at] = [at, pair[0] === prev ? pair[1]! : pair[0]!];
      }
      const ring = at === start && circle(loop);
      if (ring) this.rings.push(ring);
    }
    return this.edges = edges;
  }

  /** A click through an open hole has no surface hit. Use the nearest complete rim. */
  opening(ray: Ray) {
    this.features();
    let distance = Infinity, result: Spot | undefined;
    for (const { centre, axis, r } of this.rings) {
      const angle = ray.direction.dot(axis);
      if (Math.abs(angle) < epsilon) continue;
      const t = centre.clone().sub(ray.origin).dot(axis) / angle;
      if (t > 0 && t <= distance + epsilon && (t < distance - epsilon || 2 * r < result!.diameter!) && ray.at(t, new Vector3()).distanceTo(centre) < r) {
        distance = t;
        result = { ...spot(centre, axis, 'Centre'), diameter: 2 * r };
      }
    }
    return result;
  }

  snap(p: Vector3, n: Vector3, tolerance: number): Spot {
    const edges = this.features();
    let best = Infinity, result = spot(p, n);
    for (const { centre, axis, r } of this.rings) {
      const height = p.clone().sub(centre).dot(axis), middle = centre.clone().addScaledVector(axis, height);
      const radial = p.distanceTo(middle), off = Math.abs(radial - r);
      const rim = Math.hypot(height, off), end = Math.abs(height) < epsilon && radial < r && Math.abs(n.dot(axis)) > 0.99999;
      const side = off < 0.04 * r && Math.abs(n.dot(axis)) < 0.001 && this.rings.some(other =>
        other.centre.distanceTo(centre) > epsilon && other.centre.distanceTo(centre) >= Math.abs(height) &&
        other.centre.clone().sub(centre).normalize().dot(axis) * height > 0 &&
        other.centre.clone().sub(centre).cross(axis).length() < epsilon && Math.abs(other.r - r) < epsilon);
      const score = side ? off : rim;
      if ((side || end || rim <= tolerance) && score < best) {
        best = score;
        result = { ...spot(side ? middle : centre, n, 'Centre'), diameter: 2 * r };
      }
    }
    if (result.diameter) return result;
    const q = new Vector3(), segment = new Line3();
    for (const [a, b] of edges) {
      segment.set(a, b).closestPointToPoint(p, true, q);
      for (const v of [a, b, q]) {
        const d = v.distanceTo(p), score = d + (v === q ? tolerance : 0);
        if (d <= tolerance && score < best) { best = score; result = spot(v, n, v === q ? 'Edge' : 'Corner'); }
      }
    }
    return result;
  }

  /** First exit from the same part, along the inward normal, and whether that is the side across. Never bridge an air gap. */
  exit(p: Vector3, n: Vector3) {
    const hit = this.tree.raycastFirst(new Ray(p, n.clone().negate()), DoubleSide, epsilon), turned = hit?.face ? hit.face.normal.dot(n) : 0;
    return hit?.face && turned < -epsilon ? { point: hit.point, normal: hit.face.normal, distance: hit.distance, across: turned < FACING } : null;
  }

  scan(limit: number): Scan {
    const { id, positions, indices } = this.source, tri = new Triangle(), p = new Vector3(), n = new Vector3();
    const thin = new Float32Array(indices.length * 3);
    let count = 0, least = Infinity, min: Reading | undefined, missed = 0;
    for (let i = 0; i < indices.length; i += 3) {
      tri.a.fromArray(positions, 3 * indices[i]!);
      tri.b.fromArray(positions, 3 * indices[i + 1]!);
      tri.c.fromArray(positions, 3 * indices[i + 2]!);
      tri.getMidpoint(p);
      tri.getNormal(n);
      const hit = this.exit(p, n);
      if (!hit) { missed++; continue; }
      if (!hit.across || (hit.distance < FOLD.mm && tri.getArea() < FOLD.area)) continue;
      if (hit.distance < least) {
        least = hit.distance;
        min = { id, a: spot(p, n), b: spot(hit.point, hit.normal) };
      }
      if (hit.distance < limit - SAME) {
        tri.a.toArray(thin, count);
        tri.b.toArray(thin, count + 3);
        tri.c.toArray(thin, count + 6);
        count += 9;
      }
    }
    return { min, missed, thin: thin.slice(0, count) };
  }
}

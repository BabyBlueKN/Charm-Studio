/**
 * A flat cut through a body whose faces are all flat (a stamp, a cutter), worked out on the faces themselves.
 * OCCT needs a minute for a stamp of 100,000 faces, of which the cut touches some hundred: here every face
 * on the kept side stays as it is, the faces the cut goes through are divided, and the cut is closed.
 *
 * A round recess (the seat of a handle) is not made of flat faces. It is kept beside them as a small solid of
 * its own, the `Hollow`, which OCCT cuts in no time.
 */
import type { P3, PolyFace } from '@charm-studio/contours';
import type { MeshData } from '../types';
import { polyMesh } from './meshFaces';

/** Points with n·p > d lie outside. */
export interface Plane {
  n: P3;
  d: number;
}

/** What is taken out of the flat faces, and the planes on which it is open. */
export interface Hollow<S> {
  /** A new solid each time; the caller frees it. */
  make: () => S;
  open: Plane[];
}

/** A corner this near to the cut (mm) lies on it. */
const ON = 1e-6;
/** Display points are single precision: this near (mm) they lie on a plane. */
const SHOWN_ON = 2e-5;

const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const same = (a: P3, b: P3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const name = (p: P3) => `${p[0] + 0},${p[1] + 0},${p[2] + 0}`;

/** The point moved onto the plane; exactly, where the plane is square to an axis. */
function onto(p: P3, { n, d }: Plane): P3 {
  const axis = n.findIndex((v) => Math.abs(v) === 1), q: P3 = [...p];
  if (axis >= 0) q[axis] = d * n[axis]!;
  else {
    const off = dot(n, p) - d;
    for (const k of [0, 1, 2] as const) q[k] -= off * n[k];
  }
  return q;
}

/** The direction a ring turns round, twice its area long. */
function turn(ring: readonly P3[]): P3 {
  const o = ring[0]!, sum: P3 = [0, 0, 0];
  for (let i = 1; i + 1 < ring.length; i++) {
    const a = ring[i]!, b = ring[i + 1]!, c = cross([a[0] - o[0], a[1] - o[1], a[2] - o[2]], [b[0] - o[0], b[1] - o[1], b[2] - o[2]]);
    for (const k of [0, 1, 2] as const) sum[k] += c[k];
  }
  return sum;
}

/** Two directions in the plane of `n`, so that a ring that turns round `n` goes counter-clockwise. */
function flat(n: P3): (p: P3) => [number, number] {
  const small = [0, 1, 2].reduce((m, k) => (Math.abs(n[k]!) < Math.abs(n[m]!) ? k : m), 0), e: P3 = [0, 0, 0];
  e[small] = 1;
  const u = cross(e, n), l = Math.hypot(...u), x: P3 = [u[0] / l, u[1] / l, u[2] / l], m = Math.hypot(...n), y = cross([n[0] / m, n[1] / m, n[2] / m], x);
  return (p) => [dot(x, p), dot(y, p)];
}

/** Rings that lie in one plane as faces: each hole goes to the smallest outline around it. Null if a hole has none. */
function nest(rings: P3[][], n: P3): PolyFace[] | null {
  const to2 = flat(n), all = rings.map((ring) => ({ ring, area: dot(turn(ring), n) })), faces: { face: PolyFace; area: number; flat: [number, number][] }[] = [];
  for (const { ring, area } of all) if (area >= 0) faces.push({ face: { outer: ring, holes: [] }, area, flat: ring.map(to2) });
  faces.sort((a, b) => a.area - b.area);
  for (const { ring, area } of all) {
    if (area >= 0) continue;
    // The middles of some sides: a corner may lie on the outline.
    const probes = [0, 1, 2].map((k) => {
      const i = Math.floor((k * ring.length) / 3), a = to2(ring[i]!), b = to2(ring[(i + 1) % ring.length]!);
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
    });
    const home = faces.find((f) => f.area > -area && probes.filter(([x, y]) => {
      let inside = false;
      f.flat.forEach((a, i) => {
        const b = f.flat[(i + 1) % f.flat.length]!;
        if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
      });
      return inside;
    }).length >= 2);
    if (!home) return null;
    home.face.holes.push(ring);
  }
  return faces.map((f) => f.face);
}

type Side = [P3, P3];

/** Sides in one plane, each with the material on its left, as faces. Sides that run both ways cancel. Null if they do not close. */
function facesOf(sides: Side[], n: P3): PolyFace[] | null {
  const from = new Map<string, Side[]>();
  let left = 0;
  for (const s of sides) {
    const a = name(s[0]), b = name(s[1]);
    if (a === b) continue;
    const back = from.get(b), i = back ? back.findIndex((q) => same(q[1], s[0])) : -1;
    if (i >= 0) {
      back!.splice(i, 1);
      left--;
      continue;
    }
    if (!from.has(a)) from.set(a, []);
    from.get(a)!.push(s);
    left++;
  }
  const to2 = flat(n), rings: P3[][] = [], way = ([a, b]: Side) => {
    const p = to2(a), q = to2(b);
    return Math.atan2(q[1] - p[1], q[0] - p[0]);
  };
  for (const start of from.values()) while (start.length) {
    let at = start.pop()!;
    const ring = [at[0]];
    left--;
    while (!same(at[1], ring[0]!)) {
      const next = from.get(name(at[1]));
      if (!next?.length) return null;
      ring.push(at[1]);
      let best = 0;
      // Where rings touch, the sharpest turn to the left keeps them apart.
      if (next.length > 1) {
        const was = way(at), left = next.map((s) => ((way(s) - was + 3 * Math.PI) % (2 * Math.PI)));
        best = left.indexOf(Math.max(...left));
      }
      at = next.splice(best, 1)[0]!;
      left--;
    }
    if (ring.length > 2) rings.push(ring);
  }
  return left === 0 ? nest(rings, n) : null;
}

/** Whether every side of every face is met by the same side of another one, the other way round. */
export function facesClose(faces: readonly PolyFace[]): boolean {
  const ids = new Map<number, Map<number, Map<number, number>>>(), sides = new Map<number, number>();
  let count = 0;
  const id = ([x, y, z]: P3): number => {
    let a = ids.get(x + 0);
    if (!a) ids.set(x + 0, (a = new Map()));
    let b = a.get(y + 0);
    if (!b) a.set(y + 0, (b = new Map()));
    let c = b.get(z + 0);
    if (c === undefined) b.set(z + 0, (c = count++));
    return c;
  };
  for (const f of faces) for (const ring of f.holes.length ? [f.outer, ...f.holes] : [f.outer]) {
    let a = id(ring[ring.length - 1]!);
    for (const p of ring) {
      const b = id(p);
      if (a !== b) {
        const key = a < b ? a * 67108864 + b : b * 67108864 + a, sum = (sides.get(key) ?? 0) + (a < b ? 1 : -1);
        if (sum) sides.set(key, sum);
        else sides.delete(key);
      }
      a = b;
    }
  }
  return sides.size === 0;
}

/** The part of a closed body of flat faces inside `plane`, closed at the cut; the same list if the plane misses it. Null if that cannot be told cleanly. */
export function keepInside(faces: readonly PolyFace[], plane: Plane): readonly PolyFace[] | null {
  const { n, d } = plane, off = (p: P3) => {
    const s = dot(n, p) - d;
    return Math.abs(s) <= ON ? 0 : s;
  };
  if (!faces.some((f) => f.outer.some((p) => off(p) > 0))) return faces;
  const out: PolyFace[] = [], cut: Side[] = [];
  /** Where the side between two corners meets the plane: the same point from both faces that share it. */
  const meet = (a: P3, b: P3, sa: number, sb: number): P3 => {
    if (sa === 0) return onto(a, plane);
    if (sb === 0) return onto(b, plane);
    if (a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])))) return meet(b, a, sb, sa);
    const t = sa / (sa - sb);
    return onto([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])], plane);
  };
  for (const f of faces) {
    const rings = f.holes.length ? [f.outer, ...f.holes] : [f.outer], offs = rings.map((r) => r.map(off));
    // What lies on the plane counts as outside: the cut itself is closed below.
    if (offs[0]!.every((s) => s < 0)) { out.push(f); continue; }
    if (offs[0]!.every((s) => s >= 0)) continue;
    const whole: P3[][] = [], runs: P3[][] = [], touching: P3[] = [];
    rings.forEach((r, k) => {
      const s = offs[k]!, len = r.length, first = s.findIndex((v, i) => v < 0 && s[(i + len - 1) % len]! >= 0);
      s.forEach((v, i) => v === 0 && touching.push(onto(r[i]!, plane)));
      if (first < 0) { if (s[0]! < 0) whole.push(r); return; }
      let run: P3[] = [];
      for (let j = 0; j < len; j++) {
        const i = (first + j) % len, before = (i + len - 1) % len;
        if (s[i]! < 0) {
          if (s[before]! >= 0) run = [meet(r[before]!, r[i]!, s[before]!, s[i]!)];
          run.push(r[i]!);
        } else if (s[before]! < 0) runs.push([...run, meet(r[before]!, r[i]!, s[before]!, s[i]!)]);
      }
    });
    // Along the cut the face goes from where one run ends to where the next begins, all in one direction.
    const normal = turn(f.outer), along = cross(normal, n), l = Math.hypot(...along);
    if (!(l > 0)) return null;
    const place = (p: P3) => dot(along, p) / l;
    const ends = runs.flatMap((r, i) => [{ i, enter: true, p: r[0]!, at: place(r[0]!) }, { i, enter: false, p: r[r.length - 1]!, at: place(r[r.length - 1]!) }]).sort((a, b) => a.at - b.at);
    const next = new Map<number, { i: number; between: P3[] }>();
    /** The next end of this kind. Of two at one place, the end of a run may come before or after the start of the next. */
    const take = (enter: boolean) => {
      const k = ends[0]?.enter === enter ? 0 : ends.findIndex((e) => e.enter === enter && same(e.p, ends[0]!.p));
      return k < 0 ? null : ends.splice(k, 1)[0]!;
    };
    while (ends.length) {
      const exit = take(false), enter = exit && take(true);
      if (!exit || !enter) return null;
      const seen = new Set([name(exit.p), name(enter.p)]), between = touching.filter((p) => {
        const at = place(p), key = name(p);
        if (!(at > exit.at && at < enter.at) || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).sort((a, b) => place(a) - place(b));
      next.set(exit.i, { i: enter.i, between });
      const line = [exit.p, ...between, enter.p];
      for (let q = 1; q < line.length; q++) if (!same(line[q - 1]!, line[q]!)) cut.push([line[q]!, line[q - 1]!]);
    }
    const used = new Set<number>();
    for (let i = 0; i < runs.length; i++) {
      if (used.has(i)) continue;
      const ring: P3[] = [];
      let at = i;
      do {
        used.add(at);
        const { i: to, between } = next.get(at)!;
        for (const p of [...runs[at]!, ...between]) if (!ring.length || !same(ring[ring.length - 1]!, p)) ring.push(p);
        at = to;
      } while (at !== i && !used.has(at));
      while (ring.length && same(ring[0]!, ring[ring.length - 1]!)) ring.pop();
      if (ring.length > 2) whole.push(ring);
    }
    if (f.holes.length) {
      const parts = nest(whole, normal);
      if (!parts) return null;
      out.push(...parts);
    } else for (const outer of whole) out.push({ outer, holes: [] });
  }
  if (!out.length) return out;
  const caps = facesOf(cut, n);
  if (!caps) return null;
  out.push(...caps);
  return facesClose(out) ? out : null;
}

/** Display triangles of flat faces with a hollow in them, whose own closed triangles are `inner`. */
export function hollowMesh(faces: readonly PolyFace[], inner: MeshData, open: readonly Plane[]): MeshData {
  const points = new Map<string, P3>(), shown = (a: ArrayLike<number>, i: number): P3 => {
    let p: P3 = [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];
    const key = p.map((v) => Math.round(v * 1e5)).join(), known = points.get(key);
    if (known) return known;
    for (const pl of open) if (Math.abs(dot(pl.n, p) - pl.d) < SHOWN_ON) p = onto(p, pl);
    points.set(key, p);
    return p;
  };
  const isOn = (p: P3, pl: Plane) => Math.abs(dot(pl.n, p) - pl.d) < SHOWN_ON;
  const at = Array.from({ length: inner.positions.length / 3 }, (_, i) => shown(inner.positions, i));
  const mouths: Side[][] = open.map(() => []), walls: number[][] = [];
  for (let g = 0; g < inner.faceGroups.length; g += 3) {
    const tri = [...inner.indices.subarray(inner.faceGroups[g]!, inner.faceGroups[g]! + inner.faceGroups[g + 1]!)], k = open.findIndex((pl) => tri.every((i) => isOn(at[i]!, pl)));
    if (k < 0) walls.push(tri);
    // Taken out of the flat face, its sides run the other way.
    else for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) mouths[k]!.push([at[tri[t + ((c + 1) % 3)]!]!, at[tri[t + c]!]!]);
  }
  let rest = [...faces];
  open.forEach((pl, k) => {
    if (!mouths[k]!.length) return;
    const onIt = (f: PolyFace) => f.outer.every((p) => isOn(p, pl)) && dot(turn(f.outer), pl.n) > 0;
    const sides = rest.filter(onIt).flatMap((f) => [f.outer, ...f.holes].flatMap((r) => r.map((p, i): Side => [p, r[(i + 1) % r.length]!])));
    // Triangle sides inside the mouth cancel, what is left is its outline.
    const mouth = outline(mouths[k]!);
    // Where two open planes meet, the outline runs along a side of the flat face: divide both at each other's corners.
    const shared = (s: Side) => open.some((q, j) => j !== k && isOn(s[0], q) && isOn(s[1], q));
    const a = sides.filter(shared), b = mouth.filter(shared);
    const made = facesOf([...sides.filter((s) => !shared(s)), ...mouth.filter((s) => !shared(s)), ...divide(a, b), ...divide(b, a)], pl.n);
    if (!made) throw new Error('The cut of the handle recess does not close.');
    rest = [...rest.filter((f) => !onIt(f)), ...made];
  });
  const body = polyMesh(rest), positions: number[] = [], normals: number[] = [], indices: number[] = [], groups: number[] = [];
  const base = body.positions.length / 3;
  walls.forEach((tri, w) => {
    const place = new Map<number, number>();
    groups.push(body.indices.length + indices.length, tri.length, rest.length + w);
    for (let t = 0; t < tri.length; t += 3) for (const c of [0, 2, 1]) {
      const i = tri[t + c]!;
      if (!place.has(i)) {
        place.set(i, base + positions.length / 3);
        positions.push(...at[i]!);
        for (const j of [0, 1, 2]) normals.push(-inner.normals[3 * i + j]!);
      }
      indices.push(place.get(i)!);
    }
  });
  const lines: number[] = [];
  for (let i = 0; i < inner.edges.length / 3; i += 2) {
    const p = shown(inner.edges, i), q = shown(inner.edges, i + 1);
    if (open.filter((pl) => isOn(p, pl) && isOn(q, pl)).length < 2) lines.push(...p, ...q);
  }
  return {
    positions: Float32Array.from([...body.positions, ...positions]), normals: Float32Array.from([...body.normals, ...normals]), indices: Uint32Array.from([...body.indices, ...indices]),
    faceGroups: Uint32Array.from([...body.faceGroups, ...groups]), edges: Float32Array.from([...body.edges, ...lines]),
  };
}

function outline(sides: Side[]): Side[] {
  const left = new Map<string, Side>();
  for (const s of sides) {
    const a = name(s[0]), b = name(s[1]);
    if (!left.delete(`${b}/${a}`)) left.set(`${a}/${b}`, s);
  }
  return [...left.values()];
}

/** The sides, divided at those corners of the others that lie on them. */
function divide(sides: Side[], others: Side[]): Side[] {
  const corners = [...new Map(others.flat().map((p) => [name(p), p])).values()];
  return sides.flatMap(([a, b]) => {
    const w: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = dot(w, w);
    const on = corners.map((p) => ({ p, t: ((p[0] - a[0]) * w[0] + (p[1] - a[1]) * w[1] + (p[2] - a[2]) * w[2]) / l }))
      .filter(({ p, t }) => t > 0 && t < 1 && !same(p, a) && !same(p, b) && Math.hypot(a[0] + t * w[0] - p[0], a[1] + t * w[1] - p[1], a[2] + t * w[2] - p[2]) < SHOWN_ON).sort((x, y) => x.t - y.t);
    const line = [a, ...on.map((o) => o.p), b];
    return line.slice(1).map((p, i): Side => [line[i]!, p]);
  });
}

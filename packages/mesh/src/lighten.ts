/**
 * Make lighter (CX-45d): fewer triangles for a dense model, its shape, sharp edges and colours kept.
 *
 * Triangles that lie nearly in one plane become fewer, larger ones; the surface may move by `moveMm` at most, and how far it did move is
 * measured, not taken from the library's word. What must stay is told to the library as a number for each triangle (`faceID`): only
 * triangles of the same number are ever joined, so an edge between two numbers stays: its points may move like any other, and how far the
 * edge of a colour went is measured as well.
 * - Each colour has a number of its own, and so has each odd speck in a colour: a speck can not become the colour of a large triangle.
 * - A triangle with several colours painted on it (`keep`) and one that lies against another shell have a number nobody else has. The
 *   first would lose what is painted on it, and the second would no longer lie against its neighbour, or reach into it.
 *
 * (`asOriginal()`, which other places call before `simplify`, takes these numbers away: it is for copies whose colours do not matter.)
 *
 * A real figure has places as thin as the tolerance, such as the tip of a lash, and the library takes them away whole. The triangles around
 * a place that failed get numbers of their own and it is tried again, wider each time: a few bad places do not cost the whole model. Which
 * triangles those were is kept (`frozen`), so that a saved step is made again in one go.
 *
 * It gives a sound mesh or none: closed, no fault the model did not have, as many shells, every colour with the area it had.
 */
import { checkMesh, type Joined } from './check';
import type { Local } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { roundingOf } from './bodies';
import { sealed } from './cleanSplit';
import { crossingAt, crossings, type Crossing } from './crossings';
import { paletteOf } from './palette';
import { labOf, neighboursOf } from './regions';
import { connect, edges, triangleArea, volume, weld } from './topology';
import { toTriangle, TriTree } from './tree';
import { likeOf, madeLike, type MeshHealth, type TriMesh, type Vec3 } from './types';

export interface LightenSizes {
  /** How far the surface may move, mm. */
  moveMm: number;
  /** Colours nearer than this are one (as `paletteOf` measures it): light and shade within it may become one flat colour. */
  colour: number;
  /** Not worth it when more than this share of the triangles would stay. */
  mostLeft: number;
  /**
   * Edges that turn by more than `deg` and go on in a line of `longMm` or more are a crest or a groove, and stay in their place even where they
   * are lower than `moveMm`. Shorter ones are the roughness of the skin. Missing: none is looked for.
   */
  crests?: { deg: number; longMm: number };
  /** A step made before, made again: with exactly this, and taken only when it gives the same `print`. The checks were made then. */
  again?: { toleranceMm: number; frozen: string; print: string; movedMm: number };
}
export interface Paint {
  /** Red, green and blue of each triangle of the mesh. */
  rgb: Uint8Array;
  /** 1 for a triangle that has several colours on it: it stays a triangle of its own, its corners moving no further than the rest. */
  keep?: Uint8Array;
}
export interface Lightened {
  /** Null when it was refused, see `reason`. */
  mesh: Local | null;
  before: number;
  after: number;
  /** The farthest the surface or the edge of a colour moved, mm: measured from every point of the model to the new one, and from the points of the new one and places between them back. */
  movedMm: number;
  /** What the library was given. */
  toleranceMm: number;
  /** Tells this result from any other: a saved step made again must give the same. */
  print: string;
  /** The triangles left alone because a place near them failed, as text. */
  frozen: string;
  /** `unsafe`: no try gave a sound mesh with its colours. `nothing`: there is hardly anything to take away. `other`: a step made again came out otherwise. */
  reason?: 'unsafe' | 'nothing' | 'other';
  /** What came of each try, to find out why a model is refused. */
  tries: LightenTry[];
  /** Triangles with a number of their own from the start: painted with several colours, or near another shell. */
  own: { painted: number; near: number };
  /** What is there now. All that the check says of the new mesh, or for a step made again, which is not checked, only what can be read from the triangles. */
  health?: Pick<MeshHealth, 'triangles' | 'volumeMm3'> & Partial<MeshHealth>;
}
export interface LightenTry { toleranceMm: number; frozen: number; after: number; failed: 'library' | 'moved' | 'colour' | 'faults' | 'sealed' | 'source' | null; places: number }

/** What is tried, as shares of `moveMm`, each with the places left alone that failed until then. */
const TRIES = [1, 1, 1, 1, 1, 0.5, 0.5, 0.25, 0.25];
/** When more than this share of what is measured fails, it is not a few places: less is tried at once. */
const MANY = 0.01;
/** The triangles this near to a place that failed are left alone: so many times `moveMm`, and twice as far each time. */
const AROUND = 15;
/** What stands out by a smaller share of `moveMm` than this is no crest but the rounding of numbers or a scratch: it may go. */
const CREST = 0.1;
/** A line goes on where it turns by 30° or less. */
const STRAIGHT = Math.cos(Math.PI / 6);
/** A colour with no more triangles than this is left alone with what is around it. */
const SPECK = 1000;
/** A colour may gain or lose this share of its area, and what moving its edge by `moveMm` explains. */
const AREA_SHARE = 0.02;

export type LightenStage = 'joining' | 'measuring' | 'checking';
/** `was`: the check of this very mesh, when it was made already. `onStage`: told how far it is, before each stage of each try. */
export function lighten(engine: Engine, mesh: Local, paint: Paint | null, sizes: LightenSizes, was?: MeshHealth, onStage?: (pass: number, stage: LightenStage) => void): Lightened {
  const { moveMm, again } = sizes, { positions: p, indices: x } = mesh, before = mesh.source.length, tries: LightenTry[] = [];
  const colour = paint ? colourOf(mesh, paint.rgb, sizes.colour) : new Uint32Array(before), { label, own, count } = labels(mesh, colour, paint?.keep, moveMm);
  const none = (reason: NonNullable<Lightened['reason']>): Lightened => ({ mesh: null, before, after: before, movedMm: 0, toleranceMm: 0, print: '', frozen: '', reason, tries, own: count });
  // Said before the work: only what has no number of its own can go.
  if (!again && count.painted + count.near >= sizes.mostLeft * before) return none('nothing');
  const frozen = again ? unpackRuns(again.frozen, before) : new Uint8Array(before);
  const freeze = (t: number): void => { if (!frozen[t]) { frozen[t] = 1; if (!own[t]) label[t] = FIRST_OWN + t; } };
  if (again) frozen.forEach((v, t) => { if (v && !own[t]) label[t] = FIRST_OWN + t; });
  const tree = new TriTree(p, x);
  const around = (a: number, b: number, c: number, r: number): void => tree.query(a - r, b - r, c - r, a + r, b + r, c + r, (t) => {
    if (!frozen[t] && toTriangle(p, 3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!, a, b, c) <= r * r) freeze(t);
  });
  // Of a step made again they are among `frozen` already.
  if (!again && sizes.crests) for (const q of lowCrests(mesh, sizes.crests, moveMm)) around(...q, AROUND * moveMm);
  let known: Known | undefined, places: Places | undefined;
  let model: { closed: boolean; area: Map<number, number>; rim: Rims; health: MeshHealth } | undefined;

  for (const share of again ? [again.toleranceMm / moveMm] : TRIES) {
    const toleranceMm = again ? again.toleranceMm : share * moveMm;
    // The last try showed that this much is too much everywhere.
    if (!again && tries.some((t) => t.toleranceMm === toleranceMm && t.places < 0)) continue;
    const tried: LightenTry = { toleranceMm, frozen: frozen.reduce((n, v) => n + v, 0), after: 0, failed: null, places: 0 };
    tries.push(tried);
    /** Around a place that failed: twice as far each time with this tolerance. */
    const reach = AROUND * moveMm * 2 ** (tries.filter((t) => t.toleranceMm === toleranceMm).length - 1);
    onStage?.(tries.length, 'joining');
    const raw = simplified(engine, mesh, label, toleranceMm);
    if (!raw || !raw.source.length || raw.source.some((l) => l < 0)) {
      Object.assign(tried, { failed: 'library', places: -1 });
      continue;
    }
    const { source: from, ...shape } = raw, after = (tried.after = from.length);
    // Less, or with more left alone, would take away even less.
    if (!again && after > sizes.mostLeft * before) return none('nothing');
    // A number of its own stands for one triangle, so its colour is that triangle's.
    const kind = (t: number): number => (from[t]! < FIRST_OWN ? from[t]! : colour[from[t]! - FIRST_OWN]!);
    const { source, lost, on } = sources(mesh, tree, colour, shape, from, kind);
    if (again) {
      const made: Local = { ...shape, source: source! };
      return source && printOf(made) === again.print ? { mesh: made, before, after, movedMm: again.movedMm, toleranceMm, print: again.print, frozen: again.frozen, tries, own: count, health: { triangles: after, volumeMm3: volume(made) } } : none('other');
    }
    /** Every place that failed is looked for before the next try, as each try takes long. */
    const fail = (failed: NonNullable<LightenTry['failed']>, places: number): void => {
      tried.failed ??= failed;
      tried.places = places < 0 || tried.places < 0 ? -1 : tried.places + places;
    };
    /** Leaves the triangles around some points alone from now on. */
    const leave = (failed: NonNullable<LightenTry['failed']>, points: readonly number[], of: number): void => {
      if (!points.length) return;
      const many = points.length / 3 > Math.max(20, MANY * of);
      fail(failed, many ? -1 : points.length / 3);
      if (!many) for (let i = 0; i < points.length; i += 3) around(points[i]!, points[i + 1]!, points[i + 2]!, reach);
    };
    model ??= { closed: sealed(mesh), area: areas(mesh, (t) => colour[t]!), rim: rims(mesh, (t) => colour[t]!), health: was ?? checkMesh(engine, mesh) };
    const far: Far = { most: 0, points: [], of: 0 }, { area, rim, health: old } = model;
    // What comes of a model that is not sound can not be sound.
    if (!old.ready) return none('unsafe');
    onStage?.(tries.length, 'measuring');
    // One tree of what was made, for all that is asked of it.
    const made: Joined['mesh'] = { ...shape, source: source ?? from }, joined: Joined = { mesh: made, tree: new TriTree(shape.positions, shape.indices) };
    known = moved(mesh, tree, joined, (places ??= placesIn(mesh)), on, moveMm, far, known);
    apart(rim, rims(shape, kind), moveMm, far);
    leave('moved', far.points, far.of);
    leave('source', lost, before);
    // A colour whose area is not what it was is left alone altogether.
    const now = areas(shape, kind), off = new Set([...area].filter(([c, a]) => !now.has(c) || Math.abs(now.get(c)! - a) > AREA_SHARE * a + 2 * moveMm * (rim.long.get(c) ?? 0)).map(([c]) => c));
    if (off.size) {
      fail('colour', off.size);
      // With what is around it: a speck smaller than the tolerance goes for all its numbers, and is put back only where all around it stayed.
      const many = new Map<number, number>();
      for (const c of colour) if (off.has(c)) many.set(c, (many.get(c) ?? 0) + 1);
      colour.forEach((c, t) => {
        if (!off.has(c)) return;
        freeze(t);
        if (many.get(c)! <= SPECK) around(...([0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number, number]), reach);
      });
    }
    if (tried.places < 0) continue;
    onStage?.(tries.length, 'checking');
    const health = checkMesh(engine, made, undefined, joined), more = health.issues.filter((i) => i.kind !== 'self-intersecting');
    leave('faults', more.flatMap((i) => i.at.flat()), before);
    // Fewer triangles cross in fewer pairs, so it is not how many there are that tells, but whether each was there before.
    if (health.issues.length > more.length) {
      const now = crossedAt(made, joined.cross), was = pointTree(crossedNear(mesh, tree, now.flat(), 4 * moveMm));
      leave('faults', now.filter((ends) => ends.some((v) => was.nearest(...v, 4 * moveMm) > 4 * moveMm)).flatMap(([a]) => a), before);
    }
    // The library can take the foot of a hair away and leave the rest as a loose piece.
    if (health.shells > old.shells) leave('faults', loosePieces(made, mesh, tree), before);
    // Without a place that is known, less is tried; with one, the same again shows whether that was all.
    if (!tried.failed && (!health.ready || more.length || health.shells !== old.shells)) fail('faults', -1);
    if (model.closed && !sealed(made)) {
      leave('sealed', unsealedAt(made), before);
      if (!tried.failed) fail('sealed', -1);
    }
    if (tried.failed) {
      // With nothing more to leave alone, this much would come out the same again.
      if (frozen.reduce((n, v) => n + v, 0) === tried.frozen) tried.places = -1;
      continue;
    }
    return { mesh: made, before, after, movedMm: far.most, toleranceMm, print: printOf(made), frozen: packRuns(frozen), tries, own: count, health };
  }
  return none('unsafe');
}

/**
 * Points along the sharp edges that stand out, or go in, by less than `moveMm`: the library may lay them flat, as that moves the surface no
 * further than it may. What stands out further than that it keeps by itself. How far one stands out is measured across it, from the line
 * between the far corners of its two triangles.
 */
function lowCrests({ positions: p, indices: x }: Local, { deg, longMm }: NonNullable<LightenSizes['crests']>, moveMm: number): Vec3[] {
  const near = neighboursOf(x, p.length / 3), flat = Math.cos((deg * Math.PI) / 180), low: { a: number; b: number; long: number; out: boolean }[] = [], step = (AROUND * moveMm) / 2;
  // Which way each triangle faces, with a length of 1. Numbers only, as every edge of the model is looked at.
  const way = new Float64Array(x.length);
  for (let i = 0; i < x.length; i += 3) {
    const a = 3 * x[i]!, b = 3 * x[i + 1]!, c = 3 * x[i + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    way[i] = nx / l;
    way[i + 1] = ny / l;
    way[i + 2] = nz / l;
  }
  /** The way across an edge to the far corner of its triangle, and how far that is. */
  const across = (a: number, b: number, c: number): [number, number, number, number] => {
    const e = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), f = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!), l = e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2, along = l ? (e[0]! * f[0]! + e[1]! * f[1]! + e[2]! * f[2]!) / l : 0, w = f.map((v, k) => v - along * e[k]!) as Vec3;
    return [...w, Math.hypot(...w)];
  };
  for (let i = 0; i < x.length; i++) {
    const o = near[i]!, t = (i / 3) | 0;
    if (o <= t || way[3 * t]! * way[3 * o]! + way[3 * t + 1]! * way[3 * o + 1]! + way[3 * t + 2]! * way[3 * o + 2]! >= flat) continue;
    const a = 3 * x[i]!, b = 3 * x[i % 3 === 2 ? i - 2 : i + 1]!, far = [0, 1, 2].map((k) => 3 * x[3 * o + k]!).find((v) => v !== a && v !== b);
    if (far === undefined) continue;
    const u = across(a, b, 3 * x[i - (i % 3) + ((i + 2) % 3)]!), v = across(a, b, far);
    if (!(u[3] > 0 && v[3] > 0)) continue;
    const high = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / (Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) || 1);
    if (high >= moveMm || high <= CREST * moveMm) continue;
    const turn = way[3 * t]! * v[0] + way[3 * t + 1]! * v[1] + way[3 * t + 2]! * v[2];
    low.push({ a, b, long: Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!), out: turn < 0 });
  }
  // Which edges are one line: at each point the two that go on straightest, both standing out or both going in.
  const at = new Map<number, number[]>(), line = low.map((_, i) => i), root = (i: number): number => { while (line[i] !== i) i = line[i] = line[line[i]!]!; return i; };
  low.forEach(({ a, b }, i) => { for (const v of [a, b]) { const l = at.get(v); if (l) l.push(i); else at.set(v, [i]); } });
  for (const [v, list] of at) for (const out of [true, false]) {
    let best = -1, pair: [number, number] | undefined;
    const from = list.filter((i) => low[i]!.out === out).map((i) => { const { a, b, long } = low[i]!, o = a === v ? b : a; return { i, to: [0, 1, 2].map((k) => (p[o + k]! - p[v + k]!) / long) as Vec3 }; });
    for (let j = 1; j < from.length; j++) for (let k = 0; k < j; k++) {
      const [u, w] = [from[j]!, from[k]!], on = -(u.to[0] * w.to[0] + u.to[1] * w.to[1] + u.to[2] * w.to[2]);
      if (on > best) [best, pair] = [on, [u.i, w.i]];
    }
    if (pair && best >= STRAIGHT) line[root(pair[0])] = root(pair[1]);
  }
  const length = new Float64Array(low.length);
  low.forEach(({ long }, i) => { length[root(i)]! += long; });
  return low.flatMap(({ a, b, long }, i) => {
    const many = length[root(i)]! < longMm ? -1 : Math.ceil(long / step);
    return Array.from({ length: many + 1 }, (_, j) => [0, 1, 2].map((k) => p[a + k]! + (many ? j / many : 0) * (p[b + k]! - p[a + k]!)) as Vec3);
  });
}
/** The points of the shells that came off: where several lie on one shell of the model, all but the largest. */
function loosePieces({ positions: p, indices: x }: Local, mesh: Local, tree: TriTree): number[] {
  const { shell, shells } = edges(x), old = edges(mesh.indices).shell, size = new Uint32Array(shells), on = new Int32Array(shells).fill(-1), largest = new Map<number, number>(), points = new Set<number>();
  shell.forEach((s, t) => {
    size[s]!++;
    if (on[s]! >= 0) return;
    const v = 3 * x[3 * t]!, near = tree.nearestTriangle(p[v]!, p[v + 1]!, p[v + 2]!);
    if (near >= 0) on[s] = old[near]!;
  });
  on.forEach((o, s) => { if (!largest.has(o) || size[s]! > size[largest.get(o)!]!) largest.set(o, s); });
  shell.forEach((s, t) => { if (largest.get(on[s]!) !== s) for (let k = 0; k < 3; k++) points.add(x[3 * t + k]!); });
  return [...points].flatMap((v) => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!]);
}
/** Where a mesh is not closed any more once points at one place are one point, as in a file. */
function unsealedAt(mesh: Local): number[] {
  const { positions: p, indices: x } = weld(mesh), { open, nonManifold, flipped } = edges(x);
  return [...open, ...nonManifold, ...flipped].flatMap((h) => [h, h % 3 === 2 ? h - 2 : h + 1].flatMap((i) => [p[3 * x[i]!]!, p[3 * x[i]! + 1]!, p[3 * x[i]! + 2]!]));
}
/** Where a mesh passes through itself, each as a piece of line. What is no deeper than the rounding of numbers does not count, as in `checkMesh`. */
function crossedAt({ positions, indices }: TriMesh, known?: readonly Crossing[]): [Vec3, Vec3][] {
  const least = 4 * roundingOf(positions);
  return (known ?? crossings(positions, indices)).filter((c) => c.depthMm > least).map((c) => {
    const at = crossingAt(positions, indices, c);
    return [at[0]!, at.at(-1)!];
  });
}
/** The same, of all that come this near to some points, mm: those further off tell nothing about them. */
function crossedNear(mesh: TriMesh, tree: TriTree, points: readonly Vec3[], mm: number): [Vec3, Vec3][] {
  const { positions, indices } = mesh, beside = new Uint8Array(indices.length / 3), r = mm + BESIDE_MM;
  for (const [a, b, c] of points) tree.query(a - r, b - r, c - r, a + r, b + r, c + r, (t) => { beside[t] = 1; });
  // Each pair from its lower number, as when all are looked for.
  return crossedAt(mesh, crossings(positions, indices, (t) => !!beside[t], Infinity, tree, true).map(({ a, b, depthMm }) => ({ a: Math.min(a, b), b: Math.max(a, b), depthMm })));
}
/** More than numbers are rounded by, mm. */
const BESIDE_MM = 1e-3;
const pointTree = (lines: [Vec3, Vec3][]): TriTree => new TriTree(Float32Array.from(lines.flat(2)), Uint32Array.from(lines.flatMap((_, i) => [2 * i, 2 * i + 1, 2 * i + 1])));

/** Numbers from here on are of single triangles; below are colours. */
export const FIRST_OWN = 2 ** 24;

/** A number for the colour of each triangle. A triangle that looks unlike the colour it was counted to, such as a speck, has one for its own look. */
function colourOf(mesh: Local, rgb: Uint8Array, one: number): Uint32Array {
  const { colours, of } = paletteOf(mesh, rgb, 255, one), lab = labOf(rgb), mean = labOf(Uint8Array.from(colours.flatMap((c) => c.rgb)));
  const odd = new Map<string, number>();
  return Uint32Array.from(of, (c, t) => {
    const d = [0, 1, 2].map((k) => lab[3 * t + k]! - mean[3 * c + k]!);
    if (Math.hypot(0.5 * d[0]!, d[1]!, d[2]!) <= 1.5 * one) return c;
    const look = [0, 1, 2].map((k) => Math.round(lab[3 * t + k]! / one)).join();
    if (!odd.has(look)) odd.set(look, 256 + odd.size);
    return odd.get(look)!;
  });
}

function labels(mesh: Local, colour: Uint32Array, keep: Uint8Array | undefined, moveMm: number): { label: Uint32Array; own: Uint8Array; count: Lightened['own'] } {
  const { positions: p, indices: x } = mesh, own = keep ? keep.slice() : new Uint8Array(colour.length), { shell, shells } = edges(x), sum = (): number => own.reduce((n, v) => n + v, 0), painted = sum();
  if (shells > 1) {
    const tree = new TriTree(p, x);
    // Both could move towards each other.
    const reach = 2 * moveMm, seen = new Uint8Array(p.length / 3);
    for (let i = 0; i < x.length; i++) {
      const v = 3 * x[i]!, t = (i / 3) | 0;
      if (seen[x[i]!]) {
        if (seen[x[i]!] === 2) own[t] = 1;
        continue;
      }
      seen[x[i]!] = 1;
      const a = p[v]!, b = p[v + 1]!, c = p[v + 2]!;
      tree.query(a - reach, b - reach, c - reach, a + reach, b + reach, c + reach, (u) => {
        if (shell[u] === shell[t] || toTriangle(p, 3 * x[3 * u]!, 3 * x[3 * u + 1]!, 3 * x[3 * u + 2]!, a, b, c) > reach * reach) return;
        own[u] = own[t] = 1;
        seen[x[i]!] = 2;
      });
    }
  }
  return { label: Uint32Array.from(colour, (c, t) => (own[t] ? FIRST_OWN + t : c)), own, count: { painted, near: sum() - painted } };
}

/**
 * The library takes sides shorter than the tolerance away whatever the numbers of their triangles are. Where that changed triangles with a
 * number of their own, and all those around them are still as they were, the triangles of the model are put back in their place.
 */
export function putBack(mesh: Local, label: Uint32Array, made: Local): Local {
  const { positions: p, indices: x } = mesh, { positions: q, indices: y, source: from } = made, tris = label.length;
  /** 0: no number of its own. 1: changed or gone. 2: as it was. 3: to be put back. */
  const state = Uint8Array.from(label, (l) => (l < FIRST_OWN ? 0 : 1)), seen = new Uint8Array(tris);
  const at = (t: number, k: number, turn: number): boolean => {
    for (let i = 0; i < 3; i++) { const v = 3 * x[3 * t + i]!, w = 3 * y[3 * k + ((i + turn) % 3)]!; if (p[v] !== q[w] || p[v + 1] !== q[w + 1] || p[v + 2] !== q[w + 2]) return false; }
    return true;
  };
  from.forEach((l, k) => {
    if (l < FIRST_OWN) return;
    const t = l - FIRST_OWN, same = at(t, k, 0) || at(t, k, 1) || at(t, k, 2);
    state[t] = same && !seen[t] ? 2 : 1;
    seen[t] = 1;
  });
  if (!state.includes(1)) return made;
  /** For each triangle that is as it was: which one it is in `made`. */
  const now = new Int32Array(tris).fill(-1);
  from.forEach((l, k) => { if (l >= FIRST_OWN && state[l - FIRST_OWN] === 2) now[l - FIRST_OWN] = k; });
  const near = neighboursOf(x, p.length / 3), done = new Uint8Array(tris), extra: number[] = [], indices: number[] = [], source: number[] = [];
  /** The point in `made` at a corner of a triangle that is as it was. */
  const pointAt = (t: number, v: number): number => [0, 1, 2].map((i) => y[3 * now[t]! + i]!).find((w) => [0, 1, 2].every((c) => q[3 * w + c] === p[3 * v + c]))!;
  /** Points of `made` that are one point again: the library makes two of one where taking a side away pinched the surface together. */
  const one = new Map<number, number>(), pointOf = (w: number): number => {
    let v = w;
    while (one.has(v)) v = one.get(v)!;
    return v;
  };
  for (let t = 0; t < tris; t++) {
    if (state[t] !== 1 || done[t]) continue;
    // The points around the patch are those its neighbours have: with points of its own it would have to be joined by place, and so would
    // bodies that only touch.
    const patch = [t], at = new Map<number, number>(), pinched: [number, number][] = [];
    let whole = true;
    done[t] = 1;
    for (let i = 0; i < patch.length; i++) for (let k = 0; k < 3; k++) {
      const u = patch[i]!, o = near[3 * u + k]!;
      if (o < 0 || !state[o]) whole = false;
      else if (state[o] === 1) {
        if (!done[o]) patch.push(o);
        done[o] = 1;
      } else if (state[o] === 2) for (const v of [x[3 * u + k]!, x[3 * u + ((k + 1) % 3)]!]) {
        const w = pointAt(o, v);
        if (at.has(v)) pinched.push([at.get(v)!, w]);
        else at.set(v, w);
      }
    }
    if (!whole) continue;
    for (const [a, b] of pinched) {
      const v = pointOf(a), w = pointOf(b);
      if (v !== w) one.set(w, v);
    }
    for (const u of patch) {
      state[u] = 3;
      for (let i = 0; i < 3; i++) {
        const v = x[3 * u + i]!;
        if (!at.has(v)) {
          at.set(v, (q.length + extra.length) / 3);
          extra.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!);
        }
        indices.push(at.get(v)!);
      }
      source.push(label[u]!);
    }
  }
  if (!source.length) return made;
  from.forEach((l, k) => {
    if (l >= FIRST_OWN && state[l - FIRST_OWN] === 3) return;
    indices.push(y[3 * k]!, y[3 * k + 1]!, y[3 * k + 2]!);
    source.push(l);
  });
  // Only the points that are still used.
  const number = new Int32Array((q.length + extra.length) / 3).fill(-1), used: number[] = [];
  const point = (v: number, c: number): number => (3 * v < q.length ? q[3 * v + c]! : extra[3 * v + c - q.length]!);
  const joined = indices.map((w) => {
    const v = pointOf(w);
    if (number[v]! < 0) {
      number[v] = used.length / 3;
      used.push(point(v, 0), point(v, 1), point(v, 2));
    }
    return number[v]!;
  });
  return connect({ positions: Float32Array.from(used), indices: Uint32Array.from(joined), source: Int32Array.from(source) });
}

/** The mesh with fewer triangles, `source` being the number of each; null when the library does not take it. */
function simplified(engine: Engine, mesh: Local, label: Uint32Array, toleranceMm: number): Local | null {
  try {
    return withSolids((own) => {
      const id = engine.Manifold.reserveIDs(1);
      const whole = own(new engine.Manifold(new engine.Mesh64({
        numProp: 3, vertProperties: Float64Array.from(mesh.positions), triVerts: mesh.indices, runIndex: new Uint32Array([0, mesh.indices.length]), runOriginalID: new Uint32Array([id]), faceID: label,
      })));
      const m = own(whole.simplify(toleranceMm)).getMesh64();
      return putBack(mesh, label, connect({ positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts), source: Int32Array.from(m.faceID) }));
    });
  } catch (e) {
    if (isFatal(e)) throw e; // the library itself: said as it is, so the app can start it again
    return null;
  }
}

function areas({ positions, indices }: { positions: Float32Array; indices: Uint32Array }, kind: (t: number) => number): Map<number, number> {
  const out = new Map<number, number>();
  for (let t = 0; t < indices.length / 3; t++) out.set(kind(t), (out.get(kind(t)) ?? 0) + triangleArea(positions, indices, t));
  return out;
}
/** Where colours meet: each piece of that line as a triangle of no width (so a tree finds the way to it), and how long the edge of each colour is, mm. */
interface Rims { positions: Float32Array; lines: Map<number, number[]>; long: Map<number, number> }
function rims({ positions: p, indices: x }: TriMesh, kind: (t: number) => number): Rims {
  const near = neighboursOf(x, p.length / 3), long = new Map<number, number>(), lines = new Map<number, number[]>();
  for (let i = 0; i < x.length; i++) {
    const o = near[i]!, c = kind((i / 3) | 0);
    if (o < 0 || kind(o) === c) continue;
    const a = x[i]!, b = x[i - (i % 3) + ((i + 1) % 3)]!, line = lines.get(c);
    long.set(c, (long.get(c) ?? 0) + Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!));
    if (line) line.push(a, b, b);
    else lines.set(c, [a, b, b]);
  }
  return { positions: p, lines, long };
}
/** What is measured: the farthest of what is within the limit, the points that are not, and how many there were. */
interface Far { most: number; points: number[]; of: number }
class Nearest {
  /** The triangle that the last one was found at: the next one lies beside it, mostly. */
  at = -1;
  constructor(private readonly tree: TriTree) {}
  /** `hint`: a triangle that may well be near enough. */
  measure(a: number, b: number, c: number, limit: number, far: Far, hint = -1): number {
    far.of++;
    // Looked for no nearer than the farthest so far, as what is nearer does not change it.
    const { pos: p, idx: x } = this.tree, enough = far.most * far.most, last = this.at;
    for (const t of [hint, last]) if (t >= 0) {
      const d = toTriangle(p, 3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!, a, b, c);
      if (d <= enough) { this.at = t; return Math.sqrt(d); }
    }
    // And no further than the limit, which is many times quicker than how far the far ones are.
    const [d, t] = this.tree.near(a, b, c, limit * (1 + 1e-6), far.most);
    this.at = t;
    if (d <= limit) far.most = Math.max(far.most, d);
    else far.points.push(a, b, c);
    return d;
  }
}
/**
 * From the points and the middles of the pieces of the edges of a colour to the edges of the same colour, both ways. Not to any edge: a
 * narrow stripe that went would lie near the edge that is left between the colours beside it.
 */
function apart(a: Rims, b: Rims, limit: number, far: Far): void {
  const from = ({ positions: p, lines }: Rims, to: Rims): void => lines.forEach((x, c) => {
    const pieces = Uint32Array.from(to.lines.get(c) ?? []), tree = new TriTree(to.positions, pieces), near = new Nearest(tree);
    /** 1 for a point that is near enough, 2 for one that is not: each is the end of two pieces or more. */
    const ends = new Uint8Array(p.length / 3);
    for (let i = 0; i < x.length; i += 3) for (const w of [0, 0.5, 1]) {
      const a = 3 * x[i]!, b = 3 * x[i + 1]!, end = w === 0.5 ? -1 : w ? x[i + 1]! : x[i]!;
      const u = (1 - w) * p[a]! + w * p[b]!, v = (1 - w) * p[a + 1]! + w * p[b + 1]!, k = (1 - w) * p[a + 2]! + w * p[b + 2]!;
      if (end >= 0 && ends[end]) { far.of++; if (ends[end] === 2) far.points.push(u, v, k); continue; }
      const d = near.measure(u, v, k, limit, far);
      if (end >= 0) ends[end] = d <= limit ? 1 : 2;
    }
  });
  from(a, b);
  from(b, a);
}

/**
 * What a try measured, for the next one, which has mostly the same triangles: `away`, no less than how far each new triangle is from the
 * model, and for each point of the model the new triangle `at` which it was found and no less than how far, `off`.
 */
interface Known { positions: Float32Array; indices: Uint32Array; away: Float64Array; at: Int32Array; off: Float64Array }
/** `on`: for each new triangle one of the model near its middle, -1 for none. */
function moved(mesh: Local, tree: TriTree, { mesh: { positions: q, indices: y }, tree: to }: Joined, places: Places, on: Int32Array, limit: number, far: Far, known?: Known): Known {
  const p = mesh.positions, tris = y.length / 3, points = p.length / 3;
  const now: Known = { positions: q, indices: y, away: new Float64Array(tris), at: new Int32Array(points), off: new Float64Array(points) };
  const { was, is } = known ? sameTriangles(known, now) : { was: null, is: null };
  // Nearly every point of the new mesh is one of the model, and lies on it there: a triangle at that point, in both.
  const old = Int32Array.from({ length: q.length / 3 }, (_, w) => places.at(q, w)), its = new Int32Array(points).fill(-1);
  for (let i = 0; i < y.length; i++) { const v = old[y[i]!]!; if (v >= 0) its[v] = (i / 3) | 0; }
  const toNew = new Nearest(to), toOld = new Nearest(tree);
  // What was no farther than the farthest so far need not be looked for again where the very same triangle is there again.
  for (let v = 0; v < points; v++) {
    const same = known ? is![known.at[v]!] ?? -1 : -1;
    if (same >= 0 && known!.off[v]! <= far.most) {
      far.of++;
      now.at[v] = same;
      now.off[v] = known!.off[v]!;
      continue;
    }
    now.off[v] = toNew.measure(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!, limit, far, its[v]);
    now.at[v] = toNew.at;
  }
  // And back, from its points, which the library may place anew, and from between them: the middle of each triangle and of its sides.
  const point = new Float64Array(q.length / 3).fill(-1);
  for (let t = 0; t < tris; t++) {
    const same = was ? was[t]! : -1;
    if (same >= 0 && known!.away[same]! <= far.most) {
      far.of += 4;
      now.away[t] = known!.away[same]!;
      continue;
    }
    let most = 0;
    for (let i = 0; i < 3; i++) {
      const v = y[3 * t + i]!;
      if (point[v]! < 0) point[v] = toOld.measure(q[3 * v]!, q[3 * v + 1]!, q[3 * v + 2]!, limit, far, old[v]! < 0 ? -1 : places.triangle[old[v]!]!);
      most = Math.max(most, point[v]!);
    }
    const a = 3 * y[3 * t]!, b = 3 * y[3 * t + 1]!, c = 3 * y[3 * t + 2]!;
    for (const [u, v, w] of BETWEEN) most = Math.max(most, toOld.measure(u * q[a]! + v * q[b]! + w * q[c]!, u * q[a + 1]! + v * q[b + 1]! + w * q[c + 1]!, u * q[a + 2]! + v * q[b + 2]! + w * q[c + 2]!, limit, far, on[t]));
    now.away[t] = most;
  }
  return now;
}

/** The middle of a triangle and of its sides, as shares of its corners. */
const BETWEEN = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]] as const;

/** The points of a mesh by where they are. `at`: the one in the very same place as a point of another mesh, -1 for none. `triangle`: one that each is a corner of. */
interface Places { at(q: Float32Array, w: number): number; triangle: Int32Array }
function placesIn({ positions: p, indices: x }: TriMesh): Places {
  const n = p.length / 3, triangle = new Int32Array(n).fill(-1);
  for (let i = 0; i < x.length; i++) triangle[x[i]!] = (i / 3) | 0;
  let size = 16;
  while (size < 2 * n) size *= 2;
  const table = new Int32Array(size).fill(-1), slot = (a: number, b: number, c: number): number => {
    const h = Math.imul(Math.imul(Math.round(a * 65536), 73856093) ^ Math.imul(Math.round(b * 65536), 19349663) ^ Math.imul(Math.round(c * 65536), 83492791), 0x45d9f3b);
    return (h ^ (h >>> 15)) & (size - 1);
  };
  for (let v = 0; v < n; v++) if (triangle[v]! >= 0) {
    let h = slot(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!);
    while (table[h]! >= 0) h = (h + 1) & (size - 1);
    table[h] = v;
  }
  return { triangle, at(q, w) {
    const a = q[3 * w]!, b = q[3 * w + 1]!, c = q[3 * w + 2]!;
    for (let h = slot(a, b, c); ; h = (h + 1) & (size - 1)) { const v = table[h]!; if (v < 0 || (p[3 * v] === a && p[3 * v + 1] === b && p[3 * v + 2] === c)) return v; }
  } };
}

type Triangles = { positions: Float32Array; indices: Uint32Array };
/** Which triangle of `a` each of `b` is (`was`), and the other way round (`is`), -1 for none: those with exactly the same corners, in the same order. */
function sameTriangles(a: Triangles, b: Triangles): { was: Int32Array; is: Int32Array } {
  const count = a.indices.length / 3, was = new Int32Array(b.indices.length / 3).fill(-1), is = new Int32Array(count).fill(-1);
  let size = 16;
  while (size < 2 * count) size *= 2;
  const table = new Int32Array(size).fill(-1), next = new Int32Array(count).fill(-1);
  // From the corner whose place comes first, so that it does not matter where a triangle begins.
  const first = ({ positions: p, indices: x }: Triangles, t: number): number => {
    let best = 0;
    for (let i = 1; i < 3; i++) for (let k = 0; k < 3; k++) {
      const d = p[3 * x[3 * t + i]! + k]! - p[3 * x[3 * t + best]! + k]!;
      if (d < 0) best = i;
      if (d) break;
    }
    return best;
  };
  const at = ({ positions: p, indices: x }: Triangles, t: number, from: number, j: number): number => p[3 * x[3 * t + ((from + ((j / 3) | 0)) % 3)]! + (j % 3)]!;
  const slot = (m: Triangles, t: number, from: number): number => {
    let h = 0;
    for (let j = 0; j < 9; j++) h = Math.imul(h ^ Math.round(at(m, t, from, j) * 65536), 0x9e3779b1) ^ (h >>> 13);
    return (h ^ (h >>> 15)) & (size - 1);
  };
  for (let t = 0; t < count; t++) {
    const k = slot(a, t, first(a, t));
    next[t] = table[k]!;
    table[k] = t;
  }
  for (let t = 0; t < was.length; t++) {
    const from = first(b, t);
    for (let o = table[slot(b, t, from)]!; o >= 0; o = next[o]!) {
      const start = first(a, o);
      let same = is[o]! < 0;
      for (let j = 0; same && j < 9; j++) same = at(a, o, start, j) === at(b, t, from, j);
      if (!same) continue;
      was[t] = o;
      is[o] = t;
      break;
    }
  }
  return { was, is };
}

/**
 * What each new triangle is on the model as it was opened. One with a number of its own, or that did not change, stays what it was, with all that is painted on it;
 * one made of several has the colour of the one nearest to its middle, of its own colour. `lost`: where there is none, so it is not where it should be.
 * `on`: a triangle of the model at the middle of each, -1 for those.
 */
function sources(mesh: Local, tree: TriTree, colour: Uint32Array, { positions: q, indices: y }: { positions: Float32Array; indices: Uint32Array }, from: Int32Array, kind: (t: number) => number): { source: Int32Array | null; lost: number[]; on: Int32Array } {
  const lost: number[] = [], { positions: p, indices: x, source } = mesh, out = new Int32Array(y.length / 3), on = new Int32Array(out.length).fill(-1);
  const has = (v: number, u: number): boolean => {
    for (let j = 3 * u; j < 3 * u + 3; j++) { const w = 3 * x[j]!; if (q[v] === p[w] && q[v + 1] === p[w + 1] && q[v + 2] === p[w + 2]) return true; }
    return false;
  };
  const same = (t: number, u: number): boolean => has(3 * y[3 * t]!, u) && has(3 * y[3 * t + 1]!, u) && has(3 * y[3 * t + 2]!, u);
  for (let t = 0; t < out.length; t++) {
    if (from[t]! >= FIRST_OWN) {
      on[t] = from[t]! - FIRST_OWN;
      out[t] = source[on[t]!]!;
      continue;
    }
    const u = 3 * y[3 * t]!, v = 3 * y[3 * t + 1]!, w = 3 * y[3 * t + 2]!, a = (q[u]! + q[v]! + q[w]!) / 3, b = (q[u + 1]! + q[v + 1]! + q[w + 1]!) / 3, c = (q[u + 2]! + q[v + 2]! + q[w + 2]!) / 3;
    let found = (on[t] = tree.nearestTriangle(a, b, c));
    if (found >= 0 && same(t, found)) {
      out[t] = source[found]!;
      continue;
    }
    if (found < 0 || colour[found] !== kind(t)) {
      // Beside the edge of a colour the nearest can be across it: look around, as far as the triangle itself reaches.
      const size = Math.max(...[0, 1, 2].map((i) => Math.hypot(q[3 * y[3 * t + i]!]! - a, q[3 * y[3 * t + i]! + 1]! - b, q[3 * y[3 * t + i]! + 2]! - c)));
      found = -1;
      if (size > 0) for (let r = size / 8; found < 0 && r <= 2 * size; r *= 2) {
        let best = Infinity;
        tree.query(a - r, b - r, c - r, a + r, b + r, c + r, (u) => {
          if (colour[u] !== kind(t)) return;
          const d = toTriangle(p, 3 * x[3 * u]!, 3 * x[3 * u + 1]!, 3 * x[3 * u + 2]!, a, b, c);
          if (d < best || (d === best && u < found)) [best, found] = [d, u];
        });
      }
      if (found < 0) {
        lost.push(a, b, c);
        continue;
      }
    }
    const s = source[found]!;
    out[t] = s === -1 ? -1 : madeLike(Math.max(s, likeOf(s)));
  }
  return { source: lost.length ? null : out, lost, on };
}

/** Which of the triangles are marked, as runs of "not" and "yes" (seven bits to a byte), as text. */
function packRuns(on: Uint8Array): string {
  const bytes: number[] = [];
  let run = 0, yes = 0;
  const put = (): void => {
    for (; run > 127; run = Math.floor(run / 128)) bytes.push((run & 127) | 128);
    bytes.push(run);
    run = 0;
  };
  for (const v of on) {
    if (v !== yes) {
      put();
      yes = v;
    }
    run++;
  }
  if (yes) put();
  return btoa(Array.from(bytes, (v) => String.fromCharCode(v)).join(''));
}
function unpackRuns(text: string, count: number): Uint8Array {
  const on = new Uint8Array(count), raw = atob(text);
  let at = 0, run = 0, by = 1, yes = 0;
  for (let i = 0; i < raw.length; i++) {
    const v = raw.charCodeAt(i);
    run += (v & 127) * by;
    by *= 128;
    if (v & 128) continue;
    if (yes) on.fill(1, Math.min(at, count), Math.min(at + run, count));
    at += run;
    run = 0;
    by = 1;
    yes = 1 - yes;
  }
  return on;
}

/** Two sums over every number of the mesh (FNV-1a), as 16 signs. */
function printOf({ positions, indices, source }: Local): string {
  let a = 0x811c9dc5, b = 0x01000193;
  for (const list of [positions, indices, source]) for (const v of new Uint32Array(list.buffer, list.byteOffset, list.length)) {
    a = Math.imul(a ^ v, 0x01000193);
    a ^= a >>> 15;
    b = Math.imul(b ^ v, 0x5bd1e995);
    b ^= b >>> 13;
  }
  return [a, b].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

/**
 * Raised and sunken text on the surface of a model (docs/design/TEXT_ON_MODEL.md). The letters come as outlines in millimetres. They are laid
 * on the skin by a flat map (`textOnMap`), cut into it (`textOnCut`), and lifted or let down square to the surface by the same height
 * everywhere. The model itself is never changed: the result says which triangles go and which come in their place.
 */
import { roundingOf } from './bodies';
import { crossingDepth, crossings } from './crossings';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';
import { across, cornersOfFace, cross, dot, faceAt, faceNormal, flatMap, pointAt, sub, textFrame, textSurface, unit, weightsOn, type FlatBox, type FlatMap, type TextPlace, type TextSurface } from './textOnMap';
import { LETTER, NoRoom, ringArea, SKIN, SkinCut, WALL, within, type Ring2, type Vec2 } from './textOnCut';
import type { Engine } from './engine';
import { letterSolid, settle, withLetterSolid, type Built, type LetterSolid } from './textOnSolid';
import { TOUCH_MM, circleFits, closeToEdge, facings, thinBetween, touches, wallBehind, wallBetween, type Tri } from './textOnWalls';

export { textSurface, type TextPlace, type TextSurface } from './textOnMap';

/** Numbers of `modelTextDefaults` (packages/defaults). */
export interface TextOnSizes {
  marginMm: number;
  rounds: number;
  most: number;
  mostPoints: number;
  smoothMm: number;
  /** Folds and bumps deeper than this are evened out under the letters, and up to `foldShare` of a letter, or `foldMm`, that can be done. */
  roughMm: number;
  foldMm: number;
  foldShare: number;
  leanMm: number;
  leanLeastMm2: number;
  creaseDeg: number;
  sharpDeg: number;
  sharpEdgeMm: number;
  sharpShare: number;
  stretch: number;
  stretchShare: number;
  coveredShare: number;
  leastWallMm: number;
  /** Letters made as a solid reach this far under the deepest fold, or over the highest, mm. */
  rootMm: number;
}

export interface TextOn extends TextPlace {
  /** Outer rings counter-clockwise, x along the line and y up, 0, 0 at the place. */
  regions: readonly { outer: Ring2; holes: readonly Ring2[] }[];
  raised: boolean;
  /** Over the skin. Where the skin is folded: over the highest folds, so that no letter sinks in; a sunken text is at least this deep. */
  depthMm: number;
  /** The height of a letter, mm: folds smaller than this do not bend the text. */
  letterMm: number;
  /** Laid on seen in a mirror: for a part that is shown mirrored, so that it reads the right way there. */
  mirrored?: boolean;
}

/**
 * What is wrong with a place. `no-room`: the surface ends or closes on itself under the text. `sharp`: it goes over a sharp edge or a tight
 * bend. The next four are found on the finished shape: `through`: a sunken text comes out on the other side, or cuts into something there;
 * `thin`: less than `leastWallMm` is left behind it; `hits`: raised letters pass through something else, or touch it; `tangled`: the sides of the letters
 * pass through each other or the skin at their foot, and could not be made without. Those six are not made.
 * `lost` (a line or a gap of the outlines is too fine to be made, and is left out), `stretched`, `between` (less than `leastWallMm` is left between two letters of a sunken text, or between the arms of one), `edge` (less than `leastWallMm` is left between the side of a sunken letter and an edge of the model beside it), `covered` (the
 * letters come close to something beside them) and `fold` (a letter hangs over a fold that turns under itself, so that its side has to reach
 * in there or is uneven) are made, and said.
 */
export type TextProblem = 'no-room' | 'sharp' | 'through' | 'thin' | 'hits' | 'tangled' | 'stretched' | 'between' | 'edge' | 'covered' | 'fold' | 'lost';
export const TEXT_STOPS: readonly TextProblem[] = ['no-room', 'sharp', 'through', 'thin', 'hits', 'tangled'];

export interface TextOnMade {
  /** Triangles of the model that go, lowest first. */
  drop: Uint32Array;
  /** New points, numbered on from those of the model. */
  points: Float32Array;
  /** New triangles. */
  faces: Uint32Array;
  /** For each new triangle: the one of the model it lies on. */
  from: Uint32Array;
  /** For each new triangle: the number of the text whose letter it is part of, -1 for the skin around. The sides of sunken letters are skin. */
  text: Int32Array;
  /** For each text: how much of its outlines lies on which triangle of the model, mm2. It does not depend on how high or deep the letters are. */
  under: ReadonlyMap<number, number>[];
  problems: { text: number; problem: TextProblem }[];
}

export interface TextShown {
  /** The letters alone, as they would stand on the model, or the shapes they would sink into. */
  positions: Float32Array;
  indices: Uint32Array;
  /** A line round the text on the surface, x y z per point; the corners stand at `corners` in it: lower left, lower right, upper right, upper left. */
  frame: Float32Array;
  corners: [number, number, number, number];
  problems: TextProblem[];
}

const DEG = Math.PI / 180;

/** Less than this is nothing in an outline, mm2. */
const NOTHING_MM2 = 1e-4;
/** The outlines as the cut wants them. `lost`: told of every one that is something, and too fine to be cut. */
function ringsOf({ regions, mirrored }: TextOn, lost?: () => void): Ring2[] {
  const out: Ring2[] = [];
  for (const g of regions) [g.outer, ...g.holes].forEach((r, i) => {
    const ring: Vec2[] = [];
    for (const [x, y] of r) { const q = ring[ring.length - 1], u = mirrored ? -x : x; if (!q || Math.hypot(q[0] - u, q[1] - y) > 2e-3) ring.push([u, y]); }
    while (ring.length > 2 && Math.hypot(ring[0]![0] - ring[ring.length - 1]![0], ring[0]![1] - ring[ring.length - 1]![1]) <= 2e-3) ring.pop();
    const a = ringArea(ring);
    if (ring.length < 3 || Math.abs(a) < NOTHING_MM2) { if (Math.abs(ringArea(r)) >= NOTHING_MM2) lost?.(); return; }
    out.push(a > 0 === (i === 0) ? ring : ring.reverse());
  });
  return out;
}
function boxOf(rings: readonly Ring2[]): FlatBox {
  const min: [number, number] = [Infinity, Infinity], max: [number, number] = [-Infinity, -Infinity];
  for (const r of rings) for (const p of r) for (let d = 0; d < 2; d++) { min[d] = Math.min(min[d]!, p[d]!); max[d] = Math.max(max[d]!, p[d]!); }
  return { min, max };
}

/** The way the skin looks at the points under a text, evened out over `smoothMm`; edges of the model sharper than `creaseDeg` beside it do not count. */
function normalsUnder(s: TextSurface, map: FlatMap, letter: ReadonlySet<number>, { smoothMm, creaseDeg }: TextOnSizes): Map<number, Vec3> {
  const inMap = new Set(map.faces), use = new Set(letter), crease = Math.cos(creaseDeg * DEG), p = s.positions;
  let edge = 0, many = 0;
  for (const t of letter) { const c = cornersOfFace(s, t); edge += Math.hypot(...sub(pointAt(p, c[1]), pointAt(p, c[0]))); if (++many >= 2000) break; }
  edge /= many || 1;
  const rounds = Math.max(1, Math.min(30, Math.ceil((smoothMm / (edge || 1)) ** 2)));
  let rim = [...letter];
  for (let i = 0; i < Math.min(12, Math.ceil(smoothMm / (edge || 1)) + 2) && rim.length; i++) {
    const more: number[] = [];
    for (const t of rim) {
      const c = cornersOfFace(s, t), n = unit(faceNormal(s, t));
      for (let k = 0; k < 3; k++) { const o = across(s, t, c[k]!, c[(k + 1) % 3]!); if (o >= 0 && !use.has(o) && inMap.has(o) && dot(unit(faceNormal(s, o)), n) > crease) { use.add(o); more.push(o); } }
    }
    rim = more;
  }
  const out = new Map<number, Vec3>(), weight = new Map<number, number>(), beside = new Map<number, Set<number>>();
  for (const t of use) {
    const c = cornersOfFace(s, t), n = faceNormal(s, t), area = Math.hypot(...n), u = unit(n);
    for (let k = 0; k < 3; k++) {
      const a = pointAt(p, c[k]!), e = unit(sub(pointAt(p, c[(k + 1) % 3]!), a)), f = unit(sub(pointAt(p, c[(k + 2) % 3]!), a)), angle = Math.acos(Math.max(-1, Math.min(1, dot(e, f)))), was = out.get(c[k]!) ?? [0, 0, 0];
      out.set(c[k]!, [was[0] + angle * u[0], was[1] + angle * u[1], was[2] + angle * u[2]]);
      weight.set(c[k]!, (weight.get(c[k]!) ?? 0) + area);
      let b = beside.get(c[k]!);
      if (!b) beside.set(c[k]!, b = new Set());
      b.add(c[(k + 1) % 3]!); b.add(c[(k + 2) % 3]!);
    }
  }
  const ids = [...out.keys()], at = new Map(ids.map((v, i) => [v, i])), near: number[][] = ids.map((v) => [...beside.get(v)!].flatMap((o) => { const d = Math.hypot(...sub(pointAt(p, o), pointAt(p, v))), w = Math.exp(-((d / smoothMm) ** 2)) * weight.get(o)!; return w > 1e-6 * weight.get(v)! ? [at.get(o)!, w] : []; }));
  let now = ids.map((v) => unit(out.get(v)!));
  if (near.some((l) => l.length)) for (let r = 0; r < rounds; r++) {
    const was = now;
    now = ids.map((v, i) => {
      const w = weight.get(v)!, n: Vec3 = [w * was[i]![0], w * was[i]![1], w * was[i]![2]], l = near[i]!;
      for (let j = 0; j < l.length; j += 2) { const o = was[l[j]!]!, k = l[j + 1]!; n[0] += k * o[0]; n[1] += k * o[1]; n[2] += k * o[2]; }
      return unit(n);
    });
  }
  ids.forEach((v, i) => out.set(v, now[i]!));
  return out;
}

/** What is wrong with the place, from the skin under the letters alone, and how much of them leans, mm2. */
function look(s: TextSurface, map: FlatMap, cut: SkinCut, text: number, spot: (v: number) => Vec3, { depthMm, letterMm }: TextOn, sizes: TextOnSizes): { problems: TextProblem[]; leaning: number } {
  // Over folds the letters stand off the skin more or less by plan; only a skin that nearly stands on edge there, or folds too deep to even out, will not do.
  const deepest = map.even ? depthMm + 2 * Math.max(sizes.foldMm, sizes.foldShare * letterMm) : Infinity;
  const out: TextProblem[] = [], sharp = Math.cos((map.even ? 75 : sizes.sharpDeg) * DEG), turned = map.even ? 0 : 0.2, at = new Map(Array.from(map.faces, (t, i) => [t, i])), letter = new Set<number>();
  let all = 0, bent = 0, stretched = 0, leaning = 0;
  for (const f of cut.faces) {
    if (f.kind !== LETTER || f.text !== text) continue;
    letter.add(f.from);
    const under = [f.a, f.b, f.c].map((v) => spot(cut.lifted.get(v)!.under)) as [Vec3, Vec3, Vec3], over = [f.a, f.b, f.c].map(spot) as [Vec3, Vec3, Vec3];
    const n = cross(sub(under[1], under[0]), sub(under[2], under[0])), m = cross(sub(over[1], over[0]), sub(over[2], over[0])), area = Math.hypot(...n);
    if (!(area > 0)) continue;
    all += area;
    const skin = unit(faceNormal(s, f.from)), way = unit([over[0][0] - under[0][0], over[0][1] - under[0][1], over[0][2] - under[0][2]]);
    if (Math.abs(dot(way, skin)) < sharp || dot(m, skin) < turned * area || Math.hypot(over[0][0] - under[0][0], over[0][1] - under[0][1], over[0][2] - under[0][2]) > deepest) bent += area;
    if (map.even) { const u = unit(m), d = sub(over[0], under[0]), h = dot(d, u); if (Math.hypot(d[0] - h * u[0], d[1] - h * u[1], d[2] - h * u[2]) > sizes.leanMm) leaning += area; }
    const i = at.get(f.from);
    if (i !== undefined && (map.stretch[2 * i]! > sizes.stretch || map.stretch[2 * i + 1]! < 1 / sizes.stretch)) stretched += area;
  }
  // A long edge of the model with letters on both sides is a real one; short ones are the roughness of a scanned or generated skin.
  let edge = false;
  for (const t of letter) {
    const c = cornersOfFace(s, t);
    for (let k = 0; k < 3 && !edge; k++) {
      const o = across(s, t, c[k]!, c[(k + 1) % 3]!);
      if (o > t && letter.has(o) && Math.hypot(...sub(pointAt(s.positions, c[k]!), pointAt(s.positions, c[(k + 1) % 3]!))) > sizes.sharpEdgeMm && dot(unit(faceNormal(s, t)), unit(faceNormal(s, o))) < sharp) edge = true;
    }
  }
  if (edge || bent > sizes.sharpShare * all) out.push('sharp');
  if (stretched > sizes.stretchShare * all) out.push('stretched');
  if (leaning > sizes.leanLeastMm2) out.push('fold');
  return { problems: out, leaning };
}

const nothing = (texts: readonly TextOn[]): Omit<TextOnMade, 'problems'> => ({ under: texts.map(() => new Map()), drop: new Uint32Array(0), points: new Float32Array(0), faces: new Uint32Array(0), from: new Uint32Array(0), text: new Int32Array(0) });

/** What `flatMap` needs of the sizes and the text. */
const mapSizes = (t: TextOn, z: TextOnSizes) => ({ marginMm: z.marginMm, rounds: z.rounds, most: z.most, mostPoints: z.mostPoints, roughMm: z.roughMm, creaseDeg: z.creaseDeg, letterMm: t.letterMm });

/**
 * The faces of letters that stand on the evened skin need not have the triangles of the skin below: long thin ones there fold over in space.
 * Each pair of neighbours is joined along the better diagonal (Delaunay). The rim stays, so what is closed stays closed.
 */
function fairFaces(cut: SkinCut, text: number, spot: (v: number) => Vec3): void {
  const faces = cut.faces.filter((f) => f.kind === LETTER && f.text === text), at = new Map<number, Vec3>(), P = (v: number): Vec3 => { let p = at.get(v); if (!p) at.set(v, p = spot(v)); return p; };
  const number = new Map<number, number>(), of = (v: number): number => { let k = number.get(v); if (k === undefined) number.set(v, k = number.size); return k; }, wide = 3 * faces.length + 1, key = (a: number, b: number): number => of(a) * wide + of(b);
  const sides = new Map<number, number>(), todo: [number, number][] = [], corners = faces.map((f): Vec3 => [f.a, f.b, f.c]);
  const enter = (t: number): void => { const c = corners[t]!; for (let k = 0; k < 3; k++) { sides.set(key(c[k]!, c[(k + 1) % 3]!), t); todo.push([c[k]!, c[(k + 1) % 3]!]); } };
  const angle = (a: Vec3, o: Vec3, b: Vec3): number => { const p = sub(a, o), q = sub(b, o); return Math.atan2(Math.hypot(...cross(p, q)), dot(p, q)); }, square = (a: Vec3, b: Vec3, c: Vec3): Vec3 => cross(sub(b, a), sub(c, a));
  corners.forEach((_, t) => enter(t));
  for (let left = 40 * faces.length; todo.length && left > 0; left--) {
    const [a, b] = todo.pop()!, t = sides.get(key(a, b)), o = sides.get(key(b, a));
    if (t === undefined || o === undefined || t === o) continue;
    const c = corners[t]!.find((v) => v !== a && v !== b)!, d = corners[o]!.find((v) => v !== a && v !== b)!;
    if (c === d || sides.has(key(c, d)) || sides.has(key(d, c))) continue;
    const [A, B, C, D] = [P(a), P(b), P(c), P(d)];
    if (angle(A, C, B) + angle(A, D, B) <= Math.PI + 1e-3) continue;
    // The two together must be a shape that has this diagonal inside it.
    const n = square(A, B, C), m = square(B, A, D), way: Vec3 = [n[0] + m[0], n[1] + m[1], n[2] + m[2]];
    if (!(dot(square(A, D, C), way) > 0) || !(dot(square(D, B, C), way) > 0)) continue;
    sides.delete(key(a, b)); sides.delete(key(b, a));
    corners[t] = [a, d, c]; corners[o] = [d, b, c];
    enter(t); enter(o);
  }
  faces.forEach((f, t) => { [f.a, f.b, f.c] = corners[t]!; });
}

interface Laid { cut: SkinCut; spot: (v: number) => Vec3; /** The other end of a letter made as a solid: under all folds, or over them. */ root: (v: number) => Vec3; maps: (FlatMap | null)[]; problems: { text: number; problem: TextProblem }[] }

/** The letters of all texts cut into the skin and lifted. A text that finds no room is left out. */
function lay(s: TextSurface, texts: readonly TextOn[], sizes: TextOnSizes): Laid {
  const cut = new SkinCut(s), problems: Laid['problems'] = [], maps: Laid['maps'] = [], places = new Map<number, number[] | null>(), ways = texts.map(() => new Map<number, number[] | null>()), normals: Map<number, Vec3>[] = [], flats: Map<number, number[]>[] = [], laid = texts.map(() => new Map<number, number[] | null>());
  const skin = (v: number): number[] => cut.blend(v, 3, (b) => [s.positions[3 * b]!, s.positions[3 * b + 1]!, s.positions[3 * b + 2]!], places)!;
  const spot = (v: number, root = false): Vec3 => {
    const l = cut.lifted.get(v);
    if (!l) return skin(v) as Vec3;
    const t = texts[l.text]!, even = maps[l.text]!.even, up = t.raised !== root, off = root ? sizes.rootMm : t.depthMm;
    if (even) {
      const [u, w] = cut.blend(l.under, 2, (b) => flats[l.text]!.get(b) ?? null, laid[l.text]!)! as [number, number], e = even.at(u, w), h = up ? even.up(u, w) + off : even.down(u, w) - off;
      return [e.point[0] + h * e.n[0], e.point[1] + h * e.n[1], e.point[2] + h * e.n[2]];
    }
    const n = cut.blend(l.under, 3, (b) => normals[l.text]!.get(b) ?? null, ways[l.text]!), at = skin(l.under), u = unit((n ?? [0, 0, 0]) as Vec3), h = up ? off : -off;
    return [at[0]! + h * u[0], at[1]! + h * u[1], at[2]! + h * u[2]];
  };
  texts.forEach((t, i) => {
    const rings = ringsOf(t, () => { if (!problems.some((p) => p.text === i && p.problem === 'lost')) problems.push({ text: i, problem: 'lost' }); });
    normals.push(new Map()); flats.push(new Map());
    if (!rings.length) return void maps.push(null);
    // The way over folds depends on how the clicked spot faces. When there is no room, or letters lean over a fold, once more from how the
    // even skin faces on the whole; the straightest is taken. Without room still, from two more.
    const back = cut.keep(), start = cut.points, tried: { way: Vec3; bad: number; problems: TextProblem[] }[] = [];
    let now = -1;
    const go = (way: Vec3): FlatMap | null => {
      back();
      for (const known of [places, ways[i]!, laid[i]!]) for (const v of known.keys()) if (v >= start) known.delete(v);
      flats[i] = new Map(); ways[i] = new Map(); laid[i] = new Map();
      const map = maps[i] = flatMap(s, { ...t, normal: way }, boxOf(rings), mapSizes(t, sizes));
      now = tried.push({ way, bad: Infinity, problems: ['no-room'] }) - 1;
      if (!map) return null;
      try { cut.cut(map, rings, i); } catch (e) { if (!(e instanceof NoRoom)) throw e; return map; }
      if (map.even) { map.points.forEach((v, k) => flats[i]!.set(v, [map.uv[2 * k]!, map.uv[2 * k + 1]!])); fairFaces(cut, i, (v) => spot(v)); }
      else normals[i] = normalsUnder(s, map, new Set(cut.faces.filter((f) => f.kind === LETTER && f.text === i).map((f) => f.from)), sizes);
      const { problems: found, leaning } = look(s, map, cut, i, (v) => spot(v), t, sizes);
      tried[now] = { way, problems: found, bad: (found.some((p) => TEXT_STOPS.includes(p)) ? 1e9 : 0) + (found.includes('fold') ? leaning : 0) };
      return map;
    };
    const first = go(t.normal), even = first?.even;
    if (even && tried[0]!.bad > 0) {
      const { min, max } = boxOf(rings), all: Vec3 = [0, 0, 0], n = even.at(0, 0).n;
      for (let j = 0; j <= 4; j++) for (let k = 0; k <= 8; k++) even.at(min[0] + ((max[0] - min[0]) * k) / 8, min[1] + ((max[1] - min[1]) * j) / 4).n.forEach((v, d) => { all[d]! += v; });
      for (const way of [unit(all), n, unit([n[0] + t.normal[0], n[1] + t.normal[1], n[2] + t.normal[2]])]) if (dot(way, t.normal) > 0.3 && tried[now]!.bad > 0 && (tried.length === 1 || tried.every((q) => q.bad >= 1e9))) go(way);
    }
    const best = tried.reduce((a, b, k) => (b.bad < tried[a]!.bad ? k : a), 0);
    if (best !== now) go(tried[best]!.way);
    maps[i] ??= first;
    for (const problem of tried[now]!.problems) problems.push({ text: i, problem });
  });
  return { cut, spot: (v) => spot(v), root: (v) => spot(v, true), maps, problems };
}

/** The triangles of what was laid. */
function build(s: TextSurface, { cut, spot }: Laid, texts: readonly TextOn[]): Built {
  const base = s.positions.length / 3, number = new Map<number, number>(), points: number[] = [], id = (v: number): number => {
    if (v < base) return v;
    let k = number.get(v);
    if (k === undefined) { number.set(v, k = base + number.size); points.push(...spot(v)); }
    return k;
  };
  const n = cut.faces.length, faces = new Uint32Array(3 * n), from = new Uint32Array(n), text = new Int32Array(n), kind = new Uint8Array(n), owner = new Int32Array(n);
  // The skin first, so that what takes the place of a triangle that went is skin where it can be.
  [...cut.faces].sort((a, b) => a.kind - b.kind).forEach((f, i) => {
    faces[3 * i] = id(f.a); faces[3 * i + 1] = id(f.b); faces[3 * i + 2] = id(f.c);
    from[i] = f.from; kind[i] = f.kind; owner[i] = f.kind === SKIN ? -1 : f.text;
    text[i] = f.kind === SKIN || (f.kind === WALL && !texts[f.text]!.raised) ? -1 : f.text;
  });
  return { made: { drop: Uint32Array.from(cut.dropped).sort(), points: Float32Array.from(points), faces, from, text }, kind, owner };
}

/**
 * Looks at the finished shape, all texts together: whether a side or a face of a letter passes through anything, and what is left behind the
 * sunken ones. Only what is within reach of the letters is looked at. What crossed in the model before is not the text's doing. `tangled` is
 * said of a text whose sides pass through each other or the skin they stand on, which another way of making them can cure.
 */
function judge(s: TextSurface, { cut, spot, maps }: Laid, { made, kind, owner }: Built, texts: readonly TextOn[], sizes: TextOnSizes): Laid['problems'] {
  const n = kind.length, base = s.positions.length, pos = new Float32Array(base + made.points.length), gone = new Set(made.drop), x = s.indices, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], found = texts.map(() => new Set<TextProblem>());
  pos.set(s.positions); pos.set(made.points, base);
  for (let i = 0; i < n; i++) if (owner[i]! >= 0) for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) { const v = pos[3 * made.faces[3 * i + k]! + d]!; lo[d] = Math.min(lo[d]!, v); hi[d] = Math.max(hi[d]!, v); }
  const room = Math.max(sizes.leastWallMm, ...texts.map((t) => t.depthMm)) + 0.5, near: number[] = Array.from(made.faces), olds: number[] = [];
  for (let t = 0; t < x.length; t += 3) {
    let out = false;
    for (let d = 0; d < 3 && !out; d++) { const a = pos[3 * x[t]! + d]!, b = pos[3 * x[t + 1]! + d]!, c = pos[3 * x[t + 2]! + d]!, l = lo[d]! - room, h = hi[d]! + room; out = (a < l && b < l && c < l) || (a > h && b > h && c > h); }
    if (!out && !gone.has(t / 3)) { near.push(x[t]!, x[t + 1]!, x[t + 2]!); olds.push(t / 3); }
  }
  const idx = Uint32Array.from(near), rounding = 4 * roundingOf(pos), mine = (t: number): boolean => t < n && owner[t]! >= 0;
  // Which triangles are the skin round a text: there its sides stand in the pleats.
  const round = maps.map((m) => new Set(m?.faces)), isOwn = (t: number, i: number): boolean => (t < n ? owner[t] === i || (owner[t]! < 0 && round[i]!.has(made.from[t]!)) : round[i]!.has(olds[t - n]!));
  // Pieces of skin that pass through each other did so before when the triangles they come from do; otherwise the cutting did it.
  const parent = (t: number): number => (t < n ? made.from[t]! : olds[t - n]!), ours = (c: { a: number; b: number }): boolean => mine(c.a) || mine(c.b) || parent(c.a) === parent(c.b) || !(crossingDepth(s.positions, x, parent(c.a), parent(c.b)) > 0);
  // What rounding alone did between a text and the skin it stands on is put right. Everything else that is left counts, however little it is.
  const slight = (c: { a: number; b: number; depthMm: number }): boolean => c.depthMm <= rounding && (mine(c.a) ? isOwn(c.b, owner[c.a]!) : !mine(c.b) || isOwn(c.a, owner[c.b]!));
  const { left: met, tree } = settle(pos, idx, (now) => crossings(pos, idx, (t) => t < n, Infinity, now).filter(ours), slight, (v) => v >= base / 3, rounding / 2);
  if (!met.length) made.points.set(pos.subarray(base));
  for (const c of met) for (const [t, o] of [[c.a, c.b], [c.b, c.a]] as const) if (mine(t)) {
    const i = owner[t]!;
    found[i]!.add(isOwn(o, i) ? 'tangled' : texts[i]!.raised ? 'hits' : 'through');
  } else if (!mine(o)) { const near = [...round.keys()].filter((i) => round[i]!.has(parent(t))); for (const i of near.length ? near : round.keys()) if (round[i]!.size) found[i]!.add('tangled'); }

  const P = (v: number): Vec3 => [pos[3 * v]!, pos[3 * v + 1]!, pos[3 * v + 2]!], corner = (t: number): Tri => [P(idx[3 * t]!), P(idx[3 * t + 1]!), P(idx[3 * t + 2]!)], looks = facings(pos, idx, corner);
  // A small body or hollow that lies whole within a letter crosses nothing: one corner of each is looked at.
  const pieces = piecesOf(s, olds);
  texts.forEach((t, i) => {
    const own = [...kind.keys()].filter((f) => owner[f] === i);
    if (!own.length || found[i]!.has('through') || found[i]!.has('hits')) return;
    const cover = cut.faces.filter((f) => f.kind === LETTER && f.text === i).flatMap((f) => [f.a, f.b, f.c]).flatMap((v) => [spot(v), spot(cut.lifted.get(v)!.under)]), low = [0, 1, 2].map((d) => cover.reduce((a, q) => Math.min(a, q[d]!), Infinity)), high = [0, 1, 2].map((d) => cover.reduce((a, q) => Math.max(a, q[d]!), -Infinity));
    const inside = pieces.map(P).filter((q) => q.every((v, d) => v > low[d]! && v < high[d]!));
    if (inside.length) {
      const shell = letterSolid(cut.faces.filter((f) => f.kind === LETTER && f.text === i), (v, far) => (far ? spot(v) : spot(cut.lifted.get(v)!.under)), t.raised), whole = new TriTree(shell.positions, shell.indices);
      if (inside.some((q) => { let met = 0; whole.ray(q, [0.5773, 0.5211, 0.6286], () => { met++; }); return met % 2 === 1; })) return void found[i]!.add(t.raised ? 'hits' : 'through');
    }
    if (t.raised) {
      // Something that lies against a letter passes through nothing, and is one with it when it is printed.
      if (own.some((f) => { const n = looks(f); return !!n && touches(tree, corner, looks, corner(f), n, rounding / 4, (o) => isOwn(o, i)); })) return void found[i]!.add('hits');
      // Close to something that is not the skin it stands on.
      const old = new TriTree(s.positions, Uint32Array.from(near.slice(3 * n).concat(...Array.from(made.drop, (q) => [x[3 * q]!, x[3 * q + 1]!, x[3 * q + 2]!])))), tops = [...new Set(own.filter((f) => kind[f] === LETTER).flatMap((f) => [...made.faces.subarray(3 * f, 3 * f + 3)]))], step = Math.max(1, Math.floor(tops.length / 1500)), marks = tops.filter((_, k) => k % step === 0);
      if (marks.filter((v) => old.nearest(...P(v), t.depthMm) < 0.6 * t.depthMm).length > sizes.coveredShare * marks.length) found[i]!.add('covered');
      return;
    }
    const least = sizes.leastWallMm - rounding, others = [...kind.keys()].filter((f) => owner[f]! >= 0 && owner[f] !== i && !texts[owner[f]!]!.raised), beside = others.length ? new TriTree(pos, Uint32Array.from(others.flatMap((f) => [...made.faces.subarray(3 * f, 3 * f + 3)]))) : null, besideAt = (k: number): Tri => corner(others[k]!);
    for (const f of own) {
      const c = corner(f), out = looks(f), floor = kind[f] === LETTER;
      if (!out) continue;
      if (floor) {
        // Once it is known to be thin somewhere, only a place where it comes out matters.
        const left = wallBehind(tree, corner, looks, c, out, found[i]!.has('thin') ? 2 * TOUCH_MM : least, 0.1, (o) => o === f || (o < n && owner[o] === i && kind[o] === WALL));
        if (left <= TOUCH_MM) found[i]!.add('through'); else if (left < least) found[i]!.add('thin');
      } else if (!found[i]!.has('edge') && wallBehind(tree, corner, looks, c, out, least, 0.7, (o) => mine(o) || (!!maps[i]?.even && isOwn(o, i)) || [0, 1, 2].some((k) => [0, 1, 2].some((q) => idx[3 * f + k] === idx[3 * o + q]))) < least) found[i]!.add('edge');
      if (beside && !found[i]!.has('thin') && wallBetween(beside, besideAt, c, least)) found[i]!.add('thin');
    }
    const sides = cut.faces.flatMap((f) => (f.text === i && f.seat ? [{ a: spot(f.a), b: spot(f.b), deepA: spot(f.seat.lifted), deepB: spot(f.c), seat: f.seat }] : []));
    if (!found[i]!.has('edge') && closeToEdge(sides, tree, corner, looks, least, (o) => mine(o) || (!!maps[i]?.even && isOwn(o, i)))) found[i]!.add('edge');
    const rings = ringsOf(t);
    if (rings.some((r) => ringArea(r) < 0 && !circleFits(r, least)) || thinBetween(sides, rings.map((r) => ({ round: r.reduce((a, p, k) => a + Math.hypot(r[(k + 1) % r.length]![0] - p[0], r[(k + 1) % r.length]![1] - p[1]), 0), edges: r.length, island: ringArea(r) < 0 })), least)) found[i]!.add('between');
    // A thin rim beside a letter is worth a word only where the text is made at all. The flanks of the pleats it stands in are not one.
    if (found[i]!.has('thin') || found[i]!.has('through')) for (const p of ['edge', 'between'] as const) found[i]!.delete(p);
  });
  // Too thin between two texts is so for both, whichever of them was looked at more closely.
  return found.flatMap((f, text) => [...f].map((problem) => ({ text, problem })));
}
/** One corner of every connected piece of some triangles of the model. */
function piecesOf(s: TextSurface, list: readonly number[]): number[] {
  const up = new Map<number, number>(), top = (v: number): number => { let r = v; while (up.get(r)! !== r) r = up.get(r)!; while (up.get(v)! !== r) { const o = up.get(v)!; up.set(v, r); v = o; } return r; };
  for (const t of list) {
    const c = cornersOfFace(s, t);
    for (const v of c) if (!up.has(v)) up.set(v, v);
    up.set(top(c[1]), top(c[0])); up.set(top(c[2]), top(c[0]));
  }
  return [...up.keys()].filter((v) => up.get(v) === v);
}

/**
 * All texts of a model at once, each on the model as it is without any text. Those with a problem of `TEXT_STOPS` are left out of the result,
 * and the problem says why.
 */
export function makeTexts(mesh: TriMesh | TextSurface, texts: readonly TextOn[], sizes: TextOnSizes, engine?: Engine): TextOnMade {
  const s = 'around' in mesh ? mesh : textSurface(mesh), problems: TextOnMade['problems'] = [], stops = (i: number): boolean => problems.some((p) => p.text === i && TEXT_STOPS.includes(p.problem));
  const say = (more: readonly TextOnMade['problems'][number][]): void => { for (const p of more) if (!problems.some((q) => q.text === p.text && q.problem === p.problem)) problems.push(p); };
  const without = (out: (i: number) => boolean): Laid => lay(s, texts.map((t, i) => (out(i) ? { ...t, regions: [] } : t)), sizes);
  let laid = lay(s, texts, sizes);
  say(laid.problems);
  const done = (made: Built['made']): TextOnMade => {
    const under = texts.map(() => new Map<number, number>());
    for (const f of laid.cut.faces) if (f.kind === LETTER) { const m = under[f.text]!; m.set(f.from, (m.get(f.from) ?? 0) + f.mm2!); }
    return { ...made, under, problems };
  };
  // Each time round at least one text more is left out, or it is done.
  for (;;) {
    if (laid.cut.faces.some((f) => f.text >= 0 && stops(f.text))) laid = without(stops);
    if (!laid.cut.faces.length) return { ...nothing(texts), problems };
    let built: Built = build(s, laid, texts);
    const said = judge(s, laid, built, texts, sizes), tangled = new Set(said.filter((p) => p.problem === 'tangled').map((p) => p.text)), first = said.filter((p) => p.problem !== 'tangled' && !(tangled.has(p.text) && !['hits', 'through'].includes(p.problem)));
    if (first.some((p) => TEXT_STOPS.includes(p.problem))) { say(first); continue; }
    if (!tangled.size) { say(first); return done(built.made); }
    // These are made as solids of their own, one after the other, on the model with the others.
    const solids = new Map<number, LetterSolid>([...tangled].map((i) => [i, letterSolid(laid.cut.faces.filter((f) => f.kind === LETTER && f.text === i), (v, far) => (far ? laid.spot(v) : laid.root(v)), texts[i]!.raised)]));
    built = build(s, without((i) => stops(i) || tangled.has(i)), texts);
    const failed: number[] = [];
    for (const [i, solid] of solids) { const next = engine ? withLetterSolid(engine, s, built, i, solid, texts[i]!.raised) : null; if (next) built = next; else failed.push(i); }
    const last = failed.length ? failed.map((text) => ({ text, problem: 'tangled' as const })) : judge(s, laid, built, texts, sizes);
    say(last);
    if (!last.some((p) => TEXT_STOPS.includes(p.problem))) return done(built.made);
  }
}

/** One text as it would come out, for looking at while it is typed or moved: the letters alone, a line round it, and what is wrong with the place. */
export function showText(s: TextSurface, text: TextOn, sizes: TextOnSizes): TextShown {
  const { cut, spot, maps, problems } = lay(s, [text], sizes), map = maps[0], positions: number[] = [], indices: number[] = [], number = new Map<number, number>();
  // A sunken letter would lie under the skin that is still there: its shape is shown just above it.
  const above = (v: number): Vec3 => { const l = cut.lifted.get(v); if (!l || text.raised) return spot(v); const a = spot(l.under), u = unit(sub(a, spot(v))); return [a[0] + 0.03 * u[0], a[1] + 0.03 * u[1], a[2] + 0.03 * u[2]]; };
  for (const f of cut.faces) if (f.kind === LETTER || (f.kind === WALL && text.raised)) for (const v of [f.a, f.b, f.c]) {
    let k = number.get(v);
    if (k === undefined) { number.set(v, k = number.size); positions.push(...above(v)); }
    indices.push(k);
  }
  const rings = ringsOf(text), frame = map && rings.length ? frameOf(s, map, boxOf(rings), text.raised ? text.depthMm : 0) : { frame: new Float32Array(0), corners: [0, 0, 0, 0] as [number, number, number, number] };
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), ...frame, problems: problems.map((p) => p.problem) };
}

/** A line round the text, a little outside it, on the surface. Where there is no surface it goes straight on. */
function frameOf(s: TextSurface, map: FlatMap, box: FlatBox, lift: number): Pick<TextShown, 'frame' | 'corners'> {
  const pad = 0.08 * (box.max[1] - box.min[1]) + 0.4, [x0, y0, x1, y1] = [box.min[0] - pad, box.min[1] - pad, box.max[0] + pad, box.max[1] + pad], ring: Vec2[] = [], corners: number[] = [];
  const ends: Vec2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  ends.forEach((a, i) => {
    const b = ends[(i + 1) % 4]!, n = Math.max(2, Math.min(32, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5)));
    corners.push(ring.length);
    for (let k = 0; k < n; k++) ring.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  const found: (Vec3 | null)[] = ring.map(() => null), p = s.positions;
  map.points.forEach((v, i) => { s.slot[v] = i; });
  for (const t of map.faces) {
    const c = cornersOfFace(s, t), q = c.map((v): Vec2 => [map.uv[2 * s.slot[v]!]!, map.uv[2 * s.slot[v]! + 1]!]), lo = [Math.min(q[0]![0], q[1]![0], q[2]![0]), Math.min(q[0]![1], q[1]![1], q[2]![1])], hi = [Math.max(q[0]![0], q[1]![0], q[2]![0]), Math.max(q[0]![1], q[1]![1], q[2]![1])];
    if (lo[0]! > x1 || hi[0]! < x0 || lo[1]! > y1 || hi[1]! < y0) continue;
    ring.forEach(([x, y], i) => {
      if (found[i] || x < lo[0]! || x > hi[0]! || y < lo[1]! || y > hi[1]!) return;
      const w = weightsOn([x, y, 0], [q[0]![0], q[0]![1], 0], [q[1]![0], q[1]![1], 0], [q[2]![0], q[2]![1], 0]);
      if (!w || w.some((v) => v < -1e-9)) return;
      const n = unit(faceNormal(s, t)), [a, b, d] = c.map((v) => pointAt(p, v)) as [Vec3, Vec3, Vec3], up = lift + 0.05;
      found[i] = [0, 1, 2].map((k) => w[0] * a[k]! + w[1] * b[k]! + w[2] * d[k]! + up * n[k]!) as Vec3;
    });
  }
  for (const v of map.points) s.slot[v] = -1;
  const kept: Vec3[] = [], where: number[] = [];
  found.forEach((f, i) => { where[i] = Math.max(0, f ? kept.length : kept.length - 1); if (f) kept.push(f); });
  return { frame: Float32Array.from(kept.flat()), corners: corners.map((i) => where[i]!) as [number, number, number, number] };
}

/** Which text of a model a point on its surface belongs to: the one whose letters, or the room between them, it is on. -1 for none. */
export function textAt(s: TextSurface, texts: readonly TextOn[], at: Vec3, sizes: TextOnSizes): number {
  for (const [i, t] of texts.entries()) {
    const rings = ringsOf(t);
    if (!rings.length) continue;
    const box = boxOf(rings), far = Math.hypot(Math.max(-box.min[0], box.max[0]), Math.max(-box.min[1], box.max[1])) + t.depthMm + t.letterMm;
    if (Math.hypot(...sub(at, t.point)) > far) continue;
    const { face, distance } = faceAt(s, at, t.normal), map = distance < t.depthMm + 2 * Math.max(sizes.foldMm, sizes.foldShare * t.letterMm) ? flatMap(s, t, box, mapSizes(t, sizes)) : null, k = map ? map.faces.indexOf(face) : -1;
    if (!map || k < 0) continue;
    const c = cornersOfFace(s, face), w = weightsOn(at, pointAt(s.positions, c[0]), pointAt(s.positions, c[1]), pointAt(s.positions, c[2]));
    if (!w) continue;
    map.points.forEach((v, j) => { s.slot[v] = j; });
    const uv = [0, 1].map((d) => c.reduce((sum, v, j) => sum + w[j]! * map.uv[2 * s.slot[v]! + d]!, 0)) as [number, number];
    for (const v of map.points) s.slot[v] = -1;
    const pad = 0.4;
    if (within(uv, [[box.min[0] - pad, box.min[1] - pad], [box.max[0] + pad, box.min[1] - pad], [box.max[0] + pad, box.max[1] + pad], [box.min[0] - pad, box.max[1] + pad]])) return i;
  }
  return -1;
}

/** The turn that makes the text's own up look most like `up` (both in the model's coordinates), to the nearest 15 degrees. */
export function turnFor(normal: Vec3, up: Vec3): number {
  const { x, y } = textFrame({ normal, turnDeg: 0 }), a = Math.atan2(-dot(up, x), dot(up, y)) / DEG;
  return Math.round(a / 15) * 15 || 0;
}

/** The whole model with its texts: the triangles that went are replaced where they stood, and the rest are added at the end. */
export function withTexts(mesh: TriMesh, made: Pick<TextOnMade, 'drop' | 'points' | 'faces'>): TriMesh {
  const positions = new Float32Array(mesh.positions.length + made.points.length), indices = new Uint32Array(mesh.indices.length + made.faces.length - 3 * made.drop.length), n = made.drop.length;
  positions.set(mesh.positions); positions.set(made.points, mesh.positions.length);
  indices.set(mesh.indices);
  for (let i = 0; i < n; i++) indices.set(made.faces.subarray(3 * i, 3 * i + 3), 3 * made.drop[i]!);
  indices.set(made.faces.subarray(3 * n), mesh.indices.length);
  return { positions, indices };
}

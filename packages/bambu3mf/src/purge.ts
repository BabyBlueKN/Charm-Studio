/**
 * A purge piece for a part that changes filament while it prints alone on its turn ("by object"): Bambu Studio drops its prime tower then, so
 * the first plastic after a change goes into the part. The piece is a column of the same object that is printed first after every change.
 *
 * Where it stands decides that. Bambu Studio counts every separate area of a layer at one point of its outline, joins the two nearest ends again
 * and again until one chain is left, and starts at the end that was joined last; of two areas alone it starts with the one further back.
 * So the piece stands further from the part than the longest step within the part, and where the part is one area, all of it stands behind that
 * area: which point of an outline counts is not known.
 * Read from its public source, then checked by slicing (tools/bambu/purge-piece-test.ts); its code is not used here.
 */
import { meshVolume, pieceForm, plugMesh, stripMesh, type PieceShape, type PieceShapeRules } from './pieceShape';
import { isUseful, usefulPiece } from './usefulPiece';
import type { Config, Mesh, PartInput } from './writer';

export interface PurgeRules {
  /** The least of each filament that goes into the piece after a change, mm³. */
  volumeMm3: number;
  /** Depth of the column, mm; its width follows from the volume. */
  deepMm: number;
  /** A piece is at most this many times higher than wide. */
  slender: number;
  /** Least room to the part, mm. */
  roomMm: number;
  /** How much further than the longest step within the part, and how far behind the part when it stands beside it. */
  beyondMm: number;
  /** Layers above and below a painted area that may be printed in its colour too. */
  spreadLayers: number;
  /** A painted face flatter than this keeps its colour through the solid layers below it, or above it when it faces down, degrees. */
  flatDeg: number;
  /** Those solid layers. */
  shells: { top: number; bottom: number };
  /** The first layers reach this much further out on every side. */
  foot: { layers: number; wideMm: number };
  /** Settings of the places that take the first plastic, and of those that only carry one above. */
  full: Config;
  carry: Config;
  /** What it is; without, a plain block. */
  shape?: PieceShape;
  shapes: PieceShapeRules;
}
type Point = [number, number];
export interface PurgePiece {
  parts: PartInput[];
  /** Its outline on the plate, in the part's frame. */
  x0: number; y0: number; x1: number; y1: number;
  topMm: number;
  /** Changes of filament it is there for: one for each further filament of a layer. */
  changes: number;
  /** Its front left corner without the foot, and where that corner may be moved to. */
  at: Point;
  zones: PieceZones;
  /** Without the foot. */
  size: [number, number, number];
  /** What it became: a block too where the shape that was asked for would be too low or too large. */
  shape: PieceShape;
  /** Plastic in the places that take the first plastic, and in the others, mm³. */
  mm3: { full: number; carry: number };
}
/**
 * Where the front left corner of a piece may stand so that it is still printed first after every change: behind the part, or beside it. All of
 * them are open to the side away from the part.
 */
export interface PieceZones { /** Anywhere from here to the back. */ behindY: number; /** Beside it: from here to the back, and ... */ besideY: number; /** ... from here to the left, or ... */ leftX: number; /** ... from here to the right. */ rightX: number }
/** The nearest place to `p` where a piece may stand. */
export function pieceSpot([x, y]: Point, z: PieceZones): Point {
  const near = (to: Point): [Point, number] => [to, Math.hypot(to[0] - x, to[1] - y)];
  return [near([x, Math.max(y, z.behindY)]), near([Math.min(x, z.leftX), Math.max(y, z.besideY)]), near([Math.max(x, z.rightX), Math.max(y, z.besideY)])].sort((a, b) => a[1] - b[1])[0]![0];
}

/** The longest step when the two nearest ends are joined again and again until one chain is left. */
export function longestStep(points: readonly Point[]): number {
  const n = points.length, deg = new Uint8Array(n), of = Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => { while (of[i] !== i) i = of[i] = of[of[i]!]!; return i; };
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([Math.hypot(points[i]![0] - points[j]![0], points[i]![1] - points[j]![1]), i, j]);
  let most = 0, left = n - 1;
  for (const [d, i, j] of pairs.sort((a, b) => a[0] - b[0])) {
    if (!left) break;
    if (deg[i]! > 1 || deg[j]! > 1 || root(i) === root(j)) continue;
    of[root(i)] = root(j);
    deg[i]!++;
    deg[j]!++;
    most = d;
    left--;
  }
  return most;
}

/** Which point of an outline is counted is not known, so each of these is tried, the same one for all outlines of a layer. */
const SPOTS: readonly Point[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** Outlines smaller than this are not printed, mm². */
const LEAST_MM2 = 0.1;
const MOST_AREAS = 200;

/** The separate areas of a cut at height `z`: for each, its outermost point towards each of `SPOTS`. Holes are not counted. */
function areasAt(z: number, p: ArrayLike<number>, t: ArrayLike<number>, triangles: readonly number[]): Point[][] {
  const at = new Map<string, number>(), xy: number[] = [], next = new Map<number, number>();
  const cross = (a: number, b: number): number => {
    const lo = Math.min(a, b), hi = Math.max(a, b), key = `${lo} ${hi}`, had = at.get(key);
    if (had !== undefined) return had;
    const za = p[3 * lo + 2]!, f = (z - za) / (p[3 * hi + 2]! - za), k = xy.length / 2;
    xy.push(p[3 * lo]! + f * (p[3 * hi]! - p[3 * lo]!), p[3 * lo + 1]! + f * (p[3 * hi + 1]! - p[3 * lo + 1]!));
    at.set(key, k);
    return k;
  };
  for (const q of triangles) {
    const v = [t[3 * q]!, t[3 * q + 1]!, t[3 * q + 2]!], up = v.map((i) => p[3 * i + 2]! > z);
    if (up[0] === up[1] && up[1] === up[2]) continue;
    // One corner is alone on its side; the solid lies to the left of the way from one crossing to the other.
    const k = up[0] === up[1] ? 2 : up[1] === up[2] ? 0 : 1, a = cross(v[k]!, v[(k + 1) % 3]!), b = cross(v[k]!, v[(k + 2) % 3]!);
    if (up[k]) next.set(a, b); else next.set(b, a);
  }
  const out: Point[][] = [], seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    let twice = 0;
    const far = SPOTS.map(() => -Infinity), spots = SPOTS.map((): Point => [0, 0]);
    for (let i: number | undefined = start; i !== undefined && !seen.has(i);) {
      seen.add(i);
      const x = xy[2 * i]!, y = xy[2 * i + 1]!, n = next.get(i);
      if (n !== undefined) twice += x * xy[2 * n + 1]! - xy[2 * n]! * y;
      SPOTS.forEach(([sx, sy], s) => {
        const d = sx * x + sy * y;
        if (d > far[s]!) [far[s], spots[s]] = [d, [x, y]];
      });
      i = n;
    }
    if (twice / 2 > LEAST_MM2) out.push(spots);
  }
  return out;
}

export const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Mesh => ({
  positions: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});

/** Layers of one height, or with the tops that are given. Numbers of layers are counted from 0, borders from the plate. */
export function layersOf(of: number | readonly number[], topMm: number) {
  if (typeof of === 'number') {
    const count = Math.max(1, Math.round(topMm / of));
    // What ends on the border of two layers belongs to the lower one.
    return { count, least: of, border: (k: number) => k * of, middle: (k: number) => (k + 0.5) * of, below: (z: number) => Math.ceil(z / of - 1e-6) - 1, above: (z: number) => Math.floor(z / of + 1e-6) };
  }
  const border = (k: number): number => (k ? of[k - 1]! : 0);
  /** Borders at or below `z`, the plate not counted. */
  const upTo = (z: number): number => { let a = 0, b = of.length; while (a < b) { const m = (a + b) >> 1; if (of[m]! <= z) a = m + 1; else b = m; } return a; };
  return { count: of.length, least: Math.min(...of.map((z, k) => z - border(k))), border, middle: (k: number) => (border(k) + border(k + 1)) / 2, below: (z: number) => upTo(z - 1e-6), above: (z: number) => upTo(z + 1e-6) };
}

/**
 * The purge piece for a part that stands on z = 0, or null when it never changes filament. `layerMm`: the layer height it is printed with, or the top of every layer.
 * Every filament of a layer has a place of its own in the piece, and only on layers where the part uses it too, so the piece adds no change.
 * `wish`: where its corner should stand; it goes to the nearest place that is right. `beside`: what stands beside the part and is printed with it.
 */
export function purgePiece(part: Mesh & { filament: number }, layerMm: number | readonly number[], r: PurgeRules, wish?: readonly [number, number], beside?: Mesh): PurgePiece | null {
  const { paint } = part, n = part.indices.length / 3, own = part.positions.length, both = beside && { p: [...Array.from(part.positions), ...Array.from(beside.positions)], t: [...Array.from(part.indices), ...Array.from(beside.indices, (i) => i + own / 3)] }, p = both?.p ?? part.positions, t = both?.t ?? part.indices;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, top = 0;
  for (let i = 0; i < p.length; i += 3) {
    x0 = Math.min(x0, p[i]!); x1 = Math.max(x1, p[i]!);
    y0 = Math.min(y0, p[i + 1]!); y1 = Math.max(y1, p[i + 1]!);
    top = Math.max(top, p[i + 2]!);
  }
  const L = layersOf(layerMm, top), layers = L.count, uses = Array.from({ length: layers }, () => new Set<number>()), crossing: number[][] = Array.from({ length: layers }, () => []), flat = Math.cos((r.flatDeg * Math.PI) / 180);
  for (let q = 0; q < n; q++) {
    const z = [0, 1, 2].map((k) => p[3 * t[3 * q + k]! + 2]!), lo = Math.min(...z), hi = Math.max(...z), f = paint?.[q] || part.filament;
    const b = Math.min(layers - 1, Math.max(0, L.below(hi))), a = Math.min(b, Math.max(0, L.above(lo)));
    for (let k = a; k <= b; k++) crossing[k]!.push(q);
    const u = [0, 1, 2].map((k) => p[3 * t[3 * q + 1]! + k]! - p[3 * t[3 * q]! + k]!), v = [0, 1, 2].map((k) => p[3 * t[3 * q + 2]! + k]! - p[3 * t[3 * q]! + k]!);
    const up = u[0]! * v[1]! - u[1]! * v[0]!, long = Math.hypot(up, u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!) || 1;
    const below = up / long > flat ? r.shells.top : r.spreadLayers, above = -up / long > flat ? r.shells.bottom : r.spreadLayers;
    for (let k = Math.max(0, a - below); k <= Math.min(layers - 1, b + above); k++) uses[k]!.add(f);
  }
  // It brings no filament that its part does not print there, but it is an area of its own.
  for (let q = n; q < t.length / 3; q++) { const z = [0, 1, 2].map((k) => p[3 * t[3 * q + k]! + 2]!); for (let k = Math.max(0, L.above(Math.min(...z))); k <= Math.min(layers - 1, L.below(Math.max(...z))); k++) crossing[k]!.push(q); }
  let last = -1, changes = 0;
  uses.forEach((s, k) => { if (s.size > 1) { last = k; changes += s.size - 1; } });
  if (last < 0) return null;
  // The last of those layers may end in another filament than the layer above is printed with: that is one more change, so the piece goes on for a layer. In a piece that is kept, the same goes for a layer of one filament further down.
  const beyond = uses[last + 1]?.size === 1 ? ++last : -1, ended = (k: number): boolean => isUseful(r.shape) && k > 0 && [...uses[k - 1]!].some((f) => !uses[k]!.has(f)), takes = (k: number): boolean => uses[k]!.size > 1 || k === beyond || ended(k);

  // How far it must stand behind the part, or beside it, for every layer with a change.
  let back = y1 + r.roomMm, left = x0 - r.roomMm, right = x1 + r.roomMm, front = -Infinity;
  for (let k = 0; k <= last; k++) {
    if (!takes(k)) continue;
    const areas = areasAt(L.middle(k), p, t, crossing[k]!);
    if (areas.length === 1) front = Math.max(front, areas[0]![2]![1]);
    if (areas.length < 2 || areas.length > MOST_AREAS) continue;
    const step = Math.max(...SPOTS.map((_, s) => longestStep(areas.map((a) => a[s]!)))) + r.beyondMm;
    back = Math.max(back, Math.max(...areas.map((a) => a[2]![1])) + step);
    right = Math.max(right, Math.max(...areas.map((a) => a[0]![0])) + step);
    left = Math.min(left, Math.min(...areas.map((a) => a[1]![0])) - step);
  }

  // A place for every filament: it keeps its place while it is in use, and a place that is free again can be taken by another.
  const place: (number | null)[] = [], cells: { c: number; from: number; to: number; filament: number; full: boolean }[] = [], open = new Map<number, (typeof cells)[number]>();
  const held: (number | null)[][] = [];
  for (let k = 0; k <= last; k++) {
    const now = uses[k]!;
    place.forEach((f, c) => { if (f !== null && !now.has(f)) place[c] = null; });
    for (const f of [...now].sort((a, b) => a - b)) if (!place.includes(f)) {
      const free = place.indexOf(null);
      if (free < 0) place.push(f); else place[free] = f;
    }
    held.push([...place]);
  }
  const count = place.length, tops = Array.from({ length: count }, (_, c) => held.reduce((m, h, k) => (h[c] != null && takes(k) ? k : m), -1));
  // The highest side by side: a gap above a lower one would make two areas of the piece, and the part would be joined last.
  const across = tops.map((_, c) => c).sort((a, b) => tops[b]! - tops[a]! || a - b);
  for (let k = 0; k <= last; k++) for (let c = 0; c < count; c++) {
    if (k > tops[c]!) continue;
    // Without a change on this layer, and in a place nobody uses, it only carries what comes above.
    const f = held[k]![c] ?? null, full = f !== null && takes(k), filament = f ?? [...uses[k]!].find((v) => v === open.get(c)?.filament) ?? [...uses[k]!][0] ?? part.filament, was = open.get(c);
    if (was && was.to === k && was.filament === filament && was.full === full) was.to = k + 1;
    else {
      const cell = { c, from: k, to: k + 1, filament, full };
      cells.push(cell);
      open.set(c, cell);
    }
  }

  // Never so thin that a tall one tips over.
  const useful = isUseful(r.shape) ? usefulPiece(r.shape, { uses: uses.slice(0, last + 1).map((u) => [...u].sort((a, b) => a - b)), takes, border: L.border, settings: r.full }, r.shapes.useful) : null;
  const topMm = useful?.topMm ?? L.border(last + 1), form = r.shape && r.shape !== 'block' && !isUseful(r.shape) ? pieceForm(r.shape, count, r.volumeMm3 / L.least, topMm, r.shapes) : null;
  const wide = Math.max(r.volumeMm3 / L.least / r.deepMm, topMm / r.slender / count), width = useful?.wide ?? form?.wide ?? count * wide, deep = useful?.deep ?? form?.deep ?? r.deepMm, mid = (x0 + x1) / 2, end = Math.max(y1 + r.beyondMm, front + r.beyondMm + deep);
  // A rim around the first layers, in a filament the part uses there too.
  const F = useful || (form && !form.foot) ? 0 : r.foot.wideMm, flatBase = (count: number): { from: number; to: number; filament: number }[] => {
    const base: { from: number; to: number; filament: number }[] = [];
    for (let k = 0; k < Math.min(count, last + 1); k++) {
      const was = base.at(-1), filament = was && uses[k]!.has(was.filament) ? was.filament : uses[k]!.has(part.filament) ? part.filament : [...uses[k]!][0]!;
      if (was?.filament === filament) was.to = k + 1; else base.push({ from: k, to: k + 1, filament });
    }
    return base;
  }, base = F ? flatBase(r.foot.layers) : [], floor = form?.floorMm ? flatBase(L.below(form.floorMm) + 1) : [];
  // Behind the part or beside it, whichever keeps the two smaller together.
  const ways = [
    { x: mid - width / 2, y: back, w: Math.max(x1 - x0, width), d: back + deep - y0 },
    { x: left - width, y: end - deep, w: x1 - left + width, d: end - Math.min(y0, end - deep) },
    { x: right, y: end - deep, w: right + width - x0, d: end - Math.min(y0, end - deep) },
  ].sort((a, b) => a.w * a.d - b.w * b.d), zones: PieceZones = { behindY: back, besideY: end - deep, leftX: left - width, rightX: right }, spot = wish ? pieceSpot([wish[0], wish[1]], zones) : [ways[0]!.x, ways[0]!.y] as Point, at = { x: spot[0], y: spot[1] };
  const ring = (from: number, to: number): Mesh[] => [[-F, -F, width + F, 0], [-F, deep, width + F, deep + F], [-F, 0, 0, deep], [width, 0, width + F, deep]]
    .map(([a, b, c, d]) => box(at.x + a!, at.y + b!, L.border(from), at.x + c!, at.y + d!, L.border(to)));
  // The place that goes up furthest is the outermost strip, so what is left of a piece above the others is still one area.
  const placeMesh = (c: number, from: number, to: number): Mesh => { const i = across.indexOf(c); return form ? stripMesh(form.band, ...form.strips[i]!, L.border(from), L.border(to), [at.x, at.y]) : box(at.x + i * wide, at.y, L.border(from), at.x + (i + 1) * wide, at.y + deep, L.border(to)); };
  const parts = useful ? useful.parts.map((e): PartInput => ({ ...e, mesh: { ...e.mesh, positions: Array.from(e.mesh.positions, (v, i) => v + [at.x, at.y, 0][i % 3]!) } })) : [
    ...base.flatMap((b) => ring(b.from, b.to).map((mesh): PartInput => ({ name: 'Purge piece', filament: b.filament, settings: r.carry, mesh }))),
    ...floor.map((b): PartInput => ({ name: 'Purge piece', filament: b.filament, settings: r.carry, mesh: plugMesh(form!.band, form!.strips.at(-1)![0], L.border(b.from), L.border(b.to), [at.x, at.y]) })),
    ...cells.map((c): PartInput => ({ name: 'Purge piece', filament: c.filament, settings: c.full ? r.full : r.carry, mesh: placeMesh(c.c, c.from, c.to), ...(form && { strip: true }) })),
  ], mm3 = { full: 0, carry: 0 };
  if (useful) mm3.full = useful.mm3;
  else for (const e of parts) mm3[e.settings === r.full ? 'full' : 'carry'] += meshVolume(e.mesh);
  return { parts, x0: at.x - F, y0: at.y - F, x1: at.x + width + F, y1: at.y + deep + F, topMm, changes, at: spot, zones, size: [width, deep, topMm], shape: useful || form ? r.shape! : 'block', mm3 };
}

/* ------------------------------------------------------------------ plates printed one part after another */

/** What the print head needs around finished parts, from the printer's preset, mm. */
export interface HeadRoom { aroundMm: number; underRodMm: number; underLidMm: number }
export interface TurnPart { id: string; w: number; d: number; h: number }

/**
 * Parts on plates that are printed one after another, in the order given back. Between two parts the head needs `aroundMm`. The rod along x
 * passes over everything in the same row, so in a row only the one printed last may be higher than `underRodMm`; and only the last
 * of a plate may be higher than `underLidMm`. Null for a part that does not fit at all.
 */
export function inTurns(parts: readonly TurnPart[], wideMm: number, deepMm: number, room: HeadRoom): { id: string; plate: number; x: number; y: number }[] | null {
  const plates: { used: number; lid: boolean; rows: { deep: number; used: number; tall: boolean; parts: { p: TurnPart; x: number }[] }[] }[] = [], gap = room.aroundMm;
  if (parts.some((p) => p.w > wideMm || p.d > deepMm)) return null;
  for (const p of [...parts].sort((a, b) => b.d - a.d || b.h - a.h || (a.id < b.id ? -1 : 1))) {
    const tall = p.h > room.underRodMm + 1e-6, lid = p.h > room.underLidMm + 1e-6;
    let done = false;
    for (const plate of plates) {
      if (lid && plate.lid) continue;
      const row = plate.rows.find((r) => p.d <= r.deep && r.used + gap + p.w <= wideMm && !(tall && r.tall));
      if (row) {
        row.parts.push({ p, x: row.used + gap });
        row.used += gap + p.w;
        row.tall ||= tall;
      } else if (plate.used + gap + p.d <= deepMm) {
        plate.rows.push({ deep: p.d, used: p.w, tall, parts: [{ p, x: 0 }] });
        plate.used += gap + p.d;
      } else continue;
      plate.lid ||= lid;
      done = true;
      break;
    }
    if (!done) plates.push({ used: p.d, lid, rows: [{ deep: p.d, used: p.w, tall, parts: [{ p, x: 0 }] }] });
  }
  return plates.flatMap((plate, k) => {
    let y = (deepMm - plate.used) / 2;
    return plate.rows.flatMap((r) => {
      const at = y;
      y += r.deep + gap;
      return r.parts.map(({ p, x }) => ({ p, x: (wideMm - r.used) / 2 + x, y: at }));
    }).sort((a, b) => a.p.h - b.p.h).map(({ p, x, y }) => ({ id: p.id, plate: k, x, y }));
  });
}

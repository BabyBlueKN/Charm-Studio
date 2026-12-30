/**
 * What the first layer and our own support became when the plate was sliced, against how they were drawn (W-65, best print 3 and 4). Four times on one day the drawing was right and the slice
 * was not. Four things are told: a brim or foot that joins what should come apart, a brim that does not touch a small foot, support that ends lower than drawn, and support that is one with its part.
 * For `lookFor.ts`; sizes: `lookDrawnDefaults`. Only the loose brim has failed in a print; the others are worked out from the layers.
 */
import { LINE_KINDS, type LineKind, type SlicedPlate } from '@charm-studio/bambu3mf/layers';
import { readBelow, type Drawn } from '@charm-studio/bambu3mf/below-read';
import { boundsOf, gridOf, sectionAt } from '@charm-studio/bambu3mf/hold';
import type { lookDrawnDefaults } from '@charm-studio/defaults';
import type { Fault, LookPart, Place } from './lookFor';

export type DrawnSizes = { readonly [K in keyof typeof lookDrawnDefaults]: number };
type Named = NonNullable<Fault['part']>;
type Solid = Pick<LookPart, 'positions' | 'indices'>;
const at = (k: LineKind): number => LINE_KINDS.indexOf(k), BRIM = at('brim'), OUTER = at('outer-wall'), SOFT = new Set([at('support'), at('support-top')]), BESIDE = new Set([at('tower'), at('piece'), at('other')]);

/** How far two lines are from each other, 0 where they cross. Four numbers for each, from `a` and `b` on. */
function between(xy: ArrayLike<number>, a: number, b: number): number {
  const [ax, ay, bx, by] = [xy[a]!, xy[a + 1]!, xy[a + 2]!, xy[a + 3]!], [cx, cy, dx, dy] = [xy[b]!, xy[b + 1]!, xy[b + 2]!, xy[b + 3]!], side = (px: number, py: number, qx: number, qy: number, x: number, y: number): number => (qx - px) * (y - py) - (qy - py) * (x - px);
  if (side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0) return 0;
  return Math.min(toLine(ax, ay, cx, cy, dx, dy), toLine(bx, by, cx, cy, dx, dy), toLine(cx, cy, ax, ay, bx, by), toLine(dx, dy, ax, ay, bx, by));
}
/** The end of one of two lines that is nearest to the other: about where they touch. */
function nearest(xy: ArrayLike<number>, a: number, b: number): [number, number] {
  const ends = [[a, b], [a + 2, b], [b, a], [b + 2, a]].map(([e, l]) => ({ x: xy[e!]!, y: xy[e! + 1]!, mm: toLine(xy[e!]!, xy[e! + 1]!, xy[l!]!, xy[l! + 1]!, xy[l! + 2]!, xy[l! + 3]!) })), best = ends.reduce((m, e) => (e.mm < m.mm ? e : m));
  return [best.x, best.y];
}
function toLine(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
/** Lines by the squares they pass, to find those near a place. */
function nearby(xy: ArrayLike<number>, lines: readonly number[], cell: number): (x0: number, y0: number, x1: number, y1: number, each: (i: number) => void) => void {
  const map = new Map<number, number[]>(), key = (a: number, b: number): number => b * 100003 + a;
  for (const i of lines) {
    const x = xy[4 * i]!, y = xy[4 * i + 1]!, dx = xy[4 * i + 2]! - x, dy = xy[4 * i + 3]! - y, n = Math.max(1, Math.ceil((2 * Math.hypot(dx, dy)) / cell));
    let last = NaN;
    for (let k = 0; k <= n; k++) { const q = key(Math.floor((x + (k / n) * dx) / cell), Math.floor((y + (k / n) * dy) / cell)); if (q === last) continue; last = q; const l = map.get(q); if (l) l.push(i); else map.set(q, [i]); }
  }
  // One square more all round: a line may cut a corner between two of its steps.
  return (x0, y0, x1, y1, each) => { for (let b = Math.floor(y0 / cell) - 1; b <= Math.floor(y1 / cell) + 1; b++) for (let a = Math.floor(x0 / cell) - 1; a <= Math.floor(x1 / cell) + 1; a++) map.get(key(a, b))?.forEach(each); };
}

/** What a line of the first layer can belong to: a part, or the support of ours that part has. */
interface Body { /** Its number among the parts of the page, or -1 - the number in the file. */ of: number; own: boolean; part: Named | null; is: ((x: number, y: number) => boolean) | null }
/** Where a shape that lies `by` from the plate stands on it, seen from above. */
function standing({ positions, indices }: Solid, by: LookPart['by'], z: number, cellMm: number): (x: number, y: number) => boolean {
  const { lo, hi } = boundsOf([{ positions }]), g = gridOf(lo, hi, 2 * cellMm, cellMm), on = sectionAt([{ positions, indices }], z - by[2], g);
  // The walls lie on the outline: a square beside it counts too.
  return (x, y) => { const i = Math.floor((x - by[0] - g.x0) / g.cell), j = Math.floor((y - by[1] - g.y0) / g.cell); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (i + a >= 0 && j + b >= 0 && i + a < g.w && j + b < g.h && on[(j + b) * g.w + i + a]) return true; return false; };
}

/** Whether two shapes as drawn touch each other at a height over the plate. */
function sideBySide(q: Solid & Pick<LookPart, 'by'>, own: Solid & Pick<LookPart, 'by'>, z: number): boolean {
  const cell = 0.1, { lo, hi } = boundsOf([own]), by = own.by, g = gridOf(lo, hi, 2 * cell, cell), a = sectionAt([own], z - by[2], g), b = sectionAt([q], z - q.by[2], { ...g, x0: g.x0 + by[0] - q.by[0], y0: g.y0 + by[1] - q.by[1] });
  return a.some((on, i) => !!on && (!!b[i] || !!b[i - 1] || !!b[i + 1] || !!b[i - g.w] || !!b[i + g.w]));
}
/** Of the first layer. `who`: the part of the page of each part of the file, -1 for none; `called`: its name. */
export function firstLayerOf(p: SlicedPlate, parts: readonly LookPart[], who: readonly number[], called: (k: number) => Named | null, S: DrawnSizes): Fault[] {
  const { xy, kind, part, width } = p, lines: number[] = [];
  for (const l of p.layers) if (l.z - l.heightMm < 0.02) for (let i = l.from; i < l.to; i++) if (!BESIDE.has(kind[i]!)) lines.push(i);
  if (!lines.length) return [];
  /* What each line is of. */
  const bodies: Body[] = [], own = parts.map(() => -1), mine = parts.map((q, i) => {
    if (q.own) { own[i] = bodies.length; bodies.push({ of: i, own: true, part: { id: q.id, name: q.name }, is: standing(q.own, q.own.by, S.atMm, S.cellMm) }); }
    bodies.push({ of: i, own: false, part: { id: q.id, name: q.name }, is: standing(q, q.by, S.atMm, S.cellMm) });
    return bodies.length - 1;
  }), rest = new Map<number, number>(), body = new Map<number, number>(), known = new Set(who.filter((i) => i >= 0));
  for (const i of lines) {
    if (kind[i] === BRIM || SOFT.has(kind[i]!)) continue;
    const x = (xy[4 * i]! + xy[4 * i + 2]!) / 2, y = (xy[4 * i + 1]! + xy[4 * i + 3]!) / 2, k = part[i]!, first = who[k]!, is = (b: number | undefined): boolean => b !== undefined && b >= 0 && !!bodies[b]!.is?.(x, y);
    // The part itself goes before its support, as drawn shapes may overlap.
    let b = is(mine[first]) ? mine[first] : is(own[first]) ? own[first] : undefined;
    // Several of one colour are one object in the file.
    if (b === undefined) b = mine.find(is) ?? own.find(is);
    if (b === undefined && !known.has(first)) { if (!rest.has(k)) { rest.set(k, bodies.length); bodies.push({ of: -1 - k, own: false, part: called(k), is: null }); } b = rest.get(k); }
    if (b !== undefined) body.set(i, b);
  }
  const foot = new Float64Array(bodies.length);
  for (const [i, b] of body) foot[b]! += (Math.hypot(xy[4 * i + 2]! - xy[4 * i]!, xy[4 * i + 3]! - xy[4 * i + 1]!) * width[i]!) / 1000;
  return [...joinsOf(p, parts, lines, body, bodies, foot, S), ...looseOf(p, lines, body, bodies, foot, S)];
}

/** What is one piece in the first layer although it was drawn apart. */
function joinsOf({ xy, kind, width, layers }: SlicedPlate, parts: readonly LookPart[], lines: readonly number[], body: ReadonlyMap<number, number>, bodies: readonly Body[], foot: ArrayLike<number>, S: DrawnSizes): Fault[] {
  const up = new Map<number, number>(lines.map((i) => [i, i])), has = new Map<number, Set<number>>(lines.map((i) => [i, new Set(body.has(i) ? [body.get(i)!] : [])])), places = { parts: [] as Place[], own: [] as Place[] }, names = { parts: [] as Named[], own: [] as Named[] }, by = { parts: false, own: false };
  const root = (i: number): number => { let r = i; while (up.get(r) !== r) r = up.get(r)!; while (up.get(i) !== r) { const n = up.get(i)!; up.set(i, r); i = n; } return r; };
  const layer = Math.max(0, layers.findIndex((l) => l.z - l.heightMm < 0.02)), told = new Set<string>(), put = (list: Named[], q: Named | null): void => { if (q && !list.some((n) => n.id === q.id && n.name === q.name)) list.push(q); };
  // As drawn they stand in each other or side by side, such as a joined foot: then it is meant.
  // And a part that hardly stands by itself is held by the brim that joins it to its support.
  const meant = (of: number, brim: boolean): boolean => { const q = parts[of]; return !!q?.own && ((brim && bodies.every((b, k) => b.of !== of || b.own || foot[k]! <= S.smallFootMm2)) || sideBySide(q, q.own, S.atMm)); };
  const pass = (some: readonly number[], brim: boolean): void => {
    const near = nearby(xy, some, 0.8);
    for (const i of some) {
      const [x0, y0, x1, y1] = [xy[4 * i]!, xy[4 * i + 1]!, xy[4 * i + 2]!, xy[4 * i + 3]!], w = width[i]! / 1000;
      near(Math.min(x0, x1) - w, Math.min(y0, y1) - w, Math.max(x0, x1) + w, Math.max(y0, y1) + w, (j) => {
        if (j >= i || (brim && kind[i] !== BRIM && kind[j] !== BRIM)) return;
        const a = root(i), b = root(j);
        if (a === b || between(xy, 4 * i, 4 * j) > (width[i]! + width[j]!) / 2000 + S.touchMm) return;
        const A = has.get(a)!, B = has.get(b)!, at: Place['at'] = [...nearest(xy, 4 * i, 4 * j), layers[layer]!.z];
        for (const m of A) for (const n of B) {
          const [f, g] = [bodies[m]!, bodies[n]!], pair = `${Math.min(m, n)} ${Math.max(m, n)}`;
          if (m === n || told.has(pair)) continue;
          told.add(pair);
          // A part and its own support, or two parts; the support of one beside another part counts for the two parts.
          const what = f.of === g.of ? 'own' : 'parts';
          if (what === 'own' && meant(f.of, brim)) continue;
          put(names[what], f.part); put(names[what], g.part);
          by[what] ||= brim;
          if (!places[what].some((q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < 5)) places[what].push({ layer, at, mm: 5 });
        }
        up.set(a, b);
        for (const m of A) B.add(m);
      });
    }
  };
  // The slicer's own support breaks away: what only that joins comes apart. First without the brims, so that it can be said what joins them.
  const firm = lines.filter((i) => !SOFT.has(kind[i]!));
  pass(firm.filter((i) => kind[i] !== BRIM), false);
  pass(firm, true);
  return (['parts', 'own'] as const).flatMap((what): Fault[] => (places[what].length ? [{ kind: what === 'own' ? 'stuck-foot' : 'joined', part: names[what][0] ?? null, places: places[what].slice(0, 50), much: names[what].length, ...(names[what].length > 1 && { others: names[what].slice(1).map((n) => n.name) }), ...(by[what] && { ring: true }) }] : []));
}

/** Small feet with a brim that lies beside them without touching: on a real plate such parts came off. */
function looseOf({ xy, kind, width, layers }: SlicedPlate, lines: readonly number[], body: ReadonlyMap<number, number>, bodies: readonly Body[], foot: ArrayLike<number>, S: DrawnSizes): Fault[] {
  const brim = lines.filter((i) => kind[i] === BRIM);
  if (!brim.length) return [];
  const near = nearby(xy, brim, 0.5), round = bodies.map(() => ({ all: 0, by: 0, on: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }));
  for (const [i, b] of body) {
    const [x0, y0, x1, y1] = [xy[4 * i]!, xy[4 * i + 1]!, xy[4 * i + 2]!, xy[4 * i + 3]!], long = Math.hypot(x1 - x0, y1 - y0), r = round[b]!;
    if (kind[i] !== OUTER || bodies[b]!.own || foot[b]! > S.smallFootMm2) continue;
    for (let k = 0, n = Math.max(1, Math.ceil(long / 0.5)); k < n; k++) {
      const x = x0 + ((k + 0.5) / n) * (x1 - x0), y = y0 + ((k + 0.5) / n) * (y1 - y0), mm = long / n;
      let gap = Infinity;
      near(x - S.brimNearMm, y - S.brimNearMm, x + S.brimNearMm, y + S.brimNearMm, (j) => { gap = Math.min(gap, toLine(x, y, xy[4 * j]!, xy[4 * j + 1]!, xy[4 * j + 2]!, xy[4 * j + 3]!) - (width[i]! + width[j]!) / 2000); });
      r.all += mm;
      if (gap <= S.brimNearMm) r.by += mm;
      if (gap <= S.touchMm) r.on += mm;
      [r.x0, r.y0, r.x1, r.y1] = [Math.min(r.x0, x), Math.min(r.y0, y), Math.max(r.x1, x), Math.max(r.y1, y)];
    }
  }
  const loose = bodies.flatMap((b, k) => { const r = round[k]!; return r.all && r.by >= S.brimRound * r.all && r.on < S.brimOn * r.by ? [{ b, r, mm2: foot[k]! }] : []; }).sort((a, b) => a.mm2 - b.mm2);
  if (!loose.length) return [];
  const layer = Math.max(0, layers.findIndex((l) => l.z - l.heightMm < 0.02)), names = loose.flatMap(({ b }) => (b.part ? [b.part] : []));
  return [{ kind: 'loose', part: names[0] ?? null, much: loose[0]!.mm2, ...(names.length > 1 && { others: names.slice(1).map((n) => n.name) }), places: loose.slice(0, 50).map(({ r }) => ({ layer, at: [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0], mm: Math.max(1, Math.hypot(r.x1 - r.x0, r.y1 - r.y0) / 2) })) }];
}

/** The lowest face that looks down over each cell and is not below `from`, or the highest that looks up: how a shape was drawn, seen from above. */
function heights({ positions: v, indices: x }: Solid, by: LookPart['by'], g: Pick<Drawn, 'x0' | 'y0' | 'nx' | 'ny' | 'cellMm'>, down: boolean, from: (k: number) => number): Float32Array {
  const out = new Float32Array(g.nx * g.ny).fill(down ? Infinity : -1);
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [3 * x[t]!, 3 * x[t + 1]!, 3 * x[t + 2]!], ax = v[a]! + by[0], ay = v[a + 1]! + by[1], bx = v[b]! + by[0], by_ = v[b + 1]! + by[1], cx = v[c]! + by[0], cy = v[c + 1]! + by[1], area = (bx - ax) * (cy - ay) - (cx - ax) * (by_ - ay);
    if (down ? area >= -1e-12 : area <= 1e-12) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - g.x0) / g.cellMm)), i1 = Math.min(g.nx - 1, Math.floor((Math.max(ax, bx, cx) - g.x0) / g.cellMm)), j0 = Math.max(0, Math.ceil((Math.min(ay, by_, cy) - g.y0) / g.cellMm)), j1 = Math.min(g.ny - 1, Math.floor((Math.max(ay, by_, cy) - g.y0) / g.cellMm));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = g.x0 + i * g.cellMm, py = g.y0 + j * g.cellMm, u = ((bx - px) * (cy - py) - (cx - px) * (by_ - py)) / area, w = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
      if (u < -1e-9 || w < -1e-9 || u + w > 1 + 1e-9) continue;
      const z = u * v[a + 2]! + w * v[b + 2]! + (1 - u - w) * v[c + 2]! + by[2], k = j * g.nx + i;
      if (down ? z < out[k]! && z >= from(k) : z > out[k]!) out[k] = z;
    }
  }
  return out;
}
/** Our own support of each part, as it was drawn and as it is printed. */
export function ownSupportOf(p: SlicedPlate, parts: readonly LookPart[], S: DrawnSizes): Fault[] {
  const low: { q: LookPart; places: Place[]; mm2: number }[] = [], fused: typeof low = [];
  // Printed one after another, a height comes several times: each object has its own run of layers.
  const runs: number[][] = [];
  p.layers.forEach((l, k) => { if (!k || l.z < p.layers[k - 1]!.z - 0.001) runs.push([]); runs.at(-1)!.push(k); });
  for (const q of parts) {
    if (!q.own) continue;
    const { lo, hi } = boundsOf([q.own]), c = S.cellMm, x0 = lo[0]! + q.own.by[0] - c, y0 = lo[1]! + q.own.by[1] - c, g = { x0, y0, nx: Math.ceil((hi[0]! - lo[0]!) / c) + 3, ny: Math.ceil((hi[1]! - lo[1]!) / c) + 3, cellMm: c };
    const top = heights(q.own, q.own.by, g, false, () => 0), lowest = heights(q, q.by, g, true, (k) => top[k]! - S.intoMm);
    // Only where it carries: a rib beside the part, or the slope of a foot, may end where it likes.
    const room = (k: number): number => lowest[k]! - top[k]!, layerMm = p.set.layerMm, meant = Uint8Array.from(top, (_, k) => (room(k) < S.meantLayers * layerMm ? 1 : 0));
    // The run with the most lines over its support.
    const [x1, y1] = [x0 + g.nx * c, y0 + g.ny * c], inside = (run: readonly number[]): number => run.reduce((n, k) => { for (let i = p.layers[k]!.from; i < p.layers[k]!.to; i++) if (p.xy[4 * i]! > x0 && p.xy[4 * i]! < x1 && p.xy[4 * i + 1]! > y0 && p.xy[4 * i + 1]! < y1) n++; return n; }, 0);
    const mine = runs.length > 1 ? runs.map((run) => ({ run, n: inside(run) })).reduce((m, r) => (r.n > m.n ? r : m)).run : runs[0]!, layerAt = (z: number): number => mine.find((k) => p.layers[k]!.z >= z - 0.01) ?? mine.at(-1)!;
    const r = readBelow({ ...p, layers: mine.map((k) => p.layers[k]!) }, { ...g, top, lowest, meant }, { cellMm: S.readMm, heldMm: S.cellMm, leastMm2: S.placeMm2, layersBelow: 0, lowLayers: S.lowLayers });
    const place = (s: { x: number; y: number; z: number; mm2: number }): Place => ({ layer: layerAt(s.z), at: [s.x, s.y, s.z], mm: Math.max(2, Math.sqrt(s.mm2)) }), carries = (s: { x: number; y: number }): boolean => { const i = Math.round((s.x - x0) / c), j = Math.round((s.y - y0) / c); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const k = (j + b) * g.nx + i + a; if (i + a >= 0 && j + b >= 0 && i + a < g.nx && j + b < g.ny && top[k]! > 0 && room(k) <= S.carriesMm) return true; } return false; };
    for (const [list, spots] of [[low, r.lowAt.filter(carries)], [fused, r.fusedAt]] as const) if (spots.length) list.push({ q, places: spots.sort((a, b) => b.mm2 - a.mm2).map(place), mm2: spots.reduce((n, s) => n + s.mm2, 0) });
  }
  return ([['low-support', low], ['fused', fused]] as const).flatMap(([kind, list]): Fault[] => {
    if (!list.length) return [];
    list.sort((a, b) => b.mm2 - a.mm2);
    const [first, ...others] = list.map(({ q }) => q);
    return [{ kind, part: { id: first!.id, name: first!.name }, much: list.reduce((n, l) => n + l.mm2, 0), places: list.flatMap((l) => l.places).slice(0, 50), ...(others.length && { others: others.map((o) => o.name) }) }];
  });
}

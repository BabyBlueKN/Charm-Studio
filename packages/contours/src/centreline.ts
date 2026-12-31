import { bounds, difference, intersection, offset, normalize, strokePolylines, totalArea } from './clip';
import { rasterize } from './medial';
import { nearestOnPath, type Path } from './paths';
import type { Region, Vec2 } from './types';

export interface CentrelineOptions {
  /** Raster pitch in mm. Defaults to 0.02. */
  pixelSizeMm?: number;
  /** Douglas-Peucker simplification tolerance before fitting, default 0.02 mm. */
  toleranceMm?: number;
  maxWidthMm: number;
}
export interface Centreline extends Path { widthMm: number }
export interface CentrelineResult {
  paths: Centreline[];
  residual: Region[];
  /** Bidirectional boundary sample maximum for the attempted reconstruction.
   * Infinity for a component mismatch, zero if no stroke was attempted. */
  fidelity: { maxDeviationMm: number };
}

// Guo-Hall parallel thinning. Only pixels adjacent to a deletion can become
// new boundary pixels. Keep the two subpasses simultaneous within each pass.
export function skeleton(mask: Uint8Array, stride: number) {
  const dirs = [-stride, 1 - stride, 1, stride + 1, stride, stride - 1, -1, -stride - 1];
  // A surviving pixel's decision stays the same in each phase until a neighbour
  // disappears. Queue it once per phase, even when several neighbours go at once.
  const pending = new Uint8Array(mask.length);
  const first: number[] = [], second: number[] = [];
  const schedule = (i: number) => {
    if (!(pending[i]! & 1)) first.push(i);
    if (!(pending[i]! & 2)) second.push(i);
    pending[i] = 3;
  };
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] && !(mask[i - 1] && mask[i + 1] && mask[i - stride] && mask[i + stride])) schedule(i);
  }
  let changed;
  do {
    changed = false;
    for (const phase of [0, 1]) {
      const remove: number[] = [];
      const boundary = phase ? second : first;
      for (const i of boundary) {
        pending[i] = pending[i]! & ~(1 << phase);
        if (!mask[i]) continue;
        const n = mask[i - stride]!, e = mask[i + 1]!, s = mask[i + stride]!, w = mask[i - 1]!;
        const ne = mask[i - stride + 1]!, se = mask[i + stride + 1]!, sw = mask[i + stride - 1]!, nw = mask[i - stride - 1]!;
        if (phase ? e && (n || ne || !se) : w && (s || sw || !nw)) continue;
        const starts = (1 - n) * (ne | e) + (1 - e) * (se | s) + (1 - s) * (sw | w) + (1 - w) * (nw | n);
        const pairs = Math.min((nw | n) + (ne | e) + (se | s) + (sw | w), (n | ne) + (e | se) + (s | sw) + (w | nw));
        if (starts === 1 && pairs >= 2 && pairs <= 3) remove.push(i);
      }
      boundary.length = 0;
      for (const i of remove) {
        changed = true;
        mask[i] = 0;
        for (const d of dirs) if (mask[i + d]) schedule(i + d);
      }
    }
  } while (changed);

  // Do not shortcut an orthogonal turn with a diagonal (a false triangle).
  const graph = new Map<number, Set<number>>();
  for (let i = 0; i < mask.length; i++) if (mask[i]) {
    const adjacent = new Set<number>();
    dirs.forEach((d, k) => {
      if (mask[i + d] && (!(k % 2) || !(mask[i + dirs[k - 1]!] || mask[i + dirs[(k + 1) % 8]!]))) adjacent.add(i + d);
    });
    graph.set(i, adjacent);
  }
  return graph;
}

export function chains(graph: Map<number, Set<number>>) {
  const nodes = new Set([...graph.keys()].filter(i => graph.get(i)!.size !== 2));
  const result: number[][] = [];
  // Visit terminal and junction edges first, then any isolated cycles.
  for (const start of [...nodes, ...graph.keys()]) {
    const edges = graph.get(start)!;
    while (edges.size) {
      const chain = [start];
      let i = start;
      do {
        const next = graph.get(i)!.values().next().value!;
        graph.get(i)!.delete(next);
        graph.get(next)!.delete(i);
        chain.push(next);
        i = next;
      } while (i !== start && !nodes.has(i));
      result.push(chain);
    }
  }
  return result;
}

function simplify(points: Vec2[], tolerance: number) {
  const last = points.length - 1;
  const keep = new Set([0, last]);
  const stack: [number, number][] = [[0, last]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const line = { points: [points[a]!, points[b]!], closed: false };
    let max = tolerance, split = -1;
    for (let i = a + 1; i < b; i++) {
      const d = nearestOnPath(line, points[i]!).distance;
      if (d > max) { max = d; split = i; }
    }
    if (split >= 0) {
      keep.add(split);
      stack.push([a, split], [split, b]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

function samples(region: Region, step: number) {
  const out: Vec2[] = [];
  for (const ring of [region.outer, ...region.holes]) ring.forEach(([x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!;
    const n = Math.max(1, Math.ceil(Math.hypot(u - x, v - y) / step));
    for (let j = 0; j < n; j++) out.push([x + (u - x) * j / n, y + (v - y) * j / n]);
  });
  return out;
}

// Index expanded segment boxes in a sparse grid. A query outside the
// search margin falls back to all segments for exact boundary distances.
function index(paths: Centreline[], margin: number) {
  const edges = paths.flatMap(path => path.points.slice(0, path.closed ? undefined : -1)
    .map((a, i) => ({ a, b: path.points[(i + 1) % path.points.length]!, radius: path.widthMm / 2, path })));
  const grid = new Map<number, typeof edges>();
  let cell = Math.max(0.2, margin);
  // Bound grid allocation for long diagonals and very wide strokes.
  for (const e of edges) cell = Math.max(cell, e.radius, Math.abs(e.b[0] - e.a[0]) / 64, Math.abs(e.b[1] - e.a[1]) / 64);
  for (const e of edges) {
    const pad = margin + e.radius;
    const x1 = Math.floor((Math.max(e.a[0], e.b[0]) + pad) / cell);
    const y1 = Math.floor((Math.max(e.a[1], e.b[1]) + pad) / cell);
    for (let x = Math.floor((Math.min(e.a[0], e.b[0]) - pad) / cell); x <= x1; x++)
      for (let y = Math.floor((Math.min(e.a[1], e.b[1]) - pad) / cell); y <= y1; y++) {
        const key = x * 65536 + y;
        let bucket = grid.get(key);
        if (!bucket) grid.set(key, bucket = []);
        bucket.push(e);
      }
  }
  const empty: typeof edges = [];
  return ([x, y]: Vec2, exact = false) => {
    let distance = Infinity, edge = edges[0]!, t = 0, dx = 0, dy = 0;
    const local = grid.get(Math.floor(x / cell) * 65536 + Math.floor(y / cell)) ?? empty;
    for (let pass = 0; pass < 2; pass++) {
      for (const e of pass ? edges : local) {
        const u = x - e.a[0], v = y - e.a[1], a = e.b[0] - e.a[0], b = e.b[1] - e.a[1];
        const len = a * a + b * b;
        const f = len ? Math.max(0, Math.min(1, (u * a + v * b) / len)) : 0;
        const h = u - f * a, k = v - f * b;
        const d = Math.sqrt(h * h + k * k) - e.radius;
        if (d < distance) { distance = d; edge = e; t = f; dx = h; dy = k; }
      }
      if (!exact || distance <= margin) break;
    }
    return { distance, edge, t, dx, dy };
  };
}

function boundaryIndex(region: Region, margin: number) {
  return index([region.outer, ...region.holes].map(points => ({ points, closed: true, widthMm: 0 })), margin);
}

// A thinning pass tends to shorten round caps and cut corners. Fit the
// simplified graph to the vector boundary, sharing displacements at junctions.
// Each boundary sample pulls its nearest segment toward a radius away.
/** On a second try, how far fitting may move a point from the middle found on the raster (mm): the points of a lumpy line can slide along it and fold it. */
const FIT_REACH = 0.1;

function fit(paths: Centreline[], boundary: Vec2[], reach: number) {
  const shifts = new Map<Vec2, number[]>(), from = new Map<Vec2, Vec2>();
  for (const p of paths) for (const v of p.points) from.set(v, [v[0], v[1]]);
  for (const p of paths) for (const v of p.points) shifts.set(v, [0, 0, 0, 0]);
  for (let iteration = 0; iteration < 24; iteration++) {
    const nearest = index(paths, 0.2);
    for (const q of boundary) {
      const { distance: best, edge, t, dx, dy } = nearest(q);
      const length = best + edge.radius;
      if (!length || best > edge.radius) continue;
      for (let j = 0; j < 2; j++) {
        const delta = shifts.get(j ? edge.b : edge.a)!;
        const weight = j ? t : 1 - t;
        delta[0]! += dx * best * weight / length;
        delta[1]! += dy * best * weight / length;
        delta[2]! += weight * (dx / length) ** 2;
        delta[3]! += weight * (dy / length) ** 2;
      }
    }
    let movement = 0;
    for (const [v, d] of shifts) {
      const o = from.get(v)!, x = v[0] + d[0]! / Math.max(1, d[2]!) - o[0], y = v[1] + d[1]! / Math.max(1, d[3]!) - o[1];
      const k = (Number.isFinite(reach) ? Math.min(1, reach / Math.max(1e-12, Math.hypot(x, y))) : 1), dx = o[0] + x * k - v[0], dy = o[1] + y * k - v[1];
      v[0] += dx;
      v[1] += dy;
      movement = Math.max(movement, Math.hypot(dx, dy));
      d.fill(0);
    }
    if (movement < 0.0001) break;
  }
}

function deviation(a: Region, b: Region, step: number, errors: Vec2[], coarse = false) {
  const nearest = boundaryIndex(b, 0.12);
  let max = 0;
  for (const q of samples(a, step)) {
    const d = nearest(q, !coarse).distance;
    if (d > (coarse ? 0.03 : 0.04)) errors.push(q);
    max = Math.max(max, d);
  }
  return max;
}

// Cut back only the portions whose round caps would cover a poorly
// reconstructed corner. Leave enough overlap for the source patch.
function trim(paths: Centreline[], errors: Vec2[], padding: number) {
  const margin = paths.reduce((m, p) => Math.max(m, p.widthMm / 2 + padding), 0);
  const near = index(errors.map(q => ({ points: [q], closed: true, widthMm: 0 })), margin);
  const result: Centreline[] = [];
  for (const p of paths) {
    const radius = p.widthMm / 2 + padding;
    const runs: Vec2[][] = [];
    let run: Vec2[] = [];
    const points = p.closed ? [...p.points, p.points[0]!] : p.points;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02);
      for (let j = i === 1 ? 0 : 1; j <= n; j++) {
        const q: Vec2 = !j ? a : j === n ? b : [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n];
        if (near(q).distance > radius) run.push(q);
        else if (run.length) { runs.push(run); run = []; }
      }
    }
    if (run.length) runs.push(run);
    if (runs.length === 1 && run[0] === points[0] && run.at(-1) === points.at(-1)) {
      result.push(p);
      continue;
    }
    if (p.closed && runs.length > 1 && runs[0]![0] === run.at(-1)) {
      runs.pop();
      runs[0] = run.slice(0, -1).concat(runs[0]!);
    }
    for (const part of runs) if (part.length >= 4)
      result.push({ points: simplify(part, 0.0001), widthMm: p.widthMm, closed: false });
  }
  return result;
}

/** Extract editable round strokes. Preserve the input on failed reconstruction. */
export function centrelines(region: Region, opts: CentrelineOptions): CentrelineResult {
  const free = strokesOf(region, opts, Infinity);
  if (free.paths.length || !free.fidelity.maxDeviationMm) return free;
  const held = strokesOf(region, opts, FIT_REACH);
  return held.paths.length ? held : free;
}

function strokesOf(region: Region, opts: CentrelineOptions, reach: number): CentrelineResult {
  const { pixelSizeMm: px = 0.02, toleranceMm = 0.02, maxWidthMm } = opts;
  if (![px, toleranceMm, maxWidthMm].every(x => Number.isFinite(x) && x > 0)) throw new RangeError('Expected positive finite dimensions');
  const unchanged = (maxDeviationMm = 0) => ({ paths: [], residual: [region], fidelity: { maxDeviationMm } });
  const box = bounds([region]);
  if (!box) return unchanged();
  const x = box.min[0] - 2 * px, y = box.min[1] - 2 * px;
  const nx = Math.ceil((box.max[0] - x) / px) + 2, ny = Math.ceil((box.max[1] - y) / px) + 2;
  if (nx * ny > 16_000_000) throw new RangeError('Centreline raster too large. Increase pixelSizeMm.');
  const mask = new Uint8Array(nx * ny);
  rasterize([region], x, y, px, nx, ny, mask);

  const graph = skeleton(mask, nx);
  const coords = new Map<number, Vec2>();
  for (const i of graph.keys()) coords.set(i, [x + (i % nx + 0.5) * px, y + (Math.floor(i / nx) + 0.5) * px]);
  const source = boundaryIndex(region, maxWidthMm / 2);
  const diameters = new Map<number, number>();
  for (const [i, v] of coords) diameters.set(i, 2 * source(v).distance);
  const paths: Centreline[] = [];
  let mixed = false;
  // A long run above the width limit belongs to the filled artwork. Ignore
  // short local maxima at junctions, where several thin arms overlap.
  const runs: number[][] = [];
  for (const chain of chains(graph)) {
    let start = 0;
    for (let i = 0; i < chain.length;) {
      const a = i;
      while (i < chain.length && diameters.get(chain[i]!)! > maxWidthMm) i++;
      if ((i - a) * px > maxWidthMm / 2) {
        mixed = true;
        if (a - start > 1) runs.push(chain.slice(start, a));
        start = i;
      }
      i++;
    }
    if (chain.length - start > 1) runs.push(chain.slice(start));
  }
  for (const chain of runs) {
    const widths = chain.map(i => diameters.get(i)!).sort((a, b) => a - b);
    const widthMm = widths[Math.floor(widths.length / 2)]!;
    if (!widthMm || widthMm > maxWidthMm + px) { mixed = true; continue; }
    const closed = chain[0] === chain.at(-1);
    const points = simplify(chain.map(i => coords.get(i)!), toleranceMm);
    if (closed) points.pop();
    if (points.length >= (closed ? 3 : 2)) paths.push({ points, closed, widthMm: Math.min(widthMm, maxWidthMm) });
  }
  if (!paths.length) return unchanged();
  const boundary = samples(region, Math.max(px, 0.04));
  fit(paths, boundary, reach);
  const nearest = index(paths, 2 * px);
  // Assign each sample to just the stroke whose envelope is nearest.
  const estimates = new Map(paths.map(p => [p, [] as number[]]));
  for (const q of boundary) {
    const { edge, distance } = nearest(q);
    if (Math.abs(distance) <= 2 * px) estimates.get(edge.path)!.push(2 * (distance + edge.radius));
  }
  for (const [p, widths] of estimates) {
    widths.sort((a, b) => a - b);
    if (widths.length) p.widthMm = Math.min(maxWidthMm, widths[Math.floor(widths.length / 2)]!);
  }
  fit(paths, boundary, reach);
  // A speck of a stroke, thinner than the rebuilt edge may be off or hardly longer than wide, is no line; lying apart, it would spoil the whole piece.
  const allowed = Math.max(0.05, px), strokes = paths.filter(p => p.widthMm > allowed);
  const drawn = normalize(strokes.flatMap(p => strokePolylines([p.points], p.widthMm, [p.closed], 'round', 'round')));
  const specks = drawn.length > 1 ? drawn.filter(g => totalArea([g]) < 4 * allowed ** 2).map(g => bounds([g])!) : [];
  const lines = strokes.filter(({ points: [q] }) => !specks.some(b => q![0] >= b.min[0] && q![0] <= b.max[0] && q![1] >= b.min[1] && q![1] <= b.max[1]));
  if (!lines.length) return unchanged();

  const attempt = (paths: Centreline[], patch: boolean, errors: Vec2[]) => {
    const ink = normalize(paths.flatMap(p => strokePolylines([p.points], p.widthMm, [p.closed], 'round', 'round')));
    // Avoid leaving narrow ribbons of the original line under an editable
    // stroke. Grow the retained fill back into the join, clipped to the source.
    const limit = allowed;
    let residual = mixed || patch ? intersection([region], offset(difference([region], offset(ink, patch ? 0.035 : limit)), 2 * limit)) : [];
    let rebuilt = normalize([...ink, ...residual]);
    // Bits that came loose where strokes were trimmed: the fill around them holds them.
    if (patch && rebuilt.length > 1) {
      const loose = rebuilt.filter(g => totalArea([g]) < 0.01 * totalArea([region]));
      residual = normalize([...residual, ...intersection([region], offset(loose, 4 * limit))]);
      rebuilt = normalize([...ink, ...residual]);
    }
    // Pinholes where the retained fill does not quite reach a stroke belong to the fill.
    const pins = patch && rebuilt.length === 1 ? rebuilt[0]!.holes.map(h => ({ outer: [...h].reverse(), holes: [] })).filter(h => totalArea(intersection([region], [h])) > 0.9 * totalArea([h])) : [];
    if (pins.length) {
      residual = intersection([region], normalize([...residual, ...offset(pins, 0.01)]));
      rebuilt = normalize([...ink, ...residual]);
    }
    if (rebuilt.length !== 1) {
      // Retained fill can break into islands. Locate bad joins against the
      // connected stroke envelope before adding any fill. These coarse samples
      // only guide trimming. The retry still needs full reconstruction checks.
      if (!patch && ink.length === 1 && paths.length > 1) {
        deviation(region, ink[0]!, 0.04, errors, true);
        deviation(ink[0]!, region, 0.04, errors, true);
      }
      return unchanged(Infinity);
    }
    const r = rebuilt[0]!;
    let step = Math.min(0.01, px);
    let maxDeviationMm = Math.max(deviation(region, r, step, errors), deviation(r, region, step, errors));
    // Distance to a boundary is 1-Lipschitz. Every unsampled point is at
    // most half a step from a sample, so reserve that margin on acceptance.
    if (maxDeviationMm <= limit && maxDeviationMm + step / 2 > limit) {
      // Too close to tell: closer samples need a smaller reserve.
      step /= 5;
      maxDeviationMm = Math.max(deviation(region, r, step, []), deviation(r, region, step, []));
    }
    if (r.holes.length !== region.holes.length || maxDeviationMm + step / 2 > limit) return unchanged(maxDeviationMm);
    return { paths, residual, fidelity: { maxDeviationMm } };
  };
  // Retry branched artwork locally. Preserve isolated strokes with
  // incompatible caps unchanged instead of silently rounding their ends.
  const errors: Vec2[] = [];
  const first = attempt(lines, false, errors);
  if (first.paths.length || lines.length < 2 || !errors.length) return first;
  const disconnected = first.fidelity.maxDeviationMm === Infinity;
  const padding = disconnected ? 0.15 : 0.1;
  const trimmed = trim(lines, errors, padding).filter(p => {
    if (!disconnected || p.closed) return true;
    // Keep short spurs in the source patch when the first joins fell apart.
    const a = p.points[0]!, b = p.points.at(-1)!;
    return Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.max(4 * padding, p.widthMm);
  });
  if (!trimmed.length) return first;
  return attempt(trimmed, true, []);
}

export const regionToStrokes = centrelines;

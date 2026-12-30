/** Read only the boundary between original skin and cut faces. All distances are in assembled coordinates. */
import { neighborSteps } from './regions';
import { distance, triangleArea } from './topology';
import { TriTree } from './tree';
import { likeOf, type TriMesh, type Vec3 } from './types';
import { after, at, corners, type Corners, cross, dot, length, middle, normal, plus, scale, sub } from './vectors';

export interface SeamSizes {
  /** Steps of work between two pauses. */
  batch: number;
  /** At most so many points along one seam: a longer one gets them further apart, and is named as one that was not looked at closely. */
  sampleLimit: number;
  figureMm: number;
  windowMm: number;
  stepMm: number;
  deviationMm: number;
  stretchMm: number;
  oppositeCos: number;
  repeatTolerance: number;
  /** A tooth turns by at least this, deg, within `turnMm` to either side of its tip. */
  turnDeg: number;
  turnMm: number;
  /** So many sharp tips on each side of the seam make it ragged: a lock or a scallop is sharp on one side only, or on none. */
  sharpTips: number;
  /** A piece of another color left by the cut is looked for from this size, mm²... */
  leftoverLeastMm2: number;
  /** ...up to this one. */
  leftoverMm2: number;
  nearbyMm: number;
  /** The edge of a flat cut lies in one plane but for this, mm. */
  flatMm: number;
}

const triangle = (e: number) => Math.floor(e / 3);

/** Walk around the skin fan at each vertex so two loops touching at a point stay separate. */
function* loops(x: Uint32Array, near: Int32Array, source: Int32Array, rim: number[], batch: number) {
  let work = 0;
  const seen = new Uint8Array(x.length);
  nextLoop: for (const start of rim) {
    if (++work % batch === 0) yield;
    if (seen[start]) continue;
    const loop: number[] = [];
    let e = start;
    while (!seen[e]) {
      if (++work % batch === 0) yield;
      seen[e] = 1;
      loop.push(e);
      e = after(e);
      const v = x[e]!;
      while (near[e]! >= 0 && source[near[e]!] !== -1) {
        // An interior half-edge belongs to only one fan walk on a valid skin.
        // A collapsed triangle can send us back into the same fan forever.
        if (seen[e]) continue nextLoop;
        seen[e] = 1;
        if (++work % batch === 0) yield;
        const t = 3 * near[e]!;
        e = x[t] === v ? t : x[t + 1] === v ? t + 1 : t + 2;
      }
      if (near[e]! < 0) break;
    }
    if (e === start) yield loop;
  }
}

/**
 * Whether a flat cut made this edge: all of it lies in one plane, and the skin beside it does not. A crooked line drawn on a flat wall lies
 * in one plane too, that of the wall. The faces of the cut do not tell: room behind the seam may have changed them.
 */
function* inOnePlane(line: Vec3[], beside: Vec3[], { batch, flatMm }: SeamSizes): Generator<undefined, boolean> {
  const from = line[0]!;
  let along: Vec3 = [0, 0, 0], way: Vec3 = [0, 0, 0], work = 0;
  // The plane through its start, the point furthest from that, and the one furthest from the line through both.
  for (const v of line) { if (++work % batch === 0) yield; const d = sub(v, from); if (length(d) > length(along)) along = d; }
  for (const v of line) { if (++work % batch === 0) yield; const n = cross(along, sub(v, from)); if (length(n) > length(way)) way = n; }
  const big = length(way);
  if (!(big > 0)) return false;
  const off = (v: Vec3) => Math.abs(dot(sub(v, from), way)) / big;
  for (const v of line) { if (++work % batch === 0) yield; if (off(v) > flatMm) return false; }
  for (const v of beside) { if (++work % batch === 0) yield; if (off(v) > flatMm) return true; }
  return false;
}

interface Peak { i: number; offset: Vec3; mm: number; sharp: boolean }

/** Equal distances along the loop give a moving average independent of triangle density.
 * Only successive excursions in opposite directions count. A corner turns just once.
 * Compare alternate peaks too, since the tips and troughs of scallops can differ.
 * The tips on both sides have to turn sharply: locks of hair and lace go in and out as well, but smoothly. */
function* ragged(mesh: TriMesh, loop: number[], sizes: SeamSizes, factor: number) {
  const point = (i: number) => at(mesh.positions, mesh.indices[loop[i % loop.length]!]!);
  const lengths = new Float64Array(loop.length);
  let perimeter = 0;
  for (let j = 0; j < loop.length; j++) {
    if (j && j % sizes.batch === 0) yield;
    lengths[j] = length(sub(point(j + 1), point(j)));
    perimeter += lengths[j]!;
  }
  if (!(perimeter >= sizes.windowMm * factor)) return;
  // Keep the physical averaging window even if a winding loop needs coarser spacing.
  const n = Math.min(sizes.sampleLimit, Math.ceil(perimeter / (sizes.stepMm * factor))), step = perimeter / n;
  const radius = Math.floor(sizes.windowMm * factor / (2 * step));
  /** The skin along these edges, in a narrow strip: a side triangle may span the whole part. */
  function* strip(begin: number, end: number, from: Vec3, to: Vec3) {
    const faces: Corners[] = [], line: Vec3[] = [], beside: Vec3[] = [];
    for (let j = begin; ; j = (j + 1) % loop.length) {
      if (j && j % sizes.batch === 0) yield;
      const e = loop[j]!, tip = at(mesh.positions, mesh.indices[after(after(e))]!);
      const a = j === begin ? from : point(j);
      const b = j === end ? to : point(j + 1);
      const fraction = Math.min(1, sizes.deviationMm * factor / Math.max(length(sub(tip, a)), length(sub(tip, b))));
      const c = plus(b, sub(tip, b), fraction), d = plus(a, sub(tip, a), fraction);
      line.push(a, b);
      beside.push(tip);
      faces.push([a, b, c]);
      if (fraction < 1) faces.push([a, c, d]);
      if (j === end) return { faces, line, beside };
    }
  }
  if (perimeter > sizes.sampleLimit * sizes.stepMm * factor) {
    // Its start is enough to show which seam it is.
    const end = Math.min(loop.length, sizes.batch) - 1;
    yield { kind: 'long-seam' as const, mm: perimeter, strip: (yield* strip(0, end, point(0), point(end + 1))).faces, centre: point(0), flat: false };
  }
  if (!radius) return;
  const samples = new Float64Array(3 * n), edges = new Uint32Array(n);
  for (let i = 0, j = 0, from = 0; i < n; i++) {
    if (i && i % sizes.batch === 0) yield;
    while (j + 1 < loop.length && from + lengths[j]! <= i * step) {
      from += lengths[j++]!;
      if (j % sizes.batch === 0) yield;
    }
    edges[i] = j;
    const a = point(j);
    samples.set(plus(a, sub(point(j + 1), a), (i * step - from) / (lengths[j] || 1)), 3 * i);
  }
  const sample = (i: number) => at(samples, (i + n) % n);
  let sum: Vec3 = [0, 0, 0];
  for (let i = -radius; i <= radius; i++) sum = plus(sum, sample(i));
  const offsets = new Float64Array(3 * n), size = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (i && i % sizes.batch === 0) yield;
    const offset = sub(sample(i), scale(sum, 1 / (2 * radius + 1)));
    offsets.set(offset, 3 * i);
    size[i] = length(offset);
    sum = plus(sub(sum, sample(i - radius)), sample(i + radius + 1));
  }
  const reach = Math.max(1, Math.round(sizes.turnMm * factor / step)), least = Math.cos(sizes.turnDeg * Math.PI / 180);
  /** The tip itself may lie a little beside the point that is furthest from the average. */
  const sharp = (i: number) => {
    for (let j = i - reach; j <= i + reach; j++) {
      const a = sub(sample(j), sample(j - reach)), b = sub(sample(j + reach), sample(j));
      if (dot(a, b) <= least * length(a) * length(b)) return true;
    }
    return false;
  };
  const peaks: Peak[] = [];
  for (let i = 0; i < n; i++) {
    if (i && i % sizes.batch === 0) yield;
    const mm = size[i]!;
    if (mm > sizes.deviationMm * factor && mm > size[(i + n - 1) % n]! && mm >= size[(i + 1) % n]!) {
      peaks.push({ i, offset: at(offsets, i), mm, sharp: sharp(i) });
    }
  }
  if (peaks.length < 4) return;
  const peak = (i: number) => peaks[i % peaks.length]!;
  const gap = (i: number) => (peak(i + 1).i - peak(i).i + n) % n;
  const breaks: boolean[] = [];
  for (const [i, a] of peaks.entries()) {
    if (i && i % sizes.batch === 0) yield;
    breaks.push(gap(i) * step > sizes.stretchMm * factor / 2 || dot(a.offset, peak(i + 1).offset) >= sizes.oppositeCos * a.mm * peak(i + 1).mm);
  }
  const start = breaks.indexOf(true) + 1;
  const similar = (a: number, b: number) => Math.abs(a - b) <= sizes.repeatTolerance * Math.max(a, b);
  let first = start;
  for (let i = start; i < start + peaks.length; i++) {
    if (i && i % sizes.batch === 0) yield;
    if (!breaks[i % peaks.length] && i + 1 < start + peaks.length) continue;
    const count = i - first + 1;
    // A single pointed tip can have three peaks, one on each shoulder and one at the tip.
    if (count >= 4) {
      // At either end the window includes plain skin beyond the pattern.
      // Compare the interior when at least three cycles remain there.
      const trim = count >= 8 && start !== 0 ? 1 : 0;
      const chord = (j: number) => length(sub(sample(peak(j).i), sample(peak(j - 2).i)));
      let regular = true;
      for (let j = first + trim + 2; j <= i - trim && regular; j++) {
        if (j && j % sizes.batch === 0) yield;
        regular = similar(peak(j).mm, peak(j - 2).mm)
          && (j === i - trim || (similar(gap(j), gap(j - 2)) && similar(chord(j), chord(j + 1))));
      }
      // Successive tips lie on opposite sides.
      const tips = [0, 0];
      for (let j = first; j <= i; j++) if (peak(j).sharp) tips[(j - first) % 2]!++;
      if (!regular && Math.min(...tips) >= sizes.sharpTips) {
        let worst = peak(first);
        for (let j = first + 1; j <= i; j++) if (peak(j).mm > worst.mm) worst = peak(j);
        const { faces, line, beside } = yield* strip(edges[peak(first).i]!, edges[peak(i).i]!, sample(peak(first).i), sample(peak(i).i));
        yield { kind: 'ragged' as const, mm: worst.mm, strip: faces, centre: sample(worst.i), flat: yield* inOnePlane(line, beside, sizes) };
      }
    }
    first = i + 1;
  }
}

/** For disjoint triangles the closest pair lies on a vertex and a face, or inside two edges. */
function within(mesh: TriMesh, a: number, b: number, r: number): boolean {
  const { positions: p, indices: x } = mesh;
  for (let i = 0; i < 3; i++) {
    if (distance(p, 3 * x[3 * a + i]!, p, x, b) <= r || distance(p, 3 * x[3 * b + i]!, p, x, a) <= r) return true;
  }
  for (let i = 3 * a; i < 3 * a + 3; i++) {
    const start = at(p, x[i]!), u = sub(at(p, x[after(i)]!), start);
    for (let j = 3 * b; j < 3 * b + 3; j++) {
      const end = at(p, x[j]!), v = sub(at(p, x[after(j)]!), end), w = sub(end, start);
      const uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), det = uu * vv - uv * uv;
      if (det <= 0) continue;
      const s = (vv * dot(u, w) - uv * dot(v, w)) / det, t = (uv * dot(u, w) - uu * dot(v, w)) / det;
      if (s > 0 && s < 1 && t > 0 && t < 1 && length(sub(plus(start, u, s), plus(end, v, t))) <= r) return true;
    }
  }
  return false;
}

/** One connected patch of a single color. Count the entire shared edge length,
 * including separate attachments, so subdivision cannot make a wide neck thin. */
function* leftovers(mesh: TriMesh, source: Int32Array, color: (t: number) => number | undefined, near: Int32Array, rim: number[], sizes: SeamSizes, nozzle: number, tree?: TriTree) {
  const { positions: p, indices: x } = mesh, seen = new Uint8Array(source.length);
  let work = 0;
  for (const e of rim) {
    if (++work % sizes.batch === 0) yield;
    const seed = triangle(e), ink = color(seed);
    if (seen[seed] || ink === undefined) continue;
    const patch = [seed];
    seen[seed] = 1;
    let area = 0, neck = 0;
    for (const t of patch) {
      if (++work % sizes.batch === 0) yield;
      if (area <= sizes.leftoverMm2) area += triangleArea(p, x, t);
      for (let k = 3 * t; k < 3 * t + 3; k++) {
        const u = near[k]!;
        if (u < 0 || source[u] === -1) continue;
        if (color(u) !== ink) {
          if (color(u) === undefined) neck = Infinity;
          else neck += length(sub(at(p, x[k]!), at(p, x[after(k)]!)));
        } else if (!seen[u]) {
          seen[u] = 1;
          patch.push(u);
        }
      }
    }
    if (area < sizes.leftoverLeastMm2 || area > sizes.leftoverMm2 || neck >= nozzle) continue;
    if (!neck) {
      // No shared edge. Require nearby skin of another color on this same part.
      tree ??= new TriTree(p, x);
      const r = sizes.nearbyMm;
      let found = false;
      for (const t of patch) {
        if (++work % sizes.batch === 0) yield;
        const [a, b, c] = corners(mesh, t);
        const low = (i: number) => Math.min(a[i]!, b[i]!, c[i]!) - r;
        const high = (i: number) => Math.max(a[i]!, b[i]!, c[i]!) + r;
        tree.query(low(0), low(1), low(2), high(0), high(1), high(2), u => {
          if (found || source[u] === -1) return;
          const other = color(u);
          if (other !== undefined && other !== ink && within(mesh, t, u, r)) found = true;
        });
        if (found) break;
      }
      if (!found) continue;
    }
    yield { faces: patch, mm: neck };
  }
}

function* place(batch: number, faces: Corners[], centre?: Vec3) {
  const positions = new Float32Array(9 * faces.length);
  let i = 0, areaMm2 = 0, largest = 0, look: Vec3 = [0, 0, 1], sum: Vec3 = [0, 0, 0];
  for (const points of faces) {
    if (i && i % (9 * batch) === 0) yield;
    const n = normal(...points), area = length(n) / 2;
    positions.set(points.flat(), i);
    i += 9;
    areaMm2 += area;
    sum = plus(sum, middle(...points), area);
    if (area > largest) { largest = area; look = scale(n, 1 / (2 * area)); }
  }
  const indices = new Uint32Array(positions.length / 3);
  for (let j = 0; j < indices.length; j++) indices[j] = j;
  return { centre: centre ?? scale(sum, 1 / (areaMm2 || 1)), face: { positions, indices }, areaMm2, look };
}

export const rimEdge = (source: Int32Array, t: number, other: number): boolean => source[t] !== -1 && source[other] === -1;

/**
 * Undefined yields let the parts worker handle cancellation even with no findings. `printed`: what each triangle of the part is printed in,
 * where that is known; else its color comes from `palette`, by the triangle of the original.
 */
export function* checkSeams(mesh: TriMesh, palette: Uint8Array | undefined, sizes: SeamSizes, span: number, nozzle: number, tree?: TriTree, printed?: Uint8Array) {
  const { indices: x, positions: p, source } = mesh;
  if (!source?.includes(-1) || !(span > 0)) return;
  const near = yield* neighborSteps(x, p.length / 3, sizes.batch);
  const rim: number[] = [];
  for (let e = 0; e < x.length; e++) {
    if (e && e % sizes.batch === 0) yield;
    if (rimEdge(source, triangle(e), near[e]!)) rim.push(e);
  }
  for (const loop of loops(x, near, source, rim, sizes.batch)) {
    if (!loop) { yield; continue; }
    for (const hit of ragged(mesh, loop, sizes, span / sizes.figureMm)) {
      if (!hit) { yield; continue; }
      yield { kind: hit.kind, mm: hit.mm, ...(hit.flat && { flat: true as const }), ...yield* place(sizes.batch, hit.strip, hit.centre) };
    }
  }
  if (!printed && !palette) return;
  const color = (t: number) => {
    if (printed) return printed[t];
    const s = (mesh.shown ?? source)[t]!;
    return palette?.[s < 0 ? likeOf(s) : s];
  };
  for (const hit of leftovers(mesh, source, color, near, rim, sizes, nozzle, tree)) {
    if (!hit) { yield; continue; }
    const faces: Corners[] = [];
    for (const t of hit.faces) {
      if (faces.length && faces.length % sizes.batch === 0) yield;
      faces.push(corners(mesh, t));
    }
    yield { kind: 'leftover' as const, mm: hit.mm, ...yield* place(sizes.batch, faces) };
  }
}

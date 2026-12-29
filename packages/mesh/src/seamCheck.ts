/** Read only the boundary between original skin and cut faces. All distances are in assembled coordinates. */
import { neighboursOf } from './regions';
import { distance, triangleArea } from './topology';
import { TriTree } from './tree';
import type { TriMesh, Vec3 } from './types';
import { after, at, corners, type Corners, dot, length, middle, normal, plus, scale, sub } from './vectors';

export interface SeamSizes {
  figureMm: number;
  windowMm: number;
  stepMm: number;
  deviationMm: number;
  stretchMm: number;
  oppositeCos: number;
  repeatTolerance: number;
  leftoverMm2: number;
  nearbyMm: number;
}

const triangle = (e: number) => Math.floor(e / 3);

/** Walk around the skin fan at each vertex so two loops touching at a point stay separate. */
function* loops(x: Uint32Array, near: Int32Array, source: Int32Array, rim: number[]) {
  const seen = new Uint8Array(x.length);
  for (const start of rim) {
    if (seen[start]) continue;
    const loop: number[] = [];
    let e = start;
    while (!seen[e]) {
      seen[e] = 1;
      loop.push(e);
      e = after(e);
      const v = x[e]!;
      while (near[e]! >= 0 && source[near[e]!] !== -1) {
        const t = 3 * near[e]!;
        e = x[t] === v ? t : x[t + 1] === v ? t + 1 : t + 2;
      }
      if (near[e]! < 0) break;
    }
    if (e === start) yield loop;
  }
}

interface Peak { i: number; offset: Vec3; mm: number }

/** Equal distances along the loop give a moving average independent of triangle density.
 * Only successive excursions in opposite directions count. A corner turns just once.
 * Compare alternate peaks too, since the tips and troughs of scallops can differ. */
function* ragged(mesh: TriMesh, loop: number[], sizes: SeamSizes, factor: number) {
  const points = loop.map(e => at(mesh.positions, mesh.indices[e]!));
  const delta = points.map((v, i) => sub(points[(i + 1) % points.length]!, v));
  const lengths = delta.map(length), perimeter = lengths.reduce((a, b) => a + b, 0);
  if (perimeter < sizes.windowMm * factor) return;
  const n = Math.ceil(perimeter / (sizes.stepMm * factor)), step = perimeter / n;
  const radius = Math.floor(sizes.windowMm * factor / (2 * step));
  const samples: Vec3[] = [], edges = new Uint32Array(n);
  for (let i = 0, j = 0, from = 0; i < n; i++) {
    while (j + 1 < loop.length && from + lengths[j]! <= i * step) from += lengths[j++]!;
    edges[i] = j;
    samples.push(plus(points[j]!, delta[j]!, (i * step - from) / (lengths[j] || 1)));
  }
  const sample = (i: number) => samples[(i + n) % n]!;
  let sum: Vec3 = [0, 0, 0];
  for (let i = -radius; i <= radius; i++) sum = plus(sum, sample(i));
  const offsets: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    offsets.push(sub(sample(i), scale(sum, 1 / (2 * radius + 1))));
    sum = plus(sub(sum, sample(i - radius)), sample(i + radius + 1));
  }
  const peaks: Peak[] = [], size = offsets.map(length);
  for (let i = 0; i < n; i++) {
    const mm = size[i]!;
    if (mm > sizes.deviationMm * factor && mm > size[(i + n - 1) % n]! && mm >= size[(i + 1) % n]!) {
      peaks.push({ i, offset: offsets[i]!, mm });
    }
  }
  if (peaks.length < 4) return;
  const peak = (i: number) => peaks[i % peaks.length]!;
  const gap = (i: number) => (peak(i + 1).i - peak(i).i + n) % n;
  const breaks = peaks.map((a, i) => gap(i) * step > sizes.stretchMm * factor / 2 || dot(a.offset, peak(i + 1).offset) >= sizes.oppositeCos * a.mm * peak(i + 1).mm);
  const start = breaks.indexOf(true) + 1;
  const similar = (a: number, b: number) => Math.abs(a - b) <= sizes.repeatTolerance * Math.max(a, b);
  let first = start;
  for (let i = start; i < start + peaks.length; i++) {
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
        regular = similar(peak(j).mm, peak(j - 2).mm)
          && (j === i - trim || (similar(gap(j), gap(j - 2)) && similar(chord(j), chord(j + 1))));
      }
      if (!regular) {
        let worst = peak(first);
        for (let j = first + 1; j <= i; j++) if (peak(j).mm > worst.mm) worst = peak(j);
        const strip: Corners[] = [];
        const begin = edges[peak(first).i]!, end = edges[peak(i).i]!;
        for (let j = begin; ; j = (j + 1) % loop.length) {
          // Limit the highlight to the edge even if a side triangle spans the whole part.
          const e = loop[j]!, tip = at(mesh.positions, mesh.indices[after(after(e))]!);
          const a = j === begin ? sample(peak(first).i) : points[j]!;
          const b = j === end ? sample(peak(i).i) : points[(j + 1) % points.length]!;
          const fraction = Math.min(1, sizes.deviationMm * factor / Math.max(length(sub(tip, a)), length(sub(tip, b))));
          const c = plus(b, sub(tip, b), fraction), d = plus(a, sub(tip, a), fraction);
          strip.push([a, b, c]);
          if (fraction < 1) strip.push([a, c, d]);
          if (j === end) break;
        }
        yield { mm: worst.mm, strip, centre: sample(worst.i) };
      }
    }
    first = i + 1;
  }
}

/** One connected patch of a single color. Count the entire shared edge length,
 * including separate attachments, so subdivision cannot make a wide neck thin. */
function* leftovers(mesh: TriMesh, source: Int32Array, palette: Uint8Array, near: Int32Array, rim: number[], sizes: SeamSizes, nozzle: number, tree?: TriTree) {
  const { positions: p, indices: x } = mesh, seen = new Uint8Array(source.length);
  const color = (t: number) => palette[(mesh.shown ?? source)[t]!];
  for (const e of rim) {
    const seed = triangle(e), ink = color(seed);
    if (seen[seed] || ink === undefined) continue;
    const patch = [seed];
    seen[seed] = 1;
    let area = 0, neck = 0;
    for (const t of patch) {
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
    if (!area || area > sizes.leftoverMm2 || neck >= nozzle) continue;
    const faces = new Set(patch);
    if (!neck) {
      // No shared edge. Require nearby skin of another color on this same part.
      tree ??= new TriTree(p, x);
      const v = x[e]!, [a, b, c] = at(p, v), r = sizes.nearbyMm;
      let nearest = r, other: number | undefined;
      tree.query(a - r, b - r, c - r, a + r, b + r, c + r, t => {
        if (source[t] === -1 || faces.has(t)) return;
        const d = distance(p, 3 * v, p, x, t);
        if (d < nearest) { nearest = d; other = color(t); }
      });
      if (other === undefined || other === ink) continue;
    }
    yield { faces, mm: neck };
  }
}

function place(faces: Corners[], centre?: Vec3) {
  const positions = new Float32Array(9 * faces.length);
  let i = 0, areaMm2 = 0, largest = 0, look: Vec3 = [0, 0, 1], sum: Vec3 = [0, 0, 0];
  for (const points of faces) {
    const n = normal(...points), area = length(n) / 2;
    positions.set(points.flat(), i);
    i += 9;
    areaMm2 += area;
    sum = plus(sum, middle(...points), area);
    if (area > largest) { largest = area; look = scale(n, 1 / (2 * area)); }
  }
  const indices = Uint32Array.from({ length: positions.length / 3 }, (_, j) => j);
  return { centre: centre ?? scale(sum, 1 / (areaMm2 || 1)), face: { positions, indices }, areaMm2, look };
}

export function* checkSeams(mesh: TriMesh, palette: Uint8Array | undefined, sizes: SeamSizes, span: number, nozzle: number, tree?: TriTree) {
  const { indices: x, positions: p, source } = mesh;
  if (!source?.includes(-1) || !(span > 0)) return;
  const near = neighboursOf(x, p.length / 3), rim: number[] = [];
  for (let e = 0; e < x.length; e++) if (source[triangle(e)] !== -1 && source[near[e]!] === -1) rim.push(e);
  for (const loop of loops(x, near, source, rim)) {
    for (const { mm, strip, centre } of ragged(mesh, loop, sizes, span / sizes.figureMm)) {
      yield { kind: 'ragged' as const, mm, ...place(strip, centre) };
    }
  }
  if (palette) for (const { mm, faces } of leftovers(mesh, source, palette, near, rim, sizes, nozzle, tree)) {
    yield { kind: 'leftover' as const, mm, ...place(Array.from(faces, t => corners(mesh, t))) };
  }
}

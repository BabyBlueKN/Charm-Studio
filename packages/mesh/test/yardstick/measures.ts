import { frameOf, type PullPeg } from '../../src/pull';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, edges, triangleArea } from '../../src/topology';
import { TriTree } from '../../src/tree';
import { likeOf, type TriMesh, type Vec3 } from '../../src/types';
import { dark, type Figure } from './figures';

type Part = TriMesh & { source: Int32Array };
const point = (m: TriMesh, i: number): Vec3 => [m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!];
const length = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const centre = (m: TriMesh, t: number) => [0, 1, 2].map(k =>
  (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;

// Keep only edges with both labels. An open edge is a defect, never a seam.
export function rim(m: TriMesh, on: (t: number) => boolean) {
  const sides = new Map<number, boolean>(), segments: number[] = [];
  const n = m.positions.length / 3;
  for (let h = 0; h < m.indices.length; h++) {
    const a = m.indices[h]!, b = m.indices[h % 3 === 2 ? h - 2 : h + 1]!;
    const key = Math.min(a, b) * n + Math.max(a, b), side = on(Math.floor(h / 3));
    if (!sides.has(key)) sides.set(key, side);
    else if (sides.get(key) !== side) segments.push(a, b, b);
  }
  if (!segments.length) throw Error('No measurable rim');
  // A triangle with the final point repeated projects onto the line segment.
  return new TriTree(m.positions, Uint32Array.from(segments));
}

// Classify by total ring length, never by the length of an individual edge.
// Keep open arcs and all large rings, even where hidden by the mate.
export function mainRim(line: TriTree) {
  const adjacent = new Map<number, number[]>(), kept: number[] = [];
  const m = { positions: line.pos, indices: line.idx };
  for (let i = 0; i < line.idx.length; i += 3) for (const v of [line.idx[i]!, line.idx[i + 1]!]) {
    const list = adjacent.get(v) ?? [];
    list.push(i);
    adjacent.set(v, list);
  }
  const visited = new Set<number>();
  let specks = 0, longestSpeckMm = 0;
  for (let i = 0; i < line.idx.length; i += 3) {
    if (visited.has(i)) continue;
    let mm = 0, closed = true;
    const todo = [i], component: number[] = [];
    while (todo.length) {
      const j = todo.pop()!;
      if (visited.has(j)) continue;
      visited.add(j);
      const a = line.idx[j]!, b = line.idx[j + 1]!;
      mm += length(point(m, a), point(m, b));
      component.push(a, b, b);
      for (const v of [a, b]) {
        const next = adjacent.get(v)!;
        if (next.length !== 2) closed = false;
        for (const h of next) if (!visited.has(h)) todo.push(h);
      }
    }
    if (closed && mm < 1) {
      specks++;
      longestSpeckMm = Math.max(longestSpeckMm, mm);
    } else for (const v of component) kept.push(v);
  }
  if (!kept.length) throw Error('Only flecks remain');
  return { line: specks ? new TriTree(line.pos, Uint32Array.from(kept)) : line, specks, longestSpeckMm };
}

// Piecewise-linear zero contour of the displaced groove field on the
// stored triangles. The nominal design line stays a separate reference.
export function grooveLine(input: Figure) {
  const field = input.groove;
  if (!field) return rim(input, t => !!input.truth[t]);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < input.indices.length; i += 3) {
    const start = pos.length / 3;
    for (let j = 0; j < 3; j++) {
      const a = input.indices[i + j]!, b = input.indices[i + (j + 1) % 3]!;
      if ((field[a]! > 0) === (field[b]! > 0)) continue;
      const t = field[a]! / (field[a]! - field[b]!), q = point(input, b);
      pos.push(...point(input, a).map((x, k) => x + t * (q[k]! - x)));
    }
    if (pos.length / 3 === start + 2) idx.push(start, start + 1, start + 1);
  }
  if (!idx.length) throw Error('No groove');
  return new TriTree(Float32Array.from(pos), Uint32Array.from(idx));
}

// Probe at the same spacing as the score, from all around the assembly.
// Ignore self hits at float precision. Keep disconnected exposed edges.
const directions = Array.from({ length: 96 }, (_, i): Vec3 => {
  const j = i * 37 % 96, z = (j + 0.5) / 48 - 1, r = Math.sqrt(1 - z * z);
  const angle = j * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(angle), r * Math.sin(angle), z];
});

export function exposed(line: TriTree, ...solids: TriTree[]) {
  const segments: number[] = [], extra: number[] = [], m = { positions: line.pos, indices: line.idx };
  const visible = (p: number[]) => directions.some(dir => solids.every(solid => {
    let clear = true;
    solid.ray(p, dir, (_, d) => { if (d > 1e-4) clear = false; });
    return clear;
  }));
  for (let i = 0; i < line.idx.length; i += 3) {
    const a = line.idx[i]!, b = line.idx[i + 1]!, p = point(m, a), q = point(m, b);
    const n = Math.max(1, Math.ceil(length(p, q) / 0.1));
    const at = (j: number) => p.map((x, k) => x + j / n * (q[k]! - x));
    const end = (j: number) => j === 0 ? a : j === n ? b : (line.pos.length + extra.push(...at(j))) / 3 - 1;
    // Preserve original vertices for tooth and zigzag. Split only at an occlusion.
    let start = -1;
    for (let j = 0; j <= n; j++) {
      if (j < n && visible(at(j + 0.5))) {
        if (start < 0) start = end(j);
      } else if (start >= 0) {
        const last = end(j);
        segments.push(start, last, last);
        start = -1;
      }
    }
  }
  if (!segments.length) throw Error('No visible seam');
  const positions = extra.length ? new Float32Array(line.pos.length + extra.length) : line.pos;
  if (extra.length) {
    positions.set(line.pos);
    positions.set(extra, line.pos.length);
  }
  return new TriTree(positions, Uint32Array.from(segments));
}

function lineLength(line: TriTree) {
  const m = { positions: line.pos, indices: line.idx };
  let mm = 0;
  for (let i = 0; i < line.idx.length; i += 3) mm += length(point(m, line.idx[i]!), point(m, line.idx[i + 1]!));
  return mm;
}

export function seam(actual: TriTree, truth: TriTree) {
  let total = 0, sum = 0, worst = 0, close = 0, zigzag = 0, tooth = 0;
  const neighbours = new Map<number, number[]>();
  for (const [line, target] of [[actual, truth], [truth, actual]] as const) {
    const m = { positions: line.pos, indices: line.idx };
    for (let i = 0; i < line.idx.length; i += 3) {
      const u = line.idx[i]!, v = line.idx[i + 1]!, a = point(m, u), b = point(m, v);
      const mm = length(a, b), steps = Math.max(1, Math.ceil(mm / 0.1));
      total += mm;
      let last = target.nearest(...a);
      worst = Math.max(worst, last);
      for (let j = 1; j <= steps; j++) {
        const t = j / steps;
        const d = target.nearest(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2]));
        worst = Math.max(worst, d);
        sum += (last + d) * 0.5 * mm / steps;
        close += (Number(last <= 0.2) + Number(d <= 0.2)) * 0.5 * mm / steps;
        if (line === actual) zigzag += Math.abs(d - last);
        last = d;
      }
      if (line === actual) for (const [p, q] of [[u, v], [v, u]] as const) {
        const list = neighbours.get(p) ?? [];
        list.push(target.nearest(...point(m, q)));
        neighbours.set(p, list);
      }
    }
  }
  for (const [p, adjacent] of neighbours) {
    const d = truth.nearest(...point({ positions: actual.pos, indices: actual.idx }, p));
    tooth = Math.max(tooth, d - Math.max(...adjacent));
  }
  return { mean: sum / total, worst, withinPct: Math.min(100, 100 * close / total), tooth, zigzag };
}

export function topology(part: TriMesh) {
  const m = connect(part), e = edges(m.indices);
  const openMm = e.open.reduce((s, h) => s + length(point(m, m.indices[h]!), point(m, m.indices[h % 3 === 2 ? h - 2 : h + 1]!)), 0);
  return { closed: !e.open.length && !e.nonManifold.length && !e.flipped.length, shells: e.shells, openMm };
}

function surface(m: TriMesh, use: (t: number) => boolean) {
  return new TriTree(m.positions, m.indices.filter((_, i) => use(Math.floor(i / 3))));
}

// Both sides are scored in assembly coordinates. Reversing the translation
// gives the same path for assembly. Count blocked launch area, not volume.
export function measure(input: Figure, part: Part, other: Part, chosen: boolean, way: Vec3) {
  const rest = new TriTree(other.positions, other.indices);
  const original = new TriTree(input.positions, input.indices);
  const body = new TriTree(part.positions, part.indices);
  const target = grooveLine(input);
  const raw = rim(part, t => part.source[t] !== -1);
  const { line: actual, specks, longestSpeckMm } = mainRim(raw);
  const visibleLine = exposed(actual, body, rest);
  const mate = mainRim(rim(other, t => other.source[t] !== -1)).line;
  const skin = surface(part, t => part.source[t] !== -1);
  const joint = surface(other, t => other.source[t] === -1);
  let neighbour = 0, wrong = 0, skinMm = 0, behindMm: number | null = null, blocked = 0, support = 0;
  const down = -Math.sin(splitterDefaults.wayUp.overhangDeg * Math.PI / 180);
  let floor = Infinity;
  for (const i of part.indices) floor = Math.min(floor, part.positions[3 * i + 2]!);
  input.truth.forEach((label, t) => {
    if (!!label !== chosen) return;
    const p = centre(input, t);
    if (target.nearest(...p, 2) === Infinity) skinMm = Math.max(skinMm, skin.nearest(...p));
  });
  part.source.forEach((s, t) => {
    const p = centre(part, t), area = triangleArea(part.positions, part.indices, t);
    const a = point(part, part.indices[3 * t]!), b = point(part, part.indices[3 * t + 1]!), c = point(part, part.indices[3 * t + 2]!);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (nz < 2 * area * down && p[2] > floor + 1e-5) support += area;
    let hit = false;
    rest.ray(p, way, (_, d, side) => { if (d > 1e-4 && side === -1) hit = true; });
    if (hit) blocked += area;
    if (s === -1) {
      if (raw.nearest(...p, 2) === Infinity) behindMm = Math.max(behindMm ?? 0, joint.nearest(...p));
      return;
    }
    if (s >= 0 && !!input.truth[s] !== chosen) neighbour += area;
    const paint = part.shown?.[t] ?? s;
    if (paint === -1 || dark(input.rgb, paint < 0 ? likeOf(paint) : paint) !== chosen) wrong += area;
    if (target.nearest(...p, 2) === Infinity) skinMm = Math.max(skinMm, original.nearest(...p));
  });
  // A coarse fan can have all its centroids near the rim. Check its interior vertex too.
  if (behindMm === null) part.source.forEach((s, t) => {
    if (s !== -1) return;
    for (let j = 0; j < 3; j++) {
      const p = point(part, part.indices[3 * t + j]!);
      if (raw.nearest(...p, 2) === Infinity) behindMm = Math.max(behindMm ?? 0, joint.nearest(...p));
    }
  });
  let gapMm = 0;
  for (let i = 0; i < actual.idx.length; i += 3) {
    const a = point(part, actual.idx[i]!), b = point(part, actual.idx[i + 1]!);
    const steps = Math.max(1, Math.ceil(length(a, b) / 0.1));
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      gapMm = Math.max(gapMm, rest.nearest(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])));
    }
  }
  return {
    ...topology(part), ...seam(actual, target),
    specks, longestSpeckMm, rawWorst: seam(raw, target).worst,
    hiddenMm: Math.max(0, lineLength(actual) - lineLength(visibleLine)), skinMm, neighbour, wrong, blocked,
    gapMm, rimMm: seam(actual, mate).worst, behindMm, support
  };
}

// Probe the actual shaft halfway along its exposed depth. The first hit
// must exit material on all four sides. A plate with no peg fails that test.
export function connectors(pegs: readonly PullPeg[], base: TriMesh, way: Vec3) {
  const solid = new TriTree(base.positions, base.indices);
  const [u, v, w] = frameOf(way);
  const widths = pegs.map(peg => {
    const mid = w.map((x, k) => x * (peg.to - peg.deepMm / 2) + u[k]! * peg.at[0] + v[k]! * peg.at[1]);
    const radii = [0, 90, 180, 270].map(turn => {
      const angle = (peg.deg + turn) * Math.PI / 180;
      const dir = u.map((x, k) => x * Math.cos(angle) + v[k]! * Math.sin(angle));
      let first = Infinity, exits = false;
      solid.ray(mid, dir, (_, d, side) => {
        if (d < first) { first = d; exits = side === 1; }
      });
      return exits ? first : 0;
    });
    return 2 * Math.min(...radii);
  });
  const width = widths.length ? Math.min(...widths) : 0;
  return { pegs: widths.filter(x => x > 0).length, width, thin: width + 1e-4 < Math.min(...splitterDefaults.pull.widthsMm) };
}

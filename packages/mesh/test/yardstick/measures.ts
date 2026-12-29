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
  const truth = rim(input, t => !!input.truth[t]);
  const actual = rim(part, t => part.source[t] !== -1);
  const mate = rim(other, t => other.source[t] !== -1);
  const rest = new TriTree(other.positions, other.indices);
  const original = new TriTree(input.positions, input.indices);
  const skin = surface(part, t => part.source[t] !== -1);
  const joint = surface(other, t => other.source[t] === -1);
  let neighbour = 0, wrong = 0, skinMm = 0, behindMm: number | null = null, blocked = 0, support = 0;
  const down = -Math.sin(splitterDefaults.wayUp.overhangDeg * Math.PI / 180);
  let floor = Infinity;
  for (const i of part.indices) floor = Math.min(floor, part.positions[3 * i + 2]!);
  input.truth.forEach((label, t) => {
    if (!!label !== chosen) return;
    const p = centre(input, t);
    if (truth.nearest(...p, 2) === Infinity) skinMm = Math.max(skinMm, skin.nearest(...p));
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
      if (actual.nearest(...p, 2) === Infinity) behindMm = Math.max(behindMm ?? 0, joint.nearest(...p));
      return;
    }
    if (s >= 0 && !!input.truth[s] !== chosen) neighbour += area;
    const paint = part.shown?.[t] ?? s;
    if (paint === -1 || dark(input.rgb, paint < 0 ? likeOf(paint) : paint) !== chosen) wrong += area;
    if (truth.nearest(...p, 2) === Infinity) skinMm = Math.max(skinMm, original.nearest(...p));
  });
  // A coarse fan can have all its centroids near the rim. Check its interior vertex too.
  if (behindMm === null) part.source.forEach((s, t) => {
    if (s !== -1) return;
    for (let j = 0; j < 3; j++) {
      const p = point(part, part.indices[3 * t + j]!);
      if (actual.nearest(...p, 2) === Infinity) behindMm = Math.max(behindMm ?? 0, joint.nearest(...p));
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
    ...topology(part), ...seam(actual, truth), skinMm, neighbour, wrong, blocked,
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

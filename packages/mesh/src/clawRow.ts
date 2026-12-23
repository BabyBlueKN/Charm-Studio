/**
 * Cuts the claws of one foot off as one piece (owner, 2026-12-23: "since they're tiny and together, I would group them at cut them out as
 * one piece"). `inRows` says which claws go together.
 *
 * The claws come off whole, down to the ground, and a low strip under the foot joins them: all of the piece has one colour, and it lies on
 * the plate with all of its underside. It goes straight down out of the foot, and up into it from below. Its own shape holds it in its
 * place: the claws lie against the front of the foot, along the edge of their colour, and the strip lies in a hollow of the sole. The
 * strip shows only from below, and as the floor of the narrow space between two claws, where it is no higher than the shelf of a single
 * claw was.
 *
 * Seen from above, the edge of the foot behind the claws is made even: neither it nor a claw keeps a point narrower than `leastMm`.
 */
import type { CrossSection } from 'manifold-3d';
import { archOf, evened, evenly, LEAST_POINTS, lengthOf } from './claw';
import type { Engine } from './engine';
import { cutInlay, outlineOf, type InlayCut, type InlaySizes, type Shape, type Shaping } from './inlay';
import { scoredAt, type Stand } from './oneBody';
import { neighboursOf } from './regions';
import { connect, triangleArea } from './topology';
import { MeshError, type TriMesh, type Vec3 } from './types';

export interface ClawRowSizes {
  /** Claws go together that are no larger than `mostMm2` each, with no more than `apartMm` between one and the next, which point the same way to within `turnDeg`. */
  mostMm2: number;
  apartMm: number;
  turnDeg: number;
  /** How far the strip goes in behind the claws, mm, and how wide the edge of the sole beside it stays at least. */
  backMm: number;
  wallMm: number;
  /** Nothing that is narrower than this, seen from above, stays on the foot between two claws, nor on a claw, mm. */
  leastMm: number;
}

/** One claw, as `offSole` finds it. */
export interface LooseClaw { triangles: Uint8Array; stand: Stand; mid: Vec3 }
/** Which claws come off together, by their places in the list: each row with its claws in order of the list. A claw with no neighbour is a row of one. */
export function inRows(mesh: TriMesh, claws: readonly LooseClaw[], { mostMm2, apartMm, turnDeg }: Pick<ClawRowSizes, 'mostMm2' | 'apartMm' | 'turnDeg'>): number[][] {
  const { positions: p, indices: x } = mesh, points = claws.map(({ triangles }) => { const on = new Set<number>(); triangles.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) on.add(x[3 * t + k]!); }); return [...on]; });
  const small = claws.map(({ triangles }) => triangles.reduce((s, v, t) => s + (v ? triangleArea(p, x, t) : 0), 0) <= mostMm2), same = Math.cos((turnDeg * Math.PI) / 180), row = claws.map((_, i) => i);
  const box = points.map((of) => [0, 1, 2].map((k): [number, number] => of.reduce(([lo, hi], i): [number, number] => [Math.min(lo, p[3 * i + k]!), Math.max(hi, p[3 * i + k]!)], [Infinity, -Infinity])));
  const near = (a: number, b: number): boolean => {
    const [v, w] = [claws[a]!.stand, claws[b]!.stand];
    if (!small[a] || !small[b] || Math.abs(v.at - w.at) > 1e-6 || v.way[0] * w.way[0] + v.way[1] * w.way[1] < same) return false;
    if (box[a]!.some(([lo, hi], k) => lo - box[b]![k]![1] > apartMm || box[b]![k]![0] - hi > apartMm)) return false;
    return points[a]!.some((i) => points[b]!.some((j) => Math.hypot(p[3 * i]! - p[3 * j]!, p[3 * i + 1]! - p[3 * j + 1]!, p[3 * i + 2]! - p[3 * j + 2]!) <= apartMm));
  };
  for (let a = 0; a < claws.length; a++) for (let b = 0; b < a; b++) if (row[a] !== row[b] && near(a, b)) { const [from, to] = [row[a]!, row[b]!]; row.forEach((r, i) => { if (r === from) row[i] = to; }); }
  return [...new Set(row)].map((r) => row.flatMap((q, i) => (q === r ? [i] : [])));
}
/** A row comes off straight down: what tells it from a claw by itself, which comes off level. `at`: how high its strip is. */
export const rowStand = (at: number): Stand => ({ way: [0, 0, -1], at });
export const isRow = ({ way }: Stand): boolean => way[2] < 0;

/** The middle of a claw: so far in from its edge, as a share of its width, the first that leaves this share of what is seen of it from above. */
const MIDDLES = [0.25, 0.15, 0.05], MIDDLE = 0.1;

type Flat = [number, number];
interface Claw { flat: Flat[][]; root: Flat[]; out: Flat; long: number }

/** The claws are looked at with this much of the foot around them, mm. */
const AROUND_MM = 6;
/** Triangles seen from above are made this much larger, so that no line is left between two of them, mm. */
const SEAL_MM = 0.01;
/** The shape passes this far over the claws, under the ground and in front of them, mm. */
const PAST_MM = 0.3;

/** Each claw as it is seen from above: its skin, the line where it leaves the foot, made even, and the way it points. */
function clawsIn(mesh: TriMesh, mine: Uint8Array, level: number, stepMm: number): Claw[] {
  const { positions: p, indices: x } = mesh, near = neighboursOf(x, p.length / 3), seen = new Uint8Array(mine.length), claws: Claw[] = [];
  for (let start = 0; start < mine.length; start++) {
    if (!mine[start] || seen[start]) continue;
    const one = new Uint8Array(mine.length), todo = [start];
    seen[start] = one[start] = 1;
    for (let i = 0; i < todo.length; i++) for (let k = 0; k < 3; k++) { const o = near[3 * todo[i]! + k]!; if (o >= 0 && mine[o] && !seen[o]) { seen[o] = one[o] = 1; todo.push(o); } }
    // As `archOf` wants it: the second number goes down.
    const line = outlineOf(mesh, one), arch = line && archOf(line.map(([a, b, h]): Vec3 => [a, -h, b]), -level);
    // A crumb of colour beside a claw.
    if (!arch || lengthOf(arch) < LEAST_POINTS * SEAL_MM) continue;
    const half = evenly(arch, Math.max(LEAST_POINTS, Math.round(lengthOf(arch) / stepMm))), root = evened([...half, ...half.slice(1, -1).reverse().map(([a, h, b]): Vec3 => [a, -2 * level - h, b])]).slice(0, half.length).map(([a, , b]): Flat => [a, b]);
    const [a, b] = [root[0]!, root.at(-1)!], wide = Math.hypot(b[0] - a[0], b[1] - a[1]), across: Flat = [(b[1] - a[1]) / wide, (a[0] - b[0]) / wide];
    if (!(wide > 0)) continue;
    let far = 0, back = 0;
    const flat = todo.flatMap((t): Flat[][] => {
      const [q, r, s] = [0, 1, 2].map((k): Flat => { const i = 3 * x[3 * t + k]!; return [p[i]!, p[i + 1]!]; }) as [Flat, Flat, Flat], turn = (r[0] - q[0]) * (s[1] - q[1]) - (s[0] - q[0]) * (r[1] - q[1]);
      for (const v of [q, r, s]) { const out = (v[0] - a[0]) * across[0] + (v[1] - a[1]) * across[1]; far = Math.max(far, out); back = Math.max(back, -out); }
      return Math.abs(turn) < 1e-9 ? [] : [turn < 0 ? [q, s, r] : [q, r, s]];
    }), sign = far > back ? 1 : -1;
    claws.push({ flat, root, out: [sign * across[0], sign * across[1]], long: Math.max(far, back) });
  }
  return claws;
}

/** `chosen`: the claws, some of the triangles of `mesh`. `at`: how high the strip is (z in the model). */
export function cutRow(engine: Engine, mesh: TriMesh, chosen: Uint8Array, { mostAstray, mostLeft: _, ...sizes }: InlaySizes, row: ClawRowSizes, at: number): InlayCut {
  const model = connect({ positions: mesh.positions, indices: mesh.indices }), { mesh: scored, from } = scoredAt(model, at), { positions: p, indices: x } = scored, level = Math.fround(at);
  const high = (t: number): number => (p[3 * x[3 * t]! + 2]! + p[3 * x[3 * t + 1]! + 2]! + p[3 * x[3 * t + 2]! + 2]!) / 3;
  const mine = Uint8Array.from(from, (t, k) => (chosen[model.source[t]!] && high(k) > level ? 1 : 0)), claws = clawsIn(scored, mine, level, sizes.stepMm);
  if (!claws.length) throw new MeshError('bad-pick', 'These claws do not stand on the ground in front of a foot.');
  let ground = Infinity;
  for (let i = 2; i < p.length; i += 3) ground = Math.min(ground, p[i]!);
  const seenAt = claws.flatMap((c) => c.flat.flat()), lo = [0, 1].map((k) => Math.min(...seenAt.map((q) => q[k]!))), hi = [0, 1].map((k) => Math.max(...seenAt.map((q) => q[k]!)));
  const out = claws.reduce((s, c): Flat => [s[0] + c.out[0], s[1] + c.out[1]], [0, 0] as Flat), long = Math.hypot(...out) || 1;

  function* shapes({ own, keep, low, whole, gap, end }: Shaping): Generator<Shape> {
    const S = engine.CrossSection, top = -low + PAST_MM, margin = AROUND_MM + row.backMm, r = row.leastMm / 2;
    const grown = (s: CrossSection, by: number): CrossSection => keep(s.offset(by, 'Round')), opened = (s: CrossSection, by: number): CrossSection => grown(grown(s, -by), by);
    const block = (of: CrossSection, to: number) => own(own(of.extrude(to - ground + PAST_MM)).translate([0, 0, ground - PAST_MM]));
    const box = keep(S.square([hi[0]! - lo[0]! + 2 * margin, hi[1]! - lo[1]! + 2 * margin]).translate([lo[0]! - margin, lo[1]! - margin])), around = own(whole.intersect(block(box, top)));
    const skins = claws.map((c) => grown(keep(S.union(c.flat.map((q) => keep(new S([q]))))), SEAL_MM)), hull = keep(S.hull(skins));
    // A claw is all that lies in front of the line where it leaves the foot. But the front of the foot leans out over the lowest bit of
    // that line, beside the claw: a lane along the sides of the claw is left to it here, and is too narrow to stay beyond that.
    const ahead = claws.map(({ root, out: [a, b], long: l }) => {
      const [q, z] = [root[0]!, root.at(-1)!], wide = Math.hypot(z[0] - q[0], z[1] - q[1]), lane = Math.min(r, wide / 4), way: Flat = [(lane * (z[0] - q[0])) / wide, (lane * (z[1] - q[1])) / wide], far = l + PAST_MM;
      const sides: Flat[] = [[z[0] - way[0], z[1] - way[1]], [z[0] - way[0] + a * far, z[1] - way[1] + b * far], [q[0] + way[0] + a * far, q[1] + way[1] + b * far], [q[0] + way[0], q[1] + way[1]]];
      const line = [...root, ...sides], turn = line.reduce((sum, u, i) => { const v = line[(i + 1) % line.length]!; return sum + u[0] * v[1] - v[0] * u[1]; }, 0);
      return keep(new S([turn < 0 ? line.reverse() : line]));
    });
    // The foot behind them, seen from above. A point of it between two claws is cut off where it gets too narrow, and what of a claw is
    // left beside its line goes with the claw. A square corner stays as it is.
    const seen = keep(keep(around.project()).subtract(keep(S.union(ahead)))), foot = keep(grown(opened(seen, r), r / 2).intersect(seen)).decompose().map(keep).sort((a, b) => b.area() - a.area())[0];
    if (!foot) return;
    // The strip: from the middle of the claws in under the foot. So the foot is wide where it meets the outer sides of the outer ones.
    const middles = claws.map(({ root }, i) => {
      const skin = skins[i]!, [a, b] = [root[0]!, root.at(-1)!];
      return MIDDLES.map((share) => grown(skin, -share * Math.hypot(b[0] - a[0], b[1] - a[1]))).find((s) => s.area() > MIDDLE * skin.area()) ?? skin;
    });
    const inner = keep(S.hull(middles)), sole = grown(keep(keep(keep(around.slice((ground + level) / 2)).intersect(keep(around.slice(level)))).add(hull)), -row.wallMm);
    const strip = opened(keep(keep(keep(S.hull([inner, keep(inner.translate([(-out[0] / long) * row.backMm, (-out[1] / long) * row.backMm]))])).intersect(sole)).add(inner)), row.leastMm);
    if (strip.isEmpty()) return;
    yield {
      solid: own(block(keep(grown(hull, PAST_MM).subtract(foot)), top).add(block(strip, level))), floor: -level, plugMm: level - ground,
      // Room beside the strip and behind it, and over it: there it is not to hold the foot off the ground. The claws lie against the foot.
      rooms: () => [gap > 0 ? block(grown(strip, gap), level + Math.min(end, gap)) : null],
    };
  }
  const cut = cutInlay(engine, { ...scored, source: Int32Array.from(from, (_t, k) => k) }, mine, sizes, null, { way: [0, 0, -1], shapes });
  // Over the strip it has to be the claws, all of them and nothing else: what is under them, down to the ground, comes along.
  let all = 0, left = 0, others = 0;
  mine.forEach((v, t) => { if (v) all += triangleArea(p, x, t); });
  cut.parts.forEach(({ mesh: m, chosen: yes }) => {
    for (let t = 0; t < m.source!.length; t++) {
      const s = m.source![t]!;
      if (s < 0 || yes === !!mine[s] || high(s) <= level) continue;
      if (yes) others += triangleArea(m.positions, m.indices, t);
      else left += triangleArea(m.positions, m.indices, t);
    }
  });
  if (mostAstray !== undefined && Math.max(left, others) > mostAstray * all) throw new MeshError('cut-failed', 'Cut off as one piece, the claws would take skin of the foot with them, or leave some of theirs behind.');
  const names = (s: number): number => { const t = model.source[from[s]!]!; return mesh.source ? mesh.source[t]! : t; };
  return { ...cut, parts: cut.parts.map((q) => ({ ...q, mesh: { ...q.mesh, source: q.mesh.source!.map((s) => (s < 0 ? s : names(s))) } })) };
}

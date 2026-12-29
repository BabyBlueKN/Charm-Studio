/**
 * Opens a gap between a thing (an arm, a braid) and what it is fused to by taking material away, as a fine saw would. Nothing that is seen moves.
 * So it also works where `smallGaps`, which lifts the thing off, finds it too thin to bend or would have to move it too far.
 *
 * The contact is spanned by one smooth sheet (`sheeted`). With it the thing has a whole skin of its own beside the contact, and what goes is all
 * that is nearer to that skin than the gap, on its outside. So the thing keeps its shape and its thickness, nothing further off than the gap can be
 * touched, and what is left is as far away as asked. The room is made as a level of the distance and taken out by the cutting library. All work is
 * on a copy: a MeshError leaves the caller's model as it was.
 */
import { crossings } from './crossings';
import { isFatal, withSolids, type Engine } from './engine';
import { unit } from './jointFace';
import { sheeted, type GapAttachment, type SmallGapSizes } from './smallGaps';
import { neighboursOf } from './regions';
import { connect, edges, volumes, unpinched } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';
import { after, at, cross, dot, face, length, middle, normal, plus, scale, sub } from './vectors';

/** `slitDefaults` explains each. */
export interface SlitSizes {
  gapMm: number;
  marginMm: number;
  giveMm: number;
  clearMm: number;
  rampMm: number;
  reachMm: number;
  joinMm: number;
  bluntShare: number;
  stepMm: number;
  mostCells: number;
  crumbMm3: number;
  colourMm: number;
  strayMm: number;
  evenMm: number;
  brinkMm: number;
  lookMm: number;
}
export interface SlitOptions {
  /** Called again and again. What it throws stops the work; the model stays as it was. */
  tick?: () => void;
}
export interface SlitResult {
  mesh: TriMesh & { source: Int32Array };
  /** The thing, with its new skin. */
  chosen: Uint8Array;
  contacts: number;
  /** The least material left behind the new skin, on either side, further than `brinkMm` from the crease, where it runs out by itself; what is thicker than `lookMm` counts as that. */
  leftMm: number;
}
const noRoom = (): MeshError => new MeshError('held', 'There is no room for an even gap here. Try a smaller gap, or choose a little more or less of the part.');
const loose = (): MeshError => new MeshError('falls-apart', 'The part would come off completely. Choose where it stays joined.');

/** The place on a triangle nearest to `q`. */
export function nearestOn(p: ArrayLike<number>, x: ArrayLike<number>, t: number, q: Vec3): Vec3 {
  const [a, b, c] = [at(p, x[3 * t]!), at(p, x[3 * t + 1]!), at(p, x[3 * t + 2]!)], n = normal(a, b, c), size = dot(n, n);
  if (size > 0) {
    const inside = ([[a, b], [b, c], [c, a]] as const).every(([u, v]) => dot(cross(sub(v, u), sub(q, u)), n) >= 0);
    if (inside) return plus(q, n, -dot(sub(q, a), n) / size);
  }
  let best = a, least = Infinity;
  for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
    const w = sub(v, u), l = dot(w, w), f = l > 0 ? Math.min(1, Math.max(0, dot(sub(q, u), w) / l)) : 0, r = plus(u, w, f), d = length(sub(q, r));
    if (d < least) { least = d; best = r; }
  }
  return best;
}
/** Pulls a sheet as even as a soap film in its border, which stays. */
function film(p: Float32Array, x: readonly number[]): void {
  const round = new Map<number, Set<number>>(), once = new Set<string>();
  x.forEach((a, i) => { const b = x[after(i)]!, key = a < b ? `${a} ${b}` : `${b} ${a}`; for (const [u, v] of [[a, b], [b, a]] as const) { const all = round.get(u); if (all) all.add(v); else round.set(u, new Set([v])); } if (!once.delete(key)) once.add(key); });
  for (const key of once) for (const v of key.split(' ')) round.delete(Number(v));
  const inner = [...round].map(([v, all]) => [v, [...all]] as const);
  for (let turn = 0; turn < TURNS; turn++) for (const [v, all] of inner) for (let k = 0; k < 3; k++) { let sum = 0; for (const u of all) sum += p[3 * u + k]!; p[3 * v + k] = sum / all.length; }
}
const TURNS = 300;
/** How far points of tangled new skin are moved, one after the other, as a share of the most they may: out of the material, below 0 into it, 0 toward those around them. */
const WAYS = [-0.1, -0.5, -1, 0.1, 0.5, 1, 0];

/** Rounding can tie off a speck that hangs by a point: only the largest piece stays. */
function largest(m: TriMesh & { source: Int32Array }): TriMesh & { source: Int32Array } {
  const count = m.source.length, near = neighboursOf(m.indices, m.positions.length / 3), of = new Int32Array(count).fill(-1), sizes: number[] = [];
  for (let t = 0; t < count; t++) if (of[t]! < 0) {
    const work = [t], n = sizes.push(0) - 1;
    of[t] = n;
    while (work.length) { const u = work.pop()!; sizes[n]!++; for (let k = 0; k < 3; k++) { const v = near[3 * u + k]!; if (v >= 0 && of[v]! < 0) { of[v] = n; work.push(v); } } }
  }
  const best = sizes.indexOf(sizes.reduce((a, b) => Math.max(a, b), 0));
  return sizes.length < 2 ? m : connect({ positions: m.positions, indices: m.indices.filter((_, i) => of[Math.floor(i / 3)] === best), source: m.source.filter((_, t) => of[t] === best) });
}

/**
 * Rounding lets thin new triangles at the crease, and where the gap runs out, go through each other by less than a thousandth, or touch at a point.
 * Points of new skin alone are moved there, `most` at most: a little into what they are the skin of, then further, then out of it, then toward the middle
 * of those around them; each until nothing is wrong at it any more.
 */
function untangled(m: TriMesh & { source: Int32Array }, most: number): TriMesh & { source: Int32Array } {
  const { indices: x, source } = m, positions = Float32Array.from(m.positions), fixed = new Uint8Array(positions.length / 3), tries = new Map<number, number>();
  x.forEach((v, i) => { if (source[Math.floor(i / 3)]! >= 0) fixed[v] = 1; });
  let look = (t: number): boolean => source[t]! < 0;
  for (let round = 0; round <= WAYS.length; round++) {
    const places = new Map<string, number>(), twins: number[] = [];
    fixed.forEach((_, v) => { const key = at(positions, v).join(), one = places.get(key); if (one === undefined) places.set(key, v); else twins.push(one, v); });
    const loose = new Set([...crossings(positions, x, look).flatMap((c) => [...at(x, c.a), ...at(x, c.b)]), ...twins].filter((v) => !fixed[v]));
    if (!loose.size) break;
    const around = new Map([...loose].map((v) => [v, { ring: new Set<number>(), out: [0, 0, 0] as Vec3 }])), touched = new Set<number>();
    x.forEach((v, i) => { const s = around.get(v); if (s) { const t = Math.floor(i / 3), [a, b, c] = at(x, t); touched.add(t); s.out = plus(s.out, normal(at(m.positions, a), at(m.positions, b), at(m.positions, c))); for (const w of [a, b, c]) if (w !== v) s.ring.add(w); } });
    for (const [v, { ring, out }] of around) {
      const n = tries.get(v) ?? 0, by = WAYS[Math.min(n, WAYS.length - 1)]!, from = at(m.positions, v), mean = [...ring].reduce<Vec3>((q, w) => plus(q, at(m.positions, w), 1 / ring.size), [0, 0, 0]), way = sub(mean, from), far = length(way);
      tries.set(v, n + 1);
      positions.set(by ? plus(from, unit(out), by * most) : plus(from, way, far > most ? most / far : 1), 3 * v);
    }
    const before = look;
    look = (t) => touched.has(t) || (round > 0 && before(t));
  }
  return { ...m, positions };
}

/** How often the grid of the room is laid anew at most, until no new skin goes through itself. */
const TRIES = 3;
const tangles = (m: TriMesh & { source: Int32Array }): number => crossings(m.positions, m.indices, (t) => m.source[t]! < 0).length;

/** The skin of the thing round one contact, closed by its sheet, with the crease between the two. */
class Skin {
  private readonly tree: TriTree;
  private readonly crease: TriTree;
  /** The way each triangle, side and corner faces; a side and a corner by the triangles that meet there, so that the outside is told apart from the inside everywhere. */
  private readonly faces: Vec3[] = [];
  private readonly sides: Vec3[] = [];
  private readonly corners = new Map<number, Vec3>();
  private readonly even = new Map<string, Vec3>();
  readonly low: Vec3 = [Infinity, Infinity, Infinity];
  readonly high: Vec3 = [-Infinity, -Infinity, -Infinity];
  /** `sheet`: the triangles from here on are the sheet. */
  constructor(private readonly p: Float32Array, private readonly x: Uint32Array, private readonly sheet: number, line: readonly number[], whole: boolean, private readonly reachMm: number, private readonly evenMm: number) {
    this.tree = new TriTree(p, x);
    this.crease = new TriTree(p, Uint32Array.from(line.flatMap((v, i) => (i || whole ? [line.at(i - 1)!, v, v] : []))));
    const both = new Map<string, Vec3>(), key = (i: number): string => { const a = x[i]!, b = x[after(i)]!; return a < b ? `${a} ${b}` : `${b} ${a}`; };
    for (let t = 0; t < x.length / 3; t++) {
      const c = at(x, t).map((v) => at(p, v)) as [Vec3, Vec3, Vec3], n = unit(normal(...c));
      this.faces.push(n);
      for (let k = 0; k < 3; k++) {
        const i = 3 * t + k, u = unit(sub(c[(k + 1) % 3]!, c[k]!)), v = unit(sub(c[(k + 2) % 3]!, c[k]!));
        both.set(key(i), plus(both.get(key(i)) ?? [0, 0, 0], n));
        this.corners.set(x[i]!, plus(this.corners.get(x[i]!) ?? [0, 0, 0], n, Math.acos(Math.max(-1, Math.min(1, dot(u, v))))));
        for (let a = 0; a < 3; a++) { this.low[a] = Math.min(this.low[a]!, c[k]![a]!); this.high[a] = Math.max(this.high[a]!, c[k]![a]!); }
      }
    }
    for (let i = 0; i < x.length; i++) this.sides.push(both.get(key(i))!);
  }
  /** The way the skin faces round a place of the sheet or at the crease, where its small triangles are too ragged to tell one by one. */
  private about(q: Vec3): Vec3 {
    const cell = q.map((v) => Math.round((4 * v) / this.evenMm)) as Vec3, key = cell.join(' '), known = this.even.get(key);
    if (known) return known;
    const c = scale(cell, this.evenMm / 4), e = this.evenMm;
    let sum: Vec3 = [0, 0, 0];
    this.tree.query(c[0] - e, c[1] - e, c[2] - e, c[0] + e, c[1] + e, c[2] + e, (t) => {
      // A large triangle counts as much as fits here.
      const [a, b, d] = at(this.x, t).map((v) => at(this.p, v)) as [Vec3, Vec3, Vec3], far = length(sub(nearestOn(this.p, this.x, t, c), c));
      if (far < e) sum = plus(sum, this.faces[t]!, (1 - far / e) * Math.min(e * e, length(normal(a, b, d))));
    });
    this.even.set(key, sum);
    return sum;
  }
  /** Whether it is further away than `mm`. */
  beyond(q: Vec3, mm: number): boolean { return this.tree.nearest(...q, mm, mm) >= mm; }
  /** How far outside it is, less than nothing inside; how far the place nearest to it is from the crease; and whether that place is on the sheet. */
  from(q: Vec3): { mm: number; creaseMm: number; sheet: boolean } {
    const [mm, t] = this.tree.near(...q), n = nearestOn(this.p, this.x, t, q), c = at(this.x, t).map((v) => at(this.p, v)), whole = length(normal(c[0]!, c[1]!, c[2]!)) || 1;
    // A place whose share of a corner is nothing lies on the side across from it.
    const none = [0, 1, 2].map((k) => length(normal(n, c[(k + 1) % 3]!, c[(k + 2) % 3]!)) / whole < 1e-5), many = none.filter(Boolean).length;
    const way = many === 0 ? this.faces[t]! : many === 1 ? this.sides[3 * t + ((none.indexOf(true) + 1) % 3)]! : this.corners.get(this.x[3 * t + Math.max(0, none.indexOf(false))]!)!;
    const creaseMm = this.crease.nearest(...n, this.reachMm), off = sub(q, n), sheet = t >= this.sheet;
    return { mm: dot(off, mm > Math.min(creaseMm, this.evenMm / 4) && (sheet || creaseMm < this.evenMm / 2) ? this.about(n) : way) < 0 ? -mm : mm, creaseMm, sheet };
  }
}

export function slit(engine: Engine, mesh: TriMesh, chosen: Uint8Array, gaps: SmallGapSizes, sizes: SlitSizes, pin?: GapAttachment, { tick = () => {} }: SlitOptions = {}): SlitResult {
  const { gapMm, marginMm, giveMm, clearMm, rampMm, reachMm, joinMm, stepMm, mostCells, crumbMm3, colourMm, strayMm, evenMm, brinkMm, lookMm, bluntShare } = sizes, wide = gapMm + marginMm;
  if (![gapMm, rampMm, reachMm, joinMm, stepMm, mostCells].every((v) => v > 0) || !(marginMm >= 0) || !(clearMm < wide)) throw new MeshError('bad-pick', 'These sizes for the gap do not fit together.');
  const input = { ...mesh, source: mesh.source ?? Int32Array.from({ length: mesh.indices.length / 3 }, (_, t) => t) };
  const made = sheeted(input, chosen, { ...gaps, gapMm }, pin, tick), { out, side, lines, patch, first0, thingSide, base, attachment } = made, old = made.old + made.fine.caps, paint = out.shown ?? out.source, p = out.positions;
  const joints = new TriTree(base.positions, Uint32Array.from(attachment.flatMap(([a, b]) => [a, b, b])));
  const mid = (t: number): Vec3 => middle(at(p, out.indices[3 * t]!), at(p, out.indices[3 * t + 1]!), at(p, out.indices[3 * t + 2]!));

  const even = p.slice(), skins = lines.map((line, number) => {
    const crease = new TriTree(p, Uint32Array.from(line.ids.flatMap((v, i) => (i || line.whole ? [line.ids.at(i - 1)!, v, v] : [])))), x: number[] = [];
    for (let t = 0; t < old; t++) if (side[t] && (crease.nearest(...mid(t), reachMm + wide) < reachMm + wide || at(out.indices, t).some((v) => crease.nearest(...at(p, v), reachMm + wide) < reachMm + wide))) x.push(t);
    const over: number[] = [];
    patch.forEach((c, i) => { if (c === number && side[old + i]) over.push(...at(out.indices, old + i)); });
    film(even, over);
    const own = x.flatMap((t) => at(out.indices, t));
    return new Skin(even, Uint32Array.from([...own, ...over]), own.length / 3, line.ids, line.whole, reachMm, evenMm);
  });
  tick();

  /** From where to where, outside the skin, the material goes at a place: from a little under the sheet and the brink of the skin beside it, so that no film stays on it, and clear of the rest of the skin. It gets narrower towards where the two stay joined, and where the crease is far, and ends bluntly there (`more`: how far on that is): run out to nothing, the two sides would touch. */
  const room = (skin: Skin, q: Vec3): { mm: number; low: number; high: number; more: number } => {
    const { mm, creaseMm, sheet } = skin.from(q), left = sheet ? reachMm : reachMm - creaseMm, joint = joints.nearest(...q, joinMm), share = Math.min(1, joint / joinMm), on = sheet ? 0 : Math.min(1, Math.max(0, creaseMm / rampMm - 1));
    return { mm, low: share * (on * (clearMm + giveMm) - giveMm), high: wide * share * Math.min(1, Math.max(0, left)), more: Math.min(joint - bluntShare * joinMm, left - bluntShare) };
  };

  // A figure of a million triangles takes much of the memory of the library: each solid is freed as soon as it is used up.
  const cut = withSolids((own) => {
    const id = engine.Manifold.reserveIDs(1 + skins.length), solid = (m: TriMesh, as: number) => own(new engine.Manifold(new engine.Mesh64({
      numProp: 3, vertProperties: Float64Array.from(m.positions), triVerts: m.indices, runIndex: new Uint32Array([0, m.indices.length]), runOriginalID: new Uint32Array([as]), faceID: Uint32Array.from({ length: m.indices.length / 3 }, (_, t) => t),
    })));
    try {
      const whole = solid(mesh, id), attempt = (turn: number) => withSolids((own) => {
        const tools = skins.map((skin) => {
          const low = skin.low.map((v) => v - wide - (2 + turn / TRIES) * stepMm) as Vec3, size = skin.high.map((v, k) => v + wide + 2 * stepMm - low[k]!) as Vec3, step = Math.max(Math.min(stepMm, wide / 1.6), Math.cbrt((size[0] * size[1] * size[2]) / mostCells));
          // Most of the space is far from the skin: that is found out once for a block of it.
          const block = 4 * step, n = size.map((v) => Math.ceil(v / block) + 1) as Vec3, far = new Uint8Array(n[0] * n[1] * n[2]);
          let asked = 0;
          const cell = (v: number, a: 0 | 1 | 2): number => Math.max(0, Math.min(n[a] - 1, Math.floor((v - low[a]) / block))), middleOf = (i: number, a: 0 | 1 | 2): number => low[a] + (i + 0.5) * block;
          const field = (q: Vec3): number => {
            if (++asked % 100_000 === 0) tick();
            const i = cell(q[0], 0), j = cell(q[1], 1), k = cell(q[2], 2), c = (k * n[1] + j) * n[0] + i;
            if (!far[c]) far[c] = skin.beyond([middleOf(i, 0), middleOf(j, 1), middleOf(k, 2)], wide + 0.9 * block + step) ? 2 : 1;
            if (far[c] === 2 || skin.beyond(q, wide + 1.5 * step)) return -wide;
            const r = room(skin, q);
            return Math.min(r.high - r.mm, r.mm - r.low, r.more);
          };
          return own(engine.Manifold.levelSet(field, { min: low, max: plus(low, size) }, step, 0, 0.02 * step));
        });
        tick();
        if (whole.status() !== 'NoError' || tools.some((t) => t.status() !== 'NoError' || t.isEmpty())) throw noRoom();
        const pieces = withSolids((own) => {
          const left = own(whole.subtract(own(engine.Manifold.union(tools))));
          left.status();
          return left.decompose();
        }).map(own).sort((a, b) => b.volume() - a.volume());
        if (!pieces.length) throw noRoom();
        // What the slit leaves behind as dust goes; a piece of any size means that the thing came off.
        if (pieces.slice(1).some((q) => q.volume() > crumbMm3)) throw loose();
        const m = pieces[0]!.getMesh64(), from = new Int32Array(m.triVerts.length / 3).fill(-1);
        for (let r = 0; r < m.runOriginalID.length; r++) if (m.runOriginalID[r] === id) for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) from[t] = m.faceID[t]!;
        // Rounding lets thin new triangles at the crease run through each other by less than a thousandth. And where it touches itself along an edge the points are moved a hair apart, or a file would join them.
        return unpinched(untangled(largest(connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts, source: from })), marginMm / 2));
      });
      // How the grid of the room falls can tie off threads of a hundredth of a millimetre, which tangle. Then it is laid a little to the side.
      let best = attempt(0), bad = tangles(best);
      for (let turn = 1; bad && turn < TRIES; turn++) { const next = attempt(turn), n = tangles(next); if (n < bad) { best = next; bad = n; } }
      return best;
    } catch (e) { if (isFatal(e) || e instanceof MeshError) throw e; throw noRoom(); }
  });
  tick();
  const shape = edges(cut.indices);
  if (shape.open.length || shape.nonManifold.length || shape.flipped.length || shape.shells !== 1 || !(volumes(cut)[0]! > 0)) throw noRoom();

  // Which side each triangle is on, and what it looks like. A strip beside the crease that has the other one's colour is the side it lies on (`sheeted`).
  const own = input.shown ?? input.source, sideOf = new Map<number, [side: number, like: number]>(), backTo = (t: number): number => (first0 ? first0[t]! : t);
  thingSide.forEach((one, t) => { if (made.like[t] !== t || one !== chosen[backTo(t)]) sideOf.set(backTo(t), [one, backTo(made.like[t]!)]); });
  // New skin looks like the skin of its own side, not right at the crease, where the colours of a picture often run into each other.
  const line = new TriTree(p, Uint32Array.from(lines.flatMap((l) => l.ids.flatMap((v, i) => (i || l.whole ? [l.ids.at(i - 1)!, v, v] : [])))));
  const like = [0, 1].map((one) => {
    const mine: number[] = [], clear: number[] = [];
    for (let t = 0; t < old; t++) if (side[t] === one) { mine.push(t); if (line.nearest(...mid(t), colourMm) >= colourMm) clear.push(t); }
    const from = clear.length ? clear : mine, tree = new TriTree(p, Uint32Array.from(from.flatMap((t) => at(out.indices, t))));
    return (q: Vec3): number => paint[from[tree.nearestTriangle(...q)]!]!;
  });
  const cutMid = (t: number): Vec3 => middle(at(cut.positions, cut.indices[3 * t]!), at(cut.positions, cut.indices[3 * t + 1]!), at(cut.positions, cut.indices[3 * t + 2]!));
  /** On which side of the gap a place is. */
  const onThing = (q: Vec3): number => { const r = skins.map((skin) => room(skin, q)).reduce((a, b) => (Math.abs(b.mm) < Math.abs(a.mm) ? b : a)); return Number(r.mm < (r.low + r.high) / 2); };
  const count = cut.source.length, source = new Int32Array(count), shown = new Int32Array(count), is = new Uint8Array(count), madeOf = (s: number): number => (s >= 0 ? -2 - s : s);
  /** Where the sheets end inside: the sides only one of their triangles has, but for the crease. And the crease beside them that stays joined. */
  const ends = lines.flatMap(({ ids, whole, rest }, number) => {
    const once = new Map<string, [number, number]>(), key = (a: number, b: number): string => (a < b ? `${a} ${b}` : `${b} ${a}`);
    patch.forEach((c, i) => { if (c === number && !side[old + i]) for (let k = 3 * (old + i), e = k + 3; k < e; k++) { const a = out.indices[k]!, b = out.indices[after(k)]!; if (!once.delete(key(a, b))) once.set(key(a, b), [a, b]); } });
    ids.forEach((v, i) => { if (i || whole) once.delete(key(ids.at(i - 1)!, v)); });
    return [...once.values(), ...rest].flatMap(([a, b]) => [a, b, b]);
  });
  // Away from where they are joined, on the outside and across the inside, the two do not hang together: else they are not free. What hangs together is on one side.
  const across = new TriTree(p, Uint32Array.from(ends)), near = neighboursOf(cut.indices, cut.positions.length / 3), apart = new Map<number, number>();
  const seen = Uint8Array.from({ length: count }, (_, t) => { const q = cutMid(t); return Number(joints.nearest(...q, 2 * joinMm) < 2 * joinMm || across.nearest(...q, 2 * joinMm) < 2 * joinMm); }), areas: { made: number[]; share: number[][] }[] = [];
  for (let s = 0; s < count; s++) if (!seen[s] && cut.source[s]! < 0) {
    const work = [s], area = { made: [] as number[], share: skins.map(() => [0, 0]) };
    seen[s] = 1;
    while (work.length) {
      const t = work.pop()!;
      if (cut.source[t]! < 0) { const q = cutMid(t), all = skins.map((skin) => Math.abs(skin.from(q).mm)); area.made.push(t); area.share[all.indexOf(all.reduce((a, b) => Math.min(a, b)))]![onThing(q)]!++; }
      for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (!seen[o]) { seen[o] = 1; work.push(o); } }
    }
    areas.push(area);
  }
  skins.forEach((_, i) => { const most = [0, 1].map((one) => areas.reduce((m, a, j) => (a.share[i]![one]! > (areas[m]?.share[i]![one] ?? 0) ? j : m), -1)); if (most[0] === most[1] && most[0]! >= 0) throw noRoom(); });
  for (const { made, share } of areas) { const sum = share.reduce((m, [a, b]) => m + b! - a!, 0); for (const t of made) apart.set(t, Number(sum > 0)); }
  tick();
  let differs = !!input.shown;
  for (let t = 0; t < count; t++) {
    const f = cut.source[t]!;
    if (f >= 0) {
      const other = sideOf.get(f);
      source[t] = input.source[f]!; shown[t] = other && other[1] !== f ? madeOf(own[other[1]]!) : own[f]!; is[t] = other ? other[0] : chosen[f]!;
      const q = cutMid(t);
      if (line.nearest(...q, strayMm) < strayMm && joints.nearest(...q, joinMm) >= joinMm) is[t] = onThing(q);
      if (shown[t] !== source[t]) differs = true;
      continue;
    }
    const q = cutMid(t);
    is[t] = apart.get(t) ?? onThing(q);
    source[t] = shown[t] = madeOf(like[is[t]!]!(q));
  }

  // How much is left behind the new skin, straight in from it.
  const tree = new TriTree(cut.positions, cut.indices);
  let leftMm = lookMm;
  for (let t = 0; t < count; t++) if (cut.source[t]! < 0) {
    const n = unit(face(cut, t)), mid = cutMid(t);
    if (length(face(cut, t)) < 1e-3 || line.nearest(...mid, brinkMm) < brinkMm) continue;
    tree.ray(plus(mid, n, -1e-3), scale(n, -1), (u, d, way) => { if (u !== t && way > 0 && d < leftMm) leftMm = d; }, leftMm);
  }
  return { mesh: { positions: cut.positions, indices: cut.indices, source, ...(differs && { shown }) }, chosen: is, contacts: lines.length, leftMm };
}

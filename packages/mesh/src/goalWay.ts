/**
 * How a part should lie for a purpose (W-65, slice 6): so that it looks best, or so that its thinnest places hold best. `wayUp.ts` finds the
 * ways a part can lie and the usual one of them; here each way gets what a person would ask about it, and the best for the purpose is taken.
 *
 * WHAT IS COMPUTED, from the triangles, on a grid: skin that shows and rests on support, skin that shows and lies so flat that its layer steps are wide, the
 * height, the space below overhangs, and the cross sections of the part in many directions (their area, how stiff they are, how much hangs beyond them).
 * WHAT IS A RULE OF THUMB: what a slicer makes of that space (`supportGrams`, fitted to a few slices); that a mark is worse than a
 * step (`markTimes`); that what hangs beyond a section pulls on it by its size (`Weak.weak`); and that a print holds half as well across its layers as
 * along them (`acrossShare`). So the numbers compare one way with another for the same part. They are no loads, and NOTHING HERE HAS BEEN PRINTED.
 */
import { growthOf, standing, type Growth, type Standing, type StandSizes } from './stand';
import { turnedTo, turnTo } from './standWay';
import type { TriMesh, Vec3 } from './types';
import { layerAngle, waysAround, type WaySizes, type WayUp } from './wayUp';

export interface GoalSizes {
  /** Skin flatter than this, from level, shows its layer steps, degrees: as `ShellWaySizes.flatDeg`. */
  flatDeg: number;
  /** Grams of support for a space of 1 mm3 below what hangs over; it grows with the space to the power of 2/3, as the branches of a tree join. */
  supportGrams: number;
  /** A mm2 with marks of support counts as so many mm2 of wide steps; and so does each g of support, in mm2. */
  markTimes: number;
  gramMm2: number;
  /** Looks: another way than the usual one has to take at least this share, and this many mm2, off what is counted. */
  leastShare: number;
  leastMm2: number;
  /** Skin that faces down by more than `underDeg`, from upright, once the figure is together is seen only from below: a mark or a step there counts `underTimes`. In the lowest `underMm` the figure stands on it, and nobody sees it. */
  underTimes: number;
  underMm: number;
  underDeg: number;
  /** A print holds this much across its layers of what it holds along them. */
  acrossShare: number;
  /** Places this weak and more are looked at (`Weak.weak`), and beside the weakest only those at least `besideShare` as weak; with at least this much beyond them, mm3. */
  weakFrom: number;
  /** What lies beyond reaches out at least this many times as far as the place is thick: an arm does, a shell or a low dome does not. */
  outTimes: number;
  besideShare: number;
  leastMm3: number;
  /** Strong: ways within this much of the strongest are as good, and the usual way stays when it is one of them. */
  strongNear: number;
  /** A part whose cut faces are this share of its surface sits in a seat that holds it all round, so nothing pulls at its narrow places. */
  seatShare: number;
  /** A way lies firmly with at least so much of the part on the plate, mm2, and when it stands by itself. One that does not counts this many times as much. One that would stand on a point is never taken for its looks or to be simple, whatever it saves: what is made for that is a dome with its brace (`brace.ts`). */
  firmMm2: number;
  loose: number;
  /** Simple: a part that does not lie firmly is laid so that it does when that costs at most so many g of support more. */
  firmGrams: number;
  /** Ways that are looked at closely, and as many again of those with something flat on the plate, at least so far from each other, degrees. */
  tries: number;
  apartDeg: number;
}

/** A narrow place: what is beyond it can break off there. */
export interface Weak {
  at: Vec3;
  /** Which way it is pulled: across its narrowest section. */
  pull: Vec3;
  areaMm2: number;
  /** What hangs beyond it, mm3, and how far it reaches, mm. */
  beyondMm3: number;
  reachMm: number;
  /**
   * How badly it is off: what is beyond (as an area) times how far it reaches, over how well the section holds against bending. Has no unit and is the same for
   * a part and its twin twice as large: a cube cut in half has 1.9, a round peg as long as it is wide 8.7, one twice as long 28.
   */
  weak: number;
}

export interface GoalWay extends WayUp {
  /** Of the slicer's support, about. */
  grams: number;
  /** Skin that shows: resting on support, how much of that is seen only from below, and so flat that its layer steps are wide, mm2. */
  marksMm2: number;
  underMm2: number;
  stepsMm2: number;
  /** 1: at every narrow place the layers run along the pull; `acrossShare`: at the worst one straight across it. 1 for a part without narrow places. */
  along: number;
}
/** One that was looked at closely. */
export type GoalTry = GoalWay & { stands: Standing; firm: boolean; /** Firm, or it wobbles on something flat, which a brim or a prop can put right. */ fair: boolean };
export interface GoalWays {
  usual: GoalTry;
  /** The best ones first, never none: the last is the usual way. */
  looks: GoalTry[];
  simple: GoalTry[];
  strong: GoalTry[];
  weak: Weak[];
  /** The same for any other way it can lie. */
  rate(down: Vec3): GoalWay;
}

/**
 * What of a part shows once the figure is put together and stands on a table: 0 shows, 1 is seen by nobody (faces a cut made, `source` -1, and what it stands on), 2 is
 * seen only from below. `tableMm`: the lowest place of the whole figure, whose parts lie as they do in it.
 */
export function showing({ positions: p, indices: x, source }: TriMesh & { source: ArrayLike<number> }, tableMm: number, { underMm, underDeg }: Pick<GoalSizes, 'underMm' | 'underDeg'>): Uint8Array {
  const steep = Math.sin((underDeg * Math.PI) / 180);
  return Uint8Array.from({ length: x.length / 3 }, (_, t) => {
    if (source[t] === -1) return 1;
    const { n } = faceOf(p, x, t);
    return -n[2] <= steep ? 0 : Math.max(...[0, 1, 2].map((k) => p[3 * x[3 * t + k]! + 2]!)) > tableMm + underMm ? 2 : 1;
  });
}
function faceOf(p: Float32Array, x: Uint32Array, t: number): { n: Vec3; area: number } {
  const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  const m: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...m) || 1;
  return { n: [m[0] / l, m[1] / l, m[2] / l], area: l / 2 };
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Directions all round, evenly; for a section one half of them is enough. */
const HALF = 48;
const spread = (n: number): Vec3[] => Array.from({ length: n }, (_, i) => { const z = 1 - (i + 0.5) / n, r = Math.sqrt(1 - z * z), f = i * Math.PI * (3 - Math.sqrt(5)); return [r * Math.cos(f), r * Math.sin(f), z]; });
/** Sections are looked at in this many cells across: enough to tell a neck from a trunk. */
const SECTION = { firstLayerMm: 0.2, cellMm: 0.25, cells: 72, curlDeg: 50 };

/** The weakest sections across one direction, each with what is beyond it. `worst`: weaker than this, or it is left out. */
function sectionsAcross(mesh: TriMesh, down: Vec3, worst: number, leastMm3: number): Weak[] {
  const laid = turnedTo(mesh, down), g: Growth = growthOf(laid, SECTION), { regions, stepMm } = g, to: number[][] = regions.map((r) => [...r.from]);
  regions.forEach((r, i) => { for (const f of r.from) to[f]!.push(i); });
  const all = regions.reduce((n, r) => n + r.areaMm2 * stepMm, 0), seen = new Int32Array(regions.length).fill(-1), out: Weak[] = [];
  let reach = g.heightMm;
  for (let k = 0; k < 2; k++) { let lo = Infinity, hi = -Infinity; for (let i = k; i < laid.positions.length; i += 3) { lo = Math.min(lo, laid.positions[i]!); hi = Math.max(hi, laid.positions[i]!); } reach = Math.hypot(reach, hi - lo); }
  // How well a section holds against bending over its thin side: its stiffness over half its thickness.
  const holds = (i: number): number => { const { least, areaMm2 } = regions[i]!; return (2 * least) / Math.sqrt((12 * least) / areaMm2); };
  let least = worst;
  const order = regions.map((_, i) => i).sort((a, b) => holds(a) - holds(b));
  for (const i of order) {
    const r = regions[i]!, S = holds(i), ups = to[i]!.filter((q) => regions[q]!.layer > r.layer);
    // Even with half of the part as far away as it goes it would not be weak enough: nor are those that hold better.
    if (((all / 2) ** (2 / 3) * reach) / S < least) break;
    if (!ups.length || !r.from.length) continue;
    // What is above it, without going through it. When that comes back below, it hangs together another way too.
    const side = [...ups];
    let mm3 = 0, far = 0, round = false;
    for (const q of ups) seen[q] = i;
    for (let k = 0; k < side.length; k++) {
      const q = regions[side[k]!]!;
      mm3 += q.areaMm2 * stepMm;
      for (const n of to[side[k]!]!) if (n !== i && seen[n] !== i) { seen[n] = i; side.push(n); }
    }
    for (const f of r.from) if (seen[f] === i) round = true;
    if (round) continue;
    const above = mm3 <= (all - r.areaMm2 * stepMm) / 2;
    if (!above) {
      side.length = mm3 = 0;
      for (const f of r.from) { side.push(f); seen[f] = -2 - i; }
      for (let k = 0; k < side.length; k++) {
        mm3 += regions[side[k]!]!.areaMm2 * stepMm;
        for (const n of to[side[k]!]!) if (n !== i && seen[n] !== -2 - i) { seen[n] = -2 - i; side.push(n); }
      }
    }
    if (mm3 < leastMm3) continue;
    for (const k of side) { const q = regions[k]!; far = Math.max(far, Math.hypot(q.x - r.x, q.y - r.y, (q.layer - r.layer) * stepMm)); }
    const weak = (mm3 ** (2 / 3) * far) / S;
    if (weak < least) continue;
    out.push({ at: [r.x, r.y, (r.layer + 0.5) * stepMm], pull: [0, 0, 1], areaMm2: r.areaMm2, beyondMm3: mm3, reachMm: far, weak });
    least = Math.max(least, weak * 0.3);
  }
  return out.map((w) => ({ ...w, ...backTo(mesh, down, w.at) }));
}
/** A place of the turned part, in the part's own place; and the way that was up. */
function backTo(mesh: TriMesh, down: Vec3, at: Vec3): { at: Vec3; pull: Vec3 } {
  const rows = turnTo(down), p = mesh.positions;
  let low = Infinity;
  for (let i = 0; i < p.length; i += 3) low = Math.min(low, rows[2][0] * p[i]! + rows[2][1] * p[i + 1]! + rows[2][2] * p[i + 2]!);
  const q: Vec3 = [at[0], at[1], at[2] + low];
  return { at: [0, 1, 2].map((k) => rows.reduce((sum, row, j) => sum + row[k]! * q[j]!, 0)) as Vec3, pull: rows[2] };
}

/** The narrow places of a part, the weakest first: arms, tails, necks, and pegs that are one piece with it. */
export function weakPlaces(mesh: TriMesh, { weakFrom, outTimes, besideShare, leastMm3 }: Pick<GoalSizes, 'weakFrom' | 'outTimes' | 'besideShare' | 'leastMm3'>): Weak[] {
  const found: Weak[] = [], look = (d: Vec3): void => { found.push(...sectionsAcross(mesh, d, weakFrom, leastMm3).filter((w) => w.reachMm >= outTimes * Math.sqrt((4 * w.areaMm2) / Math.PI))); };
  for (const d of spread(HALF)) look(d);
  /** One of each place: sections that lie near each other for their size cut off the same thing. */
  const places = (): Weak[] => {
    const out: Weak[] = [];
    for (const w of found.sort((a, b) => b.weak - a.weak)) if (w.weak >= besideShare * found[0]!.weak && !out.some((o) => Math.hypot(...o.at.map((v, k) => v - w.at[k]!)) < Math.max(o.reachMm, w.reachMm, Math.sqrt(o.areaMm2)))) out.push(w);
    return out.slice(0, 4);
  };
  // The way of the pull more closely: the narrowest section lies straight across what it holds.
  for (const lean of [0.16, 0.07]) for (const { pull } of places()) {
    for (const d of around(pull, lean)) look(d);
  }
  return places();
}

/** How well the layers run along the pull at the narrow places, when `down` points to the plate: the place that is worst off counts. */
export function alongPull(weak: readonly Weak[], down: Vec3, acrossShare: number): number {
  if (!weak.length) return 1;
  const most = Math.max(...weak.map((w) => w.weak));
  return Math.min(1, ...weak.map((w) => ((1 - (1 - acrossShare) * Math.sin((layerAngle(down, w.pull) * Math.PI) / 180) ** 2) * most) / w.weak));
}

/** What is known of a part, for every way it can lie. `shows`: of each triangle, by `showing`. `usual`: what points down in the usual way. */
export function goalWays(mesh: TriMesh, shows: Uint8Array, usual: Vec3, lay: WaySizes, stand: StandSizes, sizes: GoalSizes): GoalWays {
  const { positions: p, indices: x } = mesh, n = x.length / 3, flat = Math.cos((sizes.flatDeg * Math.PI) / 180), up = new Float32Array(5 * n);
  let shown = 0, cut = 0, whole = 0;
  for (let t = 0; t < n; t++) {
    const { n: m, area } = faceOf(p, x, t);
    whole += area;
    if (shows[t] === 1) cut += area;
    else up.set([...m, area, shows[t]! ? sizes.underTimes : 1], 5 * shown++);
  }
  const weak = cut > sizes.seatShare * whole ? [] : weakPlaces(mesh, sizes), { all, more } = waysAround(mesh, lay, shows);
  const know = (w: WayUp): GoalWay & { bad: number } => {
    const [a, b, c] = w.down, marksMm2 = w.skinTouchedMm2, underMm2 = w.underTouchedMm2 ?? 0, grams = sizes.supportGrams * w.supportMm3 ** (2 / 3);
    let stepsMm2 = 0, steps = 0;
    // Straight level skin has no steps at all: it is one layer.
    for (let i = 0; i < 5 * shown; i += 5) { const over = -(up[i]! * a + up[i + 1]! * b + up[i + 2]! * c); if (over > flat && over < 0.9999) { stepsMm2 += up[i + 3]!; steps += up[i + 3]! * up[i + 4]!; } }
    return { ...w, grams, marksMm2, underMm2, stepsMm2, along: alongPull(weak, w.down, sizes.acrossShare), bad: sizes.markTimes * (marksMm2 - (1 - sizes.underTimes) * underMm2) + steps + sizes.gramMm2 * grams + w.shutInMm3 / 5 };
  };
  const cos = Math.cos((sizes.apartDeg * Math.PI) / 180), known = all.map(know), byLooks = (): typeof known => known.sort((a, b) => a.bad - b.bad);
  for (const lean of [0.16, 0.07]) known.push(...more(byLooks().slice(0, 4).flatMap(({ down }) => around(down, lean))).map(know));
  const looked = new Map<Vec3, Standing>();
  const closely = <T extends GoalWay>(w: T): T & GoalTry => {
    const stands = looked.get(w.down) ?? standing(turnedTo(mesh, w.down), stand);
    looked.set(w.down, stands);
    const flat = w.contactMm2 >= sizes.firmMm2;
    return { ...w, stands, firm: flat && stands.verdict === 'stands', fair: flat && stands.verdict !== 'falls' };
  };
  type Known = (typeof known)[number];
  const counted = (w: Known & GoalTry, count: (w: Known) => number): number => count(w) * (w.firm ? 1 : sizes.loose);
  /** The best few that differ, and the best few with something flat on the plate, in the order of what they count for. */
  const best = (list: Known[], count: (w: Known) => number, takes: (w: Known & GoalTry) => boolean): GoalTry[] => {
    const few: Known[] = [];
    for (const from of [list, list.filter((w) => w.contactMm2 >= sizes.firmMm2)]) {
      let n = 0;
      for (const w of from) if (n < sizes.tries && !few.some((o) => dot(o.down, w.down) > cos && o.contactMm2 >= Math.min(w.contactMm2, sizes.firmMm2))) { few.push(w); n++; }
    }
    return few.map(closely).filter(takes).sort((a, b) => counted(a, count) - counted(b, count)).map(({ bad: _, ...w }) => w);
  };
  const first = closely(know(more([usual])[0]!)), { bad: _, ...as } = first, badly = (w: Known): number => w.bad, now = counted(first, badly);
  /* Simple: hardly any support, low, few marks; and flat and firm on the plate, which the usual way need not be. */
  const plain = (w: Known): number => w.grams + 0.02 * w.heightMm + w.marksMm2 / 300;
  /* Strong: layers along the pull, and of ways that are as good in that the one with least support. */
  const most = Math.max(as.along, ...known.map((w) => w.along));
  return {
    usual: as, weak, rate: (down) => { const { bad: __, ...w } = know(more([down])[0]!); return w; },
    looks: [...best(byLooks(), badly, (w) => w.fair && counted(w, badly) <= now - Math.max(sizes.leastMm2, sizes.leastShare * now)), as],
    simple: [...(as.firm ? [] : best([...known].sort((a, b) => plain(a) - plain(b)), plain, (w) => w.fair && w.grams <= as.grams + sizes.firmGrams)), as],
    strong: [...(as.along < most - sizes.strongNear ? best(known.filter((o) => o.along >= most - sizes.strongNear / 2).sort((a, b) => a.costMm3 - b.costMm3), (w) => w.costMm3, () => true) : []), as],
  };
}
/** Six directions round one, leaning away from it. */
function around(at: Vec3, lean: number): Vec3[] {
  const e: Vec3 = Math.abs(at[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], l = Math.hypot(...e.map((v, k) => v - dot(e, at) * at[k]!)), u = e.map((v, k) => (v - dot(e, at) * at[k]!) / l) as Vec3, v: Vec3 = [at[1] * u[2] - at[2] * u[1], at[2] * u[0] - at[0] * u[2], at[0] * u[1] - at[1] * u[0]];
  return Array.from({ length: 6 }, (_, i) => { const d = at.map((q, k) => q + lean * (Math.cos((i * Math.PI) / 3) * u[k]! + Math.sin((i * Math.PI) / 3) * v[k]!)) as Vec3, n = Math.hypot(...d); return d.map((q) => q / n) as Vec3; });
}

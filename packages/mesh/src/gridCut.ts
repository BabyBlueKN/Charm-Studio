/**
 * A part larger than the plate, cut into a grid of pieces that slide into each other.
 *
 * The planes are upright or level; the level ones go all the way through, and each layer between them has upright ones of its own (`gridPlaces.ts` chooses them). Pieces side by side in one layer get a rail that is wider at its end than at its root, upright along the
 * face between them: it prints without support, as the piece stands or upside down, and the pieces go together straight down. The groove for it opens
 * in a level cut face, where nobody sees it, and in the underside only where there is no such face with room. Layers go straight down onto each other and
 * get no rail: their faces are level, and pegs find room there as between any two parts (`pegs.ts`).
 *
 * The rail starts at the level face and has solid walls all round. Where the face between two pieces does not reach that far, as in an arm
 * that is cut in the air, a rail could not be slid in: these stay flat, for a peg or for glue, and it is said.
 *
 * What a plane leaves of a finger or a hem, too small or thin to be handled, goes with the piece beside it that it has most in common with.
 */
import type { Manifold } from 'manifold-3d';
import { prepare, read, type Local, type Own } from './cut';
import { withSolids, type Engine } from './engine';
import { checkCut, refusal } from './gates';
import { sectionOf } from './snugPeg';
import { edges } from './topology';
import { MeshError, type Vec3 } from './types';

/** Allow one rail per cut axis in the outer layers. Only an inside piece in a middle layer gets room on both sides. */
export function railRoomMm(sizes: { spareMm: { side: number } }, from: number, to: number, sides: number): number {
  return sizes.spareMm.side * Math.min(sides, from > 0 && to < 1 ? 2 : 1);
}

export interface GridBox { min: Vec3; max: Vec3 }
/** How many pieces across, deep and up. */
export type GridCounts = [number, number, number];
/** Where the cuts lie, as shares of the part's own box, so that they go with it when it is made larger: the level ones from the bottom up, and for each layer between them the upright ones, across and deep. */
export interface GridCuts { up: number[]; layers: { x: number[]; y: number[] }[] }
/** One of them: across (0), deep (1) or level (2), which layer it is in, and where in its list. */
export interface GridPlane { k: 0 | 1 | 2; layer: number; index: number; share: number }
export interface GridSizes {
  /** At most so many pieces each way. */
  most: number;
  /** A piece keeps this far from the sides of the plate and the top of the printer, mm: a rail stands out of it as well. */
  edgeMm: number;
  /** Maximum rail depth for checking joins near the plate limit. Older steps checked only the body. */
  railReachMm?: number;
  /** Rails, the largest first: how wide at the root and at the end, and how far it stands out. */
  rails: readonly { rootMm: number; headMm: number; deepMm: number }[];
  /** Solid round a rail and its groove, mm. */
  wallMm: number;
  /** A rail is at least so long, and no longer than this: a long one jams. */
  leastLongMm: number;
  mostLongMm: number;
  /** A second one stands at least so far from the first, mm. */
  apartMm: number;
  /** The groove is wider by this for its first bit, where the first layer spreads on the plate. */
  mouthMm: number;
  /** A piece smaller or thinner than this goes with the one beside it. */
  leastMm3: number;
  leastThickMm: number;
  /** One smaller than this share of the main piece at its place in the grid, and cut off from it, as well, where the two still fit the printer. */
  asideShare: number;
  /** Such a one is held by a face of at least this share of its size (its volume to the power 2/3), or it would break off. */
  holdShare: number;
}
/** `mostMm`: what fits the printer, the plate either way round: a piece takes in what is cut off beside it only as long as it does. */
export interface GridAsk { cuts: GridCuts; gapMm: number; endGapMm: number; mostMm: Vec3 }
export interface GridPart { mesh: Local; cell: GridCounts; railRoots?: { axis: number; at: number; out: number }[] }
/** `rails`: how many hold these two; 0: the face between them is flat. `level`: one stands on the other. `bare`: only with the end of a rail, or where two touch in passing. */
export interface GridJoint { parts: [number, number]; rails: number; level: boolean; areaMm2: number; bare?: true }
export interface GridCut { parts: GridPart[]; joints: GridJoint[]; /** Bits that went with the piece beside them. */ joined: number; /** The first of the two lies in a hollow of the second: they go in together. */ caught: [number, number][] }

/** The rail goes this far into its own piece, so that the two are one, mm. */
const INTO = 0.5;
/** How closely the room for a rail is looked at: along the face, and up it, mm. */
const STEP: readonly [number, number] = [0.5, 0.5];
/** Two pieces have a face in common where one, moved this far, lies in the other, mm. */
const TOUCH = 0.05;
const LEAST_FACE = 1;
/** Pieces are slid apart by these shares of the layer to see that nothing catches. */
const SLIDES = [0.02, 0.1, 0.25, 0.5, 0.75, 1];
const CATCH_MM3 = 0.05;
/** One piece is moved past another in steps of half the lower of the two, at least so large (mm) and at most so many. */
const LEAST_STEP = 0.5, MOST_STEPS = 60;

export function boxOf({ positions: p }: { positions: Float32Array }): GridBox {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i]! < min[k]!) min[k] = p[i]!; if (p[i]! > max[k]!) max[k] = p[i]!; }
  return { min, max };
}
/** The fewest pieces that fit the printer as they stand, the plate either way round; null when that takes more than `most` one way. */
export function countsFor({ min, max }: GridBox, plate: { widthMm: number; depthMm: number; heightMm: number }, { edgeMm, most }: Pick<GridSizes, 'edgeMm' | 'most'>): GridCounts | null {
  const need = (k: number, mm: number): number => { const room = mm - 2 * edgeMm; return room > 0 ? Math.max(1, Math.ceil((max[k]! - min[k]!) / room - 1e-6)) : Infinity; };
  const up = need(2, plate.heightMm), ways = [[plate.widthMm, plate.depthMm], [plate.depthMm, plate.widthMm]].map(([w, d]): GridCounts => [need(0, w!), need(1, d!), up]);
  const best = ways.reduce((a, b) => (b[0] * b[1] < a[0] * a[1] ? b : a));
  return best.every((n) => n <= most) ? best : null;
}
/** So many pieces each way, all alike. */
export const evenCuts = ([x, y, z]: GridCounts): GridCuts => {
  const list = (n: number): number[] => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
  return { up: list(z), layers: Array.from({ length: z }, () => ({ x: list(x), y: list(y) })) };
};
/** The most pieces across and deep in any layer, and how many layers. */
export const countsOf = ({ up, layers }: GridCuts): GridCounts => [Math.max(...layers.map((l) => l.x.length + 1)), Math.max(...layers.map((l) => l.y.length + 1)), up.length + 1];
/** How many pieces it gives where each place of the grid has one. */
export const piecesOf = ({ layers }: GridCuts): number => layers.reduce((n, l) => n + (l.x.length + 1) * (l.y.length + 1), 0);
/** All of them, the level ones first: the place in this list names one. */
export const planesOf = ({ up, layers }: GridCuts): GridPlane[] => [...up.map((share, index): GridPlane => ({ k: 2, layer: index, index, share })), ...layers.flatMap(({ x, y }, layer) => ([x, y] as const).flatMap((list, k) => list.map((share, index): GridPlane => ({ k: k as 0 | 1, layer, index, share }))))];
const risesIn = (list: readonly number[]): boolean => list.every((v, i) => v > (i ? list[i - 1]! : 0) && v < 1);

interface Cell { solid: Manifold; cell: GridCounts }

export function gridCut(engine: Engine, model: Local, { cuts, gapMm, endGapMm, mostMm }: GridAsk, sizes: GridSizes): GridCut {
  const counts = countsOf(cuts);
  if (cuts.layers.length !== counts[2] || ![cuts.up, ...cuts.layers.flatMap((l) => [l.x, l.y])].every(risesIn) || counts.some((n) => n > sizes.most) || counts.every((n) => n === 1)) throw new MeshError('bad-pick', 'Choose two pieces or more in one direction.');
  return withSolids((own) => {
    const box = boxOf(model), { originalId, bodies } = prepare(engine, model, own), at = (k: number, share: number): number => box.min[k]! + share * (box.max[k]! - box.min[k]!);
    const levels = cuts.up.map((v) => at(2, v)), sides = cuts.layers.map((l) => [l.x.map((v) => at(0, v)), l.y.map((v) => at(1, v))] as const);
    let cells: Cell[] = [];
    for (const b of bodies) {
      let now: Cell[] = [{ solid: b.solid(), cell: [0, 0, 0] }];
      for (const k of [2, 0, 1] as const) now = now.flatMap(({ solid: whole, cell }) => {
        // The part above a plane goes on to the next one.
        const out: Cell[] = [], normal = along(k, 1), list = k === 2 ? levels : sides[cell[2]]![k];
        let solid = whole;
        for (let i = 0; i <= list.length && !solid.isEmpty(); i++) {
          const [above, below] = i < list.length ? (solid.splitByPlane(normal, list[i]!).map(own) as [Manifold, Manifold]) : [null, solid];
          if (!below.isEmpty()) out.push({ solid: below, cell: cell.map((v, q) => (q === k ? i : v)) as GridCounts });
          if (!above) break;
          solid = above;
        }
        return out;
      });
      cells.push(...now.flatMap(({ solid, cell }) => solid.decompose().map((q) => ({ solid: own(q), cell }))));
    }
    // In the order in which they are put together: layer by layer.
    const rank = ({ cell: [x, y, z] }: Cell): number => (z * sizes.most + y) * sizes.most + x;
    cells.sort((a, b) => rank(a) - rank(b) || b.solid.volume() - a.solid.volume());
    const addRails = (cells: Cell[], own: Own) => {
      const roots = cells.map((): NonNullable<GridPart['railRoots']> => []);
      const joints: GridJoint[] = [], held = cells.map((c) => c.solid);
      for (let a = 0; a < cells.length; a++) for (let b = a + 1; b < cells.length; b++) {
        const k = beside(cells[a]!.cell, cells[b]!.cell);
        if (k < 0 || !near(cells[a]!.solid, cells[b]!.solid)) continue;
        const areaMm2 = common(cells[a]!.solid, cells[b]!.solid, k);
        if (areaMm2 < LEAST_FACE) continue;
        if (k === 2) { joints.push({ parts: [a, b], rails: 0, level: true, areaMm2 }); continue; }
        const layer = cells[a]!.cell[2], last = layer === counts[2] - 1, low = layer ? levels[layer - 1]! : box.min[2], high = last ? box.max[2] : levels[layer]!;
        const plane = sides[layer]![k as 0 | 1][Math.min(cells[a]!.cell[k]!, cells[b]!.cell[k]!)]!;
        let rails = 0;
        // Later pieces come down from above. A groove that opens below is on the one that comes, one that opens above on the one that stands.
        // A level cut face first; the underside where there is none, or no room in it, as in a skirt below a narrow waist.
        for (const down of layer ? (last ? [true] : [true, false]) : last ? [true] : [false, true]) {
          const [rail, groove] = down ? [a, b] : [b, a], out = cells[rail]!.cell[k]! < cells[groove]!.cell[k]! ? 1 : -1;
          const made = railsOn(engine, own, [held[rail]!, held[groove]!], { k, at: plane, out, low, high, down }, { gapMm, endGapMm }, sizes);
          if (!made || !slides(made.solids, down)) continue;
          [held[rail], held[groove]] = made.solids;
          roots[rail]!.push({ axis: k, at: plane, out });
          rails = made.rails;
          break;
        }
        joints.push({ parts: [a, b], rails, level: false, areaMm2 });
      }
      return { roots, joints, held };
    };
    const settled = settle(engine, own, cells, mostMm, sizes, (ordered, check) =>
      withSolids((trial) => addRails(ordered, trial).held.every((solid, i) => check(ordered[i]!, solid))));
    cells = settled.cells;
    const plain = cells.map((c) => read(c.solid, originalId)), report = checkCut(model, plain, null, false);
    if (!report.passed) throw refusal(model, plain, report, 'Move a cut a little, or choose another number of pieces.');

    const { roots, joints, held } = addRails(cells, own);
    // What was given to another piece has faces in common with more than the pieces beside that one, and the end of a rail stands on the next layer: no place for a peg.
    for (let a = 0; a < cells.length; a++) for (let b = a + 1; b < cells.length; b++) {
      if (!near(held[a]!, held[b]!) || joints.some((j) => j.parts[0] === a && j.parts[1] === b)) continue;
      const level = cells[a]!.cell[2] !== cells[b]!.cell[2], areaMm2 = level ? meet(held[a]!, held[b]!, 2) : Math.max(meet(held[a]!, held[b]!, 0), meet(held[a]!, held[b]!, 1));
      if (areaMm2 >= LEAST_FACE) joints.push({ parts: [a, b], rails: 0, level, areaMm2, ...((!level || meet(cells[a]!.solid, cells[b]!.solid, 2) < LEAST_FACE) && { bare: true as const }) });
    }
    const parts = held.map((solid, i): GridPart => ({ mesh: solid === cells[i]!.solid ? plain[i]! : read(solid, originalId), cell: cells[i]!.cell, ...(roots[i]!.length && { railRoots: roots[i]! }) }));
    for (const { mesh } of parts) { const e = edges(mesh.indices); if (e.shells < 1 || e.open.length || e.nonManifold.length || e.flipped.length) throw new MeshError('cut-failed', 'A piece did not come out closed. Move a cut a little, or choose another number of pieces.'); }
    return { parts, joints, joined: settled.joined, caught: settled.caught.map((pair) => pair.map((c) => cells.indexOf(c)) as [number, number]) };
  });
}

/** The way in which two cells lie side by side, -1 when they do not. The layers are divided each in its own way, so any two of one and the next may lie above each other. */
function beside(a: GridCounts, b: GridCounts): number {
  const off = a.map((v, k) => Math.abs(v - b[k]!));
  return off[2] === 1 ? 2 : off[2] || off[0]! + off[1]! !== 1 ? -1 : off.indexOf(1);
}
const along = (k: number, by: number): Vec3 => [0, 1, 2].map((q) => (q === k ? by : 0)) as Vec3;
/** How large the face is that two pieces have in common, one moved a hair into the other along `k`. */
function common(a: Manifold, b: Manifold, k: number): number {
  const [low, high] = a.boundingBox().min[k]! < b.boundingBox().min[k]! ? [a, b] : [b, a];
  return withSolids((now) => now(now(low.translate(along(k, TOUCH))).intersect(high)).volume()) / TOUCH;
}
/** The same where either can have a face on either side of the other. */
const meet = (a: Manifold, b: Manifold, k: number): number => Math.max(...[TOUCH, -TOUCH].map((by) => withSolids((now) => now(now(a.translate(along(k, by))).intersect(b)).volume()))) / TOUCH;
const near = (a: Manifold, b: Manifold): boolean => { const p = a.boundingBox(), q = b.boundingBox(); return p.min.every((v, k) => v <= q.max[k]! + TOUCH && q.min[k]! <= p.max[k]! + TOUCH); };

/** The first of the two is put in place before the second. */
type Before = [Cell, Cell];
/** The pieces in the order given, but each after those that have to be there before it; null when that goes round in a circle. */
function inOrder(cells: readonly Cell[], before: readonly Before[]): Cell[] | null {
  const left = cells.slice(), out: Cell[] = [];
  while (left.length) {
    const i = left.findIndex((c) => !before.some(([a, b]) => b === c && left.includes(a)));
    if (i < 0) return null;
    out.push(...left.splice(i, 1));
  }
  return out;
}
/** Whether `up` comes off straight up past `stays`. Only what lies above each other of the two is looked at. */
function passes(engine: Engine, up: Manifold, stays: Manifold): boolean {
  return withSolids((now) => {
    const a = up.boundingBox(), b = stays.boundingBox(), min = a.min.map((v, k) => Math.max(v, b.min[k]!)), size = a.max.map((v, k) => Math.min(v, b.max[k]!) - min[k]!), low = Math.min(a.min[2], b.min[2]) - 1, high = Math.max(a.max[2], b.max[2]) + 1;
    if (size[0]! < TOUCH || size[1]! < TOUCH) return true;
    const room = now(now(engine.Manifold.cube([size[0]!, size[1]!, high - low])).translate([min[0]!, min[1]!, low])), goes = now(up.intersect(room)), other = now(stays.intersect(room));
    if (goes.isEmpty() || other.isEmpty()) return true;
    const g = goes.boundingBox(), o = other.boundingBox(), way = o.max[2] - g.min[2], steps = Math.min(MOST_STEPS, Math.ceil(way / Math.max(LEAST_STEP, Math.min(g.max[2] - g.min[2], o.max[2] - o.min[2]) / 2)));
    for (let i = 1; i < steps; i++) if (withSolids((one) => one(one(goes.translate([0, 0, (way * i) / steps])).intersect(other)).volume()) > CATCH_MM3) return false;
    return true;
  });
}

/** Gives every sliver, and what is cut off from the main piece of its place, to the piece it has most in common with, as long as all of them still go together from above, and puts them in the order for that. */
function settle(engine: Engine, own: Own, given: Cell[], [wide, deep, tall]: Vec3, { leastMm3, leastThickMm, asideShare, holdShare, railReachMm, rails }: GridSizes,
  testRails: (ordered: Cell[], check: (cell: Cell, solid: Manifold) => boolean) => boolean): { cells: Cell[]; joined: number; caught: [Cell, Cell][] } {
  let cells = given.slice(), before: Before[] = [], joined = 0;
  const caught: [Cell, Cell][] = [];
  const fits = (x: number, y: number): boolean => (x <= wide && y <= deep) || (x <= deep && y <= wide);
  const reach = railReachMm === undefined ? 0 : Math.max(railReachMm, ...rails.map((r) => r.deepMm));
  const close = (x: number, y: number): boolean => reach > 0 && !fits(x + 2 * reach, y + 2 * reach);
  /** What `moved`, as a bit of `a`, asks of the order of `a` and `b`: false when neither comes down past the other. */
  const order = (a: Cell, moved: Manifold, b: Cell): Before[] | false => {
    const later = passes(engine, b.solid, moved), sooner = passes(engine, moved, b.solid);
    return later ? (sooner ? [] : [[a, b]]) : sooner && [[b, a]];
  };
  // One cut that leaves two bits in the same place of the grid can leave one under the other, or in a hollow of it. The larger is the first.
  cells.forEach((a, i) => { for (const b of cells.slice(i + 1)) if (a.cell.every((v, k) => v === b.cell[k])) { const more = order(a, a.solid, b); if (more && inOrder(cells, [...before, ...more])) before.push(...more); else caught.push([b, a]); } });
  let assembly = reach > 0 ? inOrder(cells, before)! : cells;
  // Ignore the missing sliver. A rail can switch sides only if neighbors
  // in the same layer trade places in the assembly order.
  const checkReversals = (bit: Cell, ordered: Cell[], check: Set<Cell>): void => {
    const prior = assembly.filter((c) => c !== bit);
    if (ordered.every((c, i) => c === prior[i])) return;
    const rank = new Map(prior.map((c, i) => [c, i]));
    for (let i = 0; i < ordered.length; i++) for (let j = i + 1; j < ordered.length; j++) {
      const a = ordered[i]!, b = ordered[j]!;
      if (rank.get(a)! < rank.get(b)! || a.cell[2] !== b.cell[2] || beside(a.cell, b.cell) < 0 || !near(a.solid, b.solid)) continue;
      for (const c of [a, b]) {
        const { min, max } = c.solid.boundingBox();
        if (close(max[0] - min[0], max[1] - min[1])) check.add(c);
      }
    }
  };
  const small = ({ solid }: Cell): boolean => { const b = solid.boundingBox(); return solid.volume() < leastMm3 || Math.min(...b.max.map((v, k) => v - b.min[k]!)) < leastThickMm; };
  // Half an apple in a hand: too large for a sliver, but cut off from the main piece of its place in the grid.
  const aside = (c: Cell): boolean => cells.some((o) => o !== c && o.cell.every((v, k) => v === c.cell[k]) && c.solid.volume() < asideShare * o.solid.volume());
  const settleOne = (bit: Cell, least: number): boolean => {
    const best = cells.filter((q) => q !== bit && beside(q.cell, bit.cell) >= 0).map((q) => ({ q, mm2: common(q.solid, bit.solid, beside(q.cell, bit.cell)) })).filter(({ mm2 }) => mm2 >= least).sort((a, b) => b.mm2 - a.mm2);
    for (const { q } of best) {
      // With it the piece still has to fit the printer.
      const a = q.solid.boundingBox(), b = bit.solid.boundingBox(), [x, y, z] = a.max.map((v, k) => Math.max(v, b.max[k]!) - Math.min(a.min[k]!, b.min[k]!)) as Vec3;
      if (z > tall || !fits(x, y)) continue;
      const all = own(q.solid.add(bit.solid));
      if (all.decompose().map(own).length !== 1) continue;
      // On the other piece it must not stand in the way of those that come down beside it, or those come first.
      const rest = cells.filter((o) => o !== bit), asks = rest.filter((o) => o !== q && (o.cell[2] === q.cell[2] || o.cell[2] === bit.cell[2])).map((o) => order(q, bit.solid, o));
      if (asks.includes(false)) continue;
      const now = [...before.filter((p) => !p.includes(bit)), ...(asks as Before[][]).flat()];
      if (now.some(([a, b]) => a.cell[2] > b.cell[2])) continue;
      const ordered = inOrder(rest, now);
      if (!ordered) continue;
      const check = new Set<Cell>();
      if (close(x, y) && (x > a.max[0] - a.min[0] || y > a.max[1] - a.min[1])) check.add(q);
      const previous = q.solid;
      q.solid = all;
      if (reach > 0) checkReversals(bit, ordered, check);
      if (check.size && !testRails(ordered, (cell, solid) => {
        if (!check.has(cell)) return true;
        const { min, max } = solid.boundingBox();
        return fits(max[0] - min[0], max[1] - min[1]);
      })) {
        q.solid = previous;
        continue;
      }
      assembly = ordered;
      [cells, before] = [rest, now];
      joined++;
      return true;
    }
    return false;
  };
  // The smallest first. Where one goes, there can be a way for one that had none.
  for (let more = true; more;) {
    more = false;
    for (const c of cells.slice().sort((a, b) => a.solid.volume() - b.solid.volume())) if (cells.includes(c) && ((small(c) && settleOne(c, LEAST_FACE)) || (aside(c) && settleOne(c, Math.max(LEAST_FACE, holdShare * c.solid.volume() ** (2 / 3)))))) more = true;
  }
  return { cells: inOrder(cells, before)!, joined, caught: caught.filter((pair) => pair.every((c) => cells.includes(c))) };
}

/** The face between two pieces: it lies across `k` at `at`, and `out` leads from the piece with the rail into the other. `down`: the groove opens below. */
interface Between { k: number; at: number; out: 1 | -1; low: number; high: number; down: boolean }

/** Rails on the first piece and their grooves in the second; null where there is no room. */
function railsOn(engine: Engine, own: Own, [rail, groove]: [Manifold, Manifold], face: Between, { gapMm, endGapMm }: Pick<GridAsk, 'gapMm' | 'endGapMm'>, sizes: GridSizes): { solids: [Manifold, Manifold]; rails: number } | null {
  const { k, at, out, low, high, down } = face, { wallMm, leastLongMm, mostLongMm, apartMm, mouthMm } = sizes, z0 = down ? low : high, up = down ? 1 : -1;
  for (const size of sizes.rails) {
    const ok = roomOf(engine, [rail, groove], face, size.deepMm + endGapMm + wallMm, wallMm);
    if (!ok) return null;
    const half = size.headMm / 2 + gapMm + wallMm, rows = Math.floor((Math.min(mostLongMm, high - low) + wallMm) / STEP[1]), many = Math.max(0, Math.round((ok.max - ok.min) / STEP[0]) + 1);
    // How far it is solid from the level face on, at each place along the face.
    const run = Array.from({ length: many }, (_, i) => { let n = 0; while (n < rows && ok.solid(ok.min + i * STEP[0], z0 + up * (n + 0.5) * STEP[1])) n++; return n; }), wide = Math.ceil(half / STEP[0]);
    const long = run.map((_, i) => { let n = i < wide || i + wide >= many ? 0 : Infinity; for (let j = i - wide; n && j <= i + wide; j++) n = Math.min(n, run[j]!); return n * STEP[1] - wallMm; });
    const places: { a: number; mm: number }[] = [];
    while (places.length < 2) {
      const free = long.map((mm, i) => ({ a: ok.min + i * STEP[0], mm, i })).filter(({ a, mm }) => mm >= leastLongMm && places.every((p) => Math.abs(p.a - a) >= apartMm));
      if (!free.length) break;
      // In the middle of the stretch where it can be longest.
      const most = Math.max(...free.map((q) => q.mm)), first = free.find((q) => q.mm === most)!;
      let last = first;
      for (const q of free) if (q.i === last.i + 1 && q.mm === most) last = q;
      places.push({ a: (first.a + last.a) / 2, mm: Math.min(most, mostLongMm) });
    }
    if (!places.length) continue;
    const shape = (a: number, mm: number, wider: number, from: number, slope: boolean): Manifold => withSolids((now) => {
      const point = (n: number, s: number): [number, number] => (k === 0 ? [at + out * n, a + s] : [a + s, at + out * n]), { rootMm: r, headMm: h, deepMm: d } = size;
      // The library leaves out an outline that runs clockwise.
      const line = [point(-INTO, -r / 2), point(-INTO, r / 2), point(0, r / 2), point(d, h / 2), point(d, -h / 2), point(0, -r / 2)], turn = line.reduce((q, [x, y], i) => { const [u, v] = line[(i + 1) % line.length]!; return q + x * v - u * y; }, 0);
      const flat = new engine.CrossSection([turn > 0 ? line : line.reverse()]), grown = wider ? flat.offset(wider, 'Miter') : flat;
      const tall = now(now(grown.extrude(mm + from)).translate([0, 0, down ? z0 - from : z0 - mm])), l = Math.SQRT1_2, normal: Vec3 = [k === 0 ? -out * l : 0, k === 1 ? -out * l : 0, -up * l];
      if (grown !== flat) grown.delete();
      flat.delete();
      // Its blind end leans, so that neither it nor the roof of the groove hangs level in the air.
      return slope ? tall.trimByPlane(normal, normal[k]! * at + normal[2] * (z0 + up * mm)) : tall.translate([0, 0, 0]);
    });
    let one = rail, two = groove;
    for (const { a, mm } of places) {
      one = own(one.add(own(shape(a, mm, 0, 0, true))));
      two = own(two.subtract(own(shape(a, mm + endGapMm, gapMm, 1, true))));
      if (mouthMm > 0) two = own(two.subtract(own(shape(a, mouthMm, gapMm + mouthMm, 1, false))));
    }
    return one.volume() > rail.volume() && two.volume() < groove.volume() ? { solids: [one, two], rails: places.length } : null;
  }
  return null;
}
/** Where both pieces are solid behind the face: the one with the rail `wallMm` deep, the other `deepMm`. */
function roomOf(engine: Engine, [rail, groove]: [Manifold, Manifold], { k, at, out, low, high }: Between, deepMm: number, wallMm: number): { min: number; max: number; solid: (a: number, z: number) => boolean } | null {
  return withSolids((now) => {
    const looks: ((x: number, y: number) => boolean)[] = [], a = 1 - k;
    let min = -Infinity, max = Infinity;
    for (const [solid, side, deep] of [[rail, -out, wallMm], [groove, out, deepMm]] as const) {
      const b = solid.boundingBox(), size = [0, 0, high - low + 2] as Vec3, from = [0, 0, low - 1] as Vec3;
      size[k] = deep + 1; from[k] = side > 0 ? at - 0.5 : at - deep - 0.5;
      size[a] = b.max[a]! - b.min[a]! + 2; from[a] = b.min[a]! - 1;
      const near = now(solid.intersect(now(now(engine.Manifold.cube(size)).translate(from))));
      if (near.isEmpty()) return null;
      const box = near.boundingBox();
      min = Math.max(min, box.min[a]!); max = Math.min(max, box.max[a]!);
      // Turned so that the face is level: along it and up come out as the two ways of the section.
      const turned = now(near.transform(k === 0 ? [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1] : [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1])), steps = Math.max(2, Math.ceil(deep / 0.5));
      for (let i = 0; i <= steps; i++) {
        const cut = turned.slice(at + side * (0.02 + ((deep - 0.04) * i) / steps)), polys = cut.toPolygons() as [number, number][][];
        cut.delete();
        if (!polys.length) return null;
        looks.push(sectionOf(polys));
      }
    }
    return max > min ? { min, max, solid: (s, z) => looks.every((q) => (k === 0 ? q(s, z) : q(z, s))) } : null;
  });
}
/** Whether the piece with the groove comes off its rail straight up, or the rail out of the groove: nothing of the one meets the other on the way. */
function slides([rail, groove]: [Manifold, Manifold], down: boolean): boolean {
  const { min, max } = groove.boundingBox(), high = max[2] - min[2], [stays, goes] = down ? [rail, groove] : [groove, rail];
  return [0, ...SLIDES].every((s) => withSolids((now) => now(now(goes.translate([0, 0, s * high])).intersect(stays)).volume()) <= CATCH_MM3);
}

/**
 * Clipper2 with a quicker walk over the edges: the very same points in the same order, sooner.
 *
 * The clipper sweeps over a drawing and stops at the height of every single point. At each stop it goes
 * along all edges that cross there, twice: to see whether two of them change places before the next stop,
 * and to find those that end at it. Going from object to object that way took nine tenths of the time for
 * a picture full of spots, and more than half for an ordinary one.
 *
 * Here the few numbers this needs lie side by side in plain arrays, in the order of the edges from left
 * to right, and one pass does both. The rules themselves are the clipper's own, and so is every number:
 * the same rounding, and the same order in which crossings are found (it counts where several edges
 * cross in one point). An edge object gets its place (`curX`) when somebody asks for it.
 *
 * This leans on the inside of clipper2-ts 3.0.0; sweep.test.ts holds the two against each other.
 */
import { Clipper64, ClipType, FillRule, JoinWith, PathType, PolyTree64, type Path64, type Paths64 } from 'clipper2-ts';

type P = Path64[number];
/** An active edge of the clipper; `slot` is its place in the arrays here. */
interface Edge {
  bot: P; top: P; curX: number; dx: number; joinWith: JoinWith; slot: number;
  vertexTop: { pt: P; next: Edge['vertexTop']; prev: Edge['vertexTop'] };
  prevInAEL: Edge | null; nextInAEL: Edge | null;
}

/** The parts of the clipper used here. */
interface Inside {
  actives: Edge | null;
  sel: Edge | null;
  hasLocMin: boolean;
  nextLocMinY: number;
  preserveCollinear: boolean;
  intersectList: { edge1: Edge; edge2: Edge }[];
  addPaths(paths: Paths64, type: PathType): void;
  execute(type: ClipType, fill: FillRule, tree: PolyTree64): boolean;
  reset(): void;
  insertScanline(y: number): void;
  popScanline(): number | null;
  insertLocalMinimaIntoAEL(y: number): void;
  insertLeftEdge(e: Edge): void;
  insertRightEdge(left: Edge, e: Edge): void;
  updateEdgeIntoAEL(e: Edge): void;
  deleteFromAEL(e: Edge): void;
  swapPositionsInAEL(a: Edge, b: Edge): void;
  isValidAelOrder(resident: Edge, newcomer: Edge): boolean;
  checkJoinLeft(e: Edge, pt: P, anyX?: boolean): void;
  checkJoinRight(e: Edge, pt: P, anyX?: boolean): void;
  doHorizontal(e: Edge): void;
  doIntersections(y: number): void;
  processIntersectList(): void;
  addNewIntersectNode(a: Edge, b: Edge, y: number): void;
  disposeIntersectNodes(): void;
  doTopOfScanbeam(y: number): void;
  doMaxima(e: Edge): Edge | null;
  addOutPt(e: Edge, pt: P): unknown;
  pushHorz(e: Edge): void;
}
const Base = Clipper64 as unknown as new () => Inside;
const rules = Clipper64 as unknown as { isHotEdge(e: Edge): boolean; isMaximaEdge(e: Edge): boolean };

/** How much was done, for tests that watch the time by the work: runs, points put in, steps, edges passed over. */
export const work = { runs: 0, points: 0, steps: 0, edges: 0 };

export class Sweep extends Base {
  /** The height of the sweep, and the next one at which an edge ends. */
  private front = 0;
  private nextTop = -Infinity;
  /** By slot: the edge, its place at the height of the sweep, its lower end, its slope, the height of its upper end. */
  private readonly edges: (Edge | null)[] = [];
  private x = new Float64Array(64);
  private botX = new Float64Array(64);
  private botY = new Float64Array(64);
  private slope = new Float64Array(64);
  private topY = new Float64Array(64);
  /** The height for which an edge object knows its place. */
  private at = new Float64Array(64);
  /** The slots from left to right, how many there are, and where in that row each slot is. */
  private row = new Int32Array(64);
  private many = 0;
  private pos = new Int32Array(64);
  private readonly free: number[] = [];
  /** The slots that end at the height of the sweep; where an edge is to the left of the one before it; and room for sorting. */
  private readonly tops: number[] = [];
  private readonly turned: number[] = [];
  private readonly knots: { first: number; last: number; least: number; most: number }[] = [];
  private readonly merged: number[] = [];
  private sorted = new Int32Array(64);

  override reset() {
    super.reset();
    this.many = 0;
    this.nextTop = -Infinity;
    this.edges.length = this.free.length = 0;
  }

  // Every edge that is not level brings the height it ends at, and besides those only the lowest points are stops.
  override insertScanline(y: number) { if (y > this.nextTop) this.nextTop = y; }
  override popScanline(): number | null {
    let y = this.hasLocMin && this.nextLocMinY > this.nextTop ? this.nextLocMinY : this.nextTop;
    this.nextTop = -Infinity;
    if (y === -Infinity) return null;
    while (this.stop < this.stops.length && this.stops[this.stop]! >= this.last) this.stop++;
    if (this.stop < this.stops.length && this.stops[this.stop]! > y) y = this.stops[this.stop]!;
    return (this.last = y);
  }
  /** Heights to stop at besides, from the first on. */
  stops: ArrayLike<number> = [];
  private stop = 0;
  private last = Infinity;

  /** An edge object learns its place at the height of the sweep. */
  private place(e: Edge) {
    const s = e.slot;
    if (this.at[s] !== this.front) { e.curX = this.x[s]!; this.at[s] = this.front; }
  }
  /** The numbers of an edge that is new, or has gone round a corner. */
  private note(e: Edge) {
    const s = e.slot;
    this.x[s] = e.curX;
    this.at[s] = this.front;
    this.botX[s] = e.bot.x;
    this.botY[s] = e.bot.y;
    this.slope[s] = e.dx;
    this.topY[s] = e.top.y;
  }
  private grow() {
    const twice = <T extends Float64Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(2 * a.length); b.set(a); return b; };
    this.x = twice(this.x); this.botX = twice(this.botX); this.botY = twice(this.botY); this.slope = twice(this.slope);
    this.topY = twice(this.topY); this.at = twice(this.at); this.row = twice(this.row); this.pos = twice(this.pos);
  }
  /** Puts an edge at place p of the row. */
  private enter(e: Edge, p: number) {
    const s = this.free.pop() ?? this.edges.length;
    if (s >= this.x.length) this.grow();
    e.slot = s;
    this.edges[s] = e;
    const { row, pos } = this;
    for (let i = this.many++; i > p; i--) { const q = row[i - 1]!; row[i] = q; pos[q] = i; }
    row[p] = s;
    pos[s] = p;
    this.note(e);
  }

  override insertLocalMinimaIntoAEL(y: number) { this.front = y; super.insertLocalMinimaIntoAEL(y); }

  override insertLeftEdge(e: Edge) {
    // The first from the left that the new edge is not to the right of; only where both are at one place that takes the rule.
    const { row, x, edges } = this, n = this.many, at = e.curX;
    let p = 0;
    for (; p < n; p++) {
      const s = row[p]!, q = x[s]!;
      if (q < at) continue;
      if (q > at || !this.isValidAelOrder(edges[s]!, e)) break;
    }
    // Two edges that run together stay side by side.
    if (p > 0 && edges[row[p - 1]!]!.joinWith === JoinWith.Right) p++;
    const prev = p > 0 ? edges[row[p - 1]!]! : null, next = prev ? prev.nextInAEL : this.actives;
    e.prevInAEL = prev;
    e.nextInAEL = next;
    if (prev) prev.nextInAEL = e; else this.actives = e;
    if (next) next.prevInAEL = e;
    this.enter(e, p);
  }
  override insertRightEdge(left: Edge, e: Edge) { super.insertRightEdge(left, e); this.enter(e, this.pos[left.slot]! + 1); }
  override updateEdgeIntoAEL(e: Edge) {
    // The clipper gives it its new place itself, and compares it with its neighbours at once.
    this.at[e.slot] = this.front;
    super.updateEdgeIntoAEL(e);
    this.note(e);
  }
  override deleteFromAEL(e: Edge) {
    super.deleteFromAEL(e);
    const { row, pos } = this, s = e.slot;
    if (this.edges[s] !== e) return;
    this.edges[s] = null;
    this.free.push(s);
    const n = --this.many;
    for (let i = pos[s]!; i < n; i++) { const q = row[i + 1]!; row[i] = q; pos[q] = i; }
  }
  override swapPositionsInAEL(a: Edge, b: Edge) {
    super.swapPositionsInAEL(a, b);
    const { row, pos } = this, p = pos[a.slot]!;
    row[p] = b.slot;
    row[p + 1] = a.slot;
    pos[b.slot] = p;
    pos[a.slot] = p + 1;
  }

  // Whoever reads the place of an edge object: it is brought up to date before.
  override isValidAelOrder(resident: Edge, newcomer: Edge) { this.place(resident); return super.isValidAelOrder(resident, newcomer); }
  override checkJoinLeft(e: Edge, pt: P, anyX = false) {
    if (!anyX) { this.place(e); if (e.prevInAEL) this.place(e.prevInAEL); }
    super.checkJoinLeft(e, pt, anyX);
  }
  override checkJoinRight(e: Edge, pt: P, anyX = false) {
    if (!anyX) { this.place(e); if (e.nextInAEL) this.place(e.nextInAEL); }
    super.checkJoinRight(e, pt, anyX);
  }
  override doHorizontal(e: Edge) {
    // It may run on over several level edges, to and fro, and looks at one edge beyond.
    let least = Math.min(e.curX, e.top.x), most = Math.max(e.curX, e.top.x);
    const first = e.vertexTop;
    for (const by of ['next', 'prev'] as const) for (let v = first[by]; v !== first && v.pt.y === first.pt.y; v = v[by]) { least = Math.min(least, v.pt.x); most = Math.max(most, v.pt.x); }
    for (let q = e.nextInAEL; q; q = q.nextInAEL) { this.place(q); if (q.curX > most) break; }
    for (let q = e.prevInAEL; q; q = q.prevInAEL) { this.place(q); if (q.curX < least) break; }
    super.doHorizontal(e);
  }

  /** The step to the next height: where every edge will be there, which of them change places, and which end. */
  override doIntersections(y: number) {
    const { row, x, botX, botY, slope, topY, tops, turned } = this, n = this.many;
    this.front = y;
    work.steps++;
    work.edges += n;
    tops.length = turned.length = 0;
    let before = -Infinity, next = -Infinity;
    for (let i = 0; i < n; i++) {
      const s = row[i]!, top = topY[s]!, v = slope[s]! * (y - botY[s]!);
      // Half to even, as the clipper rounds.
      let r = Math.floor(v + 0.5);
      const d = r - v;
      if (d > 0.5 || (d === 0.5 && (r & 1) !== 0)) r--;
      const q = botX[s]! + r;
      x[s] = q;
      if (q < before) turned.push(i);
      before = q;
      if (top === y) tops.push(s);
      else if (top > next && top < y) next = top;
    }
    if (next > this.nextTop) this.nextTop = next;
    if (!turned.length) return;
    // With one descent the two sides are sorted. If neither edge crosses
    // its next neighbour, the merge would emit just this pair.
    const i = turned[0]!, left = row[i - 1]!, right = row[i]!;
    if (turned.length === 1 && (i === 1 || x[row[i - 2]!]! <= x[right]!) &&
        (i + 1 === n || x[left]! <= x[row[i + 1]!]!)) {
      const a = this.edges[left]!, b = this.edges[right]!;
      this.place(a);
      this.place(b);
      this.addNewIntersectNode(a, b, y);
    } else this.crossings(y);
    this.processIntersectList();
    // The clipper left them the place where they crossed.
    for (const { edge1, edge2 } of this.intersectList) this.at[edge1.slot] = this.at[edge2.slot] = NaN;
    this.disposeIntersectNodes();
    if (tops.length > 1) tops.sort((a, b) => this.pos[a]! - this.pos[b]!);
  }

  /**
   * All pairs that change places, in the order in which the clipper's own sorting comes upon them: runs of
   * one, two, four ... edges, counted from the very left, are merged from left to right. Most edges are in
   * order; the others lie in a few knots, each with the edges beside it that one of its own has to pass.
   */
  private crossings(y: number) {
    const { row, x, edges, turned, knots, merged } = this, n = this.many;
    if (this.sorted.length < row.length) this.sorted = new Int32Array(row.length);
    const sorted = this.sorted;
    let k = 0;
    for (let t = 0; t < turned.length; t++) {
      const i = turned[t]!;
      if (k && i <= knots[k - 1]!.last) continue;
      let first = i - 1, last = i, least = x[row[i]!]!, most = x[row[i - 1]!]!;
      for (let more = true; more; ) {
        more = false;
        const q = last < n - 1 ? x[row[last + 1]!]! : Infinity;
        if (q < most) { last++; if (q < least) least = q; more = true; continue; }
        const before = k ? knots[k - 1]! : null;
        if (before && before.most > least) { first = before.first; least = Math.min(least, before.least); most = Math.max(most, before.most); k--; more = true; continue; }
        const l = first > 0 ? x[row[first - 1]!]! : -Infinity;
        if (l > least) { first--; if (l > most) most = l; more = true; }
      }
      const at = (knots[k++] ??= { first, last, least, most });
      at.first = first; at.last = last; at.least = least; at.most = most;
    }
    for (let q = 0; q < k; q++) for (let i = knots[q]!.first; i <= knots[q]!.last; i++) { sorted[i] = row[i]!; this.place(edges[row[i]!]!); }
    for (let two = 2, open = true; open; two *= 2) {
      open = false;
      for (let q = 0; q < k; q++) {
        const { first, last } = knots[q]!, size = two / 2;
        for (let b = first - (first % two); b <= last; b += two) {
          const middle = b + size, from = Math.max(b, first), to = Math.min(b + two - 1, last);
          // Nothing to the left or to the right, or in order already.
          if (middle <= from || middle > to || x[sorted[middle - 1]!]! <= x[sorted[middle]!]!) continue;
          merged.length = 0;
          let i = from, j = middle;
          while (i < middle && j <= to) {
            const right = sorted[j]!;
            if (x[right]! < x[sorted[i]!]!) {
              for (let l = middle - 1; l >= i; l--) this.addNewIntersectNode(edges[sorted[l]!]!, edges[right]!, y);
              merged.push(right);
              j++;
            } else merged.push(sorted[i++]!);
          }
          while (i < middle) merged.push(sorted[i++]!);
          for (let l = 0; l < merged.length; l++) sorted[from + l] = merged[l]!;
        }
        if (first - (first % two) !== last - (last % two)) open = true;
      }
    }
  }

  override doTopOfScanbeam(y: number) {
    const { tops, edges } = this;
    this.sel = null;
    for (let i = 0; i < tops.length; i++) {
      // The other side of a peak has gone together with the first.
      const e = edges[tops[i]!];
      if (!e || e.top.y !== y) continue;
      e.curX = e.top.x;
      this.at[e.slot] = y;
      if (rules.isMaximaEdge(e)) { this.doMaxima(e); continue; }
      if (rules.isHotEdge(e)) this.addOutPt(e, e.top);
      this.updateEdgeIntoAEL(e);
      if (e.top.y === e.bot.y) this.pushHorz(e);
    }
  }
}

/** One run of the clipper. `inLine`: keep points in line with their neighbours, as it does by itself. */
export function clip(type: ClipType, subject: Paths64, other: Paths64 | null, fill: FillRule, inLine = true, stops: ArrayLike<number> = []): PolyTree64 {
  work.runs++;
  for (const p of subject) work.points += p.length;
  if (other) for (const p of other) work.points += p.length;
  const tree = new PolyTree64(), c = new Sweep();
  c.preserveCollinear = inLine;
  c.stops = stops;
  c.addPaths(subject, PathType.Subject);
  if (other) c.addPaths(other, PathType.Clip);
  c.execute(type, fill, tree);
  return tree;
}

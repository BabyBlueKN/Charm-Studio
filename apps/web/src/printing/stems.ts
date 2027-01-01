/**
 * Pieces that stand alone on something small (W-65): a feather on a thin post came off in a real print, although nothing of it began in the air. So each
 * piece of a layer is followed up from where it leaves the rest until it joins it again, with how much of it lies on the layer below. What counts is the
 * place with the least hold for what stands above it: how tall that grows by itself, how wide it gets, and on how little. What stands on the plate
 * itself is judged as a whole (`standsOf`), and what begins with nothing below is an island (`islands.ts`).
 */
export interface Stem {
  /** Its place among the parts of the file. */
  part: number;
  /** The layer with the least hold, and its height. */
  layer: number;
  z: number;
  box: { x0: number; y0: number; x1: number; y1: number };
  /** So much lies on the layer below there, mm2. */
  hold: number;
  /** So far it grows from there until it joins the rest, mm, and its largest layer, mm2. */
  tall: number;
  most: number;
  /** Its height against the side of a square as large as what holds it. */
  slim: number;
}
export interface StemSizes { /** What never gets this large is a thread. */ islandMm2: number; /** What stands on a hold has to get this many times as large: a point that only gets thinner holds well. */ stemHeavy: number; /** Lower than this it is pushed by little, mm. */ stemMm: number; stemSlim: number }

/** One layer of it: what lies on the layer below, and how large it is. */
interface Step { layer: number; /** The height where it stands on the one below. */ z: number; hold: number; area: number; box: Stem['box'] }
interface Body { part: number; /** It stands on the plate or on support, or is the largest of what does. */ firm: boolean; cells: number; steps: Step[]; open: boolean; /** The height of its top so far. */ top: number }
interface Piece { part: number; cells: readonly number[]; /** What it lies on, and with how many squares. */ on: Map<number, number>; firm: boolean; step: Step; body: number }

export class Stems {
  private readonly of: Int32Array;
  private readonly bodies: Body[] = [];
  private readonly found: Stem[] = [];
  private pieces: Piece[] = [];
  /** Those that may still grow. */
  private readonly alone = new Set<number>();

  /** `size`: squares of the map. `mm2`: of one of them. */
  constructor(size: number, private readonly mm2: number, private readonly S: StemSizes) { this.of = new Int32Array(size).fill(-1); }

  /** A piece of a layer. `on`: its squares that lie on the layer below. `held`: so many more lie on support. `firm`: it lies on the plate or on support. */
  piece(part: number, layer: number, z: number, cells: readonly number[], on: readonly number[], held: number, firm: boolean, box: Stem['box']): void {
    const from = new Map<number, number>(), count = (b: number, n: number): void => { if (b >= 0) from.set(b, (from.get(b) ?? 0) + n); };
    // Squares beside each other mostly lie on the same one.
    let same = -1, n = 0;
    for (let i = 0; i < on.length; i++) { const b = this.of[on[i]!]!; if (b === same) n++; else { count(same, n); same = b; n = 1; } }
    count(same, n);
    this.pieces.push({ part, cells, on: from, firm, step: { layer, z, hold: (on.length + held) * this.mm2, area: cells.length * this.mm2, box }, body: -1 });
  }

  /** All pieces of a layer have been told. `z`: its top. */
  layer(z: number): void {
    const taken = new Set<number>();
    // The largest first: of several on one body it is what goes on, and each of the others is a branch.
    for (const p of this.pieces.sort((a, b) => b.cells.length - a.cells.length)) {
      const under = [...p.on.keys()].sort((a, b) => Number(this.bodies[b]!.firm) - Number(this.bodies[a]!.firm) || this.bodies[b]!.cells - this.bodies[a]!.cells), first = under[0], rest = under.slice(1);
      if (p.firm || first === undefined) { for (const i of under) if (!taken.has(i)) this.end(i, p.step.z); p.body = this.begin(p, p.firm, [p.step]); }
      else if (this.bodies[first]!.firm || !rest.length) {
        for (const i of rest) this.end(i, p.step.z);
        if (taken.has(first)) p.body = this.begin(p, false, [p.step]);
        else { p.body = first; if (!this.bodies[first]!.firm) this.bodies[first]!.steps.push(p.step); }
      } else {
        // Several that stand alone hold it together: with the least of each.
        const weak = under.map((i) => this.bodies[i]!.steps.reduce((m, s) => (s.hold < m.hold ? s : m))), most = weak.reduce((m, s) => (s.hold > m.hold ? s : m));
        for (const i of under) { this.bodies[i]!.open = false; this.alone.delete(i); }
        p.body = this.begin(p, false, [{ ...most, hold: weak.reduce((n, s) => n + s.hold, 0) }, p.step]);
      }
      taken.add(p.body);
      this.bodies[p.body]!.cells += p.cells.length;
      this.bodies[p.body]!.top = z;
    }
    // What does not go on has ended by itself. A part with thicker layers only has none of its own here.
    const here = new Set(this.pieces.map((p) => p.part));
    for (const i of [...this.alone]) if (!taken.has(i) && here.has(this.bodies[i]!.part)) this.end(i, this.bodies[i]!.top);
    for (const { cells, body } of this.pieces) for (let i = 0; i < cells.length; i++) this.of[cells[i]!] = body;
    this.pieces = [];
  }

  /** The weakest first. */
  done(): Stem[] {
    for (const i of [...this.alone]) this.end(i, this.bodies[i]!.top);
    return this.found.sort((a, b) => b.slim - a.slim);
  }

  private begin(p: Piece, firm: boolean, steps: Step[]): number {
    const i = this.bodies.push({ part: p.part, firm, cells: 0, steps: firm ? [] : steps, open: true, top: p.step.z }) - 1;
    if (!firm) this.alone.add(i);
    return i;
  }

  /** It has joined the rest at this height, or was never joined: the place where the most stands on the least. */
  private end(i: number, z: number): void {
    const b = this.bodies[i]!, { islandMm2, stemHeavy, stemMm, stemSlim } = this.S;
    if (!b.open || b.firm) return;
    b.open = false;
    this.alone.delete(i);
    let most = 0, worst: Stem | null = null;
    for (const s of b.steps.reverse()) {
      const tall = z - s.z, slim = tall / Math.sqrt(s.hold);
      most = Math.max(most, s.area);
      // With nothing below it is an island.
      if (s.hold > 0 && tall >= stemMm && most >= islandMm2 && most >= stemHeavy * s.hold && slim >= stemSlim && slim > (worst?.slim ?? 0)) worst = { part: b.part, layer: s.layer, z: s.z, box: s.box, hold: s.hold, tall, most, slim };
    }
    if (worst) this.found.push(worst);
  }
}

/**
 * Which parts of a plan are likely to come out badly, told before anything is cut (owner, 2026-12-31): those of which much skin would
 * catch, whichever way they are taken off. Read off the plan alone, and only a note: no plan and no cut changes by it. Other signs were tried and
 * left out: docs/research/HARD_PARTS.md.
 */
import { frameOf } from './pull';
import { triangleArea } from './topology';
import type { TriMesh, Vec3 } from './types';

export interface HardSizes {
  /** So many ways off, evenly round. */
  ways: number;
  /** At most so many triangles are looked at, evenly out of all. */
  triangles: number;
  /** The skin is compared in columns along a way: how wide one is, as a share of the longest side of the model. So a larger print of it says the same. */
  cell: number;
}

/** The skin of a model in columns along each way: worked out once (`step`), then asked for one plan after another (`catches`). */
export class HardParts {
  private readonly step1: number;
  private readonly many: number;
  private readonly area: Float32Array;
  /** Along each way: the triangles by column, lowest first, and where a column ends. */
  private readonly along: { order: Uint32Array; ends: Uint32Array }[] = [];
  private readonly cellMm: number;

  constructor(private readonly mesh: TriMesh, private readonly sizes: HardSizes) {
    const n = mesh.indices.length / 3;
    this.step1 = Math.max(1, Math.ceil(n / sizes.triangles));
    this.many = Math.ceil(n / this.step1);
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    mesh.positions.forEach((v, i) => { low[i % 3] = Math.min(low[i % 3]!, v); high[i % 3] = Math.max(high[i % 3]!, v); });
    this.cellMm = sizes.cell * Math.max(...high.map((v, k) => v - low[k]!));
    this.area = Float32Array.from({ length: this.many }, (_, i) => triangleArea(mesh.positions, mesh.indices, i * this.step1));
  }

  /** One more way; false once all are there. */
  step(): boolean {
    const { mesh: { positions: p, indices: x }, sizes: { ways }, cellMm, many } = this, q = this.along.length;
    if (q >= ways) return false;
    const z = 1 - (2 * q + 1) / ways, r = Math.sqrt(1 - z * z), turn = q * Math.PI * (3 - Math.sqrt(5)), [u, v, w] = frameOf([r * Math.cos(turn), r * Math.sin(turn), z]);
    const column = new Float64Array(many), height = new Float32Array(many), order = new Uint32Array(many), ends: number[] = [];
    for (let i = 0; i < many; i++) {
      const e = 3 * i * this.step1, a = 3 * x[e]!, b = 3 * x[e + 1]!, c = 3 * x[e + 2]!, m = [0, 1, 2].map((k) => (p[a + k]! + p[b + k]! + p[c + k]!) / 3) as Vec3;
      column[i] = Math.floor((m[0] * u[0] + m[1] * u[1] + m[2] * u[2]) / cellMm) * 65536 + Math.floor((m[0] * v[0] + m[1] * v[1] + m[2] * v[2]) / cellMm);
      height[i] = m[0] * w[0] + m[1] * w[1] + m[2] * w[2];
      order[i] = i;
    }
    order.sort((a, b) => column[a]! - column[b]! || height[a]! - height[b]! || a - b);
    for (let i = 0; i < many; i++) if (i + 1 === many || column[order[i + 1]!] !== column[order[i]!]) ends.push(i + 1);
    this.along.push({ order, ends: Uint32Array.from(ends) });
    return true;
  }

  /** Of each of `count` parts the skin on the wrong side along its best way off, as a share of all its skin. `owner`: which part each triangle comes off with, -1 for what stays. A part without skin has none. */
  catches(owner: ArrayLike<number>, count: number): (number | null)[] {
    while (this.step());
    const { many, area } = this, its = Int32Array.from({ length: many }, (_, i) => owner[i * this.step1]!), skin = new Float64Array(count), least = new Float64Array(count).fill(Infinity);
    its.forEach((o, i) => { if (o >= 0) skin[o]! += area[i]!; });
    for (const { order, ends } of this.along) {
      const bad = new Float64Array(count), here: number[] = [];
      let start = 0;
      for (const end of ends) {
        // In each column the part gets what is above one height, and that is where least is on the wrong side.
        let all = 0, mixed = false;
        here.length = 0;
        const first = its[order[start]!]!;
        for (let i = start; i < end; i++) { const t = order[i]!, o = its[t]!; all += area[t]!; if (o !== first) mixed = true; if (o >= 0 && !here.includes(o)) here.push(o); }
        if (mixed) for (const k of here) {
          let above = all, below = 0;
          for (let i = start; i < end; i++) if (its[order[i]!] === k) above -= area[order[i]!]!;
          let best = above;
          for (let i = start; i < end; i++) { const t = order[i]!; if (its[t] === k) below += area[t]!; else above -= area[t]!; best = Math.min(best, below + above); }
          bad[k]! += best;
        }
        start = end;
      }
      for (let k = 0; k < count; k++) least[k] = Math.min(least[k]!, bad[k]!);
    }
    const has = new Uint8Array(count);
    for (let t = 0; t < owner.length; t++) if (owner[t]! >= 0) has[owner[t]!] = 1;
    // A part so small that none of it was looked at is not told of.
    return Array.from(has, (h, k) => (h ? (skin[k]! > 0 ? least[k]! / skin[k]! : 0) : null));
  }
}

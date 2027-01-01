/**
 * Which of several parts is the most in danger while it is printed (W-72g). It only puts them in order: whether a part can stand is decided in one place, by `riskOf` (safe.ts) and `holdOf` (hold.ts).
 * Two things pull at a part: it sways as a whole, the more the taller it is for what it stands on (`Hold.lever`); or a piece of it starts in the air and grows by itself on nothing but support, until it
 * joins the rest: a leg. A leg is measured as the whole part is, by its height against its width.
 */
import type { Hangs } from './hangs';
import type { Mesh } from './writer';
import { boundsOf, gridOf, sectionAt } from './hold';

type Shape = Pick<Mesh, 'positions' | 'indices'>;
export interface DangerRules { /** Looked at every `stepMm` up, in squares of `cellMm`, at most `mostCells` to a side. */ stepMm: number; cellMm: number; mostCells: number; /** Shorter than this a leg is only a rounded end, mm: unless it is as wide as `wideMm2` before it joins the rest, such as a petal that hangs a little. */ leastMm: number; wideMm2: number }
export interface Leg { /** Where it starts, above the plate. */ atMm: number; /** How far it grows by itself. */ aloneMm: number; /** Its height against its width. */ slim: number; /** So many such pieces there are, where that is more than one. */ of?: number }
export interface InAir { /** So many places start in the air, and how large they are together where they start. */ count: number; mm2: number; /** The slimmest that grows by itself. */ leg: Leg | null; /** Share of the part that is not over what it stands on, 0 to 1. */ beside: number }

/** The corners of what lies outermost, all the way round. */
function hullOf(points: [number, number][]): [number, number][] {
  const sorted = points.sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (all: [number, number][]): [number, number][] => {
    const h: [number, number][] = [];
    for (const p of all) { while (h.length > 1 && (h.at(-1)![0] - h.at(-2)![0]) * (p[1] - h.at(-2)![1]) - (h.at(-1)![1] - h.at(-2)![1]) * (p[0] - h.at(-2)![0]) <= 0) h.pop(); h.push(p); }
    h.pop();
    return h;
  };
  return sorted.length < 3 ? sorted : [...half(sorted), ...half([...sorted].reverse())];
}
const inside = (hull: readonly (readonly [number, number])[], x: number, y: number): boolean => hull.length > 2 && hull.every((a, i) => { const b = hull[(i + 1) % hull.length]!; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= -1e-9; });

/** `all`: the part, and what we print with it as one. */
export function inAir(all: readonly Shape[], r: DangerRules): InAir {
  const { lo, hi } = boundsOf(all), cell = Math.max(r.cellMm, Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / r.mostCells), g = gridOf(lo, hi, 2 * cell, cell), high = hi[2]! - lo[2]!, step = r.stepMm, count = Math.max(1, Math.ceil(high / step)), reach = Math.max(1, Math.round(step / cell));
  const zOf = (k: number): number => Math.min((k + 0.5) * step, high * 0.999), cuts = all.map(({ positions: p, indices: t }) => {
    const at: number[][] = Array.from({ length: count }, () => []);
    for (let q = 0; q < t.length; q += 3) {
      const z = [p[3 * t[q]! + 2]! - lo[2]!, p[3 * t[q + 1]! + 2]! - lo[2]!, p[3 * t[q + 2]! + 2]! - lo[2]!], top = Math.max(...z);
      for (let k = Math.max(0, Math.floor(Math.min(...z) / step - 0.5)); k < count && (zOf(k) <= top + 1e-6); k++) at[k]!.push(t[q]!, t[q + 1]!, t[q + 2]!);
    }
    return at;
  });
  interface Body { at: number; start: number; /** The most in one layer. */ wide: number; cells: number; end: number | null; top: number }
  const up: number[] = [], bodies: Body[] = [], root = (k: number): number => { let i = k; while (up[i] !== i) i = up[i]!; return i; };
  let was: Int32Array | null = null, hull: [number, number][] = [], sum = 0, off = 0;
  for (let k = 0; k < count; k++) {
    const z = zOf(k), on = sectionAt(all.map((m, i) => ({ positions: m.positions, indices: cuts[i]![k]! })), lo[2]! + z, g), of = new Int32Array(on.length).fill(-1);
    if (!k) { const foot: [number, number][] = []; on.forEach((v, i) => { if (v) foot.push([i % g.w, Math.floor(i / g.w)]); }); hull = hullOf(foot); }
    for (let i = 0; i < on.length; i++) {
      if (!on[i]) continue;
      sum++;
      if (!inside(hull, i % g.w, Math.floor(i / g.w))) off++;
      if (of[i] !== -1) continue;
      const list = [i], under = new Set<number>();
      of[i] = -2;
      for (let h = 0; h < list.length; h++) {
        const x = list[h]! % g.w, y = Math.floor(list[h]! / g.w);
        for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) {
          const X = x + a, Y = y + b, j = Y * g.w + X;
          if (X < 0 || Y < 0 || X >= g.w || Y >= g.h) continue;
          if (was && was[j]! >= 0) under.add(root(was[j]!));
          if (Math.abs(a) < 2 && Math.abs(b) < 2 && on[j] && of[j] === -1) { of[j] = -2; list.push(j); }
        }
      }
      // The largest goes on; the others end where they join it.
      const joined = [...under].sort((a, b) => bodies[b]!.cells - bodies[a]!.cells);
      let id = joined[0];
      if (id === undefined) { id = up.length; up.push(id); bodies.push({ at: z, start: list.length, wide: 0, cells: 0, end: null, top: z }); }
      for (const o of joined.slice(1)) { bodies[o]!.end = z; up[o] = id; }
      bodies[id]!.cells += list.length + joined.slice(1).reduce((n, o) => n + bodies[o]!.cells, 0);
      bodies[id]!.top = z;
      bodies[id]!.wide = Math.max(bodies[id]!.wide, list.length);
      for (const j of list) of[j] = id;
    }
    was = of;
  }
  const mm2 = g.cell ** 2, air = bodies.filter((b) => b.at > zOf(0)), legs = air.flatMap((b): Leg[] => { const aloneMm = (b.end ?? b.top) - b.at; return aloneMm >= r.leastMm || b.wide * mm2 >= r.wideMm2 ? [{ atMm: b.at, aloneMm, slim: aloneMm / Math.sqrt((b.cells * mm2 * step) / (aloneMm || step)) }] : []; });
  return { count: air.length, mm2: air.reduce((n, b) => n + b.start, 0) * mm2, leg: legs.length ? { ...legs.reduce((a, b) => (b.slim > a.slim ? b : a)), ...(legs.length > 1 && { of: legs.length }) } : null, beside: sum ? off / sum : 0 };
}

/** What is measured of a part for how it stands while it prints: for the order of danger, and kept with a saved file, so that prints can show later what counts. No limit comes from it. */
export interface Stand extends InAir {
  /** Its skin that hangs out over nothing, support of ours counted; null: none. */
  hangs?: Hangs | null;
  /** As in `Hold`. */
  lever: number;
  /** How often the nozzle comes back from another part while it stands: its layers, once for each other part that is printed layer by layer with it. */
  passes: number;
}
export interface PrintedWith { /** Which plate, and which object where a plate prints one after another: only parts of one group are printed layer by layer together. */ group: string; heightMm: number; /** The top of each layer, or the height all of them have. */ layers: number | readonly number[] }
/** `Stand.passes` of each part. */
export function passesOf(list: readonly PrintedWith[]): number[] {
  const upTo = ({ layers }: PrintedWith, z: number): number => (typeof layers === 'number' ? Math.round(z / layers) : layers.filter((t) => t <= z + 1e-6).length);
  return list.map((p, i) => list.reduce((n, o, j) => (j === i || o.group !== p.group ? n : n + upTo(p, Math.min(p.heightMm, o.heightMm))), 0));
}

/**
 * The parts with the one most in danger first: those like a part that moved or came loose in a print of this person, then the tallest for what it stands on, then the one with the slimmest leg, then the
 * rest by how tall they are for what they stand on. A guess: of six parts of one real plate that were all tall on little, two failed, and neither measure alone told them from the others.
 */
export function byDanger<P>(list: readonly P[], of: (p: P) => { said: boolean; lever: number; slim: number }): P[] {
  const all = list.map((p) => ({ p, ...of(p) })).sort((a, b) => Number(b.said) - Number(a.said) || b.lever - a.lever), first = all.filter((a) => a.said).length + 1;
  // The slimmest leg comes right after the tallest: both pull in their own way.
  const rest = all.slice(first), leg = rest.reduce<(typeof rest)[number] | null>((m, a) => (a.slim > (m?.slim ?? 0) ? a : m), null);
  return [...all.slice(0, first), ...(leg ? [leg] : []), ...rest.filter((a) => a !== leg)].map((a) => a.p);
}

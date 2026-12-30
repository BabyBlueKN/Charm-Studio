/**
 * How the parts of a split figure go together again: which part joins which, what holds each joint, and an order to do it in. Worked out
 * from what the split keeps (its steps, the connector each part got, the pegs), never from looks. Plain functions, for the assembly sheet.
 */
import type { Vec3 } from '@charm-studio/core';
import type { Magnet, NoPeg, PegShape } from '@charm-studio/mesh';
import { madeWithCut } from './clean';
import type { JointMagnets } from './magnets';
import { deletedOf, type CutStep } from './recipe';
import type { PartClean } from './worker';

/** A part as it was at some time while the model was split: the last way it had, and what filling and connecting gave it. */
export interface PartThen { key: string; way: Vec3; clean?: PartClean }
export interface AssemblyPart extends PartThen { volumeMm3: number; size: Vec3 }
/** `sized`: of one of the few sizes, printed with a spare. `filament`: a cut piece of filament, not printed. `drill`: a round pin in two halves, in a hole of the drill size `widthMm`. `turns`: it alone does not keep the part from turning. `pivot`: the part is to turn on it, so it is glued into `into` only. `roomMm`: of a round pin, on each side. */
export interface LoosePeg { shape: PegShape; widthMm: number; lengthMm: number; sized?: true; filament?: true; drill?: true; roomMm?: number; turns?: true; pivot?: true; into?: string }
/** Pegs, pins or a taper that are part of `on`, with holes in the other part. `lengthMm`: how far they go in. */
export interface BuiltIn { kind: 'peg' | 'pin' | 'taper'; on: string; count: number; widthMm: number; lengthMm: number }
/** Where two parts meet, the largest place first in a list of them. `pegs`: loose ones. `why`: pegs were asked for, and this place got none. `magnets`: where there are some. */
export interface Meeting { between: readonly [string, string]; at: Vec3; pegs?: readonly LoosePeg[]; built?: BuiltIn; why?: NoPeg | null; magnets?: JointMagnets; /** Its connector leans: the way the second goes off the first. */ axis?: Vec3 }

/**
 * The ways the parts move when they are shown apart, where connectors lean: a part goes off along the connector and not square to the cut,
 * and takes along what hangs on it. As far apart as before. `square`: the way the second part would go off the first without the lean.
 */
export function slantedWays(ways: ReadonlyMap<string, Vec3>, joints: readonly { between: readonly [string, string]; square?: Vec3; axis?: Vec3 }[]): Map<string, Vec3> {
  const out = new Map(ways), dot = (p: Vec3, q: Vec3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  for (const j of joints) {
    const [a, b] = j.between, { square, axis } = j, from = out.get(a), to = out.get(b);
    if (!square || !axis || !from || !to || dot(axis, square) < 0.1) continue;
    const far = dot(to, square) - dot(from, square), by = axis.map((v, k) => far * (v / dot(axis, square) - square[k]!)) as Vec3;
    if (Math.abs(far) < 1e-6) continue;
    const hangsOn = (one: string, other: string): Set<string> => { const all = new Set([one]); for (const k of all) for (const q of joints) if (q !== j && q.between.includes(k)) for (const n of q.between) if (n !== other) all.add(n); return all; };
    const mine = hangsOn(b, a), less = mine.size <= out.size / 2 ? mine : hangsOn(a, b), sign = less === mine ? 1 : -1;
    // In a ring what hangs on the one hangs on the other too: then only the part itself.
    for (const k of less.size <= out.size / 2 ? less : [b]) { const w = out.get(k); if (w) out.set(k, w.map((v, i) => v + (less.size <= out.size / 2 ? sign : 1) * by[i]!) as Vec3); }
  }
  return out;
}

/**
 * What holds two parts. `on`: the part the connector is on; the other one has the hole for it. `recess`: a cut along a line, whose piece
 * narrows to a flat face that sits in a hollow. `flat`: two flat faces, nothing else. `none`: as it was cut, or no connector fitted.
 */
export type Hold =
  | { kind: 'pegs'; pegs: readonly LoosePeg[] }
  /** Round pins, or square pegs, part of `on`. */
  | { kind: 'pins'; square?: true; on: string; count: number; widthMm: number; lengthMm: number }
  /** `count`: in each part. `turns`: nothing keeps the parts from turning on each other. */
  | { kind: 'magnets'; magnet: Magnet; count: number; turns: boolean }
  | { kind: 'plug' | 'bars' | 'peg' | 'seat'; on: string; count: number }
  | { kind: 'recess'; on: string }
  | { kind: 'flat' | 'none' };
/** Whether something that was put in after the cuts holds two parts: pegs, pins, a taper or magnets. */
const loosely = (m: Meeting): boolean => !!m.pegs?.length || !!m.built || !!m.magnets?.hold;
/** Whether a joint has something that puts the part in its place. */
export const places = (holds: readonly Hold[]): boolean => holds.some((h) => h.kind !== 'flat' && h.kind !== 'none');

export interface Joining {
  part: string;
  /** What it goes on. */
  onto: string;
  /** What is on it already, put on in steps before: that goes along with it. */
  along: string[];
  /** What it goes on, with all that is on that already. */
  base: string[];
  holds: Hold[];
  /** The way it lies from its place before it is put on, of length 1. */
  out: Vec3;
  /** Where the two meet; null when that is not known. */
  at: Vec3 | null;
  /** The two do not touch and what may have been between them was deleted: there is nothing to put together. */
  apart?: true;
  /** Other places where pegs or magnets hold the two sides, at the same time. */
  also: { part: string; onto: string; holds: Hold[]; at: Vec3 }[];
  /** The two were found to touch. False: only told by which cut parted them, or by how near they are. */
  sure: boolean;
}
/** `first`: the part to begin with. */
export interface Assembly { first: string; steps: Joining[][] }

const unit = (a: Vec3): Vec3 | null => { const l = Math.hypot(...a); return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : null; };
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * The step that parted two parts, and what each of them was right after it. The name of a part is the name of what it was made from and
 * a number, so the step is the one that cut the longest name the two have in common. Null when that step is not known.
 */
export function partedBy(a: string, b: string, cuts: readonly CutStep[]): { step: number; a: string; b: string } | null {
  const x = a.split('.'), y = b.split('.');
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n++;
  const step = cuts.findIndex((c) => c.part === x.slice(0, n).join('.'));
  return n && n < x.length && n < y.length && step >= 0 ? { step, a: x.slice(0, n + 1).join('.'), b: y.slice(0, n + 1).join('.') } : null;
}

export function assemble(parts: readonly AssemblyPart[], meetings: readonly Meeting[], cuts: readonly CutStep[], then: ReadonlyMap<string, PartThen>, middle: (key: string) => Vec3): Assembly {
  const volume = new Map(parts.map((p) => [p.key, p.volumeMm3])), meet = (a: string, b: string): Meeting | undefined => meetings.find(({ between: [x, y] }) => (x === a && y === b) || (x === b && y === a));
  const largest = Math.max(...volume.values());
  // Eyes and other small things do not count: they would make the head the middle of a figure.
  // Nor does it count that two only touch, as an arm does the shell it reaches past: the pegs show what carries what.
  const count = (key: string, pegged: boolean): number => meetings.filter((m) => m.between.includes(key) && (!pegged || loosely(m)) && m.between.every((k) => volume.get(k)! >= 0.05 * largest)).length;
  // The middle of the figure: of the large parts (at least 0.6 of the largest), the one most others are pegged to, then the one most touch.
  const central = parts.filter((p) => p.volumeMm3 >= 0.6 * largest).sort((a, b) => count(b.key, true) - count(a.key, true) || count(b.key, false) - count(a.key, false) || b.volumeMm3 - a.volumeMm3)[0]!.key;

  /** What holds `part` on `onto`. */
  const holdsOf = (part: string, onto: string): Hold[] => {
    const m = meet(part, onto), by = partedBy(part, onto, cuts), step = by && cuts[by.step], holds: Hold[] = [];
    if (m?.magnets?.hold) holds.push({ kind: 'magnets', magnet: m.magnets.magnet, count: m.magnets.pairs.length, turns: m.magnets.hold === 'one' && !m.magnets.seat });
    if (m?.pegs?.length) holds.push({ kind: 'pegs', pegs: m.pegs });
    if (m?.built) holds.push(m.built.kind !== 'taper' ? { kind: 'pins', ...(m.built.kind === 'peg' && { square: true as const }), on: m.built.on, count: m.built.count, widthMm: m.built.widthMm, lengthMm: m.built.lengthMm } : { kind: 'plug', on: m.built.on, count: 1 });
    if (by && step) {
      const mine = then.get(by.a)?.clean, theirs = then.get(by.b)?.clean, on = madeWithCut(mine).length ? part : madeWithCut(theirs).length ? onto : null, made = on === part ? mine : theirs;
      if (on && made) if (made.connectors.some((c) => c.flat === 'glue')) holds.push({ kind: 'flat' });
      else for (const kind of new Set(madeWithCut(made).map((c) => c.kind))) holds.push({ kind, on, count: madeWithCut(made).filter((c) => c.kind === kind).reduce((n, c) => n + (c.placed ?? 1), 0) });
      // Of a cut along a line, the piece that came off moved, and the rest stayed where it was.
      if ('outline' in step && step.outline.shape) holds.push({ kind: 'plug', on: (step.outline.on === 'body') === (String(then.get(by.a)?.way) === String(then.get(step.part)?.way)) ? part : onto, count: 1 });
      if ('taper' in step) holds.push({ kind: 'plug', on: (step.taper.on === 'body') === (String(then.get(by.a)?.way) === String(then.get(step.part)?.way)) ? part : onto, count: 1 });
      if ('loop' in step || 'seam' in step) holds.push({ kind: 'recess', on: String(then.get(by.a)?.way) === String(then.get(step.part)?.way) ? onto : part });
    }
    return holds.length ? holds : [{ kind: step && ('plane' in step || 'outline' in step) ? 'flat' : 'none' }];
  };
  /** The way `part` came off `onto`: how the two moved apart when they were parted. */
  const outOf = (part: string, onto: string): Vec3 => {
    const m = meet(part, onto);
    if (m?.axis) return m.between[1] === part ? m.axis : (m.axis.map((v) => -v) as Vec3);
    const by = partedBy(part, onto, cuts), a = by && then.get(by.a), b = by && then.get(by.b);
    return (a && b && unit(minus(a.way, b.way))) ?? unit(minus(middle(part), middle(onto))) ?? [0, 0, 1];
  };

  /*
   * The order: the cuts the other way round. What a cut parted goes together again with all that was cut off each side later already on
   * it, so every step is one move back along the way the two sides came apart. Put on one by one instead, a part with pegs to two others
   * could not go in when those two were joined before. The side with the middle of the figure stays, else the larger one.
   */
  const order: Joining[] = [], all = parts.map((p) => p.key), sum = (g: readonly string[]): number => g.reduce((n, k) => n + volume.get(k)!, 0);
  const join = (sides: string[][]): string[] => {
    const left = [...sides].sort((a, b) => Number(b.includes(central)) - Number(a.includes(central)) || sum(b) - sum(a) || (a[0]! < b[0]! ? -1 : 1));
    let base = left.shift()!;
    while (left.length) {
      const near = (g: readonly string[]): boolean => meetings.some(({ between: [a, b] }) => (g.includes(a) && base.includes(b)) || (g.includes(b) && base.includes(a)));
      const [moving] = left.splice(Math.max(0, left.findIndex(near)), 1) as [string[]];
      const pairs = moving.flatMap((part) => base.flatMap((onto) => { const m = meet(part, onto); return m ? [{ part, onto, m, holds: holdsOf(part, onto) }] : []; })).sort((a, b) => Number(places(b.holds)) - Number(places(a.holds)) || meetings.indexOf(a.m) - meetings.indexOf(b.m));
      const top = pairs[0], far = (a: string, b: string): number => Math.hypot(...minus(middle(a), middle(b)));
      // Nothing of the two sides was found to touch: the largest part of the one, on the nearest of the other.
      const part = top?.part ?? [...moving].sort((a, b) => volume.get(b)! - volume.get(a)!)[0]!, onto = top?.onto ?? [...base].sort((a, b) => far(a, part) - far(b, part))[0]!;
      order.push({
        part, onto, along: moving.filter((k) => k !== part), base, holds: top?.holds ?? holdsOf(part, onto), out: outOf(part, onto), at: top?.m.at ?? null, sure: !!top, ...(!top && deletedOf(cuts).length && { apart: true as const }),
        also: pairs.slice(1).flatMap((o) => (loosely(o.m) ? [{ part: o.part, onto: o.onto, holds: o.holds.filter((h) => h.kind === 'pegs' || h.kind === 'pins' || h.kind === 'plug' || h.kind === 'magnets'), at: o.m.at }] : [])),
      });
      base = [...base, ...moving];
    }
    return base;
  };
  let groups = all.map((k) => [k]);
  for (let i = cuts.length - 1; i >= 0; i--) {
    // The sides of this cut: what each part is under it, by the next piece of its name.
    const from = `${cuts[i]!.part}.`, side = (g: readonly string[]): string | null => (g[0]!.startsWith(from) ? g[0]!.slice(from.length).split('.')[0]! : null), mine = groups.filter((g) => side(g) !== null);
    if (new Set(mine.map(side)).size > 1) groups = [...groups.filter((g) => side(g) === null), join(mine)];
  }
  if (groups.length > 1) join(groups);
  return { first: order[0]?.onto ?? central, steps: inPairs(order, new Map(parts.map((p) => [p.key, p.size]))) };
}

/** Two alike parts that follow each other and go on the same part in the same way, such as two eyes or two arms, are one step. */
function inPairs(order: readonly Joining[], size: ReadonlyMap<string, Vec3>): Joining[][] {
  const steps: Joining[][] = [], alike = (a: Joining, b: Joining): boolean => {
    const [x, y] = [size.get(a.part)!, size.get(b.part)!];
    return a.onto === b.onto && a.sure && b.sure && ![a, b].some((j) => j.also.length || j.along.length) && x.every((v, k) => Math.max(v, y[k]!) <= 1.25 * Math.min(v, y[k]!)) && a.holds.map((h) => h.kind).join() === b.holds.map((h) => h.kind).join();
  };
  for (const j of order) {
    const before = steps.at(-1);
    if (before?.length === 1 && alike(before[0]!, j)) before.push(j);
    else steps.push([j]);
  }
  return steps;
}

/** The loose pegs, those of one kind and size together, with the numbers of the steps they are for. */
export function pegList(steps: readonly (readonly Joining[])[]): (LoosePeg & { count: number; steps: number[] })[] {
  const out = new Map<string, LoosePeg & { count: number; steps: number[] }>();
  steps.forEach((step, i) => step.flatMap((j) => [j, ...j.also]).flatMap((j) => j.holds).forEach((h) => {
    if (h.kind === 'pegs') for (const { shape, widthMm, lengthMm, sized, filament, drill, roomMm, pivot } of h.pegs) {
      const key = `${shape} ${widthMm.toFixed(1)} ${lengthMm.toFixed(1)}${drill ? ` drill ${(roomMm ?? 0).toFixed(2)}${pivot ? ' pivot' : ''}` : ''}`, p = out.get(key) ?? { shape, widthMm, lengthMm, ...(sized && { sized }), ...(filament && { filament }), ...(drill && { drill }), ...(roomMm !== undefined && { roomMm }), ...(pivot && { pivot }), count: 0, steps: [] };
      p.count++;
      if (!p.steps.includes(i + 1)) p.steps.push(i + 1);
      out.set(key, p);
    }
  }));
  return [...out.values()].sort((a, b) => b.widthMm - a.widthMm || b.lengthMm - a.lengthMm);
}

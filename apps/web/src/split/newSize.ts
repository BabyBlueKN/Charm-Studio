/**
 * The same split at another size. What belongs to the shape of the figure goes with it: lines, planes, places, how far into it something goes. What is
 * made for the printer and for fingers stays in mm: gaps, pegs and pins, tapers, seats, walls, magnets, and the band in which a seam is made even.
 */
import type { Pocket } from '@charm-studio/mesh';
import type { Vec3 } from '@charm-studio/core';
import { TUNE_MOST, isHand, isMagnet, uncutSteps, type CutStep, type JointChoice, type PegChoice, type Plane, type Recipe, type Tune } from './recipe';
import type { PlanItem, PlanState } from './model';

const by = (v: readonly number[], k: number): Vec3 => [v[0]! * k, v[1]! * k, v[2]! * k];
const plane = (p: Plane, k: number): Plane => ({ normal: p.normal, point: by(p.point, k) });
/** The places a straight cut goes through. */
const spots = <T extends { centre: readonly number[]; areaMm2: number; reachMm: number }>(at: readonly T[], k: number): T[] => at.map((q) => ({ ...q, centre: by(q.centre, k), areaMm2: q.areaMm2 * k * k, reachMm: q.reachMm * k }));

/** One step at `k` times the size. What it made is left out: that is known once it is made again. */
export function stepAt(step: CutStep, k: number): CutStep {
  const { made: _, ...s } = step;
  if ('plane' in s) return { ...s, plane: plane(s.plane, k), at: s.at && spots(s.at, k), ...(s.bend && { bend: { line: s.bend.line.map((q) => by(q, k)) } }) };
  if ('object' in s) return { ...s, ...(s.deeper && { deeper: { ...s.deeper, depthMm: s.deeper.depthMm * k } }), ...(s.stand && { stand: { ...s.stand, at: s.stand.at * k } }), ...(s.end && { end: plane(s.end, k) }), ...(s.line && { line: s.line.map((l) => ({ ...l, points: l.points.map((q) => by(q, k)) })) }) };
  if ('base' in s) return { ...s, base: { at: s.base.at * k, upTo: s.base.upTo * k } };
  if ('repair' in s) return { ...s, repair: { ...s.repair, aroundMm: s.repair.aroundMm * k } };
  if ('smooth' in s) return { ...s, smooth: { ...s.smooth, spots: s.smooth.spots.map((q) => ({ ...q, radiusMm: q.radiusMm * k })), ...(s.smooth.area && { area: { ...s.smooth.area, eye: by(s.smooth.area.eye, k) } }) } };
  if ('seam' in s) return { ...s, seam: { ...s.seam, dots: s.seam.dots.map((q) => by(q, k)) } };
  if ('loop' in s) return { ...s, loop: { ...s.loop, points: s.loop.points.map((q) => by(q, k)), ...(s.loop.foot && { foot: s.loop.foot.map((q) => by(q, k)) }), ...(s.loop.footStop && { footStop: plane(s.loop.footStop, k) }) } };
  if ('band' in s) return { ...s, band: { ...s.band, points: s.band.points.map((q) => by(q, k)) } };
  if ('outline' in s) return { ...s, outline: { ...s.outline, line: s.outline.line.map((q) => by(q, k)) } };
  if ('taper' in s) return { ...s, taper: { ...s.taper, line: s.taper.line.map((q) => by(q, k)) } };
  if ('divide' in s) return { ...s, divide: { ...s.divide, line: s.divide.line.map((q) => by(q, k)) } };
  return s as CutStep;
}

const upTo = (v: number, most: number): number => Math.max(-most, Math.min(most, v));
/** Only hand adjustments have slider limits. Shared positions are model coordinates. */
const tuneAt = <T extends Tune>(t: T, k: number): T => ({
  ...t,
  ...(t.shared && { shared: t.shared.map((p) => ({ ...p, at: by(p.at, k) })) }),
  ...(t.at && { at: [upTo(t.at[0] * k, TUNE_MOST.atMm), upTo(t.at[1] * k, TUNE_MOST.atMm)] as const }),
  ...(t.betweenMm !== undefined && { betweenMm: upTo(t.betweenMm * k, TUNE_MOST.betweenMm) }),
});
/** The joints whose connectors cannot go as far out as `k` times the size asks for. */
export const heldBack = (pegs: PegChoice | undefined, k: number): string[] => Object.entries(pegs?.joints ?? {}).flatMap(([key, c]) => (isHand(c) && ((c.betweenMm ?? 0) * k > TUNE_MOST.betweenMm || c.at?.some((v) => Math.abs(v * k) > TUNE_MOST.atMm)) ? [key] : []));
function jointAt(c: JointChoice, k: number): JointChoice {
  if (isHand(c)) return tuneAt(c, k);
  if (!isMagnet(c)) return c;
  // Move the magnet with the mouth, keeping its depth below the face.
  const move = (p: Pocket): Pocket => {
    const at = by(p.at, k);
    return { ...p, at, magnetAt: p.magnetAt.map((v, i) => at[i]! + (v - p.at[i]!)) as Vec3 };
  };
  return { ...tuneAt(c, k), ...(c.sharedPairs && { sharedPairs: c.sharedPairs.map((pair) => ({
    ...pair, pockets: [move(pair.pockets[0]), move(pair.pockets[1])] as [Pocket, Pocket],
  })) }) };
}
export const pegsAt = (pegs: PegChoice, k: number): PegChoice => (pegs.joints ? { ...pegs, joints: Object.fromEntries(Object.entries(pegs.joints).map(([key, c]): [string, JointChoice] => [key, jointAt(c, k)])) } : pegs);

/** For another pose: connectors laid out by hand over several parts stood at places of the old one, so those are laid out anew. All else that was chosen stays. */
export const pegsPosed = (pegs: PegChoice): PegChoice => (pegs.joints ? { ...pegs, joints: Object.fromEntries(Object.entries(pegs.joints).map(([key, c]): [string, JointChoice] => { const { shared: _s, sharedPairs: _p, ...rest } = c as JointChoice & { shared?: unknown; sharedPairs?: unknown }; return [key, rest as JointChoice]; })) } : pegs);

/** How tall the model is now: a size step makes it another height than it was opened at. */
export const tallNow = (r: Pick<Recipe, 'tallMm' | 'cuts'>): number => r.cuts.reduce((mm, c) => ('size' in c ? mm * c.size.factor : mm), r.tallMm);

/** How many steps at the start were done to the whole model, before the first cut. */
export function wholeSteps(cuts: readonly CutStep[]): number {
  const cut = cuts.findIndex((c) => !uncutSteps([c]) && !('lighten' in c));
  return cut < 0 ? cuts.length : cut;
}

/**
 * All steps for a model `k` times as large. What was done to the whole model before the first cut (made ready, lighter, touched up) is done at the size it was
 * done at, as the cuts are kept by the triangles that came of it, and the size is changed after that. `from`: the first step that is another one. `tail`: how many come after what was done to the whole model.
 */
export function recipeAt(r: Recipe, k: number): { recipe: Recipe; from: number; tail: number } {
  const n = wholeSteps(r.cuts), whole = r.cuts.slice(0, n), others = { ...(r.pegs && { pegs: pegsAt(r.pegs, k) }), ...(r.left && { left: r.left.map((q) => ({ ...q, at: q.at.map((v) => v * k) as Vec3 })) }) }, cuts = r.cuts.slice(n).map((c) => stepAt(c, k));
  if (!whole.length) return { recipe: { ...r, ...others, tallMm: r.tallMm * k, cuts }, from: 0, tail: cuts.length };
  const last = whole.at(-1)!, before = 'size' in last ? whole.slice(0, -1) : whole, factor = ('size' in last ? last.size.factor : 1) * k;
  // Back at the size it was made ready at: then there is nothing to say of the size.
  const same = Math.abs(factor - 1) < 1e-9, part = partAfter(last);
  return { recipe: { ...r, ...others, cuts: [...before, ...(same ? [] : [{ part, size: { factor } } satisfies CutStep]), ...cuts] }, from: before.length, tail: cuts.length };
}
/** How a step is tried at another size: as it was, then with the connector that the app picks, then without one, and at last only cut. */
export function sizeTries(step: CutStep): CutStep[] {
  if (!('object' in step) || !step.connector || step.connector.kind === 'none') return [step];
  const { plug: _, stand: _s, ...rest } = step, as = (kind: 'auto' | 'none'): CutStep => ({ ...rest, connector: { ...step.connector!, kind } });
  const bare: CutStep = { part: step.part, object: step.object, ...(step.withLast && { withLast: true }), ...(step.looks && { looks: step.looks }), ...(step.seams && { seams: step.seams }) };
  return [step, ...(step.connector.kind === 'auto' ? [] : [as('auto')]), as('none'), ...(step.end ? [] : [bare])];
}
/** What the whole model is called after a step that changed all of it. */
const partAfter = (c: CutStep): string => ('size' in c || 'posed' in c ? c.part : `${c.part}.${'touch' in c ? c.touch.marks.length : 1}`);

/** The parts of a plan at `k` times the size. */
export function itemAt(i: PlanItem, k: number): PlanItem {
  const two = k * k, three = two * k, more = i as PlanItem & { mm2?: number };
  return {
    ...i,
    ...(i.plane && { plane: plane(i.plane, k) }),
    ...(i.edge && { edge: { ...i.edge, loop: i.edge.loop.map((q) => by(q, k)), offMm: i.edge.offMm * k, flat: plane(i.edge.flat, k), ...(i.edge.foot && { foot: i.edge.foot.map((q) => by(q, k)) }), ...(i.edge.footStop && { footStop: plane(i.edge.footStop, k) }) } }),
    // A straight cut whose seam was moved: its plane, its places and its line.
    ...(i.bent && { bent: { plane: plane(i.bent.plane, k), ...(i.bent.at !== undefined && { at: i.bent.at && spots(i.bent.at, k) }), ...(i.bent.line && { line: i.bent.line.map((q) => by(q, k)) }) } }),
    ...(i.widest && { widest: { ...i.widest, loop: i.widest.loop.map((q) => by(q, k)), offMm: i.widest.offMm * k, marksMm2: [i.widest.marksMm2[0] * two, i.widest.marksMm2[1] * two] as [number, number] } }),
    ...(i.band && { band: { ...i.band, loop: i.band.loop.map((q) => by(q, k)) } }),
    ...(i.stand && { stand: { ...i.stand, at: i.stand.at * k } }),
    ...(i.end && { end: plane(i.end, k) }),
    ...(i.drawn && { drawn: { ...i.drawn, points: i.drawn.points.map((q) => by(q, k)) } }),
    ...(i.tune && { tune: tuneAt(i.tune, k) }),
    ...(i.standsMm3 !== undefined && { standsMm3: i.standsMm3 * three }), ...(i.touchesMm2 !== undefined && { touchesMm2: i.touchesMm2 * two }), ...(i.lies && { lies: { onFaceMm3: i.lies.onFaceMm3 * three } }),
    ...(i.line && { line: { offMm: i.line.offMm * k, farMm: i.line.farMm * k, beforeMm: i.line.beforeMm === null ? null : i.line.beforeMm * k } }),
    ...(i.shell && { shell: { leftMm2: i.shell.leftMm2 * two, biteMm2: i.shell.biteMm2 * two, unevenMm: i.shell.unevenMm * k, offMm: i.shell.offMm * k, farMm: i.shell.farMm * k } }),
    ...(i.notFlat && { notFlat: { biteMm2: i.notFlat.biteMm2 * two, unevenMm: i.notFlat.unevenMm * k } }),
    ...(more.mm2 !== undefined && { mm2: more.mm2 * two }),
    // What a group was made of, for Ungroup.
    ...(i.group && { group: { ...i.group, was: i.group.was.map((q) => itemAt(q, k)) } }),
    supportSavedMm3: i.supportSavedMm3 * three,
  };
}
export function planAt(p: PlanState, k: number): PlanState {
  // How many parts there can be is worked out for the model at its old size, and so is what is lit up on it.
  const { lit: _, chosenLit: _c, between: _b, levels: _l, unsplit, ...rest } = p, all = (l: PlanItem[][] | undefined): PlanItem[][] | undefined => l?.map((q) => q.map((i) => itemAt(i, k)));
  return { ...rest, items: p.items.map((i) => itemAt(i, k)), after: null, edit: null, ...(unsplit && { unsplit: { ...(unsplit.was !== undefined && { was: unsplit.was }), before: unsplit.before.map((i) => itemAt(i, k)), made: unsplit.made, now: unsplit.now } }), ...(p.smoothedMm !== undefined && { smoothedMm: p.smoothedMm * k }), ...(p.back && { back: all(p.back)! }), ...(p.forth && { forth: all(p.forth)! }) };
}

interface Boxed { key: string; min: Vec3; max: Vec3; clean?: { connectors: readonly { kind: string; depthMm: number }[] } | null }
const heldBy = (p: Boxed | undefined): { kind: string; depthMm: number } => p?.clean?.connectors[0] ?? { kind: 'none', depthMm: 0 };
/**
 * The first part that is not what it was, at `k` times the size: another place or another size than its connectors can account for (`slackMm` on a side, they keep
 * their mm; where a part is held in another way now, such as a small one that lay in a flat seat and has a peg at the new size, also by how deep that seat or that peg goes). Null: all are there, under the same names.
 */
export function otherPart(was: readonly Boxed[], is: readonly Boxed[], k: number, slackMm: number): string | null {
  const now = new Map(is.map((p) => [p.key, p])), most = slackMm + Math.max(0, ...was.map((p) => { const a = heldBy(p), b = heldBy(now.get(p.key)); return a.kind === b.kind ? 0 : Math.max(k * a.depthMm, b.depthMm); }));
  for (const p of was) {
    const q = now.get(p.key);
    if (!q || [0, 1, 2].some((c) => Math.abs(q.min[c]! - k * p.min[c]!) > most || Math.abs(q.max[c]! - k * p.max[c]!) > most)) return p.key;
  }
  return is.find((p) => !was.some((w) => w.key === p.key))?.key ?? null;
}

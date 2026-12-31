/**
 * Parts of a plan that are likely to come out badly, told before anything is cut, and left on when that is asked for (owner, 2026-12-31). The
 * plan itself stays as it is: only the button and the slider take a part out of it. How it is found is in packages/mesh/src/hardParts.ts.
 */
import { splitterDefaults } from '@charm-studio/defaults';
import { useEffect } from 'react';
import { create } from 'zustand';
import { askModel, byHand, setPlanCount, tickPlan, useModel, type PlanItem, type PlanState } from './model';

/** What was found: how much of a part catches, by its skin, for the list it was asked for last. */
interface Found { part: string; of: string; catches: ReadonlyMap<string, number> }
export const useHard = create<{ found: Found | null }>(() => ({ found: null }));
const NONE: ReadonlyMap<string, number> = new Map();
const listOf = (plan: Pick<PlanState, 'items'>): string => plan.items.map((i) => i.object).join('\n');

/** Has the plan looked over whenever its parts change. */
export function useHardParts(plan: PlanState): ReadonlyMap<string, number> {
  const found = useHard((h) => h.found), of = listOf(plan), wait = plan.asked !== undefined || !!plan.edit, known = found?.part === plan.part && found.of === of;
  useEffect(() => {
    if (known || wait) return;
    let here = true;
    const soon = setTimeout(() => {
      const objects = of.split('\n');
      // A hint only: when it cannot be found, the plan is as good as before.
      void askModel((a) => a.planHard(plan.part, objects)).then((got) => { if (here) useHard.setState({ found: { part: plan.part, of, catches: new Map(got.flatMap((c, k) => (c === null ? [] : [[objects[k]!, c] as const]))) } }); }, () => undefined);
    }, splitterDefaults.hardParts.lookAfterMs);
    return () => { here = false; clearTimeout(soon); };
  }, [known, wait, of, plan.part]);
  // Until the new list is looked over, a part that is as it was keeps its mark.
  return found?.part === plan.part ? found.catches : NONE;
}
/** The parts that are likely to come out badly, the worst first. A straight cut, and a ring that goes with another part, are not told of. */
export const hardIn = (items: readonly PlanItem[], catches: ReadonlyMap<string, number>): PlanItem[] =>
  items.filter((i) => i.object && i.kind !== 'plane' && !i.band && (catches.get(i.object) ?? 0) >= splitterDefaults.hardParts.catches).sort((a, b) => catches.get(b.object)! - catches.get(a.object)! || items.indexOf(a) - items.indexOf(b));

/** The list with these parts left on, and the rings round them. */
export function leftOn(items: readonly PlanItem[], leave: readonly PlanItem[]): PlanItem[] {
  return items.map((i) => (i.on && !i.locked && (leave.some((l) => l.id === i.id) || leave.some((l) => i.band?.round === l.object)) ? { ...i, on: false } : i));
}
export const leaveOn = (items: readonly PlanItem[], leave: readonly PlanItem[]): void => tickPlan(leftOn(items, leave));

const count = (items: readonly PlanItem[]): number => items.filter((i) => i.on).length + 1;
/** Where the slider stands: the list as it was before it was moved, and which parts of that it can leave on, the worst first. */
interface Slid { from: PlanItem[]; hard: PlanItem[] }
/** By the list it made, so that it is known again after Undo and Redo. */
const made = new WeakMap<readonly PlanItem[], Slid>();
let now: Slid | null = null;
/** How many parts the slider left on, that it takes off again when it goes back. */
export const slidOff = (items: readonly PlanItem[]): number => { const s = made.get(items); return s ? s.from.filter((i) => i.on && items.some((o) => o.id === i.id && !o.on)).length : 0; };
/**
 * What `want` parts are made from: with fewer than there were, first the hard ones are left on, the worst first, and only then others are joined
 * (`only` false). The same number gives the same list again, whichever way the slider went.
 */
export function startFor(want: number, { from, hard }: Slid): { items: PlanItem[]; only: boolean } {
  let items = from;
  for (const h of hard) { if (count(items) <= want) break; items = leftOn(items, [h]); }
  return { items, only: count(items) === want };
}
/** More or fewer parts, as the slider and its buttons ask for them. */
export async function askParts(want: number, move?: object): Promise<void> {
  const plan = useModel.getState().plan, found = useHard.getState().found;
  if (!plan) return;
  // While a number is worked out the next one starts from the same list.
  if (plan.asked === undefined || !now) now = made.get(plan.items) ?? { from: plan.items, hard: found?.part === plan.part && found.of === listOf(plan) ? hardIn(plan.items, found.catches).filter((i) => !byHand(i, plan.gaps ?? plan.hadGaps)) : [] };
  const slid = now, start = slid.hard.length ? startFor(want, slid) : null;
  await setPlanCount(want, move, start ?? undefined);
  const after = useModel.getState().plan;
  if (slid.hard.length && now === slid && after?.part === plan.part && after.asked === undefined) made.set(after.items, slid);
}

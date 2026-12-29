/** Lays a part of a figure the way on which it can stand while it prints: of the ways that were worked out for it (split/goals.ts), the first that stands, else one that a joined foot would hold. */
import { riskInWorker } from '../export/client';
import { GOALS } from '../split/goals';
import { askModel, holdsNow, layOf, setPartWay, useModel } from '../split/model';
import type { ByHandWay } from '../split/recipe';
import { gradeOf } from './standWords';

/** False: no way is better than how it lies now. */
export async function turnSafely(key: string): Promise<boolean> {
  const s = useModel.getState(), { lay } = s, now = lay.on ? layOf(s, key) : null, seen = new Set<string>();
  if (!holdsNow(s)[key]?.goals) return false;
  const gradeAs = async (as: NonNullable<ReturnType<typeof layOf>> | null) => gradeOf(await riskInWorker(await askModel((a) => a.laidPart(key, as))));
  let least: number = await gradeAs(now), best: ByHandWay | null = null;
  seen.add(JSON.stringify(now));
  for (const way of [...GOALS, 'own'] as const) {
    const as = layOf({ ...s, lay: { ...lay, on: true, props: lay.props ?? 'steady', hand: { ...lay.hand, [key]: way } } }, key);
    if (!as || !least || seen.has(JSON.stringify(as))) continue;
    seen.add(JSON.stringify(as));
    const grade = await gradeAs(as);
    if (grade < least) { least = grade; best = way; }
  }
  // Something else was done meanwhile.
  if (!best || useModel.getState().now !== s.now || useModel.getState().lay !== lay) return false;
  setPartWay(key, best);
  return true;
}

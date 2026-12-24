/** "How should the parts lie?" (W-65, slice 6): Best looking, Simple or Strong for all parts of a split at once, each with what it costs, and other than that for one part by hand. */
import { useEffect } from 'react';
import { compareGoals, costNow, holdsNow, liesOtherwise, partNamed, setGoal, setPartWay, standsNow, useModel } from '../split/model';
import type { ByHandWay } from '../split/recipe';
import { costWords, GOAL_NAMES, GOALS, goalWords, listed, together } from '../split/goals';
import { useLengths } from '../state/units';
import { Cards, Group, Pick } from './parts';

export function PartWays({ disabled }: { disabled: boolean }) {
  const s = useModel(), L = useLengths(), { lay, now, comparing, phase } = s, { parts } = now, has = holdsNow(s), hand = lay.hand ?? {}, byHand = parts.filter((p) => hand[p.key]), goal = lay.on ? lay.goal ?? null : null;
  // What each costs is worked out as long as this is open. Opening another model starts anew.
  useEffect(() => { if (phase === 'open') compareGoals(true); }, [phase, comparing]);
  useEffect(() => () => compareGoals(false), []);
  const thin = parts.some((p) => has[p.key]?.goals?.thin), lost = parts.filter((p) => has[p.key]?.goals === null), left = parts.filter((p) => !has[p.key]?.goals && !lost.includes(p)).length;
  // Said here too, as nobody has to look into 3D Splitter for it.
  const falls = goal ? parts.filter((p) => standsNow(s, p.key)?.what === 'none').map((p) => partNamed(s, p)) : [];
  const options = GOALS.map((id) => {
    const costs = parts.flatMap((p) => costNow(s, p.key, hand[p.key] ?? id) ?? []), known = costs.length === parts.length, other = parts.filter((p) => !hand[p.key] && liesOtherwise(s, p.key, id)).map((p) => partNamed(s, p));
    return { id, name: GOAL_NAMES[id], wide: true, text: known ? goalWords(id, other, thin) : { looks: 'Marks and wide layer lines go where nobody looks.', simple: 'Flat and firm on the plate, with little support.', strong: 'Layers run along thin places, so they break less easily.' }[id], ...(known && { cost: costWords(together(costs), (mm) => L.len(mm, 0)) }) };
  });
  const ways: { id: ByHandWay | 'all'; name: string }[] = [{ id: 'all', name: goal ? `As all parts: ${GOAL_NAMES[goal]}` : 'As it lies now' }, ...GOALS.map((id) => ({ id, name: GOAL_NAMES[id] })), ...(goal ? [{ id: 'own' as const, name: 'As in 3D Splitter' }] : [])];
  return (
    <Group title="How should the parts lie?" testId="print-ways">
      <Cards label="How should the parts lie?" value={goal} options={options} disabled={disabled} testId="print-way" onChoose={setGoal} />
      <p className="print-hint" role="status" data-testid="print-ways-note">
        {s.wayProblem ? `What it costs could not be worked out: ${s.wayProblem}` : lost.length > 0 ? `What it costs could not be worked out for ${lost.map((p) => partNamed(s, p)).join(', ')}.` : left > 0 ? `Working out what each costs: ${left === 1 ? 'one part' : `${left} parts`} to go. You can go on meanwhile.` : `${goal ? '' : 'None is chosen: the parts lie as in 3D Splitter. '}Worked out by us, not tested in print. The support is an estimate: Bambu Studio may use more or less.`}
      </p>
      {falls.length > 0 && <p className="print-hint" role="status" data-testid="print-ways-falls">{listed(falls)} may fall over while {falls.length === 1 ? 'it prints' : 'they print'}. Leave the supports of Bambu Studio on.</p>}
      <details className="print-more print-by-hand" data-testid="print-by-hand">
        <summary><span>Choose for one part</span><small>{byHand.length ? `${byHand.length} chosen by hand` : ''}</small></summary>
        {parts.map((p) => {
          const name = partNamed(s, p), way = hand[p.key];
          return (
            <div key={p.key} data-testid="print-part-way">
              <Pick label={name} value={way ?? 'all'} options={way === 'own' && !goal ? [...ways, { id: 'own' as const, name: 'As in 3D Splitter' }] : ways} disabled={disabled} testId="print-part-way-choice" onChoose={(id) => setPartWay(p.key, id === 'all' ? null : id)} />
              {way && <p className="print-hint">Chosen by hand: the choice for all parts leaves it alone. <button type="button" className="link-btn" disabled={disabled} aria-label={`${goal ? 'Lay it as all parts' : 'Lay it as before'}: ${name}`} data-testid="print-part-back" onClick={() => setPartWay(p.key, null)}>{goal ? 'Lay it as all parts' : 'Lay it as before'}</button></p>}
            </div>
          );
        })}
      </details>
    </Group>
  );
}

/** Every colour its own part (owner, 2026-12-27): the choice before planning, and what the plan leaves with more than one colour, and why. */
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { HelpMark } from '../ui/HelpMark';
import { Scissors } from 'lucide-react';
import { colourWord } from './figure';
import type { MixedArea } from './shapeLevels';
import { askModel, takeMixed, type PlanState } from './model';

export const useEvery = create<{ on: boolean }>(() => ({ on: false }));

export function WhichParts({ disabled }: { disabled: boolean }) {
  const on = useEvery((s) => s.on);
  return (
    <div className="simple-line which-parts">
      <div className="segmented" role="group" aria-label="Which parts">
        <button type="button" aria-pressed={!on} className={on ? undefined : 'on'} disabled={disabled} data-testid="parts-natural" onClick={() => useEvery.setState({ on: false })}>Natural parts</button>
        <button type="button" aria-pressed={on} className={on ? 'on' : undefined} disabled={disabled} data-testid="parts-every" onClick={() => useEvery.setState({ on: true })}>Every color its own part</button>
      </div>
      <HelpMark what="Which parts">Natural parts follow the shape and the colors, as a person would take the figure apart. With every color its own part, each part prints in one filament, as far as it can: you see what keeps a second color, and why.</HelpMark>
    </div>
  );
}

const mm = (v: number): string => (v < 10 ? v.toFixed(1) : v.toFixed(0));
/** Why it stays, in plain words. */
export function whyMixed({ why, sizeMm, mm2, pieces }: Pick<MixedArea, 'why' | 'sizeMm' | 'mm2' | 'pieces'>): string {
  switch (why) {
    case 'thin': return `Too thin to print by itself: about ${mm(sizeMm)} mm wide`;
    case 'small': return pieces.length > 1 ? `Too small to hold: ${pieces.length} spots, up to ${mm(sizeMm)} mm long` : `Too small to hold: ${mm(sizeMm)} mm long, ${mm(mm2)} mm²`;
    case 'hidden': return 'Hidden behind another part';
    case 'skin': return 'Painted on bare skin, where a seam would show';
    case 'shade': return 'Light or shade of the same color';
    case 'eye': return 'Stays whole, with its lashes';
    case 'fewer': return 'Left on: it is not ticked, or you asked for fewer parts';
  }
}

export function PlanColours({ plan, blocked }: { plan: PlanState; blocked: boolean }) {
  const { items, part, levels } = plan, [found, setFound] = useState<{ of: PlanState['items']; list: MixedArea[] } | null>(null);
  useEffect(() => {
    if (!levels) return;
    let here = true;
    // Typing a name or dragging the slider asks only for the last list.
    const soon = setTimeout(() => void askModel((a) => a.planMixed(part, items.map((i) => ({ object: i.object, off: !i.on })))).then((list) => { if (here) setFound({ of: items, list }); }, () => { if (here) setFound(null); }), 150);
    return () => { here = false; clearTimeout(soon); };
  }, [part, items, levels]);
  // Opened again: that is worked out only when it is asked for (`PlanParts`).
  if (!levels && plan.reopened) return <p className="hint" data-testid="plan-colours-later">Choose More ways to split to see which parts keep a second color.</p>;
  if (!levels) return <p className="hint" role="status" data-testid="plan-colours-none">This model could not be taken apart by every color, so these are its usual parts. <HelpMark name="What can I do instead?">Use Split by color, or add parts with Draw round it.</HelpMark></p>;
  if (!found) return <p className="hint" role="status">Looking for parts with more than one color…</p>;
  // What was found belongs to the list it was asked for: until the new one is there, nothing can be taken off by the old one.
  const now = found.of === items, { list } = found, parts = [...new Set(list.map((m) => m.on))], nameOf = (on: number): string => (on < 0 ? 'The body' : found.of[on]?.name || `Part ${on + 1}`);
  if (!list.length) return <p className="hint" role="status" data-testid="plan-colours-all">Every part has one color.</p>;
  return (
    <details className="more-options plan-colours" data-testid="plan-colours">
      <summary><span aria-live="polite">{parts.length} of {items.filter((i) => i.on).length + 1} parts keep a second color</span></summary>
      <p className="hint">Take it off anyway, or paint it over. <HelpMark name="How do I paint it over?">Cancel this plan, open Touch up colors, and click the spot: it takes the color around it. Then plan the parts again.</HelpMark></p>
      <ul>
        {parts.map((on) => (
          <li key={on} data-testid="plan-mixed">
            <strong>{nameOf(on)}</strong>
            {list.some((m) => m.on === on && m.why === 'eye') && (
              <span className="plan-mixed-area">
                {list.filter((m) => m.on === on && m.why === 'eye').map((m) => <span className="swatch" key={m.rgb.join()} style={{ background: `rgb(${m.rgb.join()})` }} aria-hidden />)}
                <small>Stays whole, with its lashes.</small>
              </span>
            )}
            {list.filter((m) => m.on === on && m.why !== 'eye').map((m) => { const word = colourWord(m.rgb).toLowerCase(), off = m.pieces.length > 0; return (
              <span className="plan-mixed-area" key={`${m.why} ${m.rgb.join()}`}>
                <span className="swatch" style={{ background: `rgb(${m.rgb.join()})` }} aria-hidden />
                <small>{word[0]!.toUpperCase() + word.slice(1)}. {whyMixed(m)}.</small>
                {off && <button type="button" className="icon-btn" disabled={blocked || !now || !!found.of[on]?.locked} title="Take it off anyway" aria-label={`Take ${word} off ${nameOf(on)} anyway`} data-testid="plan-mixed-take" onClick={() => void takeMixed(on, m.pieces, `${nameOf(on).replace('The body', 'Body')}, ${word}`)}><Scissors aria-hidden /></button>}
              </span>
            ); })}
          </li>
        ))}
      </ul>
    </details>
  );
}

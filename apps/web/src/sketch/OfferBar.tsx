/** Rules on the drawing (W-63, slice 5): the small bar that offers them beside what is chosen, and the quiet signs of those that hold. */
import { useLayoutEffect, useRef, useState } from 'react';
import type { DrawnRule, Offer, RuleName } from '@charm-studio/sketch';
import { place, type Spot, type Stage } from './SizeOnLine';
import { RULE_NAMES } from './words';

/** Small signs, drawn in a box of 16 by 16. */
const SIGNS: Record<RuleName, string> = {
  sameLength: 'M2 5.5h12M2 10.5h12',
  sameSize: 'M2 5.5h12M2 10.5h12',
  sideBySide: 'M5.5 14l3-12M9.5 14l3-12',
  squareCorner: 'M3 2v11h11M3 8h5v5',
  level: 'M1.5 8h13M4.5 5.5v5M11.5 5.5v5',
  upright: 'M8 1.5v13M5.5 4.5h5M5.5 11.5h5',
  sameMiddle: 'M8 2a6 6 0 1 0 .01 0M8 5.5a2.5 2.5 0 1 0 .01 0',
  mirror: 'M8 1.5v3M8 6.5v3M8 11.5v3M5.5 4L1.5 12h4zM10.5 4l4 8h-4z',
  smooth: 'M1.5 13h5c4.5 0 7-3 7-10',
  onLine: 'M1.5 12.5l13-9M8 5.5a2.5 2.5 0 1 0 .01 0',
  onCircle: 'M7 4a5 5 0 1 0 .01 0M11.5 2.5a2 2 0 1 0 .01 0',
  join: 'M1.5 8h4M10.5 8h4M8 5.5a2.5 2.5 0 1 0 .01 0',
  pin: 'M8 9v5.5M5 2h6l-1 4 2 3H4l2-3z',
};
export const RuleSign = ({ name }: { name: RuleName }) => <svg className="rule-sign" viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d={SIGNS[name]} /></svg>;

/** At most three rules for the things that are chosen. */
export function OfferBar({ offers, at, stage, onTake }: { offers: readonly Offer[]; at: Spot; stage: Stage; onTake: (o: Offer) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const names = offers.map((o) => o.name).join();
  useLayoutEffect(() => setSize({ w: box.current!.offsetWidth, h: box.current!.offsetHeight }), [names, stage.w]);
  return (
    <div ref={box} className="sk-offers" role="group" aria-label="Rules for what is chosen" data-testid="sk-offers" style={{ ...place(at, size.w, size.h, stage), visibility: size.w ? undefined : 'hidden' }}>
      {offers.map((o) => (
        <button key={o.name} type="button" className="btn small" data-testid={`sk-offer-${o.name}`} onClick={() => onTake(o)}>
          <RuleSign name={o.name} />{RULE_NAMES[o.name]}
        </button>
      ))}
    </div>
  );
}

/** Where the signs of one line, circle or point stand. */
export interface SignPlace { id: string; at: Spot; /** What it is called, for a screen reader. */ of: string; rules: readonly DrawnRule[] }

/** A sign takes this much room, px; more for a finger. */
export const signSize = (touch: boolean) => (touch ? 40 : 24);

/** The rules that hold, on the lines that are chosen or pointed at. A click takes one away. */
export function RuleSigns({ places, stage, touch, clash, onLight, onDrop }: { places: readonly SignPlace[]; stage: Stage; touch: boolean; /** The constraint in the way of what was asked. */ clash: string | null; onLight: (r: DrawnRule | null) => void; onDrop: (r: DrawnRule) => void }) {
  return places.map(({ id, at, of, rules }) => (
    <div key={id} className="sk-signs" role="group" aria-label={`Rules of ${of}`} style={place(at, rules.length * signSize(touch), signSize(touch), stage)}>
      {rules.map((r) => (
        <button key={r.ids[0]} type="button" className={`sk-sign ${clash && r.ids.includes(clash) ? 'clash' : ''}`} data-testid={`sk-sign-${r.name}`} title={`${RULE_NAMES[r.name]}. Click to take this rule away`} aria-label={`${RULE_NAMES[r.name]}: take this rule away`}
          onPointerEnter={() => onLight(r)} onPointerLeave={() => onLight(null)} onFocus={() => onLight(r)} onBlur={() => onLight(null)} onClick={() => onDrop(r)}>
          <RuleSign name={r.name} />
        </button>
      ))}
    </div>
  ));
}

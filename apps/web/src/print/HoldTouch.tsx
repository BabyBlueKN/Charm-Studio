/** How support of our own holds the parts (W-65, "Supports that leave no marks"): by small necks that break off, or only touching them. A small choice by itself, to stand wherever the settings of support are. */
import { setInks, useInks } from '../split/inkChoice';
import { supportNow, useModel } from '../split/model';
import { Pick } from './parts';

/** `inTurn`: the parts are printed one after another, where the support has to be one with its part. */
export function HoldTouch({ disabled, inTurn }: { disabled: boolean; inTurn: boolean }) {
  const s = useModel(), touch = useInks((i) => i.touch) && !inTurn;
  if (!s.now.parts.some((p) => supportNow(s, p.key))) return null;
  return (
    <>
      <Pick<'necks' | 'touch'> label="Our support holds by" value={touch ? 'touch' : 'necks'} options={[{ id: 'necks', name: 'Small necks' }, { id: 'touch', name: 'Touching only' }]} disabled={disabled || inTurn} testId="print-touch" onChoose={(id) => setInks({ touch: id === 'touch' })} />
      {touch && <p className="print-hint" data-testid="print-touch-note">No extra grams. May let go while printing: not yet proven by a print.</p>}
    </>
  );
}

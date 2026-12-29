/** How support of our own holds the parts (W-65, "Supports that leave no marks"): by itself it only touches them; small necks that are one with the part, and leave marks, only when chosen. Then, where it holds a face that shows it only touches, by itself. */
import { setInks, useInks } from '../split/inkChoice';
import { holdsSeen, steadyNow, supportNow, tiltNow, useModel } from '../split/model';
import { Pick } from './parts';

export function HoldTouch({ disabled }: { disabled: boolean }) {
  const s = useModel(), touch = useInks((i) => i.touch), touchSeen = useInks((i) => i.touchSeen), held = s.now.parts.filter((p) => supportNow(s, p.key)), seen = held.some((p) => !tiltNow(s, p.key) && holdsSeen(steadyNow(s, p.key)));
  if (!held.length) return null;
  return (
    <>
      <Pick<'necks' | 'touch'> label="Our support holds by" value={touch ? 'touch' : 'necks'} options={[{ id: 'touch', name: 'Touching only' }, { id: 'necks', name: 'Small necks, joined' }]} disabled={disabled} testId="print-touch" onChoose={(id) => setInks({ touch: id === 'touch' })} />
      {seen && !touch && <label className="check"><input type="checkbox" checked={touchSeen} disabled={disabled} data-testid="print-touch-seen" onChange={(e) => setInks({ touchSeen: e.target.checked })} /> Only touch faces that show</label>}
      {(touch || (seen && touchSeen)) && <p className="print-hint" data-testid="print-touch-note">No extra grams. May let go while printing: not yet proven by a print.</p>}
    </>
  );
}

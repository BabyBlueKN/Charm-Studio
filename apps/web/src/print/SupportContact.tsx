/** "Contact layers" (W-65): the layers of Bambu Studio's support that a part lies on, from a roll of another material. Only offered when there is one at home. */
import type { Spool } from '@charm-studio/catalog';
import { contactCost } from '../printing/contact';
import type { ShownPlate } from '../printing/shownLayers';
import { setInks } from '../split/inkChoice';
import { helpLines } from '../ui/HelpMark';
import { Pick } from './parts';
import { gramWords } from './layers';
import { shortSpool } from './words';

const key = (s: Pick<Spool, 'productId' | 'colour'>): string => `${s.productId} ${s.colour}`;
/** `second`: whether the second nozzle prints it, on all plates that have it; null: the printer has none. `plain`: the parts it is used for are of one filament on each plate. `used`: false when no part gets support from Bambu Studio. */
export function SupportContact({ rolls, value, inTurn, second, plain, used, disabled }: { rolls: readonly Spool[]; value: Spool | null; inTurn: boolean; second: boolean | null; plain: boolean; used: boolean; disabled: boolean }) {
  if (!rolls.length) return null;
  return (
    <>
      <Pick label="Contact layers" value={value ? key(value) : ''} disabled={disabled} testId="print-contact" onChoose={(id) => { const s = rolls.find((r) => key(r) === id); setInks({ contact: s ? { productId: s.productId, colour: s.colour } : null }); }}
        options={[{ id: '', name: 'Same as the part' }, ...rolls.map((s) => ({ id: key(s), name: shortSpool(s.product, s.colour) }))]}
        help={helpLines(
          'The three layers of the support that the part lies on can be printed in another material. PLA and PETG hardly stick to each other, so no gap is needed between them, and the underside gets smoother.',
          'The rest of the support and the first layer stay in the filament of the part.',
          'Both materials must be dry. Not yet proven by a print.',
        )} />
      {value && <p className="print-hint" data-testid="print-contact-note">{inTurn ? 'Not used while the parts print one after another: choose another order.' : !used ? 'Not used: no part gets support from Bambu Studio.'
        : `${second ? 'The second nozzle prints it: nothing is flushed, only a prime tower is added.' : `Each change to it and back takes time and plastic. ${second === null ? (plain ? 'Best with two nozzles, as on an X2D.' : '') : 'Best with one colour on a plate: then the second nozzle prints it.'}`.trim()} The figures above leave it out; slice it to see how much. Not yet proven by a print.`}</p>}
    </>
  );
}

/** Under the figures of a sliced plate. */
export function ContactSaid({ plate, n, outside, name }: { plate: ShownPlate; n: number; outside: boolean; name: string }) {
  const cost = contactCost(plate, n, outside);
  if (!cost) return null;
  return <p className="print-hint" data-testid="contact-cost">Contact layers in {name}: {cost.changes} changes{cost.minutes !== null && `, about ${Math.max(1, Math.round(cost.minutes))} min`}, {gramWords(cost.grams)} thrown away.</p>;
}

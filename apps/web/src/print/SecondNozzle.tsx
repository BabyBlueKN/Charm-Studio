/** What the second nozzle of a printer prints, where a roll outside feeds it (X2D): only the contact of the support, or parts too. Remembered for each printer. */
import { chooseSecondNozzle, useSecondNozzle } from '../split/plates';
import { helpLines } from '../ui/HelpMark';
import { Pick } from './parts';

/** `contact`: a roll for the contact layers is chosen. */
export function SecondNozzle({ printerId, contact, disabled }: { printerId: string; contact: boolean; disabled: boolean }) {
  const parts = useSecondNozzle((s) => s.partsToo.includes(printerId));
  return (
    <>
      <Pick<'contact' | 'parts'> label="Auxiliary nozzle" value={parts ? 'parts' : 'contact'} disabled={disabled} testId="second-nozzle" onChoose={(v) => chooseSecondNozzle(printerId, v === 'parts')}
        options={[{ id: 'contact', name: 'Only support contact' }, { id: 'parts', name: 'Also for parts' }]}
        help={helpLines(
          'The roll outside feeds this nozzle. Small parts came out badly from it on a real print, so it prints no part unless you choose that.',
          'Only support contact: all colours of the parts come from the AMS. The roll outside prints the layers of the support that a part lies on, if you choose a roll for them under Support.',
          'Also for parts: on each plate it prints the colour that saves the most flushing, but never small parts or thin stripes.',
        )} />
      {!parts && !contact && <p className="print-hint" data-testid="second-nozzle-idle">Not used now: no roll is chosen for the contact layers.</p>}
    </>
  );
}

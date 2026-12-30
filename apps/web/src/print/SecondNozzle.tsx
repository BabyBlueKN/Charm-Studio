/** What the second nozzle of a printer prints, where a roll outside feeds it (X2D): nothing, or parts too. Remembered for each printer. */
import { chooseSecondNozzle, useSecondNozzle } from '../split/plates';
import { helpLines } from '../ui/HelpMark';
import { Pick } from './parts';

export function SecondNozzle({ printerId, disabled }: { printerId: string; disabled: boolean }) {
  const parts = useSecondNozzle((s) => s.partsToo.includes(printerId));
  return (
    <Pick<'nothing' | 'parts'> label="Auxiliary nozzle" value={parts ? 'parts' : 'nothing'} disabled={disabled} testId="second-nozzle" onChoose={(v) => chooseSecondNozzle(printerId, v === 'parts')}
      options={[{ id: 'nothing', name: 'Not used' }, { id: 'parts', name: 'Used too' }]}
      help={helpLines(
        'The roll outside feeds this nozzle. Small parts came out badly from it on a real print, so it prints nothing unless you choose that.',
        'Not used: everything comes from the AMS and is printed by the main nozzle, contact layers of the support too.',
        'Used too: on each plate it prints the colour that saves the most flushing, but never small parts or thin stripes. On a plate in one colour it prints the contact layers, if you choose a roll for them under Support.',
      )} />
  );
}

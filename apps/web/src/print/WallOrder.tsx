/** The order in which the walls print, as the file says it (`wallOrderDefaults`). */
import { wallOrderDefaults } from '@charm-studio/defaults';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Fact } from './parts';
import { wallOrderWords } from './wallWords';

export const WallOrder = ({ between, strategy }: { between: readonly boolean[]; strategy: string }) => (
  <Fact label="Order of walls" testId="print-wall-order">
    {wallOrderWords(between, [...wallOrderDefaults.figures, ...wallOrderDefaults.designs].includes(strategy))}{' '}
    <HelpMark name="Order of walls">{helpLines('With the finer choices, a part without overhangs prints its outer wall between two inner ones, for a smoother and more exact outside. It needs three walls. All other parts print the inner walls first, as overhangs hold better that way.')}</HelpMark>
  </Fact>
);

/** The order in which the walls print, as the file says it (`wallOrderDefaults`). */
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Fact } from './parts';
import { wallOrderWords } from './wallWords';

export const WallOrder = ({ between }: { between: readonly boolean[] }) => (
  <Fact label="Order of walls" testId="print-wall-order">
    {wallOrderWords(between)}{' '}
    <HelpMark name="Order of walls">{helpLines('With the finer choices, a part without overhangs prints its outer wall between two inner ones, for a smoother and more exact outside. It needs three walls, and no support made by Charm Studio on the part. All other parts print the inner walls first, as overhangs hold better that way.')}</HelpMark>
  </Fact>
);

/** How large a part is in a list, and whether the chosen printer can take it. */
import { useLengths } from '../state/units';
import { sizeOf, sizeText, tooLarge, type Box } from './partSize';
import { usePlate } from './sizesView';

/** `about`: not cut yet, so the size of its skin. */
export function PlanSize({ box, about = true, testId = 'plan-size' }: { box: Box; about?: boolean; testId?: string }) {
  const L = useLengths(), plate = usePlate(), size = sizeOf(box), large = tooLarge(size, plate);
  return <span className={large ? 'too-large' : undefined} data-testid={testId} title={large ? `Too large for ${plate.name}` : 'Width × depth × height'}>{large && 'Too large: '}{sizeText(L, size, about)}</span>;
}

/** What the Print page says about painted support on the parts of a split figure (`SplitPaint.tsx`). */
import { splitPaintDefaults } from '@charm-studio/defaults';
import type { MarksFit } from '../export/partMarks';

/** What to know about a part whose support was painted. */
export function markWords(fit: MarksFit | undefined, green: boolean): string {
  if (fit === 'other') return 'Was cut or made another way, so its painted support does not fit any more. Paint it again.';
  if (fit === 'turned') return 'Lies another way than when its support was painted. Look at it again.';
  return green ? 'Support as you painted it.' : 'No support where you painted it red.';
}
/** Green on what shows. Null: too little to speak of. */
export const seenWords = (mm2: number): string | null => (mm2 < splitPaintDefaults.leastMm2 ? null : `Green on about ${Math.round(mm2)} mm² that shows later. Support leaves marks there.`);
export const NOT_KEPT = 'There is no room in this browser to keep what you painted. It stays until you close the page, so save the file before that.';

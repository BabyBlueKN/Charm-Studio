/** What a file takes of each filament (W-71), and what that estimate could really come to. The slicer's own figures need no margin. */
import { printEstimateDefaults } from '@charm-studio/defaults';
import type { FilamentSlot } from '@charm-studio/document';
import type { PlateEstimate } from './estimate';

/** `most`: so much it could really be, g. `far`: the estimate is known to be far too low for this print. */
export interface FilamentNeed { of: Pick<FilamentSlot, 'productId' | 'vendor' | 'name' | 'colourName' | 'hex'>; grams: number; most?: number; far?: true }
export type NeedKind = keyof typeof printEstimateDefaults.off;
export const couldTake = (grams: number, kind: NeedKind): number => { const { share, more } = printEstimateDefaults.off[kind]; return grams > 0 ? Math.max(grams / (1 - share), grams + more) : 0; };

export function needsOf(slots: readonly FilamentSlot[], estimate: readonly PlateEstimate[], plates: readonly { printSequence?: string | undefined }[], nozzles: number): FilamentNeed[] {
  // Of a filament on several plates, the plate that is least sure counts.
  const kinds = estimate.map((e, k): NeedKind => (!e.changes ? 'one' : nozzles > 1 && plates[k]?.printSequence === 'by object' && e.each.filter((g) => g > 0).length > 2 ? 'turns' : 'several')), sure: readonly NeedKind[] = ['one', 'several', 'turns'];
  return slots.map(({ productId, vendor, name, colourName, hex }, i) => {
    const grams = estimate.reduce((n, e) => n + (e.each[i] ?? 0), 0), kind = sure[Math.max(0, ...estimate.map((e, k) => (e.each[i] ? sure.indexOf(kinds[k]!) : 0)))]!;
    return { of: { productId, vendor, name, colourName, hex }, grams, most: couldTake(grams, kind), ...(kind === 'turns' && { far: true as const }) };
  });
}

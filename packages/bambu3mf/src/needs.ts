/** What a file takes of each filament (W-71), and what that estimate could really come to. The slicer's own figures need no margin. */
import { printEstimateDefaults } from '@charm-studio/defaults';
import type { FilamentSlot } from '@charm-studio/document';
import type { PlateEstimate } from './estimate';

/** `most`: so much it could really be, g. */
export interface FilamentNeed { of: Pick<FilamentSlot, 'productId' | 'vendor' | 'name' | 'colourName' | 'hex'>; grams: number; most?: number }
export type NeedKind = keyof typeof printEstimateDefaults.off;
export const couldTake = (grams: number, kind: NeedKind): number => { const { share, more } = printEstimateDefaults.off[kind]; return grams > 0 ? Math.max(grams / (1 - share), grams + more) : 0; };

export function needsOf(slots: readonly FilamentSlot[], estimate: readonly PlateEstimate[]): FilamentNeed[] {
  // Of a filament on several plates, the plate that is least sure counts.
  return slots.map(({ productId, vendor, name, colourName, hex }, i) => {
    const grams = estimate.reduce((n, e) => n + (e.each[i] ?? 0), 0), kind: NeedKind = estimate.some((e) => e.each[i] && e.changes) ? 'several' : 'one';
    return { of: { productId, vendor, name, colourName, hex }, grams, most: couldTake(grams, kind) };
  });
}

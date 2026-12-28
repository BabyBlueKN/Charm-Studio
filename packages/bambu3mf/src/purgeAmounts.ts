/**
 * What a print file says about purging: for each change from one filament to another, how much goes out of the nozzle first. Bambu Studio does not
 * work that out for a file that says nothing: it takes 0, warns, and the colours run into each other.
 */
import { purgeAmountDefaults as D } from '@charm-studio/defaults';
import { flushed, light } from './estimate';

/** `support`: made to hold a part and to come off it (Bambu Support For PLA); its type may well say PLA. */
export interface PurgeFilament { hex: string; type: string; support?: boolean }

/** mm3 from each filament (one after another) to each: all of them for the first nozzle, then for the next, as Bambu Studio keeps them. */
export function purgeAmounts(filaments: readonly PurgeFilament[], nozzles: number): string[] {
  const one = filaments.flatMap((from, i) => filaments.map((to, k) => {
    if (i === k) return '0';
    const wanted = flushed(from, to, nozzles > 1) * (light(from.hex) < D.dark ? D.darkTimes : D.times), least = from.type === to.type && !from.support === !to.support ? 0 : D.otherMaterial;
    return String(Math.ceil(Math.min(D.most, Math.max(wanted, least)) / D.step) * D.step);
  }));
  return Array.from({ length: nozzles }, () => one).flat();
}

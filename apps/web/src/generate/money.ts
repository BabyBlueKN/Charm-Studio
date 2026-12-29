/** What a rented computer has cost, and how long it may go on. Used in the page and by the app's own server. */
import { generateDefaults } from '@charm-studio/defaults/generate';

/** `stopAt`: RunPod stops it then, whatever anybody asks. */
export interface Rented { pricePerHour: number | null; startedAt: string; stopAt?: string | null }
/** From when it was started until now: it is paid from then on, not from when it first answered. Null when its price is not known. */
export const spentUsd = ({ pricePerHour, startedAt }: Rented, now: number): number | null => (pricePerHour === null ? null : (pricePerHour * Math.max(0, now - Date.parse(startedAt))) / 3_600_000);
/** So long it may still run before it has to be removed to stay below the limit; negative when that is past. */
export const secondsLeft = (r: Rented, limitUsd: number, now: number): number => (r.pricePerHour === null || !(limitUsd > 0) ? -1 : ((limitUsd - spentUsd(r, now)!) / r.pricePerHour) * 3600 - generateDefaults.reserveSeconds);
/** So long until the time is over that it was rented for. */
export const rentedFor = ({ stopAt }: Pick<Rented, 'stopAt'>, now: number): number => (stopAt ? (Date.parse(stopAt) - now) / 1000 - generateDefaults.reserveSeconds : Infinity);
/** Never less than it was: a cent begun is shown as one. */
export const dollars = (usd: number): string => `$${(Math.ceil(usd * 100 - 1e-6) / 100).toFixed(2)}`;
export function lasted(seconds: number): string {
  const s = Math.round(seconds), m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`;
}

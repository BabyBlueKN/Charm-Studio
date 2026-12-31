/** What a rented computer has cost, and how long it may go on. Used in the page and by the app's own server. */
import { generateDefaults } from '@charm-studio/defaults/generate';
import type { Cost, Run } from './types';

/** `stopAt`: RunPod stops it then, whatever anybody asks. */
export interface Rented { pricePerHour: number | null; startedAt: string; stopAt?: string | null }
/** From when it was started until now: it is paid from then on, not from when it first answered. Null when its price is not known. */
export const spentUsd = ({ pricePerHour, startedAt }: Rented, now: number): number | null => (pricePerHour === null ? null : (pricePerHour * Math.max(0, now - Date.parse(startedAt))) / 3_600_000);
/** So long it may still run before it has to be removed to stay below the limit; negative when that is past. `reserve`: how long before it. */
export const secondsLeft = (r: Rented, limitUsd: number, now: number, reserve: number = generateDefaults.reserveSeconds): number => (r.pricePerHour === null || !(limitUsd > 0) ? -1 : ((limitUsd - spentUsd(r, now)!) / r.pricePerHour) * 3600 - reserve);
/** So long until the time is over that it was rented for. */
export const rentedFor = ({ stopAt }: Pick<Rented, 'stopAt'>, now: number, reserve: number = generateDefaults.reserveSeconds): number => (stopAt ? (Date.parse(stopAt) - now) / 1000 - reserve : Infinity);
/**
 * The most that a computer can have cost which is gone, nobody knows since when: it is paid until now, or until RunPod stopped it. Also one that
 * never answered, and one of which nobody knows whether it was created: only somebody who has looked can say that it never was.
 */
export function mostOf({ since, spentAt, spentUsd: usd, pricePerHour, stopAt }: Pick<Run, 'since' | 'spentAt' | 'spentUsd' | 'pricePerHour' | 'stopAt'>, now: number): Cost | null {
  if (!since) return null;
  const began = Date.parse(since), ms = spentAt ? spentAt - began : 0, price = pricePerHour ?? (usd !== null && ms > 0 ? (usd * 3_600_000) / ms : null), end = Math.max(began, Math.min(now, stopAt ? Date.parse(stopAt) : now));
  return { what: 'RunPod', of: since, seconds: (end - began) / 1000, usd: spentUsd({ pricePerHour: price, startedAt: since }, end), ...(price === null && { unknown: true }), atMost: true };
}
/** The same from its line on the receipt, for one that the run has no other word of any more. */
export const mostOfLine = ({ stillOn: _, ...c }: Cost, now: number): Cost => ({ ...c, ...(c.of ? mostOf({ since: c.of, spentAt: Date.parse(c.of) + 1000 * c.seconds, spentUsd: c.usd, stopAt: c.stopAt ?? null }, now) : { unknown: true }) });
/** Never less than it was: a cent begun is shown as one. */
export const dollars = (usd: number): string => `$${(Math.ceil(usd * 100 - 1e-6) / 100).toFixed(2)}`;
export function lasted(seconds: number): string {
  const s = Math.round(seconds), m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`;
}

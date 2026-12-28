/**
 * Prints that were saved and not printed yet (W-71), as a kind of the Inventory: the app cannot see what is really printed, so the grams of a
 * saved file wait here until someone says it was printed. Pure; the app and the server use it.
 */
import type { Use, UsedSpool } from './needs';
import { plainText, type Column, type Item, type Kind } from './table';

export interface Job extends Item {
  /** The design or model, and which of its files. The same one saved again takes the place of the first. */
  id: string;
  name: string;
  /** Worked out in the app, not by the slicer. */
  about: boolean;
  uses: Use[];
}
export const NAME_MAX = 120;
const ID_MAX = 200, USES_MAX = 32, GRAMS_MAX = 100_000;
const line = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max && v === plainText(v, max);
const isSpool = (v: unknown): v is UsedSpool => {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return Object.keys(s).length === 5 && (s.productId === null || line(s.productId, ID_MAX)) && [s.vendor, s.name, s.colourName].every((t) => line(t, 200)) && typeof s.hex === 'string' && /^#[0-9A-F]{6}$/.test(s.hex);
};
const isUse = (v: unknown): v is Use => {
  if (typeof v !== 'object' || v === null) return false;
  const u = v as Record<string, unknown>;
  return Object.keys(u).length === 2 && typeof u.grams === 'number' && Number.isFinite(u.grams) && u.grams >= 0 && u.grams <= GRAMS_MAX && isSpool(u.of);
};
/** It is never a table that people change, so only what another device sends is looked at. */
const kept = <V>(id: keyof Job & string, name: string, fits: (v: unknown) => boolean): Column<Job, V> => ({ id, name, also: [], read: () => ({ why: 'This is not read from a table.' }), write: (v) => JSON.stringify(v), fits });

export const JOBS: Kind<Job> = {
  id: 'prints', file: 'saved-prints.json', most: 300,
  columns: [
    kept<string>('id', 'Id', (v) => line(v, ID_MAX) && v !== ''), kept<string>('name', 'Name', (v) => line(v, NAME_MAX)), kept<boolean>('about', 'About', (v) => typeof v === 'boolean'),
    kept<Use[]>('uses', 'Uses', (v) => Array.isArray(v) && v.length <= USES_MAX && v.every(isUse)),
  ],
  keyOf: (j) => j.id,
  prefer: () => 0,
};
/** A job that can be kept: words cut to size, grams to a tenth, and nothing in it that weighs nothing. Null when it takes nothing. */
export function jobOf({ id, name, about, uses }: Pick<Job, 'id' | 'name' | 'about' | 'uses'>): Job | null {
  const list = uses.filter((u) => u.grams >= 0.05).slice(0, USES_MAX).map(({ of, grams }): Use => ({
    of: { productId: of.productId && plainText(of.productId, ID_MAX), vendor: plainText(of.vendor), name: plainText(of.name), colourName: plainText(of.colourName), hex: /^#[0-9a-f]{6}/i.test(of.hex) ? of.hex.slice(0, 7).toUpperCase() : '#808080' },
    grams: Math.min(GRAMS_MAX, Math.round(grams * 10) / 10),
  }));
  return list.length ? { id: plainText(id, ID_MAX), name: plainText(name, NAME_MAX), about, uses: list, more: {} } : null;
}
export const jobGrams = (j: Pick<Job, 'uses'>): number => j.uses.reduce((n, u) => n + u.grams, 0);

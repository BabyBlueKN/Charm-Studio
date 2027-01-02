/** Which filament has a number in the job of a file: first those of the parts, then the roll for the contact of the support, where that file has one, then what only other figures have. */
import type { Spool } from '@charm-studio/catalog';

/** A saved preference takes a slot only when the job allows contact layers. */
export const activeContact = (selected: Spool | null, byObject: boolean, noSlicer: boolean): Spool | null =>
  byObject || noSlicer ? null : selected;

export function filamentAt<S, M>(n: number, spools: readonly S[], contact: Spool | null, more: readonly M[]): { spool: S } | { contact: Spool } | { more: M } | null {
  const spool = spools[n - 1];
  if (spool !== undefined) return { spool };
  if (contact && n === spools.length + 1) return { contact };
  const other = more[n - 1 - spools.length - (contact ? 1 : 0)];
  return other === undefined ? null : { more: other };
}

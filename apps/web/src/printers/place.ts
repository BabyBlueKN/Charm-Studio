/** Where the filaments of a print already are in the printer, and which slots are free for the others (W-85). Slots are named as on the printer. */
import { colourDistance } from '@charm-studio/catalog';
import type { LoadRow } from '@charm-studio/bambu3mf/load';
import { nearness } from '../printing/spools';
import type { Roll } from './status';

export interface Wanted { name: string; hex: string }
export interface Placed {
  filament: number;
  over?: true;
  on?: number[];
  /** Such as "Slot 2", "AMS 2, slot 1" or "Roll outside". Null: there is no room for it. */
  at: string | null;
  /** It is there already. */
  there: boolean;
  /** What is in that place now and has to come out: null when it is empty, or when nobody told the printer what it is. */
  out: Roll | null;
  /** A roll is there that the printer does not know. */
  unknown?: true;
}

export const slotName = (r: Roll, all: readonly Roll[]): string => {
  const inside = all.filter((q) => q.ams !== null);
  if (r.ams === null) return all.filter((q) => q.ams === null).length > 1 ? `Roll outside ${r.slot}` : 'Roll outside';
  const several = new Set(inside.map((q) => q.ams)).size > 1;
  return several ? `AMS ${r.ams}${r.single ? '' : `, slot ${r.slot}`}` : `Slot ${r.slot}`;
};
/** What is in it, in few words. */
export const rollName = (r: Roll): string => (!r.filled ? 'Empty' : r.line || r.type || 'Not named on the printer');

const plain = (s: string): string => s.toLowerCase().replace(/^bambu( lab)? /, '').replace(/[^a-z0-9+]+/g, ' ').trim();
/** The same filament as far as the printer can tell: a roll with a chip says its line, another one only its material. The colours have to look the same. */
export function sameRoll(want: Wanted, r: Roll): boolean {
  if (!r.filled || !r.type || !r.hex || !/^#[0-9a-f]{6}/i.test(want.hex)) return false;
  const name = ` ${plain(want.name)} `, says = plain(r.line || r.type);
  return !!says && name.includes(` ${says} `) && nearness(colourDistance(want.hex.slice(0, 7), r.hex)) === 'very close';
}

/** One list of what goes where, with the printer's own slots. A roll that this list needs stays where it is; the others go into an empty slot first, then into their own number, then into any other. */
export function placeRows(rows: readonly (LoadRow & { on?: number[] })[], wanted: readonly Wanted[], rolls: readonly Roll[]): Placed[] {
  const inside = rolls.filter((r) => r.ams !== null), used = new Set<Roll>(), found = new Map<number, Roll>();
  /** A filament has one place in the AMS, also when it is on the list twice. */
  for (const { filament, slot, over } of rows) {
    if ((slot === null && !over) || found.has(filament)) continue;
    const w = wanted[filament - 1], r = w && inside.filter((q) => !used.has(q) && sameRoll(w, q)).sort((a, b) => colourDistance(w.hex.slice(0, 7), a.hex!) - colourDistance(w.hex.slice(0, 7), b.hex!))[0];
    if (r) { used.add(r); found.set(filament, r); }
  }
  const put = new Map<number, Roll>();
  return rows.map(({ filament, slot, over, on }): Placed => {
    const more = { filament, ...(on && { on }) };
    if (slot === null && !over) {
      const outside = rolls.filter((r) => r.ams === null), w = wanted[filament - 1], there = w && outside.find((r) => sameRoll(w, r));
      return { ...more, at: 'Roll outside', there: !!there, out: there ? null : outside.length === 1 && outside[0]!.type ? outside[0]! : null };
    }
    const known = found.get(filament);
    if (known) return { ...more, at: slotName(known, rolls), there: true, out: null };
    const free = inside.filter((r) => !used.has(r)), to = put.get(filament) ?? free.find((r) => !r.filled) ?? free.find((r) => r.ams === 1 && r.slot === slot) ?? free[0];
    if (!to) return { ...more, over: true, at: null, there: false, out: null };
    used.add(to);
    put.set(filament, to);
    return { ...more, at: slotName(to, rolls), there: false, out: to.filled && to.type ? to : null, ...(to.filled && !to.type && { unknown: true as const }) };
  });
}

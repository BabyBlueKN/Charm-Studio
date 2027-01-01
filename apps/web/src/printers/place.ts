/** Where the filaments of a print already are in the printer, and which slots are free for the others (W-85). Slots are named as on the printer. */
import { colourDistance, colourTurn, filamentById, type BambuCatalog } from '@charm-studio/catalog';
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
  /** The roll that is there already. */
  roll?: Roll;
  /** Not there, but a roll of the same material that looks nearly the same: where, and how it looks beside it. */
  near?: { roll: Roll; at: string; words: string };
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
/** "PLA" of "Bambu PLA Matte", "PLA CF" of "PLA-CF". Null where the name does not say it, and for support material: that is never taken for the plain one. */
export function materialOf(name: string): string | null {
  const s = plain(name);
  return /\bsupport\b|\b(pla|pa|pet|petg|abs) s\b/.test(s) ? null : /\b(pla|petg|pctg|pet|abs|asa|tpu|paht|pa6|ppa|pa|pc|pps|pva|bvoh|hips|pp|pe|eva)\b( (cf|gf|aero))?/.exec(s)?.[0] ?? null;
}
const alike = (want: Wanted, r: Roll): boolean => { const m = materialOf(want.name); return m !== null && m === materialOf(r.type); };
/** The plain one of its material: "PLA Basic", not "PLA Tough+" or "PLA Matte". */
const isPlain = (name: string): boolean => { const m = materialOf(name); return m !== null && plain(name).split(' ').every((w) => m.split(' ').includes(w) || w === 'basic' || w === 'generic'); };
/** A roll without a chip whose filament was chosen on the printer says only its number: its line is in the catalogue. */
export const named = (rolls: readonly Roll[], cat: BambuCatalog | null): Roll[] => rolls.map((r) => { const p = cat && !r.line && r.code ? filamentById(cat, r.code) : undefined; return p ? { ...r, line: p.name.replace(/^Bambu /, '') } : r; });
/** Whether anybody has said what it is: by its line or its material. */
const told = (r: Roll): boolean => !!(r.line || r.type);
/** The same filament as far as the printer can tell: by its line, and by the very name whatever its material is. One that says only its material can be any line of it, so it counts for the plain one alone. The colours have to look the same. */
export function sameRoll(want: Wanted, r: Roll): boolean {
  if (!r.filled || !told(r) || !r.hex || !/^#[0-9a-f]{6}/i.test(want.hex)) return false;
  return (r.line === want.name || (!!r.line && plain(r.line) === plain(want.name)) || (!r.type ? false : r.line ? alike(want, r) && ` ${plain(want.name)} `.includes(` ${plain(r.line)} `) : isPlain(want.name) && alike(want, r))) && nearness(colourDistance(want.hex.slice(0, 7), r.hex)) === 'very close';
}

/** One list of what goes where, with the printer's own slots. A roll that this list needs stays where it is; the others go into an empty slot first, then into their own number, then into any other. `later`: what is needed after it, and is taken out last. */
export const placeRows = (rows: readonly (LoadRow & { on?: number[] })[], wanted: readonly Wanted[], rolls: readonly Roll[], later: readonly Wanted[] = []): Placed[] => place(rows, wanted, rolls, later).rows;
/** With what is in the printer afterwards. */
export function place(rows: readonly (LoadRow & { on?: number[] })[], wanted: readonly Wanted[], rolls: readonly Roll[], later: readonly Wanted[] = []): { rows: Placed[]; after: Roll[] } {
  const inside = rolls.filter((r) => r.ams !== null), used = new Set<Roll>(), found = new Map<number, Roll>();
  const eligible = ({ allowed, thick }: LoadRow): Roll[] => (allowed ? inside.filter((r) => (r.ams === 1 ? allowed.includes(r.slot) : !thick)) : inside);
  /** A filament has one place in the AMS, also when it is on the list twice. */
  for (const row of rows) {
    const { filament, slot, over } = row;
    if ((slot === null && !over) || found.has(filament)) continue;
    const w = wanted[filament - 1], r = w && eligible(row).filter((q) => !used.has(q) && sameRoll(w, q)).sort((a, b) => colourDistance(w.hex.slice(0, 7), a.hex!) - colourDistance(w.hex.slice(0, 7), b.hex!))[0];
    if (r) { used.add(r); found.set(filament, r); }
  }
  const put = new Map<number, Roll>(), after = new Map<Roll, Roll>(), kept = (r: Roll): boolean => later.some((w) => sameRoll(w, r));
  const fill = (r: Roll, w: Wanted | undefined): void => { after.set(r, { ams: r.ams, slot: r.slot, ...(r.single && { single: true as const }), filled: true, type: (w && materialOf(w.name)) ?? '', line: w?.name ?? '', code: '', hex: w ? w.hex.slice(0, 7).toLowerCase() : null, left: null }); };
  /** One that another filament of this list needs is not offered. */
  const nearOf = (w: Wanted | undefined, among: readonly Roll[]): Pick<Placed, 'near'> => {
    const best = w && among.filter((r) => r.filled && r.hex && !used.has(r) && alike(w, r)).map((roll) => ({ roll, d: colourDistance(w.hex.slice(0, 7), roll.hex!) })).sort((a, b) => a.d - b.d)[0];
    return best && nearness(best.d) !== 'not close' ? { near: { roll: best.roll, at: slotName(best.roll, rolls), words: nearness(best.d) === 'very close' ? 'very close' : `a bit ${colourTurn(w.hex.slice(0, 7), best.roll.hex!)}` } } : {};
  };
  // Found before anything is put in, so that a roll that comes out is offered too.
  const near = new Map(rows.map((r) => [r, found.has(r.filament) || (r.slot === null && !r.over) ? {} : nearOf(wanted[r.filament - 1], eligible(r))]));
  const placed = rows.map((row): Placed => {
    const { filament, slot, over, on } = row, more = { filament, ...(on && { on }) };
    if (slot === null && !over) {
      const outside = rolls.filter((r) => r.ams === null), w = wanted[filament - 1], there = w && outside.find((r) => sameRoll(w, r));
      if (!there && outside.length === 1) fill(outside[0]!, w);
      return { ...more, at: 'Roll outside', there: !!there, out: there ? null : outside.length === 1 && told(outside[0]!) ? outside[0]! : null, ...(there ? { roll: there } : nearOf(w, outside)) };
    }
    const known = found.get(filament);
    if (known) return { ...more, at: slotName(known, rolls), there: true, out: null, roll: known };
    const free = eligible(row).filter((r) => !used.has(r)), loose = free.filter((r) => !kept(r)), own = (r: Roll): boolean => r.ams === 1 && r.slot === slot;
    const to = put.get(filament) ?? free.find((r) => !r.filled) ?? loose.find(own) ?? loose[0] ?? free.find(own) ?? free[0];
    if (!to) return { ...more, over: true, at: null, there: false, out: null, ...near.get(row) };
    used.add(to);
    put.set(filament, to);
    fill(to, wanted[filament - 1]);
    return { ...more, at: slotName(to, rolls), there: false, ...near.get(row), out: to.filled && told(to) ? to : null, ...(to.filled && !told(to) && { unknown: true as const }) };
  });
  return { rows: placed, after: rolls.map((r) => after.get(r) ?? r) };
}
/** One list after the other: what an earlier one has taken out is not there any more, and what it has put in is. */
export function placeLists(lists: readonly { rows: readonly LoadRow[] }[], wanted: readonly Wanted[], rolls: readonly Roll[]): { rows: Placed[][]; after: Roll[] } {
  let after = [...rolls];
  const rows = lists.map((l, k) => {
    const p = place(l.rows, wanted, after, lists.slice(k + 1).flatMap((n) => n.rows.flatMap((r) => wanted[r.filament - 1] ?? [])));
    after = p.after;
    return p.rows;
  });
  return { rows, after };
}

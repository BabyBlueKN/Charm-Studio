/**
 * What goes where before a print (W-65): for each plate the slot of the AMS for each filament of the file, and the one that comes from a roll outside.
 * On a printer whose second nozzle is fed from outside (X2D) the AMS feeds the main nozzle, so one filament can be there without any flushing.
 */
import { needsFlexibleTool, type BambuCatalog, type PrinterModel } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';

/** The nozzle that a roll outside feeds, counted from 0; null: the printer has none, or an AMS feeds both. */
export const outsideNozzle = (model: Pick<PrinterModel, 'extruders'> | undefined): number | null => { const k = model?.extruders.findIndex((e) => e.name === 'Auxiliary') ?? -1; return k > 0 ? k : null; };

/**
 * The slots that can hold the filaments of a print, by their numbers on the printer: those of one AMS, or on a printer with a tool for each slot (H3C) all of its own but those whose
 * tool takes only thick flexible filament. There nothing is flushed as long as each filament has a tool.
 */
export const slotsOf = (model: Pick<PrinterModel, 'tools'> | null | undefined): number[] => Array.from({ length: model?.tools?.count ?? splitterDefaults.project.amsSlots }, (_, k) => k + 1).filter((s) => !model?.tools?.flexibleOnly.includes(s));

/** So many from 1 on, or these. */
export type Slots = number | readonly number[];
export const slotList = (slots: Slots): readonly number[] => (typeof slots === 'number' ? Array.from({ length: slots }, (_, k) => k + 1) : slots);

/** Those for thick flexible filament too. */
export const allSlotsOf = (model: PrinterModel | undefined): number[] =>
  [...slotsOf(model), ...(model?.tools?.flexibleOnly ?? [])].sort((a, b) => a - b);

export interface PlateLoad {
  /** The numbers of the filaments in the file, counted from 1. */
  filaments: readonly number[];
  /** The one from the roll outside. */
  outside: number | null;
}
export interface LoadRow {
  /** Where tools take different filament: the slots that may hold it. `thick`: no other AMS can bring it either. */
  allowed?: readonly number[]; thick?: true;
  /** Its number in the file: Bambu Studio shows the same. */
  filament: number;
  /** Counted from 1; null: the roll outside. `over`: there is no slot left for it. */
  slot: number | null;
  over?: true;
  /** It was not there for the plate before, and could not have been. */
  fresh?: true;
}
/** In the order of the slots, the roll outside last. A filament keeps its slot from plate to plate, and its slot is its number in the file as long as that is one of the AMS. */
export function loadsOf(plates: readonly PlateLoad[], slots: Slots): LoadRow[][] {
  const inside = [...new Set(plates.flatMap((p) => p.filaments.filter((f) => f !== p.outside)))].sort((a, b) => a - b), all = slotList(slots);
  /** With one place for each there is nothing to change between plates. */
  const kept = new Map<number, number>();
  if (inside.length <= all.length) {
    for (const f of inside) if (all.includes(f)) kept.set(f, f);
    for (const f of inside) if (!kept.has(f)) kept.set(f, all.find((s) => ![...kept.values()].includes(s))!);
  }
  let has = new Map<number, number>(), out: number | null = null;
  return plates.map((p, k) => {
    const mine = p.filaments.filter((f) => f !== p.outside).sort((a, b) => a - b), rows: LoadRow[] = [], now = new Map(has);
    const next = (s: number): number => { const f = [...now].find(([, at]) => at === s)?.[0], when = f === undefined ? Infinity : plates.findIndex((q, j) => j > k && q.outside !== f && q.filaments.includes(f)); return when < 0 ? Infinity : when; };
    const put = (f: number, s: number): void => { for (const [g, at] of now) if (at === s) now.delete(g); now.set(f, s); };
    for (const f of mine) {
      let s = kept.get(f) ?? now.get(f);
      if (s === undefined) {
        // An empty one, its own number if it can be; else the one whose filament is needed last again.
        const taken = new Set(mine.flatMap((g) => now.get(g) ?? [])), free = all.filter((v) => !taken.has(v)), empty = free.filter((v) => ![...now.values()].includes(v));
        s = empty.includes(f) ? f : empty[0] ?? [...free].sort((a, b) => next(b) - next(a) || a - b)[0];
      }
      if (s === undefined) { rows.push({ filament: f, slot: null, over: true }); continue; }
      const fresh = k > 0 && !kept.has(f) && has.get(f) !== s;
      put(f, s);
      rows.push({ filament: f, slot: s, ...(fresh && { fresh }) });
    }
    rows.sort((a, b) => (a.slot ?? Infinity) - (b.slot ?? Infinity));
    if (p.outside !== null) rows.push({ filament: p.outside, slot: null, ...(k > 0 && out !== p.outside && { fresh: true as const }) });
    has = now;
    out = p.outside ?? out;
    return rows;
  });
}
export interface LoadList { /** Counted from 0. */ plates: number[]; rows: (LoadRow & { /** Only for these of the plates. */ on?: number[] })[] }
/** As few lists as there can be: one for all plates when all rolls fit at once, else one for each different set. */
export function loadLists(plates: readonly PlateLoad[], slots: Slots): LoadList[] {
  return groupLoads(plates, slots, loadsOf(plates, slots));
}

/** Allocate each tool size separately so swaps between plates stay within that size. */
export function loadListsFor(plates: readonly PlateLoad[], model: PrinterModel | undefined, catalog: BambuCatalog | null, rolls: readonly { name: string }[]): LoadList[] {
  const regular = slotsOf(model), special = model?.tools?.flexibleOnly;
  if (!special?.length) return loadLists(plates, regular);
  const thick = rolls.map((r) => needsFlexibleTool(model, catalog, r));
  const subset = (want: boolean) => plates.map((p) => ({ ...p, filaments: p.filaments.filter((f) => !!thick[f - 1] === want) }));
  const thinRows = loadsOf(subset(false), regular), thickRows = loadsOf(subset(true), special);
  const lists = groupLoads(plates, allSlotsOf(model), thinRows.map((rows, i) => [...rows, ...thickRows[i]!].sort((a, b) => (a.slot ?? Infinity) - (b.slot ?? Infinity))));
  for (const list of lists) for (const row of list.rows) Object.assign(row, thick[row.filament - 1] ? { allowed: special, thick: true } : { allowed: regular });
  return lists;
}

function groupLoads(plates: readonly PlateLoad[], slots: Slots, loads: LoadRow[][]): LoadList[] {
  const out: LoadList[] = [], last = Math.max(0, ...slotList(slots)), place = (r: LoadRow): number => r.slot ?? (r.over ? last + 1 : last + 2);
  const outside = new Set(plates.flatMap((p) => p.outside ?? []));
  if (outside.size <= 1 && !loads.flat().some((r) => r.over || (r.slot !== null && r.fresh))) {
    const rows = new Map<string, LoadList['rows'][number]>();
    loads.forEach((l, k) => l.forEach(({ filament, slot }) => { const key = `${filament} ${slot}`, r = rows.get(key) ?? { filament, slot, on: [] }; r.on!.push(k); rows.set(key, r); }));
    // One that is not in the same place on all plates that use it is said with its plates.
    const moves = (f: number): boolean => [...rows.values()].filter((r) => r.filament === f).length > 1;
    return [{ plates: plates.map((_, k) => k), rows: [...rows.values()].sort((a, b) => place(a) - place(b) || a.on![0]! - b.on![0]!).map(({ on, ...r }) => (moves(r.filament) ? { ...r, on: on! } : r)) }];
  }
  const of = (rows: readonly LoadRow[]): string => rows.map((r) => `${r.filament} ${r.slot}`).join();
  loads.forEach((rows, k) => {
    // A returning outside roll needs a new confirmation after a swap.
    const same = outside.size > 1 ? out.at(-1) : out.find((o) => of(o.rows) === of(rows));
    if (same && of(same.rows) === of(rows)) same.plates.push(k);
    else out.push({ plates: [k], rows });
  });
  return out;
}

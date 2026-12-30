/** What a person says is loaded, for a printer that is not heard (W-85). Kept in this browser only: names and colours of filaments, nothing about the printer but its model, and the number made by chance where there are several of one (tools/printers.ts). */
import { create } from 'zustand';
import { slotList, type Slots } from '@charm-studio/bambu3mf/load';
import type { Roll } from './status';
import { materialOf } from './place';

/** Null: not known. */
export type SaidSlot = 'empty' | { name: string; colour: string; hex: string } | null;
const KEY = 'charm-studio:loaded-slots';
/** Nine tools (H3C) and a roll outside. */
const MOST = 10;
type All = Readonly<Record<string, readonly SaidSlot[]>>;
const slotOf = (x: unknown): SaidSlot => {
  if (x === 'empty') return x;
  const s = x as { name?: unknown; colour?: unknown; hex?: unknown } | null;
  return typeof s?.name === 'string' && typeof s.colour === 'string' && typeof s.hex === 'string' && /^#[0-9a-f]{6}$/i.test(s.hex) ? { name: s.name.slice(0, 120), colour: s.colour.slice(0, 120), hex: s.hex } : null;
};
export function readSaid(raw: string | null): All {
  try {
    const x: unknown = JSON.parse(raw ?? '{}');
    return typeof x === 'object' && x !== null && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).slice(0, 20).flatMap(([k, v]) => (Array.isArray(v) ? [[k, v.slice(0, MOST).map(slotOf)]] : []))) : {};
  } catch { return {}; }
}
const stored = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
/** One list of what to load. `subject`: the design or model it is for. `key`: which of its lists (load.ts, keyOfList). */
export interface Loading { subject: string; key: string }
/** The lists of the open design that were said to be loaded into this printer, in their order. For this visit only. */
interface Done { printer: string; subject: string; keys: readonly string[] }
/** `before`: what was said before "I have loaded these", for its Undo. */
export const useSaid = create<{ all: All; before: { printer: string; said: readonly SaidSlot[]; done: Done | null } | null; done: Done | null }>(() => ({ all: readSaid(stored()), before: null, done: null }));
const NONE: readonly string[] = [];
export const doneOf = (done: Done | null, printer: string | null, subject: string): readonly string[] => (done && done.printer === printer && done.subject === subject ? done.keys : NONE);
/** Another design is open: what was loaded for the one before is not taken back from here, and its lists start anew. */
export function openedSubject(subject: string): void { const { done } = useSaid.getState(); if (done && done.subject !== subject) useSaid.setState({ before: null, done: null }); }
function put(printer: string, now: readonly SaidSlot[], before: { said: readonly SaidSlot[]; done: Done | null } | null, done: Done | null): void {
  const { [printer]: _, ...rest } = useSaid.getState().all, all = now.some((s) => s) ? { ...rest, [printer]: now } : rest;
  useSaid.setState({ all, before: before && { printer, ...before }, done });
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* This visit only. */ }
}
const saidOf = (printer: string): readonly SaidSlot[] => useSaid.getState().all[printer] ?? [];
/** `slot`: counted from 0; the one after the last slot is the roll outside. */
export const sayLoaded = (printer: string, slot: number, what: SaidSlot): void => saySlots(printer, new Map([[slot, what]]), null);
/** Several at once; the other slots stay as they were said. `list`: all of this list, which can be undone. */
export function saySlots(printer: string, what: ReadonlyMap<number, SaidSlot>, list: Loading | null): void {
  const was = saidOf(printer), { done } = useSaid.getState();
  put(printer, Array.from({ length: Math.max(was.length, ...[...what.keys()].map((k) => k + 1)) }, (_, k) => (what.has(k) ? what.get(k)! : was[k] ?? null)), list && { said: was, done },
    list ? { printer, subject: list.subject, keys: [...doneOf(done, printer, list.subject).filter((k) => k !== list.key), list.key] } : done);
}
export function undoLoaded(): void { const { before } = useSaid.getState(); if (before) put(before.printer, before.said, null, before.done); }
/** As if the printer had said it. Null while nothing was said. `outside`: the print takes a roll from outside, so what was said of that one counts too. */
export function rollsSaid(said: readonly SaidSlot[] | undefined, slots: Slots, outside = false): Roll[] | null {
  const all = slotList(slots), last = Math.max(0, ...all), here = all.map((s) => said?.[s - 1] ?? null);
  if (!said || ![...here, outside ? said[last] : null].some((s) => s)) return null;
  const roll = (s: SaidSlot, ams: number | null, slot: number): Roll => (s && s !== 'empty' ? { ams, slot, filled: true, type: materialOf(s.name) ?? '', line: s.name, code: '', hex: s.hex.toLowerCase(), left: null } : { ams, slot, filled: s === null, type: '', line: '', code: '', hex: null, left: null });
  const out = said[last];
  return [...here.map((s, k) => roll(s, 1, all[k]!)), ...(out && out !== 'empty' ? [roll(out, null, 1)] : [])];
}

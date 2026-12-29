/** What a person says is loaded, for a printer that is not heard (W-85). Kept in this browser only: names and colours of filaments, nothing about the printer but its model, and the number made by chance where there are several of one (tools/printers.ts). */
import { create } from 'zustand';
import type { Roll } from './status';
import { materialOf } from './place';

/** Null: not known. */
export type SaidSlot = 'empty' | { name: string; colour: string; hex: string } | null;
const KEY = 'charm-studio:loaded-slots';
type All = Readonly<Record<string, readonly SaidSlot[]>>;
const slotOf = (x: unknown): SaidSlot => {
  if (x === 'empty') return x;
  const s = x as { name?: unknown; colour?: unknown; hex?: unknown } | null;
  return typeof s?.name === 'string' && typeof s.colour === 'string' && typeof s.hex === 'string' && /^#[0-9a-f]{6}$/i.test(s.hex) ? { name: s.name.slice(0, 120), colour: s.colour.slice(0, 120), hex: s.hex } : null;
};
export function readSaid(raw: string | null): All {
  try {
    const x: unknown = JSON.parse(raw ?? '{}');
    return typeof x === 'object' && x !== null && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).slice(0, 20).flatMap(([k, v]) => (Array.isArray(v) ? [[k, v.slice(0, 5).map(slotOf)]] : []))) : {};
  } catch { return {}; }
}
const stored = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
/** `before`: what was said before "I have loaded these", for its Undo. */
export const useSaid = create<{ all: All; before: { printer: string; said: readonly SaidSlot[] } | null }>(() => ({ all: readSaid(stored()), before: null }));
function put(printer: string, now: readonly SaidSlot[], before: readonly SaidSlot[] | null): void {
  const { [printer]: _, ...rest } = useSaid.getState().all, all = now.some((s) => s) ? { ...rest, [printer]: now } : rest;
  useSaid.setState({ all, before: before && { printer, said: before } });
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* This visit only. */ }
}
const saidOf = (printer: string): readonly SaidSlot[] => useSaid.getState().all[printer] ?? [];
/** `slot`: counted from 0; the one after the last of the AMS is the roll outside. */
export const sayLoaded = (printer: string, slot: number, what: SaidSlot): void => saySlots(printer, new Map([[slot, what]]), false);
/** Several at once; the other slots stay as they were said. */
export function saySlots(printer: string, what: ReadonlyMap<number, SaidSlot>, undo: boolean): void {
  const was = saidOf(printer);
  put(printer, Array.from({ length: Math.max(was.length, ...[...what.keys()].map((k) => k + 1)) }, (_, k) => (what.has(k) ? what.get(k)! : was[k] ?? null)), undo ? was : null);
}
export function undoLoaded(): void { const { before } = useSaid.getState(); if (before) put(before.printer, before.said, null); }
/** As if the printer had said it. Null while nothing was said. `outside`: the print takes a roll from outside, so what was said of that one counts too. */
export function rollsSaid(said: readonly SaidSlot[] | undefined, slots: number, outside = false): Roll[] | null {
  if (!said?.slice(0, slots + (outside ? 1 : 0)).some((s) => s)) return null;
  const roll = (s: SaidSlot, ams: number | null, slot: number): Roll => (s && s !== 'empty' ? { ams, slot, filled: true, type: materialOf(s.name) ?? '', line: s.name, code: '', hex: s.hex.toLowerCase(), left: null } : { ams, slot, filled: s === null, type: '', line: '', code: '', hex: null, left: null });
  const out = said[slots];
  return [...Array.from({ length: slots }, (_, k) => roll(said[k] ?? null, 1, k + 1)), ...(out && out !== 'empty' ? [roll(out, null, 1)] : [])];
}

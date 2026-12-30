/**
 * Which parts of a split model are printed already and are left out of the plates, and whether its loose pegs are printed too: only when asked for (owner, 2026-12-28).
 * For each model, kept in this browser. A model that is not kept yet has no name; its choices last as long as the page.
 */
import { create } from 'zustand';

export interface LeftOut { /** The keys of the parts. */ done: readonly string[]; pegs: boolean; /** The parts lie as they stand in the model: turned off by hand. */ stand?: true }
const KEY = 'charm-studio:printed-parts', MOST = 100, NONE: LeftOut = { done: [], pegs: false };
const fits = (v: unknown): v is LeftOut => !!v && typeof v === 'object' && Array.isArray((v as LeftOut).done) && (v as LeftOut).done.every((k) => typeof k === 'string') && typeof (v as LeftOut).pegs === 'boolean';
export function readLeftOut(text: string | null): Record<string, LeftOut> {
  try {
    const v: unknown = JSON.parse(text ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, LeftOut] => fits(e[1])).map(([k, l]) => [k, { done: l.done, pegs: l.pegs, ...(l.stand === true && { stand: true as const }) }])) : {};
  } catch {
    return {};
  }
}
const stored = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const useLeft = create<{ of: Readonly<Record<string, LeftOut>> }>(() => ({ of: readLeftOut(stored()) }));
export const onLeftOut = (told: () => void): (() => void) => useLeft.subscribe(told);
/** The same object as long as nothing changes. */
export const leftOutOf = (subject: string): LeftOut => useLeft.getState().of[subject] ?? NONE;
export const useLeftOut = (subject: string): LeftOut => useLeft((s) => s.of[subject] ?? NONE);
/** `nameless`: the subject of a model that is not kept, which is never written down. */
export function leaveOut(subject: string, change: Partial<Omit<LeftOut, 'stand'>> & { stand?: boolean }, nameless: string): void {
  const { [subject]: was = NONE, ...others } = useLeft.getState().of, { stand = was.stand ?? false, ...rest } = change, next: LeftOut = { done: rest.done ?? was.done, pegs: rest.pegs ?? was.pegs, ...(stand && { stand: true as const }) };
  const of = Object.fromEntries([...Object.entries(others), ...(next.done.length || next.pegs || next.stand ? [[subject, next] as const] : [])].slice(-MOST));
  useLeft.setState({ of });
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(of).filter(([k]) => k !== nameless))));
  } catch { /* kept until the page is closed */ }
}

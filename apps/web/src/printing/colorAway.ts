/**
 * A color whose painted parts get a plate of their own when all is printed together (W-70d): for each split model, the filament it is printed in. Kept as long as the app is
 * open, like the places of purge pieces.
 */
import { create } from 'zustand';

export interface AwayColor { productId: string; colour: string }
const useAway = create<{ of: Readonly<Record<string, AwayColor>> }>(() => ({ of: {} }));
/** The same object as long as nothing changes. */
export const awayOf = (subject: string): AwayColor | null => useAway.getState().of[subject] ?? null;
export const useAwayOf = (subject: string): AwayColor | null => useAway((s) => s.of[subject] ?? null);
export function setAway(subject: string, color: AwayColor | null): void {
  const { [subject]: _, ...others } = useAway.getState().of;
  useAway.setState({ of: color ? { ...others, [subject]: { productId: color.productId, colour: color.colour } } : others });
}
/** Its number among these filaments, from 1; 0 when it is not printed any more. */
export const awayNumber = (away: AwayColor | null, spools: readonly AwayColor[]): number => (away ? spools.findIndex((s) => s.productId === away.productId && s.colour === away.colour) + 1 : 0);
/**
 * Filaments worth a full estimate, at most `most`: the painted parts are then on two plates that share no filament. One that both need is changed on both, and that takes as many
 * changes as all together do. `usedBy`: the filaments of each part.
 */
export function awayChoices(usedBy: readonly (readonly number[])[], most: number): number[] {
  const several = usedBy.filter((u) => u.length > 1), all = [...new Set(several.flat())], seen = new Set<string>();
  return all.map((f) => ({ f, on: several.map((u) => u.includes(f)) })).map((w) => ({ ...w, parts: w.on.filter(Boolean).length })).sort((a, b) => a.parts - b.parts || a.f - b.f).filter(({ on, parts }) => {
    const here = new Set(several.filter((_, i) => on[i]).flat());
    // The same two plates, whichever of them is called the other one.
    const key = (on[0] ? on : on.map((v) => !v)).join();
    if (parts === several.length || seen.has(key) || several.some((u, i) => !on[i] && u.some((g) => here.has(g)))) return false;
    seen.add(key);
    return true;
  }).slice(0, most).map(({ f }) => f);
}

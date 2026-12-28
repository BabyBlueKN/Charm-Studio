/** Whether a piece of filament fits between two parts, looked at before it is chosen (owner, 2026-12-27): so the choice can say why not. */
import { useEffect } from 'react';
import { create } from 'zustand';
import type { FilamentRoom } from './filamentPins';
import { cutWays } from './cutWays';
import { askModel, placesIn, useModel } from './model';

interface Kept { parts: readonly [string, string]; gapMm: number; room: FilamentRoom | null }
export const useRooms = create<{ of: Record<string, Kept> }>(() => ({ of: {} }));

const same = (k: Kept | undefined, parts: readonly [string, string], gapMm: number): k is Kept => !!k && k.parts[0] === parts[0] && k.parts[1] === parts[1] && k.gapMm === gapMm;
/** Looks once at each pair of parts, beside everything else. A joint that could not be looked at stays free to choose: it then says itself what came of it. */
export async function lookForRoom(parts: readonly [string, string]): Promise<void> {
  const { pegs: { gapMm }, now, past } = useModel.getState(), key = parts.join('|');
  if (same(useRooms.getState().of[key], parts, gapMm)) return;
  const mine: Kept = { parts, gapMm, room: null }, two = now.parts.filter((p) => parts.includes(p.key));
  if (two.length !== 2) return;
  useRooms.setState((r) => ({ of: { ...r.of, [key]: mine } }));
  try {
    const room = await askModel((a) => a.filamentFits(parts[0], parts[1], gapMm, { places: placesIn(two), ways: cutWays([...past, now], [...parts]) }) as Promise<FilamentRoom>);
    useRooms.setState((r) => (r.of[key] === mine ? { of: { ...r.of, [key]: { ...mine, room } } } : r));
  } catch (e) {
    console.warn('The room for filament could not be measured:', e);
  }
}
/** What was found for a joint; null while it is not known. `look`: false where the joint has a piece already. */
export function useFilamentRoom(parts: readonly [string, string], look: boolean): FilamentRoom | null {
  const [a, b] = parts, gapMm = useModel((s) => s.pegs.gapMm), kept = useRooms((r) => r.of[`${a}|${b}`]);
  useEffect(() => { if (look) void lookForRoom([a, b]); }, [a, b, gapMm, look]);
  return look && same(kept, parts, gapMm) ? kept.room : null;
}

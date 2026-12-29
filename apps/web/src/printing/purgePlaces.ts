/**
 * Where purge pieces were put by hand on the Print page (W-65, slice 7): for each design or split model and each of its parts, the front left
 * corner of the piece from the lowest corner of the part. Kept as long as the app is open; after that every piece stands where it takes the least room.
 */
import { create } from 'zustand';

export type PiecePlaces = Readonly<Record<string, readonly [number, number]>>;
const NONE: PiecePlaces = {};
const usePlaces = create<{ of: Readonly<Record<string, PiecePlaces>> }>(() => ({ of: {} }));
export const onPieces = (told: () => void): (() => void) => usePlaces.subscribe(told);
/** The same object as long as nothing changes. */
export const piecesOf = (subject: string): PiecePlaces => usePlaces.getState().of[subject] ?? NONE;
export const usePiecesOf = (subject: string): PiecePlaces => usePlaces((s) => s.of[subject] ?? NONE);
/** Null: back to where it stands by itself. */
export function putPiece(subject: string, part: string, at: readonly [number, number] | null): void {
  const { [part]: was, ...others } = piecesOf(subject);
  if (!at && !was) return;
  usePlaces.setState((s) => ({ of: { ...s.of, [subject]: at ? { ...others, [part]: at } : others } }));
}

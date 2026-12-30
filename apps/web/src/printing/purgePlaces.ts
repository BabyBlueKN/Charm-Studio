/**
 * Where purge pieces were put by hand on the Print page (W-65, slice 7): for each design or split model and each of its parts, the front left
 * corner of the piece from the lowest corner of the part. Kept in this browser; without it a piece stands where it takes the least room.
 */
import { create } from 'zustand';
import { placesKept } from './placesKept';

export type PiecePlaces = Readonly<Record<string, readonly [number, number]>>;
const NONE: PiecePlaces = {};
/** Of whatever was stored, what can be read. */
export const readPieces = (raw: unknown): PiecePlaces => (raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).flatMap(([k, v]: [string, unknown]) => (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? [[k, [v[0], v[1]] as [number, number]]] : []))) : NONE);
const store = placesKept('charm-studio:purge-places:v1', (raw) => { const p = readPieces(raw); return Object.keys(p).length ? p : null; }), usePlaces = create<{ of: Readonly<Record<string, PiecePlaces>> }>(() => ({ of: store.read() }));
usePlaces.subscribe(({ of }, was) => store.write(of, was.of));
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

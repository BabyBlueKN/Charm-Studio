/** What a purge piece can be (W-65, slice 9): the names, small pictures and words, the same wherever it is spoken of. The shapes are in packages/bambu3mf/src/pieceShape.ts. */
import type { ReactNode } from 'react';
import { isUseful, type PieceShape } from '@charm-studio/bambu3mf';
import { splitterDefaults } from '@charm-studio/defaults';

interface ShapeWords { id: PieceShape; name: string; /** On its card: what it is good for. */ text: string; /** One and several of them, in a sentence. */ one: string; many: string; /** What to do with it afterwards. */ after: string; picture: ReactNode }
export const SHAPE_WORDS: readonly ShapeWords[] = [
  { id: 'block', name: 'Plain block', text: 'To throw away', one: 'a block', many: 'blocks', after: 'Throw it away afterwards.', picture: <><path d="M8 13 20 8l12 5v12l-12 5-12-5z" /><path d="m8 13 12 5 12-5M20 18v12" /></> },
  { id: 'pot', name: 'Small pot', text: 'For small things', one: 'a pot', many: 'pots', after: 'Keep it: a low one holds nozzles, magnets or pegs, a tall one pens and tools. Several stand side by side. Not for food, and not for small children.', picture: <><path d="m7 11 6-4h14l6 4-6 4H13z" /><path d="M7 11v14l6 4h14l6-4V11M13 15v14M27 15v14" /></> },
  { id: 'stand', name: 'Card stand', text: 'For a card or photo', one: 'a stand', many: 'stands', after: 'Keep it: laid on its long side, it holds a card or a photo in its slot. Cut off the thin rim if it has one. Not for small children.', picture: <><path d="M12 19 15 4h19l-3 15" /><path d="M5 30V22l3-3h24l3 3v8z" /></> },
];
export const shapeWords = (id: PieceShape): ShapeWords => SHAPE_WORDS.find((s) => s.id === id)!;
export const ShapePicture = ({ of }: { of: ShapeWords }) => <svg viewBox="0 0 40 34" width="40" height="34" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>{of.picture}</svg>;

/** Which pieces stay blocks although something else was chosen, and why. Null: all are what was chosen, or there is none. */
export function staysBlock(shape: PieceShape, pieces: readonly { piece: PieceShape; size: readonly number[] }[]): string | null {
  if (shape === 'block' || !pieces.length) return null;
  const { one, many } = shapeWords(shape), blocks = pieces.filter((p) => p.piece === 'block'), low = blocks.filter((p) => p.size[2]! < (isUseful(shape) ? splitterDefaults.purge.shapes.useful : splitterDefaults.purge.shapes[shape]).leastMm).length, n = blocks.length;
  if (!n) return null;
  const why = low === n ? 'too low' : low ? 'too low, or without room' : 'without room';
  return n === pieces.length ? `${n === 1 ? 'The piece here is' : 'All pieces here are'} ${why} for ${n === 1 ? one : many}: still ${n === 1 ? 'a block' : 'blocks'}.` : `${n} of ${pieces.length} ${n === 1 ? 'stays a block' : 'stay blocks'}: ${why}.`;
}
/** What follows in the older windows after "each part gets". */
export const pieceSentence = (shape: PieceShape): string => (shape === 'block' ? 'a block next to it that takes the first plastic after every colour change. Throw the block away afterwards.' : `${shapeWords(shape).one} next to it, as chosen on the Print page, or a block where that has no place. It takes the first plastic after every colour change.`);

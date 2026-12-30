/** What a purge piece can be (W-65, slice 9): the names, small pictures and words, the same wherever it is spoken of. The shapes are in packages/bambu3mf/src/pieceShape.ts. */
import type { ReactNode } from 'react';
import { isUseful, type PieceShape, type UsefulShape } from '@charm-studio/bambu3mf';
import { splitterDefaults } from '@charm-studio/defaults';

interface ShapeWords { id: PieceShape; name: string; /** On its card: what it is good for. */ text: string; /** One and several of them, in a sentence. */ one: string; many: string; /** What to do with it afterwards. */ after: string; picture: ReactNode }
export const SHAPE_WORDS: readonly ShapeWords[] = [
  { id: 'block', name: 'Plain block', text: 'To throw away', one: 'a block', many: 'blocks', after: 'Throw it away afterwards.', picture: <><path d="M8 13 20 8l12 5v12l-12 5-12-5z" /><path d="m8 13 12 5 12-5M20 18v12" /></> },
  { id: 'pot', name: 'Small pot', text: 'For small things', one: 'a pot', many: 'pots', after: 'Keep it: a low one holds nozzles, magnets or pegs, a tall one pens and tools. Several stand side by side. Not for food, and not for small children.', picture: <><path d="m7 11 6-4h14l6 4-6 4H13z" /><path d="M7 11v14l6 4h14l6-4V11M13 15v14M27 15v14" /></> },
  { id: 'stand', name: 'Card stand', text: 'For a card or photo', one: 'a stand', many: 'stands', after: 'Keep it: laid on its long side, it holds a card or a photo in its slot. Cut off the thin rim if it has one. Not for small children.', picture: <><path d="M12 19 15 4h19l-3 15" /><path d="M5 30V22l3-3h24l3 3v8z" /></> },
];
/** What can stand beside a whole figure in place of the prime tower: packages/bambu3mf/src/usefulPiece.ts. */
export const USEFUL_WORDS: readonly (ShapeWords & { id: UsefulShape })[] = [
  { id: 'cup', name: 'Pencil cup', text: 'For pens and brushes', one: 'a pencil cup', many: 'pencil cups', after: 'Keep it: for pens, brushes and tools.', picture: <><path d="M10 13v14c0 2 4.5 4 10 4s10-2 10-4V13" /><ellipse cx="20" cy="13" rx="10" ry="3.5" /><path d="m16 12-3-9M22 12l1-10M26 12l4-7M10 19c0 2 4.5 4 10 4s10-2 10-4" /></> },
  { id: 'castle', name: 'Castle', text: 'A cup with battlements', one: 'a castle', many: 'castles', after: 'Keep it: a tower to play with or to put pens in.', picture: <><path d="M10 5h4v4h4V5h4v4h4V5h4v8l-3 3v10l4 5H9l4-5V16l-3-3z" /><path d="M17 31v-5a3 3 0 0 1 6 0v5" /></> },
  { id: 'planter', name: 'Plant pot', text: 'To put a pot in', one: 'a plant pot', many: 'plant pots', after: 'Keep it: put a small pot inside, as it may not hold water.', picture: <><path d="m10 17 3 14h14l3-14z" /><path d="M20 17V8M20 11c-5 0-7-3-7-7 5 0 7 3 7 7zM20 9c0-4 2-6 6-6 0 4-2 6-6 6z" /></> },
];
export const shapeWords = (id: PieceShape): ShapeWords => [...SHAPE_WORDS, ...USEFUL_WORDS].find((s) => s.id === id)!;
export const ShapePicture = ({ of }: { of: Pick<ShapeWords, 'picture'> }) => <svg viewBox="0 0 40 34" width="40" height="34" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>{of.picture}</svg>;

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

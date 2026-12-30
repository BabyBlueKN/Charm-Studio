/** Raised words on a test piece, in plain lines. Digits 7.2 mm high with lines of 1.1 mm and capitals 4.45 mm high with lines of 0.85 mm are the sizes that printed whole on the sliced test of our supports. */
import type { Manifold } from 'manifold-3d';
import type { Engine } from './engine';

/** Lines on a grid of 2 by 4, from x, y to x, y. */
const O = [[0, 0, 2, 0], [2, 0, 2, 4], [2, 4, 0, 4], [0, 4, 0, 0]], S = [[2, 4, 0, 4], [0, 4, 0, 2], [0, 2, 2, 2], [2, 2, 2, 0], [2, 0, 0, 0]], P = [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 2], [2, 2, 0, 2]], C = [[2, 4, 0, 4], [0, 4, 0, 0], [0, 0, 2, 0]], L = [[0, 4, 0, 0], [0, 0, 2, 0]], E = [...L, [0, 4, 2, 4], [0, 2, 1.6, 2]];
const LINES: Record<string, readonly (readonly number[])[]> = {
  0: O, 1: [[0, 3, 1, 4], [1, 4, 1, 0]], 2: [[0, 4, 2, 4], [2, 4, 2, 2], [2, 2, 0, 2], [0, 2, 0, 0], [0, 0, 2, 0]], 3: [[0, 4, 2, 4], [2, 4, 2, 0], [2, 0, 0, 0], [0.5, 2, 2, 2]], 4: [[0, 4, 0, 2], [0, 2, 2, 2], [2, 4, 2, 0]], 5: S,
  6: [[2, 4, 0, 4], [0, 4, 0, 0], [0, 0, 2, 0], [2, 0, 2, 2], [2, 2, 0, 2]], 7: [[0, 4, 2, 4], [2, 4, 0.7, 0]], 8: [...O, [0, 2, 2, 2]], 9: [[2, 2, 0, 2], [0, 2, 0, 4], [0, 4, 2, 4], [2, 4, 2, 0], [2, 0, 0, 0]], '.': [[0, 0, 0, 0]],
  A: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 0], [0, 2, 2, 2]], C, E, F: [[0, 0, 0, 4], [0, 4, 2, 4], [0, 2, 1.6, 2]], G: [...C, [2, 0, 2, 2], [2, 2, 1, 2]], I: [[0, 0, 0, 4]], K: [[0, 0, 0, 4], [0, 2, 2, 4], [0, 2, 2, 0]], L, N: [[0, 0, 0, 4], [0, 4, 2, 0], [2, 0, 2, 4]],
  O, P, R: [...P, [0.6, 2, 2, 0]], S, T: [[0, 4, 2, 4], [1, 4, 1, 0]],
};
export interface LetterSizes { tallMm: number; lineMm: number; apartMm: number }
export const NUMBERS: LetterSizes = { tallMm: 7.2, lineMm: 1.1, apartMm: 1 }, CAPITALS: LetterSizes = { tallMm: 4.45, lineMm: 0.85, apartMm: 0.85 };
/** How wide a word is, mm. */
const wideOf = (c: string): number => Math.max(...LINES[c]!.flatMap(([x, , X]) => [x!, X!]));
export const wordWide = (word: string, { tallMm, lineMm, apartMm }: LetterSizes): number => [...word].reduce((w, c) => w + (wideOf(c) * (tallMm - lineMm)) / 4 + lineMm + apartMm, -apartMm);
/** The word with its middle at x and its foot at y, from z to Z. `own`: keeps what is made here to be given back. */
export function written(M: Engine['Manifold'], own: (m: Manifold) => Manifold, word: string, sizes: LetterSizes, [x, y]: readonly [number, number], z: number, Z: number): Manifold[] {
  const s = (sizes.tallMm - sizes.lineMm) / 4, r = sizes.lineMm / 2;
  let at = x - wordWide(word, sizes) / 2 + r;
  return [...word].flatMap((c) => {
    const x0 = at, dot = (a: number, b: number): Manifold => own(own(M.cylinder(Z - z, r, r, 16)).translate([x0 + s * a, y + r + s * b, z]));
    at += wideOf(c) * s + sizes.lineMm + sizes.apartMm;
    return LINES[c]!.map(([a, b, A, B]) => own(M.hull([dot(a!, b!), dot(A!, B!)])));
  });
}

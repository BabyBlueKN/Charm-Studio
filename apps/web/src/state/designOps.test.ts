import { describe, expect, it } from 'vitest';
import { cookieShape } from '@charm-studio/contours';
import { designFromOutlines, validateDesign, type CookieDesign } from '@charm-studio/document';
import { addPieces, deletePieces, designBounds, duplicatePieces, fillPieceHoles, piecesBounds, placePieces, resizeDesign, setPieceHeight } from './designOps';

const sq = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
/** Two pieces: a 10 mm ring at the origin and a 2 mm square at (20, 0); the outline is 30 × 10 mm. */
function design(): CookieDesign {
  return designFromOutlines(
    [{ outer: sq(0, 0, 10), holes: [sq(3, 3, 4).reverse()] }, { outer: sq(20, 0, 2), holes: [] }],
    { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: [{ outer: [[-1, -1], [29, -1], [29, 9], [-1, 9]], holes: [] }] },
  );
}
const ids = (d: CookieDesign) => d.entities.map((e) => e.id);
const geom = (d: CookieDesign, id: string) => JSON.stringify(d.entities.find((e) => e.id === id));

describe('design piece operations', () => {
  it('moves, resizes and rotates the selection about its centre, leaving other pieces alone', () => {
    const d = design();
    const [a, b] = ids(d) as [string, string];
    const other = geom(d, b);
    placePieces(d, [a], { cx: -5, cy: 2.5 });
    expect(piecesBounds(d, [a])).toEqual({ min: [-10, -2.5], max: [0, 7.5] });
    placePieces(d, [a], { width: 12.34 });
    const r = piecesBounds(d, [a])!;
    expect(r.max[0] - r.min[0]).toBeCloseTo(12.34, 9);
    expect(r.max[1] - r.min[1]).toBeCloseTo(12.34, 9); // proportional
    expect((r.min[0] + r.max[0]) / 2).toBeCloseTo(-5, 9);
    placePieces(d, [a], { rotateDeg: 90 });
    const q = piecesBounds(d, [a])!;
    expect(q.max[0] - q.min[0]).toBeCloseTo(12.34, 9);
    expect(geom(d, b)).toBe(other);
    expect(validateDesign(d)).toEqual([]);
  });

  it('refuses a zero size', () => {
    const d = design();
    expect(() => placePieces(d, [ids(d)[0]!], { width: 0 })).toThrow(/greater than zero/);
  });

  it('duplicates with fresh IDs and an offset, and deletes pieces and unused treatments', () => {
    const d = design();
    const [a] = ids(d) as [string];
    const made = duplicatePieces(d, [a], 5, 0);
    expect(made).toHaveLength(1);
    expect(validateDesign(d)).toEqual([]); // every ID unique
    expect(piecesBounds(d, made)).toEqual({ min: [5, 0], max: [15, 10] });
    setPieceHeight(d, made, 2.5);
    expect(d.treatments).toHaveLength(2);
    deletePieces(d, made);
    expect(d.entities).toHaveLength(2);
    expect(d.treatments).toHaveLength(1);
  });

  it('fills holes of the chosen region pieces only', () => {
    const d = design();
    expect(fillPieceHoles(d, ids(d))).toBe(1);
    expect(d.entities.every((e) => e.kind === 'stroke' || e.holes.length === 0)).toBe(true);
  });

  it('adds a shape scaled and centred, at the requested height, as its own piece', () => {
    const d = design();
    const made = addPieces(d, cookieShape('heart', 20, 18), { name: 'heart', origin: 'shape', heightMm: 3, centre: [7, -3], longestMm: 4 });
    const b = piecesBounds(d, made)!;
    expect(Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1])).toBeCloseTo(4, 9);
    expect((b.min[0] + b.max[0]) / 2).toBeCloseTo(7, 9);
    expect((b.min[1] + b.max[1]) / 2).toBeCloseTo(-3, 9);
    expect(d.treatments).toHaveLength(1); // same height reuses the treatment
    addPieces(d, cookieShape('circle', 2, 2), { name: 'dot', origin: 'shape', heightMm: 2, centre: [0, 0] });
    expect(d.treatments).toHaveLength(2);
    expect(validateDesign(d)).toEqual([]);
  });

  it('resizes the whole design (pieces and outline) to an exact longest side', () => {
    const d = design();
    resizeDesign(d, 60);
    const b = designBounds(d)!;
    expect(b.max[0] - b.min[0]).toBeCloseTo(60, 9);
    expect(b.max[1] - b.min[1]).toBeCloseTo(20, 9);
    expect(piecesBounds(d, [ids(d)[0]!])!.max[0] - piecesBounds(d, [ids(d)[0]!])!.min[0]).toBeCloseTo(20, 9);
  });
});

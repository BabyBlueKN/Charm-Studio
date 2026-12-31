import { describe, expect, it } from 'vitest';
import { belowDefaults } from '@charm-studio/defaults';
import { bodiesIn, ownBrim, type Mesh } from '../src';

const R = belowDefaults.brim, FIRST = 0.2;
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const boxes = (...all: [number[], number[]][]): Mesh => ({
  positions: all.flatMap(([a, b]) => [[a[0], a[1], a[2]], [b[0], a[1], a[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]], [a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]].flat() as number[]),
  indices: all.flatMap((_, k) => quads.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!].map((i) => 8 * k + i))),
});
/** The corners of the brim, as x and y. */
const corners = (m: { positions: ArrayLike<number> }): [number, number][] => Array.from({ length: m.positions.length / 3 }, (_, i) => [m.positions[3 * i]!, m.positions[3 * i + 1]!]);
/** From a point to a box on the plate. */
const toBox = ([x, y]: [number, number], [a, b]: [number[], number[]]): number => Math.hypot(Math.max(a[0]! - x, 0, x - b[0]!), Math.max(a[1]! - y, 0, y - b[1]!));
const closed = ({ indices: t }: { indices: ArrayLike<number> }): boolean => {
  const edges = new Map<string, number>();
  for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) { const a = t[i + k]!, b = t[i + ((k + 1) % 3)]!, key = `${Math.min(a, b)} ${Math.max(a, b)}`; edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1)); }
  return [...edges.values()].every((n) => n === 0);
};

describe('a brim of our own beside the smooth support', () => {
  // A foot of 10 by 10 mm; 1 mm beside it a support of 20 by 10 mm, as below a slope.
  const foot: [number[], number[]] = [[0, 0, 0], [10, 10, 8]], block: [number[], number[]] = [[11, 0, 0], [31, 10, 6]], part = boxes(foot), support = boxes(block);
  it('lies round the foot and touches it, one layer thick and closed', () => {
    const alone = ownBrim(part, [], 6, FIRST, R)!;
    expect(closed(alone.mesh)).toBe(true);
    expect(alone.touches).toBeGreaterThan(0.95);
    // The ring of 6 mm round 10 by 10 mm: four strips and four quarter rounds.
    expect(alone.areaMm2).toBeGreaterThan(0.93 * (4 * 60 + Math.PI * 36));
    expect(alone.areaMm2).toBeLessThan(1.05 * (4 * 60 + Math.PI * 36));
    const zs = new Set(Array.from({ length: alone.mesh.positions.length / 3 }, (_, i) => alone.mesh.positions[3 * i + 2]!));
    expect([...zs].sort()).toEqual([0, FIRST]);
    // It reaches the foot: no corner of its inner edge is further from it than a square.
    expect(Math.min(...corners(alone.mesh).map((c) => toBox(c, foot)))).toBeLessThan(R.cellMm);
    expect(Math.max(...corners(alone.mesh).map((c) => toBox(c, foot)))).toBeLessThan(6 + R.cellMm);
  });
  it('keeps its distance from the support, all round it, and still touches the foot on the other sides', () => {
    const beside = ownBrim(part, [support], 6, FIRST, R)!, alone = ownBrim(part, [], 6, FIRST, R)!;
    expect(closed(beside.mesh)).toBe(true);
    expect(Math.min(...corners(beside.mesh).map((c) => toBox(c, block)))).toBeGreaterThan(R.clearMm - R.cellMm / 2);
    // Three of its four sides are free.
    expect(beside.touches).toBeGreaterThan(0.7);
    expect(beside.touches).toBeLessThan(0.8);
    expect(beside.areaMm2).toBeLessThan(alone.areaMm2);
    // Nothing of it lies in the gap between the two.
    expect(corners(beside.mesh).some(([x, y]) => x > 10.2 && x < 11 && y > 1 && y < 9)).toBe(false);
  });
  it('lies below what the part itself hangs low over the plate, as the slicer\'s brim does: a part that curves up from a small foot still gets one', () => {
    // A shelf 0.5 mm above the plate on one side of the foot.
    const shelf: [number[], number[]] = [[-8, 0, 0.5], [0, 10, 8]], low = ownBrim(boxes(foot, shelf), [], 6, FIRST, R)!, alone = ownBrim(part, [], 6, FIRST, R)!;
    expect(low.touches).toBeGreaterThan(0.95);
    expect(low.areaMm2).toBeGreaterThan(0.98 * alone.areaMm2);
    expect(corners(low.mesh).some(([x, y]) => x < -4 && y > 2 && y < 8)).toBe(true);
    // But a support that leans out just above the brim is kept away from as well.
    const leaning: [number[], number[]] = [[-8, 0, 0.5], [-0.9, 10, 6]], kept = ownBrim(part, [boxes(leaning)], 6, FIRST, R)!;
    expect(Math.min(...corners(kept.mesh).map((c) => toBox(c, leaning)))).toBeGreaterThan(R.clearMm - R.cellMm / 2);
  });
  it('leaves out a piece that the support cuts off from the foot', () => {
    // A wall of the support, longer than the brim is wide, 1 mm beside the foot: behind it there would be a strip of brim that hangs on nothing.
    const wall: [number[], number[]] = [[11, -12, 0], [12.5, 22, 6]], cut = ownBrim(part, [boxes(wall)], 6, FIRST, R)!;
    expect(corners(cut.mesh).some(([x]) => x > 12.5)).toBe(false);
    expect(cut.touches).toBeGreaterThan(0.7);
  });
  it('is nothing where the support stands all round the foot, or where the part stands on nothing', () => {
    const round = boxes([[-9, -9, 0], [-1, 19, 6]], [[11, -9, 0], [19, 19, 6]], [[-1, -9, 0], [11, -1, 6]], [[-1, 11, 0], [11, 19, 6]]);
    expect(ownBrim(part, [round], 6, FIRST, R)).toBeNull();
    expect(ownBrim({ positions: [], indices: [] }, [], 6, FIRST, R)).toBeNull();
  });
  it('lies only in the holes of a foot where that was chosen, and only round it otherwise', () => {
    // A frame of 20 by 20 mm, 3 mm wide.
    const frame = boxes([[0, 0, 0], [20, 3, 5]], [[0, 17, 0], [20, 20, 5]], [[0, 3, 0], [3, 17, 5]], [[17, 3, 0], [20, 17, 5]]), inHole = ([x, y]: [number, number]): boolean => x > 2.7 && x < 17.3 && y > 2.7 && y < 17.3;
    const inside = ownBrim(frame, [], 4, FIRST, R, 'inside')!, outside = ownBrim(frame, [], 4, FIRST, R, 'outside')!, both = ownBrim(frame, [], 4, FIRST, R, 'both')!;
    expect(corners(inside.mesh).every(inHole)).toBe(true);
    expect(corners(outside.mesh).some(([x, y]) => x > 3.5 && x < 16.5 && y > 3.5 && y < 16.5)).toBe(false);
    expect(both.areaMm2).toBeGreaterThan(0.95 * (inside.areaMm2 + outside.areaMm2));
  });
  it('keeps as far from a face of the foot itself that shows and lies on the plate, and still joins the rest of the foot', () => {
    // One foot, part and support as one: the left 10 mm show.
    const both = boxes(foot, [[10, 0, 0], [31, 10, 6]]), shy = [0, 0, 10, 0, 10, 10, 0, 0, 10, 10, 0, 10];
    const plain = ownBrim(both, [], 6, FIRST, R)!, clear = ownBrim(both, [], 6, FIRST, R, 'outside', shy)!;
    expect(Math.min(...corners(plain.mesh).map((p) => toBox(p, foot)))).toBeLessThan(0.3);
    expect(Math.min(...corners(clear.mesh).map((p) => toBox(p, foot)))).toBeGreaterThan(R.clearMm - 2 * R.cellMm);
    // Round the rest it lies against the foot as before, as wide.
    expect(Math.min(...corners(clear.mesh).map((p) => toBox(p, [[10, 0, 0], [31, 10, 6]])))).toBeLessThan(0.3);
    expect(Math.max(...corners(clear.mesh).map((p) => p[0]))).toBeGreaterThan(31 + 6 - R.cellMm);
    // Only a strip along the three sides that show is left out: beyond it the brim goes on, joined through the rest.
    expect(clear.areaMm2).toBeLessThan(plain.areaMm2 - 20);
    expect(clear.areaMm2).toBeGreaterThan(plain.areaMm2 - 80);
    expect(closed(clear.mesh)).toBe(true);
    // All of the foot shows: nothing is left that is joined to it.
    expect(ownBrim(part, [], 6, FIRST, R, 'outside', shy)).toBeNull();
  });
});
describe('the pieces of a body', () => {
  it('are those that touch nowhere, each with its own points; points at one place count as one', () => {
    // Two boxes that share a face have their points twice there: one piece. A third stands apart.
    const all = bodiesIn(boxes([[0, 0, 0], [10, 10, 5]], [[10, 0, 0], [20, 10, 5]], [[30, 0, 0], [35, 5, 5]]));
    expect(all.map((m) => m.indices.length / 3).sort((a, b) => a - b)).toEqual([12, 24]);
    expect(all.map((m) => m.positions.length / 3).sort((a, b) => a - b)).toEqual([8, 16]);
    for (const m of all) expect(Math.max(...Array.from(m.indices))).toBe(m.positions.length / 3 - 1);
    const small = all.find((m) => m.indices.length === 36)!;
    expect(Math.min(...corners(small).map((p) => p[0]))).toBe(30);
    expect(bodiesIn(boxes([[0, 0, 0], [1, 1, 1]]))).toHaveLength(1);
  });
});

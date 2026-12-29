import { describe, expect, it } from 'vitest';
import type { Shape } from '../state/read3mf';
import { howOf, partsOfShapes, sizeOf, turnedAway, turnedTo, type SheetPart } from './sheetParts';

const box = (name: string, [x, y, z]: [number, number, number], [w, d, h]: [number, number, number], rgb?: (t: number) => [number, number, number], from?: Partial<NonNullable<Shape['from']>>): Shape => ({
  name, positions: Float32Array.from([0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h].map((v, i) => v + [x, y, z][i % 3]!)),
  indices: Uint32Array.from([0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]),
  ...(rgb && { rgb: Uint8Array.from(Array.from({ length: 12 }, (_, t) => rgb(t)).flat()) }),
  ...(from && { from: { item: 0, object: '1', copy: 0, part: '1', kind: 'normal_part', printable: true, slot: 1, turn: '', matrix: [], ...from } }),
});
const red: [number, number, number] = [255, 0, 0], blue: [number, number, number] = [0, 0, 255];

describe('the parts of a file', () => {
  it('makes volumes that touch one part, and those that stand by themselves parts of their own', () => {
    const r = partsOfShapes([box('body', [0, 0, 0], [20, 20, 20], () => red, {}), box('eye', [5, 5, 20], [4, 4, 2], () => blue, {}), box('shoe', [40, 0, 0], [10, 10, 10], () => red, {})], 1, true);
    expect(r.map((p) => [p.name, p.hexes, !!p.part.paint])).toEqual([['body', ['#FF0000', '#0000FF'], true], ['shoe', ['#FF0000'], false]]);
    expect(sizeOf(r[0]!.part.positions)).toEqual([20, 20, 22]);
    // Each stands in the middle and on the plate.
    expect(Math.min(...Array.from(r[1]!.part.positions).filter((_, i) => i % 3 === 0))).toBe(-5);
  });
  it('leaves out helpers and what the file does not print', () => {
    const r = partsOfShapes([box('part', [0, 0, 0], [9, 9, 9], undefined, {}), box('blocker', [0, 0, 0], [9, 9, 9], undefined, { kind: 'support_blocker' }), box('off', [30, 0, 0], [9, 9, 9], undefined, { item: 1, printable: false })], 1, true);
    expect(r.map((p) => p.name)).toEqual(['part']);
  });
  it('keeps a few colours, and prints something with many in its main one', () => {
    const [few, many] = partsOfShapes([box('few', [0, 0, 0], [9, 9, 9], (t) => (t < 4 ? blue : red)), box('many', [0, 0, 0], [9, 9, 9], (t) => (t < 10 ? [200 + t, 10, 10] : [0, 0, 90 * (t - 9)]))], 1, true);
    expect(few!.hexes).toHaveLength(2);
    expect(many).toMatchObject({ many: true, hexes: [expect.stringMatching(/^#C[C-F]0A0A$/)] });
    expect(many!.part.paint).toBeUndefined();
  });
  it('lays a part on its best side, turns it back, and gives it the size asked for', () => {
    const [p] = partsOfShapes([box('board', [0, 0, 0], [4, 30, 40])], 2, false);
    expect(sizeOf(p!.part.positions)[2]).toBeCloseTo(8, 3);
    expect(sizeOf(turnedTo(p!.stood!, p!.part.indices as Uint32Array, false)).map(Math.round)).toEqual([8, 60, 80]);
  });
  it('prints one part another way than the rest', () => {
    const part = { ...partsOfShapes([box('part', [0, 0, 0], [9, 9, 9])], 1, true)[0]!.part, hidden: Uint8Array.from({ length: 12 }, (_, t) => (t < 2 ? 1 : 0)), own: { wall_loops: '3', sparse_infill_density: '20' } }, here = new Map([[0, '4']]), none = new Map([[1, '8']]);
    expect(howOf(part, undefined, undefined, false)).toEqual(part);
    expect(howOf(part, { walls: 5, smooth: true }, undefined, false).own).toEqual({ wall_loops: '5', sparse_infill_density: '20', ironing_type: 'top' });
    expect([...howOf(part, { seam: true }, undefined, false).marks!]).toEqual([['paint_seam', new Map([[0, '4'], [1, '4']])]]);
    // No support for all, or for this part: only where it was painted.
    expect(howOf(part, undefined, undefined, true).support).toBe(false);
    expect(howOf(part, { support: 'none' }, none, false)).toMatchObject({ support: false });
    expect(howOf(part, { support: 'none' }, none, false).marks).toBeUndefined();
    const some = howOf(part, { support: 'none' }, here, true);
    expect(some.support).toBeUndefined();
    expect([...some.marks!.get('paint_supports')!.values()]).toEqual(['4', ...Array.from({ length: 11 }, () => '8')]);
    expect(howOf(part, undefined, none, false).marks!.get('paint_supports')).toEqual(none);
  });
});

describe('a part of which an overhang shows', () => {
  /** A post of 20 mm with a wide top, one body: the underside of the top shows. Only the foot of the post, triangles 0 and 1, is hidden. */
  const rings = [[10, 0], [10, 20], [25, 20], [25, 25]] as const, pin = box('', [-2, -2, 19], [4, 4, 4]);
  const points = Float32Array.from(rings.flatMap(([r, h]) => [-r, -r, h, r, -r, h, r, r, h, -r, r, h])), corners = Uint32Array.from([0, 3, 2, 0, 2, 1, ...[0, 4, 8].flatMap((a) => [0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return [a + i, a + j, a + j + 4, a + i, a + j + 4, a + i + 4]; })), 12, 13, 14, 12, 14, 15]);
  const held = (more: Partial<SheetPart['part']> = {}): SheetPart => ({ name: 'table', hexes: ['#FF0000'], flat: false, part: { name: 'table', filament: 1, positions: points, indices: corners, hidden: Uint8Array.from({ length: corners.length / 3 }, (_, t) => Number(t < 2)), ...more } });
  it('is turned so that it hangs no more, with what is printed with it, and can be laid as it was', () => {
    const p = held({ with: [{ name: 'pin', filament: 1, settings: {}, mesh: { positions: pin.positions, indices: pin.indices } }] }), r = turnedAway(p, true)!, z = (q: ArrayLike<number>): number[] => Array.from(q).filter((_, i) => i % 3 === 2);
    // The top lies on the plate now, and the pin turned with it.
    expect([Math.min(...z(r.part.positions)), Math.max(...z(r.part.positions))]).toEqual([expect.closeTo(0, 3), expect.closeTo(25, 3)]);
    expect(Math.max(...z(r.part.positions).slice(8))).toBeCloseTo(5, 3);
    expect([Math.min(...z(r.part.with![0]!.mesh.positions)), Math.max(...z(r.part.with![0]!.mesh.positions))]).toEqual([expect.closeTo(2, 3), expect.closeTo(6, 3)]);
    const back = turnedAway(r, false)!;
    expect(back.part.positions).toEqual(p.part.positions);
    expect(back.part.with![0]!.mesh.positions).toEqual(pin.positions);
    expect(back.was).toBeUndefined();
    // What was painted has to be looked at again.
    expect(turnedAway({ ...p, support: { marks: new Map([[2, '4']]) } }, true)!.support).toMatchObject({ turned: true });
  });
  it('stays as it is where no way is better, where nothing is known of its hidden faces, and with a support made for the way it lies', () => {
    expect(turnedAway(turnedAway(held(), true)!, true)).toBeNull();
    const { hidden: _, ...plain } = held().part;
    expect(turnedAway({ ...held(), part: plain }, true)).toBeNull();
    expect(turnedAway(held({ beside: { positions: pin.positions, indices: pin.indices } }), true)).toBeNull();
    expect(turnedAway(held(), false)).toBeNull();
  });
  it('may have support there too, once that was allowed', () => {
    expect(howOf(held().part, { support: 'all' }, undefined, false).seen).toBe(true);
    expect(howOf(held().part, undefined, undefined, false).seen).toBeUndefined();
    const { hidden: _, ...plain } = held().part;
    expect(howOf(plain, { support: 'all' }, undefined, false).seen).toBeUndefined();
  });
});

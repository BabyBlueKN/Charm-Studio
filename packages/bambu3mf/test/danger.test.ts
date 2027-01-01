/** The order of danger, and what it is measured from, on made-up shapes. */
import { describe, expect, it } from 'vitest';
import { dangerDefaults as D } from '@charm-studio/defaults';
import { byDanger, inAir, passesOf } from '../src/danger';
import { petalBowl } from './petalBowl';

type M = { positions: number[]; indices: number[] };
const box = (x: number, y: number, z: number, w: number, d: number, h: number): M => ({ positions: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [x + (k & 1 ? w : 0), y + (k & 2 ? d : 0), z + (k & 4 ? h : 0)]), indices: [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5] });

describe('what starts in the air', () => {
  it('is nothing of a plain block, and none of it is beside its foot', () => {
    expect(inAir([box(0, 0, 0, 10, 10, 20)], D)).toEqual({ count: 0, mm2: 0, leg: null, beside: 0 });
  });
  it('is a leg that hangs from an arm: where it starts, how far it goes alone, and how slim it is', () => {
    // A post of 20 mm, an arm on it, and a leg of 2 by 2 mm that comes down to 5 mm over the plate.
    const { count, mm2, leg, beside } = inAir([box(0, 0, 0, 6, 6, 20), box(0, 0, 20, 30, 6, 4), box(26, 2, 5, 2, 2, 15)], D);
    expect(count).toBe(1);
    expect(mm2).toBeCloseTo(4, 0);
    expect(leg!.atMm).toBeCloseTo(5, 0);
    expect(Math.abs(leg!.aloneMm - 15)).toBeLessThan(1);
    expect(Math.abs(leg!.slim - 7.5)).toBeLessThan(0.8);
    expect(beside).toBeGreaterThan(0.3);
    expect(beside).toBeLessThan(0.6);
  });
  it('does not count a leg that stands on the plate, nor the underside of an arm that grows out of the part', () => {
    expect(inAir([box(0, 0, 0, 6, 6, 20), box(0, 0, 20, 30, 6, 4), box(26, 2, 0, 2, 2, 20)], D)).toMatchObject({ count: 0, leg: null });
    expect(inAir([box(0, 0, 0, 6, 6, 20), box(0, 0, 10, 30, 6, 4)], D).count).toBe(0);
  });
  it('names all six wide petals of a bowl, however soon they join it, and never a small end', () => {
    // As in a real bowl: they hang 0.9 mm or less, and were not named at all.
    for (const dropMm of [0.6, 0.7, 0.9, 1.5]) {
      const { leg } = inAir([petalBowl({ dropMm })], D);
      expect(leg, `${dropMm} mm`).toMatchObject({ of: 6 });
      expect(Math.abs(leg!.atMm - (10 - dropMm)), `${dropMm} mm`).toBeLessThan(0.6);
    }
    expect(inAir([petalBowl({ dropMm: 0.7 })], { ...D, wideMm2: Infinity }).leg, 'by its height alone').toBeNull();
    // An arm with a stub of 2 by 2 mm below it, 0.7 mm long.
    expect(inAir([box(0, 0, 0, 6, 6, 20), box(0, 0, 20, 30, 6, 4), box(26, 2, 19.3, 2, 2, 1)], D)).toMatchObject({ count: 1, leg: null });
  });
});
describe('how often the nozzle comes back', () => {
  it('counts the layers it shares with each other part, only where they go up together', () => {
    const at = (group: string, heightMm: number, layers: number | number[] = 0.2) => ({ group, heightMm, layers });
    expect(passesOf([at('1', 20), at('1', 10), at('1', 40), at('2', 30)])).toEqual([50 + 100, 50 + 50, 100 + 50, 0]);
    // Its own layers count, also where they are not even.
    expect(passesOf([at('1', 1, [0.2, 0.5, 1]), at('1', 0.6, 0.1)])).toEqual([2, 6]);
  });
});
describe('the order of danger', () => {
  const p = (name: string, lever: number, slim = 0, said = false) => ({ name, lever, slim, said }), order = (...l: ReturnType<typeof p>[]): string => byDanger(l, (q) => q).map((q) => q.name).join(' ');
  it('is the tallest for its foot, then the one with the slimmest leg, then the rest by height', () => {
    expect(order(p('a', 20, 1), p('b', 99), p('c', 65, 1.2), p('d', 23, 1.9))).toBe('b d c a');
    expect(order(p('a', 20), p('b', 99), p('c', 65))).toBe('b c a');
  });
  it('puts those that a print spoke of before all others', () => {
    expect(order(p('a', 20, 1), p('b', 99, 1), p('c', 65, 2), p('d', 23, 1, true), p('e', 30, 0, true))).toBe('e d b c a');
    expect(order(p('a', 20, 1), p('b', 99, 1), p('c', 65, 2), p('d', 23, 1, true))).toBe('d b c a');
  });
  it('leaves what nothing is known of in its order', () => { expect(order(p('a', 0), p('b', 0), p('c', 0))).toBe('a b c'); expect(byDanger([], () => p('', 0))).toEqual([]); });
});

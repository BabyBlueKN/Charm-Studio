import { describe, expect, it, vi } from 'vitest';
import { holeWay, standsUp } from './jointWays';

vi.mock('./model', () => ({ downOf: () => ({}) }));

describe('how connectors lie while their parts are printed', () => {
  it('a hole that the peg goes up into opens to the plate', () => {
    expect(holeWay([0, 0, 1], [0, 0, -1])).toBe('down');
    expect(holeWay([0, 0, -1], [0, 0, -1])).toBe('up');
    expect(holeWay([1, 0, 0], [0, 0, -1])).toBe('side');
    // The part is laid on its back: what pointed to the back points down.
    expect(holeWay([0, -1, 0], [0, 1, 0])).toBe('down');
    expect([holeWay([0, 1, 1.1], [0, 0, -1]), holeWay([0, 1.1, 1], [0, 0, -1])]).toEqual(['down', 'side']);
  });
  it('a peg stands when it points up or down, not when it lies', () => {
    expect([standsUp([0, 0, 1], [0, 0, -1]), standsUp([0, 0, -2], [0, 0, -1]), standsUp([1, 0, 0], [0, 0, -1])]).toEqual([true, true, false]);
  });
});

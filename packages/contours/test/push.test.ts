import { describe, expect, it } from 'vitest';
import { pushPath, pushPoint, regionArea, shareContacts, union, type Push, type Region } from '../src/index';

const box = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const push = (from: [number, number], to: [number, number], radius: number): Push => ({ from, to, radius });

describe('pushing the picture (W-09)', () => {
  it('carries the middle along, leaves the rim and everything outside', () => {
    const p = push([0, 0], [1, 0], 5);
    expect(pushPoint([0, 0], p)[0]).toBeCloseTo(1, 1);
    expect(pushPoint([0, 5], p)).toEqual([0, 5]);
    expect(pushPoint([-6, 0], p)).toEqual([-6, 0]);
    // However far the pointer goes, what it holds goes nearly as far.
    expect(pushPoint([0, 0], push([0, 0], [30, 0], 5))[0]).toBeGreaterThan(28);
  });

  it('never folds: neighbours stay in order on any line through the push', () => {
    for (const far of [1, 4, 12, 40]) for (const y of [0, 1, 3]) {
      const p = push([0, 0], [far, 0], 4);
      let last = -Infinity;
      for (let x = -6; x < far + 6; x += 0.05) {
        const q = pushPoint([x, y], p)[0];
        expect(q).toBeGreaterThan(last);
        last = q;
      }
    }
  });

  it('bends an edge smoothly and keeps far corners exactly', () => {
    const out = pushPath(box(0, 0, 40, 10), true, push([20, 10], [20, 14], 5));
    for (const c of box(0, 0, 40, 10)) expect(out).toContainEqual(c);
    expect(Math.max(...out.map((p) => p[1]))).toBeGreaterThan(13.5);
    expect(out.length).toBeLessThan(200);
    // No corner sharper than a soft bend.
    const top = out.filter((p) => p[1] > 10.001);
    for (let i = 1; i + 1 < top.length; i++) {
      const a = Math.atan2(top[i]![1] - top[i - 1]![1], top[i]![0] - top[i - 1]![0]), b = Math.atan2(top[i + 1]![1] - top[i]![1], top[i + 1]![0] - top[i]![0]);
      expect(Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))).toBeLessThan(0.35);
    }
  });

  it('pieces that touch go on sharing their edge, also where a corner meets the middle of an edge', () => {
    const paths = [box(0, 0, 10, 10), box(10, -3, 5, 8), box(10, 5, 5, 9)].map((pts) => ({ pts, closed: true }));
    for (const p of [push([10, 4], [13, 6], 4), push([8, 5], [17, 5], 3), push([10, 5], [2, 2], 6)]) {
      const bent = shareContacts(paths).map((q): Region => ({ outer: pushPath(q, true, p) as [number, number][], holes: [] }));
      const whole = union(bent, []);
      expect(whole).toHaveLength(1);
      expect(whole[0]!.holes).toEqual([]);
      expect(regionArea(whole[0]!)).toBeCloseTo(bent.reduce((s, g) => s + regionArea(g), 0), 3);
    }
  });
});

/** "Will it cut?" (W-29): thin parts of the cookie that matter, and making them wider. */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cookieShapeBox, cookieShape, COOKIE_SHAPES, countHoles, defaultContourOptions, difference, importSvgArtwork, offset, rect, thinDough, thinDoughWidth, totalArea, union, widenDough, type Region } from '../src/index';

const disc = (x: number, y: number, r: number): Region => ({ outer: Array.from({ length: 96 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 48), y + r * Math.sin((i * Math.PI) / 48)] as [number, number]), holes: [] });
/** A body with a tail 2 mm wide and 18 mm long. */
const tail = () => union([disc(0, 0, 20)], [rect(18, -1, 38, 1)]);
/** Two discs joined by a neck 2 mm wide and 4 mm long. */
const neck = () => union(union([disc(-14, 0, 12)], [disc(14, 0, 12)]), [rect(-14, -1, 14, 1)]);
/** A point of the given angle on a wide body. */
const spike = (deg: number): Region[] => { const h = 10 / Math.tan((deg * Math.PI) / 360); return union([rect(-20, -20, 20, 0)], [{ outer: [[-10, -0.01], [10, -0.01], [0, h]], holes: [] }]); };

describe('thin dough', () => {
  it('finds a thin tail and a thin neck, with their width', () => {
    for (const shape of [tail(), neck()]) {
      expect(thinDough(shape)).toHaveLength(1);
      expect(Math.abs(thinDoughWidth(shape) - 2)).toBeLessThan(0.1);
    }
  });

  it('finds a piece that is thin all over', () => expect(thinDough([rect(0, 0, 30, 2)])).toHaveLength(1));

  it('says nothing about ordinary points, but does about a needle', () => {
    for (const deg of [36, 60, 90]) expect(thinDough(spike(deg)), `${deg}°`).toEqual([]);
    expect(thinDough(spike(15))).toHaveLength(1);
  });

  it('says nothing about a short stub or a part exactly wide enough', () => {
    expect(thinDough(union([disc(0, 0, 20)], [rect(18, -1, 23, 1)]))).toEqual([]);
    expect(thinDough(union([disc(0, 0, 20)], [rect(18, -1.5, 38, 1.5)]))).toEqual([]);
  });

  it('is quiet for every ready-made shape, at 65 and 40 mm', () => {
    const dir = new URL('../../../apps/web/public/library/', import.meta.url);
    const o = defaultContourOptions();
    const all: [string, Region[], number][] = COOKIE_SHAPES.map((s) => [s.id, cookieShape(s.id, ...cookieShapeBox(s.id, 65)), 0]);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.svg'))) all.push([f, importSvgArtwork(readFileSync(new URL(f, dir), 'utf8'), o).silhouette, 2]);
    for (const [name, rs, margin] of all) for (const k of [1, 40 / 65]) {
      const scaled = rs.map((g) => ({ outer: g.outer.map(([x, y]) => [x * k, y * k] as [number, number]), holes: [] }));
      expect(thinDough(offset(scaled, margin + 0.35, 0.02)), `${name} ${k}`).toEqual([]);
    }
  });
});

describe('widening', () => {
  for (const [name, make] of [['tail', tail], ['neck', neck]] as const)
    for (const margin of [0, 0.35, 0.8]) it(`${name}, ${margin} mm edge: nothing is thin any more and only the thin part grew`, () => {
      // The shape that gives this cookie once the margin is added.
      const shape = offset(make(), -margin, 0.005);
      const before = offset(shape, margin, 0.005);
      expect(thinDough(before)).toHaveLength(1);
      const wide = widenDough(shape, before, margin);
      const after = offset(wide, margin, 0.005);
      expect(thinDough(after)).toEqual([]);
      expect(totalArea(difference(shape, wide))).toBeLessThan(1e-3);
      expect(countHoles(wide)).toBe(0);
      expect(wide).toHaveLength(1);
      // Growth stays within half the missing width, and a little, of the thin part.
      expect(totalArea(difference(after, offset(before, 0.8, 0.01)))).toBeLessThan(0.05);
      expect(totalArea(after) - totalArea(before)).toBeLessThan(25);
    });

  it('leaves a good shape as it is', () => {
    const s = [disc(0, 0, 20)];
    expect(widenDough(s, offset(s, 0.35), 0.35)).toBe(s);
  });
});

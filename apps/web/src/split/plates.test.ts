import { expect, it } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { arrange, fitsHow, plateOf } from './plates';

const plate = { name: 'P', widthMm: 100, depthMm: 60, heightMm: 80 };
it('says whether a part fits, also turned', () => {
  expect(fitsHow([90, 50, 80], plate)).toBe('straight');
  expect(fitsHow([50, 90, 10], plate)).toBe('quarter');
  expect(fitsHow([90, 50, 81], plate)).toBeNull();
  expect(fitsHow([90, 70, 10], plate)).toBeNull();
});
it('lays parts out without one on another, or over the edge', () => {
  const sizes: [number, number, number][] = [[50, 30, 9], [40, 20, 9], [30, 30, 9], [30, 55, 9], [20, 95, 9], [5, 5, 9], [60, 10, 9], [120, 120, 9]], parts = sizes.map((size, i) => ({ id: `${i}`, size })), out = arrange(parts, plate, 5);
  expect(out).toHaveLength(8);
  expect(out.filter((o) => !o.fits).map((o) => o.id)).toEqual(['7']);
  const boxes = out.filter((o) => o.fits).map((o) => {
    const [a, b] = sizes[Number(o.id)]!, w = o.quarter ? b : a, d = o.quarter ? a : b;
    return { plate: o.plate, x0: o.x - w / 2, x1: o.x + w / 2, y0: o.y - d / 2, y1: o.y + d / 2 };
  });
  for (const b of boxes) {
    expect(Math.max(-b.x0, b.x1)).toBeLessThanOrEqual(50.001);
    expect(Math.max(-b.y0, b.y1)).toBeLessThanOrEqual(30.001);
    expect(b.plate).not.toBe(out.find((o) => !o.fits)!.plate);
  }
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => { if (a.plate === b.plate) expect(a.x1 + 4.999 <= b.x0 || b.x1 + 4.999 <= a.x0 || a.y1 + 4.999 <= b.y0 || b.y1 + 4.999 <= a.y0).toBe(true); }));
});
it('knows the plates of printers, and takes the usual one for none', () => {
  expect(plateOf(null, 'X')).toMatchObject({ widthMm: 256, depthMm: 256, heightMm: 256 });
  const mini = bambuCatalog.printers.find((p) => /mini/i.test(p.name))!;
  expect(plateOf(bambuCatalog, mini.id)).toMatchObject({ name: mini.name, widthMm: 180, heightMm: 180 });
});

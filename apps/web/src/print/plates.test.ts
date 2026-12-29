import { describe, expect, it } from 'vitest';
import type { MeshData } from '@charm-studio/kernel/browser';
import { shownPart } from '../export/shownPart';
import { acrossAll, plateFromAbove, spotOf, worldShape, type PlatesShown } from './plates';

const box = { positions: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 5, 10, 0, 5, 10, 10, 5, 0, 10, 5]), indices: new Uint32Array([0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) };

describe('the plates of the Print page', () => {
  it('draws a part in the filaments it is saved with', () => {
    const plain = shownPart({ ...box, filament: 2 }, ['#ff0000', '#00ff00']);
    expect(plain).toMatchObject({ tint: '#00ff00', filaments: [2] });
    expect(plain.shape.colours).toBeUndefined();
    expect([...plain.shape.normals.slice(0, 3)].map((v) => v + 0)).toEqual([0, 0, -1]);
    const paint = new Uint8Array(12), painted = shownPart({ ...box, filament: 2, paint: paint.fill(1, 2, 4) }, ['#ff0000', '#00ff00']);
    expect(painted.filaments).toEqual([1, 2]);
    expect([...painted.shape.colours!.slice(18, 21)]).toEqual([255, 0, 0]);
    expect([...painted.shape.colours!.slice(0, 3)]).toEqual([0, 255, 0]);
  });
  it('shows a plate from above, with each part at its place', () => {
    const { shape, tint } = shownPart({ ...box, filament: 1 }, ['#ff0000']), { w, h, pixels } = plateFromAbove([{ shape, tint, at: [10, 10, 0] }], 100, 50, 100), at = (x: number, y: number) => pixels[4 * (y * w + x) + 3];
    expect([w, h]).toEqual([100, 50]);
    // 10 to 20 mm right of the middle and behind it.
    expect(at(65, 10)).toBe(255);
    expect(at(55, 10)).toBe(0);
    expect(at(65, 30)).toBe(0);
    expect(pixels.filter((v, i) => i % 4 === 3 && v)).toHaveLength(100);
  });
  it('gives all pictures one scale: as much of the plates as the outermost part needs, never more than there is', () => {
    const { shape, tint } = shownPart({ ...box, filament: 1 }, ['#ff0000']), part = (x: number, y: number) => ({ id: `${x} ${y}`, name: 'Box', shape, tint, at: [x, y, 0] as [number, number, number] });
    expect(spotOf(part(20, -30))).toEqual({ x: 25, y: -25, w: 10, d: 10 });
    const of = (...at: [number, number][]): PlatesShown => ({ widthMm: 256, depthMm: 256, plates: at.map(([x, y], k) => ({ key: String(k), plate: k + 1, name: `Plate ${k + 1}`, filaments: 1, parts: [part(x, y)] })) }), how = { least: 0.4, rimMm: 6 };
    expect(acrossAll(of([-5, -5]), how)).toBeCloseTo(102.4);
    // One of them reaches 90 mm from the middle: both show 96 mm to each side.
    expect(acrossAll(of([-5, -5], [-90, 0]), how)).toBe(192);
    expect(acrossAll(of([115, 0]), how)).toBe(256);
    expect(acrossAll({ widthMm: 256, depthMm: 256, plates: [] }, how)).toBeGreaterThan(0);
  });
  it('turns the triangles of a mirrored part, so that its outside stays outside', () => {
    const mesh = { ...box, normals: new Float32Array(24) } as unknown as MeshData, s = worldShape(mesh, [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 0, 0, 1]);
    expect(Math.min(...s.positions.filter((_, i) => i % 3 === 0))).toBe(-7);
    let volume = 0;
    for (let t = 0; t < s.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [...s.positions.slice(3 * s.indices[t + k]!, 3 * s.indices[t + k]! + 3)]) as [number[], number[], number[]];
      volume += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
    }
    expect(volume).toBeCloseTo(500);
  });
});

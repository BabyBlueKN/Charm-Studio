import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { seamRough, type TriMesh } from '../src/index';

const sizes = splitterDefaults.byHand.rough;
/** A flat sheet of skin beside a flat cut face: they meet along `line`, which runs from x = 0 to 30 mm. */
function sheet(line: (x: number) => number, stepMm = 0.1): TriMesh & { source: Int32Array } {
  const positions: number[] = [15, 8, 0, 15, -8, 0], indices: number[] = [], source: number[] = [];
  for (let i = 0; i * stepMm <= 30 + 1e-9; i++) positions.push(i * stepMm, line(i * stepMm), 0);
  for (let v = 2; 3 * (v + 1) < positions.length; v++) { indices.push(v, v + 1, 0, v + 1, v, 1); source.push(v, -1); }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from(source) };
}

describe('how rough a seam is', () => {
  it('a straight seam is as long as its smooth line and has no tooth', () => {
    const r = seamRough(sheet(() => 0), sizes);
    // 30 mm, less the ends: as far as the line is made smooth over, on either side.
    expect(r.longMm).toBeCloseTo(30 - 2 * sizes.spanMm, 1);
    expect(r.longMm / r.smoothMm).toBeLessThan(1.01);
    expect(r.toothMm).toBeLessThan(0.001);
  });
  it('a wide bend is no tooth', () => {
    const r = seamRough(sheet((x) => 3 * Math.sin(x / 6)), sizes);
    expect(r.longMm / r.smoothMm).toBeLessThan(1.01);
    expect(r.toothMm).toBeLessThan(0.02);
  });
  it('teeth of 0.3 mm, one every 0.8 mm, make it longer than its smooth line by more than a fifth and are found to their size', () => {
    const r = seamRough(sheet((x) => (Math.round(x / 0.4) % 2 ? 0.15 : -0.15), 0.4), sizes);
    expect(r.longMm / r.smoothMm).toBeGreaterThan(1.2);
    expect(r.toothMm).toBeGreaterThan(0.12);
    expect(r.toothMm).toBeLessThan(0.16);
  });
  it('one tooth of half a mm on a straight seam is found; the smooth line gives way to it a little, so it measures less', () => {
    const r = seamRough(sheet((x) => (Math.abs(x - 15) < 0.05 ? 0.5 : 0)), sizes);
    expect(r.toothMm).toBeGreaterThan(0.3);
    expect(r.toothMm).toBeLessThan(0.5);
    expect(r.longMm / r.smoothMm).toBeLessThan(1.05);
  });
  it('a part without a cut face has no seam', () => {
    const m = sheet(() => 0);
    expect(seamRough({ ...m, source: m.source.map((s) => Math.abs(s)) }, sizes)).toEqual({ longMm: 0, smoothMm: 0, toothMm: 0 });
  });
});

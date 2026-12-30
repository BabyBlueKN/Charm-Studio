/** The clock of the nozzle along lines that bend (pace.ts), against sums that can be done by hand. */
import { describe, expect, it } from 'vitest';
import { gyroid, paced, piecesOf, stretch } from '../src/pace';

const round = (r: number, corners: number): number[] => Array.from({ length: corners + 1 }, (_, i) => (2 * Math.PI * i) / corners).flatMap((t) => [r * Math.cos(t), r * Math.sin(t)]);
const long = (pieces: readonly { long: number }[]): number => pieces.reduce((n, p) => n + p.long, 0);

describe('how long the nozzle takes along a line', () => {
  it('speeds up and slows down within the line, and never gets to its speed on a short one', () => {
    // 200 mm/s at 5000 mm/s2 from and to standing: 0.04 s and 4 mm each way.
    expect(stretch(108, 200, 5000, 0)).toBeCloseTo(0.08 + 100 / 200, 9);
    expect(stretch(2, 200, 5000, 0)).toBeCloseTo(2 * Math.sqrt(2 / 5000), 9);
    // At the speed all the way there is nothing to lose.
    expect(stretch(50, 9, 5000, 9)).toBeCloseTo(50 / 9, 9);
  });
  it('takes one straight line as such, however many points lie on it', () => {
    const line = piecesOf([0, 0, 10, 0, 25, 0.001, 60, 0, 100, 0], 0.012, true);
    expect(line).toHaveLength(1);
    expect(paced(line, 200, 5000, 9)).toBeCloseTo(stretch(100, 200, 5000, 9), 9);
  });
  it('goes round a fine circle without slowing down as one arc, and from corner to corner where the printer gets no arcs', () => {
    const arcs = piecesOf(round(20, 180), 0.012, true), lines = piecesOf(round(20, 24), 0.012, false), speed = 200, straight = stretch(long(arcs), speed, 5000, 9);
    expect(arcs.length).toBeLessThan(5);
    expect(lines).toHaveLength(24);
    expect(long(arcs)).toBeCloseTo(2 * Math.PI * 20, 1);
    expect(paced(arcs, speed, 5000, 9)).toBeCloseTo(straight, 1);
    expect(paced(lines, speed, 5000, 9)).toBeGreaterThan(1.2 * straight);
  });
  it('stops nearly at a sharp corner', () => {
    const corner = paced(piecesOf([0, 0, 50, 0, 50, 50], 0.012, true), 200, 5000, 9);
    expect(corner).toBeCloseTo(2 * stretch(50, 200, 5000, 9), 9);
    expect(corner).toBeGreaterThan(stretch(100, 200, 5000, 9) + 0.03);
  });
  it('never goes faster round more bends, nor with less acceleration', () => {
    const wavy = (deep: number): number[] => Array.from({ length: 400 }, (_, i) => [i / 4, deep * Math.sin(i / 3)]).flat(), took = (deep: number, a: number): number => { const p = piecesOf(wavy(deep), 0.012, false); return paced(p, 200, a, 9) / long(p); };
    expect(took(0.3, 5000)).toBeGreaterThan(took(0.02, 5000));
    expect(took(0.3, 2000)).toBeGreaterThan(took(0.3, 5000));
  });
});

describe('the waves of a gyroid', () => {
  it('lose the time that Bambu Studio counts for them', () => {
    // Read from the G-code of three plates that were printed (2026-12-29): 15 %, lines of 0.45 mm in layers of 0.12 to 0.2 mm; 6.2 to 8.6 ms for each mm.
    const waves = gyroid(0.15, 0.42, 0.45, 0.04, true), v = 250, a = 6000, lost = (1000 * (waves.reduce((n, w) => n + paced(w, v, a, 9), 0) - waves.reduce((n, w) => n + long(w), 0) / v)) / waves.reduce((n, w) => n + long(w), 0);
    expect(lost).toBeGreaterThan(5);
    expect(lost).toBeLessThan(10);
  });
  it('lie further apart, and so bend less, the emptier they are', () => {
    const per = (share: number): number => { const w = gyroid(share, 0.42, 0.45, 0.04, true); return w.reduce((n, p) => n + p.length, 0) / w.reduce((n, p) => n + long(p), 0); };
    expect(per(0.3)).toBeGreaterThan(per(0.1));
  });
});

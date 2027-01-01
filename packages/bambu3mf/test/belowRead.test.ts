import { describe, expect, it } from 'vitest';
import { belowDefaults } from '@charm-studio/defaults';
import { readBelow, type Drawn } from '../src';
import { LINE_KINDS, type LineKind } from '../src/layers';

const R = belowDefaults.read, LAYER = 0.12, LINE = 0.42, C = 0.2;
/** The underside of the made-up part: a ceiling 3.08 mm above the plate between two legs. */
const UNDER = 0.2 + 24 * LAYER, GAP = belowDefaults.gapMm;
type Box = { x: [number, number]; y: [number, number]; z: [number, number]; kind?: LineKind };
/**
 * Boxes as a slicer would print them: layers 0.12 mm high after a first of 0.2, each cut in its middle, filled with lines along x. `high` gives a
 * layer another height, as layers of varying height do.
 */
function sliced(boxes: Box[], layers = 40, high: (k: number) => number = () => LAYER): Parameters<typeof readBelow>[0] {
  const xy: number[] = [], kind: number[] = [], width: number[] = [], all: { z: number; heightMm: number; from: number; to: number }[] = [];
  for (let k = 0, z = 0; k < layers; k++) {
    const heightMm = k ? high(k) : 0.2, mid = z + heightMm / 2, from = kind.length;
    z += heightMm;
    for (const b of boxes) {
      if (mid <= b.z[0] || mid >= b.z[1]) continue;
      const rows = Math.max(1, Math.round((b.y[1] - b.y[0]) / LINE)), step = (b.y[1] - b.y[0]) / rows;
      for (let r = 0; r < rows; r++) { const y = b.y[0] + (r + 0.5) * step; xy.push(b.x[0] + LINE / 2, y, b.x[1] - LINE / 2, y); kind.push(LINE_KINDS.indexOf(b.kind ?? 'inner-wall')); width.push(Math.round(Math.max(step, LINE) * 1000)); }
    }
    all.push({ z, heightMm, from, to: kind.length });
  }
  return { layers: all, xy: Float32Array.from(xy), kind: Uint8Array.from(kind), width: Uint16Array.from(width), set: { layerMm: LAYER } };
}
/** The part: two legs and the ceiling between them, 20 by 8 mm. */
const PART: Box[] = [{ x: [0, 3], y: [0, 8], z: [0, UNDER + 1.2] }, { x: [17, 20], y: [0, 8], z: [0, UNDER + 1.2] }, { x: [3, 17], y: [0, 8], z: [UNDER, UNDER + 1.2] }];
/** How it was drawn: the underside of the part, and a support `top` high where `on` says so. */
function drawn(on: (x: number, y: number) => boolean, top = UNDER - GAP, wide = 44, meant = false): Drawn {
  const nx = Math.round(wide / C) + 1, ny = Math.round(8 / C) + 1, at = (k: number): [number, number] => [(k % nx) * C, Math.floor(k / nx) * C];
  return {
    x0: 0, y0: 0, nx, ny, cellMm: C,
    lowest: Float32Array.from({ length: nx * ny }, (_, k) => { const [x] = at(k); return x < 3 || (x > 17 && x <= 20) ? 0 : x <= 20 || (x >= 30 && x <= 32) || (x >= 36 && x <= 38) ? UNDER : Infinity; }),
    top: Float32Array.from({ length: nx * ny }, (_, k) => (on(...at(k)) ? top : -1)),
    ...(meant && { meant: new Uint8Array(nx * ny).fill(1) }),
  };
}
const lid = (x: number): boolean => x >= 4 && x <= 16, LID: Box = { x: [4, 16], y: [0, 8], z: [0, UNDER - GAP] };
const about = (got: number, want: number, share = 0.08): void => { expect(got).toBeGreaterThan(want * (1 - share)); expect(got).toBeLessThan(want * (1 + share)); };

describe('what the sliced layers say about a support of ours', () => {
  it('counts one empty layer between a lid and the part over it, and finds the lid as high as drawn', () => {
    const r = readBelow(sliced([...PART, LID]), drawn(lid), R);
    about(r.room.one, 12 * 8);
    // But for the rim: the cells of the drawing reach half a cell further than the lines.
    expect(r.room.joined + r.room.two + r.room.three + r.room.more).toBe(0);
    expect(r.room.missing).toBeLessThan(3);
    expect(r.fusedMm2).toBe(0);
    about(r.low[0], 12 * 8);
    expect(r.low[1] + r.low[2] + r.low[3] + r.low[4]).toBeLessThan(1);
    expect(r.lowAt).toEqual([]);
    expect(r.onNothing).toEqual([]);
    expect(r.onSupport).toEqual([]);
    expect(r.slicerMm).toBe(0);
  });
  it('counts two empty layers when the lid is drawn a layer lower', () => {
    const r = readBelow(sliced([...PART, { ...LID, z: [0, UNDER - GAP - LAYER] }]), drawn(lid, UNDER - GAP - LAYER), R);
    about(r.room.two, 12 * 8);
    expect(r.room.one).toBeLessThan(1);
  });
  it('counts the layers that are there, not the usual height: one thick empty layer is one, two thin ones are two', () => {
    // The lid ends at 2.96 mm. Over it one empty layer of 0.2 mm, where the usual one is 0.12: the part begins at 3.16.
    const thick = (k: number): number => (k === 24 ? 0.2 : LAYER), top = UNDER - LAYER, from = top + 0.2;
    const part: Box[] = [{ x: [0, 3], y: [0, 8], z: [0, from + 1.2] }, { x: [17, 20], y: [0, 8], z: [0, from + 1.2] }, { x: [3, 17], y: [0, 8], z: [from, from + 1.2] }];
    const one = readBelow(sliced([...part, { ...LID, z: [0, top] }], 40, thick), drawn(lid, top), R);
    about(one.room.one, 12 * 8);
    expect(one.room.two + one.room.joined).toBeLessThan(1);
    about(one.low[0], 12 * 8);
    // Two empty layers of 0.06 mm: as much room as one usual layer, and still two layers.
    const thin = (k: number): number => (k === 24 || k === 25 ? 0.06 : LAYER);
    const two = readBelow(sliced([...PART, { ...LID, z: [0, top] }], 40, thin), drawn(lid, top), R);
    about(two.room.two, 12 * 8);
    expect(two.room.one + two.room.joined).toBeLessThan(1);
  });
  it('says where the support came out joined to the part, unless that was meant, as at teeth', () => {
    // Printed a layer higher than drawn: no layer is left empty.
    const code = sliced([...PART, { ...LID, z: [0, UNDER] }]), r = readBelow(code, drawn(lid), R);
    about(r.room.joined, 12 * 8);
    about(r.fusedMm2, 12 * 8);
    expect(r.room.one).toBeLessThan(1);
    expect(readBelow(code, drawn(lid, UNDER - GAP, 44, true), R).fusedMm2).toBe(0);
  });
  it('finds the stretch of a thin wall that the slicer left three layers too low', () => {
    const wall = (x: number, y: number): boolean => lid(x) && Math.abs(y - 4) < 0.3, top = UNDER - GAP;
    const whole: Box = { x: [4, 16], y: [4 - LINE / 2, 4 + LINE / 2], z: [0, top] }, r0 = readBelow(sliced([...PART, whole]), drawn(wall), R);
    expect(r0.low[2] + r0.low[3] + r0.low[4]).toBeLessThan(0.1);
    expect(r0.lowAt).toEqual([]);
    // The same wall, but between 8 and 10 mm its three top layers are missing.
    const r = readBelow(sliced([...PART, { ...whole, x: [4, 8] }, { ...whole, x: [10, 16] }, { ...whole, x: [8, 10], z: [0, top - 3 * LAYER] }]), drawn(wall), R);
    about(r.low[3], 2 * 0.6, 0.35);
    expect(r.low[4]).toBeLessThan(0.1);
    expect(r.lowAt).toHaveLength(1);
    expect(r.lowAt[0]!.x).toBeCloseTo(9, 0);
    expect(r.lowAt[0]!.y).toBeCloseTo(4, 0);
    // Nothing is joined, and the room is larger there.
    expect(r.fusedMm2).toBe(0);
    expect(r.room.more).toBeGreaterThan(0.5);
  });
  it('tells what begins over our support with room from what begins over nothing', () => {
    // Two loose bits of the part that start at the height of the ceiling: one with a lid below it, one with nothing.
    const bits: Box[] = [{ x: [30, 32], y: [3, 5], z: [UNDER, UNDER + 1.2] }, { x: [36, 38], y: [3, 5], z: [UNDER, UNDER + 1.2] }], below: Box = { x: [35.5, 38.5], y: [2.5, 5.5], z: [0, UNDER - GAP] };
    const r = readBelow(sliced([...PART, LID, ...bits, below]), drawn((x, y) => lid(x) || (x >= 35.5 && x <= 38.5 && y >= 2.5 && y <= 5.5)), R);
    expect(r.onNothing).toHaveLength(1);
    expect(r.onNothing[0]!.x).toBeCloseTo(31, 0);
    about(r.onNothing[0]!.mm2, 4, 0.3);
    expect(r.onNothing[0]!.z).toBeCloseTo(UNDER + LAYER);
    expect(r.onSupport).toHaveLength(1);
    expect(r.onSupport[0]!.x).toBeCloseTo(37, 0);
  });
  it('counts support of the slicer in the same place, and does not take it for ours', () => {
    const r = readBelow(sliced([...PART, { ...LID, kind: 'support' }]), drawn(lid), R);
    expect(r.slicerMm).toBeGreaterThan(1000);
    about(r.room.missing, 12 * 8);
    expect(r.room.one).toBe(0);
  });
});

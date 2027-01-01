/** The tines of our fins in a sliced file: how much plastic crosses the gap, in every tine and every layer. Made-up lines, written the way Bambu Studio 02.09 writes them. */
import { describe, expect, it } from 'vitest';
import { finDefaults } from '@charm-studio/defaults';
import { lineMm2, readTines, type TineAt } from '../src/finRead';
import { readLayers } from '../src/layers';

type Line = [x0: number, y0: number, x1: number, y1: number, wideMm: number];
/** Layers with their tops at the heights given, 0.2 mm high if not told otherwise, each with its lines. */
function sliced(layers: readonly (readonly [z: number, lines: readonly Line[], high?: number])[]) {
  const body = layers.map(([z, lines, high = 0.2]) => [`; CHANGE_LAYER`, `; Z_HEIGHT: ${z}`, `; LAYER_HEIGHT: ${high}`, `; FEATURE: Outer wall`, ...lines.flatMap(([x0, y0, x1, y1, w]) => [`; LINE_WIDTH: ${w}`, `G1 X${x0} Y${y0} F6000`, `G1 X${x1} Y${y1} E.05 F1200`])].join('\n')).join('\n');
  return readLayers(new TextEncoder().encode(`; HEADER_BLOCK_START\n; total estimated time: 4m 0s\n; HEADER_BLOCK_END\n; CONFIG_BLOCK_START\n; filament_colour = #FF0000\n; filament_density = 1.25\n; filament_diameter = 1.75\n; filament_type = PLA\n; CONFIG_BLOCK_END\n; EXECUTABLE_BLOCK_START\nG90\nM83\nT0\n${body}\n; EXECUTABLE_BLOCK_END\n`));
}
const R = finDefaults.read, FULL = lineMm2(0.42, 0.2);
/** From the fin at x 10 to the part at x 10.7, two layers, its top at 2 mm. */
const tine: TineAt = { from: [10, 10], at: [10.7, 10], topMm: 2, layers: 2, wideMm: 0.6 };
/** Out and back, as walls one line wide draw a tine. */
const twice: Line[] = [[9.5, 9.79, 11.5, 9.79, 0.42], [11.5, 10.21, 9.5, 10.21, 0.42]];

describe('the tines of a fin in the sliced file', () => {
  it('counts two lines in each layer of a tine that is drawn out and back', () => {
    const read = readTines(sliced([[1.8, twice], [2, twice]]), [tine], 0.2, R);
    expect(read).toMatchObject({ tines: 1, layers: 2, weak: [], missing: 0 });
    expect(read.leastMm2).toBeCloseTo(4 * FULL, 3);
    expect(read.mostMm2).toBeCloseTo(4 * FULL, 3);
    // What the print of 2026-12-31 was sliced with: 0.30 mm² in one tine.
    expect(read.leastMm2).toBeCloseTo(0.3, 2);
  });
  it('names a layer in which the line ends in the gap, and one in which it is far too thin', () => {
    // One thin line where the line width follows the shape: it stops half way in the lower layer.
    const read = readTines(sliced([[1.8, [[9.5, 10, 10.3, 10, 0.3]]], [2, [[9.5, 10, 11.5, 10, 0.2]]]]), [tine], 0.2, R);
    expect(read.weak.map((w) => [w.z, Number(w.mm2.toFixed(3))])).toEqual([[1.8, 0], [2, Number(lineMm2(0.2, 0.2).toFixed(3))]]);
    expect(read.weak[0]).toMatchObject({ tine: 0, x: 10.35, y: 10 });
    expect(read.leastMm2).toBeCloseTo(lineMm2(0.2, 0.2), 3);
  });
  it('takes one full line across as enough', () => {
    const read = readTines(sliced([[1.8, [[9.5, 10, 11.5, 10, 0.6]]], [2, [[9.5, 10, 11.5, 10, 0.6]]]]), [tine], 0.2, R);
    expect(read.weak).toEqual([]);
    expect(read.leastMm2).toBeCloseTo(2 * lineMm2(0.6, 0.2), 3);
  });
  it('does not count a line beside the tine, nor the walls of fin and part that run along the gap', () => {
    const beside: Line[] = [[9.5, 11.2, 11.5, 11.2, 0.42], [9.8, 5, 9.8, 15, 0.42], [10.9, 5, 10.9, 15, 0.42]];
    const read = readTines(sliced([[1.8, beside], [2, beside]]), [tine], 0.2, R);
    expect(read.weak).toHaveLength(2);
    expect(read.mostMm2).toBe(0);
  });
  it('says so when the file has no layer at the height of a tine', () => {
    expect(readTines(sliced([[2, twice]]), [tine], 0.2, R)).toMatchObject({ layers: 2, missing: 1, weak: [] });
  });
  it('reads each tine by itself, in any direction, and the emptiest layer comes first', () => {
    // A second tine that runs along y, drawn right in its upper layer and not at all in its lower one.
    const other: TineAt = { from: [30, 20], at: [30, 20.7], topMm: 2, layers: 2, wideMm: 0.6 }, up: Line[] = [[29.79, 19.5, 29.79, 21.5, 0.42], [30.21, 21.5, 30.21, 19.5, 0.42]];
    const read = readTines(sliced([[1.8, twice], [2, [...twice, ...up]]]), [tine, other], 0.2, R);
    expect(read.tines).toBe(2);
    expect(read.weak).toEqual([{ tine: 1, x: 30, y: 20.35, z: 1.8, mm2: 0 }]);
    expect(read.leastMm2).toBeCloseTo(2 * FULL, 3);
    expect(read.mostMm2).toBeCloseTo(4 * FULL, 3);
  });
  it('reads a tine in layers of other heights than it was cut for, and nothing into the layers of another object', () => {
    // Three layers whose middles lie in the tine (1.6 to 2 mm), and one of another object at a height between them.
    const other: Line[] = [[80, 80, 90, 80, 0.42]], read = readTines(sliced([[1.72, twice, 0.1], [1.77, other, 0.1], [1.86, twice, 0.14], [1.98, twice, 0.12]]), [tine], 0.2, R);
    expect(read).toMatchObject({ layers: 3, missing: 0, weak: [] });
    expect(read.leastMm2).toBeCloseTo(2 * [0.1, 0.14, 0.12].reduce((a, h) => a + lineMm2(0.42, h), 0), 3);
    // Only one thick layer falls into it: two lines still, and no hole.
    expect(readTines(sliced([[1.66, twice, 0.28], [1.94, twice, 0.28], [2.22, twice, 0.28]]), [tine], 0.2, R)).toMatchObject({ layers: 1, missing: 0, weak: [] });
    // The object has a layer there, but the tine is not in it.
    const fin: Line[] = [[9.79, 5, 9.79, 15, 0.42]];
    expect(readTines(sliced([[1.72, twice, 0.1], [1.86, fin, 0.14], [1.98, twice, 0.12]]), [tine], 0.2, R).weak).toMatchObject([{ z: 1.86, mm2: 0 }]);
  });
  it('has nothing to say without tines', () => {
    expect(readTines(sliced([[2, twice]]), [], 0.2, R)).toEqual({ tines: 0, layers: 0, leastMm2: 0, mostMm2: 0, weak: [], missing: 0 });
  });
});

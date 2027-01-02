import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { boxOf, chooseCuts, connect, evenCuts, gridCut, loadEngine, lookFor, planesOf, spanOf, type Engine, type GridCuts } from '@charm-studio/mesh';
import { besideCut, largest, moveCut } from './gridPlan';
import { gridAsk, gridRoom } from './recipe';

const plate = { widthMm: 256, depthMm: 256, heightMm: 250 }, room = gridRoom(plate), sizes = splitterDefaults.gridCut;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

function bar(length: number, height: number) {
  const solid = engine.Manifold.cube([length, 60, height]);
  const q = solid.getMesh(), mesh = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  solid.delete();
  const part = boxOf(mesh), span = spanOf(mesh);
  function measure(cuts: GridCuts) {
    const grid = { cuts, span, room }, result = gridCut(engine, mesh, gridAsk(cuts, plate), sizes);
    const widths = result.parts.map(({ mesh, cell }) => {
      const { min, max } = boxOf(mesh);
      return { cell, mm: max[0] - min[0] };
    });
    return { grid, widths, biggest: largest(grid, part) };
  }
  return { part, measure, fit: () => chooseCuts(mesh, lookFor(mesh, null, sizes.places), null, room, sizes.most, sizes.places)! };
}

describe('rail room in Cut into pieces', () => {
  it.each([[700, 60], [725, 60], [960, 60], [730, 600]])('fits a %i mm bar %i mm tall and covers the cut widths', (length, height) => {
    const { part, fit, measure } = bar(length, height), cuts = fit(), { grid, widths, biggest } = measure(cuts);
    expect(cuts.layers).toHaveLength(height === 60 ? 1 : 3);
    expect(biggest.fits).toBe(true);
    expect(biggest.size[0]).toBeLessThanOrEqual(room[0]);
    expect(biggest.size[0]).toBeGreaterThanOrEqual(Math.max(...widths.map((w) => w.mm)) - 0.5);
    planesOf(cuts).forEach(({ k, layer, index }, id) => {
      if (k !== 0) return;
      const list = [0, ...cuts.layers[layer]!.x, 1];
      besideCut(grid, part, id).forEach(({ mm }, side) => {
        const i = index + side, actual = widths.find(({ cell }) => cell[0] === i && cell[2] === layer)!;
        const both = layer > 0 && layer < cuts.layers.length - 1 && i > 0 && i < list.length - 2;
        expect(mm).toBeCloseTo(length * (list[i + 1]! - list[i]!) + (both ? 9 : 4.5));
        expect(mm).toBeGreaterThanOrEqual(actual.mm - 0.5);
        expect(mm).toBeLessThanOrEqual(room[0]);
      });
    });
  });
  it('flags a moved cut when the rail alone puts the piece over the limit', () => {
    const { part, measure } = bar(450, 60);
    const cuts = moveCut(evenCuts([2, 1, 1]), 0, 248 / 450, part.max, sizes.places.leastMm);
    const { grid, widths, biggest } = measure(cuts);
    expect(widths[0]!.mm).toBeCloseTo(252.5);
    expect(biggest.fits).toBe(false);
    expect(biggest.size[0]).toBeCloseTo(252.5);
    expect(besideCut(grid, part, 0)[0].mm).toBeCloseTo(252.5);
  });
  it('leaves 6 mm for rails and slivers in the search only', () => {
    expect(bar(488, 60).fit().layers[0]!.x).toHaveLength(1);
    expect(bar(490, 60).fit().layers[0]!.x).toHaveLength(2);
    expect(bar(490, 60).measure(evenCuts([2, 1, 1])).biggest.fits).toBe(true);
  });
});

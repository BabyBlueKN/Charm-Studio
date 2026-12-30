import { describe, expect, it } from 'vitest';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { strFromU8, unzipSync } from 'fflate';
import { buildFigureProject, type FigurePart } from '../src/index';
import { estimatePlates, type EstimateFilament } from '../src/estimate';
import { box } from '../src/purge';
import type { Config, ObjectInput, PlateInput } from '../src/writer';
import { loadedShare } from '../src/layers';

/** A block with so many colours side by side on every layer, 10 mm high: the one of tools/bambu/change-time.ts. */
function block(colours: number): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [], at = new Map<string, number>(), H = 10;
  const point = (...v: number[]): number => { const k = v.join(); if (!at.has(k)) { at.set(k, positions.length / 3); positions.push(...v); } return at.get(k)!; };
  const quad = (a: number, b: number, c: number, d: number, f: number) => { indices.push(a, b, c, a, c, d); paint.push(f, f); };
  for (let k = 0; k < colours; k++) {
    const l = 10 * k, r = l + 10, f = k + 1;
    quad(point(l, 0, 0), point(r, 0, 0), point(r, 0, H), point(l, 0, H), f); quad(point(r, 16, 0), point(l, 16, 0), point(l, 16, H), point(r, 16, H), f);
    quad(point(l, 0, H), point(r, 0, H), point(r, 16, H), point(l, 16, H), f); quad(point(l, 16, 0), point(r, 16, 0), point(r, 0, 0), point(l, 0, 0), f);
  }
  const W = 10 * colours;
  quad(point(0, 16, 0), point(0, 0, 0), point(0, 0, H), point(0, 16, H), 1); quad(point(W, 0, 0), point(W, 16, 0), point(W, 16, H), point(W, 0, H), colours);
  return { name: 'block', filament: 1, positions, indices, paint: Uint8Array.from(paint) };
}
const basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!, filaments = ['Orange', 'Black', 'Jade White', 'Blue'].map((c) => slotFor(basic, basic.colours.find((q) => q.name.includes(c))!));
function change(printerId: string, nozzleMm: number, colours: number) {
  const of = (part: FigurePart) => { const r = buildFigureProject({ title: 't', catalog, presets, printerId, nozzleMm, filaments, parts: [part], estimate: true, layoutOnly: true }); if (!r.ok) throw new Error(r.issues[0]!.message); return r.estimate![0]!; };
  const { paint: _, ...plain } = block(colours), all = of(block(colours)), one = of(plain);
  expect(one).toMatchObject({ changes: 0, swaps: 0, changeSeconds: 0 });
  return { minutes: (all.seconds - one.seconds) / all.changes / 60, said: all.changeSeconds / all.changes / 60, all };
}
/** What the block with changes takes longer that is no time for a change, minutes: the second nozzle prints one of the stripes slower, and the plain block waits on small layers to cool, which the changes save. */
function slowerOnSecond(nozzleMm: number): number {
  const r = buildFigureProject({ title: 't', catalog, presets, printerId: 'N6', nozzleMm, filaments, parts: [block(2)], estimate: true });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  const settings = JSON.parse(strFromU8(unzipSync(r.bytes)['Metadata/project_settings.config']!)) as Config & Record<string, string[]>, stripe = box(0, 0, 0, 10, 16, 10), whole = box(0, 0, 0, 20, 16, 10);
  const flow = (kind: string): number => Number(settings['filament_max_volumetric_speed']![settings['filament_extruder_variant']!.indexOf(kind)]);
  const on = (nozzle: number, { positions, indices } = stripe, coolSeconds = 0): number => estimatePlates({ settings, objects: [{ mesh: { positions, indices }, name: 'stripe', filament: 1, settings: {}, ranges: [] } as unknown as ObjectInput], plates: [{ objects: [0], filamentMapMode: 'Manual', filamentMaps: [nozzle] } as unknown as PlateInput], filaments: [{ hex: '#000000', gramsPerCm3: 1.26, flow: flow('Direct Drive Standard'), secondFlow: flow('Bowden Standard'), coolSeconds, primeMm3: 30 } satisfies EstimateFilament] })[0]!.seconds;
  return (on(2) - on(1) - (on(1, whole, Number(settings['slow_down_layer_time']![0])) - on(1, whole))) / 60;
}
describe('minutes for each change of colour', () => {
  // What Bambu Studio 02.09.02.65 said for the sliced block, prime tower included, with the purge amounts the file itself says (2026-12-28).
  it.each([['N2S', 0.4, 2, 2.18], ['N2S', 0.4, 3, 2], ['N2S', 0.2, 2, 6.63], ['N2S', 0.2, 3, 5.69], ['N6', 0.4, 2, 0.39], ['N6', 0.4, 3, 1.09], ['N6', 0.2, 2, 1.6], ['N6', 0.2, 3, 3.81]])('%s, %s mm, %s colours: about %s', (printer, nozzle, colours, sliced) => {
    const { minutes, said, all } = change(printer, nozzle, colours), slower = printer === 'N6' && colours === 2 ? slowerOnSecond(nozzle) / all.changes : 0;
    expect(Math.abs(minutes / sliced - 1)).toBeLessThan(0.25);
    expect(Math.abs(said / (minutes - slower) - 1)).toBeLessThan(0.1);
  });
  it('flushes nothing between two nozzles with a colour each, and with a third only where one is loaded', () => {
    const two = change('N6', 0.4, 2).all, three = change('N6', 0.4, 3).all;
    expect(two.swaps).toBe(two.changes);
    expect(three.swaps).toBeGreaterThan(0);
    expect(three.swaps).toBeLessThan(three.changes);
    expect(change('N2S', 0.4, 2).all.swaps).toBe(0);
  });
  it('knows from a sliced file for which changes a filament was loaded', () => {
    expect(loadedShare([0, 1, 1, 0], [1, 1])).toBe(1);
    expect(loadedShare([0, 1, 1, 0, 0, 1], [1, 2])).toBe(0);
    // 0 and 2 share a nozzle: of 0 1 2 | 2 1 0 only the two changes between them load one.
    expect(loadedShare([0, 1, 2, 2, 1, 0], [1, 2, 1])).toBe(0.5);
  });
});

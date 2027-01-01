import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { box } from '../src/purge';
import { buildFigureProject, type FigurePart } from '../src';
import { estimatePlates, solidCost, type EstimateFilament } from '../src/estimate';
import type { ObjectInput, PlateInput } from '../src/writer';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
/** Blocks side by side in one part, each in its filament: a change on every layer for each. */
function part(count: number, h = 20): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (let f = 0; f < count; f++) {
    const b = box(10 * f, 0, 0, 10 * f + 10, 20, h), n = positions.length / 3;
    positions.push(...Array.from(b.positions));
    indices.push(...Array.from(b.indices, (i) => i + n));
    paint.push(...Array<number>(12).fill(f + 1));
  }
  return { name: 'Blocks', positions, indices, paint: Uint8Array.from(paint), filament: 1 };
}
function made(count: number, printerId: string) {
  const r = buildFigureProject({ title: 'Blocks', catalog: cat, presets: bambuPresets, printerId, filaments: filaments.slice(0, count), parts: [part(count)], layoutOnly: true, estimate: true });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  return { ...r.estimate![0]!, needs: r.needs! };
}

describe('what each filament gives', () => {
  it('adds up to the whole, with what is thrown away, in the order of the filaments', () => {
    const one = made(1, 'N2S'), three = made(3, 'N2S');
    expect(one.needs.map((n) => n.of.colourName)).toEqual([filaments[0]!.colourName]);
    expect(three.needs.map((n) => n.of.colourName)).toEqual(filaments.map((f) => f.colourName));
    for (const e of [one, three]) expect(e.needs.reduce((n, u) => n + u.grams, 0)).toBeCloseTo(e.grams, 6);
    expect(three.each).toEqual(three.needs.map((n) => n.grams));
  });
  it('counts what the slicer flushes for three filaments, one part after another, on two nozzles', () => {
    // Three plain shapes, sliced for the X2D: 138 g together; in turns 113 g with the best filament on the second nozzle and 307 g with another (tools/bambu/estimate-check.ts).
    const of = (count: number, inTurn: boolean) => {
      const r = buildFigureProject({ title: 'Blocks', catalog: cat, presets: bambuPresets, printerId: 'N6', filaments: filaments.slice(0, count), parts: [part(count), part(count), part(count)], inTurn, layoutOnly: true, estimate: true });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      return { grams: r.estimate!.reduce((n, e) => n + e.grams, 0), needs: r.needs! };
    };
    // During the first part it flushes nothing, during every later one at each change.
    const turns = of(3, true);
    expect(turns.grams).toBeGreaterThan(1.3 * of(3, false).grams);
    for (const n of turns.needs) expect(n.most! - n.grams).toBeGreaterThanOrEqual(16 - 1e-6);
    // A plate without a change is nearer.
    const [one] = of(1, true).needs;
    expect(one!.most! - one!.grams).toBeCloseTo(Math.max(3, one!.grams / 4), 6);
  });
  it('flushes nothing on the H3C, where each filament has a tool of its own, but still builds the tower', () => {
    // Two and four stripes sliced for it: 27.6 and 60.4 min, 9.0 and 21.2 g, nothing flushed (tools/bambu/nine-tools.ts). One nozzle for all took 171.7 and 516.8 min by our count.
    const one = made(1, 'N10'), two = made(2, 'N10'), three = made(3, 'N10'), a1 = made(3, 'N2S');
    expect([two.changes, two.swaps, three.swaps]).toEqual([100, 100, 200]);
    // About 8 s and 0.05 g for each change.
    for (const [e, n] of [[two, 100], [three, 200]] as const) {
      expect(e.changeSeconds / n).toBeGreaterThan(6);
      expect(e.changeSeconds / n).toBeLessThan(12);
      expect((e.binGrams - one.binGrams) / n).toBeGreaterThan(0.035);
      expect((e.binGrams - one.binGrams) / n).toBeLessThan(0.065);
    }
    expect(a1.binGrams).toBeGreaterThan(4 * three.binGrams);
  });
  it('builds the tower up to a change high up, wider the higher it is', () => {
    // A column 20 mm wide with another color on top, sliced: the tower took 1.2, 10.8 and 25.8 g for a change at 10, 100 and 200 mm.
    const tower = (at: number): number => {
      const objects = [{ name: 'a', filament: 1, settings: {}, ranges: [], mesh: (([low, top]) => ({ positions: Float32Array.from([...Array.from(low!.positions), ...Array.from(top!.positions)]), indices: Uint32Array.from([...Array.from(low!.indices), ...Array.from(top!.indices, (i) => i + low!.positions.length / 3)]), paint: Uint8Array.from([...Array<number>(12).fill(1), ...Array<number>(12).fill(2)]) }))([box(0, 0, 0, 20, 20, at), box(0, 0, at, 20, 20, at + 10)]) }] as unknown as ObjectInput[];
      const of = (on: string) => estimatePlates({ objects, plates: [{ objects: [0] } as unknown as PlateInput], settings: { handle_hotend_as_extruder: ['1'], enable_prime_tower: on, layer_height: '0.2', prime_tower_infill_gap: '150%' }, filaments: ['#000000', '#FFFFFF'].map((hex) => ({ hex, gramsPerCm3: 1.24, flow: 21, coolSeconds: 4, primeMm3: 30 })) as unknown as EstimateFilament[] })[0]!;
      expect(of('1').changes).toBe(1);
      expect(of('1').seconds - of('0').seconds).toBeGreaterThan(0.4 * 5 * at);
      return of('1').grams - of('0').grams;
    };
    for (const [at, g] of [[10, 1.2], [100, 10.8], [200, 25.8]] as const) { expect(tower(at)).toBeGreaterThan(0.75 * g); expect(tower(at)).toBeLessThan(1.15 * g); }
  });
  it('counts the colors a purge piece needs, and what of it is higher than its part', () => {
    const solid = (b: ReturnType<typeof box>) => ({ positions: Float32Array.from(b.positions), indices: Uint32Array.from(b.indices) }), of = (high: number, own = 10) => estimatePlates({ objects: [{ name: 'a', filament: 1, settings: {}, ranges: [], mesh: solid(box(0, 0, 0, 20, 20, own)), extra: [1, 2].map((filament) => ({ mesh: solid(box(30 * filament, 0, 0, 30 * filament + 10, 20, high)), filament, settings: {} })) } as unknown as ObjectInput], plates: [{ objects: [0], printSequence: 'by object' } as unknown as PlateInput], settings: { handle_hotend_as_extruder: ['1'], enable_prime_tower: '0', layer_height: '0.2' }, filaments: ['#000000', '#FFFFFF'].map((hex) => ({ hex, gramsPerCm3: 1.24, flow: 21, coolSeconds: 0, primeMm3: 30 })) as unknown as EstimateFilament[] })[0]!;
    // The part has one color; its piece two on every layer.
    expect(of(10).changes).toBe(50);
    expect(of(15).changes).toBe(75);
    // Half as much again of the piece, but for its floor and roof.
    expect(of(15).binGrams).toBeGreaterThan(1.25 * of(10).binGrams);
    expect(of(15).grams - of(15).binGrams).toBeCloseTo(of(10).grams - of(10).binGrams, 6);
    expect(Math.max(...of(15).causes.map((c) => c.ofMm))).toBeCloseTo(10, 6);
  });
  it('flushes less than the file says by what an A1 pulls back before it cuts, and just that on two nozzles', () => {
    // Read from the G-code: 620 mm3 in the file came out as 577, 900 as 858 and 255 as 212.
    const box1 = { mesh: { positions: box(0, 0, 0, 10, 20, 0.4).positions, indices: box(0, 0, 0, 10, 20, 0.4).indices, paint: Uint8Array.from(Array.from({ length: 12 }, (_, i) => 1 + (i % 2))) }, name: 'a', filament: 1, settings: {}, ranges: [] } as unknown as ObjectInput;
    const flush = (more: Record<string, string | string[]>): number => estimatePlates({ objects: [box1], plates: [{ objects: [0] } as unknown as PlateInput], filaments: ['#000000', '#ffffff'].map((hex) => ({ hex, gramsPerCm3: 1, flow: 12, coolSeconds: 0, primeMm3: 0 }) as unknown as EstimateFilament), settings: { enable_prime_tower: '0', flush_volumes_matrix: ['0', '620', '620', '0'], filament_diameter: ['1.75'], ...more } })[0]!.binGrams;
    const back = { enable_long_retraction_when_cut: '2', filament_long_retractions_when_cut: ['1', '1'], filament_retraction_distances_when_cut: ['18', '18'] }, changes = flush({}) / 0.62;
    expect(changes).toBeGreaterThan(0.9);
    expect((1000 * flush(back)) / changes).toBeCloseTo(620 - 43.3, 0);
    expect((1000 * flush({ ...back, filament_long_retractions_when_cut: ['0', '0'] })) / changes).toBeCloseTo(620, 0);
  });
  it('weighs shells that reach into each other as one solid, as the slicer does', () => {
    const of = (...boxes: ReturnType<typeof box>[]): number => {
      const positions: number[] = [], indices: number[] = [];
      for (const b of boxes) { const n = positions.length / 3; positions.push(...Array.from(b.positions)); indices.push(...Array.from(b.indices, (i) => i + n)); }
      const r = buildFigureProject({ title: 'Shells', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: filaments.slice(0, 1), parts: [{ name: 'Shells', positions, indices, filament: 1 }], layoutOnly: true, estimate: true });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      return r.estimate![0]!.grams;
    };
    const whole = of(box(0, 0, 0, 30, 20, 20)), two = of(box(0, 0, 0, 20, 20, 20), box(10, 0, 0, 30, 20, 20));
    expect(two / whole).toBeGreaterThan(0.93);
    expect(two / whole).toBeLessThan(1.07);
  });
  it('counts the way to each thin wall that stands by itself, as in support made of ribs', () => {
    // Sliced with 90 such walls on a layer: 21 s for it, 9 s with 16 of them.
    const walls = (gap: number): number => {
      const positions: number[] = [], indices: number[] = [];
      for (let i = 0; i < 40; i++) { const b = box(i * gap, 0, 0, i * gap + 1.2, 0.6, 10), n = positions.length / 3; positions.push(...Array.from(b.positions)); indices.push(...Array.from(b.indices, (k) => k + n)); }
      const settings = { enable_prime_tower: '0', filament_diameter: ['1.75'], layer_height: '0.2' };
      return estimatePlates({ objects: [{ mesh: { positions, indices }, name: 'a', filament: 1, settings: {}, ranges: [] } as unknown as ObjectInput], plates: [{ objects: [0] } as unknown as PlateInput], filaments: [{ hex: '#000000', gramsPerCm3: 1, flow: 21, coolSeconds: 0, primeMm3: 0 } as unknown as EstimateFilament], settings })[0]!.seconds;
    };
    // 50 layers; walls that reach into each other are one.
    expect(walls(3) - walls(1)).toBeGreaterThan(50 * 39 * 0.12);
  });
  it('prints slower with the second nozzle of an X2D, as its own speeds say', () => {
    const at = (nozzle: number): number => {
      const b = box(0, 0, 0, 40, 40, 20), mesh = { positions: b.positions, indices: b.indices };
      const settings = { nozzle_diameter: ['0.4', '0.4'], print_extruder_id: ['1', '2'], outer_wall_speed: ['200', '50'], inner_wall_speed: ['300', '200'], default_acceleration: ['10000', '1000'], enable_prime_tower: '0', filament_diameter: ['1.75'] };
      return estimatePlates({ objects: [{ mesh, name: 'a', filament: 1, settings: {}, ranges: [] } as unknown as ObjectInput], plates: [{ objects: [0], filamentMapMode: 'Manual', filamentMaps: [nozzle] } as unknown as PlateInput], filaments: [{ hex: '#000000', gramsPerCm3: 1, flow: 21, coolSeconds: 0, primeMm3: 0 } as unknown as EstimateFilament], settings })[0]!.seconds;
    };
    expect(at(2)).toBeGreaterThan(at(1) + 100);
  });
  it('knows that a filling printed every few layers takes less time, the more the finer the layers, and that a solid one does not', () => {
    const b = box(0, 0, 0, 40, 40, 20), mesh = { positions: b.positions, indices: b.indices };
    const saved = (layer: string, density = '15%'): number => {
      const time = (joined: string): number => estimatePlates({ objects: [{ name: 'a', filament: 1, settings: {}, ranges: [], mesh }], plates: [{ objects: [0] } as unknown as PlateInput], settings: { layer_height: layer, sparse_infill_density: density, infill_combination: joined, enable_prime_tower: '0', filament_diameter: ['1.75'] }, filaments: [{ hex: '#000000', gramsPerCm3: 1.24, flow: 21, coolSeconds: 0 }] } as unknown as Parameters<typeof estimatePlates>[0])[0]!.seconds;
      return time('0') - time('1');
    };
    expect(saved('0.2')).toBeGreaterThan(30);
    expect(saved('0.08')).toBeGreaterThan(2 * saved('0.2'));
    // Two such layers are thicker than the nozzle is wide.
    expect(saved('0.28')).toBe(0);
    expect(saved('0.2', '100%')).toBe(0);
  });
  it('counts a purge piece once, for the filaments it is made of', () => {
    for (const printerId of ['N2S', 'N6']) {
      const of = (noPiece: boolean) => {
        const r = buildFigureProject({ title: 'Blocks', catalog: cat, presets: bambuPresets, printerId, filaments: filaments.slice(0, 2), parts: [part(2), part(2)], inTurn: true, noPiece, layoutOnly: true, estimate: true });
        if (!r.ok) throw new Error(r.issues[0]!.message);
        const [e] = r.estimate!;
        expect(r.estimate).toHaveLength(1);
        expect(e!.each.reduce((n, g) => n + g, 0)).toBeCloseTo(e!.grams, 6);
        expect(r.needs!.map((n) => n.grams)).toEqual(e!.each);
        return { e: e!, mm3: (r.blocks ?? []).reduce((n, b) => n + b.mm3, 0) };
      };
      const plain = of(true), piece = of(false), more = piece.e.grams - plain.e.grams;
      expect([plain.mm3, piece.mm3 > 0]).toEqual([0, true]);
      // All of it is thrown away, and flushing stays what it was.
      expect(more, printerId).toBeCloseTo(piece.e.binGrams - plain.e.binGrams, 6);
      expect(piece.e.changes).toBe(plain.e.changes);
      const whole = (piece.mm3 / 1000) * 1.24;
      expect(more / whole, printerId).toBeGreaterThan(0.6);
      expect(more / whole, printerId).toBeLessThan(1.3);
    }
  });
  it('flushes nothing when each of two nozzles keeps its filament, and only the shared one with three', () => {
    // Sliced for the X2D, a cookie set in two colours had 43 changes and nothing flushed (tools/bambu/check-cookie-set.ts).
    const [a, x] = [made(2, 'N2S'), made(2, 'N6')], [a3, x3] = [made(3, 'N2S'), made(3, 'N6')];
    expect(x.changes).toBe(a.changes);
    expect(x.binGrams).toBeLessThan(a.binGrams / 3);
    expect(x.seconds).toBeLessThan(a.seconds);
    expect(x3.binGrams).toBeGreaterThan(x.binGrams);
    expect(x3.binGrams).toBeLessThan(a3.binGrams);
  });
  it('counts support where it is painted, and none where it may not come', () => {
    // A top of 40 x 40 mm, 20 mm up on a leg: its first two triangles look down.
    const top = box(-20, -20, 20, 20, 20, 24), leg = box(-3, -3, 0, 3, 3, 20), n = top.positions.length / 3, positions = [...Array.from(top.positions), ...Array.from(leg.positions)], indices = [...Array.from(top.indices), ...Array.from(leg.indices, (i) => i + n)];
    const under = indices.flatMap((_, i) => (i % 3 === 0 && [0, 1, 2].every((k) => positions[3 * indices[i + k]! + 2] === 20) && i / 3 < 12 ? [i / 3] : [])), of = (marks: [number, string][], support?: false) => {
      const r = buildFigureProject({ title: 'Table', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: filaments.slice(0, 1), parts: [{ name: 'Table', positions, indices, filament: 1, ...(support === false && { support }), ...(marks.length && { marks: new Map([['paint_supports', new Map(marks)]]) }) }], layoutOnly: true, estimate: true });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      return r.estimate![0]!.grams;
    };
    expect(under).toHaveLength(2);
    const [a, b] = under as [number, number], all = of([]), bare = of([], false);
    expect(all - bare).toBeGreaterThan(3);
    expect(of([[a, '8'], [b, '8']])).toBeCloseTo(bare, 6);
    expect(of([[a, '4'], [b, '4']])).toBeCloseTo(all, 6);
    expect(of([[a, '8']]) - bare).toBeCloseTo((all - bare) / 2, 6);
    // A quarter of one half is free of it.
    expect(of([[a, '8003']]) - bare).toBeCloseTo(((all - bare) * 7) / 8, 6);
  });
  /** Plain shapes with settings of their own, without a tower or anything to wait for. */
  const plain = (shapes: { boxes: ReturnType<typeof box>[]; settings?: Record<string, string> }[], settings: Record<string, string | string[]> = {}, more: object = {}, inks = 1) => {
    const objects = shapes.map(({ boxes, settings: own = {} }) => {
      const positions: number[] = [], indices: number[] = [];
      for (const b of boxes) { const n = positions.length / 3; positions.push(...Array.from(b.positions)); indices.push(...Array.from(b.indices, (i) => i + n)); }
      return { mesh: { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }, name: '', filament: 1, settings: own, ranges: [] } as unknown as ObjectInput;
    });
    const list = Array.from({ length: inks }, (_, i) => ({ hex: i ? '#ffffff' : '#000000', gramsPerCm3: 1.24, flow: 21, coolSeconds: 0, primeMm3: 0 }) as unknown as EstimateFilament);
    return estimatePlates({ objects, plates: [{ objects: objects.map((_, i) => i), ...more } as unknown as PlateInput], filaments: list, settings: { enable_prime_tower: '0', layer_height: '0.2', ...settings } })[0]!;
  };
  it('counts smoothing of the top, at the speed and spacing of the profile', () => {
    const flat = [{ boxes: [box(0, 0, 0, 40, 30, 2)] }], none = plain(flat), slow = plain(flat, { ironing_type: 'top', ironing_speed: '15' }).seconds - none.seconds, fast = plain(flat, { ironing_type: 'top', ironing_speed: '30' }).seconds - none.seconds;
    expect(plain(flat, { ironing_type: 'no ironing' }).seconds).toBe(none.seconds);
    expect(fast).toBeGreaterThan(60);
    expect(slow / fast).toBeCloseTo(2, 5);
    expect(plain(flat, { ironing_type: 'top', ironing_spacing: '0.3' }).seconds - none.seconds).toBeCloseTo(fast / 2, 5);
    // Just the topmost of two steps.
    const steps = [{ boxes: [box(0, 0, 0, 40, 30, 2), box(0, 0, 2, 10, 30, 4)] }], all = plain(steps, { ironing_type: 'top' }).seconds, last = plain(steps, { ironing_type: 'topmost' }).seconds;
    expect(last).toBeGreaterThan(plain(steps).seconds);
    expect(all).toBeGreaterThan(last + 60);
  });
  it('closes no top where the file asks for none, however thick tops should be', () => {
    const flat = [{ boxes: [box(0, 0, 0, 40, 30, 10)] }], of = (layers: string, thick: string): number => plain(flat, { top_shell_layers: layers, top_shell_thickness: thick, sparse_infill_density: '10%' }).grams;
    expect(of('0', '1')).toBe(of('0', '0'));
    expect(of('2', '1')).toBeGreaterThan(of('2', '0') + 0.5);
  });
  it('fills a step only where it is wider than its wall', () => {
    // Forty steps 0.2 mm high, as in the support the app makes: what smoothing adds is the top that is filled.
    const stairs = (wide: number) => {
      const count = 40, positions: number[] = [], indices: number[] = [], face = (a: number, b: number, c: number, d: number): void => { indices.push(a, b, c, a, c, d); };
      // At each place along x: on the plate, as high as the step before, as high as the next one; on both sides.
      for (let i = 0; i <= count; i++) for (const y of [0, 40]) for (const z of [0, 0.2 * i, 0.2 * (i + 1)]) positions.push(i * wide, y, z);
      for (let i = 0; i < count; i++) { const a = 6 * i, b = a + 6; face(a + 2, b + 1, b + 4, a + 5); face(a, a + 3, b + 3, b); face(a, b, b + 1, a + 2); face(b + 3, a + 3, a + 5, b + 4); face(a + 1, a + 2, a + 5, a + 4); }
      face(6 * count, 6 * count + 3, 6 * count + 4, 6 * count + 1);
      return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
    };
    const more = (width: number): number => { const shape = [{ boxes: [stairs(width)] }], at = { wall_loops: '1', layer_height: '0.2' }; return plain(shape, { ...at, ironing_type: 'top' }).seconds - plain(shape, at).seconds; };
    expect(more(0.35)).toBe(0);
    expect(more(0.5)).toBeGreaterThan(60);
  });
  it('slows down evenly where a wall leans out, and stays at the last speed from three quarters of a line on', () => {
    // A square funnel on a short stem: each side leans out by so much of a line on every layer.
    const funnel = (share: number) => { const h = 4, r = 10 + (share * 0.42 * h) / 0.2; return { positions: Float32Array.from([[10, 0], [10, 1], [r, 1 + h]].flatMap(([d, z]) => [-d!, -d!, z!, d!, -d!, z!, d!, d!, z!, -d!, d!, z!])), indices: Uint32Array.from([0, 2, 1, 0, 3, 2, 8, 9, 10, 8, 10, 11, ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => { const j = i - (i % 4) + ((i + 1) % 4); return [i, j, 4 + j, i, 4 + j, 4 + i]; })]) }; };
    const slowed = (share: number): number => { const shape = [{ boxes: [funnel(share)] }], of = (last: string): number => plain(shape, { wall_loops: '1', overhang_4_4_speed: last }).seconds; return of('10') - of('30'); };
    // Under half a line the last speed counts for nothing, at three quarters for all of it.
    expect(slowed(0.45)).toBe(0);
    expect(slowed(0.6)).toBeGreaterThan(10);
    expect(slowed(0.8)).toBeGreaterThan(5 * slowed(0.6));
  });
  it('has no second wall in a blade that is too narrow for one', () => {
    const more = (wide: number, maker: string): number => { const blade = [{ boxes: [box(0, 0, 0, 60, wide, 20)] }], of = (loops: string): number => plain(blade, { wall_loops: loops, wall_generator: maker, sparse_infill_density: '0%', top_shell_layers: '0', bottom_shell_layers: '0' }).grams; return of('2') / of('1'); };
    for (const maker of ['classic', 'arachne']) {
      expect(more(6, maker)).toBeGreaterThan(1.7);
      expect(more(1, maker)).toBeLessThan(1.3);
    }
  });
  it('takes longer between lines when the head goes slower or round the walls', () => {
    const posts = [{ boxes: Array.from({ length: 9 }, (_, i) => box(12 * (i % 3), 12 * Math.floor(i / 3), 0, 12 * (i % 3) + 6, 12 * Math.floor(i / 3) + 6, 20)) }], usual = { travel_speed: '700', travel_acceleration: '10000' }, now = plain(posts, usual).seconds;
    expect(plain(posts).seconds).toBeCloseTo(now, 6);
    expect(plain(posts, { ...usual, travel_speed: '100' }).seconds).toBeGreaterThan(now + 15);
    expect(plain(posts, { ...usual, travel_acceleration: '2000' }).seconds).toBeGreaterThan(now + 15);
    expect(plain(posts, { ...usual, reduce_crossing_wall: '1' }).seconds).toBeGreaterThan(now + 15);
  });
  it('goes round the walls only on the way to another island: not within one part, and not to the first of a layer', () => {
    const more = (objects: Parameters<typeof plain>[0]): number => plain(objects, { reduce_crossing_wall: '1' }).seconds - plain(objects, { reduce_crossing_wall: '0' }).seconds;
    const row = (n: number, size = 20): Parameters<typeof plain>[0] => [{ boxes: Array.from({ length: n }, (_, i) => box(30 * i, 0, 0, 30 * i + size, size, 20)) }];
    expect(more(row(1))).toBeCloseTo(0, 6);
    const two = more(row(2));
    expect(two).toBeGreaterThan(5);
    // One way more for each island more, whatever its size.
    expect(more(row(3))).toBeCloseTo(2 * two, 3);
    expect(more(row(3, 12))).toBeCloseTo(2 * two, 3);
    // Three objects with one island each, printed together, go the same ways as one with three.
    expect(more(row(3)[0]!.boxes.map((b) => ({ boxes: [b] })))).toBeCloseTo(2 * two, 3);
  });
  it('goes to the filament that touches the part and back on every such layer, and once a layer when all support is of it', () => {
    // A table: its top is held up from the plate.
    const table = [{ boxes: [box(0, 0, 0, 10, 10, 10), box(0, 0, 10, 40, 40, 14)] }], on = { enable_support: '1', support_type: 'tree(auto)', support_threshold_angle: '30', support_interface_top_layers: '3' }, two = { nozzle_diameter: ['0.4', '0.4'], print_extruder_id: ['1', '2'] }, turns = { printSequence: 'by object', filamentMapMode: 'Manual', filamentMaps: [1, 2] };
    const touch = plain(table, { ...on, ...two, support_interface_filament: '2' }, turns, 2), all = plain(table, { ...on, ...two, support_interface_filament: '2', support_filament: '2' }, turns, 2);
    expect(touch.changes).toBeGreaterThanOrEqual(5);
    expect(touch.changes).toBeLessThanOrEqual(6);
    expect(all.changes).toBeGreaterThan(40);
    expect(all.changes).toBeLessThan(55);
    // Its grams go to the filament it is printed with, and a nozzle that speeds up slowly takes longer for it.
    expect(all.each[1]!).toBeGreaterThan(3 * touch.each[1]!);
    expect(all.grams).toBeCloseTo(touch.grams, 6);
    const slow = plain(table, { ...on, ...two, support_filament: '2', default_acceleration: ['4000', '1000'] }, turns, 2).seconds, even = plain(table, { ...on, ...two, support_filament: '2', default_acceleration: ['4000', '4000'] }, turns, 2).seconds;
    expect(slow).toBeGreaterThan(even + 30);
  });
  it('counts a brim once where the rings of two feet meet', () => {
    const grams = (gap: number, brim: string) => plain([{ boxes: [box(0, 0, 0, 10, 10, 5), box(10 + gap, 0, 0, 20 + gap, 10, 5)], settings: { brim_type: brim, brim_width: '5' } }]).grams, ring = (gap: number) => (grams(gap, 'outer_only') - grams(gap, 'no_brim')) / (0.2 * 0.00124);
    const one = 4 * 10 * 5 + Math.PI * 25;
    // Bambu Studio lays 0.82 to 0.92 of the plain area on eight sliced plates, as only whole lines fit.
    const fits = (is: number, area: number) => { expect(is / area).toBeGreaterThan(0.85); expect(is / area).toBeLessThan(1); };
    fits(ring(20), 2 * one);
    // Two mm apart: a strip of 2 mm between them, and one ring round both.
    fits(ring(2), 2 * 10 + 2 * (22 + 10) * 5 + Math.PI * 25);
  });
  it('lays an outer brim round the outside of a hollow foot alone, and one for both sides in its hole too', () => {
    // A frame 70 mm wide with a wall of 1.2 mm, closed or with a door in one side.
    const frame = (door: number) => [box(0, 0, 0, 70, 1.2, 5), box(0, 68.8, 0, 70, 70, 5), box(0, 1.2, 0, 1.2, 68.8, 5), ...(door ? [box(68.8, 1.2, 0, 70, 35 - door / 2, 5), box(68.8, 35 + door / 2, 0, 70, 68.8, 5)] : [box(68.8, 1.2, 0, 70, 68.8, 5)])];
    const grams = (door: number, brim: string) => plain([{ boxes: frame(door), settings: { brim_type: brim, brim_width: '5' } }]).grams, ring = (door: number, brim: string) => (grams(door, brim) - grams(door, 'no_brim')) / (0.2 * 0.00124);
    const outside = 4 * 70 * 5 + Math.PI * 25, inside = 67.6 ** 2 - 57.6 ** 2, fits = (is: number, area: number) => { expect(is / area).toBeGreaterThan(0.85); expect(is / area).toBeLessThan(1.02); };
    fits(ring(0, 'outer_only'), outside);
    fits(ring(0, 'outer_and_inner'), outside + inside);
    // Through a door the inside is outside too.
    fits(ring(20, 'outer_only'), outside + inside);
  });
  it('gives no support to what hangs over by next to nothing, unless the file asks for it', () => {
    const shape = (mm: number) => [{ boxes: [box(0, 0, 0, 10, 10, 20), box(10, 4, 10, 10 + mm, 4 + mm, 12)] }], grams = (mm: number, on: object) => plain(shape(mm), { support_type: 'tree(auto)', support_threshold_angle: '30', ...on }).grams;
    const more = (mm: number, on: object = {}) => grams(mm, { enable_support: '1', ...on }) - grams(mm, { enable_support: '0' });
    expect(more(1.2)).toBeCloseTo(0, 9);
    expect(more(1.2, { support_remove_small_overhang: '0' })).toBeGreaterThan(0.001);
    expect(more(4)).toBeGreaterThan(0.01);
  });
  it('sees walls that run along x where two shapes reach into each other', () => {
    const whole = plain([{ boxes: [box(0, 0, 0, 30, 20, 20)] }]), two = plain([{ boxes: [box(0, 0, 0, 20, 20, 20), box(10, 0, 0, 30, 20, 20)] }]);
    expect(two.grams / whole.grams).toBeCloseTo(1, 2);
    expect(two.seconds / whole.seconds).toBeCloseTo(1, 1);
  });
  it('says of one solid what it adds to a plate, the same way', () => {
    const under = box(30, 0, 0, 50, 20, 8), of = (own: Record<string, string>) => { const { positions, indices } = under; return solidCost({ mesh: { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }, settings: own } as unknown as ObjectInput, { layer_height: '0.2' }, { hex: '#000000', gramsPerCm3: 1.24, flow: 21, coolSeconds: 0, primeMm3: 0 } as unknown as EstimateFilament); };
    const table = box(0, 0, 0, 20, 20, 8), alone = plain([{ boxes: [table] }]), both = plain([{ boxes: [table] }, { boxes: [under] }]);
    expect(of({}).grams).toBeCloseTo(both.grams - alone.grams, 6);
    expect(of({}).seconds).toBeCloseTo(both.seconds - alone.seconds, 4);
    expect(of({ ironing_type: 'top' }).seconds).toBeGreaterThan(of({}).seconds + 20);
    expect(of({ wall_loops: '1', sparse_infill_density: '10%' }).grams).toBeLessThan(of({}).grams);
  });
  it('takes the usual layers when a list of heights does not end at the top or has another first layer, as Bambu Studio does', () => {
    const { positions, indices } = box(0, 0, 0, 20, 20, 8), of = (layers?: string) => solidCost({ mesh: { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }, settings: {}, ...(layers && { layers }) } as unknown as ObjectInput, { layer_height: '0.2', initial_layer_print_height: '0.2' }, { hex: '#000000', gramsPerCm3: 1.24, flow: 21, coolSeconds: 0, primeMm3: 0 } as unknown as EstimateFilament).seconds;
    const list = (end: number) => `0;0.2;0.2;0.2;0.24;0.08;${end};0.08`;
    expect(of(list(8))).toBeGreaterThan(of() * 1.5);
    for (const other of [list(5), list(7.998), list(8.002), list(8).replace('0;0.2;0.2;0.2', '0;0.25;0.25;0.25')]) expect(of(other)).toBeCloseTo(of(), 6);
  });
  it('takes the list that ends at the top of a post or a purge piece, which may be a little above the part', () => {
    const solid = (b: ReturnType<typeof box>) => ({ positions: Float32Array.from(b.positions), indices: Uint32Array.from(b.indices) }), of = (end?: number, kind?: string) => estimatePlates({ objects: [{ name: 'a', filament: 1, settings: {}, ranges: [], mesh: solid(box(0, 0, 0, 20, 20, 8)), extra: [{ name: 'post', filament: 1, settings: {}, mesh: solid(box(30, 0, 0, 34, 4, 8.12)), ...(kind && { kind }) }], ...(end && { layers: `0;0.2;0.2;0.2;0.24;0.08;${end};0.08` }) }] as unknown as ObjectInput[], plates: [{ objects: [0] } as unknown as PlateInput], settings: { enable_prime_tower: '0', layer_height: '0.2', initial_layer_print_height: '0.2' }, filaments: [{ hex: '#000000', gramsPerCm3: 1.24, flow: 21, coolSeconds: 0, primeMm3: 0 }] as unknown as EstimateFilament[] })[0]!.seconds;
    expect(of(8.12)).toBeGreaterThan(of() * 1.15);
    expect(of(8.12, 'normal_part')).toBeCloseTo(of(8.12), 6);
    // Now it ends below the top of the object, and Bambu Studio drops it.
    expect(of(8)).toBeCloseTo(of(), 6);
    // What only changes the settings somewhere is not printed and does not count.
    expect(of(8, 'modifier_part')).toBeGreaterThan(of(undefined, 'modifier_part') * 1.15);
  });
});

import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { careDefaults as C } from '@charm-studio/defaults';
import { slowerSpeeds } from '@charm-studio/printopt';
import { buildFigureProject, carePlaces, type FigureInput, type FigurePart } from '../src';

/** Turned about the vertical: radius and height by turns, from the foot up. */
function turned(rows: readonly (readonly [number, number])[], n = 48): { positions: number[]; indices: number[] } {
  const positions = rows.flatMap(([r, z]) => Array.from({ length: n }, (_, j) => [r * Math.cos((2 * Math.PI * j) / n), r * Math.sin((2 * Math.PI * j) / n), z]).flat()), indices: number[] = [], low = positions.length / 3, top = (rows.length - 1) * n;
  positions.push(0, 0, rows[0]![1], 0, 0, rows.at(-1)![1]);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n); indices.push(a, b, b + n, a, b + n, a + n); }
  for (let j = 0; j < n; j++) { const k = (j + 1) % n; indices.push(low, k, j, low + 1, top + j, top + k); }
  return { positions, indices };
}
/** A wide foot, a neck 6 mm thick from 10 to 20 mm, and a head up to `high`. */
const lamp = (high: number) => turned([[15, 0], [15, 10], [3, 10], [3, 20], [10, 27], [10, high]]), pillar = (r: number, high: number) => turned([[r, 0], [r, high]]);

describe('weak places that print with care', () => {
  it('are none in a low wide part', () => {
    expect(carePlaces(pillar(15, 20), C)).toEqual({ thin: [], slimFrom: null });
  });
  it('are the thin neck, and all that is too high over it for how wide it is', () => {
    const { thin, slimFrom } = carePlaces(lamp(60), C);
    expect(thin).toHaveLength(1);
    expect(thin[0]!.lo[2]).toBeLessThan(10);
    expect(thin[0]!.hi[2]).toBeGreaterThan(20);
    // From the lowest of the neck on, 10 mm up: a round one of 6 mm bends as easily as a square one of 5.2 mm.
    expect(slimFrom).toBeGreaterThan(10 + C.slim.times * 5);
    expect(slimFrom).toBeLessThan(11 + C.slim.times * 5.5);
  });
  it('are not slim as long as the head over the neck stays low', () => {
    expect(carePlaces(lamp(34), C).slimFrom).toBeNull();
  });
  it('are counted from the lowest point, wherever that is', () => {
    const up = ({ positions, indices }: ReturnType<typeof pillar>) => ({ positions: positions.map((v, i) => (i % 3 === 2 ? v + 100 : v)), indices });
    expect(carePlaces(up(pillar(4, 60)), C).slimFrom).toBeCloseTo(carePlaces(pillar(4, 60), C).slimFrom!, 3);
  });
  it('print slower, but not below what is slow already, and in as many values as the profile has', () => {
    const now: Record<string, string | string[]> = { outer_wall_speed: ['200', '40'], inner_wall_speed: '300', small_perimeter_speed: '50%', top_surface_speed: '20' };
    expect(slowerSpeeds((k) => now[k], 0.6, 30)).toEqual({ outer_wall_speed: ['120', '30'], inner_wall_speed: '180', small_perimeter_speed: '50%', top_surface_speed: '20' });
  });
});

describe('a figure whose weak places print with care', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, part = (name: string, own?: FigurePart['own'], high = 60): FigurePart => ({ name, filament: 1, ...lamp(high), support: false, ...(own && { own }) });
  const made = (parts: FigurePart[], more: Partial<FigureInput> = {}) => {
    const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: basic.colours.slice(0, 2).map((c) => slotFor(basic, c)), parts, estimate: true, ...more });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const text = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!), of = (p: string, k: string) => new RegExp(`key="${k}" value="([^"]*)"`).exec(p)?.[1];
    const helpers = text.split('<part ').slice(1).map((p) => p.split('</part>')[0]!).filter((p) => p.includes('subtype="modifier_part"')).map((p) => ({ name: of(p, 'name'), walls: of(p, 'wall_loops'), outer: of(p, 'outer_wall_speed'), filament: of(p, 'extruder') }));
    return { r, helpers, sum: r.estimate!.reduce((n, p) => ({ seconds: n.seconds + p.seconds, grams: n.grams + p.grams }), { seconds: 0, grams: 0 }) };
  };
  it('has nothing of it unless it is asked for', () => {
    const { r, helpers } = made([part('One')]);
    expect(helpers).toEqual([]);
    expect(r.cares).toBeUndefined();
  });
  it('gets more walls in the neck and slower speeds higher up, and says so', () => {
    const { r, helpers } = made([part('One', { care_places: '1' }), part('Two')]), said = r.cares![0]!;
    expect(r.cares![1]).toBeNull();
    expect(said).toMatchObject({ thin: 1, slimFromMm: expect.any(Number) });
    expect(helpers.map((h) => h.name)).toEqual(['One, slower', `One, ${said.walls} walls`]);
    expect(helpers.every((h) => h.filament === undefined)).toBe(true);
    expect(helpers[0]!.walls).toBeUndefined();
    expect(Number.parseFloat(helpers[0]!.outer!)).toBeGreaterThanOrEqual(C.leastMmS);
    expect(helpers[1]).toMatchObject({ walls: String(said.walls) });
    expect(helpers[1]!.outer).toBeUndefined();
  });
  it('counts what is chosen for one part before what is chosen for all', () => {
    expect(made([part('One'), part('Two', { care_places: '0' })], { own: { care_places: '1' } }).r.cares!.map((c) => c !== null)).toEqual([true, false]);
  });
  it('keeps the walls that were chosen where they are as many already', () => {
    const { r, helpers } = made([part('One', { care_places: '1', wall_loops: String(C.walls.most) })]);
    expect(r.cares![0]).toMatchObject({ thin: 0, walls: C.walls.most });
    expect(helpers.map((h) => h.name)).toEqual(['One, slower']);
  });
  it('takes a little longer and weighs a little more in the estimate, both in an object of its own and in that of a color', () => {
    for (const byColour of [false, true]) {
      const more = byColour ? { byColour: true as const } : {}, plain = made([part('One'), part('Two')], more).sum, care = made([part('One'), part('Two', { care_places: '1' })], more).sum;
      expect(care.grams, `by color: ${byColour}`).toBeGreaterThan(plain.grams);
      expect(care.grams).toBeLessThan(plain.grams * 1.05);
      expect(care.seconds).toBeGreaterThan(plain.seconds);
      expect(care.seconds).toBeLessThan(plain.seconds * 1.5);
    }
  });
});

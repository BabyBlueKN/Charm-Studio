/** The four profiles of a figure: how fine the skin is, never how strong the part. Made-up shapes only. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { resolvePreset, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { hangDefaults } from '@charm-studio/defaults';
import { settingsNow, type OwnValues } from '@charm-studio/printopt';
import { buildFigureProject, planFigure, type FigureInput } from '../src';

const FOUR = ['figure-speed', 'figure-balanced', 'figure-quality', 'figure-ultra'] as const;
const pla = (() => { const p = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!; return slotFor(p, p.colours[0]!); })();
/** A dome on an upright wall, 30 mm wide. */
const dome = (() => {
  const positions: number[] = [0, 0, 0], indices: number[] = [], n = 48, rings: [number, number][] = [[15, 0], [15, 10]];
  for (let a = 5; a < 90; a += 5) rings.push([15 * Math.cos((a * Math.PI) / 180), 10 + 15 * Math.sin((a * Math.PI) / 180)]);
  for (const [r, z] of rings) for (let k = 0; k < n; k++) positions.push(r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n), z);
  const at = (i: number, k: number): number => 1 + i * n + (k % n), top = positions.length / 3;
  positions.push(0, 0, 25);
  for (let k = 0; k < n; k++) { indices.push(0, at(0, k + 1), at(0, k), at(rings.length - 1, k), at(rings.length - 1, k + 1), top); for (let i = 0; i + 1 < rings.length; i++) indices.push(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i, k), at(i + 1, k + 1), at(i + 1, k)); }
  return { positions, indices };
})();
const layers = (strategy: FigureInput['strategy'], own: OwnValues = {}, part: OwnValues = {}): number[] => {
  const r = buildFigureProject({ title: 'x', catalog, presets, printerId: 'N2S', filaments: [pla], parts: [{ name: 'dome', filament: 1, support: false, ...dome, own: part }], strategy: strategy!, own, byColour: true });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  const z = unzipSync(r.bytes), list = z['Metadata/layer_heights_profile.txt'];
  return list ? strFromU8(list).split('|')[1]!.split(';').map(Number).filter((_, i) => i % 2 === 1) : [Number(/key="layer_height" value="([\d.]+)"/.exec(strFromU8(z['Metadata/model_settings.config']!))?.[1] ?? (JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as { layer_height: string }).layer_height)];
};
const planOf = (strategy: FigureInput['strategy'], own: OwnValues = {}, printerId = 'N2S', nozzleMm = 0.4) => { const r = planFigure(catalog, printerId, { strategy: strategy!, own, nozzleMm }); if (!r.ok) throw new Error(r.error); return r.plan; };

describe('the four profiles of a figure', () => {
  it('have the finest layers near a round top, and thicker ones where the wall is upright', () => {
    const most = [0.2, 0.16, 0.12];
    FOUR.slice(0, 3).forEach((s, k) => { const l = layers(s); expect(Math.max(...l.slice(2)), s).toBeCloseTo(most[k]!, 2); expect(Math.min(...l), s).toBeLessThan(0.1); });
    expect(layers('figure-ultra')).toEqual([0.08]);
  });
  it('all name what hangs out over nothing, though their layers are fine there: no print has shown yet that those hold it', () => {
    /** Made-up shapes round an axis, by radius and height: a shirt whose hem reaches 3 mm out and rises by 1 mm on its way, a narrow hem as steep, and a flat chin on a neck. */
    const shapes: Record<string, [r: number, z: number][]> = {
      'wide hem': [[8, 0], [8, 5], [11, 6], [11, 15]],
      'narrow hem': [[8, 0], [8, 5], [9.5, 5.5], [9.5, 15]],
      chin: [[5, 0], [5, 6], ...Array.from({ length: 13 }, (_, i): [number, number] => { const a = (i / 12) * (Math.PI / 2 - 0.5) + 0.5; return [10 * Math.sin(a), 6 + 5 * (Math.cos(0.5) - Math.cos(a))]; }), [10, 16]],
    };
    const hangs = (rings: [number, number][], strategy: (typeof FOUR)[number]): number => {
      const n = 48, top = rings.length - 1, positions = rings.flatMap(([r, z]) => Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), z]).flat()), indices: number[] = [], low = rings.length * n;
      positions.push(0, 0, 0, 0, 0, rings[top]![1]);
      for (let k = 0; k < top; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + ((i + 1) % n); indices.push(a, b, a + n, b, b + n, a + n); }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(low, j, i, low + 1, top * n + i, top * n + j); }
      const r = buildFigureProject({ title: 'x', catalog, presets, printerId: 'N2S', filaments: [pla], parts: [{ name: 'part', filament: 1, positions, indices, noSlicer: true, own: { own_cradle: '0' } }], strategy, byColour: true, measured: true, layoutOnly: true });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      return r.stands![0]!.hangs?.mm2 ?? 0;
    };
    for (const [what, rings] of Object.entries(shapes)) for (const strategy of FOUR) expect(hangs(rings, strategy), `${what}, ${strategy}`).toBeGreaterThan(hangDefaults.saidMm2);
  });
  it('give way to a height that a person chose, for all or for the part', () => {
    expect(layers('figure-speed', { layer_height: '0.24' })).toEqual([0.24]);
    expect(layers('figure-balanced', {}, { layer_height: '0.2' })).toEqual([0.2]);
    expect(layers('figure-quality', { follow_layers: '0' })).toEqual([0.12]);
  });
  it('slow what shows, and never make a printer quicker than its own profile', () => {
    expect(FOUR.map((s) => Number([planOf(s).globalSettings.outer_wall_speed].flat()[0]))).toEqual([120, 100, 60, 40]);
    for (const p of catalog.printers) for (const { nozzleMm } of p.presets) for (const s of FOUR) { const { globalSettings: g, process } = planOf(s, {}, p.id, nozzleMm); for (const k of ['outer_wall_speed', 'inner_wall_speed', 'top_surface_speed']) if (g[k] !== undefined) [g[k]].flat().forEach((v, i) => expect(Number(v), `${p.name} ${nozzleMm} ${s} ${k}`).toBeLessThanOrEqual(Number([process.settings[k]].flat()[i]))); }
  });
  it('end with Ultra, which is in nothing coarser or quicker than the finest profile of designs', () => {
    const now = (p: ReturnType<typeof planOf>, k: string): number[] => [p.globalSettings[k] ?? p.process.settings[k] ?? resolvePreset(presets, 'process', p.process.name)[k] ?? '0'].flat().map((v) => Number.parseFloat(String(v)));
    for (const p of catalog.printers) for (const { nozzleMm } of p.presets) {
      const [mine, fine] = [planOf('figure-ultra', {}, p.id, nozzleMm), planOf('max-detail', {}, p.id, nozzleMm)];
      for (const k of ['layer_height', 'resolution', 'support_top_z_distance', 'outer_wall_acceleration', 'outer_wall_speed', 'inner_wall_speed', 'top_surface_speed', 'sparse_infill_speed', 'overhang_2_4_speed', 'overhang_3_4_speed', 'overhang_4_4_speed', 'bridge_speed']) now(mine, k).forEach((v, i) => expect(v, `${p.name} ${nozzleMm} ${k}`).toBeLessThanOrEqual(now(fine, k)[i]!));
    }
  });
  it('tell the page that the layers follow the shape', () => {
    expect(FOUR.map((s) => settingsNow(planOf(s), {}).all.follow_layers)).toEqual(['1', '1', '1', '0']);
    expect(settingsNow(planOf('figure-speed', { layer_height: '0.2' }), {}).all.follow_layers).toBe('0');
  });
});

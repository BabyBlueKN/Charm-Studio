/** Speed for the parts of a figure: the quickest of the printer's own profiles, with settings that save time inside. Cookie cutters keep "Maximum Speed". Made-up shapes only. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { makeSetup, slotFor, type ProcessPreset } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { quickPrintDefaults } from '@charm-studio/defaults';
import { planPrint, quickestOf } from '@charm-studio/printopt';
import { buildFigureProject, planFigure, type FigureInput } from '../src';

const slot = (name: string) => { const p = catalog.filaments.find((f) => f.name === name)!; return slotFor(p, p.colours[0]!); };
/** A bowl-like cone, 40 mm high: slopes, a level top and room inside. */
const cone = (wide = 20, narrow = 12, high = 40, round = 32): { positions: number[]; indices: number[] } => {
  const positions: number[] = [], indices: number[] = [];
  for (const [r, z] of [[wide, 0], [narrow, high]] as const) for (let k = 0; k < round; k++) positions.push(r * Math.cos((2 * Math.PI * k) / round), r * Math.sin((2 * Math.PI * k) / round), z);
  positions.push(0, 0, 0, 0, 0, high);
  for (let k = 0; k < round; k++) { const n = (k + 1) % round; indices.push(k, n, n + round, k, n + round, k + round, n, k, 2 * round, k + round, n + round, 2 * round + 1); }
  return { positions, indices };
};
const input = (more: Partial<FigureInput> = {}): FigureInput => ({ title: 'x', catalog, presets, printerId: 'N2S', filaments: [slot('Bambu PLA Basic'), slot('Bambu PLA Silk')], parts: [{ name: 'cone', filament: 1, support: false, ...cone() }], estimate: true, layoutOnly: true, byColour: true, ...more });
const takes = (more: Partial<FigureInput>): { seconds: number; grams: number } => { const r = buildFigureProject(input(more)); if (!r.ok) throw new Error(r.issues[0]!.message); return r.estimate!.reduce((n, e) => ({ seconds: n.seconds + e.seconds, grams: n.grams + e.grams }), { seconds: 0, grams: 0 }); };
const planOf = (printerId: string, strategy: FigureInput['strategy'], own = {}) => { const r = planFigure(catalog, printerId, { strategy: strategy!, own }); if (!r.ok) throw new Error(r.error); return r.plan; };
const printers = catalog.printers.filter((p) => p.presets.some((m) => m.nozzleMm === 0.4));

describe('Speed for figures', () => {
  it('goes by the time of the lines, not by the thickest layer', () => {
    const like = (name: string, layerHeightMm: number, mmS: number): ProcessPreset => ({ name, layerHeightMm, printerPresets: [], settings: { outer_wall_speed: String(mmS), inner_wall_speed: String(mmS), sparse_infill_speed: String(mmS), internal_solid_infill_speed: String(mmS), top_surface_speed: String(mmS) } }) as unknown as ProcessPreset;
    expect(quickestOf([like('thin', 0.2, 300), like('thick', 0.28, 150)]).name).toBe('thin');
    expect(quickestOf([like('thin', 0.2, 300), like('thick', 0.28, 250)]).name).toBe('thick');
  });
  it('is quicker than Balanced, that than Quality, and Ultra is the slowest, on every printer, and all are as heavy', () => {
    for (const p of printers) {
      const all = (['figure-speed', 'figure-balanced', 'figure-quality', 'figure-ultra'] as const).map((strategy) => takes({ printerId: p.id, strategy }));
      for (let k = 1; k < all.length; k++) { expect(all[k]!.seconds, `${p.name}, ${k}`).toBeGreaterThan(all[k - 1]!.seconds); expect(all[k]!.grams / all[0]!.grams, `${p.name}, ${k}`).toBeGreaterThan(0.9); }
    }
  }, 120_000);
  it('writes its settings, and what is chosen by hand goes first', () => {
    expect(planOf('N2S', 'figure-speed').globalSettings).toMatchObject({ ...quickPrintDefaults.settings, default_acceleration: ['10000'] });
    expect(planOf('N2S', 'figure-speed', { sparse_infill_pattern: 'gyroid', sparse_infill_density: '20%' }).globalSettings).toMatchObject({ sparse_infill_pattern: 'gyroid', sparse_infill_density: '20%' });
    // One that starts quicker by itself keeps that, and no printer gets more than it takes.
    for (const p of printers) { const plan = planOf(p.id, 'figure-speed'), mp = plan.machinePreset, was = Number([plan.process.settings.default_acceleration].flat()[0]), now = Number([plan.globalSettings.default_acceleration].flat()[0]); expect(now).toBeGreaterThanOrEqual(was); expect(now).toBeLessThanOrEqual(Math.max(was, mp.maxAccelMmS2.x)); }
  });
  it('cools a small layer shorter only in kinds of PLA that take it, and lifts the nozzle less', () => {
    const of = (strategy: FigureInput['strategy']) => { const r = buildFigureProject(input({ strategy, layoutOnly: false, parts: [1, 2].map((filament) => ({ name: `cone ${filament}`, filament, support: false as const, ...cone() })) })); if (!r.ok) throw new Error(r.issues[0]!.message); return JSON.parse(strFromU8(unzipSync(r.bytes)['Metadata/project_settings.config']!)) as Record<string, string[]>; };
    const fast = of('figure-speed'), usual = of('balanced');
    expect([usual.slow_down_layer_time, fast.slow_down_layer_time]).toEqual([['6', '8'], ['4', '8']]);
    expect(fast.filament_z_hop).toEqual(['0.2', '0.2']);
    // Bambu Studio only takes over what is said to be changed.
    expect(fast.different_settings_to_system!.slice(1, 3)).toEqual(['filament_z_hop;slow_down_layer_time', 'filament_z_hop']);
    expect(usual.different_settings_to_system!.slice(1, 3)).toEqual(['', '']);
  });
  it('leaves the profiles of designs as they were', () => {
    const speed = planPrint(catalog, makeSetup(printers.find((p) => p.id === 'N2S')!, 0.4), [], 'max-speed');
    expect(speed.ok && [speed.plan.process.name, speed.plan.globalSettings]).toEqual(['0.28mm Extra Draft @BBL A1', {}]);
  });
});

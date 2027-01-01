/** No profile makes a figure weaker than the least that the owner set after a figure was crushed by hand (2027-01-01). Made-up shapes only. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { makeSetup, resolvePreset, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { planPrint, type OwnValues } from '@charm-studio/printopt';
import { buildFigureProject, planFigure, type FigureInput } from '../src';
import { isThin } from '../src/strength';

const pla = (() => { const p = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!; return slotFor(p, p.colours[0]!); })();
const box = (w: number, d: number, h: number, x = 0) => ({ positions: [0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h].map((v, i) => v + (i % 3 ? 0 : x)), indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
const first = (v: unknown): string => String([v ?? ''].flat()[0]);
/** All that counts for a figure's parts: the printer's own profile, and what the plan says over it. */
const allOf = (printerId: string, nozzleMm: number, strategy: FigureInput['strategy'], own: OwnValues = {}): Record<string, unknown> => {
  const r = planFigure(catalog, printerId, { strategy: strategy!, nozzleMm, own });
  if (!r.ok) throw new Error(r.error);
  return { ...resolvePreset(presets, 'process', r.plan.process.name), ...r.plan.process.settings, ...r.plan.globalSettings };
};
const parts: FigureInput['parts'] = [{ name: 'body', filament: 1, support: false, ...box(30, 30, 30) }, { name: 'leg', filament: 1, support: false, ...box(8, 8, 30) }];
const config = (more: Partial<FigureInput>): string => { const r = buildFigureProject({ title: 'x', catalog, presets, printerId: 'N2S', filaments: [pla], parts, byColour: true, ...more }); if (!r.ok) throw new Error(r.issues[0]!.message); return strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!); };

describe('how strong a figure is at least', () => {
  it('has 1.2 mm of wall, 15 % filling behind all of it and closed tops in every profile of every printer and nozzle', () => {
    let seen = 0;
    for (const p of catalog.printers) for (const { nozzleMm } of p.presets) for (const s of ['figure-speed', 'figure-balanced', 'figure-quality', 'figure-ultra', 'balanced', 'max-detail', 'max-speed', 'intelligent'] as const) {
      const v = allOf(p.id, nozzleMm, s), is = (k: string): number => Number.parseFloat(first(v[k])), at = `${p.name}, ${nozzleMm} mm, ${s}`;
      expect(is('outer_wall_line_width') + (is('wall_loops') - 1) * is('inner_wall_line_width'), at).toBeGreaterThanOrEqual(1.2);
      expect(is('sparse_infill_density'), at).toBeGreaterThanOrEqual(15);
      expect(['gyroid', 'grid', 'cubic'], at).toContain(first(v.sparse_infill_pattern));
      expect(['', 'enabled'], at).toContain(first(v.ensure_vertical_shell_thickness));
      expect([is('top_shell_layers') >= 5, is('top_shell_thickness') >= 1, is('bottom_shell_layers') >= 3, is('bottom_shell_thickness') >= 0.6], at).toEqual([true, true, true, true]);
      seen++;
    }
    expect(seen).toBeGreaterThan(50);
  });
  it('is three walls with the usual nozzle and six with the finest', () => expect([0.4, 0.2].map((n) => first(allOf('N2S', n, 'balanced').wall_loops))).toEqual(['3', '6']));
  it('leaves what a person set, also if that is less', () => {
    expect(allOf('N2S', 0.4, 'figure-speed', { wall_loops: '2', sparse_infill_pattern: 'lightning', sparse_infill_density: '5%', top_shell_layers: '3' })).toMatchObject({ wall_loops: '2', sparse_infill_pattern: 'lightning', sparse_infill_density: '5%', top_shell_layers: '3' });
    expect(config({ own: { wall_loops: '2' } })).not.toContain('key="wall_loops"');
  });
  it('gives a leg one wall more than the body it is printed with', () => {
    for (const strategy of ['figure-speed', 'figure-balanced', 'figure-ultra'] as const) expect([...config({ strategy }).matchAll(/key="wall_loops" value="(\d)"/g)].map((m) => m[1]), strategy).toEqual(['4']);
    expect([...config({ strategy: 'figure-balanced', parts: [parts[0]!, { ...parts[1]!, own: { wall_loops: '3' } }] }).matchAll(/key="wall_loops" value="(\d)"/g)].map((m) => m[1])).toEqual(['3']);
    // The page shows that number at the leg, and is told which parts are thin.
    const r = buildFigureProject({ title: 'x', catalog, presets, printerId: 'N2S', filaments: [pla], parts, byColour: true, layoutOnly: true });
    expect(r.ok && r.thin).toEqual([false, true]);
    expect([box(8, 8, 30), box(30, 4, 30), box(30, 30, 30), box(14, 14, 60)].map(isThin)).toEqual([true, true, false, false]);
  });
  it('does not touch designs: cutters keep the profile as it is', () => {
    const r = planPrint(catalog, makeSetup(catalog.printers.find((p) => p.id === 'N2S')!, 0.4), [], 'balanced');
    expect(r.ok && r.plan.globalSettings).toEqual({});
  });
});

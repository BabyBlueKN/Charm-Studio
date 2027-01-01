/** What is changed on the Print page (W-65) is in the saved project under the name Bambu Studio knows it by, for every nozzle. */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { resolvePreset, slotFor } from '@charm-studio/catalog';
import { ownPrintDefaults } from '@charm-studio/defaults';
import { glossCounts, ownChoices, ownLimits, OWN_KEYS, PART_KEYS, settingsNow, type OwnKey, type OwnValues, type Settings } from '@charm-studio/printopt';
import { buildFigureProject, planFigure, type FigurePart, type FigureWay } from '../src';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
const block = (name: string, size: number, more: Partial<FigurePart> = {}): FigurePart => ({
  name, filament: 1, ...more,
  positions: [0, 0, 0, size, 0, 0, size, size, 0, 0, size, 0, 0, 0, size, size, 0, size, size, size, size, 0, size, size],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});
type Config = Record<string, string | string[]>;
function made(way: FigureWay = {}, parts = [block('Body', 30), block('Arm', 20)], printerId = 'N2S') {
  const r = buildFigureProject({ title: 'Figure', catalog: cat, presets: bambuPresets, printerId, filaments, parts, ...way });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  const z = unzipSync(r.bytes), text = (n: string): string => strFromU8(z[n]!), config = JSON.parse(text('Metadata/project_settings.config')) as Config;
  const objects = new Map(text('Metadata/model_settings.config').split('<object ').slice(1).map((o) => { const v = Object.fromEntries([...o.split('<part ')[0]!.matchAll(/key="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!])); return [v.name!, v] as const; }));
  return { config, objects, changed: (config.different_settings_to_system as string[])[0]!.split(';') };
}
const PRINTERS = [['N2S', 0.2], ['N2S', 0.4], ['N6', 0.2], ['N6', 0.4]] as const;
const profile = (printerId: string, nozzleMm: number) => { const r = planFigure(cat, printerId, { nozzleMm }); if (!r.ok) throw new Error(r.error); return r.plan; };

describe('settings changed on the Print page', () => {
  it.each(PRINTERS)('%s with %s mm: every number is written at both ends of its slider, and nothing beyond them', (printerId, nozzleMm) => {
    const { machinePreset: mp, process } = profile(printerId, nozzleMm), numbers = OWN_KEYS.filter((k) => ownLimits(k, mp, process.settings));
    expect(numbers).toHaveLength(12);
    for (const key of numbers) {
      const { min, max } = ownLimits(key, mp, process.settings)!, unit = key === 'sparse_infill_density' ? '%' : '';
      expect(max).toBeGreaterThan(min);
      if (key === 'fine_layer_height') continue; // figures have no zones; see cookieSet.test.ts
      for (const v of [min, max]) {
        const { config, changed } = made({ nozzleMm, own: { [key]: `${v}${unit}` } }, undefined, printerId);
        expect([config[key]].flat().every((x) => x === `${v}${unit}`), `${key} ${v}`).toBe(true);
        expect(changed).toContain(key);
      }
      const plain = made({ nozzleMm }, undefined, printerId).config[key];
      expect(made({ nozzleMm, own: { [key]: `${max * 2 + 1}${unit}` } }, undefined, printerId).config[key], `${key} beyond its end`).toEqual(plain);
    }
    expect(made({ nozzleMm }, undefined, printerId).config.printer_settings_id).toBe(mp.name);
  });
  it('writes every choice of every list', () => {
    for (const key of OWN_KEYS) for (const v of ownChoices(key) ?? []) if (key !== 'speed' && key !== 'even_gloss' && key !== 'thin_post' && key !== 'joined_foot' && key !== 'tilt_foot' && key !== 'fin_hold' && key !== 'own_cradle' && key !== 'follow_layers' && key !== 'follow_fine' && key !== 'free_edge' && key !== 'care_places' && key !== 'fill_places') {
      const { config, changed } = made({ own: { [key]: v } });
      expect(config[key], `${key} ${v}`).toBe(v);
      expect(changed).toContain(key);
    }
  });
  it('has real ends: the layer heights each nozzle prints', () => {
    const ends = (p: string, n: number) => { const { machinePreset, process } = profile(p, n), l = (k: OwnKey) => ownLimits(k, machinePreset, process.settings)!; return [l('layer_height'), l('support_top_z_distance'), l('initial_layer_speed')].map(({ min, max }) => [min, max]); };
    expect(ends('N2S', 0.4)).toEqual([[0.08, 0.28], [0.08, 0.4], [5, 50]]);
    expect(ends('N2S', 0.2)).toEqual([[0.04, 0.14], [0.04, 0.2], [5, 16]]);
  });
  it('turns the least thickness off with a number of solid layers, or the number would not count', () => {
    expect(made().config).toMatchObject({ top_shell_layers: '5', top_shell_thickness: '1.0' });
    expect(made({ own: { top_shell_layers: '2', bottom_shell_layers: '1' } }).config).toMatchObject({ top_shell_layers: '2', top_shell_thickness: '0', bottom_shell_layers: '1', bottom_shell_thickness: '0' });
  });
  it('fills solid only with a pattern that Bambu Studio takes for it', () => {
    expect(made().config.sparse_infill_pattern).toBe('grid');
    expect(made({ own: { sparse_infill_density: '100%' } }).config).toMatchObject({ sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag' });
    expect(made({ own: { sparse_infill_density: '100%', sparse_infill_pattern: 'concentric' } }).config.sparse_infill_pattern).toBe('concentric');
    expect(made({ own: { sparse_infill_pattern: 'gyroid' } }, [block('Body', 30), block('Arm', 20, { own: { sparse_infill_density: '100%' } })]).objects.get('Arm')).toMatchObject({ sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag' });
  });
  it.each(PRINTERS)('%s with %s mm: slower and faster change every speed of the profile, for each kind of nozzle, within what the printer does', (printerId, nozzleMm) => {
    const keys = ['outer_wall_speed', 'inner_wall_speed', 'sparse_infill_speed', 'internal_solid_infill_speed', 'top_surface_speed', 'gap_infill_speed'], list = (v: string | string[] | undefined): number[] => [v ?? []].flat().map(Number);
    const plain = made({ nozzleMm }, undefined, printerId).config, { maxSpeedMmS } = profile(printerId, nozzleMm).machinePreset, most = Math.min(maxSpeedMmS.x, maxSpeedMmS.y);
    for (const factor of Object.values(ownPrintDefaults.speed)) {
      const { config, changed } = made({ nozzleMm, own: { speed: String(factor) } }, undefined, printerId);
      for (const k of keys) {
        expect(list(plain[k]).length, k).toBeGreaterThan(0);
        expect(list(config[k]), k).toEqual(list(plain[k]).map((v) => Math.min(most, Math.round(v * factor))));
        expect(changed).toContain(k);
      }
      // Slow for a reason of their own, or a share of another one.
      for (const k of ['initial_layer_speed', 'bridge_speed', 'small_perimeter_speed', 'travel_speed', 'outer_wall_acceleration']) expect(config[k], k).toEqual(plain[k]);
    }
  });
  it('slows the solid lines of the first layer with its walls, never past the profile', () => {
    for (const [printerId, nozzleMm] of PRINTERS) {
      const plain = made({ nozzleMm }, undefined, printerId).config, { max } = ownLimits('initial_layer_speed', profile(printerId, nozzleMm).machinePreset, profile(printerId, nozzleMm).process.settings)!;
      for (const v of [5, max]) expect(Number(made({ nozzleMm, own: { initial_layer_speed: String(v) } }, undefined, printerId).config.initial_layer_infill_speed![0])).toBeLessThanOrEqual(Number(plain.initial_layer_infill_speed![0]));
    }
  });
  it('gives one part its own walls, filling and brim, and room for the brim', () => {
    const own: OwnValues = { wall_loops: '6', top_shell_layers: '7', bottom_shell_layers: '4', sparse_infill_density: '40%', sparse_infill_pattern: 'cubic', brim_type: 'outer_only', brim_width: '8', ironing_type: 'top', layer_height: '0.12' };
    // Even gloss writes under another name, see below; a post and a foot are volumes (post.test.ts, figure.test.ts, tiltFoot.test.ts).
    expect([...Object.keys(own), 'even_gloss', 'thin_post', 'joined_foot', 'tilt_foot', 'fin_hold', 'own_cradle', 'follow_layers', 'follow_fine', 'fine_from', 'free_edge', 'care_places', 'fill_places', 'fill_range', 'print_turn', 'seam_position', 'support_type', 'support_style', 'support_threshold_angle', 'support_top_z_distance', 'support_interface_top_layers'].sort()).toEqual([...PART_KEYS].sort());
    const { config, objects } = made({ own: { wall_loops: '3' } }, [block('Body', 30), block('Arm', 20, { own })]);
    expect(config).toMatchObject({ wall_loops: '3', sparse_infill_density: '15%' });
    expect(objects.get('Arm')).toMatchObject({ ...own, top_shell_thickness: '0', bottom_shell_thickness: '0' });
    // Nothing of it but that it gets no brim, as it stands wide.
    expect(Object.keys(own).filter((k) => k in objects.get('Body')!)).toEqual(['brim_type']);
    expect(objects.get('Body')!.brim_type).toBe('no_brim');
    const wide = (more: Partial<FigurePart>) => buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: [block('Wide', 252, more)] }).ok;
    expect([wide({}), wide({ own: { brim_type: 'outer_only' } }), wide({ own: { brim_type: 'no_brim' } })]).toEqual([true, false, true]);
  });
  it('gives one part its own even layers: by color it is an object by itself, and those with the same height stay one', () => {
    const own = { layer_height: '0.12' }, by = (parts: FigurePart[], way: FigureWay = {}) => { const { config, objects } = made({ byColour: true, ...way } as FigureWay, parts); return [config.layer_height, [...objects].map(([name, o]) => [name, o.layer_height])]; };
    expect(by([block('Body', 30), block('Arm', 20), block('Foot', 10)])).toEqual(['0.2', [[expect.any(String), undefined]]]);
    expect(by([block('Body', 30), block('Arm', 20, { own }), block('Foot', 10)])).toEqual(['0.2', expect.arrayContaining([['Arm', '0.12'], [expect.any(String), undefined]])]);
    const two = by([block('Body', 30), block('Arm', 20, { own }), block('Foot', 10, { own })])[1] as [string, string | undefined][];
    expect(two.map(([, v]) => v ?? 'of all').sort()).toEqual(['0.12', 'of all']);
    // What only says again what counts for all is no difference, and a height this nozzle cannot print does not count.
    for (const v of ['0.2', '0.9']) expect(by([block('Body', 30), block('Arm', 20, { own: { layer_height: v } })])[1], v).toHaveLength(1);
  });
  it('keeps the layers of all where parts share a prime tower, and says whose', () => {
    const paint = [0, 0, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0], own = { layer_height: '0.12' }, parts = [block('Body', 30, { paint }), block('Arm', 20, { paint, own })];
    expect(made({}, parts).objects.get('Arm')!.layer_height).toBeUndefined();
    const say = (list: FigurePart[], more = {}) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts: list, layoutOnly: true, ...more }); return r.ok ? r.even ?? [] : r.issues; };
    expect([say(parts), say([block('Body', 30), block('Arm', 20, { own })]), say(parts, { inTurn: true })]).toEqual([[1], [], []]);
  });
  it('leaves a brim that holds a part standing, unless that part says otherwise', () => {
    const arm = block('Arm', 20, { brimMm: 5 }), brim = (parts: FigurePart[]) => made({ own: { brim_type: 'no_brim' } }, parts).objects.get('Arm')!.brim_type;
    expect(brim([block('Body', 30), arm])).toBe('outer_only');
    expect(brim([block('Body', 30), { ...arm, own: { brim_type: 'no_brim' } }])).toBe('no_brim');
  });
  it('prints figures fast, balanced or fine, by the profiles of Bambu Studio', () => {
    expect((['max-speed', 'balanced', 'max-detail'] as const).map((strategy) => [made({ strategy }).config.print_settings_id, made({ strategy }).config.layer_height])).toEqual([['0.28mm Extra Draft @BBL A1', '0.28'], ['0.20mm Standard @BBL A1', '0.2'], ['0.08mm High Quality @BBL A1', '0.08']]);
    expect(made({ strategy: 'balanced', nozzleMm: 0.4, own: {} })).toEqual(made());
    expect(made({ bedType: 'Cool Plate' }).config.curr_bed_type).not.toBe(made().config.curr_bed_type);
  });
  it('needs no equal layers and no tower once the tower is off', () => {
    const paint = [0, 0, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0];
    expect(made({ own: { enable_prime_tower: '0', flush_into_infill: '1' } }, [block('Body', 30, { paint }), block('Arm', 20, { paint })]).config).toMatchObject({ enable_prime_tower: '0', flush_into_infill: '1' });
  });
  it('knows the start of every setting, from the profile', () => {
    for (const [printerId, nozzleMm] of PRINTERS) {
      const plan = profile(printerId, nozzleMm), { all } = settingsNow(plan, resolvePreset(bambuPresets, 'process', plan.process.name) as Settings), { config } = made({ nozzleMm }, undefined, printerId);
      for (const k of OWN_KEYS) expect(all[k], k).toBeTruthy();
      for (const k of ['layer_height', 'wall_loops', 'sparse_infill_density', 'sparse_infill_pattern', 'seam_position', 'ironing_type', 'support_threshold_angle', 'support_top_z_distance', 'support_interface_top_layers', 'support_on_build_plate_only', 'enable_prime_tower', 'brim_width', 'initial_layer_print_height'] as const) expect(all[k], k).toBe([config[k]].flat()[0]);
    }
  });
});

it('a figure goes around walls only when one says so, like a design: it costs time', () => {
  expect([made().config.reduce_crossing_wall ?? '0', made({ own: { reduce_crossing_wall: '1' } }).config.reduce_crossing_wall]).toEqual(['0', '1']);
  const { process } = profile('N2S', 0.4), r = planFigure(cat, 'N2S', {});
  expect(process.settings.reduce_crossing_wall).toBeUndefined();
  expect(r.ok && settingsNow(r.plan, {}).all.reduce_crossing_wall).toBe('0');
});

describe('even gloss', () => {
  const wall = (c: Config): string[] => [c.outer_wall_speed ?? []].flat();
  it.each(PRINTERS)('%s with %s mm: the outside walls at one speed for every kind of nozzle, nothing else', (printerId, nozzleMm) => {
    const plain = made({ nozzleMm }, undefined, printerId).config, { config, changed } = made({ nozzleMm, own: { even_gloss: '1' } }, undefined, printerId), one = ownPrintDefaults.glossMmS;
    expect(Math.max(...wall(plain).map(Number))).toBeGreaterThan(one);
    expect(wall(config)).toEqual(wall(plain).map((v) => String(Math.min(one, Number(v)))));
    expect(changed).toContain('outer_wall_speed');
    const { outer_wall_speed: _, different_settings_to_system: _d, ...rest } = config, { outer_wall_speed: _p, different_settings_to_system: _e, ...before } = plain;
    expect(rest).toEqual(before);
    expect(glossCounts(profile(printerId, nozzleMm).process.settings)).toBe(true);
  });
  it('stays when all else goes faster, and never makes a wall faster than the chosen speed', () => {
    const { faster, slower } = ownPrintDefaults.speed, plain = made().config;
    const fast = made({ own: { even_gloss: '1', speed: String(faster) } }).config, slow = made({ own: { even_gloss: '1', speed: String(slower) }, strategy: 'max-detail' }).config;
    expect(wall(fast)).toEqual(['60']);
    expect(Number([fast.inner_wall_speed].flat()[0])).toBeGreaterThan(Number([plain.inner_wall_speed].flat()[0]));
    expect(wall(slow)).toEqual(['42']);
  });
  it('is for one part alone, or for all but one', () => {
    const one = made({}, [block('Body', 30), block('Arm', 20, { own: { even_gloss: '1' } })]), others = made({ own: { even_gloss: '1' } }, [block('Body', 30), block('Arm', 20, { own: { even_gloss: '0' } })]);
    expect([wall(one.config), one.objects.get('Arm')!.outer_wall_speed, one.objects.get('Body')!.outer_wall_speed]).toEqual([['200'], '60', undefined]);
    expect([wall(others.config), others.objects.get('Arm')!.outer_wall_speed, others.objects.get('Body')!.outer_wall_speed]).toEqual([['60'], '200', undefined]);
  });
  it('changes nothing where the profile is as slow already', () => {
    const r = planFigure(cat, 'N2S', { strategy: 'max-detail' });
    expect(r.ok && glossCounts(r.plan.process.settings)).toBe(false);
  });
});
